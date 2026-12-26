import { regionKeys, type Region } from '../../shared/atlas/data';

export type CardioMachineId =
  | 'treadmill'
  | 'stationary_bike'
  | 'recumbent_bike'
  | 'rowing_machine'
  | 'stepper'
  | 'stairmaster'
  | 'spin_bike'
  | 'elliptical'
  | 'airbike'
  | 'skierg'
  | 'arm_ergometer'
  | 'curved_treadmill';

export type CardioMode = 'steady' | 'intervals';
export type CardioEffort = 'easy' | 'moderate' | 'hard';
export type CardioMetricKey = 'distanceKm' | 'level' | 'speedKmh' | 'inclinePct';

export interface CardioMetrics {
  distanceKm?: number;
  level?: number;
  speedKmh?: number;
  inclinePct?: number;
}

export interface CardioIntervalConfig {
  workSec: number;
  restSec: number;
  rounds: number;
}

export interface PlannedCardioBlock {
  id: string;
  machineId: CardioMachineId;
  mode: CardioMode;
  targetMinutes: number;
  effort?: CardioEffort;
  intervals?: CardioIntervalConfig;
}

export interface ActiveCardioEntry {
  id: string;
  machineId: CardioMachineId;
  mode: CardioMode;
  durationMinutes: number;
  effort: CardioEffort;
  metrics?: CardioMetrics;
  intervals?: CardioIntervalConfig;
  completed: boolean;
  completedAt?: number;
}

export interface LoggedCardioEntry {
  id: string;
  machineId: CardioMachineId;
  machineName: string;
  mode: CardioMode;
  durationMinutes: number;
  effort: CardioEffort;
  metrics?: CardioMetrics;
  intervals?: CardioIntervalConfig;
  estimatedLoad: number;
}

export interface CardioMachineSpec {
  id: CardioMachineId;
  nameDe: string;
  nameEn: string;
  tier: 'core' | 'extended';
  optionalMetrics: CardioMetricKey[];
  primaryRegions: Region[];
  secondaryRegions: Region[];
  systemicWeight: number;
  loadFactor: number;
}

export const CARDIO_MACHINES: readonly CardioMachineSpec[] = [
  // Kern-Geräte (8)
  {
    id: 'treadmill',
    nameDe: 'Laufband',
    nameEn: 'Treadmill',
    tier: 'core',
    optionalMetrics: ['distanceKm', 'speedKmh', 'inclinePct'],
    primaryRegions: ['quads', 'calves'],
    secondaryRegions: ['hamstrings', 'glutes'],
    systemicWeight: 0.75,
    loadFactor: 1.0,
  },
  {
    id: 'stationary_bike',
    nameDe: 'Fahrradergometer',
    nameEn: 'Stationary Bike',
    tier: 'core',
    optionalMetrics: ['distanceKm', 'level'],
    primaryRegions: ['quads'],
    secondaryRegions: ['glutes', 'calves'],
    systemicWeight: 0.6,
    loadFactor: 0.9,
  },
  {
    id: 'recumbent_bike',
    nameDe: 'Liegefahrrad',
    nameEn: 'Recumbent Bike',
    tier: 'core',
    optionalMetrics: ['distanceKm', 'level'],
    primaryRegions: ['quads'],
    secondaryRegions: ['glutes'],
    systemicWeight: 0.45,
    loadFactor: 0.85,
  },
  {
    id: 'rowing_machine',
    nameDe: 'Rudergerät',
    nameEn: 'Rowing Machine',
    tier: 'core',
    optionalMetrics: ['distanceKm', 'level'],
    primaryRegions: ['lats', 'upper_back', 'quads'],
    secondaryRegions: ['hamstrings', 'glutes', 'biceps', 'lower_back'],
    systemicWeight: 0.85,
    loadFactor: 1.1,
  },
  {
    id: 'stepper',
    nameDe: 'Stepper',
    nameEn: 'Stepper',
    tier: 'core',
    optionalMetrics: ['level'],
    primaryRegions: ['quads', 'glutes'],
    secondaryRegions: ['calves', 'hamstrings'],
    systemicWeight: 0.65,
    loadFactor: 0.95,
  },
  {
    id: 'stairmaster',
    nameDe: 'Treppensteiger',
    nameEn: 'StairMaster',
    tier: 'core',
    optionalMetrics: ['level'],
    primaryRegions: ['quads', 'glutes'],
    secondaryRegions: ['calves', 'hamstrings'],
    systemicWeight: 0.75,
    loadFactor: 1.05,
  },
  {
    id: 'spin_bike',
    nameDe: 'Spinning Bike',
    nameEn: 'Spin Bike',
    tier: 'core',
    optionalMetrics: ['distanceKm', 'level'],
    primaryRegions: ['quads'],
    secondaryRegions: ['glutes', 'calves'],
    systemicWeight: 0.75,
    loadFactor: 1.0,
  },
  {
    id: 'elliptical',
    nameDe: 'Crosstrainer',
    nameEn: 'Elliptical',
    tier: 'core',
    optionalMetrics: ['distanceKm', 'level', 'inclinePct'],
    primaryRegions: ['quads', 'glutes'],
    secondaryRegions: ['hamstrings', 'calves'],
    systemicWeight: 0.6,
    loadFactor: 0.95,
  },
  // Erweiterte / optionale Studio-Geräte (4)
  {
    id: 'airbike',
    nameDe: 'Airbike',
    nameEn: 'Airbike',
    tier: 'extended',
    optionalMetrics: ['distanceKm', 'level'],
    primaryRegions: ['quads', 'front_delts', 'chest'],
    secondaryRegions: ['lats', 'triceps', 'glutes'],
    systemicWeight: 0.9,
    loadFactor: 1.15,
  },
  {
    id: 'skierg',
    nameDe: 'SkiErg',
    nameEn: 'SkiErg',
    tier: 'extended',
    optionalMetrics: ['distanceKm', 'level'],
    primaryRegions: ['lats', 'triceps', 'abs'],
    secondaryRegions: ['upper_back', 'rear_delts', 'hamstrings'],
    systemicWeight: 0.8,
    loadFactor: 1.05,
  },
  {
    id: 'arm_ergometer',
    nameDe: 'Handergometer',
    nameEn: 'Arm Ergometer',
    tier: 'extended',
    optionalMetrics: ['distanceKm', 'level'],
    primaryRegions: ['front_delts', 'upper_back', 'biceps'],
    secondaryRegions: ['triceps', 'chest', 'forearms'],
    systemicWeight: 0.55,
    loadFactor: 0.9,
  },
  {
    id: 'curved_treadmill',
    nameDe: 'Laufband ohne Motor',
    nameEn: 'Curved Treadmill',
    tier: 'extended',
    optionalMetrics: ['distanceKm', 'speedKmh'],
    primaryRegions: ['quads', 'hamstrings', 'calves'],
    secondaryRegions: ['glutes'],
    systemicWeight: 0.85,
    loadFactor: 1.1,
  },
] as const;

