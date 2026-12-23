import { calculateE1Rm } from '../../engine/progression';
import { toLocalDateKey } from '../../engine/schedule';
import type { BodyMetric, Exercise, WorkoutLog } from '../../types/training';

export type DemoProfileKind = 'real' | 'male' | 'female';

type DemoLiftSpec = {
  id: string;
  baseKg: number;
  stepKg: number;
  reps: number[];
  sets: number;
};

const MALE_DAYS: Array<{ code: string; title: string; lifts: DemoLiftSpec[] }> = [
  {
    code: 'TORSO A',
    title: 'Obere Brust, V-Form & Schulterbreite',
    lifts: [
      { id: 'incline_chest_press', baseKg: 45, stepKg: 2.5, reps: [9, 10, 10, 11, 10, 11], sets: 3 },
      { id: 'lat_pulldown_wide', baseKg: 52.5, stepKg: 2.5, reps: [10, 10, 10, 10, 10, 10], sets: 3 },
      { id: 'cable_lateral_raise', baseKg: 7.5, stepKg: 1.25, reps: [12, 13, 14, 14, 15, 16], sets: 4 },
      { id: 'chest_supported_machine_row', baseKg: 40, stepKg: 2.5, reps: [9, 10, 10, 11, 11, 12], sets: 3 },
      { id: 'pec_deck_butterfly', baseKg: 45, stepKg: 2.5, reps: [11, 12, 12, 13, 13, 14], sets: 3 },
    ],
  },
  {
    code: 'LIMBS A',
    title: 'Quads, Beinbeuger, Arme & Waden',
    lifts: [
      { id: 'leg_press_mid', baseKg: 115, stepKg: 5, reps: [10, 10, 11, 11, 10, 12], sets: 3 },
      { id: 'seated_leg_curl', baseKg: 35, stepKg: 2.5, reps: [10, 11, 11, 12, 12, 12], sets: 3 },
      { id: 'cable_triceps_pushdown_rope', baseKg: 22.5, stepKg: 2.5, reps: [10, 11, 12, 11, 12, 13], sets: 3 },
      { id: 'bayesian_cable_curl', baseKg: 12.5, stepKg: 1.25, reps: [10, 11, 11, 12, 12, 13], sets: 3 },
      { id: 'leg_press_calf_raise', baseKg: 90, stepKg: 5, reps: [12, 13, 14, 14, 15, 15], sets: 3 },
    ],
  },
  {
    code: 'TORSO B',
    title: 'Brustdichte, Rückentiefe & 3D-Schulter',
    lifts: [
      { id: 'horizontal_chest_press', baseKg: 50, stepKg: 2.5, reps: [9, 10, 10, 11, 11, 12], sets: 3 },
      { id: 'seated_cable_row_close', baseKg: 50, stepKg: 2.5, reps: [8, 9, 9, 10, 10, 11], sets: 3 },
      { id: 'shoulder_press_machine', baseKg: 32.5, stepKg: 2.5, reps: [9, 9, 10, 10, 11, 11], sets: 3 },
      { id: 'close_grip_pulldown', baseKg: 50, stepKg: 2.5, reps: [9, 10, 10, 11, 11, 12], sets: 3 },
      { id: 'kneeling_cable_crunch', baseKg: 30, stepKg: 2.5, reps: [12, 13, 14, 14, 15, 16], sets: 3 },
    ],
  },
  {
    code: 'LIMBS B',
    title: 'Gesäß, Beinbeuger, Quads & Arme',
    lifts: [
      { id: 'db_rdl', baseKg: 22.5, stepKg: 2.5, reps: [9, 10, 10, 11, 11, 12], sets: 3 },
      { id: 'leg_press_high', baseKg: 110, stepKg: 5, reps: [10, 11, 11, 12, 12, 13], sets: 3 },
      { id: 'leg_extension', baseKg: 45, stepKg: 2.5, reps: [11, 12, 12, 13, 13, 14], sets: 3 },
      { id: 'overhead_cable_triceps', baseKg: 20, stepKg: 2.5, reps: [10, 11, 11, 12, 12, 13], sets: 3 },
      { id: 'cable_rope_hammer_curl', baseKg: 15, stepKg: 1.25, reps: [10, 11, 11, 12, 12, 13], sets: 3 },
    ],
  },
];

const FEMALE_DAYS: Array<{ code: string; title: string; lifts: DemoLiftSpec[] }> = [
  {
    code: 'LOWER A',
    title: 'Gesäß-Fokus, Beinbeuger & Core',
    lifts: [
      { id: 'leg_press_high', baseKg: 85, stepKg: 5, reps: [10, 11, 11, 12, 11, 13], sets: 4 },
      { id: 'db_rdl', baseKg: 15, stepKg: 2.5, reps: [10, 10, 11, 11, 12, 12], sets: 3 },
      { id: 'bulgarian_split_squat', baseKg: 10, stepKg: 2, reps: [9, 10, 10, 11, 11, 12], sets: 3 },
      { id: 'seated_leg_curl', baseKg: 27.5, stepKg: 2.5, reps: [11, 11, 11, 11, 11, 11], sets: 3 },
      { id: 'kneeling_cable_crunch', baseKg: 22.5, stepKg: 2.5, reps: [12, 13, 14, 14, 15, 16], sets: 3 },
    ],
  },
  {
    code: 'UPPER A',
    title: 'Rücken, Schultern & Haltung',
    lifts: [
      { id: 'lat_pulldown_wide', baseKg: 35, stepKg: 2.5, reps: [10, 10, 11, 11, 12, 12], sets: 3 },
      { id: 'incline_chest_press', baseKg: 22.5, stepKg: 2.5, reps: [9, 10, 10, 11, 11, 12], sets: 3 },
      { id: 'seated_cable_row_close', baseKg: 32.5, stepKg: 2.5, reps: [10, 11, 11, 12, 12, 13], sets: 3 },
      { id: 'cable_lateral_raise', baseKg: 5, stepKg: 1.25, reps: [12, 13, 14, 14, 15, 16], sets: 3 },
      { id: 'cable_triceps_pushdown_rope', baseKg: 15, stepKg: 2.5, reps: [11, 12, 12, 13, 13, 14], sets: 2 },
    ],
  },
  {
    code: 'LOWER B',
    title: 'Quads, Gesäß & Waden',
    lifts: [
      { id: 'leg_press_mid', baseKg: 80, stepKg: 5, reps: [10, 11, 11, 12, 12, 13], sets: 4 },
      { id: 'leg_extension', baseKg: 32.5, stepKg: 2.5, reps: [11, 12, 12, 13, 13, 14], sets: 3 },
      { id: 'seated_leg_curl', baseKg: 27.5, stepKg: 2.5, reps: [10, 11, 11, 12, 12, 13], sets: 3 },
      { id: 'leg_press_calf_raise', baseKg: 65, stepKg: 5, reps: [12, 13, 14, 14, 15, 16], sets: 3 },
    ],
  },
];

