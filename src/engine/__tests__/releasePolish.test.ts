import { describe, expect, it } from 'vitest';
import { confirmedLog, swipeAxis, swipeOutcome } from '../../components/progress/HistorySwipe';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import { evaluateStrengthLevel } from '../standards';
import { strengthReference } from '../strengthReference';
import { PRO_OVERRIDE_KEY, readStoredOverride, resolveOverride, writeStoredOverride } from '../storekit/ProProvider';
import shader from '../../../shared/atlas/atlasRenderer.ts?raw';

describe('history gesture', () => {
  it('ignores jitter and prioritizes vertical scrolling', () => {
    expect(swipeAxis(4, 5)).toBe('pending');
    expect(swipeAxis(15, 14)).toBe('scroll');
    expect(swipeAxis(-20, 3)).toBe('horizontal');
    expect(swipeOutcome(20, 330)).toBe('close');
    expect(swipeOutcome(83, 330)).toBe('open');
    expect(swipeOutcome(250, 330)).toBe('confirm');
  });
  it('requires the pending row even after a complete swipe', () => {
    expect(confirmedLog(undefined, 'b')).toBe(false);
    expect(confirmedLog('a', 'b')).toBe(false);
    expect(confirmedLog('b', 'b')).toBe(true);
  });
});

describe('strength references and prestige', () => {
  it('uses the destination material in both shaders from pulse onset', () => {
    expect(shader.match(/prestige, pulse,/g)).toHaveLength(2);
    for (const [index, material] of ['jade', 'bronze', 'silver', 'gold'].entries()) {
      expect(shader).toContain(`targetTier > ${index + .5} ? ${material}Bright`);
    }
    expect(shader).not.toContain('vec3(1.0, 0.72, 0.28) * 1.35');
  });
  it('keeps increasing upper gaps across calibrations at 80 kg', () => {
    const exercise = SEED_EXERCISES.find(ex => ex.id === 'barbell_bench_press')!;
    for (const [bodyForm, expected] of [
      ['male', [65, 97.2, 131.1, 172.2]],
      ['female', [40.3, 60.3, 81.3, 106.8]],
      ['neutral', [52.7, 78.7, 106.2, 139.5]],
    ] as const) {
      const result = evaluateStrengthLevel({ exercise, bodyForm, weightKg: 80, reps: 1, userBodyweightKg: 80 });
      expect(result.thresholds).toEqual(expected);
      const [a,b,c,d] = result.thresholds;
      expect(d-c).toBeGreaterThan(c-b);
      expect(c-b).toBeGreaterThan(b-a);
    }
  });
  it('interpolates only for supported references and real body weights', () => {
    const bench = 'barbell_bench_press';
    expect(strengthReference(bench, 'male', 100, 80)).toBe(50);
    expect(strengthReference(bench, 'male', 110, 80)).toBe(65);
    expect(strengthReference(bench, 'female', 60, 80)).toBe(50);
    expect(strengthReference(bench, 'male', 210, 80)).toBe(95);
    expect(strengthReference(bench, 'neutral', 100, 80)).toBeUndefined();
    expect(strengthReference(bench, 'male', 100)).toBeUndefined();
    expect(strengthReference('custom', 'male', 100, 80)).toBeUndefined();
  });
});

it('ignores forced Pro and Free outside debug builds', () => {
  for (const mode of ['pro', 'free'] as const) {
    expect(resolveOverride(false, mode)).toBe('auto');
    expect(resolveOverride(true, mode)).toBe(mode);
  }
});

it('persists and resets dev Pro override only in debug builds', () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  writeStoredOverride(true, storage, 'pro');
  expect(data.get(PRO_OVERRIDE_KEY)).toBe('pro');
  expect(readStoredOverride(true, storage)).toBe('pro');
  expect(readStoredOverride(false, storage)).toBe('auto');

  writeStoredOverride(false, storage, 'auto');
  expect(data.get(PRO_OVERRIDE_KEY)).toBe('pro');

  writeStoredOverride(true, storage, 'auto');
  expect(data.has(PRO_OVERRIDE_KEY)).toBe(false);
  expect(readStoredOverride(true, storage)).toBe('auto');
});
