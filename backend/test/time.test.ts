import { describe, expect, it } from 'vitest';
import { addDays, compactUtc, datesBetween, fromLocal, toLocal } from '../src/shared/time';

describe('time helpers', () => {
  it('converts wall-clock time to UTC across daylight saving', () => {
    expect(fromLocal('2026-07-01', '15:00', 'America/Chicago').toISOString()).toBe('2026-07-01T20:00:00.000Z'); // CDT, UTC-5
    expect(fromLocal('2026-12-01', '15:00', 'America/Chicago').toISOString()).toBe('2026-12-01T21:00:00.000Z'); // CST, UTC-6
    expect(fromLocal('2026-12-01', '09:30', 'Asia/Kolkata').toISOString()).toBe('2026-12-01T04:00:00.000Z');
  });

  it('round-trips through toLocal', () => {
    const instant = fromLocal('2026-03-08', '23:45', 'America/New_York');
    expect(toLocal(instant, 'America/New_York')).toMatchObject({ date: '2026-03-08', time: '23:45' });
  });

  it('does calendar math and sortable ids', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(datesBetween('2026-02-27', '2026-03-01')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
    expect(compactUtc(new Date('2026-12-14T19:30:05.123Z'))).toBe('20261214T193005Z');
  });
});
