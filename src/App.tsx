import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_SETTINGS, db, ensureSeeded } from './db/database';
import {
  finishActiveWorkout,
  getHistoryForExercise,
  getLatestUserBodyweightKg,
} from './engine/workoutActions';
import {
  calculateWeeklyStreak,
  compareWithPreviousTemplateSession,
} from './engine/standards';
import type { Exercise } from './types/training';
import { BottomTabBar, type AppTab } from './components/layout/BottomTabBar';
import { FloatingRestTimer } from './components/layout/FloatingRestTimer';
import { HomeView } from './components/workout/HomeView';
import { ActiveWorkoutView } from './components/workout/ActiveWorkoutView';
import {
  WorkoutSummaryModal,
  type WorkoutSummaryData,
} from './components/workout/WorkoutSummaryModal';
import { ProgressView } from './components/progress/ProgressView';
import { PlanAndDataView } from './components/plan/PlanAndDataView';
import { DesignLabV3View } from './components/lab/DesignLabV3View';
import { OnboardingFlow } from './components/onboarding/OnboardingFlow';
import { shouldShowInitialOnboarding } from './db/onboardingCommit';
import {
  StoneAppBackground,
  StoneThemeSheet,
  loadStoneTheme,
  saveStoneTheme,
  type StoneTheme,
} from './components/ui/StoneAppBackground';

const STONE_THEME_COLORS: Record<StoneTheme, string> = {
  graphite: '#161618',
  blue: '#1b1a37',
  beige: '#3f3833',
  rose: '#413135',
};

