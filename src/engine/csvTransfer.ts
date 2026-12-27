import type { SetDetails } from '../types/training';
import { isWorking, typeOfSet } from './setDetails';
import { localizeExerciseName } from '../i18n/catalog';
import { calculateE1Rm } from './progression';
import { toLocalDateKey } from './schedule';
import { computeSetVolumeKg } from './workoutActions';
import type {
  EquipmentCategory,
  Exercise,
  LoggedExerciseEntry,
  LoggedSet,
  MuscleGroup,
  RirFeedback,
  WorkoutLog,
} from '../types/training';

export type CsvSourceFormat = 'hevy' | 'strong' | 'app' | 'unknown';

export interface ParsedCsvExerciseMapping {
  sourceName: string;
  matchedExerciseId: string | null;
  inferredMuscle: MuscleGroup;
  inferredEquipment: EquipmentCategory;
  setCount: number;
}

export interface ParsedCsvWorkoutDraft {
  key: string;
  title: string;
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  isDuplicate: boolean;
  entries: Array<{
    sourceName: string;
    sourceExerciseId?: string;
    sets: LoggedSet[];
  }>;
}

export type CsvUnit = 'kg' | 'lbs';
export interface CsvImportPreview {
  requiresUnit?: boolean;
  skippedRows?: number;
  units?: CsvUnit[];
  format: CsvSourceFormat;
  workouts: ParsedCsvWorkoutDraft[];
  newWorkoutCount: number;
  duplicateWorkoutCount: number;
  totalWorkingSets: number;
  skippedWarmupSets: number;
  mappings: ParsedCsvExerciseMapping[];
  warnings: string[];
}

const LBS_TO_KG = 0.45359237;

function roundHalfKg(kg: number): number {
  return Math.round(kg * 2) / 2;
}

/**
 * RFC-4180 compliant CSV parser supporting `,` and `;` delimiters, quoted fields,
 * escaped quotes (`""`), CRLF/LF line endings, and UTF-8 BOM.
 */
export function parseCsvRows(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  // Auto-detect delimiter from first header line outside quotes
  const firstLineEnd = text.search(/\r?\n/);
  const headerLine = firstLineEnd >= 0 ? text.slice(0, firstLineEnd) : text;
  let commaCount = 0;
  let semiCount = 0;
  let inQ = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ) {
      if (ch === ',') commaCount++;
      else if (ch === ';') semiCount++;
    }
  }
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

const aliases = new Map(Object.entries({
  titel: 'title', trainingsname: 'workout_name', training: 'workout_name', name_des_trainings: 'workout_name',
  trainingstitel: 'title', workout_titel: 'title', startzeit: 'start_time', start: 'start_time',
  endzeit: 'end_time', ende: 'end_time', datum: 'date', dauer: 'duration', trainingsdauer: 'duration',
  ubungstitel: 'exercise_title', ubungsname: 'exercise_name', name_der_ubung: 'exercise_name',
  ubung: 'exercise_name', satz: 'set_order', satznummer: 'set_order', satz_nr: 'set_order',
  satzindex: 'set_index', satz_index: 'set_index', satzreihenfolge: 'set_order', satz_reihenfolge: 'set_order',
  satztyp: 'set_type', satzart: 'set_type', satz_typ: 'set_type', typ: 'set_type',
  wiederholungen: 'reps', wdh: 'reps', wdhg: 'reps', weight_einheit: 'weight_unit',
  gewichtseinheit: 'weight_unit', einheit: 'weight_unit', unit: 'weight_unit',
  seconds: 'duration_seconds', sekunden: 'duration_seconds', dauer_sekunden: 'duration_seconds',
  dauer_s: 'duration_seconds', dauer_in_sekunden: 'duration_seconds',
}));

function normalizeHeader(h: string): string {
  const key = h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').replace(/^uebung/, 'ubung')
    .replace(/^gewicht(_|$)/, 'weight$1').replace(/^weight_in_/, 'weight_')
    .replace(/^weight_(lb|pounds?|pfund)$/, 'weight_lbs').replace(/^weight_kilograms?$/, 'weight_kg');
  return aliases.get(key) ?? key;
}

function externalSetType(value: string) {
  const key = normalizeHeader(value).replace(/_/g, '');
  if (/^(w|a|warmup|warmupset|aufwarm(en|satz)?|aufwaerm(en|satz)?)$/.test(key)) return 'warmup';
  if (/^(d|drop|dropset|dropsatz|reduktionssatz)$/.test(key)) return 'drop';
  if (/^(f|v|failure|versagen|muskelversagen|biszummuskelversagen)$/.test(key)) return 'failure';
  if (/^(rest|resttimer|pause|satzpause)$/.test(key)) return 'rest';
  return 'normal';
}

