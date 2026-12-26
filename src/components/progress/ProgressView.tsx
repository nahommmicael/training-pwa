import { MotionDisclosure } from '../ui/MotionDisclosure';
import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';
import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  AlertCircle,
  Award,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { db } from '../../db/database';
import {
  calculateE1Rm,
  calibrateStartWeight,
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
  formatCardioBrief,
  formatCardioMetricsInline,
  getCardioMachineName,
} from '../../engine/cardio';
import { toLocalDateKey } from '../../engine/schedule';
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
  type BodyMetric, type AppSettings,
  type Exercise,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { MuscleHeatmap } from '../ui/MuscleHeatmap';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { RollingNumber } from '../ui/RollingNumber';
import {
  MATERIAL_TIER_GRADIENT,
  MATERIAL_TIER_TRACK_GRADIENT,
  StrengthTierBar,
  StrengthTierPill,
} from '../ui/StrengthTierBar';
import { VolumeZoneBar } from '../ui/VolumeZoneBar';

import { bestWorkingSet, profileRows } from './dashboardData';
import { buildDemoProfile, type DemoProfileKind } from './demoProfiles';
import {
  getMuscleLabel,
  localizeExerciseName,
  localizeTemplateText,
  localizeTierLabel,
  useI18n,
} from '../../i18n';
import { scrollAppToTop } from '../../engine/scroll';
const Dashboard = React.lazy(() => import('./Dashboard'));
interface ProgressViewProps {
  settings: AppSettings;
  includeLegacy: boolean;
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  exercises: Exercise[];
  exercisesMap: Map<string, Exercise>;
  templates: WorkoutTemplate[];
  forcedPrestigeTier?: number | null;
  prestigeWaveTrigger?: number;
  veinIntensity?: number;
  surfaceRoughness?: number;
  surfaceContrast?: number;
  demoMode?: DemoProfileKind;
  onChangeDemoMode?: (mode: DemoProfileKind) => void;
  forcedBodyModel?: 'male' | 'female';
  forcedAtlasMode?: 'volume' | 'recovery';
  overrideLogs?: WorkoutLog[] | null;
}

type Segment = 'overview' | 'strength' | 'history';

const SEGMENTS: Array<[Segment, string]> = [
  ['overview', 'Überblick'],
  ['strength', 'Kraft'],
  ['history', 'Historie'],
];

