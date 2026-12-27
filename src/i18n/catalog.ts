import { SEED_EXERCISES } from '../db/seedPlanV2';
import type { AppLanguage } from './index';

/**
 * Scalable per-language exercise name catalog keyed by stable `exercise.id`.
 * - German (`de`) is the built-in seed baseline, so it falls back directly to `exercise.name`.
 * - Custom user-created exercises are not in this map and always keep their own name.
 * - To add a new language (e.g. `es`, `fr`), add a new language key below — no DB changes needed.
 */
export const EXERCISE_NAMES: Partial<Record<AppLanguage, Record<string, string>>> = {
  en: {
    incline_chest_press: 'Incline Chest Press Machine',
    db_incline_press: 'Incline Dumbbell Press (30°)',
    lat_pulldown_wide: 'Lat Pulldown (Medium-Wide Grip)',
    lat_machine: 'Lat Pulldown Machine',
    assisted_pullup: 'Assisted Pull-Ups',
    cable_lateral_raise: 'Cable Lateral Raise (Wrist Height)',
    machine_lateral_raise: 'Lateral Raise Machine',
    incline_db_lateral_raise: 'Incline Dumbbell Lateral Raise',
    chest_supported_db_row: 'Chest-Supported Dumbbell Row',
    chest_supported_machine_row: 'Chest-Supported Row Machine (Wide)',
    pec_deck_butterfly: 'Pec Deck Fly Machine',
    cable_fly_mid: 'Mid Cable Flys',
    leg_press_mid: 'Leg Press Machine (Mid Stance)',
    hack_squat: 'Hack Squat Machine',
    leg_press_calf_raise: 'Leg Press Calf Raise',
    standing_calf_raise: 'Standing Calf Raise',
    db_rdl: 'Dumbbell Romanian Deadlift',
    glute_hyperextension: '45° Back Extension (Glute Focus)',
    seated_leg_curl: 'Seated Leg Curl Machine',
    lying_leg_curl: 'Lying Leg Curl Machine',
    leg_extension: 'Leg Extension Machine',
    goblet_squat: 'Dumbbell Goblet Squat',
    overhead_cable_triceps: 'Overhead Cable Triceps (Rope)',
    incline_skullcrusher: 'Incline Dumbbell French Press',
    preacher_curl: 'Preacher Curls (EZ-Bar or Machine)',
    incline_db_curl: 'Incline Dumbbell Curls',
    ab_crunch_machine: 'Ab Crunch Machine',
    kneeling_cable_crunch: 'Kneeling Cable Crunch',
    horizontal_chest_press: 'Horizontal Chest Press Machine',
    flat_db_press: 'Flat Dumbbell Bench Press',
    assisted_dips: 'Assisted Dip Machine',
    seated_cable_row_close: 'Seated Cable Row (Close Neutral Grip)',
    one_arm_db_row: 'One-Arm Dumbbell Row',
    shoulder_press_machine: 'Shoulder Press Machine',
    seated_db_shoulder_press: 'Seated Dumbbell Shoulder Press (75°)',
    close_grip_pulldown: 'Close-Grip Lat Pulldown',
    assisted_chinup: 'Assisted Chin-Ups (Underhand)',
    low_to_high_cable_fly: 'Low-to-High Cable Flys',
    reverse_pec_deck: 'Reverse Pec Deck Machine',
    face_pulls: 'Cable Face Pulls',
    leg_press_high: 'Leg Press (High Foot Placement)',
    smith_squat: 'Smith Machine Squat',
    bulgarian_split_squat: 'Bulgarian Split Squats',
    single_leg_press: 'Single-Leg Press (High Foot)',
    hip_adduction_machine: 'Hip Adduction Machine',
    cable_triceps_pushdown_rope: 'Cable Triceps Pushdown (Rope)',
    cable_triceps_vbar: 'Cable Triceps Pushdown (V-Bar)',
    bayesian_cable_curl: 'Bayesian Cable Curls',
    cable_rope_hammer_curl: 'Cable Rope Hammer Curls',
    captain_chair_leg_raise: 'Captain’s Chair Leg Raise',
    reverse_crunch: 'Bench Reverse Crunch',
    hip_thrust_machine: 'Hip Thrusts (Machine / Barbell)',
    hip_abduction_machine: 'Hip Abduction Machine (Glutes)',
    barbell_bench_press: 'Barbell Flat Bench Press',
    barbell_incline_bench: 'Barbell Incline Bench Press (30°)',
    barbell_back_squat: 'Barbell Back Squat',
    barbell_deadlift: 'Conventional Barbell Deadlift',
    barbell_rdl: 'Barbell Romanian Deadlift (RDL)',
    barbell_ohp: 'Standing Barbell Overhead Press',
    barbell_row: 'Bent-Over Barbell Row',
    barbell_hip_thrust: 'Barbell Hip Thrust',
    ez_bar_curl: 'Standing EZ-Bar Biceps Curl',
    skullcrusher_ez: 'EZ-Bar Skullcrusher',
    pull_up_free: 'Pull-Ups (Overhand)',
    chin_up_free: 'Chin-Ups (Underhand)',
    dip_free: 'Parallel Bar Dips',
    push_up: 'Push-Ups',
    t_bar_row: 'T-Bar Row',
    cable_row_wide: 'Seated Wide-Grip Cable Row',
    db_lateral_raise: 'Standing Dumbbell Lateral Raise',
    db_hammer_curl: 'Dumbbell Hammer Curls',
    db_lunges: 'Dumbbell Walking / Split Lunges',
    cable_kickback: 'Cable Glute Kickbacks',
    step_up_db: 'Dumbbell Step-Ups (Glute Focus)',
    plank: 'Forearm Plank',
    hanging_leg_raise: 'Hanging Leg Raise',
    chest_fly_db: 'Flat Dumbbell Flys',
    arnold_press: 'Dumbbell Arnold Press',
    shrugs_db: 'Dumbbell Shrugs',
    calf_raise_seated: 'Seated Calf Raise Machine',
    glute_bridge_floor: 'Floor Glute Bridge / Hip Thrust',
    single_leg_glute_bridge: 'Single-Leg Glute Bridge',
    dead_bug: 'Dead Bug (Core Stability)',
    db_floor_press: 'Dumbbell Floor Press',
    db_bent_over_row: 'Bent-Over Dumbbell Row',
    incline_db_fly: 'Incline Dumbbell Flys (30°)',
    db_preacher_curl: 'Dumbbell Preacher Curls',
    db_curl_standing: 'Standing / Seated Dumbbell Curls',
    db_triceps_overhead: 'Overhead Dumbbell Triceps Extension',
    db_rear_delt_fly: 'Bent-Over Dumbbell Reverse Flys',
    close_grip_bench_press: 'Close-Grip Barbell Bench Press',
    barbell_front_squat: 'Barbell Front Squat',
    bench_dips: 'Bench Dips (Triceps)',
    inverted_row: 'Inverted Bodyweight Row',
    bodyweight_calf_raise: 'Single-Leg Bodyweight Calf Raise',
    smith_bench_press: 'Smith Machine Flat Bench Press',
    smith_incline_press: 'Smith Machine Incline Bench Press (30°)',
    smith_shoulder_press: 'Smith Machine Shoulder Press',
    smith_rdl: 'Smith Machine Romanian Deadlift',
    smith_hip_thrust: 'Smith Machine Hip Thrust',
    smith_calf_raise: 'Smith Machine Calf Raise',
    single_arm_lat_pulldown: 'Single-Arm Cable Lat Pulldown',
    single_arm_cable_row: 'Single-Arm Seated Cable Row',
    straight_arm_pulldown: 'Straight-Arm Cable Pulldown',
    high_to_low_cable_fly: 'High-to-Low Cable Flys',
    cable_bicep_curl: 'Cable Biceps Curl (Bar)',
    cable_triceps_kickback: 'Single-Arm Cable Triceps Kickback',
    cable_pull_through: 'Cable Pull-Through (Glutes)',
    cable_woodchopper: 'Cable Woodchopper (Rotation)',
    barbell_sumo_deadlift: 'Barbell Sumo Deadlift',
    db_reverse_lunges: 'Dumbbell Reverse Lunges',
    pendulum_squat: 'Pendulum / V-Squat Machine',
    barbell_good_morning: 'Barbell Good Morning',
    kettlebell_swing: 'Kettlebell Swing',
    decline_bench_press: 'Decline Barbell Bench Press',
    decline_chest_press_machine: 'Decline Chest Press Machine',
    db_pullover: 'Dumbbell Pullover',
    barbell_shrugs: 'Barbell Shrugs',
    back_extension_lower_back: '45° Back Extension (Lower Back Focus)',
    db_concentration_curl: 'Dumbbell Concentration Curl',
    ez_reverse_curl: 'EZ-Bar Reverse Curl (Forearms)',
    wrist_curl_db: 'Dumbbell Wrist Curl (Forearms)',
    ab_wheel_rollout: 'Ab Wheel Rollout',
    cable_pallof_press: 'Cable Pallof Press (Anti-Rotation)',
    side_plank: 'Side Plank',
    bw_squat: 'Bodyweight Squat',
    bw_reverse_lunge: 'Bodyweight Reverse Lunge',
    pike_push_up: 'Pike Push-Up',
    hamstring_walkout: 'Hamstring Walkout',
    prone_w_raise: 'Prone W Raise',
    prone_pulldown: 'Prone Pulldown',
    band_seated_row: 'Seated Resistance Band Row',
    band_pull_apart: 'Band Pull-Apart',
  },
};

