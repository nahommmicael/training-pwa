import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  ChevronRight,
  Plus,
  Trash2,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { db } from '../../db/database';
import {
  calculateE1Rm,
  detectPlateau,
  formatWeight,
} from '../../engine/progression';
import {
  calculateRolling7DayWeight,
  calculateWaistDelta,
  calculateWeeklyMuscleVolume,
  evaluateRecompStatus,
} from '../../engine/recomp';
import {
  calculateMuscleGroupLevels,
  calculateSinceDayOneGains,
  evaluateStrengthLevel,
} from '../../engine/standards';
import {
  computeSetVolumeKg,
  getHistoryForExercise,
  getLatestUserBodyweightKg,
} from '../../engine/workoutActions';
import {
  MUSCLE_LABELS,
  type BodyMetric,
  type Exercise,
  type WorkoutLog,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { RollingNumber } from '../ui/RollingNumber';
import { StrengthTierBar } from '../ui/StrengthTierBar';
import { VolumeZoneBar } from '../ui/VolumeZoneBar';

interface ProgressViewProps {
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  exercises: Exercise[];
  exercisesMap: Map<string, Exercise>;
}

type Segment = 'overview' | 'strength' | 'history';

const SEGMENTS: Array<[Segment, string]> = [
  ['overview', 'Überblick'],
  ['strength', 'Kraft'],
  ['history', 'Historie'],
];

function formatDateDe(tsOrDate: number | string): string {
  const d =
    typeof tsOrDate === 'number'
      ? new Date(tsOrDate)
      : new Date(tsOrDate + 'T12:00:00');
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  logs,
  bodyMetrics,
  exercises,
  exercisesMap,
}) => {
  const [segment, setSegment] = useState<Segment>('overview');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(
    'incline_chest_press',
  );
  const [selectedLog, setSelectedLog] = useState<WorkoutLog | null>(null);
  const [metricPad, setMetricPad] = useState<'weight' | 'waist' | null>(null);
  const [editSetState, setEditSetState] = useState<{
    logId: string;
    entryIdx: number;
    setIdx: number;
    field: 'weight' | 'reps';
    value: number;
    title: string;
  } | null>(null);

  const segmentIndex = SEGMENTS.findIndex(([id]) => id === segment);

  const sortedLogs = useMemo(
    () => [...logs].sort((a, b) => b.finishedAt - a.finishedAt),
    [logs],
  );

  const userBw = useMemo(
    () => getLatestUserBodyweightKg(bodyMetrics),
    [bodyMetrics],
  );

  const weightStats = useMemo(
    () => calculateRolling7DayWeight(bodyMetrics),
    [bodyMetrics],
  );
  const waistStats = useMemo(() => calculateWaistDelta(bodyMetrics), [bodyMetrics]);
  const weeklyVolume = useMemo(
    () => calculateWeeklyMuscleVolume(logs, exercisesMap),
    [logs, exercisesMap],
  );
  const muscleRankings = useMemo(
    () => calculateMuscleGroupLevels(logs, exercises, userBw),
    [logs, exercises, userBw],
  );
  const dayOneStats = useMemo(
    () => calculateSinceDayOneGains(logs, exercisesMap, userBw),
    [logs, exercisesMap, userBw],
  );

  const overallStrengthTrendPct = useMemo(() => {
    const pcts: number[] = [];
    for (const ex of exercises) {
      const hist = getHistoryForExercise(ex.id, logs);
      if (hist.length >= 2) {
        const latest = hist[0].bestE1Rm;
        const first = hist[hist.length - 1].bestE1Rm;
        if (first > 0) {
          pcts.push(((latest - first) / first) * 100);
        }
      }
    }
    if (pcts.length === 0) return null;
    return pcts.reduce((a, b) => a + b, 0) / pcts.length;
  }, [exercises, logs]);

  const recompEval = useMemo(
    () =>
      evaluateRecompStatus({
        weightDeltaKg: weightStats.weeklyDeltaKg,
        waistDeltaCm: waistStats.deltaCm,
        strengthTrendPct: overallStrengthTrendPct,
      }),
    [weightStats.weeklyDeltaKg, waistStats.deltaCm, overallStrengthTrendPct],
  );

  const selectableExercises = useMemo(() => {
    const loggedIds = new Set<string>();
    for (const l of logs) {
      for (const e of l.entries) loggedIds.add(e.exerciseId);
    }
    return [...exercises].sort((a, b) => {
      const aHas = loggedIds.has(a.id) ? 0 : 1;
      const bHas = loggedIds.has(b.id) ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.name.localeCompare(b.name);
    });
  }, [exercises, logs]);

  const activeExercise =
    exercisesMap.get(selectedExerciseId) ?? selectableExercises[0];

  const exerciseStrengthSeries = useMemo(() => {
    if (!activeExercise) return [];
    const chronological = [...logs]
      .sort((a, b) => a.finishedAt - b.finishedAt)
      .flatMap((log) =>
        log.entries
          .filter((e) => e.exerciseId === activeExercise.id && e.sets.length > 0)
          .map((entry) => ({
            date: log.finishedAt,
            entry,
            maxWeight:
              activeExercise.weightUnit === 'assisted'
                ? Math.min(...entry.sets.map((s) => s.weightKg))
                : Math.max(...entry.sets.map((s) => s.weightKg)),
            bestE1Rm:
              entry.bestE1Rm ||
              Math.max(
                ...entry.sets.map((s) =>
                  calculateE1Rm(s.weightKg, s.reps, {
                    weightUnit: activeExercise.weightUnit,
                    userBodyweightKg: userBw,
                    bodyweightFactor: activeExercise.bodyweightFactor,
                  }),
                ),
              ),
          })),
      );
    return chronological;
  }, [activeExercise, logs, userBw]);

  const activeExerciseHistoryNewest = useMemo(
    () =>
      activeExercise ? getHistoryForExercise(activeExercise.id, logs) : [],
    [activeExercise, logs],
  );
  const activePlateau = useMemo(
    () =>
      detectPlateau(
        activeExerciseHistoryNewest,
        activeExercise?.weightUnit ?? 'total',
      ),
    [activeExerciseHistoryNewest, activeExercise],
  );

  const activeExerciseStrengthLevel = useMemo(() => {
    if (!activeExercise || exerciseStrengthSeries.length === 0) return null;
    const latest = exerciseStrengthSeries[exerciseStrengthSeries.length - 1];
    const bestSet = latest.entry.sets[0];
    if (!bestSet) return null;
    return evaluateStrengthLevel({
      exercise: activeExercise,
      weightKg: bestSet.weightKg,
      reps: bestSet.reps,
      e1RmOverride: latest.bestE1Rm,
      userBodyweightKg: userBw,
    });
  }, [activeExercise, exerciseStrengthSeries, userBw]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const saveMetricToday = async (field: 'weight' | 'waist', val: number) => {
    if (val <= 0) return;
    const existing = bodyMetrics.find((m) => m.date === todayStr);
    await db.bodyMetrics.put(
      existing
        ? {
            ...existing,
            ...(field === 'weight' ? { weightKg: val } : { waistCm: val }),
          }
        : {
            id: `bm_${todayStr}_${Date.now()}`,
            date: todayStr,
            ...(field === 'weight' ? { weightKg: val } : { waistCm: val }),
            createdAt: Date.now(),
          },
    );
  };

  const handleEditLoggedSet = async (val: number) => {
    if (!editSetState) return;
    const targetLog = logs.find((l) => l.id === editSetState.logId);
    if (!targetLog) return;

    const updatedEntries = targetLog.entries.map((entry, eIdx) => {
      if (eIdx !== editSetState.entryIdx) return entry;
      const ex = exercisesMap.get(entry.exerciseId);
      const updatedSets = entry.sets.map((s, sIdx) => {
        if (sIdx !== editSetState.setIdx) return s;
        return editSetState.field === 'weight'
          ? { ...s, weightKg: val }
          : { ...s, reps: Math.max(1, Math.round(val)) };
      });
      const bestE1Rm = Math.max(
        0,
        ...updatedSets.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: ex?.weightUnit,
            userBodyweightKg: userBw,
            bodyweightFactor: ex?.bodyweightFactor,
          }),
        ),
      );
      return { ...entry, sets: updatedSets, bestE1Rm };
    });

    let totalVolumeKg = 0;
    let totalSets = 0;
    for (const entry of updatedEntries) {
      const ex = exercisesMap.get(entry.exerciseId);
      for (const s of entry.sets) {
        totalVolumeKg += computeSetVolumeKg({
          weightKg: s.weightKg,
          reps: s.reps,
          exercise: ex,
          userBodyweightKg: userBw,
        });
        totalSets += 1;
      }
    }

    const updatedLog: WorkoutLog = {
      ...targetLog,
      entries: updatedEntries,
      totalVolumeKg: Math.round(totalVolumeKg),
      totalSets,
    };
    await db.workoutLogs.put(updatedLog);
    setSelectedLog(updatedLog);
  };

  const handleDeleteLog = async (logId: string) => {
    await db.workoutLogs.delete(logId);
    setSelectedLog(null);
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-28 space-y-4 animate-view-in">
      <header className="pt-1">
        <p className="text-[12px] font-medium uppercase tracking-wider text-ink-secondary">
          Stärke, Ästhetik & Recomp
        </p>
        <h1 className="text-[30px] font-bold tracking-tight text-white leading-tight">
          Verlauf
        </h1>
      </header>

      {/* #15 Sliding iOS 18 Segmented Control */}
      <div className="relative grid grid-cols-3 rounded-xl bg-surface-1 p-1 border border-white/[0.06]">
        <div
          aria-hidden="true"
          className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-surface-3 shadow"
          style={{
            transform: `translate3d(${segmentIndex * 100}%, 0, 0)`,
            transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
        {SEGMENTS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSegment(id)}
            className={`relative z-10 h-8 rounded-lg text-[13px] font-semibold transition-colors ${
              segment === id ? 'text-white' : 'text-ink-secondary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SEGMENT 1: OVERVIEW (MOTIVATION & AESTHETIC STRENGTH COCKPIT) */}
      {segment === 'overview' && (
        <div className="space-y-4 animate-view-in">
          {/* #4 Gesamt-Kraftlevel & Muskelgruppen-Ranking */}
          <section className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-blue">
                  Dein Kraft-Level ({formatWeight(userBw)} kg Maßstab)
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <h2 className="text-[20px] font-bold text-white">
                    {muscleRankings.ratedGroupsCount > 0
                      ? muscleRankings.overallTier.label
                      : 'Bereit für Tag 1'}
                  </h2>
                  {muscleRankings.ratedGroupsCount > 0 && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${muscleRankings.overallTier.bgClass} ${muscleRankings.overallTier.textClass}`}
                    >
                      Score {Math.round(muscleRankings.overallPct)} / 100
                    </span>
                  )}
                </div>
              </div>
              <Trophy
                className="h-5 w-5 shrink-0"
                style={{
                  color:
                    muscleRankings.ratedGroupsCount > 0
                      ? muscleRankings.overallTier.color
                      : '#636366',
                }}
              />
            </div>

            <div className="space-y-3 pt-0.5">
              {muscleRankings.groups.map((g) => (
                <div key={g.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="text-white/95 font-medium truncate">
                      {g.label}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {g.gainPctSinceStart !== null && g.gainPctSinceStart > 0 && (
                        <span className="text-[11px] font-semibold text-accent-green tabular-nums">
                          +{g.gainPctSinceStart} %
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          g.hasData
                            ? `${g.tier.bgClass} ${g.tier.textClass}`
                            : 'bg-surface-2 text-ink-tertiary'
                        }`}
                      >
                        {g.hasData ? g.tier.label : 'Offen'}
                      </span>
                    </div>
                  </div>

                  {/* 5-tier scale bar per aesthetic muscle group */}
                  <div className="relative h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                    <div
                      className="absolute inset-0 opacity-20"
                      style={{
                        background:
                          'linear-gradient(90deg, #636366 0%, #0A84FF 28%, #32ADE6 52%, #30D158 76%, #FFD60A 100%)',
                      }}
                    />
                    {g.hasData && (
                      <div
                        className="relative h-full rounded-full overflow-hidden"
                        style={{
                          width: `${Math.max(6, g.progressPct)}%`,
                          transition:
                            'width 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${(100 / Math.max(6, g.progressPct)) * 100}%`,
                            background:
                              'linear-gradient(90deg, #8E8E93 0%, #0A84FF 28%, #32ADE6 52%, #30D158 76%, #FFD60A 100%)',
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* #5 Rot -> Orange -> Blau -> Grün Wochenvolumen-Zonen */}
          <section className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-white">
                  Wochenvolumen (letzte 7 Tage)
                </h2>
                <p className="text-[11px] text-ink-secondary">
                  Rot = noch offen · Blau = Aufbau · Grün = optimal
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {weeklyVolume.map((b, idx) => (
                <VolumeZoneBar
                  key={b.id}
                  label={b.label}
                  completedSets={b.completedSets}
                  targetSets={b.targetSets}
                  delayMs={idx * 45}
                />
              ))}
            </div>
          </section>

          {/* #8 "Seit Tag 1"-Transformation & Top-3 Kraftsprünge */}
          <section className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-accent-green" />
                <h2 className="text-[16px] font-semibold text-white">
                  Dein Fortschritt seit Tag 1
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3">
                <p className="text-[11px] text-ink-secondary">
                  Einheiten gesamt
                </p>
                <p className="mt-1 text-[22px] font-bold text-white">
                  <RollingNumber value={dayOneStats.totalWorkouts} />
                </p>
              </div>
              <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3">
                <p className="text-[11px] text-ink-secondary">
                  Bewegtes Gewicht
                </p>
                <p className="mt-1 text-[22px] font-bold text-white">
                  <RollingNumber
                    value={dayOneStats.totalTons}
                    decimals={1}
                    suffix=" t"
                  />
                </p>
              </div>
            </div>

            {dayOneStats.topGains.length > 0 ? (
              <div className="space-y-2 pt-1 border-t border-white/[0.06]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                  Größte Kraftsprünge seit Start
                </p>
                {dayOneStats.topGains.map((g) => (
                  <div
                    key={g.exerciseId}
                    className="flex items-center justify-between gap-2 text-[13px]"
                  >
                    <span className="text-white/90 truncate">
                      {g.exerciseName}
                    </span>
                    <span className="shrink-0 font-semibold text-accent-green tabular-nums">
                      {g.deltaWeightKg > 0
                        ? `${g.isAssisted ? '-' : '+'}${formatWeight(g.deltaWeightKg)} kg `
                        : ''}
                      (+{g.gainPct} %)
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-ink-secondary">
                Ab deiner 2. Woche erscheinen hier automatisch deine stärksten Kraftsprünge seit Tag 1.
              </p>
            )}
          </section>

          {/* Body-Recomp-Radar */}
          <section className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-blue">
                  Recomp-Radar
                </p>
                <h2 className="mt-1 text-[17px] font-semibold text-white">
                  {recompEval.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMetricPad('weight')}
                className="flex items-center gap-1 rounded-xl bg-surface-2 px-2.5 py-1.5 text-[12px] font-medium text-white active:bg-surface-3"
              >
                <Plus className="h-3.5 w-3.5" />
                Messwert
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-secondary">
              {recompEval.detail}
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setMetricPad('weight')}
                className="rounded-2xl bg-black/50 border border-white/[0.06] p-3 text-left"
              >
                <p className="text-[11px] text-ink-secondary">
                  7-Tage-Gewicht (Ø)
                </p>
                <p className="mt-1 text-[20px] font-semibold text-white tabular-nums">
                  {weightStats.current7dAvg !== null
                    ? `${formatWeight(weightStats.current7dAvg)} kg`
                    : '—'}
                </p>
                <p className="text-[11px] text-ink-tertiary tabular-nums">
                  {weightStats.weeklyDeltaKg !== null
                    ? `${weightStats.weeklyDeltaKg >= 0 ? '+' : ''}${formatWeight(weightStats.weeklyDeltaKg)} kg / Woche`
                    : 'Täglich glättend'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMetricPad('waist')}
                className="rounded-2xl bg-black/50 border border-white/[0.06] p-3 text-left"
              >
                <p className="text-[11px] text-ink-secondary">Bauchumfang</p>
                <p className="mt-1 text-[20px] font-semibold text-white tabular-nums">
                  {waistStats.latestWaistCm !== null
                    ? `${formatWeight(waistStats.latestWaistCm)} cm`
                    : '—'}
                </p>
                <p className="text-[11px] text-ink-tertiary tabular-nums">
                  {waistStats.deltaCm !== null
                    ? `${waistStats.deltaCm >= 0 ? '+' : ''}${formatWeight(waistStats.deltaCm)} cm seit Start`
                    : 'Alle 14 Tage messen'}
                </p>
              </button>
            </div>

            {weightStats.points.length >= 2 && (
              <div className="pt-2">
                <WeightTrendChart points={weightStats.points.slice(-21)} />
              </div>
            )}
          </section>
        </div>
      )}

      {/* SEGMENT 2: STRENGTH / e1RM CURVE + FULL 5-TIER SCALE */}
      {segment === 'strength' && (
        <div className="space-y-4 animate-view-in">
          <div className="rounded-2xl border border-white/[0.08] bg-surface-1 p-3">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-secondary mb-1.5">
              Übung auswählen
            </label>
            <select
              value={activeExercise?.id ?? ''}
              onChange={(e) => setSelectedExerciseId(e.target.value)}
              className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] font-medium text-white focus:outline-none"
            >
              {selectableExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>

          {activeExercise && (
            <section className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-4 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[12px] text-ink-secondary">
                    {MUSCLE_LABELS[activeExercise.primaryMuscle]}
                  </p>
                  <h2 className="text-[18px] font-semibold text-white">
                    {activeExercise.name}
                  </h2>
                </div>
                <TrendingUp className="h-5 w-5 text-accent-blue shrink-0" />
              </div>

              {activeExerciseStrengthLevel && (
                <div className="rounded-2xl bg-black/45 border border-white/[0.06] p-3">
                  <StrengthTierBar level={activeExerciseStrengthLevel} />
                </div>
              )}

              {activePlateau && (
                <div className="rounded-xl bg-accent-amber/10 border border-accent-amber/30 px-3 py-2 text-[12px] text-accent-amber flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  3 Einheiten ohne Kraft- oder Wiederholungs-Plus.
                </div>
              )}

              {exerciseStrengthSeries.length === 0 ? (
                <p className="py-8 text-center text-[14px] text-ink-secondary">
                  Noch keine abgeschlossenen Sätze für diese Übung geloggt.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3">
                      <p className="text-[11px] text-ink-secondary">
                        Bestes e1RM (Epley)
                      </p>
                      <p className="mt-1 text-[20px] font-semibold text-accent-green tabular-nums">
                        {formatWeight(
                          Math.max(
                            ...exerciseStrengthSeries.map((p) => p.bestE1Rm),
                          ),
                        )}{' '}
                        kg
                      </p>
                    </div>
                    <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3">
                      <p className="text-[11px] text-ink-secondary">
                        {activeExercise.weightUnit === 'assisted'
                          ? 'Niedrigste Hilfe'
                          : 'Höchstes Gewicht'}
                      </p>
                      <p className="mt-1 text-[20px] font-semibold text-white tabular-nums">
                        {formatWeight(
                          activeExercise.weightUnit === 'assisted'
                            ? Math.min(
                                ...exerciseStrengthSeries.map(
                                  (p) => p.maxWeight,
                                ),
                              )
                            : Math.max(
                                ...exerciseStrengthSeries.map(
                                  (p) => p.maxWeight,
                                ),
                              ),
                        )}{' '}
                        {activeExercise.weightUnit === 'assisted'
                          ? 'kg Hilfe'
                          : activeExercise.weightUnit === 'per_hand'
                            ? 'kg/H'
                            : 'kg'}
                      </p>
                    </div>
                  </div>

                  {exerciseStrengthSeries.length >= 2 && (
                    <StrengthE1RmChart points={exerciseStrengthSeries} />
                  )}

                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    {[...exerciseStrengthSeries]
                      .reverse()
                      .slice(0, 6)
                      .map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-[13px]"
                        >
                          <span className="text-ink-secondary tabular-nums">
                            {formatDateDe(item.date)}
                          </span>
                          <span className="text-white tabular-nums">
                            {item.entry.sets
                              .map((s) => `${formatWeight(s.weightKg)}×${s.reps}`)
                              .join(' · ')}
                          </span>
                        </div>
                      ))}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      )}

      {/* SEGMENT 3: HISTORY */}
      {segment === 'history' && (
        <div className="space-y-2.5 animate-view-in">
          {sortedLogs.length === 0 ? (
            <div className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-8 text-center space-y-1.5">
              <Calendar className="h-6 w-6 text-ink-tertiary mx-auto" />
              <p className="text-[15px] font-medium text-white">
                Noch kein Training geloggt
              </p>
              <p className="text-[13px] text-ink-secondary">
                Starte deine erste Einheit im Tab „Training“.
              </p>
            </div>
          ) : (
            sortedLogs.map((log) => (
              <button
                key={log.id}
                type="button"
                onClick={() => setSelectedLog(log)}
                className="w-full rounded-2xl border border-white/[0.08] bg-surface-1 p-4 flex items-center justify-between gap-3 text-left active:bg-surface-2 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-[12px] text-ink-secondary tabular-nums">
                    {formatDateDe(log.finishedAt)} ·{' '}
                    {Math.max(1, Math.round(log.durationSec / 60))} Min.
                  </p>
                  <p className="mt-0.5 text-[15px] font-semibold text-white truncate">
                    {log.templateTitle}
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-secondary tabular-nums">
                    {log.totalSets} {log.totalSets === 1 ? 'Satz' : 'Sätze'} ·{' '}
                    {log.totalVolumeKg.toLocaleString('de-DE')} kg Volumen
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
              </button>
            ))
          )}
        </div>
      )}

      {/* Workout Log Detail & Edit Sheet */}
      <ModalSheet
        open={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.templateTitle ?? ''}
        subtitle={
          selectedLog
            ? `${formatDateDe(selectedLog.finishedAt)} · ${selectedLog.totalSets} ${
                selectedLog.totalSets === 1 ? 'Satz' : 'Sätze'
              } · Tippen zum Bearbeiten`
            : undefined
        }
      >
        {selectedLog && (
          <div className="space-y-3 pb-3">
            {selectedLog.entries.map((entry, eIdx) => (
              <div
                key={`${entry.exerciseId}_${eIdx}`}
                className="rounded-2xl bg-surface-2 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold text-white">
                    {entry.exerciseName}
                  </p>
                  {entry.isPr && (
                    <span className="rounded-md bg-accent-green/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-green">
                      PR
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {entry.sets.map((s, sIdx) => (
                    <div
                      key={sIdx}
                      className="flex items-center justify-between text-[13px] rounded-xl bg-black/40 px-3 py-2"
                    >
                      <span className="text-ink-secondary tabular-nums">
                        Satz {sIdx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEditSetState({
                              logId: selectedLog.id,
                              entryIdx: eIdx,
                              setIdx: sIdx,
                              field: 'weight',
                              value: s.weightKg,
                              title: `${entry.exerciseName} · Satz ${sIdx + 1}`,
                            })
                          }
                          className="rounded-lg bg-surface-3 px-2.5 py-1 font-medium text-white tabular-nums"
                        >
                          {formatWeight(s.weightKg)} kg
                        </button>
                        <span className="text-ink-tertiary">×</span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditSetState({
                              logId: selectedLog.id,
                              entryIdx: eIdx,
                              setIdx: sIdx,
                              field: 'reps',
                              value: s.reps,
                              title: `Wiederholungen · Satz ${sIdx + 1}`,
                            })
                          }
                          className="rounded-lg bg-surface-3 px-2.5 py-1 font-medium text-white tabular-nums"
                        >
                          {s.reps} Wdh.
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => handleDeleteLog(selectedLog.id)}
              className="w-full h-12 rounded-2xl bg-surface-2 text-[14px] font-medium text-accent-red flex items-center justify-center gap-2"
            >
              <Trash2 className="h-4 w-4" />
              Eintrag aus Historie löschen
            </button>
          </div>
        )}
      </ModalSheet>

      <NumberPadSheet
        open={metricPad !== null}
        title={
          metricPad === 'weight' ? 'Morgengewicht (kg)' : 'Bauchumfang (cm)'
        }
        unitLabel={metricPad === 'weight' ? 'kg' : 'cm'}
        initialValue={
          metricPad === 'weight'
            ? weightStats.latestRawKg ?? 80
            : waistStats.latestWaistCm ?? 85
        }
        quickAdds={metricPad === 'weight' ? [0.1, 0.5, 1] : [0.5, 1, 2]}
        onConfirm={(v) => {
          if (metricPad) void saveMetricToday(metricPad, v);
        }}
        onClose={() => setMetricPad(null)}
      />

      <NumberPadSheet
        open={editSetState !== null}
        title={editSetState?.title ?? ''}
        unitLabel={editSetState?.field === 'weight' ? 'kg' : 'Wdh.'}
        initialValue={editSetState?.value ?? 0}
        allowDecimal={editSetState?.field === 'weight'}
        quickAdds={
          editSetState?.field === 'weight' ? [1.25, 2.5, 5] : [1, 2, 5]
        }
        onConfirm={(v) => void handleEditLoggedSet(v)}
        onClose={() => setEditSetState(null)}
      />
    </div>
  );
};

const WeightTrendChart: React.FC<{
  points: Array<{ date: string; rawKg: number; avg7dKg: number }>;
}> = ({ points }) => {
  const width = 320;
  const height = 100;
  const pad = 12;

  const allVals = points.flatMap((p) => [p.rawKg, p.avg7dKg]);
  const minVal = Math.min(...allVals) - 0.5;
  const maxVal = Math.max(...allVals) + 0.5;
  const span = Math.max(1, maxVal - minVal);

  const toX = (i: number) =>
    pad + (i / Math.max(1, points.length - 1)) * (width - pad * 2);
  const toY = (v: number) =>
    height - pad - ((v - minVal) / span) * (height - pad * 2);

  const path = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.avg7dKg).toFixed(1)}`,
    )
    .join(' ');

  return (
    <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-2.5">
      <div className="flex items-center justify-between text-[10px] text-ink-tertiary px-1 mb-1">
        <span>Tageswerte (Punkte) · 7-Tage-Schnitt (Linie)</span>
        <span className="tabular-nums">
          {formatWeight(minVal + 0.5)}–{formatWeight(maxVal - 0.5)} kg
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 overflow-visible"
      >
        {points.map((p, i) => (
          <circle
            key={p.date}
            cx={toX(i)}
            cy={toY(p.rawKg)}
            r="2.5"
            fill="#636366"
          />
        ))}
        <path
          d={path}
          fill="none"
          stroke="#0A84FF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

const StrengthE1RmChart: React.FC<{
  points: Array<{ date: number; bestE1Rm: number }>;
}> = ({ points }) => {
  const width = 320;
  const height = 110;
  const pad = 14;

  const vals = points.map((p) => p.bestE1Rm);
  const minVal = Math.min(...vals) * 0.96;
  const maxVal = Math.max(...vals) * 1.04;
  const span = Math.max(1, maxVal - minVal);

  const toX = (i: number) =>
    pad + (i / Math.max(1, points.length - 1)) * (width - pad * 2);
  const toY = (v: number) =>
    height - pad - ((v - minVal) / span) * (height - pad * 2);

  const path = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.bestE1Rm).toFixed(1)}`,
    )
    .join(' ');

  return (
    <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3">
      <div className="flex items-center justify-between text-[11px] text-ink-secondary mb-1">
        <span>e1RM Entwicklung</span>
        <span className="tabular-nums">{points.length} Einheiten</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-28 overflow-visible"
      >
        <path
          d={path}
          fill="none"
          stroke="#30D158"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.map((p, i) => (
          <circle
            key={i}
            cx={toX(i)}
            cy={toY(p.bestE1Rm)}
            r="3.2"
            fill="#30D158"
          />
        ))}
      </svg>
    </div>
  );
};