function unitOf(value: string): CsvUnit | undefined {
  if (/^(lbs?|pounds?|pfund)$/i.test(value)) return 'lbs';
  if (/^(kg|kilograms?|kilogramm)$/i.test(value)) return 'kg';
}

export function detectCsvFormat(headers: string[]): CsvSourceFormat {
  const norm = new Set(headers.map(normalizeHeader));
  if (norm.has('workout_title') && norm.has('exercise_id') && norm.has('weight_kg')) {
    return 'app';
  }
  if ((norm.has('exercise_title') || norm.has('exercise_name')) && (norm.has('start_time') || norm.has('set_index'))) {
    return 'hevy';
  }
  if (
    (norm.has('exercise_name') || norm.has('exercise_title')) &&
    (norm.has('workout_name') || norm.has('set_order'))
  ) {
    return 'strong';
  }
  return 'unknown';
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  mrz: 2, mär: 2, mae: 2,
  apr: 3,
  may: 4,
  mai: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  okt: 9,
  nov: 10,
  dec: 11,
  dez: 11,
};

/**
 * Parses Hevy ("14 Dec 2026, 18:10"), Strong ("2026-12-14 18:10:00"),
 * German ("14.12.2026 18:10"), and ISO timestamps into local epoch ms.
 */
export function parseFlexibleTimestamp(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Hevy format: "14 Dec 2026, 18:10" or "14 Dec 2026 18:10"
  const hevyMatch = s.match(
    /^(\d{1,2})\.?\s+([A-Za-zÄÖÜäöü]{3,})\.?\s+(\d{4}),?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (hevyMatch) {
    const day = Number(hevyMatch[1]);
    const monKey = hevyMatch[2].slice(0, 3).toLowerCase();
    const mon = MONTH_MAP[monKey];
    const year = Number(hevyMatch[3]);
    const hh = Number(hevyMatch[4]);
    const mm = Number(hevyMatch[5]);
    const ss = Number(hevyMatch[6] ?? 0);
    if (mon !== undefined) {
      return new Date(year, mon, day, hh, mm, ss).getTime();
    }
  }

  // ISO-like local: "2026-12-14 18:10:00" or "2026-12-14T18:10"
  const isoMatch = s.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (isoMatch) {
    return new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
      Number(isoMatch[4] ?? 12),
      Number(isoMatch[5] ?? 0),
      Number(isoMatch[6] ?? 0),
    ).getTime();
  }

  // German DD.MM.YYYY HH:MM
  const deMatch = s.match(
    /^(\d{1,2})\.(\d{1,2})\.(\d{4}),?(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (deMatch) {
    return new Date(
      Number(deMatch[3]),
      Number(deMatch[2]) - 1,
      Number(deMatch[1]),
      Number(deMatch[4] ?? 12),
      Number(deMatch[5] ?? 0),
      Number(deMatch[6] ?? 0),
    ).getTime();
  }

  const fallback = Date.parse(s);
  return Number.isFinite(fallback) ? fallback : null;
}

export function parseDurationToSeconds(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (!s) return 0;
  if (/^\d+:\d\d(:\d\d)?$/.test(s)) return s.split(':').reduce((n, v) => n * 60 + Number(v), 0);
  let total = 0;
  const h = s.match(/(\d+)\s*(?:h|std)/);
  const m = s.match(/(\d+)\s*(?:m|min)/);
  const sec = s.match(/(\d+)\s*s(?!td)(?:ec)?/);
  if (h) total += Number(h[1]) * 3600;
  if (m) total += Number(m[1]) * 60;
  if (sec) total += Number(sec[1]);
  if (total > 0) return total;
  const num = Number(s.replace(',', '.'));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

function parseNumber(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function rpeToRir(rawRpe?: string): RirFeedback {
  const rpe = parseNumber(rawRpe);
  if (rpe <= 0) return 'optimal';
  if (rpe >= 9.5) return 'limit';
  if (rpe <= 6.5) return 'too_easy';
  return 'optimal';
}

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[()[\],./–—-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Curated Hevy & Strong canonical English/German exercise aliases -> catalog ID */
export const EXERCISE_SYNONYMS: Record<string, string> = {
  'bench press barbell': 'barbell_bench_press',
  'barbell bench press': 'barbell_bench_press',
  'bankdruecken langhantel': 'barbell_bench_press',
  'bankdrücken langhantel': 'barbell_bench_press',
  'bench press dumbbell': 'flat_db_press',
  'dumbbell bench press': 'flat_db_press',
  'incline bench press barbell': 'barbell_incline_bench',
  'barbell incline bench press': 'barbell_incline_bench',
  'incline bench press dumbbell': 'db_incline_press',
  'incline dumbbell press': 'db_incline_press',
  'chest press machine': 'horizontal_chest_press',
  'incline chest press machine': 'incline_chest_press',
  'chest fly machine': 'pec_deck_butterfly',
  'butterfly machine': 'pec_deck_butterfly',
  'pec deck': 'pec_deck_butterfly',
  'chest fly dumbbell': 'chest_fly_db',
  'dumbbell fly': 'chest_fly_db',
  'cable fly': 'cable_fly_mid',
  'squat barbell': 'barbell_back_squat',
  'barbell squat': 'barbell_back_squat',
  'back squat': 'barbell_back_squat',
  'kniebeuge langhantel': 'barbell_back_squat',
  'hack squat': 'hack_squat',
  'goblet squat': 'goblet_squat',
  'smith machine squat': 'smith_squat',
  'deadlift barbell': 'barbell_deadlift',
  'barbell deadlift': 'barbell_deadlift',
  'kreuzheben langhantel': 'barbell_deadlift',
  'romanian deadlift barbell': 'barbell_rdl',
  'barbell romanian deadlift': 'barbell_rdl',
  'romanian deadlift dumbbell': 'db_rdl',
  'dumbbell romanian deadlift': 'db_rdl',
  'leg press machine': 'leg_press_mid',
  'leg press': 'leg_press_mid',
  'leg extension machine': 'leg_extension',
  'leg extension': 'leg_extension',
  'seated leg curl machine': 'seated_leg_curl',
  'seated leg curl': 'seated_leg_curl',
  'lying leg curl machine': 'lying_leg_curl',
  'lying leg curl': 'lying_leg_curl',
  'hip thrust barbell': 'barbell_hip_thrust',
  'barbell hip thrust': 'barbell_hip_thrust',
  'hip thrust machine': 'hip_thrust_machine',
  'bulgarian split squat': 'bulgarian_split_squat',
  'bulgarian split squat dumbbell': 'bulgarian_split_squat',
  'lunge dumbbell': 'db_lunges',
  'walking lunge dumbbell': 'db_lunges',
  'hip abduction machine': 'hip_abduction_machine',
  'hip adduction machine': 'hip_adduction_machine',
  'standing calf raise machine': 'standing_calf_raise',
  'seated calf raise machine': 'calf_raise_seated',
  'seated calf raise': 'calf_raise_seated',
  'calf press on leg press': 'leg_press_calf_raise',
  'overhead press barbell': 'barbell_ohp',
  'barbell overhead press': 'barbell_ohp',
  'shoulder press machine': 'shoulder_press_machine',
  'shoulder press dumbbell': 'seated_db_shoulder_press',
  'arnold press dumbbell': 'arnold_press',
  'lateral raise dumbbell': 'db_lateral_raise',
  'lateral raise cable': 'cable_lateral_raise',
  'lateral raise machine': 'machine_lateral_raise',
  'reverse fly machine': 'reverse_pec_deck',
  'rear delt reverse fly machine': 'reverse_pec_deck',
  'face pull cable': 'face_pulls',
  'face pull': 'face_pulls',
  'lat pulldown cable': 'lat_pulldown_wide',
  'lat pulldown wide grip': 'lat_pulldown_wide',
  'lat pulldown close grip': 'close_grip_pulldown',
  'pull up': 'pull_up_free',
  'pull up assisted': 'assisted_pullup',
  'chin up': 'chin_up_free',
  'chin up assisted': 'assisted_chinup',
  'bent over row barbell': 'barbell_row',
  'barbell row': 'barbell_row',
  'dumbbell row': 'one_arm_db_row',
  'seated row cable': 'cable_row_wide',
  'seated cable row': 'cable_row_wide',
  'seated cable row close grip': 'seated_cable_row_close',
  'chest supported row machine': 'chest_supported_machine_row',
  't bar row': 't_bar_row',
  'shrug dumbbell': 'shrugs_db',
  'bicep curl dumbbell': 'incline_db_curl',
  'dumbbell curl': 'incline_db_curl',
  'hammer curl dumbbell': 'db_hammer_curl',
  'ez bar biceps curl': 'ez_bar_curl',
  'preacher curl machine': 'preacher_curl',
  'bicep curl cable': 'bayesian_cable_curl',
  'triceps pushdown cable': 'cable_triceps_pushdown_rope',
  'triceps rope pushdown': 'cable_triceps_pushdown_rope',
  'triceps extension cable': 'overhead_cable_triceps',
  'skullcrusher ez bar': 'skullcrusher_ez',
  'triceps dip': 'dip_free',
  'dip': 'dip_free',
  'dip assisted': 'assisted_dips',
  'push up': 'push_up',
  'plank': 'plank',
  'hanging leg raise': 'hanging_leg_raise',
  'crunch machine': 'ab_crunch_machine',
  'cable crunch': 'kneeling_cable_crunch',
  'back extension': 'glute_hyperextension',
  'glute kickback cable': 'cable_kickback',
  'step up dumbbell': 'step_up_db',
  'bench press smith machine': 'smith_bench_press',
  'smith machine bench press': 'smith_bench_press',
  'incline bench press smith machine': 'smith_incline_press',
  'smith machine incline bench press': 'smith_incline_press',
  'shoulder press smith machine': 'smith_shoulder_press',
  'smith machine shoulder press': 'smith_shoulder_press',
  'romanian deadlift smith machine': 'smith_rdl',
  'hip thrust smith machine': 'smith_hip_thrust',
  'calf raise smith machine': 'smith_calf_raise',
  'single arm lat pulldown': 'single_arm_lat_pulldown',
  'single arm cable row': 'single_arm_cable_row',
  'straight arm lat pulldown': 'straight_arm_pulldown',
  'high to low cable fly': 'high_to_low_cable_fly',
  'cable bicep curl': 'cable_bicep_curl',
  'cable triceps kickback': 'cable_triceps_kickback',
  'cable pull through': 'cable_pull_through',
  'cable woodchopper': 'cable_woodchopper',
  'sumo deadlift barbell': 'barbell_sumo_deadlift',
  'sumo deadlift': 'barbell_sumo_deadlift',
  'reverse lunge dumbbell': 'db_reverse_lunges',
  'pendulum squat': 'pendulum_squat',
  'v squat': 'pendulum_squat',
  'good morning barbell': 'barbell_good_morning',
  'good morning': 'barbell_good_morning',
  'kettlebell swing': 'kettlebell_swing',
  'decline bench press barbell': 'decline_bench_press',
  'decline chest press machine': 'decline_chest_press_machine',
  'dumbbell pullover': 'db_pullover',
  'pullover dumbbell': 'db_pullover',
  'shrug barbell': 'barbell_shrugs',
  'barbell shrug': 'barbell_shrugs',
  'concentration curl dumbbell': 'db_concentration_curl',
  'reverse curl ez bar': 'ez_reverse_curl',
  'wrist curl dumbbell': 'wrist_curl_db',
  'ab wheel': 'ab_wheel_rollout',
  'ab wheel rollout': 'ab_wheel_rollout',
  'pallof press': 'cable_pallof_press',
  'side plank': 'side_plank',
};

export function inferMuscleFromName(name: string): MuscleGroup {
  const n = name.toLowerCase();
  if (/(incline.*(chest|bench|press)|schräg.*brust)/.test(n)) return 'chest_upper';
  if (/(bench|chest|pec|brust|push[- ]?up|fly)/.test(n)) return 'chest';
  if (/(lat|pulldown|pull[- ]?up|chin[- ]?up|klimmzug|latzug)/.test(n)) return 'lats';
  if (/(row|ruder|shrug|trap|upper back)/.test(n)) return 'upper_back';
  if (/(lateral raise|seitheben|side delt)/.test(n)) return 'side_delts';
  if (/(rear delt|reverse fly|reverse pec|face pull|hintere schulter)/.test(n)) return 'rear_delts';
  if (/(overhead press|shoulder press|arnold|schulterdrücken|ohp)/.test(n)) return 'front_delts';
  if (/(bicep|curl|hammer)/.test(n)) return 'biceps';
  if (/(tricep|pushdown|skullcrusher|dip|trizeps)/.test(n)) return 'triceps';
  if (/(glute|hip thrust|abduct|kickback|gesäß|po\b)/.test(n)) return 'glutes';
  if (/(hamstring|leg curl|romanian|rdl|deadlift|beinbeuger|kreuzheben)/.test(n)) return 'hamstrings';
  if (/(adduct)/.test(n)) return 'adductors';
  if (/(calf|calves|waden)/.test(n)) return 'calves';
  if (/(squat|leg press|leg ext|lunge|quad|step[- ]?up|beinpresse|kniebeug)/.test(n)) return 'quads';
  if (/(ab\b|abs|crunch|plank|leg raise|bauch|core)/.test(n)) return 'abs';
  return 'chest';
}

export function inferEquipmentFromName(name: string): EquipmentCategory {
  const n = name.toLowerCase();
  if (/(barbell|langhantel|ez[- ]?bar|sz[- ]?stange|smith)/.test(n)) return 'barbell';
  if (/(dumbbell|kurzhantel|\bdb\b|\bkh\b)/.test(n)) return 'dumbbell';
  if (/(cable|kabel|rope|pulldown|seil)/.test(n)) return 'cable';
  if (/(bodyweight|plank|push[- ]?up|pull[- ]?up|chin[- ]?up|dip|hanging|körpergewicht)/.test(n)) {
    return 'bodyweight';
  }
  return 'machine';
}

export function matchExerciseName(
  sourceName: string,
  catalog: Exercise[],
  explicitId?: string,
): string | null {
  const byId = new Map(catalog.map((e) => [e.id, e]));
  if (explicitId && byId.has(explicitId)) return explicitId;

  const norm = normalizeName(sourceName);
  if (!norm) return null;

  // 1. Exact synonym match
  const syn = EXERCISE_SYNONYMS[norm];
  if (syn && byId.has(syn)) return syn;

  // 2. Exact German or English catalog name match
  for (const ex of catalog) {
    if (normalizeName(ex.name) === norm) return ex.id;
    const enName = localizeExerciseName(ex.id, ex.name, 'en');
    if (normalizeName(enName) === norm) return ex.id;
  }

  // 3. Token Jaccard similarity >= 0.65 against DE & EN names
  const srcTokens = new Set(norm.split(' ').filter((t) => t.length > 1));
  if (srcTokens.size === 0) return null;

  let bestId: string | null = null;
  let bestScore = 0;
  for (const ex of catalog) {
    const candidates = [
      normalizeName(ex.name),
      normalizeName(localizeExerciseName(ex.id, ex.name, 'en')),
    ];
    for (const cand of candidates) {
      const candTokens = new Set(cand.split(' ').filter((t) => t.length > 1));
      if (candTokens.size === 0) continue;
      let intersection = 0;
      for (const tok of srcTokens) {
        if (candTokens.has(tok)) intersection++;
      }
      const union = srcTokens.size + candTokens.size - intersection;
      const score = union > 0 ? intersection / union : 0;
      if (score > bestScore) {
        bestScore = score;
        bestId = ex.id;
      }
    }
  }

  return bestScore >= 0.65 ? bestId : null;
}

/**
 * Parses Hevy, Strong, or App CSV into a non-destructive preview ready for user confirmation.
 */
export function parseWorkoutCsv(
  rawCsv: string,
  catalog: Exercise[],
  existingLogs: WorkoutLog[],
  options: { unit?: CsvUnit; includeWarmups?: boolean } = {},
): CsvImportPreview {
  const rows = parseCsvRows(rawCsv);
  if (rows.length < 2) {
    return {
      format: 'unknown',
      workouts: [],
      newWorkoutCount: 0,
      duplicateWorkoutCount: 0,
      totalWorkingSets: 0,
      skippedWarmupSets: 0,
      mappings: [],
      warnings: ['Keine gültigen Trainingszeilen in der CSV-Datei gefunden.'],
    };
  }

  const rawHeaders = rows[0];
  const headers = rawHeaders.map(normalizeHeader);
  const format = detectCsvFormat(rawHeaders);
  const warnings: string[] = [];

  if (format === 'unknown') {
    return {
      format: 'unknown',
      workouts: [],
      newWorkoutCount: 0,
      duplicateWorkoutCount: 0,
      totalWorkingSets: 0,
      skippedWarmupSets: 0,
      mappings: [],
      warnings: [
        'Format nicht erkannt. Unterstützt werden Hevy CSV, Strong CSV und eigene App-CSV-Exporte.',
      ],
    };
  }

  const col = (name: string): number => headers.indexOf(name);
  const cell = (r: string[], idx: number): string => (idx >= 0 ? (r[idx] ?? '') : '');

  const weights = headers.map((key, index) => ({ index, key }))
    .filter(({ key }) => ['weight', 'weight_kg', 'weight_lbs'].includes(key));
  const units = new Set<CsvUnit>();
  let requiresUnit = false;
  let skippedRows = 0;

  const workoutMap = new Map<
    string,
    {
      title: string;
      startedAt: number;
      finishedAt: number;
      durationSec: number;
      exercises: Map<string, { sourceName: string; sourceExerciseId?: string; sets: LoggedSet[] }>;
    }
  >();

  let skippedWarmupSets = 0;
  const exerciseSetCounts = new Map<string, { count: number; explicitId?: string }>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];

    let title = 'Imported Workout';
    let startedAt: number | null = null;
    let finishedAt: number | null = null;
    let durationSec = 0;
    let exerciseName = '';
    let explicitExerciseId: string | undefined;
    let weightKg = 0;
    let reps = 0;
    let rir: RirFeedback = 'optimal';
    let details: SetDetails = {};
    let isWarmup = false;

    if (r.length > headers.length) { skippedRows++; continue; }
    if (format !== 'app') {
      title = cell(r, col('title')) || cell(r, col('workout_name')) || (format === 'hevy' ? 'Hevy' : 'Strong');
      startedAt = parseFlexibleTimestamp(cell(r, col('start_time')) || cell(r, col('date')));
      finishedAt = parseFlexibleTimestamp(cell(r, col('end_time')));
      durationSec = parseDurationToSeconds(cell(r, col('duration')));
      exerciseName = cell(r, col('exercise_title')) || cell(r, col('exercise_name'));
      const setType = externalSetType(cell(r, col('set_type')) || cell(r, col('set_order')) || cell(r, col('set_index')));
      if (setType === 'rest') continue;
      isWarmup = setType === 'warmup' && !options.includeWarmups;
      rir = setType === 'failure' ? 'limit' : rpeToRir(cell(r, col('rpe')));
      details = { setType, feedback: rir };
      reps = Math.round(parseNumber(cell(r, col('reps'))));
      if (!reps && /plank|unterarmstütz|wall sit|wandsitzen/i.test(exerciseName)) {
        reps = Math.round(parseNumber(cell(r, col('duration_seconds'))));
      }
      if (!exerciseName || startedAt === null || reps <= 0) { skippedRows++; continue; }
      // Never override explicit, conflicting units with a file-wide choice.
      const fields = weights.filter(({ index }) => cell(r, index));
      const nonzero = fields.filter(({ index }) => !/^0+([,.]0+)?$/.test(cell(r, index)));
      if (nonzero.length > 1 || !weights.length) { skippedRows++; continue; }
      const field = nonzero[0] ?? fields[0];
      if (field) {
        const match = cell(r, field.index).match(/^(\d+(?:[.,]\d+)?|[.,]\d+)\s*([a-z]*)$/i);
        if (!match) { skippedRows++; continue; }
        const tokens = [field.key.slice(7), match[2], cell(r, col('weight_unit'))].filter(Boolean);
        const specified = tokens.map(unitOf);
        if (specified.includes(undefined) || new Set(specified).size > 1) { skippedRows++; continue; }
        const unit = specified[0] ?? options.unit;
        const amount = parseNumber(match[1]);
        if (unit) units.add(unit);
        else if (amount > 0 && !isWarmup) requiresUnit = true;
        weightKg = unit === 'lbs' ? roundHalfKg(amount * LBS_TO_KG) : amount;
      }
    } else {
      title = cell(r, col('workout_title')) || 'Training';
      startedAt =
        parseFlexibleTimestamp(cell(r, col('start_time'))) ??
        parseFlexibleTimestamp(cell(r, col('date')));
      finishedAt = parseFlexibleTimestamp(cell(r, col('end_time')));
      explicitExerciseId = cell(r, col('exercise_id')) || undefined;
      exerciseName = cell(r, col('exercise_name'));
      weightKg = parseNumber(cell(r, col('weight_kg')));
      reps = Math.round(parseNumber(cell(r, col('reps'))));
      const rawRir = cell(r, col('rir'));
      const type = cell(r, col('set_type'));
      const reserve = cell(r, col('reserve_reps'));
      if (type === 'warmup' || type === 'normal' || type === 'drop' || type === 'failure') {
        details = { setType: type, rir: /^[0-4]$/.test(reserve) ? Number(reserve) : null,
          feedback: rawRir === 'too_easy' || rawRir === 'limit' ? rawRir : 'optimal' };
      }
      rir =
        rawRir === 'too_easy' || rawRir === 'limit' || rawRir === 'optimal'
          ? rawRir
          : 'optimal';
    }

    if (!exerciseName || startedAt === null) continue;
    if (isWarmup) {
      skippedWarmupSets++;
      continue;
    }
    if (reps <= 0) continue;

    const effectiveDuration =
      durationSec > 0
        ? durationSec
        : finishedAt && finishedAt > startedAt
          ? Math.round((finishedAt - startedAt) / 1000)
          : 2700;
    const effectiveFinished =
      finishedAt && finishedAt >= startedAt
        ? finishedAt
        : startedAt + effectiveDuration * 1000;

    const wKey = `${startedAt}__${title.trim().toLowerCase()}`;
    let w = workoutMap.get(wKey);
    if (!w) {
      w = {
        title: title.trim(),
        startedAt,
        finishedAt: effectiveFinished,
        durationSec: Math.max(60, effectiveDuration),
        exercises: new Map(),
      };
      workoutMap.set(wKey, w);
    }

    const exKey = explicitExerciseId || exerciseName;
    let exBucket = w.exercises.get(exKey);
    if (!exBucket) {
      exBucket = { sourceName: exerciseName.trim(), sourceExerciseId: explicitExerciseId, sets: [] };
      w.exercises.set(exKey, exBucket);
    }
    exBucket.sets.push({ weightKg: Math.max(0, weightKg), reps, rir, ...details });

    const prevCount = exerciseSetCounts.get(exerciseName.trim());
    exerciseSetCounts.set(exerciseName.trim(), {
      count: (prevCount?.count ?? 0) + 1,
      explicitId: prevCount?.explicitId ?? explicitExerciseId,
    });
  }

  // Build workouts sorted chronologically and check for duplicates against existingLogs
  const workouts: ParsedCsvWorkoutDraft[] = [...workoutMap.entries()]
    .map(([key, w]) => {
      const normTitle = w.title.toLowerCase();
      const isDuplicate = existingLogs.some(
        (existing) =>
          Math.abs(existing.startedAt - w.startedAt) <= 120_000 &&
          existing.templateTitle.trim().toLowerCase() === normTitle,
      );
      return {
        key,
        title: w.title,
        startedAt: w.startedAt,
        finishedAt: w.finishedAt,
        durationSec: w.durationSec,
        isDuplicate,
        entries: [...w.exercises.values()],
      };
    })
    .sort((a, b) => a.startedAt - b.startedAt);

  const mappings: ParsedCsvExerciseMapping[] = [...exerciseSetCounts.entries()]
    .map(([sourceName, info]) => ({
      sourceName,
      matchedExerciseId: matchExerciseName(sourceName, catalog, info.explicitId),
      inferredMuscle: inferMuscleFromName(sourceName),
      inferredEquipment: inferEquipmentFromName(sourceName),
      setCount: info.count,
    }))
    .sort((a, b) => {
      // Unmatched exercises first so user can review/remap them immediately
      if (a.matchedExerciseId === null && b.matchedExerciseId !== null) return -1;
      if (a.matchedExerciseId !== null && b.matchedExerciseId === null) return 1;
      return b.setCount - a.setCount;
    });

  const newWorkouts = workouts.filter((w) => !w.isDuplicate);
  const totalWorkingSets = newWorkouts.reduce(
    (sum, w) => sum + w.entries.reduce((s2, e) => s2 + e.sets.filter(isWorking).length, 0),
    0,
  );

  return {
    format,
    requiresUnit, skippedRows, units: [...units],
    workouts,
    newWorkoutCount: newWorkouts.length,
    duplicateWorkoutCount: workouts.length - newWorkouts.length,
    totalWorkingSets,
    skippedWarmupSets,
    mappings,
    warnings,
  };
}

/**
 * Converts a confirmed CsvImportPreview + optional user mapping overrides
 * into ready-to-persist WorkoutLog[] and new custom Exercise[] records.
 */
export function buildImportPayload(params: {
  preview: CsvImportPreview;
  mappingOverrides: Record<string, string | null>;
  catalog: Exercise[];
  existingLogs: WorkoutLog[];
  profileId?: string;
  userBodyweightKg?: number;
}): { newLogs: WorkoutLog[]; newExercises: Exercise[] } {
  const {
    preview,
    mappingOverrides,
    catalog,
    existingLogs,
    profileId,
    userBodyweightKg = 80,
  } = params;
  if (preview.requiresUnit) throw new Error('CSV_UNIT_REQUIRED');
  const catalogById = new Map(catalog.map((e) => [e.id, e]));
  const newExercises: Exercise[] = [];
  const createdBySource = new Map<string, Exercise>();

  // Track historical best e1RM per exercise so imported PRs are accurate
  const bestE1RmByExercise = new Map<string, number>();
  for (const log of existingLogs) {
    for (const entry of log.entries) {
      const prev = bestE1RmByExercise.get(entry.exerciseId) ?? 0;
      if (entry.bestE1Rm > prev) bestE1RmByExercise.set(entry.exerciseId, entry.bestE1Rm);
    }
  }

  const mappingMap = new Map(preview.mappings.map((m) => [m.sourceName, m]));

  const resolveExercise = (sourceName: string): Exercise => {
    const override =
      Object.prototype.hasOwnProperty.call(mappingOverrides, sourceName)
        ? mappingOverrides[sourceName]
        : mappingMap.get(sourceName)?.matchedExerciseId ?? null;

    if (override && catalogById.has(override)) {
      return catalogById.get(override)!;
    }

    const existingCustom = createdBySource.get(sourceName);
    if (existingCustom) return existingCustom;

    const meta = mappingMap.get(sourceName);
    const slug = normalizeName(sourceName).replace(/\s+/g, '_').slice(0, 32) || 'exercise';
    const inferredTimeBased = /\bplank\b|unterarmstütz|wall\s*sit|wandsitzen/i.test(
      sourceName,
    );
    let suffix = newExercises.length + 1;
    while (catalogById.has('imported_' + slug + '_' + suffix)) suffix++;
    const custom: Exercise = {
      id: `imported_${slug}_${suffix}`,
      name: sourceName,
      primaryMuscle: meta?.inferredMuscle ?? inferMuscleFromName(sourceName),
      secondaryMuscles: [],
      weightUnit: meta?.inferredEquipment === 'bodyweight' ? 'bodyweight_plus' : 'total',
      equipment: meta?.inferredEquipment ?? inferEquipmentFromName(sourceName),
      isUnilateral: false,
      stepKg: 2.5,
      isTimeBased: inferredTimeBased || undefined,
      cues: [],
      setup: {},
      isCustom: true,
      profileId,
    };
    catalogById.set(custom.id, custom);
    createdBySource.set(sourceName, custom);
    newExercises.push(custom);
    return custom;
  };

  const newLogs: WorkoutLog[] = [];
  for (const draft of preview.workouts) {
    if (draft.isDuplicate) continue;

    const entries: LoggedExerciseEntry[] = [];
    let totalVolumeKg = 0;
    let totalSets = 0;

    for (const rawEntry of draft.entries) {
      const ex = resolveExercise(rawEntry.sourceName);
      let bestE1Rm = 0;
      for (const s of rawEntry.sets.filter(isWorking)) {
        totalVolumeKg += computeSetVolumeKg({
          weightKg: s.weightKg,
          reps: s.reps,
          exercise: ex,
          userBodyweightKg,
        });
        totalSets += 1;
        const e1rm = calculateE1Rm(s.weightKg, s.reps, {
          weightUnit: ex.weightUnit,
          userBodyweightKg,
          bodyweightFactor: ex.bodyweightFactor,
          isTimeBased: ex.isTimeBased,
        });
        if (e1rm > bestE1Rm) bestE1Rm = e1rm;
      }

      const prevBest = bestE1RmByExercise.get(ex.id) ?? 0;
      const isPr = bestE1Rm > 0 && bestE1Rm > prevBest;
      if (bestE1Rm > prevBest) {
        bestE1RmByExercise.set(ex.id, bestE1Rm);
      }

      entries.push({
        exerciseId: ex.id,
        exerciseName: ex.name,
        primaryMuscle: ex.primaryMuscle,
        sets: rawEntry.sets,
        bestE1Rm,
        isPr,
      });
    }

    if (entries.length === 0) continue;

    newLogs.push({
      id: `csv_${preview.format}_${draft.startedAt}_${newLogs.length + 1}`,
      profileId,
      templateId: `imported_${preview.format}`,
      templateTitle: draft.title,
      startedAt: draft.startedAt,
      finishedAt: draft.finishedAt,
      durationSec: draft.durationSec,
      lowSleepMode: false,
      totalVolumeKg: Math.round(totalVolumeKg),
      totalSets,
      plannedSets: totalSets,
      isPartial: false,
      entries,
    });
  }

  return { newLogs, newExercises };
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (/[",\r\n;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatIsoLocal(ts: number): string {
  const d = new Date(ts);
  const datePart = toLocalDateKey(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${datePart} ${hh}:${mm}:${ss}`;
}

/**
 * Exports all workout logs as a clean, Excel-friendly UTF-8 BOM CSV
 * that is 100% round-trip importable back into the app.
 */
export function exportWorkoutsToCsv(logs: WorkoutLog[]): string {
  const header = [
    'date',
    'start_time',
    'end_time',
    'workout_title',
    'exercise_id',
    'exercise_name',
    'muscle_group',
    'set_index',
    'weight_kg',
    'reps',
    'rir',
    'e1rm_kg',
    'set_type',
    'reserve_reps',
  ];

  const lines: string[] = [header.join(',')];
  const sorted = [...logs].sort((a, b) => a.startedAt - b.startedAt);

  for (const log of sorted) {
    const dateKey = toLocalDateKey(new Date(log.startedAt));
    const startStr = formatIsoLocal(log.startedAt);
    const endStr = formatIsoLocal(log.finishedAt);

    for (const entry of log.entries) {
      entry.sets.forEach((set, idx) => {
        const e1rm = isWorking(set) ? calculateE1Rm(set.weightKg, set.reps) : '';
        lines.push(
          [
            dateKey,
            startStr,
            endStr,
            log.templateTitle,
            entry.exerciseId,
            entry.exerciseName,
            entry.primaryMuscle,
            idx + 1,
            set.weightKg,
            set.reps,
            set.feedback ?? (typeof set.rir === 'string' ? set.rir : 'optimal'),
            e1rm,
            typeOfSet(set),
            typeof set.rir === 'number' ? set.rir : '',
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      });
    }
  }

  return `\uFEFF${lines.join('\n')}\n`;
}