/**
 * Scalable per-language map for built-in workout unit codes & subtitles.
 * Custom user-named workouts not listed here keep their exact user-entered name.
 */
export const TEMPLATE_LABELS: Partial<Record<AppLanguage, Record<string, string>>> = {
  en: {
    'Ganzkörper A/B': 'Full Body A/B',
    'Ganzkörper A/B/C': 'Full Body A/B/C',
    'Unterkörper · Oberkörper · Ganzkörper': 'Lower · Upper · Full Body',
    'Oberkörper / Unterkörper · Glutes': 'Upper / Lower · Glutes',
    'Oberkörper / Unterkörper A/B': 'Upper / Lower A/B',
    'Unterkörper / Oberkörper · Glutes': 'Lower / Upper · Glutes',
    'Oberkörper / Unterkörper · Push / Pull / Legs': 'Upper / Lower · Push / Pull / Legs',
    'Unterkörper C': 'Lower Body C',
    'Ganzkörper A': 'Full Body A',
    'Ganzkörper B': 'Full Body B',
    'Ganzkörper C': 'Full Body C',
    'Ganzkörper': 'Full Body',
    'Oberkörper A': 'Upper Body A',
    'Oberkörper B': 'Upper Body B',
    'Unterkörper A': 'Lower Body A',
    'Unterkörper B': 'Lower Body B',
    'Unterkörper A · Glutes': 'Lower Body A · Glutes',
    'Oberkörper · Haltung': 'Upper Body · Posture',
    'Unterkörper B · Rückseite': 'Lower Body B · Posterior',
    'Lower A · Glutes & Form': 'Lower A · Glutes & Shape',
    'Upper A · V-Form & Schulter': 'Upper A · V-Taper & Shoulders',
    'Lower B · Beine & Stretch': 'Lower B · Legs & Stretch',
    'Upper B · Rücken & Arme': 'Upper B · Back & Arms',
    'Push A · Brust & Schulter': 'Push A · Chest & Shoulders',
    'Pull A · Vertikal & Bizeps': 'Pull A · Vertical & Biceps',
    'Legs A · Quad-Fokus': 'Legs A · Quad Focus',
    'Push B · Schrägbank & Trizeps': 'Push B · Incline & Triceps',
    'Pull B · Rudern & Bizeps': 'Pull B · Rows & Biceps',
    'Legs B · Rückseite & Core': 'Legs B · Posterior & Core',
    'Zuhause A · Ganzkörper': 'Home A · Full Body',
    'Zuhause B · Kraft & Haltung': 'Home B · Strength & Posture',
    'Zuhause C · Beine & Core': 'Home C · Legs & Core',
    'Glutes & Core A': 'Glutes & Core A',
    'Oberkörper & Rumpf': 'Upper Body & Core',
    'Glutes & Core B': 'Glutes & Core B',
    'Obere Brust, V-Form & Schulterbreite': 'Upper Chest, V-Taper & Side Delts',
    'Beine, Waden, Frische Arme & Bauch': 'Legs, Calves, Fresh Arms & Abs',
    'Brustdichte, Rückentiefe & 3D-Schulter': 'Chest Thickness, Back Depth & 3D Delts',
    'Po- & Bein-Straffung, Arme & Unterbauch': 'Glutes & Legs, Arms & Lower Abs',
  },
};

