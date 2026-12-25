export const regions = {
  chest: 'Brust',
  lats: 'Latissimus',
  upper_back: 'Oberer Rücken',
  traps: 'Nacken & Trapez',
  lower_back: 'Unterer Rücken',
  front_delts: 'Vordere Schulter',
  side_delts: 'Seitliche Schulter',
  rear_delts: 'Hintere Schulter',
  biceps: 'Bizeps',
  triceps: 'Trizeps',
  forearms: 'Unterarme',
  abs: 'Gerader Bauch',
  obliques: 'Seitlicher Bauch',
  glutes: 'Gesäß',
  quads: 'Quadrizeps',
  hamstrings: 'Beinbeuger',
  adductors: 'Adduktoren',
  calves: 'Waden',
};
export type Region = keyof typeof regions;
export const regionKeys = Object.keys(regions) as Region[];
export type Period = 7 | 28 | 90 | 'all';
export type AtlasSession = {
  day: number;
  entries: { name: string; main?: Region; secondary?: Region[]; sets: number }[];
};
export function within<T extends AtlasSession>(logs: T[], end: number, period: Period) {
  if (period === 'all') return logs.filter((log) => log.day <= end);
  return logs.filter((log) => log.day > end - period && log.day <= end);
}
export function spanDays(logs: AtlasSession[], end: number, period: Period) {
  if (period !== 'all') return period;
  const first = logs.find((l) => l.day <= end)?.day;
  return first === undefined ? 28 : Math.max(7, end - first + 1);
}
export function summarize(logs: AtlasSession[]) {
  const rows = regionKeys
    .map((id) => {
      const direct = logs.flatMap((log) =>
        log.entries.filter((e) => e.main === id).map((entry) => ({ day: log.day, entry })),
      );
      const indirect = logs.flatMap((log) =>
        log.entries
          .filter((e) => e.secondary?.includes(id))
          .map((entry) => ({ day: log.day, entry })),
      );
      const sets = direct.reduce((sum, r) => sum + r.entry.sets, 0);
      const involved = indirect.reduce((sum, r) => sum + r.entry.sets, 0);
      const effectiveSets = Math.round((sets + involved * 0.5) * 10) / 10;
      return {
        id,
        direct,
        indirect,
        sets,
        involved,
        effectiveSets,
        days: new Set(direct.map((r) => r.day)).size,
      };
    })
    .sort((a, b) => b.sets - a.sets);
  const unknown = logs.flatMap((l) => l.entries).reduce((sum, e) => sum + (e.main ? 0 : e.sets), 0);
  const gaps = logs.some((l) => !l.entries.length);
  const total = unknown + rows.reduce((sum, r) => sum + r.sets, 0);
  return { rows, unknown, gaps, total, hasData: total > 0 };
}
export type Summary = ReturnType<typeof summarize>;
export type Area = Summary['rows'][number];

// Absolute bins scaled to the chosen period, never ranked against another muscle or person.
export function bins(period: Period, actualDays?: number) {
  const days = period === 'all' ? Math.max(7, actualDays ?? 28) : period;
  return [1, ...[3, 6, 9].map((n) => Math.floor((n * days) / 7) + 1)];
}
export function band(sets: number, period: Period, actualDays?: number) {
  return bins(period, actualDays).filter((min) => sets >= min).length;
}

/**
 * Readiness → Recovery-Farbband (0–4, Richtung umgekehrt zur Volumen-Heatmap):
 * 4 = frisch (96–100 %), 0 = belegt (0–24 %).
 * Eingabe wird defensiv auf 0–100 geklemmt.
 */
export function recoveryBand(readiness: number): number {
  return Math.max(0, Math.min(4, Math.round(Math.max(0, Math.min(100, readiness)) / 25)));
}

const PUSH_REGIONS: Region[] = ['chest', 'front_delts', 'triceps'];
const PULL_REGIONS: Region[] = ['lats', 'upper_back', 'rear_delts', 'traps', 'biceps'];
const UPPER_EXTRA: Region[] = ['side_delts', 'forearms'];
const LOWER_REGIONS: Region[] = ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'];

/** Structural balance split (direct primary sets only — factual ratios, no arbitrary scoring). */
export function balance(summary: Summary) {
  const get = (ids: Region[]) =>
    ids.reduce((sum, id) => sum + (summary.rows.find((r) => r.id === id)?.sets ?? 0), 0);
  const push = get(PUSH_REGIONS);
  const pull = get(PULL_REGIONS);
  const pushPull = push + pull;
  const pushPct = pushPull ? Math.round((push / pushPull) * 100) : 0;
  const pullPct = pushPull ? 100 - pushPct : 0;

  const upper = push + pull + get(UPPER_EXTRA);
  const lower = get(LOWER_REGIONS);
  const upperLower = upper + lower;
  const upperPct = upperLower ? Math.round((upper / upperLower) * 100) : 0;
  const lowerPct = upperLower ? 100 - upperPct : 0;

  return { push, pull, pushPull, pushPct, pullPct, upper, lower, upperLower, upperPct, lowerPct };
}
