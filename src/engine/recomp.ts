import type { BodyMetric, Exercise, MuscleGroup, WorkoutLog } from '../types/training';

export interface RollingWeightPoint {
  date: string;
  rawKg: number;
  avg7dKg: number;
}

export interface VolumeBucket {
  id: string;
  label: string;
  completedSets: number;
  targetSets: number;
}

const FOCUS_BUCKETS: Array<{
  id: string;
  label: string;
  muscles: MuscleGroup[];
  targetSets: number;
}> = [
  {
    id: 'chest',
    label: 'Brust (Fokus Obere)',
    muscles: ['chest_upper', 'chest'],
    targetSets: 11,
  },
  {
    id: 'back',
    label: 'Rücken & V-Form',
    muscles: ['lats', 'upper_back'],
    targetSets: 12,
  },
  {
    id: 'shoulders',
    label: 'Schultern (3D)',
    muscles: ['side_delts', 'rear_delts', 'front_delts'],
    targetSets: 13,
  },
  {
    id: 'arms',
    label: 'Arme (Bizeps & Trizeps)',
    muscles: ['biceps', 'triceps'],
    targetSets: 12,
  },
  {
    id: 'legs_glutes',
    label: 'Beine & Gesäß',
    muscles: ['quads', 'glutes', 'hamstrings', 'adductors'],
    targetSets: 23,
  },
  {
    id: 'calves_abs',
    label: 'Waden & Bauch',
    muscles: ['calves', 'abs'],
    targetSets: 12,
  },
];

