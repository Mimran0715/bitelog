import { looksLikeQuestion } from '../chat/intent';
import { PHOTO_ONLY_PROMPT } from '../chat/prompt';
import { KNOWN_TAGS, tagsFromText } from '../shared/tags';
import { STATS_MARKER, type SummaryInput } from '../summaries/prompt';
import { templateSummary } from '../summaries/template';
import { addDays } from '../shared/time';
import type { ContentBlock, ConverseInput, ConverseOutput, Message, ModelClient } from './types';

// A free, deterministic stand-in for the LLM, used locally, in tests and when
// the stack is deployed with ModelProvider=mock. It makes the same tool calls
// a real model would, using keyword rules, so the whole chat loop (routing,
// validation, tools, quotas) runs without calling Bedrock.

const STATS_WORDS = /\b(goal|goals|progress|stats|statistics|average|summary|summari[sz]e|trend|pattern|patterns|doing|overall)\b/i;
const SYMPTOMS = ['bloated', 'bloating', 'headache', 'nausea', 'nauseous', 'tired', 'cramps', 'heartburn', 'acne', 'breakout', 'gassy', 'jittery'];

/** "Today is 2026-12-14 (Monday), local time 14:05" is in the system prompt. */
function clockFrom(system: string) {
  const date = /Today is (\d{4}-\d{2}-\d{2})/.exec(system)?.[1] ?? new Date().toISOString().slice(0, 10);
  const time = /local time (\d{2}:\d{2})/.exec(system)?.[1] ?? '12:00';
  return { date, time };
}

