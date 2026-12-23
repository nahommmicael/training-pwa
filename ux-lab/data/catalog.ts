import { SEED_EXERCISES, SEED_TEMPLATES } from '../../src/db/seedPlanV2';
import { MUSCLE_LABELS, type MuscleGroup, type TemplateSlot } from '../../src/types/training';

type CatalogEntry = {
  name: string;
  muscle: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  isUnilateral: boolean;
  stepKg: number;
};

// Multi-user catalog additions inside ux-lab (leaves src/db/seedPlanV2.ts untouched)
const EXTRA_EXERCISES: [string, CatalogEntry][] = [
  [
    'hip_thrust_machine',
    {
      name: 'Hip Thrusts (Maschine / Langhantel)',
      muscle: MUSCLE_LABELS.glutes,
      primaryMuscle: 'glutes',
      secondaryMuscles: ['hamstrings', 'quads'],
      isUnilateral: false,
      stepKg: 5,
    },
  ],
  [
    'hip_abduction_machine',
    {
      name: 'Abduktoren-Maschine (Gesäß)',
      muscle: MUSCLE_LABELS.glutes,
      primaryMuscle: 'glutes',
      secondaryMuscles: [],
      isUnilateral: false,
      stepKg: 2.5,
    },
  ],
];

export const catalog = new Map<string, CatalogEntry>([
  ...SEED_EXERCISES.map(
    ({ id, name, primaryMuscle, secondaryMuscles, isUnilateral, stepKg }): [string, CatalogEntry] => [
      id,
      {
        name: name.replace('Technogym ', ''),
        muscle: MUSCLE_LABELS[primaryMuscle],
        primaryMuscle,
        secondaryMuscles,
        isUnilateral,
        stepKg,
      },
    ],
  ),
  ...EXTRA_EXERCISES,
]);

export const exercise = (id: string) => catalog.get(id)!;
export const weekdays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const examples = [
  [0],
  [0, 3],
  [0, 2, 4],
  [0, 1, 3, 4],
  [0, 1, 2, 3, 4],
  [0, 1, 2, 3, 4, 5],
  [0, 1, 2, 3, 4, 5, 6],
];
export const dayText = (days: number[]) => days.map((i) => weekdays[i]).join(' · ');

export const templates = {
  two: [
    'Ganzkörper A/B',
    'Für alle, die zweimal pro Woche den ganzen Körper ausgewogen trainieren möchten.',
  ],
  three: [
    'Ganzkörper A/B/C',
    'Für regelmäßig Trainierende mit drei kürzeren, ausgewogenen Einheiten pro Woche.',
  ],
  glute_three: [
    'Unterkörper & Glutes (3×)',
    'Zwei starke Bein-/Gesäß-Tage plus ein kompakter Oberkörper-Tag für Haltung und Definition.',
  ],
  upper_lower: [
    'Upper / Lower (Ausgewogen)',
    'Der 4-Tage-Klassiker für gleichmäßigen Muskelaufbau am gesamten Körper mit je 2× Frequenz.',
  ],
  glute_four: [
    'Lower / Upper (Glute & Beine)',
    'Vier Einheiten mit Fokus auf Gesäß, Beinform und Core plus ausgewogenem Oberkörper.',
  ],
  split: [
    'Aesthetic Torso/Limbs',
    'Vier Einheiten mit Schwerpunkt auf oberer Brust, V-Form und Schulterbreite.',
  ],
  ppl_ul: [
    'Push / Pull / Legs · Upper / Lower',
    'Fünf Tage für Fortgeschrittene mit hoher Erholungskapazität und maximaler Abwechslung.',
  ],
} as const;

export type Template = keyof typeof templates;
export const templateKeys = Object.keys(templates) as Template[];
export type Level = 'Einstieg' | 'Basis' | 'Aufbau';
export type LabSessionMode = 'normal' | 'low_sleep' | 'express';
export type Slot = TemplateSlot;
export type Unit = { code: string; name: string; slots: Slot[]; time: string };
export type Plan = { name: string; days: number[]; units: Unit[]; level: string };
export const total = (u: Unit) => u.slots.reduce((sum, s) => sum + s.targetSets, 0);
export const muscles = (u: Unit) =>
  [...new Set(u.slots.map((s) => exercise(s.primaryExerciseId).muscle))].join(' · ');
export const splitGear =
  'Maschinen, Kabelzug mit Griffen, Schrägbank, Kurzhanteln, Scott-Bank und Beinhebestation';

