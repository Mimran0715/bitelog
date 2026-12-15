import {
  ApiError,
  FunctionCallingConfigMode,
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
} from '@google/genai';
import { ModelBusyError, type ContentBlock, type ConverseInput, type ConverseOutput, type Message, type ModelClient } from './types';

// Google Gemini adapter (official @google/genai SDK). It maps the
// provider-neutral messages in ./types to Gemini's format:
//   system prompt  -> systemInstruction
//   assistant      -> role "model"
//   photo          -> inlineData (base64 JPEG)
//   tool specs     -> functionDeclarations, with our JSON Schemas as-is (parametersJsonSchema)
//   toolUse        -> functionCall, toolResult -> functionResponse
// The model id is a config value (MODEL_ID), and the API key is fetched lazily
// (SSM in AWS, an env var locally), so a missing key fails one request, not the cold start.

/** The one SDK call this adapter makes; tests swap in a stub. */
export type Generate = (params: GenerateContentParameters) => Promise<GenerateContentResponse>;

/** Per-call limit. The chat Lambda allows 29s for up to 3 calls, and a timeout is handled like a 429. */
const TIMEOUT_MS = 12_000;

/** HTTP statuses that mean "busy or out of quota, try later": rate limit / free-tier quota, overloaded, timeout. */
const BUSY_STATUSES = new Set([429, 500, 503, 504]);

/** Gemini only returns call ids on newer models; ids we make up are never sent back. */
const LOCAL_ID = 'local-';

export function toGeminiContents(messages: Message[]): Content[] {
  // functionResponse needs the function's name, which our toolResult blocks don't carry.
  const toolNames = new Map<string, string>();
  for (const m of messages) for (const b of m.content) if ('toolUse' in b) toolNames.set(b.toolUse.toolUseId, b.toolUse.name);

  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: m.content.map((block): Part => {
      if ('text' in block) return { text: block.text };
      if ('image' in block) {
        return { inlineData: { mimeType: 'image/jpeg', data: Buffer.from(block.image.bytes).toString('base64') } };
      }
      if ('toolUse' in block) {
        const { toolUseId, name, input, signature } = block.toolUse;
        return {
          functionCall: { ...(!toolUseId.startsWith(LOCAL_ID) && { id: toolUseId }), name, args: (input ?? {}) as Record<string, unknown> },
          // Gemini requires its thought signature back, unchanged, on the next turn of a function call.
          ...(signature && { thoughtSignature: signature }),
        };
      }
      const { toolUseId, content, isError } = block.toolResult;
      return {
        functionResponse: {
          ...(!toolUseId.startsWith(LOCAL_ID) && { id: toolUseId }),
          name: toolNames.get(toolUseId) ?? 'unknown',
          // Gemini's convention: put results under "output" and failures under "error".
          response: isError ? { error: content } : { output: content },
        },
      };
    }),
  }));
}

let localIds = 0;

export function fromGeminiResponse(res: GenerateContentResponse): ConverseOutput {
  const candidate = res.candidates?.[0];
  const content: ContentBlock[] = [];
  for (const part of candidate?.content?.parts ?? []) {
    if (part.thought) continue; // thought summaries aren't part of the answer
    if (part.functionCall?.name) {
      content.push({
        toolUse: {
          toolUseId: part.functionCall.id ?? `${LOCAL_ID}${++localIds}`,
          name: part.functionCall.name,
          input: part.functionCall.args ?? {},
          ...(part.thoughtSignature && { signature: part.thoughtSignature }),
        },
      });
    } else if (part.text) {
      content.push({ text: part.text });
    }
  }
  const usage = res.usageMetadata;
  return {
    message: { role: 'assistant', content },
    // The chat loop only looks for tool calls; this is for the logs.
    stopReason: content.some((b) => 'toolUse' in b) ? 'tool_use' : (candidate?.finishReason ?? res.promptFeedback?.blockReason ?? 'unknown').toLowerCase(),
    usage: {
      inputTokens: usage?.promptTokenCount ?? 0,
      outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
    },
  };
}

/** True for errors that mean "try again later": 429 RESOURCE_EXHAUSTED, 5xx, timeouts and dropped connections. */
export function isBusy(err: unknown): boolean {
  if (err instanceof ApiError) return BUSY_STATUSES.has(err.status);
  const name = (err as Error)?.name;
  return name === 'AbortError' || name === 'TimeoutError' || /fetch failed|ECONNRESET|ETIMEDOUT/i.test(String((err as Error)?.message));
}

/** The quota id from a 429 body (e.g. GenerateRequestsPerDayPerProjectPerModel-FreeTier), else the start of the message. */
function quotaReason(err: unknown): string {
  const message = String((err as Error)?.message ?? '');
  return /"quotaId":\s*"([^"]+)"/.exec(message)?.[1] ?? message.slice(0, 200);
}

export class GeminiModel implements ModelClient {
  private generate?: Generate;

  constructor(
    readonly modelId: string,
    private getApiKey: () => Promise<string>,
    generate?: Generate,
  ) {
    this.generate = generate;
  }

  private async client(): Promise<Generate> {
    if (!this.generate) {
      const ai = new GoogleGenAI({ apiKey: await this.getApiKey(), httpOptions: { timeout: TIMEOUT_MS } });
      this.generate = (params) => ai.models.generateContent(params);
    }
    return this.generate;
  }

  async converse({ system, messages, tools, maxTokens }: ConverseInput): Promise<ConverseOutput> {
    try {
      const generate = await this.client();
      const res = await generate({
        model: this.modelId,
        contents: toGeminiContents(messages),
        config: {
          systemInstruction: system,
          maxOutputTokens: maxTokens,
          // Extraction and phrasing need little reasoning; low thinking keeps calls fast and
          // leaves the output-token budget for the answer. Temperature stays at the model default,
          // which Google recommends for Gemini 3 and later.
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          // No tools (the summaries job) means plain text generation.
          ...(tools.length && {
            tools: [
              {
                functionDeclarations: tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parametersJsonSchema: t.inputSchema,
                })),
              },
            ],
            // VALIDATED: the model answers in text or calls a tool, and any call's arguments must match the
            // tool's JSON Schema (Gemini's structured output for function calls). Zod re-checks them anyway.
            toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.VALIDATED } },
          }),
        },
      });
      return fromGeminiResponse(res);
    } catch (err) {
      // Keep the reason (e.g. which free-tier quota ran out) for the logs; it never reaches the browser.
      if (isBusy(err)) throw new ModelBusyError(`gemini ${err instanceof ApiError ? err.status : (err as Error).name}: ${quotaReason(err)}`);
      throw err;
    }
  }
}
