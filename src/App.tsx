import { selectExerciseHistory } from './engine/exerciseHistory';
import { hasAccess } from './engine/releaseAccess';
import { ProProvider, usePro } from './engine/storekit/ProProvider';
import { OMUSProPaywall } from './components/ui/OMUSProPaywall';
import { TabContext, TabMemory, useTabScroll, useEdgeBack, onboardingLanding, type OnboardingMode } from './engine/navigation';
import { resolveAtlasBodyForm } from '../shared/atlas/bodyModel';
import { PrivacyGate, useBootReady, useConsentLanguage } from './components/Privacy';
import { isWorking } from './engine/setDetails';
import { WeightProvider } from './components/WeightProvider';
import { initializeAppData, observeNativeBackup } from './db/nativeBackup';
import {
  createTierHighlightRecord,
  parseTierHighlight,
  tierHighlightStorageKey,
} from './engine/tierHighlight';
import {
  persistActiveWorkoutAtomic,
  persistAppPreference,
} from './db/sqliteStorage';
import { syncSupplementNotifications } from './engine/supplements';
import { profileRows } from './components/progress/dashboardData';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_SETTINGS, db } from './db/database';
import {
  finishActiveWorkout,
  getHistoryForExercise,
  getLatestUserBodyweightKg,
} from './engine/workoutActions';
import {
  calculateMuscleGroupLevels,
  calculateWeeklyStreak,
  compareWithPreviousTemplateSession,
} from './engine/standards';
import { computeWeeklySchedule, toLocalDateKey } from './engine/schedule';
import { buildPlannedMuscleVolume } from './engine/plannedMuscleVolume';
import type { Exercise, LocalProfile } from './types/training';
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
import { OnboardingFlow, OnboardingRevealOverlay } from './components/onboarding/OnboardingFlow';
import { TierUpgradeOverlay } from './components/ui/TierUpgradeOverlay';
import {
  buildAtlasPresetLogs,
  buildDemoProfile,
  type DemoProfileKind,
} from './components/progress/demoProfiles';
import {
  PREVIEW_SANDBOX_ENABLED,
  type PreviewAtlasMode,
  type PreviewBodyModel,
  type PreviewLoadPreset,
  type PreviewHealthMode,
} from './config/previewFlags';
import { shouldShowInitialOnboarding } from './db/onboardingCommit';
import { KeyboardUX } from './components/ui/KeyboardUX';
import { I18nProvider } from './i18n';
import { AuthProvider, useAuth } from './cloud/AuthContext';
import { markLocalStateDirty } from './cloud/syncEngine';
import {
  cancelRestTimerNotification,
  configureNativeStatusBar,
  hapticNotification,
  haptics,
  isNativeIos,
  registerRestTimerActionListener,
  scheduleRestTimerNotification,
  setHapticsEnabled,
} from './engine/nativeBridge';
import {
  buildWorkoutActivity,
  syncWorkoutActivity,
  type CardioActivityState,
} from './engine/workoutLiveActivity';
import { localizeExerciseName } from './i18n';
import { scrollAppToTop } from './engine/scroll';
import { useTrainingReminders } from './engine/useTrainingReminders';
import { useAppForeground, useNotificationAccess } from './engine/useNotificationAccess';
import { useRestTimerCompletion } from './engine/useRestTimerCompletion';
import { restTimerIdentity } from './engine/restTimerCompletion';
import { useWorkoutLiveActivity } from './engine/useWorkoutLiveActivity';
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
const PlannedMuscleVolumeView = lazy(() => import('./components/plan/PlannedMuscleVolumeView'));