export const alternatives: Record<string, string[]> = {
  leg_press_mid: ['hack_squat'],
  leg_press_high: ['leg_press_mid'],
  hip_thrust_machine: ['glute_hyperextension', 'leg_press_high'],
  hip_abduction_machine: ['bulgarian_split_squat'],
  horizontal_chest_press: ['incline_chest_press'],
  incline_chest_press: ['horizontal_chest_press'],
  chest_supported_machine_row: ['seated_cable_row_close'],
  lat_machine: ['lat_pulldown_wide', 'close_grip_pulldown'],
  seated_leg_curl: ['lying_leg_curl'],
  machine_lateral_raise: ['incline_db_lateral_raise'],
  ab_crunch_machine: ['kneeling_cable_crunch'],
  standing_calf_raise: ['leg_press_calf_raise'],
  overhead_cable_triceps: ['cable_triceps_pushdown_rope'],
  preacher_curl: ['bayesian_cable_curl'],
  shoulder_press_machine: ['seated_db_shoulder_press'],
  reverse_pec_deck: ['face_pulls'],
};

const cycle = [
  [
    'leg_press_mid',
    'horizontal_chest_press',
    'chest_supported_machine_row',
    'seated_leg_curl',
    'machine_lateral_raise',
  ],
  ['incline_chest_press', 'leg_press_high', 'lat_machine', 'seated_leg_curl', 'ab_crunch_machine'],
  [
    'lat_machine',
    'leg_press_mid',
    'horizontal_chest_press',
    'seated_leg_curl',
    'standing_calf_raise',
  ],
];

type UnitSpec = {
  code: string;
  name: string;
  items: [id: string, sets: number, min: number, max: number, rest: number, warmup?: boolean][];
};