const CARDIO_MACHINE_MAP = new Map<CardioMachineId, CardioMachineSpec>(
  CARDIO_MACHINES.map((m) => [m.id, m]),
);

export interface CardioIntervalPreset {
  id: string;
  labelDe: string;
  labelEn: string;
  workSec: number;
  restSec: number;
  rounds: number;
}

export const CARDIO_INTERVAL_PRESETS: readonly CardioIntervalPreset[] = [
  {
    id: '30_30',
    labelDe: '30/30 · 8 Runden',
    labelEn: '30/30 · 8 rounds',
    workSec: 30,
    restSec: 30,
    rounds: 8,
  },
  {
    id: '45_45',
    labelDe: '45/45 · 8 Runden',
    labelEn: '45/45 · 8 rounds',
    workSec: 45,
    restSec: 45,
    rounds: 8,
  },
  {
    id: '60_60',
    labelDe: '60/60 · 10 Runden',
    labelEn: '60/60 · 10 rounds',
    workSec: 60,
    restSec: 60,
    rounds: 10,
  },
] as const;

export function getCardioMachine(id: CardioMachineId): CardioMachineSpec {
  return CARDIO_MACHINE_MAP.get(id) ?? CARDIO_MACHINES[0];
}

export function getCardioMachineName(id: CardioMachineId, lang: 'de' | 'en' = 'de'): string {
  const m = getCardioMachine(id);
  return lang === 'en' ? m.nameEn : m.nameDe;
}

export function getCardioEffortLabel(effort: CardioEffort, lang: 'de' | 'en' = 'de'): string {
  if (lang === 'en') {
    return effort === 'easy' ? 'Easy' : effort === 'hard' ? 'Hard' : 'Moderate';
  }
  return effort === 'easy' ? 'Leicht' : effort === 'hard' ? 'Anstrengend' : 'Moderat';
}

export function computeIntervalTotalSeconds(cfg: CardioIntervalConfig): number {
  const work = Number.isFinite(cfg.workSec) && cfg.workSec > 0 ? cfg.workSec : 0;
  const rest = Number.isFinite(cfg.restSec) && cfg.restSec >= 0 ? cfg.restSec : 0;
  const rounds = Number.isFinite(cfg.rounds) && cfg.rounds > 0 ? Math.round(cfg.rounds) : 0;
  return Math.max(0, Math.round(rounds * (work + rest)));
}