export function App() {
  const [seeded, setSeeded] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('training');
  const [summary, setSummary] = useState<WorkoutSummaryData | null>(null);
  const [stone, setStone] = useState<StoneTheme>(() => loadStoneTheme());
  const [lookOpen, setLookOpen] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<'closed' | 'manual'>('closed');
  const [designLabOpen, setDesignLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('lab') === 'v3';
  });

  useEffect(() => {
    document.documentElement.dataset.stone = stone;
    saveStoneTheme(stone);
  }, [stone]);

  useEffect(() => {
    void ensureSeeded().then(() => setSeeded(true));
  }, []);

  const exercises = useLiveQuery(() => db.exercises.toArray(), [seeded]) ?? [];
  const templates = useLiveQuery(() => db.templates.toArray(), [seeded]) ?? [];
  const activeWorkout = useLiveQuery(() => db.activeWorkout.get('current'), [seeded]);
  const rawLogs = useLiveQuery(() => db.workoutLogs.toArray(), [seeded]);
  const rawBodyMetrics = useLiveQuery(() => db.bodyMetrics.toArray(), [seeded]);
  const logs = rawLogs ?? [];
  const bodyMetrics = rawBodyMetrics ?? [];
  const settings =
    useLiveQuery(() => db.settings.get('app'), [seeded]) ?? DEFAULT_SETTINGS;
  const activeProfile = useLiveQuery(
    async () => {
      if (!seeded) return undefined;
      const byId = settings.activeProfileId
        ? await db.profiles.get(settings.activeProfileId)
        : undefined;
      return byId ?? (await db.profiles.toCollection().first()) ?? null;
    },
    [seeded, settings.activeProfileId],
  );

  const profileIds = useLiveQuery(() => db.profiles.toCollection().primaryKeys(), [seeded]);
  const progressProfile =
    settings.activeProfileId ?? (profileIds?.length === 1 ? profileIds[0] : undefined);
  const hasActiveWorkout = Boolean(activeWorkout);
  const isActiveWorkoutScreen = activeTab === 'training' && hasActiveWorkout;
  const hasExistingData = logs.length > 0 || bodyMetrics.length > 0 || hasActiveWorkout;
  const onboardingDataReady =
    seeded && rawLogs !== undefined && rawBodyMetrics !== undefined && activeProfile !== undefined;
  const autoOnboarding =
    onboardingDataReady &&
    shouldShowInitialOnboarding({
      profile: activeProfile,
      logsCount: logs.length,
      metricsCount: bodyMetrics.length,
      hasActiveWorkout,
    });
  const showOnboarding = onboardingMode === 'manual' || autoOnboarding;

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    meta.content = isActiveWorkoutScreen ? '#08090c' : STONE_THEME_COLORS[stone];
  }, [stone, isActiveWorkoutScreen]);

  // Always reset scroll position to top on tab switch or workout start/finish
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [activeTab, hasActiveWorkout]);

  const exercisesMap = useMemo(() => {
    const map = new Map<string, Exercise>();
    for (const ex of exercises) map.set(ex.id, ex);
    return map;
  }, [exercises]);

  const userBodyweightKg = useMemo(
    () => getLatestUserBodyweightKg(bodyMetrics),
    [bodyMetrics],
  );

  const handleAdjustRestTimer = useCallback(
    async (deltaSec: number) => {
      if (!activeWorkout?.restTimer) return;
      const nextEnds = Math.max(
        Date.now(),
        activeWorkout.restTimer.endsAt + deltaSec * 1000,
      );
      await db.activeWorkout.put({
        ...activeWorkout,
        restTimer: {
          ...activeWorkout.restTimer,
          endsAt: nextEnds,
          durationSec: Math.max(
            15,
            activeWorkout.restTimer.durationSec + deltaSec,
          ),
        },
      });
    },
    [activeWorkout],
  );

  const handleDismissTimer = useCallback(async () => {
    if (!activeWorkout?.restTimer) return;
    await db.activeWorkout.put({
      ...activeWorkout,
      restTimer: null,
    });
  }, [activeWorkout]);

  const handleToggleSound = useCallback(async () => {
    await db.settings.put({
      ...settings,
      soundEnabled: !settings.soundEnabled,
    });
  }, [settings]);

  const handleFinishWorkout = useCallback(async () => {
    if (!activeWorkout) return;
    const res = await finishActiveWorkout({
      active: activeWorkout,
      exercisesMap,
      previousLogs: logs,
      templates,
      settings,
      userBodyweightKg,
    });
    if (res.log.entries.length > 0) {
      const comparison = compareWithPreviousTemplateSession({
        currentLog: res.log,
        previousLogs: logs,
        exercisesMap,
      });

      // Count how many completed sets beat the corresponding set from the last session (Ghost-Pacer)
      let ghostWinsCount = 0;
      for (const entry of res.log.entries) {
        const ex = exercisesMap.get(entry.exerciseId);
        const prevEntry = getHistoryForExercise(entry.exerciseId, logs)[0];
        if (!prevEntry) continue;
        const isAssisted = ex?.weightUnit === 'assisted';

        entry.sets.forEach((s, idx) => {
          const prevSet = prevEntry.sets[idx];
          if (!prevSet) return;
          const loadBetter = isAssisted
            ? s.weightKg < prevSet.weightKg
            : s.weightKg > prevSet.weightKg;
          const sameLoadMoreReps =
            s.weightKg === prevSet.weightKg && s.reps > prevSet.reps;
          if (loadBetter || sameLoadMoreReps) {
            ghostWinsCount += 1;
          }
        });
      }

      const weekStats = calculateWeeklyStreak([...logs, res.log]);

      setSummary({
        log: res.log,
        prs: res.prs,
        comparison,
        weekCompletedCount: weekStats.currentWeekCount,
        ghostWinsCount,
      });
    }
  }, [activeWorkout, exercisesMap, logs, templates, settings, userBodyweightKg]);

  const handleDiscardWorkout = useCallback(async () => {
    await db.activeWorkout.delete('current');
  }, []);

  if (!seeded) {
    return (
      <div className="min-h-dvh bg-base flex items-center justify-center">
        <div className="h-6 w-6 rounded-full border-2 border-white/20 border-t-accent-blue animate-spin" />
      </div>
    );
  }

  if (designLabOpen) {
    return (
      <DesignLabV3View
        templates={templates}
        exercisesMap={exercisesMap}
        logs={logs}
        bodyMetrics={bodyMetrics}
        settings={settings}
        onExitLab={() => {
          if (typeof window !== 'undefined' && window.location.search.includes('lab=v3')) {
            const url = new URL(window.location.href);
            url.searchParams.delete('lab');
            window.history.replaceState({}, '', url.toString());
          }
          setDesignLabOpen(false);
        }}
      />
    );
  }

  return (
    <div
      data-stone={stone}
      className={`relative isolate min-h-dvh text-white ${
        isActiveWorkoutScreen ? 'workout-mode-background' : 'bg-[#08090c]'
      }`}
    >
      <StoneAppBackground visible={!isActiveWorkoutScreen} stone={stone} />

      <svg
        aria-hidden="true"
        width="0"
        height="0"
        className="pointer-events-none fixed opacity-0"
      >
        <defs>
          <filter
            id="main-antique-glass"
            x="-12%"
            y="-12%"
            width="124%"
            height="124%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.014 0.019"
              numOctaves="2"
              seed="12"
              result="cast"
            />
            <feGaussianBlur in="cast" stdDeviation="3.2" result="smoothCast" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="smoothCast"
              scale="38"
              xChannelSelector="R"
              yChannelSelector="G"
              result="refracted"
            />
            <feGaussianBlur in="refracted" stdDeviation="2" />
          </filter>
          <filter
            id="home-antique-glass"
            x="-12%"
            y="-12%"
            width="124%"
            height="124%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.014 0.019"
              numOctaves="2"
              seed="12"
              result="cast"
            />
            <feGaussianBlur in="cast" stdDeviation="3.2" result="smoothCast" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="smoothCast"
              scale="38"
              xChannelSelector="R"
              yChannelSelector="G"
              result="refracted"
            />
            <feGaussianBlur in="refracted" stdDeviation="3.5" />
          </filter>
        </defs>
      </svg>

      <div
        className={`relative z-10 ${isActiveWorkoutScreen && !showOnboarding ? 'workout-glass-context' : 'app-glass-context'}`}
      >
        {showOnboarding ? (
          <OnboardingFlow
            stone={stone}
            onSelectStone={setStone}
            onOpenLook={() => setLookOpen(true)}
            canDismiss={onboardingMode === 'manual'}
            hasExistingData={hasExistingData}
            onComplete={() => {
              setOnboardingMode('closed');
              setActiveTab('training');
            }}
            onDismiss={() => setOnboardingMode('closed')}
          />
        ) : (
          <>
            {activeTab === 'training' &&
              (activeWorkout ? (
                <ActiveWorkoutView
                  active={activeWorkout}
                  templates={templates}
                  exercisesMap={exercisesMap}
                  allExercises={exercises}
                  logs={logs}
                  userBodyweightKg={userBodyweightKg}
                  onRequestFinish={handleFinishWorkout}
                  onDiscardWorkout={handleDiscardWorkout}
                />
              ) : (
                <HomeView
                  templates={templates}
                  exercisesMap={exercisesMap}
                  logs={logs}
                  bodyMetrics={bodyMetrics}
                  settings={settings}
                  stone={stone}
                  onOpenLook={() => setLookOpen(true)}
                />
              ))}

            {activeTab === 'progress' && (
              <ProgressView
                key={progressProfile}
                settings={
                  progressProfile === settings.activeProfileId
                    ? settings
                    : { ...settings, activeProfileId: progressProfile }
                }
                includeLegacy={profileIds?.length === 1 && profileIds[0] === progressProfile}
                logs={logs}
                bodyMetrics={bodyMetrics}
                exercises={exercises}
                exercisesMap={exercisesMap}
                templates={templates}
              />
            )}

            {activeTab === 'plan' && (
              <PlanAndDataView
                templates={templates}
                exercises={exercises}
                exercisesMap={exercisesMap}
                settings={settings}
                onOpenDesignLab={() => setDesignLabOpen(true)}
                onOpenOnboarding={() => setOnboardingMode('manual')}
              />
            )}
          </>
        )}
      </div>

      {!showOnboarding && (
        <>
          <FloatingRestTimer
            timer={activeWorkout?.restTimer ?? null}
            soundEnabled={settings.soundEnabled}
            soundVolume={settings.soundVolume ?? 0.75}
            onAdjustSeconds={handleAdjustRestTimer}
            onDismiss={handleDismissTimer}
            onToggleSound={handleToggleSound}
          />

          <BottomTabBar
            activeTab={activeTab}
            hasActiveWorkout={Boolean(activeWorkout)}
            onChange={setActiveTab}
          />
        </>
      )}

      <WorkoutSummaryModal summary={summary} onClose={() => setSummary(null)} />

      <StoneThemeSheet
        open={lookOpen}
        stone={stone}
        onSelect={setStone}
        onClose={() => setLookOpen(false)}
      />
    </div>
  );
}

export default App;
