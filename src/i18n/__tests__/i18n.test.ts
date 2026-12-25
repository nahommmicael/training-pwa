import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import { evaluateStrengthLevel } from '../../engine/standards';
import { summarize } from '../../../shared/atlas/data';
import {
  formatLocaleDate,
  formatLocaleNumber,
  getMessages,
  localizeExerciseName,
  localizeTemplateText,
  resolveLanguage,
} from '../index';
import { EXERCISE_NAMES } from '../catalog';

describe('i18n foundation (DE/EN)', () => {
  it('resolves explicit language choices cleanly', () => {
    expect(resolveLanguage('de')).toBe('de');
    expect(resolveLanguage('en')).toBe('en');
  });

  it('provides matching top-level and nested keys for DE and EN with no German leftovers', () => {
    const collectKeys = (obj: Record<string, unknown>, prefix = ''): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        v && typeof v === 'object'
          ? collectKeys(v as Record<string, unknown>, `${prefix}${k}.`)
          : [`${prefix}${k}`],
      );
    expect(collectKeys(getMessages('en') as unknown as Record<string, unknown>).sort()).toEqual(
      collectKeys(getMessages('de') as unknown as Record<string, unknown>).sort(),
    );
    expect(getMessages('de').tabs.progress).toBe('Verlauf');
    expect(getMessages('en').tabs.progress).toBe('Progress');
  });

  it('formats numbers and dates according to the active locale', () => {
    expect(formatLocaleNumber(17.5, 'de')).toBe('17,5');
    expect(formatLocaleNumber(17.5, 'en')).toBe('17.5');
    const date = new Date(2026, 11, 24, 12, 0, 0);
    expect(formatLocaleDate(date, 'de', { day: 'numeric', month: 'short' })).toContain('24');
    expect(formatLocaleDate(date, 'en', { day: 'numeric', month: 'short' })).toContain('Dec');
  });

  it('provides English translations for every built-in seed exercise and preserves custom names', () => {
    const missing = SEED_EXERCISES.filter((ex) => !EXERCISE_NAMES.en?.[ex.id]).map((ex) => ex.id);
    expect(missing).toEqual([]);
    expect(localizeExerciseName('horizontal_chest_press', 'Horizontale Brustpresse am Gerät', 'en')).toBe(
      'Horizontal Chest Press Machine',
    );
    expect(localizeExerciseName('custom_my_ex', 'Mein Spezial-Kabelzug', 'en')).toBe(
      'Mein Spezial-Kabelzug',
    );
    expect(localizeTemplateText('Ganzkörper A', 'en')).toBe('Full Body A');
    expect(localizeTemplateText('Amagedon', 'en')).toBe('Amagedon');
  });

  it('scales female strength standards fairly and credits 0.5x fractional secondary sets', () => {
    const bench = SEED_EXERCISES.find((ex) => ex.id === 'barbell_bench_press')!;
    expect(bench).toBeTruthy();
    const maleLvl = evaluateStrengthLevel({ exercise: bench, weightKg: 60, reps: 8, userBodyweightKg: 75, female: false });
    const femaleLvl = evaluateStrengthLevel({ exercise: bench, weightKg: 60, reps: 8, userBodyweightKg: 64, female: true });
    expect(femaleLvl.progressPct).toBeGreaterThan(maleLvl.progressPct);

    const atlasSummary = summarize([
      {
        day: 1,
        entries: [{ name: bench.name, main: 'chest', secondary: ['triceps', 'front_delts'], sets: 4 }],
      },
    ]);
    const triceps = atlasSummary.rows.find((r) => r.id === 'triceps')!;
    expect(triceps.sets).toBe(0);
    expect(triceps.involved).toBe(4);
    expect(triceps.effectiveSets).toBe(2);
  });
});