function parseClock(text: string): string | null {
  const m = /\b(?:at|around|about|after|before)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(text);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const ampm = m[3]?.toLowerCase();
  if (ampm === 'pm' && hour < 12) hour += 12;
  if (ampm === 'am' && hour === 12) hour = 0;
  if (!ampm && hour >= 1 && hour <= 7) hour += 12; // "at 3" usually means 3pm
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function rangeFrom(text: string, today: string) {
  const lower = text.toLowerCase();
  if (/\btoday\b/.test(lower)) return { from: today, to: today };
  if (/\byesterday\b/.test(lower)) return { from: addDays(today, -1), to: addDays(today, -1) };
  const lastN = /\b(?:last|past)\s+(\d{1,3})\s+days?\b/.exec(lower);
  if (lastN) return { from: addDays(today, -(Number(lastN[1]) - 1)), to: today };
  if (/\blast week\b/.test(lower)) return { from: addDays(today, -13), to: addDays(today, -7) };
  if (/\b(this|past|last) month\b/.test(lower)) return { from: addDays(today, -29), to: today };
  return { from: addDays(today, -6), to: today }; // default: this week (7 days)
}

function tagsIn(text: string) {
  const lower = text.toLowerCase();
  return [...new Set([...KNOWN_TAGS.filter((t) => lower.includes(t)), ...tagsFromText(text)])];
}

const TYPICAL_TIME = { breakfast: '08:00', lunch: '12:30', dinner: '19:00', snack: '15:30' } as const;

function extract(text: string, hasImage: boolean, today: string, now: string) {
  const lower = text.toLowerCase();
  const explicitTime = parseClock(text);
  const mealWord = /\b(breakfast|lunch|dinner|snack)\b/.exec(lower)?.[1] as keyof typeof TYPICAL_TIME | undefined;
  // No clock time given: a named meal gets its usual hour, otherwise assume "just now".
  const localTime =
    explicitTime ?? (mealWord ? TYPICAL_TIME[mealWord] : /\bthis morning\b/.test(lower) ? '08:00' : now);
  const localDate = /\byesterday\b/.test(lower) ? addDays(today, -1) : today;
  const hour = Number(localTime.slice(0, 2));
  const mealType = mealWord ?? (hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 17 ? 'snack' : 'dinner');

  const cleaned = lower
    .replace(/^(i\s+)?(just\s+)?(had|ate|drank|grabbed|got)\s+/, '')
    .replace(/\b(for|at|around)\s+(breakfast|lunch|dinner|a snack|snack)\b/g, '')
    .replace(/\b(at|around|about)\s+\d{1,2}(:\d{2})?\s*(am|pm)?\b/g, '')
    .replace(/\b(this morning|yesterday|today|tonight)\b/g, '')
    .replace(/[.!]+$/, '');
  const items = cleaned
    .split(/,|\band\b|\bwith\b|\+|&/)
    .map((s) => s.replace(/^\s*(a|an|some|the)\s+/, '').trim())
    .filter((s) => s.length > 1 && !SYMPTOMS.some((w) => s.includes(w)))
    .slice(0, 8)
    .map((name) => ({ name }));

  const symptoms = SYMPTOMS.filter((w) => lower.includes(w));
  const photoOnly = hasImage && items.length === 0;

  return {
    items: photoOnly ? [{ name: 'meal from photo (mock mode cannot see images)' }] : items,
    mealType,
    localDate,
    localTime,
    tags: tagsFromText(text),
    symptoms,
    notes: symptoms.length ? `Mentioned: ${symptoms.join(', ')}` : null,
    nutrition: null,
    confidence: {
      items: photoOnly ? 0.1 : 0.6,
      mealType: mealWord ? 0.9 : 0.4,
      time: explicitTime ? 0.9 : 0.5,
      tags: 0.6,
      nutrition: 0,
    },
  };
}

/** Phrase a tool result the way the real model is asked to: only facts from the data. */
function answerFrom(toolName: string, result: any): string {
  if (result?.error) return `I couldn't look that up: ${result.error}`;
  if (toolName === 'query_entries') {
    const what = result.tags?.length ? result.tags.join(' or ') : 'meals';
    const time = result.afterTime ? ` after ${result.afterTime}` : result.beforeTime ? ` before ${result.beforeTime}` : '';
    if (!result.matchingEntries) return `I found no ${what}${time} in your logs from ${result.from} to ${result.to}.`;
    return `You logged ${what}${time} ${result.matchingEntries} time(s), on ${result.matchingDays} of ${result.daysInRange} days (${result.from} to ${result.to}).`;
  }
  if (toolName === 'get_stats') {
    const parts = [`From ${result.from} to ${result.to} you logged ${result.meals} meals on ${result.daysLogged} of ${result.days} days.`];
    if (result.topTags?.length) parts.push(`Most common tags: ${result.topTags.slice(0, 3).map((t: any) => `${t.tag} (${t.count})`).join(', ')}.`);
    for (const g of result.goals ?? []) parts.push(`${g.title}: target met on ${g.daysMet} of the last ${g.windowDays} days.`);
    const o = result.observations?.[0];
    if (o) parts.push(`On days with ${o.tag}, your ${o.metric} averaged ${o.withTag} vs ${o.without} without (an observation, not a cause).`);
    return parts.join(' ');
  }
  return 'Done.';
}

let counter = 0;

export class MockModel implements ModelClient {
  readonly modelId = 'mock';

  async converse({ system, messages, tools }: ConverseInput): Promise<ConverseOutput> {
    const last = messages[messages.length - 1];
    const reply = (content: ContentBlock[], stopReason = 'end_turn'): ConverseOutput => ({
      message: { role: 'assistant', content },
      stopReason,
      usage: { inputTokens: 0, outputTokens: 0 },
    });

    // No tools offered: the summaries job wants text. Phrase the stats with the template.
    if (tools.length === 0) {
      const prompt = last.content.map((b) => ('text' in b ? b.text : '')).join('');
      const at = prompt.indexOf(STATS_MARKER);
      if (at < 0) return reply([{ text: 'Nothing to summarize.' }]);
      return reply([{ text: templateSummary(JSON.parse(prompt.slice(at + STATS_MARKER.length)) as SummaryInput) }]);
    }

    // Second turn: a tool ran, so answer from its result.
    const toolResult = last.content.find((b) => 'toolResult' in b);
    if (toolResult && 'toolResult' in toolResult) {
      const name = findToolName(messages, toolResult.toolResult.toolUseId);
      return reply([{ text: answerFrom(name, toolResult.toolResult.content) }]);
    }

    const hasImage = last.content.some((b) => 'image' in b);
    const typed = last.content.map((b) => ('text' in b ? b.text : '')).join(' ').trim();
    const text = hasImage && typed === PHOTO_ONLY_PROMPT ? '' : typed;
    const { date: today, time: now } = clockFrom(system);
    const toolUseId = `mock-${++counter}`;

    if (!hasImage && looksLikeQuestion(text)) {
      const range = rangeFrom(text, today);
      if (STATS_WORDS.test(text) || /\b(sleep|skin|energy)\b/i.test(text)) {
        return reply([{ toolUse: { toolUseId, name: 'get_stats', input: range } }], 'tool_use');
      }
      const after = /\bafter\b/i.test(text) ? parseClock(text) : null;
      const before = /\bbefore\b/i.test(text) ? parseClock(text) : null;
      const input = { ...range, tags: tagsIn(text), ...(after && { afterTime: after }), ...(before && { beforeTime: before }) };
      return reply([{ toolUse: { toolUseId, name: 'query_entries', input } }], 'tool_use');
    }

    if (!text && !hasImage) return reply([{ text: 'Tell me what you ate, or ask about your logs.' }]);
    return reply([{ toolUse: { toolUseId, name: 'log_entry', input: extract(text, hasImage, today, now) } }], 'tool_use');
  }
}

function findToolName(messages: Message[], toolUseId: string): string {
  for (const m of messages) {
    for (const b of m.content) if ('toolUse' in b && b.toolUse.toolUseId === toolUseId) return b.toolUse.name;
  }
  return 'unknown';
}
