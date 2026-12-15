import { beforeEach, describe, expect, it } from 'vitest';
import { buildDraft, runTool, type ToolContext } from '../src/chat/tools';
import { MemoryRepo } from '../src/lib/repo';
import { seedData } from '../src/seed-data';

const TZ = 'America/Chicago';
const NOW = new Date('2026-12-14T22:00:00Z'); // 16:00 in Chicago
let repo: MemoryRepo;
let ctx: ToolContext;

beforeEach(async () => {
  repo = new MemoryRepo();
  await repo.seed('u1', seedData(TZ, NOW));
  ctx = { userId: 'u1', repo, today: '2026-12-14', timezone: TZ, text: 'ramen for dinner', modelId: 'test' };
});

const validExtraction = {
  items: [{ name: 'ramen', quantity: '1 bowl' }],
  mealType: 'dinner',
  localDate: '2026-12-14',
  localTime: '20:30',
  tags: ['Gluten', 'high sodium'],
  symptoms: [],
  notes: null,
  nutrition: { calories: 700, protein: 25, carbs: 90, fat: 25 },
  confidence: { items: 0.9, mealType: 0.9, time: 0.7, tags: 0.8, nutrition: 0.4 },
};

describe('log_entry validation', () => {
  it('accepts valid output, normalizes tags and derives "late meal"', () => {
    const draft = buildDraft(validExtraction, ctx);
    expect(draft.needsReview).toBe(false);
    expect(draft.tags).toEqual(['gluten', 'high sodium', 'late meal']);
    expect(draft.text).toBe('ramen for dinner');
  });

  it('flags malformed output instead of throwing, keeping the raw text', () => {
    const draft = buildDraft({ items: 'ramen', mealType: 'second dinner' }, ctx);
    expect(draft.needsReview).toBe(true);
    expect(draft.text).toBe('ramen for dinner');
    expect(draft.rawModelOutput).toContain('second dinner');
    expect(draft.items).toEqual([]);
  });

  it('pulls a future date back to today and flags it', () => {
    const draft = buildDraft({ ...validExtraction, localDate: '2027-01-01' }, ctx);
    expect(draft.localDate).toBe('2026-12-14');
    expect(draft.needsReview).toBe(true);
  });
});

describe('query_entries', () => {
  it('counts caffeine after 3pm from the data, not the model', async () => {
    const { result } = (await runTool(
      'query_entries',
      { from: '2026-12-08', to: '2026-12-14', tags: ['caffeine'], afterTime: '15:00' },
      ctx,
    )) as { result: any };

    const expected = seedData(TZ, NOW).entries.filter(
      (e) => e.localDate >= '2026-12-08' && e.tags.includes('caffeine') && e.localTime! >= '15:00',
    );
    expect(result.matchingEntries).toBe(expected.length);
    expect(result.matchingDays).toBe(new Set(expected.map((e) => e.localDate)).size);
    expect(result.matchingEntries).toBeGreaterThan(0);
  });

  it('returns a tool error for a bad range instead of throwing', async () => {
    const out = await runTool('query_entries', { from: '2026-12-14', to: '2026-01-01' }, ctx);
    expect(out.isError).toBe(true);
  });
});

describe('get_stats', () => {
  it('reports goal progress and observations', async () => {
    const { result } = (await runTool('get_stats', { from: '2026-11-24', to: '2026-12-14', goal: 'sleep' }, ctx)) as { result: any };
    expect(result.goals).toHaveLength(1);
    expect(result.goals[0]).toMatchObject({ metric: 'sleep', windowDays: 7 });
    expect(result.meals).toBeGreaterThan(40);
    // The seed data makes late meals line up with worse sleep.
    expect(result.observations.some((o: any) => o.tag === 'late meal' && o.metric === 'sleep' && o.diff < 0)).toBe(true);
  });
});