const STRUCTURED_PLANS: Record<'glute_three' | 'upper_lower' | 'glute_four' | 'ppl_ul', UnitSpec[]> = {
  glute_three: [
    {
      code: 'LA',
      name: 'Unterkörper A · Glutes',
      items: [
        ['hip_thrust_machine', 3, 8, 12, 150, true],
        ['leg_press_high', 3, 8, 12, 150, true],
        ['seated_leg_curl', 2, 10, 15, 90],
        ['hip_abduction_machine', 3, 12, 16, 75],
        ['leg_press_calf_raise', 2, 10, 15, 75],
      ],
    },
    {
      code: 'OK',
      name: 'Oberkörper · Haltung',
      items: [
        ['lat_pulldown_wide', 3, 8, 12, 120, true],
        ['incline_chest_press', 2, 8, 12, 120, true],
        ['chest_supported_machine_row', 3, 8, 12, 120],
        ['cable_lateral_raise', 3, 12, 16, 75],
        ['ab_crunch_machine', 3, 10, 15, 75],
      ],
    },
    {
      code: 'LB',
      name: 'Unterkörper B · Rückseite',
      items: [
        ['db_rdl', 3, 8, 12, 120, true],
        ['bulgarian_split_squat', 2, 8, 12, 120],
        ['glute_hyperextension', 3, 10, 15, 90],
        ['hip_abduction_machine', 3, 12, 16, 75],
        ['captain_chair_leg_raise', 2, 8, 16, 75],
      ],
    },
  ],
  upper_lower: [
    {
      code: 'UA',
      name: 'Oberkörper A',
      items: [
        ['incline_chest_press', 3, 8, 12, 150, true],
        ['lat_pulldown_wide', 3, 8, 12, 120, true],
        ['chest_supported_machine_row', 3, 8, 12, 120],
        ['cable_lateral_raise', 3, 12, 16, 75],
        ['overhead_cable_triceps', 2, 10, 15, 60],
        ['preacher_curl', 2, 10, 14, 60],
      ],
    },
    {
      code: 'LA',
      name: 'Unterkörper A',
      items: [
        ['leg_press_mid', 3, 8, 12, 150, true],
        ['seated_leg_curl', 3, 10, 15, 90],
        ['leg_extension', 2, 10, 15, 90],
        ['leg_press_calf_raise', 3, 10, 15, 75],
        ['ab_crunch_machine', 3, 10, 15, 75],
      ],
    },
    {
      code: 'UB',
      name: 'Oberkörper B',
      items: [
        ['horizontal_chest_press', 3, 8, 12, 150, true],
        ['seated_cable_row_close', 3, 8, 12, 120, true],
        ['shoulder_press_machine', 2, 8, 12, 120],
        ['close_grip_pulldown', 3, 8, 12, 120],
        ['reverse_pec_deck', 3, 12, 16, 75],
      ],
    },
    {
      code: 'LB',
      name: 'Unterkörper B',
      items: [
        ['db_rdl', 3, 8, 12, 120, true],
        ['leg_press_high', 3, 8, 12, 150, true],
        ['hip_adduction_machine', 2, 12, 16, 75],
        ['standing_calf_raise', 3, 10, 15, 75],
        ['captain_chair_leg_raise', 3, 8, 16, 75],
      ],
    },
  ],
  glute_four: [
    {
      code: 'LA',
      name: 'Lower A · Glutes & Form',
      items: [
        ['hip_thrust_machine', 3, 8, 12, 150, true],
        ['leg_press_high', 3, 8, 12, 150, true],
        ['seated_leg_curl', 3, 10, 15, 90],
        ['hip_abduction_machine', 3, 12, 16, 75],
        ['leg_press_calf_raise', 2, 10, 15, 75],
      ],
    },
    {
      code: 'UA',
      name: 'Upper A · V-Form & Schulter',
      items: [
        ['lat_pulldown_wide', 3, 8, 12, 120, true],
        ['incline_chest_press', 2, 8, 12, 120, true],
        ['chest_supported_machine_row', 3, 8, 12, 120],
        ['cable_lateral_raise', 3, 12, 16, 75],
        ['ab_crunch_machine', 3, 10, 15, 75],
      ],
    },
    {
      code: 'LB',
      name: 'Lower B · Beine & Stretch',
      items: [
        ['db_rdl', 3, 8, 12, 120, true],
        ['bulgarian_split_squat', 3, 8, 12, 120],
        ['glute_hyperextension', 3, 10, 15, 90],
        ['hip_adduction_machine', 2, 12, 16, 75],
        ['hip_abduction_machine', 2, 12, 16, 75],
      ],
    },
    {
      code: 'UB',
      name: 'Upper B · Rücken & Arme',
      items: [
        ['seated_cable_row_close', 3, 8, 12, 120, true],
        ['shoulder_press_machine', 2, 8, 12, 120],
        ['close_grip_pulldown', 3, 8, 12, 120],
        ['reverse_pec_deck', 2, 12, 16, 75],
        ['cable_triceps_pushdown_rope', 2, 10, 15, 60],
        ['captain_chair_leg_raise', 3, 8, 16, 75],
      ],
    },
  ],
  ppl_ul: [
    {
      code: 'P1',
      name: 'Push',
      items: [
        ['incline_chest_press', 3, 8, 12, 150, true],
        ['horizontal_chest_press', 2, 8, 12, 120],
        ['shoulder_press_machine', 2, 8, 12, 120],
        ['cable_lateral_raise', 3, 12, 16, 75],
        ['overhead_cable_triceps', 3, 10, 15, 60],
      ],
    },
    {
      code: 'P2',
      name: 'Pull',
      items: [
        ['lat_pulldown_wide', 3, 8, 12, 120, true],
        ['chest_supported_machine_row', 3, 8, 12, 120, true],
        ['reverse_pec_deck', 3, 12, 16, 75],
        ['preacher_curl', 3, 10, 14, 60],
        ['ab_crunch_machine', 3, 10, 15, 75],
      ],
    },
    {
      code: 'L1',
      name: 'Legs',
      items: [
        ['leg_press_mid', 3, 8, 12, 150, true],
        ['seated_leg_curl', 3, 10, 15, 90],
        ['leg_extension', 2, 10, 15, 90],
        ['leg_press_calf_raise', 3, 10, 15, 75],
      ],
    },
    {
      code: 'UP',
      name: 'Upper',
      items: [
        ['low_to_high_cable_fly', 3, 10, 15, 90],
        ['seated_cable_row_close', 3, 8, 12, 120, true],
        ['close_grip_pulldown', 3, 8, 12, 120],
        ['machine_lateral_raise', 3, 12, 16, 75],
        ['cable_triceps_pushdown_rope', 2, 10, 15, 60],
        ['bayesian_cable_curl', 2, 10, 15, 60],
      ],
    },
    {
      code: 'LO',
      name: 'Lower',
      items: [
        ['db_rdl', 3, 8, 12, 120, true],
        ['leg_press_high', 3, 8, 12, 150, true],
        ['hip_adduction_machine', 2, 12, 16, 75],
        ['standing_calf_raise', 3, 10, 15, 75],
        ['captain_chair_leg_raise', 3, 8, 16, 75],
      ],
    },
  ],
};