export function getCardioIntervalPhase(cfg: CardioIntervalConfig, elapsedSec: number) {
  const totalSec = computeIntervalTotalSeconds(cfg);
  const blockLen = Math.max(1, cfg.workSec + cfg.restSec);
  const clamped = Math.max(0, Math.min(elapsedSec, totalSec));
  const roundIndex = Math.min(cfg.rounds - 1, Math.floor(clamped / blockLen));
  const done = clamped >= totalSec;
  const roundOffset = roundIndex * blockLen;
  const inWork = !done && clamped - roundOffset < cfg.workSec;
  const startSec = done ? totalSec : roundOffset + (inWork ? 0 : cfg.workSec);
  const endSec = done ? totalSec : roundOffset + (inWork ? cfg.workSec : blockLen);
  return {
    round: roundIndex + 1,
    inWork,
    phaseRemaining: Math.max(0, endSec - clamped),
    startSec,
    endSec,
    done,
  };
}

export function computeIntervalTotalMinutes(cfg: CardioIntervalConfig): number {
  const totalSec = computeIntervalTotalSeconds(cfg);
  return totalSec > 0 ? Math.max(1, Math.round(totalSec / 60)) : 1;
}

export function sanitizeCardioMetrics(raw?: CardioMetrics): CardioMetrics | undefined {
  if (!raw) return undefined;
  const out: CardioMetrics = {};
  if (typeof raw.distanceKm === 'number' && Number.isFinite(raw.distanceKm) && raw.distanceKm > 0) {
    out.distanceKm = Math.round(raw.distanceKm * 100) / 100;
  }
  if (typeof raw.level === 'number' && Number.isFinite(raw.level) && raw.level > 0) {
    out.level = Math.round(raw.level * 10) / 10;
  }
  if (typeof raw.speedKmh === 'number' && Number.isFinite(raw.speedKmh) && raw.speedKmh > 0) {
    out.speedKmh = Math.round(raw.speedKmh * 10) / 10;
  }
  if (typeof raw.inclinePct === 'number' && Number.isFinite(raw.inclinePct) && raw.inclinePct > 0) {
    out.inclinePct = Math.round(raw.inclinePct * 10) / 10;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const EFFORT_MULTIPLIER: Record<CardioEffort, number> = {
  easy: 3.2,
  moderate: 5.5,
  hard: 8.2,
};

/**
 * Honest approximate cardio load estimate derived from duration, subjective effort,
 * mode, machine factor, and optional incline/speed hints. Never presented as watts.
 */
export function estimateCardioLoad(params: {
  machineId: CardioMachineId;
  mode: CardioMode;
  durationMinutes: number;
  effort: CardioEffort;
  metrics?: CardioMetrics;
}): number {
  const { machineId, mode, durationMinutes, effort, metrics } = params;
  const safeMinutes =
    Number.isFinite(durationMinutes) && durationMinutes > 0 ? Math.min(300, durationMinutes) : 0;
  if (safeMinutes <= 0) return 0;

  const machine = getCardioMachine(machineId);
  const effortFactor = EFFORT_MULTIPLIER[effort] ?? EFFORT_MULTIPLIER.moderate;
  const modeFactor = mode === 'intervals' ? 1.18 : 1.0;

  let bonus = 1.0;
  if (metrics) {
    if (
      typeof metrics.inclinePct === 'number' &&
      Number.isFinite(metrics.inclinePct) &&
      metrics.inclinePct > 0
    ) {
      bonus += Math.min(0.18, metrics.inclinePct * 0.015);
    }
    const impliedSpeed =
      typeof metrics.speedKmh === 'number' && Number.isFinite(metrics.speedKmh) && metrics.speedKmh > 0
        ? metrics.speedKmh
        : typeof metrics.distanceKm === 'number' &&
            Number.isFinite(metrics.distanceKm) &&
            metrics.distanceKm > 0
          ? metrics.distanceKm / (safeMinutes / 60)
          : 0;
    if (impliedSpeed >= 10) {
      bonus += Math.min(0.08, (impliedSpeed - 10) * 0.015 + 0.02);
    }
  }
  const clampedBonus = Math.min(1.25, Math.max(0.9, bonus));
  const raw = safeMinutes * effortFactor * modeFactor * machine.loadFactor * clampedBonus;
  return Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 0;
}

/**
 * Computes dampened, faster-decaying recovery penalty (0..30) per Atlas region
 * for cardio entries performed within the last 48 hours.
 * Cardio never marks a muscle as "fully blocked" like heavy resistance sets do.
 */
export function computeCardioRecoveryPenalty(
  entries: Array<{ entry: LoggedCardioEntry; ageHours: number }>,
): Record<Region, number> {
  const out = {} as Record<Region, number>;
  for (const r of regionKeys) out[r] = 0;

  for (const { entry, ageHours } of entries) {
    if (!Number.isFinite(ageHours) || ageHours < 0 || ageHours > 48) continue;
    const load = Number.isFinite(entry.estimatedLoad) && entry.estimatedLoad > 0 ? entry.estimatedLoad : 0;
    if (load <= 0) continue;

    const machine = getCardioMachine(entry.machineId);
    const decay = Math.exp(-ageHours / 18);
    const baseImpulse = Math.min(24, (load / 100) * 14 * machine.systemicWeight);

    for (const r of machine.primaryRegions) {
      out[r] += baseImpulse * decay;
    }
    for (const r of machine.secondaryRegions) {
      out[r] += baseImpulse * 0.45 * decay;
    }
    if (load >= 80) {
      const sys = baseImpulse * 0.18 * decay;
      for (const r of regionKeys) {
        out[r] += sys;
      }
    }
  }

  for (const r of regionKeys) {
    out[r] = Math.round(Math.min(30, Math.max(0, out[r])) * 10) / 10;
  }
  return out;
}

export interface CardioLogsSummary {
  totalMinutes: number;
  totalEstimatedLoad: number;
  sessionsCount: number;
  entriesCount: number;
  topMachineId: CardioMachineId | null;
}

export function summarizeCardioLogs(
  logs: Array<{ cardioEntries?: LoggedCardioEntry[] }>,
): CardioLogsSummary {
  let totalMinutes = 0;
  let totalEstimatedLoad = 0;
  let sessionsCount = 0;
  let entriesCount = 0;
  const byMachine = new Map<CardioMachineId, number>();

  for (const log of logs) {
    const entries = log.cardioEntries;
    if (!entries || entries.length === 0) continue;
    let countedSession = false;
    for (const e of entries) {
      const mins = Number.isFinite(e.durationMinutes) && e.durationMinutes > 0 ? e.durationMinutes : 0;
      if (mins <= 0) continue;
      const load = Number.isFinite(e.estimatedLoad) && e.estimatedLoad > 0 ? e.estimatedLoad : 0;
      totalMinutes += mins;
      totalEstimatedLoad += load;
      entriesCount += 1;
      byMachine.set(e.machineId, (byMachine.get(e.machineId) ?? 0) + mins);
      countedSession = true;
    }
    if (countedSession) sessionsCount += 1;
  }

  let topMachineId: CardioMachineId | null = null;
  let topMins = 0;
  for (const [id, mins] of byMachine.entries()) {
    if (mins > topMins) {
      topMins = mins;
      topMachineId = id;
    }
  }

  return {
    totalMinutes: Math.round(totalMinutes),
    totalEstimatedLoad: Math.round(totalEstimatedLoad),
    sessionsCount,
    entriesCount,
    topMachineId,
  };
}

export function formatCardioBrief(
  block: {
    machineId: CardioMachineId;
    mode: CardioMode;
    durationMinutes?: number;
    targetMinutes?: number;
    effort?: CardioEffort;
    intervals?: CardioIntervalConfig;
  },
  lang: 'de' | 'en' = 'de',
): string {
  const name = getCardioMachineName(block.machineId, lang);
  const mins = block.durationMinutes ?? block.targetMinutes ?? (block.intervals ? computeIntervalTotalMinutes(block.intervals) : 0);
  const minUnit = lang === 'en' ? 'min' : 'Min.';
  if (block.mode === 'intervals' && block.intervals) {
    const { rounds, workSec, restSec } = block.intervals;
    return `${name} · ${rounds}× ${workSec}/${restSec} s`;
  }
  const parts = [name];
  if (mins > 0) parts.push(`${mins} ${minUnit}`);
  if (block.effort) parts.push(getCardioEffortLabel(block.effort, lang));
  return parts.join(' · ');
}

export function formatCardioMetricsInline(
  metrics: CardioMetrics | undefined,
  lang: 'de' | 'en' = 'de',
): string {
  if (!metrics) return '';
  const fmt = (n: number) =>
    lang === 'en' ? String(n) : String(n).replace('.', ',');
  const parts: string[] = [];
  if (typeof metrics.distanceKm === 'number' && metrics.distanceKm > 0) {
    parts.push(`${fmt(metrics.distanceKm)} km`);
  }
  if (typeof metrics.speedKmh === 'number' && metrics.speedKmh > 0) {
    parts.push(`${fmt(metrics.speedKmh)} km/h`);
  }
  if (typeof metrics.inclinePct === 'number' && metrics.inclinePct > 0) {
    parts.push(`${fmt(metrics.inclinePct)} %`);
  }
  if (typeof metrics.level === 'number' && metrics.level > 0) {
    parts.push(`${lang === 'en' ? 'Lvl' : 'Stufe'} ${fmt(metrics.level)}`);
  }
  return parts.join(' · ');
}
