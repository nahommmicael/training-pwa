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
/** The catalogue uses a separate upper-chest group; the atlas has one chest region. */
export function atlasRegion(id: string): Region | undefined {
  return id === 'chest_upper' ? 'chest' : Object.hasOwn(regions, id) ? id as Region : undefined;
}

export function distinctSecondary<T>(main: T | undefined, secondary: readonly (T | undefined)[]): T[] {
  return Array.from(new Set(secondary)).filter((id): id is T => id !== undefined && id !== main);
}
export type Period = 7 | 28 | 90 | 'all';
export type ChestSection = 'upper' | 'middle' | 'lower' | 'unknown';
export type AtlasEntry = { name: string; main?: Region; secondary?: Region[]; sets: number; chestSection?: ChestSection };
export type AtlasSession = {
  day: number;
  entries: AtlasEntry[];
};

/** Shared catalogue mapping for actual and planned work. Legacy fallback is caller-specific. */
export function atlasEntry(input: {
  name: string;
  exerciseId: string;
  sets: number;
  exercise?: { name: string; primaryMuscle: string; secondaryMuscles?: readonly string[] };
  fallbackPrimary?: string;
}): AtlasEntry {
  const { name, exerciseId, sets, exercise, fallbackPrimary } = input;
  const primary = exercise?.primaryMuscle ?? fallbackPrimary;
  const main = primary === undefined ? undefined : atlasRegion(primary);
  return {
    name,
    main,
    secondary: distinctSecondary(main, (exercise?.secondaryMuscles ?? []).map(atlasRegion)),
    sets,
    chestSection: main === 'chest' ? chestSection(exercise?.name ?? name, exerciseId, primary === 'chest_upper') : undefined,
  };
}
export function within<T extends AtlasSession>(logs: T[], end: number, period: Period) {
  if (period === 'all') return logs.filter((log) => log.day <= end);
  return logs.filter((log) => log.day > end - period && log.day <= end);
}
export function spanDays(logs: AtlasSession[], end: number, period: Period) {
  if (period !== 'all') return period;
  const first = logs.find((l) => l.day <= end)?.day;
  return first === undefined ? 28 : Math.max(7, end - first + 1);
}
export function summarize(logs: AtlasSession[], scale = 1) {
  const scaledEntries = (sources: { day: number; entry: AtlasEntry }[]) =>
    scale === 1 ? sources : sources.map(({ day, entry }) => ({ day, entry: { ...entry, sets: entry.sets * scale } }));
  const rows = regionKeys
    .map((id) => {
      const direct = logs.flatMap((log) =>
        log.entries.filter((e) => e.main === id).map((entry) => ({ day: log.day, entry })),
      );
      const indirect = logs.flatMap((log) =>
        log.entries
          .filter((e) => e.main !== id && e.secondary?.includes(id))
          .map((entry) => ({ day: log.day, entry })),
      );
      const directTotal = direct.reduce((sum, r) => sum + r.entry.sets, 0);
      const secondaryTotal = indirect.reduce((sum, r) => sum + r.entry.sets, 0);
      const sets = directTotal * scale;
      const involved = secondaryTotal * scale;
      const effectiveSets = Math.round((directTotal + secondaryTotal * 0.5) * scale * 10) / 10;
      return {
        id,
        direct: scaledEntries(direct),
        indirect: scaledEntries(indirect),
        sets,
        involved,
        effectiveSets,
        days: new Set(direct.map((r) => r.day)).size,
      };
    })
    .sort((a, b) => b.sets - a.sets);
  const entries = logs.flatMap((l) => l.entries);
  const unknown = entries.reduce((sum, e) => sum + (e.main ? 0 : e.sets), 0) * scale;
  const gaps = logs.some((l) => !l.entries.length);
  const total = entries.reduce((sum, e) => sum + (!e.main || regionKeys.includes(e.main) ? e.sets : 0), 0) * scale;
  return { rows, unknown, gaps, total, hasData: total > 0 };
}
export type Summary = ReturnType<typeof summarize>;
export type Area = Summary['rows'][number];

/** Classify the emphasis of direct chest exercises; ambiguous names remain unclassified. */
export function chestSection(name: string, exerciseId = '', upper = false): ChestSection {
  const text = `${exerciseId} ${name}`.toLowerCase();
  if (upper || /incline|schräg|low.to.high|unten nach oben/.test(text)) return 'upper';
  if (/decline|negativ|high.to.low|oben nach unten|\bdips?\b|dip_free|assisted_dips/.test(text)) return 'lower';
  if (/flat|flach|horizontal|brustpresse|chest.press|bench.press|bankdrücken|butterfly|pec.deck|fly|liegestütz|push.up|floor.press/.test(text)) return 'middle';
  return 'unknown';
}

export function chestBreakdown(direct: Area['direct']) {
  const sections: ChestSection[] = ['upper', 'middle', 'lower', 'unknown'];
  return sections.map((section) => {
    const exercises = new Map<string, number>();
    for (const { entry } of direct) {
      if ((entry.chestSection ?? chestSection(entry.name)) !== section) continue;
      exercises.set(entry.name, (exercises.get(entry.name) ?? 0) + entry.sets);
    }
    const items = [...exercises].map(([name, sets]) => ({ name, sets })).sort((a, b) => b.sets - a.sets);
    return { section, exercises: items, sets: items.reduce((sum, item) => sum + item.sets, 0) };
  }).filter((row) => row.section !== 'unknown' || row.sets > 0);
}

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

// Adjacent narrow targets, excluding regions already grouped by emphasis.
export const atlasNeighbors: Partial<Record<Region, Region[]>> = {
  quads: ['adductors'], hamstrings: ['adductors'],
  upper_back: ['traps'], chest: ['front_delts'],
  forearms: ['biceps', 'triceps'],
};

// Connected tap regions share one stable picker, including links reached in reverse.
const clusterByRegion = new Map<Region, Region[]>();
for (const source of Object.keys(atlasNeighbors) as Region[]) {
  if (clusterByRegion.has(source)) continue;
  const cluster = [source];
  for (const id of cluster) {
    for (const [from, to] of Object.entries(atlasNeighbors)) {
      if (from !== id && !to.includes(id)) continue;
      for (const member of [from as Region, ...to]) if (!cluster.includes(member)) cluster.push(member);
    }
  }
  for (const id of cluster) clusterByRegion.set(id, cluster);
}
export function atlasCluster(id: Region): readonly Region[] {
  return clusterByRegion.get(id) ?? [];
}