export function calculateRolling7DayWeight(metrics: BodyMetric[]): {
  points: RollingWeightPoint[];
  latestRawKg: number | null;
  current7dAvg: number | null;
  prev7dAvg: number | null;
  weeklyDeltaKg: number | null;
} {
  const withWeight = [...metrics]
    .filter((m) => typeof m.weightKg === 'number' && m.weightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (withWeight.length === 0) {
    return {
      points: [],
      latestRawKg: null,
      current7dAvg: null,
      prev7dAvg: null,
      weeklyDeltaKg: null,
    };
  }

  // Deduplicate by date keeping latest entry per day
  const byDate = new Map<string, BodyMetric>();
  for (const m of withWeight) {
    byDate.set(m.date, m);
  }
  const daily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  const points: RollingWeightPoint[] = daily.map((entry) => {
    const endTs = new Date(entry.date + 'T12:00:00Z').getTime();
    const startTs = endTs - 6 * 24 * 60 * 60 * 1000;
    const windowEntries = daily.filter((d) => {
      const ts = new Date(d.date + 'T12:00:00Z').getTime();
      return ts >= startTs && ts <= endTs;
    });
    const avg =
      windowEntries.reduce((sum, w) => sum + (w.weightKg ?? 0), 0) /
      Math.max(1, windowEntries.length);

    return {
      date: entry.date,
      rawKg: entry.weightKg!,
      avg7dKg: Math.round(avg * 100) / 100,
    };
  });

  const latestPoint = points[points.length - 1];
  const latestTs = new Date(latestPoint.date + 'T12:00:00Z').getTime();
  const prevWindowEnd = latestTs - 7 * 24 * 60 * 60 * 1000;
  const prevWindowStart = prevWindowEnd - 6 * 24 * 60 * 60 * 1000;
  const prevWindowEntries = daily.filter((d) => {
    const ts = new Date(d.date + 'T12:00:00Z').getTime();
    return ts >= prevWindowStart && ts <= prevWindowEnd;
  });

  const prev7dAvg =
    prevWindowEntries.length > 0
      ? Math.round(
          (prevWindowEntries.reduce((s, w) => s + (w.weightKg ?? 0), 0) /
            prevWindowEntries.length) *
            100,
        ) / 100
      : null;

  const weeklyDeltaKg =
    prev7dAvg !== null
      ? Math.round((latestPoint.avg7dKg - prev7dAvg) * 100) / 100
      : null;

  return {
    points,
    latestRawKg: latestPoint.rawKg,
    current7dAvg: latestPoint.avg7dKg,
    prev7dAvg,
    weeklyDeltaKg,
  };
}

export function calculateWaistDelta(metrics: BodyMetric[]): {
  latestWaistCm: number | null;
  firstWaistCm: number | null;
  deltaCm: number | null;
} {
  const withWaist = [...metrics]
    .filter((m) => typeof m.waistCm === 'number' && m.waistCm > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (withWaist.length === 0) {
    return { latestWaistCm: null, firstWaistCm: null, deltaCm: null };
  }

  const first = withWaist[0].waistCm!;
  const latest = withWaist[withWaist.length - 1].waistCm!;
  return {
    latestWaistCm: latest,
    firstWaistCm: first,
    deltaCm: withWaist.length >= 2 ? Math.round((latest - first) * 10) / 10 : null,
  };
}

export function evaluateRecompStatus(params: {
  weightDeltaKg: number | null;
  waistDeltaCm: number | null;
  strengthTrendPct: number | null;
}): { title: string; detail: string } {
  const { weightDeltaKg, waistDeltaCm, strengthTrendPct } = params;

  if (waistDeltaCm !== null && waistDeltaCm <= -0.5 && (strengthTrendPct ?? 0) > 0) {
    return {
      title: 'Body Recomposition auf Kurs',
      detail:
        'Bauchumfang sinkt bei steigender Trainingskraft – das klarste Zeichen für Fettabbau bei gleichzeitigem Muskelaufbau.',
    };
  }

  if (weightDeltaKg !== null && Math.abs(weightDeltaKg) <= 0.35 && (strengthTrendPct ?? 0) > 0) {
    return {
      title: 'Stabiles Gewicht, steigende Kraft',
      detail:
        'Der 7-Tage-Schnitt bleibt ruhig während deine Kraftwerte klettern. Weiter sauber steigern.',
    };
  }

  if (weightDeltaKg !== null && weightDeltaKg > 0.6) {
    return {
      title: 'Gewichtsschnitt leicht steigend',
      detail:
        'In den ersten 2–4 Wochen unter Kreatin ist +1 bis 2 kg Wasser normal. Prüfe alle 2 Wochen den Bauchumfang.',
    };
  }

  if ((strengthTrendPct ?? 0) > 0) {
    return {
      title: 'Krafttrend positiv',
      detail:
        'Deine Arbeitsgewichte steigen. Ergänze morgens Gewicht & alle 14 Tage den Bauchumfang für das Gesamtbild.',
    };
  }

  return {
    title: 'Baseline wird aufgebaut',
    detail:
      'Trage 3–4× pro Woche das Morgengewicht und alle 14 Tage den Bauchumfang ein – ab Woche 2 siehst du den echten Trend.',
  };
}

export function calculateWeeklyMuscleVolume(
  logs: WorkoutLog[],
  exercisesMap: Map<string, Exercise>,
  nowMs: number = Date.now(),
): VolumeBucket[] {
  const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
  const recentLogs = logs.filter((l) => l.finishedAt >= sevenDaysAgo);

  const counts = new Map<MuscleGroup, number>();
  for (const log of recentLogs) {
    for (const entry of log.entries) {
      const ex = exercisesMap.get(entry.exerciseId);
      const muscle = ex?.primaryMuscle ?? entry.primaryMuscle;
      const setsCount = entry.sets.length;
      counts.set(muscle, (counts.get(muscle) ?? 0) + setsCount);
    }
  }

  return FOCUS_BUCKETS.map((bucket) => {
    const completedSets = bucket.muscles.reduce(
      (sum, m) => sum + (counts.get(m) ?? 0),
      0,
    );
    return {
      id: bucket.id,
      label: bucket.label,
      completedSets,
      targetSets: bucket.targetSets,
    };
  });
}
