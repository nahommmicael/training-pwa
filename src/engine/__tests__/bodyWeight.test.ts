import { describe, expect, it } from 'vitest';
import { dailyWeights, type HealthWeight } from '../bodyWeight';
import { evaluateHealthFusion } from '../healthFusion';

const manual = { id: 'm', date: '2026-03-29', createdAt: new Date(2026, 2, 29, 8).getTime(), weightKg: 81 };
const health = (day: number, hour: number, weightKg = 82): HealthWeight =>
  ({ source: 'apple_health', timestamp: new Date(2026, 2, day, hour).getTime(), weightKg });

describe('local body weight', () => {
  it('works offline with legacy manual rows', () => {
    expect(dailyWeights([manual])[0]).toMatchObject({ weightKg: 81, source: 'manual' });
  });
  it('uses the newer local day regardless of source', () => {
    expect(dailyWeights([manual], [health(30, 0)]).at(-1)?.source).toBe('apple_health');
    expect(dailyWeights([manual], [health(28, 23)]).at(-1)?.source).toBe('manual');
  });
  it('preserves a manual correction against later imports on that day', () => {
    const rows = dailyWeights([{ ...manual, weightMeasuredAt: manual.createdAt + 1, weightKg: 80 }, manual], [health(29, 22)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].weightKg).toBe(80);
  });
  it('deduplicates repeated reads and picks the last reading per day', () => {
    expect(dailyWeights([], [health(29, 17, 83), health(29, 9), health(29, 9)])).toEqual([
      { ...health(29, 17, 83), date: manual.date },
    ]);
  });
  it('uses the manual correction in Health trend calculations too', () => {
    const result = evaluateHealthFusion({ language: 'de', now: new Date(2026, 2, 29, 20), logs: [], exercises: new Map(),
      bodyMetrics: [manual], snapshot: { state: 'partial', samples: [20,21,28,29].map(day => ({
        date: '2026-03-' + day, bodyweightKg: day === 29 ? 95 : 81,
      })) } });
    expect(result.weightChangeKg).toBe(0);
  });
});
