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

/** Synthetische Logs für Atlas-Last-Presets in der Vorschau-Sandbox (rein im Speicher). */
export function buildAtlasPresetLogs(
  preset: 'empty' | 'focus' | 'even' | 'high',
  exercisesMap: Map<string, Exercise>,
): WorkoutLog[] {
  if (preset === 'empty') return [];

  const now = Date.now();
  const makeEntry = (id: string, sets: number, kg: number, reps: number) => {
    const ex = exercisesMap.get(id);
    if (!ex) return null;
    return {
      exerciseId: ex.id,
      exerciseName: ex.name,
      primaryMuscle: ex.primaryMuscle,
      sets: Array.from({ length: sets }, () => ({ weightKg: kg, reps, rir: 'optimal' as const })),
      bestE1Rm: calculateE1Rm(kg, reps),
      isPr: false,
    };
  };

  const specs: Array<[string, number, number, number, number]> =
    preset === 'focus'
      ? [
          ['incline_chest_press', 5, 65, 10, 1],
          ['lat_pulldown_wide', 5, 67.5, 10, 1],
          ['cable_lateral_raise', 5, 10, 14, 2],
          ['hip_thrust_machine', 5, 95, 10, 2],
          ['preacher_curl', 3, 27.5, 12, 3],
        ]
      : preset === 'even'
        ? [
            ['incline_chest_press', 3, 52.5, 10, 2],
            ['lat_pulldown_wide', 3, 57.5, 10, 2],
            ['seated_cable_row_close', 3, 52.5, 10, 3],
            ['cable_lateral_raise', 3, 8.75, 14, 3],
            ['leg_press_mid', 3, 125, 10, 4],
            ['seated_leg_curl', 3, 40, 12, 4],
            ['hip_thrust_machine', 3, 75, 10, 4],
            ['overhead_cable_triceps', 2, 22.5, 12, 3],
            ['preacher_curl', 2, 25, 12, 3],
            ['ab_crunch_machine', 3, 35, 14, 2],
          ]
        : [
            ['incline_chest_press', 6, 80, 10, 0.5],
            ['horizontal_chest_press', 5, 85, 10, 0.5],
            ['lat_pulldown_wide', 6, 80, 10, 1],
            ['seated_cable_row_close', 6, 75, 10, 1],
            ['cable_lateral_raise', 6, 12.5, 14, 1],
            ['reverse_pec_deck', 4, 42.5, 14, 1.5],
            ['leg_press_mid', 6, 180, 10, 2],
            ['seated_leg_curl', 6, 55, 12, 2],
            ['hip_thrust_machine', 6, 130, 10, 2],
            ['leg_press_calf_raise', 5, 130, 14, 2],
            ['overhead_cable_triceps', 5, 32.5, 12, 1.5],
            ['preacher_curl', 5, 35, 12, 1.5],
            ['ab_crunch_machine', 5, 45, 14, 1],
          ];

  const out: WorkoutLog[] = [];
  specs.forEach(([id, sets, kg, reps, daysAgo], idx) => {
    const entry = makeEntry(id, sets, kg, reps);
    if (!entry) return;
    const finishedAt = now - daysAgo * 86400000;
    const totalVolumeKg = entry.sets.reduce((s, x) => s + x.weightKg * x.reps, 0);
    out.push({
      id: `preset_${preset}_${idx}`,
      profileId: 'preview_preset',
      templateId: `preset_${preset}`,
      templateTitle: preset.toUpperCase(),
      startedAt: finishedAt - 35 * 60 * 1000,
      finishedAt,
      durationSec: 35 * 60,
      lowSleepMode: false,
      totalSets: sets,
      totalVolumeKg,
      entries: [entry],
    });
  });
  return out;
}
