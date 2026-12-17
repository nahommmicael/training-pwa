import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import {
  calculateMuscleGroupLevels,
  calculateSinceDayOneGains,
  calculateWeeklyStreak,
  compareWithPreviousTemplateSession,
  evaluateStrengthLevel,
  getTodayTargetsInReach,
} from '../standards';
import type { WorkoutLog } from '../../types/training';

const exMap = new Map(SEED_EXERCISES.map((e) => [e.id, e]));

describe('80-kg strength standards & motivation engine', () => {
  it('classifies incline chest press across tiers and computes concrete next-tier distance', () => {
    const incline = exMap.get('incline_chest_press')!;

    // 35 kg x 8 = 44.3 e1RM (< 45 average -> Einsteiger, very close to Durchschnitt!)
    const beg = evaluateStrengthLevel({
      exercise: incline,
      weightKg: 35,
      reps: 8,
      userBodyweightKg: 80,
    });
    expect(beg.tier.id).toBe('beginner');
    expect(beg.nextTier?.id).toBe('average');
    expect(beg.deltaReps).toBe(1);

    // 55 kg x 10 = 73.3 e1RM (between 65 and 85 -> Fortgeschritten)
    const inter = evaluateStrengthLevel({
      exercise: incline,
      weightKg: 55,
      reps: 10,
      userBodyweightKg: 80,
    });
    expect(inter.tier.id).toBe('intermediate');
    expect(inter.nextTier?.id).toBe('athletic');
    expect(inter.progressPct).toBeGreaterThan(40);
    expect(inter.progressPct).toBeLessThan(60);

    // 70 kg x 10 = 93.3 e1RM (between 85 and 110 -> Athletisch)
    const ath = evaluateStrengthLevel({
      exercise: incline,
      weightKg: 70,
      reps: 10,
      userBodyweightKg: 80,
    });
    expect(ath.tier.id).toBe('athletic');
  });

  it('evaluates assisted pull-ups inversely (less assistance = higher tier)', () => {
    const pullup = exMap.get('assisted_pullup')!;
    const heavyHelp = evaluateStrengthLevel({
      exercise: pullup,
      weightKg: 35, // 45 kg effective load
      reps: 8,
      userBodyweightKg: 80,
    });
    const lightHelp = evaluateStrengthLevel({
      exercise: pullup,
      weightKg: 10, // 70 kg effective load -> 93 e1RM
      reps: 10,
      userBodyweightKg: 80,
    });
    expect(lightHelp.tier.index).toBeGreaterThan(heavyHelp.tier.index);
    expect(heavyHelp.distanceText).toContain('-10 kg Hilfe');
  });

  it('computes fair weekly streak (3+ workouts/week) without breaking mid-week', () => {
    // Anchor on a Thursday
    const thuNow = new Date('2026-12-17T18:00:00Z').getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const mkLog = (id: string, ts: number): WorkoutLog => ({
      id,
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: ts - 3000000,
      finishedAt: ts,
      durationSec: 3000,
      lowSleepMode: false,
      totalVolumeKg: 4000,
      totalSets: 15,
      entries: [],
    });

    // Previous week (Mon Dec 7 - Fri Dec 11): 3 workouts -> 1 streak week
    // Current week (Mon Dec 14): 1 workout so far -> still keeps previous week's streak alive!
    const logs = [
      mkLog('w1_1', new Date('2026-12-07T18:00:00Z').getTime()),
      mkLog('w1_2', new Date('2026-12-08T18:00:00Z').getTime()),
      mkLog('w1_3', new Date('2026-12-10T18:00:00Z').getTime()),
      mkLog('w2_1', thuNow - 2 * dayMs),
    ];

    const res = calculateWeeklyStreak(logs, thuNow);
    expect(res.streakWeeks).toBe(1);
    expect(res.currentWeekCount).toBe(1);
    expect(res.isCurrentWeekSecured).toBe(false);

    // Adding 2 more this week -> 2 consecutive weeks secured!
    logs.push(
      mkLog('w2_2', thuNow - dayMs),
      mkLog('w2_3', thuNow),
    );
    const res2 = calculateWeeklyStreak(logs, thuNow);
    expect(res2.streakWeeks).toBe(2);
    expect(res2.isCurrentWeekSecured).toBe(true);
  });

  it('computes day-one gains, muscle group levels, today missions, and session comparison', () => {
    const t1 = new Date('2026-12-10T18:00:00Z').getTime();
    const t2 = new Date('2026-12-17T18:00:00Z').getTime();

    const log1: WorkoutLog = {
      id: 'l1',
      templateId: 'torso_a',
      templateTitle: 'TORSO A · Obere Brust',
      startedAt: t1 - 2800000,
      finishedAt: t1,
      durationSec: 2800,
      lowSleepMode: false,
      totalVolumeKg: 1000,
      totalSets: 3,
      entries: [
        {
          exerciseId: 'incline_chest_press',
          exerciseName: 'Schräg-Brustpresse am Gerät',
          primaryMuscle: 'chest_upper',
          sets: [
            { weightKg: 40, reps: 10, rir: 'optimal' },
            { weightKg: 40, reps: 10, rir: 'optimal' },
            { weightKg: 40, reps: 10, rir: 'optimal' },
          ],
          bestE1Rm: 53.3,
          isPr: false,
        },
      ],
    };

    const log2: WorkoutLog = {
      id: 'l2',
      templateId: 'torso_a',
      templateTitle: 'TORSO A · Obere Brust',
      startedAt: t2 - 2800000,
      finishedAt: t2,
      durationSec: 2800,
      lowSleepMode: false,
      totalVolumeKg: 1400,
      totalSets: 9,
      entries: [
        {
          exerciseId: 'incline_chest_press',
          exerciseName: 'Schräg-Brustpresse am Gerät',
          primaryMuscle: 'chest_upper',
          sets: [
            { weightKg: 45, reps: 10, rir: 'optimal' },
            { weightKg: 45, reps: 10, rir: 'optimal' },
            { weightKg: 45, reps: 10, rir: 'optimal' },
          ],
          bestE1Rm: 60,
          isPr: true,
        },
        {
          exerciseId: 'pec_deck_butterfly',
          exerciseName: 'Butterfly am Gerät',
          primaryMuscle: 'chest',
          sets: [
            { weightKg: 35, reps: 12, rir: 'optimal' },
            { weightKg: 35, reps: 12, rir: 'optimal' },
            { weightKg: 35, reps: 12, rir: 'optimal' },
            { weightKg: 35, reps: 12, rir: 'optimal' },
            { weightKg: 35, reps: 12, rir: 'optimal' },
            { weightKg: 35, reps: 12, rir: 'optimal' },
          ],
          bestE1Rm: 49,
          isPr: false,
        },
      ],
    };

    const dayOne = calculateSinceDayOneGains([log1, log2], exMap, 80);
    expect(dayOne.totalWorkouts).toBe(2);
    expect(dayOne.topGains[0].exerciseId).toBe('incline_chest_press');
    expect(dayOne.topGains[0].deltaWeightKg).toBe(5);
    expect(dayOne.topGains[0].gainPct).toBeGreaterThan(10);

    const ranks = calculateMuscleGroupLevels([log1, log2], SEED_EXERCISES, 80);
    const chestGroup = ranks.groups.find((g) => g.id === 'chest')!;
    expect(chestGroup.hasData).toBe(true);
    expect(chestGroup.tier.id).toBe('average');

    const missions = getTodayTargetsInReach({
      template: SEED_TEMPLATES[0],
      logs: [log1, log2],
      exercisesMap: exMap,
      userBodyweightKg: 80,
    });
    expect(missions.length).toBeGreaterThan(0);
    expect(missions[0].tag).toContain('+2,5 kg');

    const cmp = compareWithPreviousTemplateSession({
      currentLog: log2,
      previousLogs: [log1],
      exercisesMap: exMap,
    });
    expect(cmp.volumeDeltaKg).toBe(400);
    expect(cmp.volumeDeltaPct).toBe(40);
    expect(cmp.newlyGreenMuscles).toContain('Brust (Fokus Obere)');
  });
});
