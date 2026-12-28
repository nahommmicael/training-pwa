import { describe, expect, it } from 'vitest';
import nativePlugin from '../../../ios/App/App/ShareCardPlugin.swift?raw';
import { shareBrand, shareFileName, shareDimensions } from '../shareCards';

describe('share card formats', () => {
  it('brands both web and native PNG exports with OMUS', () => {
    expect(shareBrand).toBe('OMUS');
    for (const format of ['story', 'post'] as const) {
      expect(shareFileName(format)).toBe(`omus-${format}.png`);
      expect(nativePlugin).toContain(shareFileName(format));
    }
  });

  it('exports exact social media ratios at high resolution', () => {
    expect(shareDimensions('story')).toEqual({ width: 1080, height: 1920 });
    expect(shareDimensions('post')).toEqual({ width: 1080, height: 1350 });
  });
});

import { workoutShareAtlas, shareHeatmap, shareClassification, shareFacts } from '../shareCards';
import { regionKeys } from '../../../shared/atlas/data';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import type { WorkoutLog } from '../../types/training';
import { dashboardData, localDay, weeklyInsightsList } from '../../components/progress/dashboardData';

const catalog = new Map(SEED_EXERCISES.map(exercise => [exercise.id, exercise]));
function logFor(id: string, exerciseId: string, date: number): WorkoutLog {
  const exercise = catalog.get(exerciseId)!;
  return {
    id, templateId: 'torso_a', templateTitle: 'TORSO A', startedAt: date - 1800000, finishedAt: date,
    durationSec: 1800, lowSleepMode: false, totalVolumeKg: 450, totalSets: 1,
    entries: [{ exerciseId, exerciseName: exercise.name, primaryMuscle: exercise.primaryMuscle,
      sets: [{ weightKg: 45, reps: 10, rir: 'limit' }], bestE1Rm: 60, isPr: true }],
  };
}

describe('share card muscle IDs and classification', () => {
  it('uses the completed torso workout, and maps chest to the mesh index even with a corrupt legacy muscle field', () => {
    const torso = logFor('torso', 'horizontal_chest_press', Date.now());
    torso.entries[0].primaryMuscle = 'quads';
    const summary = workoutShareAtlas(torso, catalog);
    const { levels, secondary } = shareHeatmap(summary, 'workout');
    expect(summary.total).toBe(1);
    expect(levels[regionKeys.indexOf('chest')]).toBeGreaterThan(0);
    expect(secondary[regionKeys.indexOf('front_delts')]).toBe(1);
    expect(secondary[regionKeys.indexOf('triceps')]).toBe(1);
    for (const id of ['quads', 'forearms'] as const) {
      expect(levels[regionKeys.indexOf(id)]).toBe(0);
      expect(secondary[regionKeys.indexOf(id)]).toBe(0);
    }
  });
  it('uses the selected progress period and leaves unrelated old leg work unpainted', () => {
    const now = new Date(2026, 11, 26, 12).getTime();
    const torso = logFor('torso', 'horizontal_chest_press', now);
    torso.entries[0].primaryMuscle = 'quads';
    const old = logFor('old', 'leg_press_mid', new Date(2026, 9, 1, 12).getTime());
    const { summary } = dashboardData([torso, old], catalog, localDay(now), 28);
    expect(shareHeatmap(summary, 28).levels[regionKeys.indexOf('quads')]).toBe(0);
    expect(shareHeatmap(summary, 28).levels[regionKeys.indexOf('chest')]).toBe(1);
  });
  it('requires an intermediate tier and at least three rated muscle groups', () => {
    expect(shareClassification(1, 6, 'de')).toBeUndefined();
    expect(shareClassification(3, 2, 'de')).toBeUndefined();
    expect(shareClassification(2, 3, 'de')).toBe('OMUS-Kraftstandard · Stufe 3/5');
    expect(shareClassification(3, 3, 'de')).toBe('OMUS-Kraftstandard · Stufe 4/5');
    expect(shareClassification(4, 3, 'de')).toBe('OMUS-Kraftstandard · Stufe 5/5');
    expect(shareClassification(4, 3, 'en')).toBe('OMUS strength standard · Level 5/5');
  });
});

it('keeps session averages and share highlights within the selected period', () => {
  const now = new Date(2026, 11, 26, 12).getTime();
  const today = localDay(now);
  const logs = [0, 1, 2, 3, 10].map(days => logFor(String(days), 'horizontal_chest_press', new Date(2026, 11, 26 - days, 12).getTime()));
  const { recent, summary } = dashboardData(logs, catalog, today, 7);
  const input = { recent, summary, goal: 3, completedThisWeek: 3, weekSets: 4, period: 7 as const, totalSessions: 5, today };
  expect(weeklyInsightsList(input)[0].replaceAll('\u00a0', ' ')).toBe('1,8 t · 4 Einheiten · Ø 450 kg');
  expect(weeklyInsightsList({ ...input, lang: 'en', massUnit: 'lbs' })[0].replaceAll('\u00a0', ' ')).toBe('3,968 lbs · 4 workouts · Ø 992 lbs');
  const card = { title: '', subtitle: '', stats: [], atlas: summary, female: false, tier: 3,
    language: 'en', period: 7, stone: 'beige', ratedGroups: 3, streakWeeks: 2 } as const;
  expect(shareFacts({ ...card, stats: [] })).toEqual(['Focus: Chest', '2-week streak']);
  expect(shareFacts({ ...card, stats: [], highlights: false })).toEqual([]);
});