export const ProgressView: React.FC<ProgressViewProps> = ({
  logs: allLogs,
  bodyMetrics: allMetrics,
  settings,
  includeLegacy,
  exercises,
  exercisesMap,
  templates,
  forcedPrestigeTier = null,
  prestigeWaveTrigger = 0,
  veinIntensity = 0.25,
  surfaceRoughness = 0.5,
  surfaceContrast = 1.0,
  demoMode: controlledDemoMode,
  onChangeDemoMode,
  forcedBodyModel,
  forcedAtlasMode,
  overrideLogs = null,
}) => {
  const { m, language, locale } = useI18n();
  const isEn = language === 'en';
  const formatDate = (tsOrDate: number | string) => {
    const d =
      typeof tsOrDate === 'number' ? new Date(tsOrDate) : new Date(tsOrDate + 'T12:00:00');
    return d.toLocaleDateString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  };
  const segments: Array<[Segment, string]> =
    language === 'en'
      ? [
          ['overview', 'Overview'],
          ['strength', 'Strength'],
          ['history', 'History'],
        ]
      : SEGMENTS;
  const profile = settings.activeProfileId;
  const activeProfile = useLiveQuery(
    async () => (profile ? await db.profiles.get(profile) : undefined),
    [profile],
  );
  const logs = useMemo(
    () => profileRows(allLogs, profile, includeLegacy),
    [allLogs, profile, includeLegacy],
  );
  const bodyMetrics = useMemo(
    () => profileRows(allMetrics, profile, includeLegacy),
    [allMetrics, profile, includeLegacy],
  );
  const preference = 'progress-layout:' + profile;
  const [modern, choose] = useState(() => {
    try {
      return localStorage.getItem(preference) !== 'classic';
    } catch {
      return true;
    }
  });
  const [segment, setSegment] = useState<Segment>('overview');
  const [historyPeriod, setHistoryPeriod] = useState<7 | 28 | 90 | 'all'>('all');
  const [localDemoMode, setLocalDemoMode] = useState<DemoProfileKind>('real');
  const demoMode = controlledDemoMode ?? localDemoMode;
  const setDemoMode = onChangeDemoMode ?? setLocalDemoMode;
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const demoData = useMemo(
    () => (demoMode === 'real' ? null : buildDemoProfile(demoMode, exercisesMap)),
    [demoMode, exercisesMap],
  );
  const isPreviewReadOnly = demoMode !== 'real' || overrideLogs !== null;
  const activeLogs = overrideLogs !== null ? overrideLogs : demoData ? demoData.logs : logs;
  const activeMetrics = demoData ? demoData.metrics : bodyMetrics;
  const calibrationBodyForm = useMemo<'male' | 'female' | 'neutral'>(() => {
    if (forcedBodyModel === 'female') return 'female';
    if (forcedBodyModel === 'male') return 'male';
    if (demoMode === 'female') return 'female';
    if (demoMode === 'male') return 'male';
    return activeProfile?.bodyForm ?? 'neutral';
  }, [forcedBodyModel, demoMode, activeProfile]);
  const isFemaleScale = calibrationBodyForm === 'female';
  const filteredHistoryLogs = useMemo(() => {
    const base = [...activeLogs].sort((a, b) => b.finishedAt - a.finishedAt);
    if (historyPeriod === 'all') return base;
    const cutoff = Date.now() - historyPeriod * 86400000;
    return base.filter((l) => l.finishedAt >= cutoff);
  }, [activeLogs, historyPeriod]);
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.order - b.order),
    [templates],
  );
  const [dayFilter, setDayFilter] = useState<string>(() => sortedTemplates[0]?.id ?? 'all');
  useEffect(() => {
    if (!sortedTemplates.some((t) => t.id === dayFilter) && dayFilter !== 'all') {
      setDayFilter(sortedTemplates[0]?.id ?? 'all');
    }
  }, [sortedTemplates, dayFilter]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('incline_chest_press');
  const [strengthQuery, setStrengthQuery] = useState('');
  const [deleteId, confirmDelete] = useState<string>();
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

  const userBw = useMemo(
    () => getLatestUserBodyweightKg(activeMetrics, calibrationBodyForm),
    [activeMetrics, calibrationBodyForm],
  );

  const weightStats = useMemo(() => calculateRolling7DayWeight(activeMetrics), [activeMetrics]);
  const waistStats = useMemo(() => calculateWaistDelta(activeMetrics), [activeMetrics]);
  const weeklyVolume = useMemo(
    () => calculateWeeklyMuscleVolume(activeLogs, exercisesMap),
    [activeLogs, exercisesMap],
  );
  const muscleRankings = useMemo(
    () => calculateMuscleGroupLevels(activeLogs, exercises, userBw, isFemaleScale, calibrationBodyForm),
    [activeLogs, exercises, userBw, isFemaleScale, calibrationBodyForm],
  );
  const dayOneStats = useMemo(
    () => calculateSinceDayOneGains(activeLogs, exercisesMap, userBw),
    [activeLogs, exercisesMap, userBw],
  );

  const overallStrengthTrendPct = useMemo(() => {
    const pcts: number[] = [];
    for (const ex of exercises) {
      const hist = getHistoryForExercise(ex.id, activeLogs);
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
  }, [exercises, activeLogs]);

  const recompEval = useMemo(
    () =>
      evaluateRecompStatus({
        weightDeltaKg: weightStats.weeklyDeltaKg,
        waistDeltaCm: waistStats.deltaCm,
        strengthTrendPct: overallStrengthTrendPct,
        lang: language,
      }),
    [weightStats.weeklyDeltaKg, waistStats.deltaCm, overallStrengthTrendPct, language],
  );

  // Day-filtered exercises for zero-dropdown Kraft view (exercises with logged data first on "All")
  const filteredExercises = useMemo(() => {
    const q = strengthQuery.trim().toLowerCase();
    if (dayFilter === 'all') {
      return [...exercises]
        .filter((e) => {
          if (!q) return true;
          const localized = localizeExerciseName(e.id, e.name, language).toLowerCase();
          const muscle = getMuscleLabel(e.primaryMuscle, language).toLowerCase();
          return (
            localized.includes(q) || e.name.toLowerCase().includes(q) || muscle.includes(q)
          );
        })
        .sort((a, b) => {
          const aHas = getHistoryForExercise(a.id, activeLogs).length > 0 ? 1 : 0;
          const bHas = getHistoryForExercise(b.id, activeLogs).length > 0 ? 1 : 0;
          if (aHas !== bHas) return bHas - aHas;
          return localizeExerciseName(a.id, a.name, language).localeCompare(
            localizeExerciseName(b.id, b.name, language),
          );
        });
    }
    const tpl = sortedTemplates.find((t) => t.id === dayFilter);
    if (!tpl) return exercises;
    const list: Exercise[] = [];
    for (const slot of tpl.slots) {
      const ex = exercisesMap.get(slot.primaryExerciseId);
      if (ex && !list.some((x) => x.id === ex.id)) list.push(ex);
    }
    return list;
  }, [dayFilter, sortedTemplates, exercisesMap, exercises, strengthQuery, activeLogs, language]);

  const activeExercise = selectedExerciseId
    ? filteredExercises.find((e) => e.id === selectedExerciseId) ??
      exercisesMap.get(selectedExerciseId)
    : undefined;

  const exerciseStrengthSeries = useMemo(() => {
    if (!activeExercise) return [];
    const chronological = [...activeLogs]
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
                    isTimeBased: activeExercise.isTimeBased,
                  }),
                ),
              ),
          })),
      );
    return chronological;
  }, [activeExercise, activeLogs, userBw]);

  const activeExerciseHistoryNewest = useMemo(
    () => (activeExercise ? getHistoryForExercise(activeExercise.id, activeLogs) : []),
    [activeExercise, activeLogs],
  );
  const activePlateau = useMemo(
    () =>
      activeExercise?.isTimeBased
        ? false
        : detectPlateau(
            activeExerciseHistoryNewest,
            activeExercise?.weightUnit ?? 'total',
            userBw,
          ),
    [activeExerciseHistoryNewest, activeExercise, userBw],
  );

  const todayStr = toLocalDateKey(new Date());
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
            profileId: profile,
            date: todayStr,
            ...(field === 'weight' ? { weightKg: val } : { waistCm: val }),
            createdAt: Date.now(),
          },
    );
  };

  const handleEditLoggedSet = async (val: number) => {
    if (isPreviewReadOnly || !editSetState) return;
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
            isTimeBased: ex?.isTimeBased,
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
    if (isPreviewReadOnly) return;
    await db.workoutLogs.delete(logId);
    setSelectedLog(null);
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-28 space-y-3">
      <header data-motion-header className="flex items-center justify-between gap-2 pt-1 cascade-1">
        <h1 className="text-[32px] font-bold tracking-[-0.04em] text-white leading-tight">
          {language === 'en' ? 'Progress' : 'Fortschritt'}
        </h1>
        {import.meta.env.DEV && (
        <button
          type="button"
          aria-haspopup="dialog"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.06] px-3 text-[12px] font-medium text-white active:opacity-75"
          onClick={() => setViewMenuOpen(true)}
        >
          <span>
            {demoMode === 'male'
              ? language === 'en'
                ? 'Demo · Male'
                : 'Demo · Mann'
              : demoMode === 'female'
                ? language === 'en'
                  ? 'Demo · Female'
                  : 'Demo · Frau'
                : modern
                  ? language === 'en'
                    ? 'View'
                    : 'Ansicht'
                  : language === 'en'
                    ? 'Classic'
                    : 'Klassisch'}
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
        </button>
        )}
      </header>

      {/* Labor-Style Sliding Pill Segmented Control */}
      <SlidingSegmentedControl
        index={segmentIndex}
        count={3}
        label="Verlauf"
        role="group"
        className="relative grid grid-cols-3 rounded-full border border-white/[0.09] bg-black/55 p-1 cascade-1"
        pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-[#23262e] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]"
        pillStyle={{
}}>
        {segments.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={segment === id}
            onClick={() => setSegment(id)}
            className={`relative z-10 min-h-11 rounded-full text-[13px] font-semibold transition-colors ${
              segment === id ? 'text-white' : 'text-ink-secondary'
            }`}
          >
            {label}
          </button>
        ))}
      </SlidingSegmentedControl>

      {segment === 'overview' && modern && (
        <React.Suspense fallback={<p role="status">{isEn ? 'Loading overview…' : 'Übersicht lädt …'}</p>}>
          <Dashboard
            logs={activeLogs}
            metrics={activeMetrics}
            exercises={exercisesMap}
            templates={sortedTemplates}
            settings={settings}
            forcedFemale={
              forcedBodyModel === 'female'
                ? true
                : forcedBodyModel === 'male'
                  ? false
                  : demoMode === 'female'
                    ? true
                    : demoMode === 'male'
                      ? false
                      : undefined
            }
            female={isFemaleScale}
            bodyForm={calibrationBodyForm}
            forcedPrestigeTier={forcedPrestigeTier}
            prestigeWaveTrigger={prestigeWaveTrigger}
            veinIntensity={veinIntensity}
            surfaceRoughness={surfaceRoughness}
            surfaceContrast={surfaceContrast}
            forcedAtlasMode={forcedAtlasMode}
            showStrength={(id) => {
              setSelectedExerciseId(id);
              setDayFilter('all');
              setSegment('strength');
              scrollAppToTop('auto');
            }}
            showHistory={() => {
              setSegment('history');
              scrollAppToTop('auto');
            }}
          />
        </React.Suspense>
      )}
      {/* SEGMENT 1: OVERVIEW */}
      {segment === 'overview' && !modern && (
        <div className="space-y-4">
          {/* Minimalist Aesthetic Front/Back Body Heatmap */}
          <MuscleHeatmap weeklyVolume={weeklyVolume} muscleGroups={muscleRankings.groups} />

          {/* Gesamt-Kraftlevel & Muskelgruppen-Ranking */}
          <section className="apple-surface rounded-[24px] p-4 space-y-3.5 cascade-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-app-action">
                  Dein Kraft-Level ({formatWeight(userBw)} kg Maßstab)
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <h2 className="text-[20px] font-bold text-white">
                    {muscleRankings.ratedGroupsCount > 0
                      ? muscleRankings.overallTier.label
                      : 'Bereit für Tag 1'}
                  </h2>
                  {muscleRankings.ratedGroupsCount > 0 && (
                    <StrengthTierPill
                      tier={muscleRankings.overallTier}
                      label={`Score ${Math.round(muscleRankings.overallPct)} / 100`}
                    />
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
                    <span className="text-white/95 font-medium truncate">{g.label}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {g.gainPctSinceStart !== null && g.gainPctSinceStart > 0 && (
                        <span className="text-[11px] font-semibold text-accent-green tabular-nums">
                          +{g.gainPctSinceStart} %
                        </span>
                      )}
                      {g.hasData ? (
                        <StrengthTierPill tier={g.tier} />
                      ) : (
                        <span className="rounded-full bg-white/[0.045] border border-white/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-ink-tertiary">
                          Offen
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="relative h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                    <div
                      className="absolute inset-0 opacity-20"
                      style={{
                        background: MATERIAL_TIER_TRACK_GRADIENT,
                      }}
                    />
                    {g.hasData && (
                      <div
                        className="relative h-full rounded-full overflow-hidden"
                        style={{
                          width: `${Math.max(6, g.progressPct)}%`,
                          transition: 'width 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${(100 / Math.max(6, g.progressPct)) * 100}%`,
                            background: MATERIAL_TIER_GRADIENT,
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Rot -> Orange -> Blau -> Grün Wochenvolumen-Zonen */}
          <section className="apple-surface rounded-[24px] p-4 space-y-3.5 cascade-3">
            <div>
              <h2 className="text-[17px] font-semibold text-white">
                Wochenvolumen (letzte 7 Tage)
              </h2>
              <p className="text-[12px] text-ink-secondary">
                Jeder Satz zählt nur für den hinterlegten Hauptmuskel · Zielwerte sind
                Richtwerte.
              </p>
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

          {/* Seit Tag 1 & Top-3 Kraftsprünge */}
          <section className="apple-surface rounded-[24px] p-4 space-y-3 cascade-4">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-accent-green" />
              <h2 className="text-[17px] font-semibold text-white">
                Dein Fortschritt seit Tag 1
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-black/45 p-3">
                <p className="text-[11px] text-ink-secondary">Einheiten gesamt</p>
                <p className="mt-1 text-[22px] font-bold text-white">
                  <RollingNumber value={dayOneStats.totalWorkouts} />
                </p>
              </div>
              <div className="rounded-2xl bg-black/45 p-3">
                <p className="text-[11px] text-ink-secondary">Bewegtes Gewicht</p>
                <p className="mt-1 text-[22px] font-bold text-white">
                  <RollingNumber value={dayOneStats.totalTons} decimals={1} suffix=" t" />
                </p>
              </div>
            </div>

            {dayOneStats.topGains.length > 0 ? (
              <div className="divide-y divide-white/[0.06] pt-1">
                {dayOneStats.topGains.map((g) => (
                  <div
                    key={g.exerciseId}
                    className="py-2 flex items-center justify-between gap-2 text-[13px]"
                  >
                    <span className="text-white/90 truncate">{g.exerciseName}</span>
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
                Ab deiner 2. Woche erscheinen hier automatisch deine stärksten Kraftsprünge
                seit Tag 1.
              </p>
            )}
          </section>

          {/* Body-Recomp-Radar */}
          <section className="apple-surface rounded-[24px] p-4 space-y-3 cascade-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-app-action">Recomp-Radar</p>
                <h2 className="mt-0.5 text-[17px] font-semibold text-white">
                  {recompEval.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMetricPad('weight')}
                className="flex items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white active:bg-white/[0.15]"
              >
                <Plus className="h-3.5 w-3.5" />
                Messwert
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-secondary">
              {recompEval.detail}
            </p>

            <div className="divide-y divide-white/[0.06]">
              <button
                type="button"
                onClick={() => setMetricPad('weight')}
                className="w-full py-2.5 flex items-center justify-between text-left"
              >
                <div>
                  <p className="text-[14px] text-white">7-Tage-Gewicht (Ø)</p>
                  <p className="text-[11px] text-ink-tertiary tabular-nums">
                    {weightStats.weeklyDeltaKg !== null
                      ? `${weightStats.weeklyDeltaKg >= 0 ? '+' : ''}${formatWeight(weightStats.weeklyDeltaKg)} kg / Woche`
                      : 'Täglich glättend'}
                  </p>
                </div>
                <span className="text-[18px] font-semibold text-white tabular-nums">
                  {weightStats.current7dAvg !== null
                    ? `${formatWeight(weightStats.current7dAvg)} kg`
                    : '—'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMetricPad('waist')}
                className="w-full py-2.5 flex items-center justify-between text-left"
              >
                <div>
                  <p className="text-[14px] text-white">Bauchumfang</p>
                  <p className="text-[11px] text-ink-tertiary tabular-nums">
                    {waistStats.deltaCm !== null
                      ? `${waistStats.deltaCm >= 0 ? '+' : ''}${formatWeight(waistStats.deltaCm)} cm seit Start`
                      : 'Alle 14 Tage messen'}
                  </p>
                </div>
                <span className="text-[18px] font-semibold text-white tabular-nums">
                  {waistStats.latestWaistCm !== null
                    ? `${formatWeight(waistStats.latestWaistCm)} cm`
                    : '—'}
                </span>
              </button>
            </div>

            {weightStats.points.length >= 2 && (
              <div className="pt-1">
                <WeightTrendChart points={weightStats.points.slice(-21)} />
              </div>
            )}
          </section>
        </div>
      )}

      {/* SEGMENT 2: ZERO-DROPDOWN KRAFT VIEW */}
      {segment === 'strength' && (
        <div className="space-y-4 animate-view-in">
          {/* Kompakte Kraft-Übersicht */}
          {muscleRankings.ratedGroupsCount > 0 && (
            <section className="apple-surface rounded-[24px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium" style={{ color: 'var(--app-action)' }}>
                    {isEn ? 'Overall strength' : 'Gesamt-Kraftlevel'}
                  </p>
                  <p className="mt-1 text-[20px] font-bold text-white">
                    {localizeTierLabel(muscleRankings.overallTier.label, language)} ·{' '}
                    <span
                      className="tabular-nums"
                      style={{
                        color: 'color-mix(in srgb, var(--app-action) 65%, white)',
                        textShadow: '0 0 18px rgba(var(--app-action-rgb), 0.32)',
                      }}
                    >
                      Score {Math.round(muscleRankings.overallPct)}/100
                    </span>
                  </p>
                </div>
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'rgba(var(--app-action-rgb), 0.12)' }}
                >
                  <Trophy
                    className="h-5 w-5"
                    style={{ color: 'var(--app-action)' }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-x-2.5 gap-y-2.5">
                {muscleRankings.groups.slice(0, 6).map((g) => {
                  const enLabels: Record<string, string> = {
                    chest: 'Chest',
                    back: 'Back',
                    shoulders: 'Shoulders',
                    arms: 'Arms',
                    legs_glutes: 'Legs & Glutes',
                    core_calves: 'Core & Calves',
                  };
                  return (
                    <div key={g.id} className="space-y-1">
                      <span className="block truncate text-[11px] text-ink-secondary">
                        {isEn ? (enLabels[g.id] ?? g.label) : g.label}
                      </span>
                      <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                        {g.hasData && (
                          <div
                            className="h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            style={{
                              width: `${Math.max(6, g.progressPct)}%`,
                              background:
                                'linear-gradient(90deg, var(--app-action), color-mix(in srgb, var(--app-action) 65%, white))',
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {sortedTemplates.map((tpl) => {
              const isSelected = dayFilter === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setDayFilter(tpl.id);
                    const firstSlot = tpl.slots[0]?.primaryExerciseId;
                    if (firstSlot) setSelectedExerciseId(firstSlot);
                  }}
                  className={`h-8 px-3.5 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                    isSelected ? 'bg-white text-black' : 'bg-[#18181B] text-ink-secondary'
                  }`}
                >
                  {localizeTemplateText(tpl.code, language)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDayFilter('all')}
              className={`h-8 px-3.5 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                dayFilter === 'all' ? 'bg-white text-black' : 'bg-[#18181B] text-ink-secondary'
              }`}
            >
              {isEn ? 'All' : 'Alle'}
            </button>
          </div>

          {dayFilter === 'all' && (
            <input
              type="search"
              value={strengthQuery}
              onChange={(e) => setStrengthQuery(e.target.value)}
              placeholder={isEn ? 'Search exercise…' : 'Übung suchen…'}
              className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
            />
          )}

          {/* Apple Inset-Grouped Accordion List — tapping any exercise opens its strength details inline! */}
          <section className="apple-surface rounded-[24px] divide-y divide-white/[0.06] overflow-hidden cascade-1">
            {filteredExercises.map((ex) => {
              const hist = getHistoryForExercise(ex.id, activeLogs);
              const latest = hist[0];
              const isSelected = activeExercise?.id === ex.id;
              const bestSet = latest ? (bestWorkingSet(latest, ex) ?? latest.sets[0]) : undefined;
              const refWeight = bestSet
                ? bestSet.weightKg
                : calibrateStartWeight({
                    defaultStartKg: ex.defaultStartKg,
                    stepKg: ex.stepKg,
                    weightUnit: ex.weightUnit,
                    userBodyweightKg: userBw,
                    female: isFemaleScale,
                    bodyForm: calibrationBodyForm,
                    primaryMuscle: ex.primaryMuscle,
                  });
              const lvl = evaluateStrengthLevel({
                exercise: ex,
                weightKg: refWeight,
                reps: bestSet?.reps ?? 8,
                e1RmOverride: latest?.bestE1Rm,
                userBodyweightKg: userBw,
                female: isFemaleScale,
                bodyForm: calibrationBodyForm,
                lang: language,
              });
              const exSeries = isSelected ? exerciseStrengthSeries : [];
              const exPlateau = isSelected ? activePlateau : false;

              return (
                <div key={ex.id}>
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    onClick={() =>
                      setSelectedExerciseId(isSelected ? '' : ex.id)
                    }
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-white/[0.07]' : 'active:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-white truncate">
                        {localizeExerciseName(ex.id, ex.name, language)}
                      </p>
                      <p className="text-[12px] text-ink-secondary tabular-nums mt-0.5">
                        {latest && bestSet
                          ? ex.isTimeBased
                            ? `${isEn ? 'Latest' : 'Aktuell'}: ${
                                bestSet.weightKg > 0
                                  ? `${formatWeight(bestSet.weightKg)} kg × `
                                  : ''
                              }${bestSet.reps} ${isEn ? 'sec' : 'Sek.'}`
                            : `${isEn ? 'Latest' : 'Aktuell'}: ${formatWeight(bestSet.weightKg)} kg × ${bestSet.reps}`
                          : refWeight > 0
                            ? `${isEn ? 'Start weight' : 'Startwert'}: ${formatWeight(refWeight)} kg`
                            : m.workout.bodyweight}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {latest && !ex.isTimeBased ? (
                        <StrengthTierPill tier={lvl.tier} />
                      ) : (
                        <span className="rounded-full bg-white/[0.045] border border-white/[0.09] px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                          {ex.isTimeBased ? (isEn ? 'Time' : 'Zeit') : 'Start'}
                        </span>
                      )}
                      <ChevronRight
                        className={`h-4 w-4 transition-transform ${
                          isSelected ? 'text-white rotate-90' : 'text-ink-tertiary'
                        }`}
                      />
                    </div>
                  </button>

                  <MotionDisclosure open={isSelected}>
                    <div className="bg-black/30 px-4 pb-4 pt-3 space-y-3 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-medium text-ink-secondary">
                          {getMuscleLabel(ex.primaryMuscle, language)}
                        </p>
                        <TrendingUp
                          className="h-4 w-4 shrink-0"
                          style={{ color: 'var(--app-action)' }}
                        />
                      </div>

                      <div className="rounded-2xl bg-black/45 p-3 space-y-1">
                        <StrengthTierBar level={lvl} />
                        {exSeries.length === 0 && (
                          <p className="text-[11px] text-ink-tertiary pt-1">
                            {isEn
                              ? 'Preview based on your starting weight. Shows your real strength tier after your first session.'
                              : 'Vorschau mit deinem Startwert. Nach dem ersten Training siehst du hier deine echte Einstufung.'}
                          </p>
                        )}
                      </div>

                      {exPlateau && (
                        <div className="rounded-2xl bg-status-warn/12 px-3.5 py-2.5 text-[12px] text-status-warn flex items-center gap-2">
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          {isEn
                            ? '3 sessions without weight or rep progression.'
                            : '3 Einheiten ohne Kraft- oder Wiederholungs-Plus.'}
                        </div>
                      )}

                      {exSeries.length > 0 && (
                        <>
                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="rounded-2xl bg-black/45 p-3">
                              <p className="text-[11px] text-ink-secondary">
                                {isEn ? 'Best e1RM (Epley)' : 'Bestes e1RM (Epley)'}
                              </p>
                              <p className="mt-1 text-[19px] font-semibold text-accent-green tabular-nums">
                                {formatWeight(
                                  Math.max(...exSeries.map((p) => p.bestE1Rm)),
                                )}{' '}
                                kg
                              </p>
                            </div>
                            <div className="rounded-2xl bg-black/45 p-3">
                              <p className="text-[11px] text-ink-secondary">
                                {ex.weightUnit === 'assisted'
                                  ? isEn
                                    ? 'Lowest assist'
                                    : 'Niedrigste Hilfe'
                                  : isEn
                                    ? 'Top weight'
                                    : 'Höchstes Gewicht'}
                              </p>
                              <p className="mt-1 text-[19px] font-semibold text-white tabular-nums">
                                {formatWeight(
                                  ex.weightUnit === 'assisted'
                                    ? Math.min(...exSeries.map((p) => p.maxWeight))
                                    : Math.max(...exSeries.map((p) => p.maxWeight)),
                                )}{' '}
                                {ex.weightUnit === 'assisted'
                                  ? m.workout.kgAssist
                                  : ex.weightUnit === 'per_hand'
                                    ? 'kg/H'
                                    : 'kg'}
                              </p>
                            </div>
                          </div>

                          {exSeries.length >= 2 && (
                            <StrengthE1RmChart points={exSeries} isEn={isEn} />
                          )}

                          <div className="divide-y divide-white/[0.06] pt-1">
                            {[...exSeries]
                              .reverse()
                              .slice(0, 6)
                              .map((item, idx) => (
                                <div
                                  key={idx}
                                  className="py-2 flex items-center justify-between text-[13px]"
                                >
                                  <span className="text-ink-secondary tabular-nums">
                                    {formatDate(item.date)}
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
                    </div>
                  </MotionDisclosure>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* SEGMENT 3: HISTORY */}
      {segment === 'history' && (
        <div className="space-y-3 animate-view-in">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-full border border-white/[0.08] bg-black/45 p-0.5">
              {(
                [
                  [7, isEn ? '7d' : '7 T.'],
                  [28, isEn ? '28d' : '28 T.'],
                  [90, isEn ? '90d' : '90 T.'],
                  ['all', isEn ? 'All' : 'Alle'],
                ] as const
              ).map(([p, lbl]) => {
                const active = historyPeriod === p;
                return (
                  <button
                    key={String(p)}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setHistoryPeriod(p)}
                    className={`min-h-8 rounded-full px-3 text-[12px] font-semibold transition-colors ${
                      active ? 'bg-white/[0.14] text-white' : 'text-ink-secondary'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <span className="text-[12px] text-ink-secondary tabular-nums">
              {filteredHistoryLogs.length} {isEn ? 'sess.' : 'Einh.'}
            </span>
          </div>

          {filteredHistoryLogs.length === 0 ? (
            <div className="apple-surface rounded-[24px] p-8 text-center space-y-1.5">
              <Calendar className="h-6 w-6 text-ink-tertiary mx-auto" />
              <p className="text-[15px] font-medium text-white">
                {isEn ? 'No sessions in this range' : 'Keine Einheiten im Zeitraum'}
              </p>
              <p className="text-[13px] text-ink-secondary">
                {isEn
                  ? 'Choose a wider range or start a workout.'
                  : 'Wähle einen größeren Zeitraum oder starte ein Training.'}
              </p>
            </div>
          ) : (
            <div className="apple-surface rounded-[24px] divide-y divide-white/[0.06] overflow-hidden">
              {filteredHistoryLogs.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => {
                    confirmDelete(undefined);
                    setSelectedLog(log);
                  }}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left active:bg-white/[0.05] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] text-ink-secondary tabular-nums">
                      {formatDate(log.finishedAt)} ·{' '}
                      {Math.max(1, Math.round(log.durationSec / 60))} {m.common.minShort}
                    </p>
                    <p className="mt-0.5 text-[15px] font-semibold text-white truncate">
                      {localizeTemplateText(log.templateTitle, language)}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink-secondary tabular-nums">
                      {(() => {
                        const cEntries = log.cardioEntries ?? [];
                        const cMins = cEntries.reduce((s, c) => s + c.durationMinutes, 0);
                        const cLoad = cEntries.reduce((s, c) => s + c.estimatedLoad, 0);
                        if (log.totalSets === 0 && cEntries.length > 0) {
                          const firstName = getCardioMachineName(cEntries[0].machineId, language);
                          return `${firstName} · ${cMins} ${m.common.minShort} · ≈ ${cLoad}`;
                        }
                        const cardioSuffix =
                          cMins > 0 ? ` · ${cMins} ${m.common.minShort} Cardio` : '';
                        return `${log.totalSets} ${
                          log.totalSets === 1 ? m.common.setSingular : m.common.setPlural
                        } · ${log.totalVolumeKg.toLocaleString(locale)} kg ${
                          m.summary.volume
                        }${cardioSuffix}`;
                      })()}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Workout Log Detail & Edit Sheet */}
      <ModalSheet
        open={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? localizeTemplateText(selectedLog.templateTitle, language) : ''}
        subtitle={
          selectedLog
            ? `${formatDate(selectedLog.finishedAt)} · ${selectedLog.totalSets} ${
                selectedLog.totalSets === 1 ? m.common.setSingular : m.common.setPlural
              } · ${
                isPreviewReadOnly
                  ? isEn
                    ? 'Preview mode'
                    : 'Vorschau-Modus'
                  : isEn
                    ? 'Tap to edit'
                    : 'Tippen zum Bearbeiten'
              }`
            : undefined
        }
      >
        {selectedLog && (
          <div className="space-y-3 pb-3">
            {isPreviewReadOnly && (
              <div
                role="status"
                className="rounded-2xl bg-white/[0.04] border border-white/[0.09] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-ink-secondary"
              >
                <span className="font-semibold text-white/90">
                  {isEn ? 'Preview mode' : 'Vorschau-Modus'}
                </span>
                <span>
                  {isEn
                    ? 'Sample history is read-only'
                    : 'Beispieldaten schreibgeschützt'}
                </span>
              </div>
            )}
            {selectedLog.entries.map((entry, eIdx) => {
              const entryEx = exercisesMap.get(entry.exerciseId);
              const setRepUnit = entryEx?.isTimeBased
                ? isEn
                  ? 'sec'
                  : 'Sek.'
                : m.common.repsShort;
              return (
              <div
                key={`${entry.exerciseId}_${eIdx}`}
                className="rounded-2xl bg-white/[0.06] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold text-white">
                    {localizeExerciseName(entry.exerciseId, entry.exerciseName, language)}
                  </p>
                  {entry.isPr && (
                    <span className="rounded-full bg-accent-green/15 px-2 py-0.5 text-[10px] font-semibold text-accent-green">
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
                        {m.workout.setLabel} {sIdx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isPreviewReadOnly}
                          onClick={() => {
                            if (isPreviewReadOnly) return;
                            setEditSetState({
                              logId: selectedLog.id,
                              entryIdx: eIdx,
                              setIdx: sIdx,
                              field: 'weight',
                              value: s.weightKg,
                              title: `${localizeExerciseName(entry.exerciseId, entry.exerciseName, language)} · ${m.workout.setLabel} ${sIdx + 1}`,
                            });
                          }}
                          className="rounded-lg bg-white/[0.09] px-2.5 py-1 font-medium text-white tabular-nums disabled:opacity-60 disabled:cursor-default"
                        >
                          {formatWeight(s.weightKg)} kg
                        </button>
                        <span className="text-ink-tertiary">×</span>
                        <button
                          type="button"
                          disabled={isPreviewReadOnly}
                          onClick={() => {
                            if (isPreviewReadOnly) return;
                            setEditSetState({
                              logId: selectedLog.id,
                              entryIdx: eIdx,
                              setIdx: sIdx,
                              field: 'reps',
                              value: s.reps,
                              title: `${setRepUnit} · ${m.workout.setLabel} ${sIdx + 1}`,
                            });
                          }}
                          className="rounded-lg bg-white/[0.09] px-2.5 py-1 font-medium text-white tabular-nums disabled:opacity-60 disabled:cursor-default"
                        >
                          {s.reps} {setRepUnit}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              );
            })}

            {selectedLog.cardioEntries && selectedLog.cardioEntries.length > 0 && (
              <div className="rounded-2xl bg-white/[0.045] border border-white/[0.08] p-3 space-y-2">
                <p className="text-[12px] font-semibold text-ink-secondary inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                  {isEn ? 'Cardio · separate from strength' : 'Cardio · getrennt vom Kraft-Volumen'}
                </p>
                {selectedLog.cardioEntries.map((ce) => {
                  const details = formatCardioMetricsInline(ce.metrics, language);
                  return (
                    <div
                      key={ce.id}
                      className="rounded-xl bg-black/40 px-3 py-2 flex items-center justify-between gap-2 text-[13px]"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">
                          {formatCardioBrief(ce, language)}
                        </p>
                        {details && (
                          <p className="text-[11.5px] text-ink-secondary truncate">{details}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                        ≈ {ce.estimatedLoad}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {!isPreviewReadOnly && deleteId === selectedLog.id ? (
              <div className="space-y-2 text-center">
                <p>
                  {isEn
                    ? 'Permanently delete this session and all its sets?'
                    : 'Diese Einheit und alle zugehörigen Sätze endgültig löschen?'}
                </p>
                <button
                  className="h-12 w-full rounded-full bg-white/10 text-accent-red"
                  onClick={() => handleDeleteLog(selectedLog.id)}
                >
                  {isEn ? 'Delete permanently' : 'Endgültig löschen'}
                </button>
                <button className="h-12 w-full" onClick={() => confirmDelete(undefined)}>
                  {m.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isPreviewReadOnly}
                onClick={() => {
                  if (isPreviewReadOnly) return;
                  confirmDelete(selectedLog.id);
                }}
                className="w-full h-12 rounded-full bg-white/[0.08] text-[14px] font-medium text-accent-red flex items-center justify-center gap-2 disabled:opacity-35 disabled:pointer-events-none"
              >
                <Trash2 className="h-4 w-4" />
                {isEn ? 'Delete workout entry' : 'Eintrag aus Historie löschen'}
              </button>
            )}
          </div>
        )}
      </ModalSheet>

      <NumberPadSheet
        open={metricPad !== null}
        title={
          metricPad === 'weight'
            ? isEn
              ? 'Morning weight (kg)'
              : 'Morgengewicht (kg)'
            : isEn
              ? 'Waist (cm)'
              : 'Bauchumfang (cm)'
        }
        unitLabel={metricPad === 'weight' ? 'kg' : 'cm'}
        initialValue={
          metricPad === 'weight'
            ? (weightStats.latestRawKg ?? 80)
            : (waistStats.latestWaistCm ?? 85)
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
        unitLabel={editSetState?.field === 'weight' ? 'kg' : m.common.repsShort}
        initialValue={editSetState?.value ?? 0}
        allowDecimal={editSetState?.field === 'weight'}
        quickAdds={editSetState?.field === 'weight' ? [1.25, 2.5, 5] : [1, 2, 5]}
        onConfirm={(v) => void handleEditLoggedSet(v)}
        onClose={() => setEditSetState(null)}
      />

      <ModalSheet
        open={viewMenuOpen}
        title="Ansicht & Testprofile"
        subtitle="Testprofile zeigen realistischen 8-Wochen-Fortschritt nur als Vorschau – deine echten Daten bleiben unberührt."
        onClose={() => setViewMenuOpen(false)}
      >
        <div className="space-y-4 pb-2">
          <div className="space-y-2">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-secondary">
              Datenquelle
            </p>
            {(
              [
                {
                  id: 'real',
                  title: 'Echte Daten',
                  sub: 'Deine gespeicherten Trainings & Körperwerte',
                },
                {
                  id: 'male',
                  title: 'Testprofil · Männlich',
                  sub: '8 Wochen Torso/Limbs · Steigerungen, Rekord, Plateau & 3D-Modell Mann',
                },
                {
                  id: 'female',
                  title: 'Testprofil · Weiblich',
                  sub: '8 Wochen Lower/Upper · Gesäß-Fokus, Rekord & 3D-Modell Frau',
                },
              ] as const
            ).map((opt) => {
              const active = demoMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDemoMode(opt.id);
                    if (opt.id !== 'real' && !modern) choose(true);
                    setViewMenuOpen(false);
                  }}
                  className={`w-full rounded-2xl p-3.5 text-left flex items-center justify-between gap-3 transition-colors border ${
                    active
                      ? 'border-white/20 bg-white/[0.10]'
                      : 'border-white/[0.06] bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-white">{opt.title}</p>
                    <p className="text-[12px] text-ink-secondary leading-snug mt-0.5">{opt.sub}</p>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-white" />}
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-secondary">
              Darstellung
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={modern}
                onClick={() => {
                  choose(true);
                  try {
                    localStorage.setItem(preference, 'dashboard');
                  } catch {
                    /* ignore */
                  }
                  setViewMenuOpen(false);
                }}
                className={`min-h-11 rounded-full text-[13px] font-semibold border transition-colors ${
                  modern
                    ? 'border-white/25 bg-white/[0.12] text-white'
                    : 'border-white/[0.08] bg-white/[0.04] text-ink-secondary'
                }`}
              >
                Modern
              </button>
              <button
                type="button"
                aria-pressed={!modern}
                onClick={() => {
                  choose(false);
                  try {
                    localStorage.setItem(preference, 'classic');
                  } catch {
                    /* ignore */
                  }
                  setViewMenuOpen(false);
                }}
                className={`min-h-11 rounded-full text-[13px] font-semibold border transition-colors ${
                  !modern
                    ? 'border-white/25 bg-white/[0.12] text-white'
                    : 'border-white/[0.08] bg-white/[0.04] text-ink-secondary'
                }`}
              >
                Klassisch
              </button>
            </div>
          </div>
        </div>
      </ModalSheet>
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
    <div className="rounded-2xl bg-black/45 p-2.5">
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
  isEn?: boolean;
}> = ({ points, isEn = false }) => {
  const width = 320;
  const height = 110;
  const pad = 14;

  const vals = points.map((p) => p.bestE1Rm);
  const minVal = Math.min(...vals) * 0.96;
  const maxVal = Math.max(...vals) * 1.04;
  const span = Math.max(1, maxVal - minVal);

  // Echte Datums-X-Achse statt gleichmäßigem Array-Index.
  const firstDay = points[0].date;
  const lastDay = points[points.length - 1].date;
  const daySpan = Math.max(1, lastDay - firstDay);
  const toX = (day: number) =>
    pad + ((day - firstDay) / daySpan) * (width - pad * 2);
  const toY = (v: number) =>
    height - pad - ((v - minVal) / span) * (height - pad * 2);

  const path = points
    .map(
      (p) =>
        `${p === points[0] ? 'M' : 'L'} ${toX(p.date).toFixed(1)} ${toY(p.bestE1Rm).toFixed(1)}`,
    )
    .join(' ');

  return (
    <div className="rounded-2xl bg-black/45 p-3">
      <div className="flex items-center justify-between text-[11px] text-ink-secondary mb-1">
        <span>{isEn ? 'Estimated 1RM trend' : 'Geschätztes 1RM'}</span>
        <span className="tabular-nums">
          {points.length} {isEn ? (points.length === 1 ? 'session' : 'sessions') : (points.length === 1 ? 'Einheit' : 'Einheiten')}
        </span>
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
        {points.map((p) => (
          <circle
            key={p.date}
            cx={toX(p.date)}
            cy={toY(p.bestE1Rm)}
            r="3.2"
            fill="#30D158"
          />
        ))}
      </svg>
    </div>
  );
};