export function estimate(slots: Slot[], entry = false) {
  const rest = slots.reduce((n, s) => n + Math.max(0, s.targetSets - 1) * s.restSeconds, 0);
  const work = slots.reduce(
    (n, s) => n + s.targetSets * (catalog.get(s.primaryExerciseId)?.isUnilateral ? 2 : 1),
    0,
  );
  const fixed = rest + (entry ? 300 : 0);
  const moves = Math.max(0, slots.length - 1);
  const min = Math.floor((480 + fixed + 40 * work + 90 * moves) / 300) * 5;
  const max = Math.ceil((720 + fixed + 60 * work + 180 * moves) / 300) * 5;
  return { max, text: min + '–' + max + ' Min.' };
}

export function applySessionMode(unit: Unit, mode: LabSessionMode = 'normal', entry = false): Unit {
  if (mode === 'normal') return unit;
  const slots = unit.slots.map((s) => {
    const baseSets = Math.max(0, s.targetSets);
    const baseRest = Math.max(0, s.restSeconds);
    if (mode === 'low_sleep') {
      return {
        ...s,
        targetSets: baseSets > 0 ? Math.max(1, baseSets - 1) : 0,
      };
    }
    const targetSets = s.warmupEnabled
      ? Math.min(3, baseSets)
      : baseSets > 2
        ? baseSets - 1
        : baseSets;
    const restCap = baseRest >= 120 ? 90 : 60;
    return {
      ...s,
      targetSets,
      restSeconds: Math.min(baseRest, restCap),
    };
  });
  return {
    ...unit,
    slots,
    time: slots.some((s) => !catalog.has(s.primaryExerciseId))
      ? unit.time
      : estimate(slots, entry).text,
  };
}

function buildStructured(kind: keyof typeof STRUCTURED_PLANS, level: Level): Plan {
  const specs = STRUCTURED_PLANS[kind];
  const days = [...examples[specs.length - 1]];
  const scaleSets = (s: number) => (level === 'Einstieg' ? Math.max(1, s - 1) : s);
  return {
    name: templates[kind][0],
    days,
    level: level === 'Einstieg' ? 'Einstieg' : specs.length === 5 ? 'Aufbau' : 'Basis',
    units: specs.map((spec) => {
      const slots: Slot[] = spec.items.map(([id, targetSets, minReps, maxReps, restSeconds, warmupEnabled], idx) => ({
        slotId: spec.code + (idx + 1),
        primaryExerciseId: id,
        alternativeExerciseIds: [...(alternatives[id] ?? [])],
        targetSets: scaleSets(targetSets),
        minReps,
        maxReps,
        restSeconds,
        warmupEnabled,
      }));
      return {
        code: spec.code,
        name: spec.name,
        slots,
        time: estimate(slots, level === 'Einstieg').text,
      };
    }),
  };
}

export function template(kind: Template, level: Level = 'Basis'): Plan {
  if (kind === 'split') {
    return {
      name: templates.split[0],
      days: [...examples[3]],
      level: 'Standard',
      units: SEED_TEMPLATES.map((t, i) => ({
        code: ['TA', 'LA', 'TB', 'LB'][i],
        name: t.code,
        time: ['45–65', '50–80', '55–80', '55–85'][i] + ' Min.',
        slots: t.slots.map((s) => ({
          ...s,
          alternativeExerciseIds: [...s.alternativeExerciseIds],
        })),
      })),
    };
  }
  if (kind in STRUCTURED_PLANS) {
    return buildStructured(kind as keyof typeof STRUCTURED_PLANS, level);
  }
  const count = kind === 'two' ? 2 : 3;
  const days = [...examples[count - 1]];
  const name = templates[kind][0];
  const sets =
    level === 'Einstieg'
      ? [2, 2, 2, 1, 1]
      : level === 'Basis'
        ? [2, 2, 2, 2, 2]
        : count === 2
          ? [3, 3, 3, 2, 2]
          : [3, 2, 2, 2, 2];
  return {
    name,
    days,
    level,
    units: cycle.slice(0, count).map((ids, index) => {
      const code = 'ABC'[index];
      const slots = ids.map((id, i) => ({
        slotId: code + (i + 1),
        primaryExerciseId: id,
        alternativeExerciseIds: [...alternatives[id]],
        targetSets: sets[i],
        minReps: [8, 8, 8, 10, 12][i],
        maxReps: i < 3 ? 12 : 15,
        restSeconds: i < 3 ? 120 : 90,
        warmupEnabled: i < 3,
      }));
      return {
        code,
        name: 'Ganzkörper ' + code,
        slots,
        time: estimate(slots, level === 'Einstieg').text,
      };
    }),
  };
}