export function localizeExerciseName(
  exerciseId: string,
  fallbackName: string,
  lang: AppLanguage,
): string {
  if (lang === 'de') return fallbackName;
  return EXERCISE_NAMES[lang]?.[exerciseId] ?? fallbackName;
}

const GERMAN_NAME_TO_ID: Record<string, string> = Object.fromEntries(
  SEED_EXERCISES.map((ex) => [ex.name, ex.id]),
);

export function localizeExerciseByName(rawName: string, lang: AppLanguage): string {
  if (lang === 'de' || !rawName) return rawName;
  const id = GERMAN_NAME_TO_ID[rawName];
  if (!id) return rawName;
  return EXERCISE_NAMES[lang]?.[id] ?? rawName;
}

const TIER_LABELS: Partial<Record<AppLanguage, Record<string, string>>> = {
  en: {
    Einsteiger: 'Beginner',
    Durchschnitt: 'Average',
    Fortgeschritten: 'Intermediate',
    Athletisch: 'Athletic',
    Elite: 'Elite',
    Basis: 'Base',
    Normal: 'Solid',
    'Fortg.': 'Interm.',
    Stark: 'Strong',
    Start: 'Start',
  },
};

export function localizeTierLabel(label: string, lang: AppLanguage): string {
  if (lang === 'de') return label;
  return TIER_LABELS[lang]?.[label] ?? label;
}

export function localizeTemplateText(text: string, lang: AppLanguage): string {
  if (lang === 'de' || !text) return text;
  const trimmed = text.trim();
  return TEMPLATE_LABELS[lang]?.[trimmed] ?? text;
}
