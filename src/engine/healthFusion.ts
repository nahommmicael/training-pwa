import { isRegularStrengthSession, withSessionMode } from './progression';
import { workingEntry, feedbackOf } from './setDetails';
import type { BodyMetric, Exercise, WorkoutLog } from '../types/training';
import { toLocalDateKey } from './schedule';
import { formatLocalizedNumber, toDisplayWeight, type MassUnit } from './weightUnits';

export type HealthConnectionState = 'disconnected' | 'no_samples' | 'partial' | 'connected';
/** Each provider returns daily totals, in local calendar dates and canonical units. */
export interface DailyHealthSample {
  date: string;
  proteinGrams?: number;
  caloriesKcal?: number;
  /** Sleep attributed to the date on which the night ends. */
  sleepHours?: number;
  bodyweightKg?: number;
}
export interface HealthSnapshot {
  state: HealthConnectionState;
  samples: DailyHealthSample[];
}
export interface HealthDataProvider {
  /** Optional explicit user-initiated read authorization for a native provider. */
  requestReadAccess?(): Promise<void>;
  readSnapshot(range: { from: string; through: string }): Promise<HealthSnapshot>;
}
export const disconnectedHealthProvider: HealthDataProvider = {
  async readSnapshot() { return { state: 'disconnected', samples: [] }; },
};

export type HealthLanguage = 'de' | 'en';
export type HealthInsightId = 'sleep_plateau' | 'low_energy' | 'protein_gap' | 'creatine' | 'recovery' | 'momentum' | 'more_data';
export interface HealthInsight {
  id: HealthInsightId;
  text: string;
  suggestLowSleep?: boolean;
}
type Average = { value: number; days: number };
export interface HealthFusionResult {
  state: HealthConnectionState;
  protein?: Average;
  proteinPerKg?: number;
  calories?: Average;
  sleep?: Average;
  weightChangeKg?: number;
  weightDays?: number;
  insight?: HealthInsight;
}
export interface HealthFusionInput {
  snapshot: HealthSnapshot;
  logs: WorkoutLog[];
  exercises: Map<string, Exercise>;
  bodyMetrics: BodyMetric[];
  creatineStartDate?: string;
  now?: Date;
  language: HealthLanguage;
  hidden?: boolean;
  weightUnit?: MassUnit;
}

const DAY_FIELDS = ['proteinGrams', 'caloriesKcal', 'sleepHours', 'bodyweightKg'] as const;
function dayOffset(date: Date, offset: number): string {
  const day = new Date(date);
  day.setDate(day.getDate() + offset);
  return toLocalDateKey(day);
}
export function healthDateRange(now = new Date()) {
  return { from: dayOffset(now, -27), through: dayOffset(now, 0) };
}
function validValue(field: typeof DAY_FIELDS[number], value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (field === 'sleepHours') return value >= 0 && value <= 24;
  return value > 0;
}
function dailySamples(snapshot: HealthSnapshot, now: Date) {
  const { from, through } = healthDateRange(now);
  const days = new Map<string, DailyHealthSample>();
  for (const sample of snapshot.samples) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sample.date) || sample.date < from || sample.date > through) continue;
    const day = days.get(sample.date) ?? { date: sample.date };
    for (const field of DAY_FIELDS) if (validValue(field, sample[field])) day[field] = sample[field];
    if (DAY_FIELDS.some(field => day[field] !== undefined)) days.set(day.date, day);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}
function mean(values: number[]): Average | undefined {
  return values.length ? { value: values.reduce((sum, value) => sum + value, 0) / values.length, days: values.length } : undefined;
}
function averageField(samples: DailyHealthSample[], field: typeof DAY_FIELDS[number], from: string, through: string) {
  return mean(samples.filter(s => s.date >= from && s.date <= through).flatMap(s => s[field] === undefined ? [] : [s[field]!]));
}
function metricDays(metrics: BodyMetric[], field: 'weightKg' | 'waistCm', from: string, through: string) {
  const readings = new Map<string, number>();
  for (const metric of [...metrics].sort((a,b) => field === 'weightKg' ? (a.weightMeasuredAt ?? a.createdAt) - (b.weightMeasuredAt ?? b.createdAt) : a.createdAt - b.createdAt)) {
    const value = metric[field];
    if (metric.date >= from && metric.date <= through && typeof value === 'number' && Number.isFinite(value) && value > 0) readings.set(metric.date, value);
  }
  return readings;
}
function strengthTrend(logs: WorkoutLog[], exercises: Map<string, Exercise>, now: Date) {
  const previous = new Map<string, number>();
  const current = new Map<string, number>();
  const recentFrom = dayOffset(now, -6);
  const previousFrom = dayOffset(now, -13);
  const through = dayOffset(now, 0);
  for (const log of logs) {
    const date = toLocalDateKey(new Date(log.finishedAt));
    if (date < previousFrom || date > through) continue;
    const target = date >= recentFrom ? current : previous;
    for (const entry of log.entries.map(workingEntry)) {
      if (!isRegularStrengthSession(withSessionMode(entry, log))) continue;
      const ex = exercises.get(entry.exerciseId);
      if (!ex || ex.isTimeBased || !entry.sets.length || !Number.isFinite(entry.bestE1Rm) || entry.bestE1Rm <= 0) continue;
      target.set(entry.exerciseId, Math.max(target.get(entry.exerciseId) ?? 0, entry.bestE1Rm));
    }
  }
  const changes = [...current].flatMap(([id, value]) => {
    const before = previous.get(id);
    return before ? [(value - before) / before] : [];
  }).sort((a,b) => a-b);
  if (!changes.length) return undefined;
  const middle = Math.floor(changes.length / 2);
  return changes.length % 2 ? changes[middle] : (changes[middle - 1] + changes[middle]) / 2;
}
function load(logs: WorkoutLog[]) {
  const sets = logs.flatMap(log => log.entries.flatMap(entry => workingEntry(entry).sets));
  return { sets: sets.length, limitRate: sets.length ? sets.filter(set => feedbackOf(set) === 'limit').length / sets.length : 0,
    cardio: logs.reduce((sum, log) => sum + (log.cardioEntries ?? []).reduce((minutes, entry) => minutes + Math.max(0, entry.durationMinutes || 0), 0), 0) };
}

