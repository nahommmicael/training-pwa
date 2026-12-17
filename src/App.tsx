import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_SETTINGS, db, ensureSeeded } from './db/database';
import {
  finishActiveWorkout,
  getLatestUserBodyweightKg,
} from './engine/workoutActions';
import { compareWithPreviousTemplateSession } from './engine/standards';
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

export function App() {
  const [seeded, setSeeded] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('training');
  const [summary, setSummary] = useState<WorkoutSummaryData | null>(null);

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
      setSummary({
        log: res.log,
        prs: res.prs,
        comparison,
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

  return (
    <div className="min-h-dvh bg-base text-white">
      {/* #1 Solid OLED black top shield over iPhone 16 Pro Dynamic Island safe area */}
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
        />
      )}

      {activeTab === 'plan' && (
        <PlanAndDataView
          templates={templates}
          exercises={exercises}
          exercisesMap={exercisesMap}
          settings={settings}
        />
      )}

      <FloatingRestTimer
        timer={activeWorkout?.restTimer ?? null}
        soundEnabled={settings.soundEnabled}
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
