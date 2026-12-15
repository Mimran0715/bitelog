import { z } from 'zod';
import type { Repo } from '../lib/repo';
import { Draft, Extraction, LocalDate, LocalTime, MEAL_TYPES } from '../shared/schema';
import { summarize } from '../shared/stats';
import { KNOWN_TAGS, LATE_MEAL_FROM } from '../shared/tags';
import { addDays, datesBetween } from '../shared/time';
import type { ToolSpec } from '../model/types';

// The three tools the model can choose between. Each has:
//   - a JSON Schema the model sees (written by hand so it reads clearly), and
//   - a zod schema the server re-checks, because model output is untrusted.
// Tools only read data. Even log_entry just builds a draft for the user to
// confirm; saving is a separate POST /food-entries call from the browser.

const confidence = { type: 'number', minimum: 0, maximum: 1 };

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: 'log_entry',
    description:
      'Use when the user describes food or drink they had (text and/or photo). Extract structured fields. ' +
      'Never ask follow-up questions: make a best estimate and lower the matching confidence.',
    inputSchema: {
      type: 'object',
      required: ['items', 'mealType', 'localDate', 'localTime', 'tags', 'symptoms', 'notes', 'nutrition', 'confidence'],
      properties: {
        items: {
          type: 'array',
          description: 'Each food or drink, e.g. {"name":"ramen","quantity":"1 bowl"}',
          items: {
            type: 'object',
            required: ['name'],
            properties: { name: { type: 'string' }, quantity: { type: 'string' } },
          },
        },
        mealType: { type: 'string', enum: [...MEAL_TYPES] },
        localDate: { type: 'string', description: 'YYYY-MM-DD in the user timezone. Use today unless they say otherwise.' },
        localTime: {
          type: ['string', 'null'],
          description: 'HH:mm (24h) when it was eaten, approximate is fine ("lunch" is about 12:30). null if unknowable.',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: `Lowercase tags. Prefer: ${KNOWN_TAGS.filter((t) => t !== 'late meal').join(', ')}.`,
        },
        symptoms: { type: 'array', items: { type: 'string' }, description: 'Symptoms or feelings the user mentioned, e.g. bloating.' },
        notes: { type: ['string', 'null'], description: 'Any other detail worth keeping, else null.' },
        nutrition: {
          type: ['object', 'null'],
          description: 'Rough estimate for the whole meal, or null if there is too little to go on.',
          required: ['calories', 'protein', 'carbs', 'fat'],
          properties: { calories: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' } },
        },
        confidence: {
          type: 'object',
          description: '0 to 1 for each field group.',
          required: ['items', 'mealType', 'time', 'tags', 'nutrition'],
          properties: { items: confidence, mealType: confidence, time: confidence, tags: confidence, nutrition: confidence },
        },
      },
    },
  },
  {
    name: 'query_entries',
    description:
      'Fetch the user\'s logged entries in a date range, optionally filtered by tags, a text search and local time of day. ' +
      'Returns counts of matching entries and days. Use for questions like "how many days did I have caffeine after 3pm?".',
    inputSchema: {
      type: 'object',
      required: ['from', 'to'],
      properties: {
        from: { type: 'string', description: 'YYYY-MM-DD, inclusive' },
        to: { type: 'string', description: 'YYYY-MM-DD, inclusive' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Match entries with any of these tags.' },
        search: { type: 'string', description: 'Match entries whose foods contain this word, e.g. "ramen".' },
        afterTime: { type: 'string', description: 'HH:mm, only entries at or after this local time.' },
        beforeTime: { type: 'string', description: 'HH:mm, only entries before this local time.' },
      },
    },
  },
  {
    name: 'get_stats',
    description:
      'Computed statistics for a date range: meals, days logged, top tags, nutrition averages, check-in averages ' +
      '(skin, sleep, energy), goal progress and tag-vs-check-in observations. Use for goals, progress, trends and patterns.',
    inputSchema: {
      type: 'object',
      required: ['from', 'to'],
      properties: {
        from: { type: 'string', description: 'YYYY-MM-DD, inclusive' },
        to: { type: 'string', description: 'YYYY-MM-DD, inclusive' },
        goal: { type: 'string', description: 'Optional goal title or metric (skin, sleep, energy) to focus on.' },
      },
    },
  },
];

export type ToolContext = {
  userId: string;
  repo: Repo;
  /** Today in the user's timezone, YYYY-MM-DD. */
  today: string;
  timezone: string;
  text: string;
  photoKey?: string;
  modelId: string;
};

const MAX_RANGE_DAYS = 92;

