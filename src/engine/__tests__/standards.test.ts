import { describe, expect, it } from 'vitest';
import { chestSection, summarize } from '../../../shared/atlas/data';
import { symmetry } from '../../components/progress/dashboardData';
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
  it('classifies incline chest press honestly across tiers and computes concrete next-tier distance', () => {
    const incline = exMap.get('incline_chest_press')!;

    // Day-1 starter 35 kg x 10 = 46.7 e1RM (< 57 average -> honestly Einsteiger!)
    const beg = evaluateStrengthLevel({
      exercise: incline,
      weightKg: 35,
      reps: 10,
      userBodyweightKg: 80,
    });
    expect(beg.tier.id).toBe('beginner');
    expect(beg.nextTier?.id).toBe('average');

    // 60 kg x 10 = 80.0 e1RM (between 76 and 96 -> Fortgeschritten)
    const inter = evaluateStrengthLevel({
      exercise: incline,
      weightKg: 60,
      reps: 10,
      userBodyweightKg: 80,
    });
    expect(inter.tier.id).toBe('intermediate');
    expect(inter.nextTier?.id).toBe('athletic');
    expect(inter.progressPct).toBeGreaterThan(40);
    expect(inter.progressPct).toBeLessThan(60);

    // 75 kg x 10 = 100.0 e1RM (between 96 and 120 -> Athletisch)
    const ath = evaluateStrengthLevel({
      exercise: incline,
      weightKg: 75,
      reps: 10,
      userBodyweightKg: 80,
    });
    expect(ath.tier.id).toBe('athletic');
  });

  it('evaluates assisted pull-ups inversely and lets 0 kg assistance reach Elite cleanly', () => {
    const pullup = exMap.get('assisted_pullup')!;
    const heavyHelp = evaluateStrengthLevel({
      exercise: pullup,
      weightKg: 35, // 45 kg effective load -> 57 e1RM (< 66 Einsteiger)
      reps: 8,
      userBodyweightKg: 80,
    });
    const lightHelp = evaluateStrengthLevel({
      exercise: pullup,
      weightKg: 10, // 70 kg effective load -> 93.3 e1RM (Athletisch)
      reps: 10,
      userBodyweightKg: 80,
    });
    const freeElite = evaluateStrengthLevel({
      exercise: pullup,
      weightKg: 0, // 80 kg free pull-ups x 10 -> 106.7 e1RM (>= 105 Elite!)
      reps: 10,
      userBodyweightKg: 80,
    });
    const freeEight = evaluateStrengthLevel({
      exercise: pullup,
      weightKg: 0, // 80 kg x 8 -> 101.3 e1RM (Athletisch, never negative kg Hilfe!)
      reps: 8,
      userBodyweightKg: 80,
    });

    expect(lightHelp.tier.index).toBeGreaterThan(heavyHelp.tier.index);
    expect(heavyHelp.distanceText).toContain('kg weniger Hilfe');
    expect(freeElite.tier.id).toBe('elite');
    expect(freeEight.distanceText).not.toContain('kg Hilfe');
    expect(freeEight.distanceText).toContain('freie Wdh.');
  });

  it('includes bodyweight for Bulgarian Split Squats and realistic bodyweight rep tiers for leg raises', () => {
    const bss = exMap.get('bulgarian_split_squat')!;
    const bwOnly = evaluateStrengthLevel({
      exercise: bss,
      weightKg: 0, // 60 kg effective load on front leg x 10 = 80 e1RM (Einsteiger, NOT 0!)
      reps: 10,
      userBodyweightKg: 80,
    });
    const with8 = evaluateStrengthLevel({
      exercise: bss,
      weightKg: 8, // 68 kg effective load x 10 = 90.7 e1RM (Durchschnitt!)
      reps: 10,
      userBodyweightKg: 80,
    });
    expect(bwOnly.e1Rm).toBe(80);
    expect(bwOnly.tier.id).toBe('beginner');
    expect(with8.tier.id).toBe('average');

    const legRaise = exMap.get('captain_chair_leg_raise')!;
    const lr15 = evaluateStrengthLevel({
      exercise: legRaise,
      weightKg: 0, // 28 kg x 15 = 42 e1RM -> Fortgeschritten (NOT stuck in Durchschnitt!)
      reps: 15,
      userBodyweightKg: 80,
    });
    expect(lr15.tier.id).toBe('intermediate');
    expect(lr15.distanceText).toContain('saubere Wdh.');
  });

  it('computes a 3+ streak by default and a 2x/week streak when target is 2', () => {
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

    const logs = [
      mkLog('w1_1', new Date('2026-12-07T18:00:00Z').getTime()),
      mkLog('w1_2', new Date('2026-12-10T18:00:00Z').getTime()),
      mkLog('w2_1', thuNow - 2 * dayMs),
      mkLog('w2_2', thuNow),
    ];

    // Nur 2×/Woche: mit weeklyTarget=2 sind beide Wochen gesichert.
    const res2 = calculateWeeklyStreak(logs, thuNow, 2);
    expect(res2.streakWeeks).toBe(2);
    expect(res2.isCurrentWeekSecured).toBe(true);

    // Mit Default-Target 3 ist die Vorwoche (nur 2) nicht gesichert.
    const res3 = calculateWeeklyStreak(logs, thuNow);
    expect(res3.streakWeeks).toBe(0);
  });

  it('computes fair weekly streak (3+ workouts/week) without breaking mid-week', () => {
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
            { weightKg: 45, reps: 12, rir: 'optimal' },
            { weightKg: 45, reps: 12, rir: 'optimal' },
            { weightKg: 45, reps: 12, rir: 'optimal' },
          ],
          bestE1Rm: 63,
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

  it('ignores time-based exercises (Plank) in calculateSinceDayOneGains and scales female getTodayTargetsInReach', () => {
    const t1 = new Date('2026-12-10T18:00:00Z').getTime();
    const t2 = new Date('2026-12-17T18:00:00Z').getTime();
    const plankLogs: WorkoutLog[] = [
      {
        id: 'p1',
        templateId: 'torso_a',
        templateTitle: 'Core',
        startedAt: t1 - 1200000,
        finishedAt: t1,
        durationSec: 1200,
        lowSleepMode: false,
        totalVolumeKg: 0,
        totalSets: 2,
        entries: [
          {
            exerciseId: 'plank',
            exerciseName: 'Unterarmstütz (Plank)',
            primaryMuscle: 'abs',
            sets: [
              { weightKg: 0, reps: 45, rir: 'optimal' },
              { weightKg: 0, reps: 45, rir: 'optimal' },
            ],
            bestE1Rm: 0,
            isPr: false,
          },
        ],
      },
      {
        id: 'p2',
        templateId: 'torso_a',
        templateTitle: 'Core',
        startedAt: t2 - 1200000,
        finishedAt: t2,
        durationSec: 1200,
        lowSleepMode: false,
        totalVolumeKg: 0,
        totalSets: 2,
        entries: [
          {
            exerciseId: 'plank',
            exerciseName: 'Unterarmstütz (Plank)',
            primaryMuscle: 'abs',
            sets: [
              { weightKg: 0, reps: 60, rir: 'optimal' },
              { weightKg: 0, reps: 60, rir: 'optimal' },
            ],
            bestE1Rm: 0,
            isPr: false,
          },
        ],
      },
    ];

    const gains = calculateSinceDayOneGains(plankLogs, exMap, 64);
    expect(gains.topGains).toEqual([]);

    // Female 64 kg lifter at 30 kg x 10 (40.0 e1RM) on Incline Chest Press is +2 reps away from female Intermediate (41.5 e1RM),
    // whereas an 80 kg male at 30 kg x 10 is far below male Average (57 e1RM).
    const femaleNearTierLog: WorkoutLog = {
      id: 'f1',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: t2 - 1800000,
      finishedAt: t2,
      durationSec: 1800,
      lowSleepMode: false,
      totalVolumeKg: 900,
      totalSets: 3,
      entries: [
        {
          exerciseId: 'incline_chest_press',
          exerciseName: 'Schräg-Brustpresse am Gerät',
          primaryMuscle: 'chest_upper',
          sets: [
            { weightKg: 30, reps: 10, rir: 'optimal' },
            { weightKg: 30, reps: 10, rir: 'optimal' },
            { weightKg: 30, reps: 10, rir: 'optimal' },
          ],
          bestE1Rm: 40,
          isPr: false,
        },
      ],
    };

    const femaleMissions = getTodayTargetsInReach({
      template: SEED_TEMPLATES[0],
      logs: [femaleNearTierLog],
      exercisesMap: exMap,
      userBodyweightKg: 64,
      female: true,
    });
    const maleMissions = getTodayTargetsInReach({
      template: SEED_TEMPLATES[0],
      logs: [femaleNearTierLog],
      exercisesMap: exMap,
      userBodyweightKg: 80,
      female: false,
    });
    expect(femaleMissions.some((m) => m.exerciseId === 'incline_chest_press')).toBe(true);
    expect(maleMissions.some((m) => m.exerciseId === 'incline_chest_press')).toBe(false);
  });

  it('places neutral (Divers) strength thresholds cleanly between male and female and supports Paket 2 classics', () => {
    const inclineFly = SEED_EXERCISES.find((e) => e.id === 'incline_db_fly')!;
    const benchDips = SEED_EXERCISES.find((e) => e.id === 'bench_dips')!;
    expect(inclineFly).toBeTruthy();
    expect(benchDips).toBeTruthy();

    const male = evaluateStrengthLevel({
      exercise: inclineFly,
      weightKg: 12,
      reps: 10,
      userBodyweightKg: 80,
      bodyForm: 'male',
    });
    const neutral = evaluateStrengthLevel({
      exercise: inclineFly,
      weightKg: 12,
      reps: 10,
      userBodyweightKg: 72,
      bodyForm: 'neutral',
    });
    const female = evaluateStrengthLevel({
      exercise: inclineFly,
      weightKg: 12,
      reps: 10,
      userBodyweightKg: 64,
      bodyForm: 'female',
    });
    expect(neutral.thresholds[0]).toBeGreaterThan(female.thresholds[0]);
    expect(neutral.thresholds[0]).toBeLessThan(male.thresholds[0]);
    expect(Number.isFinite(neutral.progressPct)).toBe(true);

    const dipsZero = evaluateStrengthLevel({
      exercise: benchDips,
      weightKg: 0,
      reps: 12,
      userBodyweightKg: 72,
      bodyForm: 'neutral',
    });
    expect(dipsZero.e1Rm).toBeGreaterThan(0);
    expect(Number.isFinite(dipsZero.progressPct)).toBe(true);
  });

  it('validates all 125 built-in strength exercises across standards, time-based handling, chest sections, and symmetry', () => {
    const ids = SEED_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(SEED_EXERCISES.length);
    expect(SEED_EXERCISES.length).toBeGreaterThanOrEqual(125);

    for (const exercise of SEED_EXERCISES) {
      const weightKg = exercise.weightUnit === 'bodyweight_plus' ? 0 : (exercise.defaultStartKg ?? 20);
      const reps = exercise.isTimeBased ? 45 : 10;
      const result = evaluateStrengthLevel({
        exercise,
        weightKg,
        reps,
        userBodyweightKg: 80,
        bodyForm: 'male',
      });
      if (exercise.isTimeBased) {
        expect(result.e1Rm).toBe(0);
      } else {
        expect(result.e1Rm).toBeGreaterThan(0);
        expect(Number.isFinite(result.progressPct)).toBe(true);
        expect(result.thresholds.every((t) => Number.isFinite(t) && t > 0)).toBe(true);
      }
    }

    // Chest section classification for new Smith / Decline / High-to-Low exercises
    expect(chestSection('Multipresse-Schrägbankdrücken (30°)', 'smith_incline_press', true)).toBe('upper');
    expect(chestSection('Negativ-Bankdrücken (Decline)', 'decline_bench_press', false)).toBe('lower');
    expect(chestSection('Cable Flys von oben nach unten', 'high_to_low_cable_fly', false)).toBe('lower');
    expect(chestSection('Multipresse-Bankdrücken (Flach)', 'smith_bench_press', false)).toBe('middle');

    // Posterior-chain back extension must stay outside Upper-Body Push:Pull symmetry
    const backExt = SEED_EXERCISES.find((e) => e.id === 'back_extension_lower_back')!;
    expect(backExt.primaryMuscle).toBe('hamstrings');
    const sym = symmetry(
      summarize([
        {
          day: 1,
          entries: [{ name: backExt.name, main: 'hamstrings', secondary: ['glutes'], sets: 4 }],
        },
      ]),
    );
    expect(sym.push).toBe(0);
    expect(sym.pull).toBe(0);
    expect(sym.ham).toBe(4);
  });
});

it('counts consecutive calendar weeks when the spring DST week is 167 hours', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'Europe/Berlin';
  try {
    const monday = new Date(2026, 2, 23, 0);
    const nextMonday = new Date(2026, 2, 30, 0);
    expect((nextMonday.getTime() - monday.getTime()) / 3600000).toBe(167);
    const make = (id: string, date: Date): WorkoutLog => ({ id, templateId: 'torso_a', templateTitle: 'TORSO A', startedAt: date.getTime() - 300000, finishedAt: date.getTime(), durationSec: 300, lowSleepMode: false, totalVolumeKg: 100, totalSets: 1, entries: [] });
    const logs = [make('before', new Date(2026, 2, 29, 23, 45)), make('after', new Date(2026, 2, 30, 11))];
    expect(calculateWeeklyStreak(logs, new Date(2026, 2, 30, 12).getTime(), 1).streakWeeks).toBe(2);
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});
