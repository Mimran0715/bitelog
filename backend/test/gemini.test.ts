import { ApiError, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';
import { describe, expect, it } from 'vitest';
import { runChat } from '../src/chat/run';
import { TOOL_SPECS } from '../src/chat/tools';
import { MemoryRepo } from '../src/lib/repo';
import { GeminiModel, type Generate } from '../src/model/gemini';
import { ModelBusyError } from '../src/model/types';
import { seedData } from '../src/seed-data';

// The Gemini adapter with a stubbed SDK call: no network, no key.

const TZ = 'America/Chicago';
const NOW = new Date('2026-12-14T22:00:00Z');
const noKey = async () => 'unused';

function stub(...responses: (Partial<GenerateContentResponse> | Error)[]) {
  const calls: GenerateContentParameters[] = [];
  const generate: Generate = async (params) => {
    calls.push(structuredClone(params));
    const next = responses.shift();
    if (!next) throw new Error('no more stub responses');
    if (next instanceof Error) throw next;
    return next as GenerateContentResponse;
  };
  return { calls, model: new GeminiModel('gemini-test', noKey, generate) };
}

const extraction = {
  items: [{ name: 'ramen', quantity: '1 bowl' }],
  mealType: 'lunch',
  localDate: '2026-12-14',
  localTime: '12:30',
  tags: ['gluten'],
  symptoms: [],
  notes: null,
  nutrition: null,
  confidence: { items: 0.9, mealType: 0.9, time: 0.6, tags: 0.8, nutrition: 0 },
};

async function chat(model: GeminiModel, text: string, photo?: Uint8Array) {
  const repo = new MemoryRepo();
  await repo.seed('u1', seedData(TZ, NOW));
  return runChat({
    userId: 'u1',
    repo,
    model,
    request: { messages: [{ role: 'user', text }], timezone: TZ, ...(photo && { photoKey: 'uploads/u1/a.jpg' }) },
    photo: photo && { key: 'uploads/u1/a.jpg', bytes: photo },
    limits: { maxTokens: 300, historyTurns: 4, dailyModelCalls: 50 },
    usageKey: 'user#u1',
    now: NOW,
  });
}

describe('Gemini adapter', () => {
  it('sends the system prompt, tools as JSON Schema and the photo as inline base64', async () => {
    const { calls, model } = stub({
      candidates: [{ content: { role: 'model', parts: [{ functionCall: { id: 'c1', name: 'log_entry', args: extraction } }] } }],
    });
    const res = await chat(model, '', new Uint8Array([0xff, 0xd8, 0xff]));

    const req = calls[0];
    expect(req.model).toBe('gemini-test');
    expect(req.config?.systemInstruction).toMatch(/BiteLog/);
    expect(req.config?.maxOutputTokens).toBe(300);
    const decls = (req.config?.tools?.[0] as { functionDeclarations: { name: string; parametersJsonSchema: unknown }[] })
      .functionDeclarations;
    expect(decls.map((d) => d.name)).toEqual(TOOL_SPECS.map((t) => t.name));
    expect(decls[0].parametersJsonSchema).toEqual(TOOL_SPECS[0].inputSchema); // same schema, same output shape
    const parts = (req.contents as { parts: Record<string, unknown>[] }[])[0].parts;
    expect(parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: '/9j/' } });

    // The function call's args become the same draft the frontend already knows.
    expect(res.draft).toMatchObject({ items: [{ name: 'ramen' }], mealType: 'lunch', modelId: 'gemini-test', needsReview: false });
  });

  it('returns tool results as functionResponse and keeps the thought signature', async () => {
    const { calls, model } = stub(
      {
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ functionCall: { id: 'c1', name: 'get_stats', args: { from: '2026-12-08', to: '2026-12-14' } }, thoughtSignature: 'sig-1' }],
            },
          },
        ],
      },
      { candidates: [{ content: { role: 'model', parts: [{ text: 'You logged meals on 7 of 7 days.' }] }, finishReason: 'STOP' as never }] },
    );
    const res = await chat(model, 'How am I doing this week?');
    expect(res.reply).toBe('You logged meals on 7 of 7 days.');

    const [modelTurn, toolTurn] = (calls[1].contents as { role: string; parts: Record<string, any>[] }[]).slice(-2);
    expect(modelTurn.role).toBe('model');
    expect(modelTurn.parts[0]).toMatchObject({ functionCall: { id: 'c1', name: 'get_stats' }, thoughtSignature: 'sig-1' });
    expect(toolTurn.role).toBe('user');
    expect(toolTurn.parts[0].functionResponse).toMatchObject({ id: 'c1', name: 'get_stats' });
    expect(toolTurn.parts[0].functionResponse.response.output.days).toBe(7);
  });

  it('sends no tools for plain text generation (the summaries job)', async () => {
    const { calls, model } = stub({ candidates: [{ content: { role: 'model', parts: [{ text: 'A fine week.' }] } }] });
    const out = await model.converse({ system: 's', messages: [{ role: 'user', content: [{ text: 'hi' }] }], tools: [], maxTokens: 50 });
    expect(out.message.content).toEqual([{ text: 'A fine week.' }]);
    expect(calls[0].config?.tools).toBeUndefined();
  });

  it.each([429, 503, 504])('turns HTTP %i into ModelBusyError', async (status) => {
    const { model } = stub(new ApiError({ status, message: 'RESOURCE_EXHAUSTED' }));
    await expect(model.converse({ system: 's', messages: [], tools: [], maxTokens: 10 })).rejects.toBeInstanceOf(ModelBusyError);
  });

  it('keeps the quota reason from a 429 for the logs', async () => {
    const body = '{"error":{"code":429,"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}';
    const { model } = stub(new ApiError({ status: 429, message: body }));
    await expect(model.converse({ system: 's', messages: [], tools: [], maxTokens: 10 })).rejects.toThrow(
      'gemini 429: GenerateRequestsPerDayPerProjectPerModel-FreeTier',
    );
  });

  it('does not hide other errors (bad key, bad request)', async () => {
    const { model } = stub(new ApiError({ status: 400, message: 'API key not valid' }));
    await expect(model.converse({ system: 's', messages: [], tools: [], maxTokens: 10 })).rejects.toBeInstanceOf(ApiError);
  });

  it('still offers the meal as a draft when Gemini is out of quota', async () => {
    const { model } = stub(new ApiError({ status: 429, message: 'RESOURCE_EXHAUSTED' }));
    const res = await chat(model, 'ramen for lunch');
    expect(res.reply).toMatch(/busy/);
    expect(res.draft).toMatchObject({ text: 'ramen for lunch', needsReview: true });
  });
});
