import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import { MUSCLE_LABELS, type MuscleGroup, type TemplateSlot } from '../../types/training';

export type CatalogEntry = {
  name: string;
  muscle: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  isUnilateral: boolean;
  stepKg: number;
};

export const catalog = new Map<string, CatalogEntry>(
  SEED_EXERCISES.map(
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
);

export const exercise = (id: string): CatalogEntry =>
  catalog.get(id) ?? {
    name: id,
    muscle: 'Eigene Übung',
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    isUnilateral: false,
    stepKg: 2.5,
  };

export const weekdays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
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
  ppl: [
    'Push / Pull / Legs (6×)',
    'Der bewährte 6-Tage-Klassiker (SBS/RP-Prinzip) — jede Muskelgruppe 2× pro Woche mit Fokus auf Kraft und Muskelaufbau.',
  ],
  ppl_ul: [
    'Push / Pull / Legs · Upper / Lower',
    'Fünf Tage für Fortgeschrittene mit hoher Erholungskapazität und maximaler Abwechslung.',
  ],
} as const;

export type TemplateKey = keyof typeof templates;
export const templateKeys = Object.keys(templates) as TemplateKey[];
export type Level = 'Einstieg' | 'Basis' | 'Aufbau';
export type Slot = TemplateSlot;
export type OnboardingUnit = { code: string; name: string; slots: Slot[]; time: string; estimatedMinutes: number };
export type OnboardingPlan = { name: string; days: number[]; units: OnboardingUnit[]; level: string };

export const totalSetsOf = (u: OnboardingUnit) => u.slots.reduce((sum, s) => sum + s.targetSets, 0);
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

const STRUCTURED_PLANS: Record<
  'glute_three' | 'upper_lower' | 'glute_four' | 'ppl' | 'ppl_ul',
  UnitSpec[]