/** Heuristic coaching from observed data, never a clinical diagnosis. */
export function evaluateHealthFusion(input: HealthFusionInput): HealthFusionResult {
  const { snapshot, logs, exercises, bodyMetrics, creatineStartDate, language, hidden = false, weightUnit = 'kg', now = new Date() } = input;
  const en = language === 'en';
  if (snapshot.state === 'disconnected') return { state: 'disconnected' };
  const samples = dailySamples(snapshot, now);
  if (snapshot.state === 'no_samples' || !samples.length) return { state: 'no_samples' };
  const today = dayOffset(now, 0), yesterday = dayOffset(now, -1), start = dayOffset(now, -6), previousStart = dayOffset(now, -13), previousEnd = dayOffset(now, -7);
  // In-progress nutrition days would artificially depress full-day averages.
  const protein = averageField(samples, 'proteinGrams', previousEnd, yesterday);
  const calories = averageField(samples, 'caloriesKcal', previousEnd, yesterday);
  const sleep = averageField(samples, 'sleepHours', start, today);
  const weights = metricDays(bodyMetrics, 'weightKg', dayOffset(now, -27), today);
  for (const sample of samples) if (sample.bodyweightKg !== undefined && !weights.has(sample.date)) weights.set(sample.date, sample.bodyweightKg);
  const weightRows = [...weights].sort(([a],[b]) => a.localeCompare(b));
  const weightsIn = (from: string, through: string) => mean(weightRows.filter(([day]) => day >= from && day <= through).map(([,value]) => value));
  const week = weightsIn(start, today), prior = weightsIn(previousStart, previousEnd);
  const bodyweight = week?.value ?? weightRows.at(-1)?.[1];
  const weightChange = week && prior && week.days >= 2 && prior.days >= 2 ? week.value - prior.value : undefined;
  const proteinPerKg = protein && bodyweight ? protein.value / bodyweight : undefined;
  const complete = Boolean(protein && calories && sleep && averageField(samples, 'bodyweightKg', start, today));
  const recentLogs = logs.filter(log => { const date = toLocalDateKey(new Date(log.finishedAt)); return date >= start && date <= today; });
  const weeklyLoad = load(recentLogs);
  const yesterdayLoad = load(recentLogs.filter(log => toLocalDateKey(new Date(log.finishedAt)) === yesterday));
  const strength = strengthTrend(logs, exercises, now);
  const plateau = strength !== undefined && Math.abs(strength) <= .02;
  const declining = strength !== undefined && strength < -.02;
  const highEffort = weeklyLoad.sets >= 5 && weeklyLoad.limitRate >= .35;
  const proteinReliable = protein !== undefined && protein.days >= 3 && proteinPerKg !== undefined;
  const make = (id: HealthInsightId, de: string, english: string, suggestLowSleep = false): HealthInsight => ({ id, text: en ? english : de, ...(suggestLowSleep ? { suggestLowSleep } : {}) });
  let insight: HealthInsight;
  if (sleep && sleep.days >= 3 && sleep.value < 6.5 && (plateau || declining || highEffort)) {
    insight = make('sleep_plateau', 'Wenig Schlaf kann deine Kraftentwicklung gerade bremsen. Eine ruhigere Einheit kann dir helfen.', 'Short sleep may be slowing your strength progress. A lighter session can help.', true);
  } else if (!hidden && weightChange !== undefined && prior && -weightChange / prior.value > .0075 && declining && (weeklyLoad.sets >= 45 || (weeklyLoad.sets >= 35 && weeklyLoad.cardio >= 90))) {
    insight = make('low_energy', 'Hohe Last, schneller Gewichtsverlust und sinkende Kraft können auf ein knappes Energiebudget hindeuten. Prüfe die Energiezufuhr und erwäge eine Entlastungswoche.', 'High training load, rapid weight loss and falling strength may indicate insufficient energy. Review food intake and consider a deload.');
  } else if (!hidden && weightChange !== undefined && weightChange < -.4 && proteinReliable && proteinPerKg! < 1.8 && (plateau || declining || highEffort)) {
    const deRange = weightUnit === 'lbs' ? '0,8–1,0 g Protein pro lb' : '1,8–2,2 g Protein pro kg';
    const enRange = weightUnit === 'lbs' ? '0.8–1.0 g of protein per lb' : '1.8–2.2 g of protein per kg';
    insight = make('protein_gap', `Im Defizit können ${deRange} Körpergewicht helfen, Kraft und Muskulatur zu erhalten.`, `During a calorie deficit, ${enRange} may help maintain strength and muscle.`);
  } else {
    let creatineGain: number | undefined;
    if (!hidden && creatineStartDate && creatineStartDate >= dayOffset(now, -27) && creatineStartDate <= today && week && week.days >= 2) {
      const startDate = new Date(`${creatineStartDate}T12:00:00`);
      const baseline = weightsIn(dayOffset(startDate, -7), dayOffset(startDate, -1));
      const waistBefore = [...metricDays(bodyMetrics, 'waistCm', dayOffset(now, -27), dayOffset(startDate, -1))].sort(([a],[b]) => a.localeCompare(b)).at(-1)?.[1];
      const waistAfter = [...metricDays(bodyMetrics, 'waistCm', creatineStartDate > start ? creatineStartDate : start, today)].sort(([a],[b]) => a.localeCompare(b)).at(-1)?.[1];
      if (baseline && baseline.days >= 2 && waistBefore !== undefined && waistAfter !== undefined && Math.abs(waistAfter - waistBefore) <= .5) creatineGain = week.value - baseline.value;
    }
    const recentProtein = samples.find(sample => sample.date === yesterday)?.proteinGrams;
    const lastSleep = samples.find(sample => sample.date === today)?.sleepHours;
    const hardYesterday = yesterdayLoad.sets >= 10 || (yesterdayLoad.sets >= 6 && yesterdayLoad.limitRate >= .3);
    if (creatineGain !== undefined && creatineGain >= .8 - 1e-8 && creatineGain <= 1.8 + 1e-8) {
      insight = make('creatine', 'Nach dem Kreatin-Start kann der Gewichtsanstieg bei stabilem Bauchumfang durch mehr Wasser im Muskel entstehen.', 'After starting creatine, weight gain with a stable waist may reflect extra water stored in muscle.');
    } else if (hardYesterday && lastSleep !== undefined && lastSleep >= 7.5 && recentProtein !== undefined && bodyweight && recentProtein / bodyweight >= 1.6) {
      insight = make('recovery', 'Guter Schlaf und ausreichend Protein nach der gestrigen harten Einheit unterstützen deine Erholung.', 'Good sleep and sufficient protein after yesterday’s hard session support recovery.');
    } else if (!hidden && strength !== undefined && strength > .02 && proteinReliable && proteinPerKg! >= 1.6 && weightChange !== undefined && Math.abs(weightChange) <= .4) {
      insight = make('momentum', 'Deine Kraft steigt bei ruhigem Gewichtstrend und guter Proteinversorgung. Du bist auf einem soliden Kurs.', 'Strength is increasing alongside a steady weight trend and good protein intake. You are on a solid course.');
    } else if (sleep && sleep.days >= 3 && sleep.value >= 7.5) {
      insight = make('more_data', 'Deine erfassten Nächte bieten eine gute Grundlage für die Erholung.', 'Your recorded nights provide a good foundation for recovery.');
    } else {
      insight = make('more_data', 'Mit weiteren vergleichbaren Trainings- und Gesundheitsdaten wird deine Einordnung präziser.', 'More comparable workouts and health data will make your guidance more precise.');
    }
  }
  return { state: snapshot.state === 'connected' && complete ? 'connected' : 'partial', protein, calories, sleep,
    proteinPerKg: hidden ? undefined : proteinPerKg, weightChangeKg: hidden ? undefined : weightChange,
    weightDays: hidden || weightChange === undefined ? undefined : (week?.days ?? 0) + (prior?.days ?? 0), insight };
}

export function formatHealthWeightChange(kg: number, unit: MassUnit, language: HealthLanguage) {
  const value = toDisplayWeight(kg, unit);
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  return `${rounded === 0 ? '' : value < 0 ? '−' : '+'}${formatLocalizedNumber(rounded, language, 1, 1)} ${unit}/${language === 'en' ? 'wk' : 'Wo.'}`;
}