export function buildDemoProfile(
  kind: Exclude<DemoProfileKind, 'real'>,
  exercisesMap: Map<string, Exercise>,
): { logs: WorkoutLog[]; metrics: BodyMetric[] } {
  const daysSpec = kind === 'male' ? MALE_DAYS : FEMALE_DAYS;
  const weekOffsets = kind === 'male' ? [0, 1, 3, 4] : [0, 2, 4]; // Mon/Tue/Thu/Fri vs Mon/Wed/Fri
  const now = new Date();
  now.setHours(18, 0, 0, 0);
  const todayDayOfWeek = (now.getDay() + 6) % 7; // 0 = Mon
  const currentMonday = new Date(now);
  currentMonday.setDate(now.getDate() - todayDayOfWeek);

  const logs: WorkoutLog[] = [];
  const weeksTotal = 8;

  for (let w = weeksTotal - 1; w >= 0; w--) {
    const progressIdx = Math.min(5, Math.floor(((weeksTotal - 1 - w) * 6) / weeksTotal));
    weekOffsets.forEach((dow, dayIdx) => {
      const dt = new Date(currentMonday);
      dt.setDate(currentMonday.getDate() - w * 7 + dow);
      if (dt.getTime() > now.getTime()) return;

      const tpl = daysSpec[dayIdx % daysSpec.length];
      const entries: WorkoutLog['entries'] = [];
      let totalSets = 0;
      let totalVolumeKg = 0;

      for (const spec of tpl.lifts) {
        const ex = exercisesMap.get(spec.id);
        if (!ex) continue;
        const bumps = Math.floor(progressIdx / 3);
        const kg = spec.baseKg + bumps * spec.stepKg;
        const reps = spec.reps[progressIdx] ?? 10;
        const sets = Array.from({ length: spec.sets }, (_, sIdx) => ({
          weightKg: kg,
          reps: Math.max(6, reps - (sIdx === spec.sets - 1 ? 1 : 0)),
          rir: 'optimal' as const,
        }));
        const bestE1Rm = Math.max(...sets.map((s) => calculateE1Rm(s.weightKg, s.reps)));
        totalSets += sets.length;
        totalVolumeKg += sets.reduce((sum, s) => sum + s.weightKg * s.reps, 0);
        entries.push({
          exerciseId: ex.id,
          exerciseName: ex.name,
          primaryMuscle: ex.primaryMuscle,
          sets,
          bestE1Rm,
          isPr: w === 0 && progressIdx === 5,
        });
      }

      const finishedAt = dt.getTime();
      logs.push({
        id: `demo_${kind}_${w}_${dayIdx}`,
        profileId: `demo_${kind}`,
        planId: `demo_plan_${kind}`,
        planRevision: 1,
        startedAt: finishedAt - 52 * 60 * 1000,
        finishedAt,
        durationSec: 52 * 60,
        templateId: `demo_tpl_${dayIdx}`,
        templateTitle: tpl.code,
        lowSleepMode: false,
        totalSets,
        totalVolumeKg,
        entries,
      });
    });
  }

  // Generate 42 days of realistic weight & weekly circumferences
  const metrics: BodyMetric[] = [];
  const startWeight = kind === 'male' ? 81.4 : 63.2;
  const startWaist = kind === 'male' ? 85.5 : 70.5;
  for (let i = 41; i >= 0; i--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - i);
    const step = 41 - i;
    const wIdx = Math.floor(step / 7);
    const weightKg = Math.round((startWeight - step * 0.032 + Math.sin(step * 0.9) * 0.24) * 10) / 10;
    const waistCm =
      step % 7 === 0 ? Math.round((startWaist - wIdx * 0.25) * 10) / 10 : undefined;
    const extraMeasures =
      step % 14 === 0
        ? kind === 'female'
          ? {
              hip: Math.round((96.0 + wIdx * 0.2) * 10) / 10,
              thigh: Math.round((56.2 + wIdx * 0.12) * 10) / 10,
            }
          : {
              chest: Math.round((101.0 + wIdx * 0.25) * 10) / 10,
              arm: Math.round((35.5 + wIdx * 0.15) * 10) / 10,
            }
        : undefined;
    metrics.push({
      id: `demo_bm_${kind}_${step}`,
      profileId: `demo_${kind}`,
      date: toLocalDateKey(dt),
      weightKg,
      waistCm,
      extraMeasures,
      createdAt: dt.getTime(),
    });
  }

  return { logs, metrics };
}