> = {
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
  ppl: [
    {
      code: 'PA',
      name: 'Push A · Brust & Schulter',
      items: [
        ['horizontal_chest_press', 3, 6, 8, 150, true],
        ['db_incline_press', 3, 8, 10, 120],
        ['seated_db_shoulder_press', 2, 8, 12, 120],
        ['cable_lateral_raise', 3, 12, 15, 75],
        ['overhead_cable_triceps', 3, 10, 15, 60],
      ],
    },
    {
      code: 'RA',
      name: 'Pull A · Vertikal & Bizeps',
      items: [
        ['lat_pulldown_wide', 3, 8, 10, 120, true],
        ['chest_supported_machine_row', 3, 8, 10, 120, true],
        ['one_arm_db_row', 2, 10, 12, 90],
        ['face_pulls', 3, 15, 20, 75],
        ['incline_db_curl', 3, 10, 12, 60],
      ],
    },
    {
      code: 'LA',
      name: 'Legs A · Quad-Fokus',
      items: [
        ['smith_squat', 3, 6, 8, 150, true],
        ['leg_press_mid', 3, 8, 12, 150],
        ['seated_leg_curl', 3, 10, 15, 90],
        ['standing_calf_raise', 3, 10, 15, 75],
        ['kneeling_cable_crunch', 3, 12, 15, 75],
      ],
    },
    {
      code: 'PB',
      name: 'Push B · Schrägbank & Trizeps',
      items: [
        ['incline_chest_press', 3, 6, 8, 150, true],
        ['flat_db_press', 3, 8, 10, 120],
        ['pec_deck_butterfly', 2, 12, 15, 75],
        ['machine_lateral_raise', 3, 12, 15, 75],
        ['cable_triceps_pushdown_rope', 3, 10, 15, 60],
      ],
    },
    {
      code: 'RB',
      name: 'Pull B · Rudern & Bizeps',
      items: [
        ['seated_cable_row_close', 3, 8, 10, 120, true],
        ['close_grip_pulldown', 3, 10, 12, 120],
        ['chest_supported_db_row', 2, 10, 12, 90],
        ['reverse_pec_deck', 3, 12, 15, 75],
        ['preacher_curl', 3, 8, 12, 60],
      ],
    },
    {
      code: 'LB',
      name: 'Legs B · Rückseite & Core',
      items: [
        ['db_rdl', 3, 8, 10, 150, true],
        ['bulgarian_split_squat', 3, 10, 12, 120],
        ['lying_leg_curl', 3, 10, 15, 90],
        ['leg_press_calf_raise', 3, 12, 16, 75],
        ['captain_chair_leg_raise', 3, 10, 15, 75],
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

export function estimateDuration(slots: Slot[], entry = false) {
  const rest = slots.reduce((n, s) => n + Math.max(0, s.targetSets - 1) * s.restSeconds, 0);
  const work = slots.reduce(
    (n, s) => n + s.targetSets * (catalog.get(s.primaryExerciseId)?.isUnilateral ? 2 : 1),
    0,
  );
  const fixed = rest + (entry ? 300 : 0);
  const moves = Math.max(0, slots.length - 1);
  const min = Math.floor((480 + fixed + 40 * work + 90 * moves) / 300) * 5;
  const max = Math.ceil((720 + fixed + 60 * work + 180 * moves) / 300) * 5;
  return { min, max, mid: Math.round((min + max) / 2), text: `${min}–${max} Min.` };
}

function buildStructured(kind: keyof typeof STRUCTURED_PLANS, level: Level): OnboardingPlan {
  const specs = STRUCTURED_PLANS[kind];
  const days = [...examples[specs.length - 1]];
  const scaleSets = (s: number) => (level === 'Einstieg' ? Math.max(1, s - 1) : s);
  return {
    name: templates[kind][0],
    days,
    level: level === 'Einstieg' ? 'Einstieg' : specs.length >= 5 ? 'Aufbau' : 'Basis',
    units: specs.map((spec) => {
      const slots: Slot[] = spec.items.map(
        ([id, targetSets, minReps, maxReps, restSeconds, warmupEnabled], idx) => ({
          slotId: spec.code + (idx + 1),
          primaryExerciseId: id,
          alternativeExerciseIds: [...(alternatives[id] ?? [])],
          targetSets: scaleSets(targetSets),
          minReps,
          maxReps,
          restSeconds,
          warmupEnabled,
        }),
      );
      const est = estimateDuration(slots, level === 'Einstieg');
      return {
        code: spec.code,
        name: spec.name,
        slots,
        time: est.text,
        estimatedMinutes: est.mid,
      };
    }),
  };
}

export function buildTemplatePlan(kind: TemplateKey, level: Level = 'Basis'): OnboardingPlan {
  if (kind === 'split') {
    return {
      name: templates.split[0],
      days: [...examples[3]],
      level: 'Standard',
      units: SEED_TEMPLATES.map((t, i) => ({
        code: ['TA', 'LA', 'TB', 'LB'][i],
        name: t.code,
        time: `${['45–65', '50–80', '55–80', '55–85'][i]} Min.`,
        estimatedMinutes: t.estimatedMinutes,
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
      const slots: Slot[] = ids.map((id, i) => ({
        slotId: code + (i + 1),
        primaryExerciseId: id,
        alternativeExerciseIds: [...(alternatives[id] ?? [])],
        targetSets: sets[i],
        minReps: [8, 8, 8, 10, 12][i],
        maxReps: i < 3 ? 12 : 15,
        restSeconds: i < 3 ? 120 : 90,
        warmupEnabled: i < 3,
      }));
      const est = estimateDuration(slots, level === 'Einstieg');
      return {
        code,
        name: `Ganzkörper ${code}`,
        slots,
        time: est.text,
        estimatedMinutes: est.mid,
      };
    }),
  };
}

// Equipment & personal options
export const gearGroupLabels = ['Beine', 'Oberkörper', 'Ergänzende Übungen'] as const;
export const machine = (id: string) => (id === 'leg_press_high' ? 'leg_press_mid' : id);

export const gear: Record<string, [string, number, string]> = {
  leg_press_mid: [
    'Beinpresse',
    0,
    'Du sitzt mit dem Rücken am Polster und drückst eine große Fußplatte weg. Die Füße stehen mittig oder etwas höher.',
  ],
  seated_leg_curl: [
    'Beinbeuger im Sitzen',
    0,
    'Ein Polster hält die Oberschenkel. Mit den Fersen ziehst du eine Rolle unter den Sitz.',
  ],
  horizontal_chest_press: [
    'Brustpresse',
    1,
    'Du sitzt aufrecht und drückst zwei Griffe auf Brusthöhe gerade nach vorn.',
  ],
  incline_chest_press: [
    'Schrägbrustpresse',
    1,
    'Die Rückenlehne ist geneigt. Du drückst die Griffe schräg nach oben.',
  ],
  chest_supported_machine_row: [
    'Rudermaschine',
    1,
    'Die Brust liegt am Polster. Du ziehst die breiten Griffe zu dir.',
  ],
  lat_machine: [
    'Latzugmaschine',
    1,
    'Die Oberschenkel liegen unter den Polstern. Du ziehst zwei Hebel von oben zur Brust.',
  ],
  machine_lateral_raise: [
    'Seithebemaschine',
    2,
    'Die Oberarme liegen seitlich an Polstern, die du nach außen anhebst.',
  ],
  ab_crunch_machine: [
    'Bauchmaschine',
    2,
    'Im Sitzen rollst du den Oberkörper gegen ein Brust- oder Schulterpolster ein.',
  ],
  standing_calf_raise: [
    'Wadenmaschine im Stehen',
    2,
    'Unter Schulterpolstern hebst du die Fersen auf einer erhöhten Standfläche.',
  ],
  hack_squat: [
    'Hackenschmidt-Presse',
    0,
    'Rücken und Schultern liegen am geführten Schlitten. Beide Füße stehen auf der Plattform.',
  ],
  lying_leg_curl: [
    'Beinbeuger im Liegen',
    0,
    'Auf dem Bauch liegend ziehst du die Rolle mit den Fersen nach oben.',
  ],
  seated_cable_row_close: [
    'Ruderzug mit engem Griff',
    1,
    'Sitzender Kabelzug mit engem Griff. Die Bruststütze entfällt. Der breite Rückenmuskel arbeitet stärker.',
  ],
  lat_pulldown_wide: [
    'Latzug mit Stange',
    1,
    'Hoher Kabelzug mit Sitz, Beinpolster und langer Stange für einen mittelweiten Griff.',
  ],
  close_grip_pulldown: [
    'Latzug mit engem Griff',
    1,
    'Hoher Kabelzug mit Sitz, Beinpolster und engem Parallelgriff.',
  ],
  incline_db_lateral_raise: [
    'Kurzhanteln und Schrägbank',
    2,
    'Verstellbare Bank und zwei Kurzhanteln. Das Gewicht gilt je Hand.',
  ],
  kneeling_cable_crunch: [
    'Kabelzug mit Seil',
    2,
    'Hohe Rolle mit Seil. Du kannst dich davor hinknien und den Oberkörper einrollen.',
  ],
  leg_press_calf_raise: [
    'Beinpresse für Wadenheben',
    2,
    'Die Fußplatte muss sich ausdrücklich für Wadenheben eignen.',
  ],
  hip_thrust_machine: [
    'Hip-Thrust-Maschine / Bank',
    0,
    'Geführte Hip-Thrust-Maschine oder stabile Flachbank mit Langhantel & Polster.',
  ],
  hip_abduction_machine: [
    'Abduktoren-Maschine',
    0,
    'Sitzmaschine für die äußere Hüft- und Gesäßmuskulatur.',
  ],
};

const movement: Record<string, string> = {};
for (const [id, alts] of Object.entries(alternatives)) {
  const key = movement[machine(id)] ?? machine(id);
  for (const item of [id, ...alts]) movement[item] = movement[item] ?? key;
}
export const family = (id: string) => movement[id] ?? id;
export const statuses = ['Vorhanden', 'Fehlt', 'Unsicher', 'Passt für mich nicht'] as const;
export type EquipmentStatus = (typeof statuses)[number];

export const extraGearGroups = [
  {
    title: 'Freihanteln',
    items: { dumbbells: 'Kurzhanteln', barbell: 'Langhantel', rack: 'Rack', bench: 'Hantelbank' },
  },
  {
    title: 'Kabelzüge',
    items: {
      high: 'Hohe Rolle',
      low: 'Tiefe Rolle',
      adjustable: 'Verstellbarer Kabelzug',
      rope: 'Seil',
      handle: 'Einzelgriff',
      bar: 'Latzugstange',
    },
  },
  {
    title: 'Heimtraining',
    items: {
      body: 'Eigengewicht',
      bands: 'Widerstandsbänder',
      pullup: 'Klimmzugstange',
      mat: 'Matte',
      ball: 'Gymnastikball',
    },
  },
] as const;

export const kitLabels: Record<string, string> = Object.assign(
  {},
  ...extraGearGroups.map((g) => g.items),
);

export const measureTypes = {
  reps: 'Wiederholungen',
  load: 'Gewicht und Wiederholungen',
  time: 'Zeit',
  band: 'Bandstufe und Wiederholungen',
  assistance: 'Unterstützung und Wiederholungen',
} as const;

export type MeasureType = keyof typeof measureTypes;

export const focusNotes: Record<string, string> = {
  horizontal_chest_press: 'Du drückst gerade nach vorne. Der Fokus auf der oberen Brust nimmt ab.',
  incline_chest_press: 'Du drückst schräg nach oben. Der Fokus verlagert sich auf die obere Brust.',
  leg_press_mid:
    'Die mittlere Fußposition verlagert den Schwerpunkt vom Gesäß auf die vorderen Oberschenkel.',
};

// Planning questionnaire constants
export const places = ['Fitnessstudio', 'Zuhause', 'Beides'] as const;
export const practice = [
  'Ich fange gerade an.',
  'Ich steige nach einer Pause wieder ein.',
  'Ich trainiere regelmäßig.',
  'Ich bin mir unsicher.',
] as const;
export const goals = [
  'Allgemeine Kraft und Fitness',
  'Ausgewogener Muskelaufbau',
  'Fokus Oberkörper & V-Form',
  'Fokus Unterkörper & Gesäß',
] as const;
export const bodyForms = ['Männlich', 'Weiblich', 'Divers'] as const;
export type BodyForm = (typeof bodyForms)[number];
export const minutes = [30, 45, 60, 75, 90] as const;

export type CustomExerciseDraft = {
  name: string;
  muscle?: MuscleGroup;
  measure: MeasureType;
  gear: string;
};

export type OnboardingDraft = {
  kind: TemplateKey | 'guided' | 'free';
  names: Record<string, string>;
  shortCodes: Record<string, string>;
  days: number[];
  frequency: number;
  place: string;
  studio: string;
  duration: number;
  experience: string;
  goal: string;
  bodyForm: BodyForm;
  basis: boolean;
  kit: string[];
  custom: Record<string, CustomExerciseDraft>;
  available: Record<string, EquipmentStatus>;
  avoid: string[];
  movements: string[];
  swaps: Record<string, string>;
  exercises: string[];
};

export function blankDraft(kind: OnboardingDraft['kind'] = 'guided'): OnboardingDraft {
  const days = kind === 'guided' || kind === 'free' ? [] : buildTemplatePlan(kind).days;
  return {
    kind,
    days,
    frequency: days.length,
    place: '',
    studio: '',
    duration: 0,
    experience: '',
    goal: goals[0],
    bodyForm: 'Divers',
    basis: false,
    kit: [],
    custom: {},
    available: {},
    avoid: [],
    movements: [],
    swaps: {},
    names: {},
    shortCodes: {},
    exercises: [],
  };
}

export function requiredGear(plan: OnboardingPlan): string[] {
  return [...new Set(plan.units.flatMap((u) => u.slots.map((s) => machine(s.primaryExerciseId))))];
}

export function allowedExercise(d: OnboardingDraft, id: string): boolean {
  return (
    !d.avoid.includes(id) &&
    !d.movements.includes(family(id)) &&
    (id !== 'leg_press_calf_raise' || d.available.leg_press_mid === 'Vorhanden')
  );
}

export function usableExercise(d: OnboardingDraft, id: string): boolean {
  return allowedExercise(d, id) && d.available[machine(id)] === 'Vorhanden';
}

export function describeExercise(d: OnboardingDraft, id: string) {
  const item = d.custom[id];
  return item
    ? { name: item.name, muscle: item.muscle ? MUSCLE_LABELS[item.muscle] : 'Eigene Übung' }
    : exercise(id);
}

export function exerciseDetail(d: OnboardingDraft, id: string): string | undefined {
  const item = d.custom[id];
  if (!item) return undefined;
  return [
    measureTypes[item.measure],
    Object.hasOwn(kitLabels, item.gear) ? kitLabels[item.gear] : item.gear,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function slotPrescription(d: OnboardingDraft, slot: Slot): string {
  const item = d.custom[slot.primaryExerciseId];
  return item?.measure === 'time'
    ? slot.targetSets === 1
      ? '1 Satz'
      : `${slot.targetSets} Sätze`
    : `${slot.targetSets} × ${slot.minReps}–${slot.maxReps}`;
}

export function recoveryNotice(days: number[], kind: OnboardingDraft['kind']) {
  const has = (n: number) => days.includes(n % 7);
  const pairs = days.filter((n) => has(n + 1));
  if (!pairs.length) return null;
  const triple = pairs.some((n) => has(n + 2));
  if (kind === 'split' || kind === 'upper_lower' || kind === 'glute_four' || kind === 'ppl_ul') {
    return {
      title: 'Training an Folgetagen',
      body: 'Ober- und Unterkörper wechseln sich ab. Plane bei Bedarf trotzdem genug Erholung ein.',
      manual: false,
    };
  }
  return {
    title: triple ? 'Drei Tage in Folge' : 'Training an Folgetagen',
    body:
      kind === 'free'
        ? 'Du wiederholst dieselbe Einheit. Prüfe, ob du zwischen den Terminen genug Erholung hast.'
        : triple
          ? 'Du trainierst dieselben Muskelgruppen an drei Tagen in Folge. Wenn möglich, verteile die Termine.'
          : 'Beine, Brust und Rücken arbeiten an beiden Tagen. Ein Ruhetag dazwischen gibt dir mehr Erholung.',
    manual: kind !== 'free',
  };
}

export function weekProblem(d: OnboardingDraft): string {
  if (!(places as readonly string[]).includes(d.place)) return 'Wähle deinen Trainingsort.';
  if (d.place === places[1] || (d.place === places[2] && d.studio === 'Nein'))
    return 'Für zu Hause haben wir noch keinen geprüften Vorschlag.';
  if (d.place === places[2] && d.studio !== 'Ja') return 'Bestätige bitte die Termine im Studio.';
  if (!d.frequency) return 'Wie oft möchtest du trainieren?';
  if (![2, 3, 4].includes(d.frequency))
    return 'Wir können derzeit zwei, drei oder vier Studiotage empfehlen.';
  if (
    d.days.some((n, i) => !Number.isInteger(n) || n < 0 || n > 6 || (i > 0 && n <= d.days[i - 1]))
  )
    return 'Angaben prüfen';
  if (d.days.length && d.days.length !== d.frequency)
    return `Wähle genau ${d.frequency} Tage oder lass die Auswahl offen.`;
  if (!(minutes as readonly number[]).includes(d.duration)) return 'Wähle deine Zeit pro Einheit.';
  if (d.duration < 45)
    return 'Für unsere kürzeste Empfehlung solltest du bis zu 45 Minuten einplanen.';
  return '';
}

export function guidedTemplate(frequency: number, goal: string): TemplateKey {
  if (frequency === 4) {
    if (goal === goals[3]) return 'glute_four';
    if (goal === goals[2]) return 'split';
    return 'upper_lower';
  }
  if (frequency === 3) {
    return goal === goals[3] ? 'glute_three' : 'three';
  }
  return 'two';
}

export function evaluateDraft(d: OnboardingDraft) {
  const guided = d.kind === 'guided';
  const build = guided && d.experience === practice[2] && d.goal !== goals[0];
  const fallback = build && d.duration < (d.frequency >= 3 ? 50 : 55);
  const level: Level =
    guided && d.experience !== practice[2] ? 'Einstieg' : build && !fallback ? 'Aufbau' : 'Basis';
  const resolvedKind: TemplateKey | 'free' =
    d.kind === 'guided' ? guidedTemplate(d.frequency, d.goal) : d.kind;

  let plan: OnboardingPlan;
  if (resolvedKind === 'free') {
    const slots: Slot[] = d.exercises
      .filter((id) => catalog.has(id) || Object.hasOwn(d.custom, id))
      .map((id, i) => ({
        primaryExerciseId: id,
        slotId: 'F' + i,
        alternativeExerciseIds: [],
        targetSets: 2,
        minReps: 8,
        maxReps: 12,
        restSeconds: 90,
      }));
    const est = estimateDuration(slots);
    plan = {
      name: '',
      days: [...d.days],
      level: 'Eigener Plan',
      units: [
        {
          name: '',
          code: 'A',
          slots,
          time: d.exercises.some((id) => d.custom[id]) ? 'Dauer offen' : est.text,
          estimatedMinutes: Math.max(20, est.mid),
        },
      ],
    };
  } else {
    plan = buildTemplatePlan(resolvedKind, level);
  }

  plan.days = [...d.days];
  plan.name = d.names.plan ?? plan.name;

  let issue = guided ? weekProblem(d) : '';
  if (
    guided &&
    (!(practice as readonly string[]).includes(d.experience) ||
      !(goals as readonly string[]).includes(d.goal))
  ) {
    issue ||= 'Prüfe deine Erfahrung und dein Ziel.';
  }
  if (!d.days.length || d.days.length !== d.frequency) {
    issue ||= 'Bestätige die Trainingstage deiner Woche.';
  }
  if (resolvedKind !== 'free' && plan.units.length !== d.frequency) {
    issue ||= 'Die Häufigkeit passt nicht zur Vorlage.';
  }
  if (!plan.name.trim() || plan.units.some((u) => !(d.names[u.code] ?? u.name).trim())) {
    issue ||= 'Gib deinem Plan und jeder Einheit einen Namen.';
  }
  if (
    !plan.units[0].slots.length ||
    (resolvedKind === 'free' && plan.units[0].slots.length !== d.exercises.length)
  ) {
    issue ||= 'Füge mindestens eine Übung hinzu.';
  }

  const changes: { key: string; from: string; to: string }[] = [];
  const conflicts: { key: string; id: string; options: string[]; unknown: boolean }[] = [];

  for (const u of plan.units) {
    u.name = d.names[u.code] ?? u.name;
    for (const slot of u.slots) {
      const { slotId: key, primaryExerciseId: id, alternativeExerciseIds: alts } = slot;
      const swap = d.swaps[key];
      if (!guided) {
        if (swap && swap !== id && (catalog.has(swap) || Object.hasOwn(d.custom, swap))) {
          changes.push({ key, from: id, to: swap });
          slot.primaryExerciseId = swap;
        }
        continue;
      }
      if (!Object.hasOwn(gear, machine(id))) continue;
      const status = d.available[machine(id)];
      const unknown = !status || status === 'Unsicher';
      const options = alts.filter(
        (a) =>
          allowedExercise(d, a) &&
          !['Fehlt', 'Passt für mich nicht'].includes(d.available[machine(a)]),
      );
      if (!unknown && options.includes(swap) && usableExercise(d, swap)) {
        changes.push({ key, from: id, to: swap });
        slot.primaryExerciseId = swap;
      } else if (!usableExercise(d, id)) {
        conflicts.push({ key, id, options, unknown });
      }
    }
    if (guided) {
      const est = estimateDuration(u.slots, level === 'Einstieg');
      u.time = est.text;
      u.estimatedMinutes = est.mid;
      if (est.max > d.duration) {
        issue ||= 'Die geschätzte Dauer überschreitet deine Zeit.';
      }
    }
  }

  const caution = recoveryNotice(d.days, resolvedKind);
  const ready = !issue && !conflicts.length && (!fallback || d.basis);
  return {
    plan,
    resolvedKind,
    issue,
    conflicts,
    changes,
    ready,
    fallback,
    caution,
    recommended: guided && ready && !caution,
  };
}

/** Next N upcoming dates for previewing a plan's weekly schedule */
export function upcomingPreviewDates(days: number[], count: number): string[] {
  if (!days.length) return [];
  const out: string[] = [];
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  for (let i = 0; i < 28 && out.length < count; i++) {
    const d = new Date(cursor);
    d.setDate(cursor.getDate() + i);
    const monIdx = (d.getDay() + 6) % 7; // 0=Mo .. 6=So
    if (days.includes(monIdx)) {
      out.push(
        d.toLocaleDateString('de-DE', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }),
      );
    }
  }
  return out;
}

const DRAFT_STORAGE_KEY = 'training-onboarding-drafts-v1';

export type DraftMap = Record<OnboardingDraft['kind'], OnboardingDraft>;

export function createInitialDrafts(): DraftMap {
  return {
    guided: blankDraft('guided'),
    two: blankDraft('two'),
    three: blankDraft('three'),
    glute_three: blankDraft('glute_three'),
    upper_lower: blankDraft('upper_lower'),
    glute_four: blankDraft('glute_four'),
    split: blankDraft('split'),
    ppl: blankDraft('ppl'),
    ppl_ul: blankDraft('ppl_ul'),
    free: blankDraft('free'),
  };
}

export function loadSavedDrafts(): DraftMap {
  const base = createInitialDrafts();
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<DraftMap>;
    for (const k of Object.keys(base) as Array<keyof DraftMap>) {
      if (parsed[k] && typeof parsed[k] === 'object') {
        base[k] = { ...base[k], ...parsed[k], kind: k };
      }
    }
  } catch {
    /* ignore */
  }
  return base;
}

export function saveDrafts(drafts: DraftMap): void {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    /* ignore */
  }
}

export function clearSavedDrafts(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