const Range = z
  .object({ from: LocalDate, to: LocalDate })
  .refine((r) => r.from <= r.to, 'from must be on or before to')
  .refine((r) => datesBetween(r.from, r.to).length <= MAX_RANGE_DAYS, `range is limited to ${MAX_RANGE_DAYS} days`);

const QueryInput = z.intersection(
  Range,
  z.object({
    tags: z.array(z.string().toLowerCase()).max(10).optional(),
    search: z.string().max(60).optional(),
    afterTime: LocalTime.optional(),
    beforeTime: LocalTime.optional(),
  }),
);

const StatsInput = z.intersection(Range, z.object({ goal: z.string().max(60).optional() }));

/** Outcome of running one tool call. `draft` ends the chat turn with a confirmation card. */
export type ToolOutcome = { result: unknown; isError?: boolean; draft?: Draft };

export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  switch (name) {
    case 'log_entry':
      return { result: { status: 'draft shown to user for confirmation' }, draft: buildDraft(input, ctx) };
    case 'query_entries':
      return queryEntries(input, ctx);
    case 'get_stats':
      return getStats(input, ctx);
    default:
      return { result: { error: `Unknown tool ${name}` }, isError: true };
  }
}

/**
 * Validate the model's extraction. If it doesn't match the schema, keep the
 * user's text and the raw output, and flag the draft for review instead of
 * failing the request.
 */
export function buildDraft(input: unknown, ctx: Pick<ToolContext, 'today' | 'timezone' | 'text' | 'photoKey' | 'modelId'>): Draft {
  const base = { text: ctx.text, timezone: ctx.timezone, photoKey: ctx.photoKey, modelId: ctx.modelId };
  const parsed = Extraction.safeParse(input);

  if (!parsed.success) {
    return {
      ...emptyExtraction(ctx.today),
      ...base,
      needsReview: true,
      reviewReason: 'The AI response did not match the expected format. Please fill in the details.',
      rawModelOutput: JSON.stringify(input ?? null).slice(0, 4000),
    };
  }

  const e = parsed.data;
  const tags = new Set(e.tags);
  if (e.localTime && e.localTime >= LATE_MEAL_FROM) tags.add('late meal');
  const future = e.localDate > ctx.today;
  return {
    ...e,
    localDate: future ? ctx.today : e.localDate,
    tags: [...tags],
    ...base,
    needsReview: future,
    ...(future && { reviewReason: 'The date looked like it was in the future, so it was set to today.' }),
  };
}

export function emptyExtraction(today: string): Extraction {
  return {
    items: [],
    mealType: 'unknown',
    localDate: today,
    localTime: null,
    tags: [],
    symptoms: [],
    notes: null,
    nutrition: null,
    confidence: { items: 0, mealType: 0, time: 0, tags: 0, nutrition: 0 },
  };
}

function invalid(error: z.ZodError): ToolOutcome {
  return { result: { error: error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') }, isError: true };
}

async function queryEntries(input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const parsed = QueryInput.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const q = parsed.data;

  const entries = await ctx.repo.listEntries(ctx.userId, q.from, q.to);
  const search = q.search?.toLowerCase();
  const matches = entries.filter((e) => {
    if (q.tags?.length && !q.tags.some((t) => e.tags.includes(t))) return false;
    if (search && !`${e.text} ${e.items.map((i) => i.name).join(' ')}`.toLowerCase().includes(search)) return false;
    if (q.afterTime && !(e.localTime && e.localTime >= q.afterTime)) return false;
    if (q.beforeTime && !(e.localTime && e.localTime < q.beforeTime)) return false;
    return true;
  });

  return {
    result: {
      ...q,
      daysInRange: datesBetween(q.from, q.to).length,
      matchingEntries: matches.length,
      matchingDays: new Set(matches.map((e) => e.localDate)).size,
      // A compact list keeps the second model call small (and cheap).
      entries: matches.slice(-30).map((e) => ({
        date: e.localDate,
        time: e.localTime,
        items: e.items.map((i) => i.name),
        tags: e.tags,
      })),
    },
  };
}

async function getStats(input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const parsed = StatsInput.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { from, to, goal } = parsed.data;

  // Goal windows can reach back before `from`, so load up to 90 extra days of check-ins.
  const [entries, checkIns, allGoals] = await Promise.all([
    ctx.repo.listEntries(ctx.userId, from, to),
    ctx.repo.listCheckIns(ctx.userId, addDays(to, -90), to),
    ctx.repo.listGoals(ctx.userId),
  ]);
  const wanted = goal?.toLowerCase();
  const goals = wanted
    ? allGoals.filter((g) => g.metric === wanted || g.title.toLowerCase().includes(wanted) || g.id === goal)
    : allGoals;

  return { result: summarize(entries, checkIns, goals, from, to) };
}