function AppInner() {
  const { isPro, openPaywall, override: proOverride, setOverride: setProOverride } = usePro();
  const { syncNow } = useAuth();
  const [seeded, setSeeded] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('training');
  const [planVolumeOpen, setPlanVolumeOpen] = useState(false);
  const [planVolumeDay, setPlanVolumeDay] = useState(() => toLocalDateKey(new Date()));
  const [summary, setSummary] = useState<WorkoutSummaryData | null>(null);
  const [stone, setStone] = useState<StoneTheme>(() => loadStoneTheme());
  const [lookOpen, setLookOpen] = useState(false);
  const [workoutMinimized, setWorkoutMinimized] = useState(false);
  const [cardioActivity, setCardioActivity] = useState<CardioActivityState | null>(null);
  const [onboardingMode, setOnboardingMode] = useState<OnboardingMode>('closed');
  const [initialOnboardingFinished, setInitialOnboardingFinished] = useState(false);
  const [devPrestigeTier, setDevPrestigeTierState] = useState<number | null>(() => {
    try {
      if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return null;
      const raw = sessionStorage.getItem('dev-prestige-tier');
      if (raw === null || raw === '') return null;
      const n = Number(raw);
      return Number.isInteger(n) && n >= 0 && n <= 4 ? n : null;
    } catch {
      return null;
    }
  });
  const [devPrestigeWaveKey, setDevPrestigeWaveKey] = useState(0);
  const [devDemoMode, setDevDemoMode] = useState<DemoProfileKind>('real');
  const [devVeinIntensity, setDevVeinIntensityState] = useState<number>(() => {
    try {
      if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return 0.25;
      const raw = sessionStorage.getItem('dev-vein-intensity-v3');
      const n = raw != null ? Number(raw) : NaN;
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.25;
    } catch {
      return 0.25;
    }
  });
  const [devSurfaceRoughness, setDevSurfaceRoughnessState] = useState<number>(() => {
    try {
      if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return 0.5;
      const raw = sessionStorage.getItem('dev-surface-roughness');
      const n = raw != null ? Number(raw) : NaN;
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5;
    } catch {
      return 0.5;
    }
  });
  const [devSurfaceContrast, setDevSurfaceContrastState] = useState<number>(() => {
    try {
      if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return 1.0;
      const raw = sessionStorage.getItem('dev-surface-contrast-v2');
      const n = raw != null ? Number(raw) : NaN;
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1.0;
    } catch {
      return 1.0;
    }
  });
  const [devRevealOpen, setDevRevealOpen] = useState(false);
  const [tierUpgradeAnim, setTierUpgradeAnim] = useState<{
    fromTier: number;
    toTier: number;
    fromLabel: string;
    toLabel: string;
    preview?: boolean;
    profile?: string;
  } | null>(null);
  const [previewBodyModel, setPreviewBodyModel] = useState<PreviewBodyModel>('auto');
  const [previewAtlasMode, setPreviewAtlasMode] = useState<PreviewAtlasMode>('auto');
  const [previewLoadPreset, setPreviewLoadPreset] = useState<PreviewLoadPreset>('auto');
  const [healthPreviewMode, setHealthPreviewMode] = useState<PreviewHealthMode>('off');
  const [chooseLowSleep, setChooseLowSleep] = useState(false);
  const [openBlockSignal, setOpenBlockSignal] = useState(0);

  const hasAnyPreviewOverride =
    PREVIEW_SANDBOX_ENABLED &&
    (proOverride !== 'auto' || devDemoMode !== 'real' ||
      devPrestigeTier !== null ||
      previewBodyModel !== 'auto' ||
      previewAtlasMode !== 'auto' ||
      previewLoadPreset !== 'auto' ||
      healthPreviewMode !== 'off' ||
      Math.abs(devVeinIntensity - 0.25) > 0.001 ||
      Math.abs(devSurfaceRoughness - 0.5) > 0.001 ||
      Math.abs(devSurfaceContrast - 1.0) > 0.001);

  const handleResetPreview = useCallback(() => {
    if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return;
    setProOverride('auto');
    setDevDemoMode('real');
    setDevPrestigeTierState(null);
    try {
      sessionStorage.removeItem('dev-prestige-tier');
    } catch {
      /* ignore */
    }
    setPreviewBodyModel('auto');
    setPreviewAtlasMode('auto');
    setPreviewLoadPreset('auto');
    setHealthPreviewMode('off');
    setDevVeinIntensityState(0.25);
    setDevSurfaceRoughnessState(0.5);
    setDevSurfaceContrastState(1.0);
    try {
      sessionStorage.removeItem('dev-vein-intensity-v3');
      sessionStorage.removeItem('dev-surface-roughness');
      sessionStorage.removeItem('dev-surface-contrast-v2');
    } catch {
      /* ignore */
    }
  }, [setProOverride]);

  const setDevVeinIntensity = useCallback((value: number) => {
    if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return;
    const clamped = Math.max(0, Math.min(1, value));
    setDevVeinIntensityState(clamped);
    try {
      sessionStorage.setItem('dev-vein-intensity-v3', String(clamped));
    } catch {
      /* ignore */
    }
  }, []);

  const setDevSurfaceRoughness = useCallback((value: number) => {
    if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return;
    const clamped = Math.max(0, Math.min(1, value));
    setDevSurfaceRoughnessState(clamped);
    try {
      sessionStorage.setItem('dev-surface-roughness', String(clamped));
    } catch {
      /* ignore */
    }
  }, []);

  const setDevSurfaceContrast = useCallback((value: number) => {
    if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return;
    const clamped = Math.max(0, Math.min(1, value));
    setDevSurfaceContrastState(clamped);
    try {
      sessionStorage.setItem('dev-surface-contrast-v2', String(clamped));
    } catch {
      /* ignore */
    }
  }, []);

  const setDevPrestigeTier = useCallback((tier: number | null) => {
    if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return;
    setDevPrestigeTierState(tier);
    try {
      if (tier === null) sessionStorage.removeItem('dev-prestige-tier');
      else sessionStorage.setItem('dev-prestige-tier', String(tier));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.stone = stone;
    saveStoneTheme(stone);
  }, [stone]);

  useEffect(() => {
    void initializeAppData().then(() => setSeeded(true));
    void configureNativeStatusBar();
  }, []);

  const rawExercises = useLiveQuery(() => db.exercises.toArray(), [seeded]);
  const rawTemplates = useLiveQuery(() => db.templates.toArray(), [seeded]);
  const exercises = rawExercises ?? [];
  const templates = rawTemplates ?? [];
  const activeWorkout = useLiveQuery(async () => (await db.activeWorkout.get('current')) ?? null, [seeded]);
  const rawLogs = useLiveQuery(() => db.workoutLogs.toArray(), [seeded]);
  const rawBodyMetrics = useLiveQuery(() => db.bodyMetrics.toArray(), [seeded]);
  const logs = rawLogs ?? [];
  const bodyMetrics = rawBodyMetrics ?? [];
  const rawSettings = useLiveQuery(() => db.settings.get('app'), [seeded]);
  const consentLanguage = useConsentLanguage();
  const settings = useMemo(() => {
    const saved = rawSettings ?? DEFAULT_SETTINGS;
    return saved.language ? saved : { ...saved, language: consentLanguage };
  }, [rawSettings, consentLanguage]);
  useEffect(() => { if (seeded) return observeNativeBackup(); }, [seeded]);
  const supplementSchedule = JSON.stringify(settings.supplementRoutine?.items.map(({ takenDate, ...item }) => item) ?? []);
  useEffect(() => {
    if (seeded) void syncSupplementNotifications(false, settings.language ?? 'de');
  }, [seeded, supplementSchedule, settings.language]);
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
  const activePlan = useLiveQuery(
    async () => {
      if (!seeded || !activeProfile) return null;
      const byId = activeProfile.activePlanId
        ? await db.plans.get(activeProfile.activePlanId)
        : undefined;
      if (byId && byId.profileId === activeProfile.id) return byId;
      const plans = await db.plans.where('profileId').equals(activeProfile.id).toArray();
      return plans.find((p) => p.status === 'active') ?? plans[0] ?? null;
    },
    [seeded, activeProfile?.id, activeProfile?.activePlanId],
  );
  const exercisePrefs = useLiveQuery(
    async () => {
      if (!seeded || !activeProfile) return [];
      return db.exercisePrefs.where('profileId').equals(activeProfile.id).toArray();
    },
    [seeded, activeProfile?.id],
    [],
  );

  const profileIds = useLiveQuery(() => db.profiles.toCollection().primaryKeys(), [seeded]);
  const progressProfile =
    settings.activeProfileId ?? (profileIds?.length === 1 ? profileIds[0] : undefined);
  const trainingProfile = activeWorkout?.profileId ?? progressProfile;
  const trainingLogs = useMemo(() => profileRows(logs, trainingProfile,
    profileIds?.length === 1 && profileIds[0] === trainingProfile), [logs, trainingProfile, profileIds]);
  const hasActiveWorkout = Boolean(activeWorkout);
  const isActiveWorkoutScreen = isPro && activeTab === 'training' && hasActiveWorkout && !workoutMinimized;

  const exercisesMap = useMemo(() => {
    const map = new Map<string, Exercise>();
    for (const ex of exercises) map.set(ex.id, ex);
    return map;
  }, [exercises]);

  const trainingReminders = useTrainingReminders({
    ready: seeded && rawSettings !== undefined && rawLogs !== undefined &&
      rawTemplates !== undefined && rawExercises !== undefined && activeWorkout !== undefined,
    settings, templates, logs, exercisesMap, hasActiveWorkout,
  });

  useWorkoutLiveActivity(seeded, activeWorkout, exercisesMap, settings.language ?? 'de', cardioActivity);

  const workoutKey = activeWorkout?.sessionId ?? String(activeWorkout?.startedAt ?? 'none');
  const restTimer = seeded ? activeWorkout?.restTimer ?? null : null;
  const foreground = useAppForeground();
  const notificationAccess = useNotificationAccess(foreground, restTimer && restTimer.endsAt > Date.now() ? restTimerIdentity(restTimer, workoutKey) : null);
  useRestTimerCompletion(restTimer, workoutKey, foreground, settings.soundEnabled, settings.soundVolume ?? 0.45);
  const restEndsAt = restTimer?.endsAt ?? null;
  const restExerciseName = activeWorkout?.restTimer?.exerciseName ?? '';
  const currentActiveExercise = activeWorkout?.exercises[activeWorkout.currentExerciseIndex];
  const restLocalizedName = currentActiveExercise
    ? localizeExerciseName(
        currentActiveExercise.exerciseId,
        exercisesMap.get(currentActiveExercise.exerciseId)?.name ?? restExerciseName,
        settings.language ?? 'de',
      )
    : restExerciseName;
  const restTotalSets = currentActiveExercise?.sets.length;
  const restNextSetNumber = currentActiveExercise
    ? (() => {
        const nextOpen = currentActiveExercise.sets.findIndex((s) => !s.completed);
        return nextOpen >= 0 ? nextOpen + 1 : undefined;
      })()
    : undefined;

  const workoutHydrated = seeded && activeWorkout !== undefined;
  useEffect(() => {
    if (!workoutHydrated) return;
    if (restEndsAt && restEndsAt > Date.now() + 1500) {
      void scheduleRestTimerNotification({
        endsAt: restEndsAt,
        exerciseName: restLocalizedName,
        nextSetNumber: restNextSetNumber,
        totalSets: restTotalSets,
        language: settings.language,
        soundEnabled: settings.soundEnabled,
      });
    } else {
      void cancelRestTimerNotification();
    }
  }, [
    workoutHydrated,
    restEndsAt,
    restLocalizedName,
    restNextSetNumber,
    restTotalSets,
    settings.language,
    settings.soundEnabled,
    notificationAccess.permission,
  ]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void registerRestTimerActionListener(async () => {
      const current = await db.activeWorkout.get('current');
      if (!current) return;
      const now = Date.now();
      const baseEndsAt = Math.max(now, current.restTimer?.endsAt ?? now);
      const nextEndsAt = baseEndsAt + 30_000;
      const ex = current.exercises[current.currentExerciseIndex];
      const exName =
        current.restTimer?.exerciseName ??
        (ex ? (await db.exercises.get(ex.exerciseId))?.name ?? '' : '');
      const updatedActive = {
        ...current,
        restTimer: {
          instanceId: current.restTimer && current.restTimer.endsAt > now
            ? current.restTimer.instanceId
            : `${current.sessionId ?? current.startedAt}:notification:${now}`,
          endsAt: nextEndsAt,
          durationSec: (current.restTimer?.durationSec ?? 0) + 30,
          exerciseName: exName,
        },
      };
      await db.activeWorkout.put(updatedActive);
      await persistActiveWorkoutAtomic(updatedActive);
      // Immediately push +30s update to Live Activity / Dynamic Island even if React is suspended in background.
      const [allEx, appSettings] = await Promise.all([
        db.exercises.toArray(),
        db.settings.get('app'),
      ]);
      const exMap = new Map(allEx.map((item) => [item.id, item]));
      await syncWorkoutActivity(
        buildWorkoutActivity(updatedActive, exMap, appSettings?.language ?? 'de', null),
        true,
      );
    }).then((fn) => {
      cleanup = fn;
    });
    return () => cleanup?.();
  }, []);

  useEffect(() => {
    setHapticsEnabled(settings.hapticsEnabled ?? true);
  }, [settings.hapticsEnabled]);

  useEffect(() => {
    if (!hasActiveWorkout) setWorkoutMinimized(false);
  }, [hasActiveWorkout]);

  const memory = useMemo(() => new TabMemory(), [progressProfile]);
  const planVolumeReady = activePlan !== undefined && (!activePlan || activePlan.profileId === activeProfile?.id);
  const plannedVolume = useMemo(() => {
    if (!planVolumeReady || !activePlan || activePlan.status !== 'active' || activeTab === 'training') return undefined;
    return buildPlannedMuscleVolume({
      plan: activePlan,
      exercises: exercisesMap,
      logs: profileRows(logs, activePlan.profileId, profileIds?.length === 1 && profileIds[0] === activePlan.profileId),
      scheduleState: settings,
      now: new Date(planVolumeDay + 'T12:00:00'),
    });
  }, [planVolumeReady, activePlan, activeTab, exercisesMap, logs, profileIds, settings, planVolumeDay]);
  useEffect(() => {
    if (activeTab === 'training') return;
    const refresh = () => setPlanVolumeDay(toLocalDateKey(new Date()));
    refresh();
    const interval = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [activeTab]);
  useEffect(() => { setPlanVolumeOpen(false); }, [activeProfile?.id, activePlan?.id, activePlan?.status, activeTab, isPro]);
  useEffect(() => {
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  }, [activeTab, onboardingMode, isActiveWorkoutScreen]);
  const tabScreen = isActiveWorkoutScreen ? 'workout' : activeTab;
  const openPlanVolume = () => {
    if (!planVolumeReady) return;
    if (!hasAccess(isPro, 'plans')) return openPaywall();
    if (!plannedVolume) {
      setOnboardingMode('manual');
      return;
    }
    const scroller = scrollContainerRef.current;
    if (scroller) memory.save('scroll:' + tabScreen, Math.max(0, scroller.scrollTop));
    memory.save('scroll:planned-volume', 0);
    haptics.selection();
    setPlanVolumeOpen(true);
  };
  const closePlanVolume = () => {
    haptics.selection();
    setPlanVolumeOpen(false);
  };
  const adjustPlanFromVolume = () => {
    closePlanVolume();
    if (activeTab !== 'plan') {
      memory.save('section', 'plan');
      memory.save('scroll:plan', 0);
      setActiveTab('plan');
    }
  };
  const handleTabChange = useCallback(
    (tab: AppTab) => {
      if (tab === activeTab) {
        haptics.selection();
        scrollAppToTop(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
        return;
      }
      const scroller = scrollContainerRef.current;
      if (scroller) memory.save('scroll:' + tabScreen, Math.max(0, scroller.scrollTop));
      setActiveTab(tab);
    },
    [activeTab, memory, tabScreen],
  );
  const hasExistingData = logs.length > 0 || bodyMetrics.length > 0 || hasActiveWorkout;
  const onboardingDataReady =
    seeded && rawLogs !== undefined && rawBodyMetrics !== undefined && activeProfile !== undefined && activeWorkout !== undefined;
  const bootReady = onboardingDataReady && rawSettings !== undefined && rawExercises !== undefined && rawTemplates !== undefined;
  const autoOnboarding =
    onboardingDataReady && !initialOnboardingFinished &&
    shouldShowInitialOnboarding({
      profile: activeProfile,
      logsCount: logs.length,
      metricsCount: bodyMetrics.length,
      hasActiveWorkout,
    });
  const showOnboarding = (onboardingMode !== 'closed' && (onboardingMode !== 'manual' || isPro)) || autoOnboarding;
  const showPlanVolume = planVolumeOpen && !!plannedVolume && !showOnboarding && isPro;
  useEffect(() => {
    if (!isPro && onboardingMode === 'manual') {
      setOnboardingMode('closed');
      openPaywall();
    }
  }, [isPro, onboardingMode, openPaywall]);
  useEffect(() => {
    if (autoOnboarding && onboardingMode === 'closed') setOnboardingMode('initial');
  }, [autoOnboarding, onboardingMode]);

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    meta.content = isActiveWorkoutScreen ? '#08090c' : STONE_THEME_COLORS[stone];
  }, [stone, isActiveWorkoutScreen]);

  useTabScroll(memory, showOnboarding ? 'onboarding' : showPlanVolume ? 'planned-volume' : tabScreen, bootReady);
  useEdgeBack(isNativeIos());
  useEffect(() => {
    if (!activeWorkout) return;
    memory.save('sessionMode', 'normal');
    memory.save('comebackEnabled', null);
    memory.save('sessionTimeBudget', null);
    memory.save('scroll:training', 0);
    memory.save('scroll:workout', 0);
  }, [memory, activeWorkout?.startedAt]);

  const demoPreview = useMemo(
    () =>
      !PREVIEW_SANDBOX_ENABLED || devDemoMode === 'real'
        ? null
        : buildDemoProfile(devDemoMode, exercisesMap),
    [devDemoMode, exercisesMap],
  );

  const presetPreviewLogs = useMemo(
    () =>
      !PREVIEW_SANDBOX_ENABLED || previewLoadPreset === 'auto'
        ? null
        : buildAtlasPresetLogs(previewLoadPreset, exercisesMap),
    [previewLoadPreset, exercisesMap],
  );

  const bodyForm: NonNullable<LocalProfile['bodyForm']> = activeProfile?.bodyForm ?? 'neutral';
  const female = bodyForm === 'female';
  const selectedAtlasFemale = resolveAtlasBodyForm(bodyForm,
    PREVIEW_SANDBOX_ENABLED && previewBodyModel !== 'auto' ? previewBodyModel : undefined,
    PREVIEW_SANDBOX_ENABLED ? devDemoMode : 'real',
  ) === 'female';
  const userBodyweightKg = useMemo(
    () => getLatestUserBodyweightKg(profileRows(bodyMetrics, trainingProfile, profileIds?.length === 1),
      activeProfile?.bodyForm ?? 'neutral'),
    [bodyMetrics, activeProfile?.bodyForm, trainingProfile, profileIds],
  );
  const planVolumePrestige = useMemo(() => {
    if (!showPlanVolume || !activePlan) return 0;
    if (PREVIEW_SANDBOX_ENABLED && devPrestigeTier != null) return devPrestigeTier;
    const includeLegacy = profileIds?.length === 1 && profileIds[0] === activePlan.profileId;
    const bodyweight = getLatestUserBodyweightKg(profileRows(bodyMetrics, activePlan.profileId, includeLegacy), bodyForm);
    const levels = calculateMuscleGroupLevels(
      profileRows(logs, activePlan.profileId, includeLegacy),
      exercises, bodyweight, selectedAtlasFemale, bodyForm,
    );
    return levels.ratedGroupsCount ? levels.overallTier.index : 0;
  }, [showPlanVolume, activePlan, devPrestigeTier, logs, profileIds, exercises, bodyMetrics, selectedAtlasFemale, bodyForm]);
  const planVolumeLang = settings.language ?? 'de';
  const planVolumeSubtitle = plannedVolume
    ? plannedVolume.regularWeek.summary.total > 0
      ? `${Number.isInteger(plannedVolume.regularWeek.scale) ? '' : 'Ø '}${plannedVolume.regularWeek.summary.total.toLocaleString(planVolumeLang === 'en' ? 'en-US' : 'de-DE', { maximumFractionDigits: 1 })} ${planVolumeLang === 'en' ? 'working sets / week' : 'Arbeitssätze / Woche'}`
      : undefined
    : planVolumeLang === 'en' ? 'Create a plan' : 'Plan erstellen';

  // Stilles Preloading (3D-Mesh + Dashboard-Chunk) nach dem ersten Paint auf dem Startscreen
  useEffect(() => {
    if (!bootReady || showOnboarding || activeTab !== 'training') return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      void import('../shared/atlas/atlasRenderer')
        .then(({ preloadAtlasBuffer }) => { if (!cancelled) return preloadAtlasBuffer(selectedAtlasFemale); })
        .catch(() => {
          /* silent */
        });
      void import('./components/progress/Dashboard').catch(() => {
        /* silent */
      });
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run);
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const t = window.setTimeout(run, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [bootReady, showOnboarding, activeTab, selectedAtlasFemale]);

  const handleChangeBodyForm = useCallback(
    async (nextForm: NonNullable<LocalProfile['bodyForm']>) => {
      const now = Date.now();
      const profileId = activeProfile?.id ?? settings.activeProfileId ?? 'profile_default';
      const updatedProfile: LocalProfile = activeProfile
        ? { ...activeProfile, bodyForm: nextForm }
        : {
            id: profileId,
            name: 'Mein Profil',
            createdAt: now,
            bodyForm: nextForm,
            auth: { mode: 'local', provider: 'local' },
            workoutsSinceBackup: settings.workoutsSinceBackup ?? 0,
            lastBackupAt: settings.lastBackupAt,
            creatineStartDate: settings.creatineStartDate,
            excludedExerciseIds: [],
            excludedMovements: [],
          };
      await db.profiles.put(updatedProfile);
      if (settings.activeProfileId !== profileId) {
        await db.settings.update('app', { activeProfileId: profileId });
      }
      try {
        const key = `progress-options:${profileId}`;
        const prev = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>;
        if (nextForm === 'male' || nextForm === 'female') {
          localStorage.setItem(key, JSON.stringify({ ...prev, female: nextForm === 'female' }));
        } else {
          delete prev.female;
          localStorage.setItem(key, JSON.stringify(prev));
        }
      } catch {
        /* ignore */
      }
      markLocalStateDirty();
    },
    [activeProfile, settings],
  );

  const handleAdjustRestTimer = useCallback(
    async (deltaSec: number) => {
      if (!activeWorkout?.restTimer) return;
      const nextEnds = Math.max(
        Date.now(),
        activeWorkout.restTimer.endsAt + deltaSec * 1000,
      );
      const updatedActive = {
        ...activeWorkout,
        restTimer: {
          ...activeWorkout.restTimer,
          endsAt: nextEnds,
          durationSec: Math.max(
            15,
            activeWorkout.restTimer.durationSec + deltaSec,
          ),
        },
      };
      await db.activeWorkout.put(updatedActive);
      await persistActiveWorkoutAtomic(updatedActive);
      // Immediately push +30s update to Live Activity / Dynamic Island even if React is suspended in background.
      const [allEx, appSettings] = await Promise.all([
        db.exercises.toArray(),
        db.settings.get('app'),
      ]);
      const exMap = new Map(allEx.map((item) => [item.id, item]));
      await syncWorkoutActivity(
        buildWorkoutActivity(updatedActive, exMap, appSettings?.language ?? 'de', null),
        true,
      );
    },
    [activeWorkout],
  );

  const handleDismissTimer = useCallback(async () => {
    if (!activeWorkout?.restTimer) return;
    const expires = activeWorkout.restTimer.endsAt;
    const identity = activeWorkout.restTimer.instanceId;
    const updated = await db.transaction('rw', db.activeWorkout, async () => {
      const current = await db.activeWorkout.get('current');
      if (!current?.restTimer || current.sessionId !== activeWorkout.sessionId || current.startedAt !== activeWorkout.startedAt ||
          current.restTimer.endsAt !== expires || current.restTimer.instanceId !== identity) return undefined;
      const next = { ...current, restTimer: null };
      await db.activeWorkout.put(next);
      return next;
    });
    if (updated) await persistActiveWorkoutAtomic(updated);
  }, [activeWorkout]);

  const handleToggleSound = useCallback(async () => {
    await db.settings.update('app', { soundEnabled: !settings.soundEnabled });
  }, [settings]);

  const handleFinishWorkout = useCallback(async () => {
    if (!activeWorkout) return;
    const tierProfile = activeWorkout.profileId ?? progressProfile;
    const includeLegacy = profileIds?.length === 1 && profileIds[0] === tierProfile;
    const tierLogs = profileRows(logs, tierProfile, includeLegacy);
    const tierOwner = tierProfile ? await db.profiles.get(tierProfile) : undefined;
    const tierForm = tierOwner?.bodyForm ?? bodyForm;
    const tierWeight = getLatestUserBodyweightKg(profileRows(bodyMetrics, tierProfile, includeLegacy), tierForm);
    const beforeLevels = calculateMuscleGroupLevels(tierLogs, exercises, tierWeight, tierForm === 'female', tierForm);
    const res = await finishActiveWorkout({
      active: activeWorkout,
      exercisesMap,
      previousLogs: tierLogs,
      templates,
      settings,
      userBodyweightKg,
    });
    const hasStrength = res.log.totalSets > 0;
    const hasCardio = (res.log.cardioEntries?.length ?? 0) > 0;
    if (hasStrength || hasCardio) {
      const comparison = hasStrength
        ? compareWithPreviousTemplateSession({
            currentLog: res.log,
            previousLogs: tierLogs,
            exercisesMap,
          })
        : {
            volumeDeltaKg: null,
            volumeDeltaPct: null,
            newlyGreenMuscles: [],
          };

      // Count how many completed sets beat the corresponding set from the last session (Ghost-Pacer)
      let ghostWinsCount = 0;
      for (const entry of res.log.entries) {
        const ex = exercisesMap.get(entry.exerciseId);
        if (entry.minReps === undefined || entry.maxReps === undefined) continue;
        const { entries, source } = selectExerciseHistory(getHistoryForExercise(entry.exerciseId, tierLogs), {
          ...entry, minReps: entry.minReps, maxReps: entry.maxReps,
          templateId: res.log.templateId, planId: res.log.planId,
        });
        if (source === 'legacy') continue;
        const prevEntry = entries[0];
        if (!prevEntry) continue;
        const isAssisted = ex?.weightUnit === 'assisted';

        entry.sets.filter(isWorking).forEach((s, idx) => {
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

      const nextLogs = [...tierLogs, res.log];
      const latestSettings = (await db.settings.get('app')) ?? settings;
      const weekSchedule = computeWeeklySchedule({
        now: new Date(res.log.finishedAt),
        logs: nextLogs,
        templates,
        nextTemplateId: latestSettings.nextTemplateId,
        templateQueue: latestSettings.templateQueue,
        hasCustomQueue: latestSettings.hasCustomQueue,
        weeklyOverride: latestSettings.weeklyOverride,
        postponedDates: latestSettings.postponedDates,
        forcedTrainingDates: latestSettings.forcedTrainingDates,
        trainingWeekdays: latestSettings.trainingWeekdays,
        planStartDateKey: latestSettings.planStartDateKey,
        exercisesMap,
        preferredFreeWeekdays: latestSettings.preferredFreeWeekdays,
      });
      const weekTarget = Math.max(1, weekSchedule.weekTarget);
      const weekStats = calculateWeeklyStreak(
        nextLogs,
        res.log.finishedAt,
        Math.max(1, Math.min(3, weekTarget)),
      );
      const afterLevels = hasStrength
        ? calculateMuscleGroupLevels([...tierLogs, res.log], exercises, tierWeight, tierForm === 'female', tierForm)
        : beforeLevels;
      // Nur bei bereits eingestuften Nutzern einen echten Aufstieg auslösen (Tag-1-Einstufung ohne künstliches "Einsteiger → ...").
      const tierUp =
        hasStrength &&
        beforeLevels.ratedGroupsCount > 0 &&
        afterLevels.ratedGroupsCount > 0 &&
        afterLevels.overallTier.index > beforeLevels.overallTier.index
          ? {
              fromLabel: beforeLevels.overallTier.label,
              toLabel: afterLevels.overallTier.label,
              tierIndex: afterLevels.overallTier.index,
              fromTierIndex: beforeLevels.overallTier.index,
            }
          : undefined;

      setSummary({
        log: res.log,
        prs: res.prs,
        comparison,
        weekCompletedCount: weekStats.currentWeekCount,
        weekTarget,
        ghostWinsCount,
        currentTierIndex: afterLevels.ratedGroupsCount > 0 ? afterLevels.overallTier.index : 0,
        ratedGroupsCount: afterLevels.ratedGroupsCount,
        tierUp: tierUp
          ? {
              fromLabel: tierUp.fromLabel,
              toLabel: tierUp.toLabel,
              tierIndex: tierUp.tierIndex,
              fromTierIndex: tierUp.fromTierIndex,
              profile: tierProfile,
            }
          : undefined,
      });
      haptics.workoutFinished({
        hasPr: res.prs.length > 0,
        hasTierUp: Boolean(tierUp),
      });
    }
    markLocalStateDirty();
    void syncNow();
  }, [activeWorkout, exercises, exercisesMap, logs, templates, settings, userBodyweightKg, female, bodyForm, bodyMetrics, progressProfile, profileIds, syncNow]);

  const handleDiscardWorkout = useCallback(async () => {
    hapticNotification('warning');
    await db.activeWorkout.delete('current');
    await persistActiveWorkoutAtomic(null);
  }, []);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const statusbarShieldRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollContainerRef.current;
    const shield = statusbarShieldRef.current;
    if (!scroller || !shield) return;
    const sync = () => {
      if (scroller.scrollTop > 8) {
        shield.setAttribute('data-scrolled', 'true');
      } else {
        shield.removeAttribute('data-scrolled');
      }
    };
    sync();
    scroller.addEventListener('scroll', sync, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', sync);
    };
  }, [seeded, showOnboarding, activeTab, isActiveWorkoutScreen]);

  const markReady = useBootReady();
  useEffect(() => { if (bootReady) markReady(); }, [bootReady, markReady]);
  if (!bootReady) return <div className="h-[100dvh] bg-[#080808]" />;

  return (
    <I18nProvider language={settings.language} weightUnit={settings.weightUnit}>
      <KeyboardUX />
      <TabContext.Provider value={memory}>
      <WeightProvider profile={demoPreview || onboardingMode === 'preview' ? undefined : progressProfile ?? 'local'}>
      <div
        data-stone={stone}
        data-app-shell
        className={`relative isolate h-[100dvh] overflow-hidden text-white ${
          isActiveWorkoutScreen ? 'workout-mode-background' : 'bg-[#08090c]'
        }`}
      >
      <StoneAppBackground visible={!isActiveWorkoutScreen} stone={stone} />
      <div ref={statusbarShieldRef} aria-hidden="true" className="app-statusbar-shield" />

      <div
        ref={scrollContainerRef}
        data-app-scroll
        data-tab-clearance={!showOnboarding && !showPlanVolume && !hasActiveWorkout ? 'true' : undefined}
        data-progress-tab={!showOnboarding && !showPlanVolume && activeTab === 'progress' ? 'true' : undefined}
        data-training-home={!showOnboarding && activeTab === 'training' && !hasActiveWorkout ? 'true' : undefined}
        className={`app-scroll-container no-scrollbar relative z-10 ${isActiveWorkoutScreen && !showOnboarding ? 'workout-glass-context' : 'app-glass-context'}`}
      >
        {showOnboarding ? (
          <OnboardingFlow
            stone={stone}
            onSelectStone={setStone}
            onOpenLook={() => setLookOpen(true)}
            canDismiss={onboardingMode === 'manual' || onboardingMode === 'preview'}
            previewMode={onboardingMode === 'preview'}
            hasExistingData={hasExistingData}
            initialBodyForm={bodyForm}
            initialPreferredFreeWeekdays={settings.preferredFreeWeekdays}
            onComplete={() => {
              const landing = onboardingLanding(onboardingMode, activeTab, hasActiveWorkout, memory);
              if (onboardingMode !== 'preview') {
                setInitialOnboardingFinished(true);
                if (!isPro) openPaywall();
              }
              setOnboardingMode('closed');
              if (landing.resetWorkoutView) {
                setWorkoutMinimized(landing.minimizeWorkout);
                setActiveTab(landing.tab);
                scrollAppToTop('auto');
              }
            }}
            onDismiss={() => setOnboardingMode('closed')}
            onKeepOpen={() => { if (onboardingMode === 'closed') setOnboardingMode('initial'); }}
          />
        ) : (
          <>
            {activeTab === 'training' && !hasAccess(isPro, 'training') && (
              <main className="mx-auto max-w-md pt-safe px-5 pb-32">
                <section className="omus-pro-hero space-y-4 mt-6">
                  <h1 className="omus-access">{settings.language === 'en' ? 'Read-only access' : 'Lesemodus'}</h1>
                  <h2 className="text-2xl tracking-tight font-semibold">{settings.language === 'en' ? 'Your training history' : 'Deine Trainingshistorie'}</h2>
                  <p>{settings.language === 'en' ? 'View your history or export your data in Settings. Training and plans require OMUS Pro.' : 'Deine Historie und der Datenexport in den Einstellungen sind verfügbar. Für Training und Pläne brauchst du OMUS Pro.'}</p>
                  <button className="omus-pro-cta" onClick={() => openPaywall()}>{settings.language === 'en' ? 'Train with OMUS Pro' : 'Mit OMUS Pro trainieren'}</button>
                  <button className="w-full min-h-11" onClick={() => setActiveTab('progress')}>{settings.language === 'en' ? 'Workout history' : 'Trainingshistorie'}</button>
                </section>
              </main>
            )}
            {activeTab === 'training' && hasAccess(isPro, 'training') &&
              (activeWorkout && !workoutMinimized ? (
                <ActiveWorkoutView
                  active={activeWorkout}
                  templates={templates}
                  exercisesMap={exercisesMap}
                  allExercises={exercises}
                  logs={trainingLogs}
                  planProgressionDefaults={activePlan?.progressionDefaults}
                  sourceTemplateKey={activePlan?.sourceTemplateKey}
                  excludedExerciseIds={activeProfile?.excludedExerciseIds}
                  excludedMovements={activeProfile?.excludedMovements}
                  exercisePrefs={exercisePrefs}
                  userBodyweightKg={userBodyweightKg}
                  female={female}
                  bodyForm={bodyForm}
                  onMinimize={() => setWorkoutMinimized(true)}
                  onRequestFinish={handleFinishWorkout}
                  onDiscardWorkout={handleDiscardWorkout}
                  onCardioActivityChange={isNativeIos() ? setCardioActivity : undefined}
                />
              ) : (
                <HomeView
                  templates={templates}
                  exercises={exercises}
                  exercisesMap={exercisesMap}
                  logs={demoPreview ? demoPreview.logs : trainingLogs}
                  bodyMetrics={demoPreview ? demoPreview.metrics : profileRows(bodyMetrics, progressProfile, (profileIds?.length ?? 0) <= 1)}
                  previewReadOnly={!!demoPreview}
                  settings={settings}
                  activePlan={demoPreview ? null : activePlan}
                  planProgressionDefaults={activePlan?.progressionDefaults}
                  excludedExerciseIds={activeProfile?.excludedExerciseIds}
                  excludedMovements={activeProfile?.excludedMovements}
                  exercisePrefs={exercisePrefs}
                  female={
                    devDemoMode === 'female'
                      ? true
                      : devDemoMode === 'male'
                        ? false
                        : female
                  }
                  bodyForm={
                    devDemoMode === 'female'
                      ? 'female'
                      : devDemoMode === 'male'
                        ? 'male'
                        : bodyForm
                  }
                  activeWorkout={demoPreview ? null : activeWorkout ?? null}
                  chooseLowSleep={chooseLowSleep}
                  onLowSleepConsumed={() => setChooseLowSleep(false)}
                  onResumeWorkout={() => setWorkoutMinimized(false)}
                  notificationAccess={notificationAccess}
                  onEnableWorkoutReminders={() => trainingReminders.setEnabled(true)}
                  onCardioActivityChange={isNativeIos() ? setCardioActivity : undefined}
                />
              ))}

            <div style={{ display: showPlanVolume ? 'none' : 'contents' }}>
            {activeTab === 'progress' && (
              <ProgressView
                key={progressProfile}
                bodyForm={bodyForm}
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
                forcedPrestigeTier={PREVIEW_SANDBOX_ENABLED ? devPrestigeTier : null}
                prestigeWaveTrigger={PREVIEW_SANDBOX_ENABLED ? devPrestigeWaveKey : 0}
                veinIntensity={PREVIEW_SANDBOX_ENABLED ? devVeinIntensity : 0.25}
                surfaceRoughness={PREVIEW_SANDBOX_ENABLED ? devSurfaceRoughness : 0.5}
                surfaceContrast={PREVIEW_SANDBOX_ENABLED ? devSurfaceContrast : 1.0}
                demoMode={PREVIEW_SANDBOX_ENABLED ? devDemoMode : 'real'}
                onChangeDemoMode={PREVIEW_SANDBOX_ENABLED ? setDevDemoMode : undefined}
                forcedBodyModel={
                  PREVIEW_SANDBOX_ENABLED && previewBodyModel !== 'auto'
                    ? previewBodyModel
                    : undefined
                }
                forcedAtlasMode={
                  PREVIEW_SANDBOX_ENABLED && previewAtlasMode !== 'auto'
                    ? previewAtlasMode
                    : undefined
                }
                overrideLogs={presetPreviewLogs}
                healthPreviewMode={PREVIEW_SANDBOX_ENABLED ? healthPreviewMode : 'off'}
                activePlan={activePlan}
                atlasPaused={showPlanVolume}
                onOpenPlanVolume={planVolumeReady ? openPlanVolume : undefined}
                onOpenPlan={
                  isPro
                    ? () => {
                        setActiveTab('plan');
                        scrollAppToTop('auto');
                      }
                    : undefined
                }
                onOpenBlockInPlan={
                  isPro
                    ? () => {
                        setOpenBlockSignal((s) => s + 1);
                        setActiveTab('plan');
                        scrollAppToTop('auto');
                      }
                    : undefined
                }
                onChooseLowSleep={!hasActiveWorkout ? () => { setChooseLowSleep(true); setActiveTab('training'); } : undefined}
              />
            )}

            {activeTab === 'plan' && (
              <PlanAndDataView
                templates={templates}
                exercises={exercises}
                exercisesMap={exercisesMap}
                logs={trainingLogs}
                activePlan={activePlan}
                onOpenPlanVolume={planVolumeReady ? openPlanVolume : undefined}
                plannedVolumeSubtitle={planVolumeSubtitle}
                userBodyweightKg={userBodyweightKg}
                openBlockSignal={openBlockSignal}
                onChooseLowSleep={!hasActiveWorkout ? () => { setChooseLowSleep(true); setActiveTab('training'); } : undefined}
                planProgressionDefaults={activePlan?.progressionDefaults}
                sourceTemplateKey={activePlan?.sourceTemplateKey}
                excludedExerciseIds={activeProfile?.excludedExerciseIds}
                excludedMovements={activeProfile?.excludedMovements}
                exercisePrefs={exercisePrefs}
                settings={settings}
                trainingReminders={trainingReminders}
                notificationAccess={notificationAccess}
                stone={stone}
                onSelectStone={PREVIEW_SANDBOX_ENABLED ? setStone : undefined}
                bodyForm={bodyForm}
                onChangeBodyForm={handleChangeBodyForm}
                devPrestigeTier={PREVIEW_SANDBOX_ENABLED ? devPrestigeTier : null}
                onChangeDevPrestigeTier={PREVIEW_SANDBOX_ENABLED ? setDevPrestigeTier : undefined}
                devVeinIntensity={PREVIEW_SANDBOX_ENABLED ? devVeinIntensity : 0.25}
                onChangeDevVeinIntensity={setDevVeinIntensity}
                devSurfaceRoughness={devSurfaceRoughness}
                onChangeDevSurfaceRoughness={setDevSurfaceRoughness}
                devSurfaceContrast={devSurfaceContrast}
                onChangeDevSurfaceContrast={setDevSurfaceContrast}
                onOpenOnboardingPreview={
                  PREVIEW_SANDBOX_ENABLED ? () => setOnboardingMode('preview') : undefined
                }
                onPlayPrestigeWave={
                  PREVIEW_SANDBOX_ENABLED
                    ? () => {
                        setActiveTab('progress');
                        setDevPrestigeWaveKey((k) => k + 1);
                      }
                    : undefined
                }
                onPlayOnboardingReveal={
                  PREVIEW_SANDBOX_ENABLED ? () => setDevRevealOpen(true) : undefined
                }
                onPlayTierUpgrade={
                  PREVIEW_SANDBOX_ENABLED
                    ? () => {
                        const target = devPrestigeTier !== null && devPrestigeTier >= 1 ? devPrestigeTier : 4;
                        const prev = Math.max(0, target - 1);
                        const labelsDe = ['Einsteiger', 'Durchschnitt', 'Fortgeschritten', 'Athletisch', 'Elite'];
                        const labelsEn = ['Beginner', 'Average', 'Intermediate', 'Athletic', 'Elite'];
                        const labels = settings.language === 'en' ? labelsEn : labelsDe;
                        setTierUpgradeAnim({
                          preview: true,
                          fromTier: prev,
                          toTier: target,
                          fromLabel: labels[prev],
                          toLabel: labels[target],
                        });
                      }
                    : undefined
                }
                demoMode={PREVIEW_SANDBOX_ENABLED ? devDemoMode : 'real'}
                onChangeDemoMode={PREVIEW_SANDBOX_ENABLED ? setDevDemoMode : undefined}
                previewBodyModel={previewBodyModel}
                onChangePreviewBodyModel={PREVIEW_SANDBOX_ENABLED ? setPreviewBodyModel : undefined}
                previewAtlasMode={previewAtlasMode}
                onChangePreviewAtlasMode={PREVIEW_SANDBOX_ENABLED ? setPreviewAtlasMode : undefined}
                previewLoadPreset={previewLoadPreset}
                healthPreviewMode={PREVIEW_SANDBOX_ENABLED ? healthPreviewMode : 'off'}
                onChangeHealthPreviewMode={PREVIEW_SANDBOX_ENABLED ? setHealthPreviewMode : undefined}
                onChangePreviewLoadPreset={PREVIEW_SANDBOX_ENABLED ? setPreviewLoadPreset : undefined}
                hasAnyPreviewOverride={hasAnyPreviewOverride}
                onResetPreview={PREVIEW_SANDBOX_ENABLED ? handleResetPreview : undefined}
                onOpenLook={() => setLookOpen(true)}
                onOpenOnboarding={() => setOnboardingMode('manual')}
              />
            )}
            </div>
            {showPlanVolume && plannedVolume && (
              <Suspense fallback={<div className="mx-auto max-w-md px-4 pt-safe">
                <button type="button" className="min-h-11 text-app-action" onClick={closePlanVolume}>{planVolumeLang === 'en' ? 'Back' : 'Zurück'}</button>
                <p role="status" className="text-ink-secondary">{planVolumeLang === 'en' ? 'Loading muscle distribution…' : 'Muskelverteilung lädt …'}</p>
              </div>}>
                <PlannedMuscleVolumeView data={plannedVolume} lang={planVolumeLang} female={selectedAtlasFemale}
                  profile={plannedVolume.planId} prestigeTier={planVolumePrestige}
                  veinIntensity={PREVIEW_SANDBOX_ENABLED ? devVeinIntensity : 0.25}
                  surfaceRoughness={PREVIEW_SANDBOX_ENABLED ? devSurfaceRoughness : 0.5}
                  surfaceContrast={PREVIEW_SANDBOX_ENABLED ? devSurfaceContrast : 1}
                  restTimerVisible={!!restTimer}
                  onBack={closePlanVolume} onAdjustPlan={adjustPlanFromVolume} />
              </Suspense>
            )}
          </>
        )}
      </div>

      {!showOnboarding && (
        <>
          <FloatingRestTimer
            timer={isPro ? restTimer : null}
            notificationAccess={notificationAccess}
            soundEnabled={settings.soundEnabled}
            soundVolume={settings.soundVolume ?? 0.45}
            compactBottom={isActiveWorkoutScreen || showPlanVolume}
            onAdjustSeconds={handleAdjustRestTimer}
            onDismiss={handleDismissTimer}
            onToggleSound={handleToggleSound}
          />

          {!isActiveWorkoutScreen && !showPlanVolume && (
            <BottomTabBar
              activeTab={activeTab}
              hasActiveWorkout={Boolean(activeWorkout)}
              onChange={handleTabChange}
            />
          )}
        </>
      )}

      <WorkoutSummaryModal
        summary={summary}
        female={female}
        stone={stone}
        exercises={exercisesMap}
        onClose={() => {
          const pendingTierUp = summary?.tierUp;
          setSummary(null);
          if (pendingTierUp) {
            setTierUpgradeAnim({
              profile: pendingTierUp.profile ?? 'local',
              fromTier: pendingTierUp.fromTierIndex ?? Math.max(0, pendingTierUp.tierIndex - 1),
              toTier: pendingTierUp.tierIndex,
              fromLabel: pendingTierUp.fromLabel,
              toLabel: pendingTierUp.toLabel,
            });
          }
        }}
      />

      <StoneThemeSheet
        open={lookOpen}
        stone={stone}
        onSelect={setStone}
        onClose={() => setLookOpen(false)}
      />

      {tierUpgradeAnim && (
        <TierUpgradeOverlay
          female={
            !tierUpgradeAnim.preview ? female : previewBodyModel === 'female'
              ? true
              : previewBodyModel === 'male'
                ? false
                : devDemoMode === 'female'
                  ? true
                  : devDemoMode === 'male'
                    ? false
                    : female
          }
          fromTier={tierUpgradeAnim.fromTier}
          toTier={tierUpgradeAnim.toTier}
          fromLabel={tierUpgradeAnim.fromLabel}
          toLabel={tierUpgradeAnim.toLabel}
          isEn={settings.language === 'en'}
          onDone={() => {
            if (tierUpgradeAnim.preview) {
              setTierUpgradeAnim(null);
              return;
            }
            const targetProfile = tierUpgradeAnim.profile ?? 'local';
            const storageKey = tierHighlightStorageKey(targetProfile);
            let existing = null;
            try {
              const raw = localStorage.getItem(storageKey);
              if (raw) existing = parseTierHighlight(JSON.parse(raw));
            } catch {
              /* ignore */
            }
            const payload = createTierHighlightRecord({
              fromTier: tierUpgradeAnim.fromTier,
              toTier: tierUpgradeAnim.toTier,
              now: Date.now(),
              existing,
            });
            if (payload) {
              const serialized = JSON.stringify(payload);
              try {
                localStorage.setItem(storageKey, serialized);
                void persistAppPreference(storageKey, serialized);
                window.dispatchEvent(
                  new CustomEvent('atlas-tier-highlight', {
                    detail: { profile: targetProfile, ...payload },
                  }),
                );
              } catch {
                /* ignore */
              }
            }
            setTierUpgradeAnim(null);
            setActiveTab('progress');
          }}
        />
      )}

      {PREVIEW_SANDBOX_ENABLED && devRevealOpen && (
        <OnboardingRevealOverlay
          female={
            previewBodyModel === 'female'
              ? true
              : previewBodyModel === 'male'
                ? false
                : devDemoMode === 'female'
                  ? true
                  : devDemoMode === 'male'
                    ? false
                    : female
          }
          isEn={settings.language === 'en'}
          onDone={() => setDevRevealOpen(false)}
        />
      )}
      </div>
    </WeightProvider>
    <OMUSProPaywall templates={templates} workouts={logs.length} />
    </TabContext.Provider>
    </I18nProvider>
  );
}

export function App() {
  return (
    <PrivacyGate>
      <ProProvider>
        <AuthProvider>
          <AppInner />
        </AuthProvider>
      </ProProvider>
    </PrivacyGate>
  );
}

export default App;
