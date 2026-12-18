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

export function App() {
  const [seeded, setSeeded] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('training');
  const [summary, setSummary] = useState<WorkoutSummaryData | null>(null);
  const [designLabOpen, setDesignLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('lab') === 'v3';
  });

  useEffect(() => {
    void ensureSeeded().then(() => setSeeded(true));
  }, []);

  const exercises = useLiveQuery(() => db.exercises.toArray(), [seeded]) ?? [];
  const templates = useLiveQuery(() => db.templates.toArray(), [seeded]) ?? [];
  const activeWorkout = useLiveQuery(() => db.activeWorkout.get('current'), [seeded]);
  const logs = useLiveQuery(() => db.workoutLogs.toArray(), [seeded]) ?? [];
  const bodyMetrics = useLiveQuery(() => db.bodyMetrics.toArray(), [seeded]) ?? [];
  const settings =
    useLiveQuery(() => db.settings.get('app'), [seeded]) ?? DEFAULT_SETTINGS;

  const hasActiveWorkout = Boolean(activeWorkout);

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
    <div className="min-h-dvh bg-base text-white">
      {/* Solid OLED black top shield over iPhone 16 Pro Dynamic Island safe area */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 z-40 bg-black pointer-events-none"
        style={{ height: 'env(safe-area-inset-top, 0px)' }}
      />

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
          />
        ))}

      {activeTab === 'progress' && (
        <ProgressView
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
        />
      )}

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

      <WorkoutSummaryModal
        summary={summary}
        onClose={() => setSummary(null)}
      />
    </div>
  );
}

export default App;
