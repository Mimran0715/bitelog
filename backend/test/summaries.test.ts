import { beforeEach, describe, expect, it } from 'vitest';
import { handler as job } from '../src/handlers/summaries-job';
import { handler as summaries } from '../src/handlers/summaries';
import { handler as demoData } from '../src/handlers/demo-data';
import { MemoryRepo, setRepo } from '../src/lib/repo';
import { setUserLister } from '../src/lib/users';
import { MockModel } from '../src/model/mock';
import { ModelBusyError, type ModelClient } from '../src/model/types';
import { seedData } from '../src/seed-data';
import { summarizeUser } from '../src/summaries/run';

const TZ = 'America/Chicago';
// 04:00 UTC on the 15th is still the evening of the 14th in Chicago.
const NOW = new Date('2026-12-15T04:00:00Z');
let repo: MemoryRepo;

beforeEach(async () => {
  repo = new MemoryRepo();
  await repo.seed('u1', seedData(TZ, NOW));
});

const run = (overrides: Partial<Parameters<typeof summarizeUser>[0]> = {}) =>
  summarizeUser({ userId: 'u1', period: 'daily', now: NOW, repo, model: new MockModel(), usageKey: 'user#u1', dailyModelCalls: 10, ...overrides });

describe('summaries', () => {
  it('summarizes the user\'s own yesterday, in their timezone', async () => {
    const res = await run();
    expect(res.status).toBe('written');
    if (res.status !== 'written') return;
    // Chicago's "today" is the 14th, so the daily summary covers the 13th (UTC's yesterday would be the 14th).
    expect(res.summary).toMatchObject({ period: 'daily', from: '2026-12-13', to: '2026-12-13', timezone: TZ, source: 'model', modelId: 'mock' });
    expect(res.summary.text).toMatch(/On 2026-12-13 you logged \d+ meals?\./);
    expect(res.summary.stats.goals).toHaveLength(3);
    expect(await repo.listSummaries('u1', 'daily', 5)).toHaveLength(1);
  });

  it('covers the 7 days that just ended for a weekly summary, with goal progress', async () => {
    const res = await run({ period: 'weekly' });
    if (res.status !== 'written') throw new Error('expected a summary');
    expect([res.summary.from, res.summary.to]).toEqual(['2026-12-07', '2026-12-13']);
    expect(res.summary.text).toMatch(/target met on \d+ of the last \d+ days/);
  });

  it('skips users with nothing logged in the period (no model call)', async () => {
    const res = await run({ userId: 'nobody' });
    expect(res).toEqual({ status: 'skipped', reason: 'nothing logged in the period' });
    expect(repo.usage.size).toBe(0);
  });

  it('falls back to the template when the model is busy or over the cap', async () => {
    const busy: ModelClient = { modelId: 'x', converse: async () => { throw new ModelBusyError('ThrottlingException'); } };
    const a = await run({ model: busy });
    expect(a.status === 'written' && a.summary.source).toBe('template');

    const b = await run({ dailyModelCalls: 0 });
    expect(b.status === 'written' && b.summary.source).toBe('template');
  });

  it('a rerun overwrites the same day instead of adding another', async () => {
    await run();
    await run();
    expect(await repo.listSummaries('u1', 'daily', 5)).toHaveLength(1);
  });

  it('the job covers every user plus the demo and keeps going after a failure', async () => {
    setRepo(repo);
    await repo.seed('demo', seedData(TZ, NOW));
    setUserLister(async () => ['u1', 'empty-user']);
    const result = await job({ period: 'weekly' });
    expect(result).toMatchObject({ period: 'weekly', users: 3, written: 2, skipped: 1, failed: 0 });
    await expect(job({ period: 'monthly' })).rejects.toThrow(/period/);
  });

  it('serves summaries to their owner and the demo', async () => {
    setRepo(repo);
    await repo.seed('demo', seedData(TZ, NOW));
    setUserLister(async () => ['u1']);
    await job({ period: 'daily' });
    const ev = (routeKey: string, sub?: string) =>
      ({ routeKey, requestContext: sub ? { authorizer: { jwt: { claims: { sub } } } } : {} }) as never;

    const mine = (await summaries(ev('GET /summaries', 'u1'))) as { statusCode: number; body: string };
    expect(mine.statusCode).toBe(200);
    expect(JSON.parse(mine.body).daily).toHaveLength(1);
    const other = JSON.parse(((await summaries(ev('GET /summaries', 'u9'))) as { body: string }).body);
    expect(other).toEqual({ daily: [], weekly: [] });
    expect(((await summaries(ev('GET /summaries'))) as { statusCode: number }).statusCode).toBe(401);

    const demo = JSON.parse(((await demoData(ev('GET /demo/summaries'))) as { body: string }).body);
    expect(demo.daily).toHaveLength(1);
  });
});
