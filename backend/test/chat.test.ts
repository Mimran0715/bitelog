import { beforeEach, describe, expect, it } from 'vitest';
import { runChat, type ChatOptions } from '../src/chat/run';
import { MemoryRepo } from '../src/lib/repo';
import { MockModel } from '../src/model/mock';
import { ModelBusyError, type ModelClient } from '../src/model/types';
import { seedData } from '../src/seed-data';

const TZ = 'America/Chicago';
const NOW = new Date('2026-12-14T22:00:00Z');
let repo: MemoryRepo;

beforeEach(async () => {
  repo = new MemoryRepo();
  await repo.seed('u1', seedData(TZ, NOW));
});

const chat = (text: string, overrides: Partial<ChatOptions> = {}) =>
  runChat({
    userId: 'u1',
    repo,
    model: new MockModel(),
    request: { messages: [{ role: 'user', text }], timezone: TZ },
    limits: { maxTokens: 300, historyTurns: 4, dailyModelCalls: 50 },
    usageKey: 'user#u1',
    now: NOW,
    ...overrides,
  });

describe('chat routing (mock model)', () => {
  it('turns a meal description into a draft without saving it', async () => {
    const before = (await repo.listEntries('u1', '2026-12-14', '2026-12-14')).length;
    const res = await chat('I had ramen with a soft egg for lunch');
    expect(res.draft).toBeDefined();
    expect(res.draft!.mealType).toBe('lunch');
    expect(res.draft!.items.map((i) => i.name)).toContain('ramen');
    expect(res.draft!.tags).toContain('gluten');
    expect((await repo.listEntries('u1', '2026-12-14', '2026-12-14')).length).toBe(before);
  });

  it('answers a question from the data via query_entries', async () => {
    const res = await chat('How many days this week did I have caffeine after 3pm?');
    expect(res.draft).toBeUndefined();
    const data = res.data as any;
    expect(data.tags).toEqual(['caffeine']);
    expect(data.afterTime).toBe('15:00');
    expect(res.reply).toContain(`${data.matchingDays} of 7 days`);
    expect(res.disclaimer).toMatch(/not medical advice/);
  });

  it('uses get_stats for goal questions', async () => {
    const res = await chat('How am I doing on my sleep goal?');
    expect(res.reply).toMatch(/Restful sleep: target met on \d+ of the last 7 days/);
  });
});

describe('cost and failure guards', () => {
  it('stops at the daily model-call cap with a friendly message', async () => {
    const limits = { maxTokens: 300, historyTurns: 4, dailyModelCalls: 2 };
    await chat('How many days did I have dairy?', { limits }); // 2 calls: tool + answer
    const res = await chat('I had toast', { limits });
    expect(res.reply).toMatch(/today's limit/);
    expect(res.draft).toBeUndefined();
  });

  it('offers an unanalyzed draft when the model is unavailable', async () => {
    const down: ModelClient = { modelId: 'down', converse: async () => { throw new ModelBusyError('ThrottlingException'); } };
    const res = await chat('A bagel with cream cheese', { model: down });
    expect(res.draft).toMatchObject({ text: 'A bagel with cream cheese', needsReview: true, items: [] });
  });

  it('does not offer a draft for a question when the model is unavailable', async () => {
    const down: ModelClient = { modelId: 'down', converse: async () => { throw new Error('boom'); } };
    const res = await chat('What did I eat yesterday?', { model: down });
    expect(res.draft).toBeUndefined();
  });

  it('flags a draft when the model returns malformed tool input', async () => {
    const sloppy: ModelClient = {
      modelId: 'sloppy',
      converse: async () => ({
        stopReason: 'tool_use',
        message: { role: 'assistant', content: [{ toolUse: { toolUseId: 't1', name: 'log_entry', input: { items: 'pizza' } } }] },
      }),
    };
    const res = await chat('pizza', { model: sloppy });
    expect(res.draft).toMatchObject({ needsReview: true, text: 'pizza' });
    expect(res.draft!.rawModelOutput).toContain('pizza');
  });
});

describe('mock extraction details', () => {
  it('uses the usual hour for a named meal with no time', async () => {
    const res = await chat('ramen for lunch');
    expect(res.draft).toMatchObject({ localTime: '12:30' });
    expect(res.draft!.tags).not.toContain('late meal');
  });

  it('treats a photo with no text as photo-only', async () => {
    const res = await chat('', { photo: { key: 'uploads/u1/a.jpg', bytes: new Uint8Array([1]) } });
    expect(res.draft!.items[0].name).toMatch(/photo/);
    expect(res.draft!.confidence.items).toBeLessThan(0.2);
    expect(res.draft!.photoKey).toBe('uploads/u1/a.jpg');
  });
});

it('lets a database failure surface as an error (not "AI busy")', async () => {
  const broken = Object.assign(new MemoryRepo(), {
    takeModelCall: async () => {
      throw new Error('DynamoDB unreachable');
    },
  });
  await expect(chat('toast', { repo: broken })).rejects.toThrow('DynamoDB unreachable');
});
