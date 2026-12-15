import { config } from '../config';
import type { Repo } from '../lib/repo';
import { looksLikeQuestion } from './intent';
import { ModelBusyError, type ContentBlock, type Message, type ModelClient } from '../model/types';
import { DISCLAIMER, type ChatRequest, type ChatResponse } from '../shared/schema';
import { toLocal } from '../shared/time';
import { PHOTO_ONLY_PROMPT, systemPrompt } from './prompt';
import { TOOL_SPECS, emptyExtraction, runTool, type ToolContext } from './tools';

// The tool-use loop for one chat message:
//   1. Send the system prompt, recent history and the new message (+ photo) to the model.
//   2. If it asks for a tool, run it and send the result back.
//   3. Stop when the model answers in text, or right away after log_entry
//      (the confirmation card is the answer, so a second model call isn't needed).
// Every model call first takes one unit from a daily counter in DynamoDB.

const MAX_MODEL_CALLS = 3;

export type ChatOptions = {
  userId: string;
  repo: Repo;
  model: ModelClient;
  request: ChatRequest;
  /** `key` is the S3 object for a signed-in upload; demo photos arrive inline and have none. */
  photo?: { key?: string; bytes: Uint8Array };
  limits: { maxTokens: number; historyTurns: number; dailyModelCalls: number };
  /** DynamoDB counter key, e.g. `demo` (shared) or `user#<sub>`. */
  usageKey: string;
  now?: Date;
};

const LOG_REPLY = "Here's what I picked up. Check the details and save when they look right.";
const CAP_REPLY = "You've reached today's limit for AI replies. It resets at midnight UTC.";
const BUSY_REPLY = "The AI is busy right now, so I couldn't analyze that.";

export async function runChat(opts: ChatOptions): Promise<ChatResponse> {
  const { request, limits } = opts;
  const now = toLocal(opts.now ?? new Date(), request.timezone);
  const latest = request.messages[request.messages.length - 1];
  const text = latest.role === 'user' ? latest.text.trim() : '';

  const ctx: ToolContext = {
    userId: opts.userId,
    repo: opts.repo,
    today: now.date,
    timezone: request.timezone,
    text,
    photoKey: opts.photo?.key,
    modelId: opts.model.modelId,
  };

  // Short history only: older turns cost tokens and rarely matter for logging.
  const history: Message[] = request.messages
    .slice(0, -1)
    .slice(-limits.historyTurns)
    .filter((m) => m.text.trim())
    .map((m) => ({ role: m.role, content: [{ text: m.text }] }));
  // Converse requires the conversation to start with a user turn.
  while (history[0]?.role === 'assistant') history.shift();

  const newMessage: ContentBlock[] = [];
  if (opts.photo) newMessage.push({ image: { format: 'jpeg', bytes: opts.photo.bytes } });
  newMessage.push({ text: text || PHOTO_ONLY_PROMPT });
  const messages: Message[] = [...history, { role: 'user', content: newMessage }];

  let lastData: unknown;
  for (let call = 0; call < MAX_MODEL_CALLS; call++) {
    if (!(await opts.repo.takeModelCall(opts.usageKey, limits.dailyModelCalls))) {
      return { reply: CAP_REPLY, data: lastData, disclaimer: DISCLAIMER };
    }

    // Only model failures are softened below; a database error still becomes a 500.
    let out;
    try {
      out = await opts.model.converse({
        system: systemPrompt(now, request.timezone),
        messages,
        tools: TOOL_SPECS,
        maxTokens: limits.maxTokens,
      });
    } catch (err) {
      log({ msg: 'model_error', error: String(err), busy: err instanceof ModelBusyError });
      return modelUnavailable(opts, text, now);
    }
    log({ msg: 'model_call', user: opts.usageKey, call, stopReason: out.stopReason, ...out.usage });
    messages.push(out.message);

    const toolUses = out.message.content.flatMap((b) => ('toolUse' in b ? [b.toolUse] : []));
    if (toolUses.length === 0) {
      const reply = out.message.content.map((b) => ('text' in b ? b.text : '')).join('').trim();
      return { reply: reply || "Sorry, I didn't catch that.", data: lastData, disclaimer: DISCLAIMER };
    }

    const results: ContentBlock[] = [];
    for (const use of toolUses) {
      const outcome = await runTool(use.name, use.input, ctx);
      log({ msg: 'tool_call', tool: use.name, isError: Boolean(outcome.isError), needsReview: outcome.draft?.needsReview });
      if (outcome.draft) return { reply: LOG_REPLY, draft: outcome.draft, disclaimer: DISCLAIMER };
      lastData = outcome.result;
      results.push({ toolResult: { toolUseId: use.toolUseId, content: outcome.result, isError: outcome.isError } });
    }
    messages.push({ role: 'user', content: results });
  }
  return { reply: "Sorry, I couldn't finish that one. Try asking more simply.", data: lastData, disclaimer: DISCLAIMER };
}

/**
 * The model failed (throttled, out of quota, network). Never lose a meal: if
 * the message looks like a log, offer it as a draft flagged for review.
 */
function modelUnavailable(opts: ChatOptions, text: string, now: { date: string; time: string }): ChatResponse {
  if ((text || opts.photo) && !looksLikeQuestion(text)) {
    return {
      reply: `${BUSY_REPLY} You can still save it as-is and fill in the details.`,
      draft: {
        ...emptyExtraction(now.date),
        localTime: now.time,
        text,
        timezone: opts.request.timezone,
        photoKey: opts.photo?.key,
        modelId: opts.model.modelId,
        needsReview: true,
        reviewReason: 'Not analyzed: the AI was unavailable.',
      },
      disclaimer: DISCLAIMER,
    };
  }
  return { reply: `${BUSY_REPLY} Please try again in a minute.`, disclaimer: DISCLAIMER };
}

/** Structured JSON log line; CloudWatch Logs Insights can query these fields. */
function log(fields: Record<string, unknown>) {
  if (config.dataStore !== 'memory' || process.env.LOG_LOCAL) console.log(JSON.stringify(fields));
}
