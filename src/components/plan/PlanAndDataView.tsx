import {
  DEFAULT_PROGRESSION_STRATEGY,
  deriveTargetPercent1Rm,
  estimateReference1Rm,
  hasCustomWeightStep,
  isStrategyEligible,
  resolveProgressionConfig,
  sanitizeProgressionConfig,
} from '../../engine/progression';
import {
  getSwapRecommendations,
  sanitizeSlotAlternatives,
  searchSwapExercises,
} from '../../engine/exerciseSwap';
import { getHistoryForExercise } from '../../engine/exerciseHistory';
import {
  strategyDescription,
  strategyLabel,
  strategyShortLabel,
} from '../workout/progressionCopy';
import { hasAccess } from '../../engine/releaseAccess';
import { usePro } from '../../engine/storekit/ProProvider';
import { AppIconPicker } from '../ui/AppIconPicker';
import { OMUSProSettings, OMUSProDebug } from '../ui/OMUSProPaywall';
import { useTabValue } from '../../engine/navigation';
import { commitWorkoutCsv } from '../../db/csvImport';
import { HealthControl, PrivacySettings } from '../Privacy';
import { CsvReview } from '../CsvReview';
import { CLOUD_ACCOUNT_UI_ENABLED } from '../../config/releaseFlags';
import { toCanonicalWeight, toDisplayWeight } from '../../engine/weightUnits';
import { TrainingReminderSettings } from '../ui/TrainingReminderSettings';
import { NotificationSettingsRow } from '../ui/NotificationAccessCard';
import type { NotificationAccessController } from '../../engine/useNotificationAccess';
import type { TrainingReminderController } from '../../engine/useTrainingReminders';
import { SupplementRoutine } from '../ui/SupplementRoutine';
import { useSortableRows } from '../ui/useSortableRows';
import { MotionDisclosure } from '../ui/MotionDisclosure';
import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';
import { TrainingBlockSheet } from './TrainingBlockSheet';
import {
  blockPhaseLabel,
  closeBlockState,
  evaluateBlockStatus,
} from '../../engine/trainingBlock';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Download,
  FileSpreadsheet,
  Globe,
  GripVertical,
  Layers,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { markLocalStateDirty } from '../../cloud/syncEngine';
import { db } from '../../db/database';
import {
  deleteCustomExercise,
  inspectCustomExerciseUsage,
  mirrorScheduleStateToActivePlan,
  mirrorTemplateToActivePlan,
  updateActivePlanProgressionDefaults,
  type CustomExerciseUsage,
} from '../../db/planSync';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import {
  exportWorkoutsToCsv,
  parseWorkoutCsv,
  type CsvImportPreview,
} from '../../engine/csvTransfer';
import {
  computeIntervalTotalMinutes,
  formatCardioBrief,
  type PlannedCardioBlock,
} from '../../engine/cardio';
import { hapticNotification, haptics, setHapticsEnabled } from '../../engine/haptics';
import { playTimerChime, unlockAudio } from '../../engine/hardware';
import { toLocalDateKey } from '../../engine/schedule';
import {
  estimatePersonalWorkoutDuration,
  exportFullBackup,
  importFullBackup,
} from '../../engine/workoutActions';
import { formatDurationRange } from '../../engine/timeBudget';
import {
  inferExerciseEquipment,
  rankExercisesBySearch,
  MUSCLE_LABELS,
  type AppSettings,
  type EquipmentCategory,
  type Exercise,
  type ExercisePreference,
  type MuscleGroup,
  type PlanProgressionDefaults,
  type ProgressionConfig,
  type ProgressionStrategy,
  type TemplateSlot,
  type TrainingPlan,
  type WeightUnit,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import { CardioPickerSheet, type CardioSavePayload } from '../workout/CardioSheet';
import { ModalSheet } from '../ui/ModalSheet';
import { MotionDetails } from '../ui/MotionDetails';
import {
  STONE_LABELS,
  STONE_LABELS_EN,
  STONE_ORDER,
  StoneLookRow,
  type StoneTheme,
} from '../ui/StoneAppBackground';
import { CloudAccountSection } from './CloudAccountSection';
import { PreferredFreeDaysPicker } from '../ui/PreferredFreeDaysPicker';
import type { DemoProfileKind } from '../progress/demoProfiles';
import {
  PREVIEW_SANDBOX_ENABLED,
  type PreviewAtlasMode,
  type PreviewBodyModel,
  type PreviewLoadPreset,
  type PreviewHealthMode,
} from '../../config/previewFlags';
import {
  getMuscleLabel,
  localizeExerciseName,
  localizeTemplateText,
  useI18n,
  type AppLanguage,
} from '../../i18n';

interface PlanAndDataViewProps {
  templates: WorkoutTemplate[];
  exercises: Exercise[];
  exercisesMap: Map<string, Exercise>;
  logs?: WorkoutLog[];
  activePlan?: TrainingPlan | null;
  onOpenPlanVolume?: () => void;
  plannedVolumeSubtitle?: string;
  userBodyweightKg?: number;
  openBlockSignal?: number;
  onChooseLowSleep?: () => void;
  planProgressionDefaults?: PlanProgressionDefaults;
  sourceTemplateKey?: TrainingPlan['sourceTemplateKey'];
  excludedExerciseIds?: string[];
  excludedMovements?: string[];
  exercisePrefs?: ExercisePreference[];
  settings: AppSettings;
  trainingReminders?: TrainingReminderController;
  notificationAccess?: NotificationAccessController;
  stone: StoneTheme;
  onSelectStone?: (stone: StoneTheme) => void;
  bodyForm?: 'male' | 'female' | 'neutral';
  onChangeBodyForm?: (form: 'male' | 'female' | 'neutral') => void;
  devPrestigeTier?: number | null;
  onChangeDevPrestigeTier?: (tier: number | null) => void;
  devVeinIntensity?: number;
  onChangeDevVeinIntensity?: (value: number) => void;
  devSurfaceRoughness?: number;
  onChangeDevSurfaceRoughness?: (value: number) => void;
  devSurfaceContrast?: number;
  onChangeDevSurfaceContrast?: (value: number) => void;
  onOpenOnboardingPreview?: () => void;
  onPlayPrestigeWave?: () => void;
  onPlayOnboardingReveal?: () => void;
  onPlayTierUpgrade?: () => void;
  demoMode?: DemoProfileKind;
  onChangeDemoMode?: (mode: DemoProfileKind) => void;
  previewBodyModel?: PreviewBodyModel;
  onChangePreviewBodyModel?: (model: PreviewBodyModel) => void;
  previewAtlasMode?: PreviewAtlasMode;
  onChangePreviewAtlasMode?: (mode: PreviewAtlasMode) => void;
  previewLoadPreset?: PreviewLoadPreset;
  healthPreviewMode?: PreviewHealthMode;
  onChangeHealthPreviewMode?: (mode: PreviewHealthMode) => void;
  onChangePreviewLoadPreset?: (preset: PreviewLoadPreset) => void;
  hasAnyPreviewOverride?: boolean;
  onResetPreview?: () => void;
  onOpenLook?: () => void;
  onOpenOnboarding?: () => void;
}

const STEP_OPTIONS = [1, 1.25, 2, 2.5, 5];
const BODY_FORM_ORDER: Array<'male' | 'female' | 'neutral'> = ['male', 'female', 'neutral'];
const DEMO_MODE_ORDER: DemoProfileKind[] = ['real', 'male', 'female'];

export const PlanAndDataView: React.FC<PlanAndDataViewProps> = ({
  templates,
  exercises,
  exercisesMap,
  logs = [],
  activePlan,
  onOpenPlanVolume,
  plannedVolumeSubtitle,
  userBodyweightKg = 80,
  openBlockSignal = 0,
  onChooseLowSleep,
  planProgressionDefaults,
  sourceTemplateKey,
  excludedExerciseIds,
  excludedMovements,
  exercisePrefs,
  settings,
  trainingReminders,
  notificationAccess,
  stone,
  onSelectStone,
  bodyForm = 'neutral',
  onChangeBodyForm,
  devPrestigeTier = null,
  onChangeDevPrestigeTier,
  devVeinIntensity = 0.25,
  onChangeDevVeinIntensity,
  devSurfaceRoughness = 0.5,
  onChangeDevSurfaceRoughness,
  devSurfaceContrast = 1.0,
  onChangeDevSurfaceContrast,
  onOpenOnboardingPreview,
  onPlayPrestigeWave,
  onPlayOnboardingReveal,
  onPlayTierUpgrade,
  demoMode = 'real',
  onChangeDemoMode,
  previewBodyModel = 'auto',
  onChangePreviewBodyModel,
  previewAtlasMode = 'auto',
  onChangePreviewAtlasMode,
  previewLoadPreset = 'auto',
  healthPreviewMode = 'off',
  onChangeHealthPreviewMode,
  onChangePreviewLoadPreset,
  hasAnyPreviewOverride = false,
  onResetPreview,
  onOpenLook,
  onOpenOnboarding,
}) => {
  const { m, language, massUnit, weightText: formatWeight } = useI18n();
  const [devSheetOpen, setDevSheetOpen] = useState(false);
  const devTapTimesRef = useRef<number[]>([]);

  const handleVersionTap = () => {
    if (import.meta.env.VITE_ENABLE_SANDBOX !== 'true') return;
    const now = Date.now();
    const recent = [...devTapTimesRef.current.filter((t) => now - t <= 3000), now];
    devTapTimesRef.current = recent;
    if (recent.length >= 5) {
      devTapTimesRef.current = [];
      setDevSheetOpen(true);
    }
  };
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.order - b.order),
    [templates],
  );

  const [expandedId, setExpandedId] = useTabValue<string>('expandedId', 'torso_a');
  const [editingSlot, setEditingSlot] = useState<{
    template: WorkoutTemplate;
    slot: TemplateSlot;
  } | null>(null);
  const [slotDraft, setSlotDraft] = useState<{
    targetSets: number;
    minReps: number;
    maxReps: number;
    restSeconds: number;
    customWeightStep?: boolean;
    stepKg: number;
    primaryExerciseId: string;
    alternativeExerciseIds: string[];
    progressionMode: 'inherit' | ProgressionStrategy;
    targetRirMode: 'inherit' | 'none' | number;
    targetPercent1RmInput: string;
    reference1RmInput: string;
  } | null>(null);
  const [slotProgOpen, setSlotProgOpen] = useState(false);
  const [slotAltsOpen, setSlotAltsOpen] = useState(false);
  const [slotAltSearch, setSlotAltSearch] = useState('');
  const [planProgOpen, setPlanProgOpen] = useState(false);
  const [blockSheetOpen, setBlockSheetOpen] = useState(false);
  const lastConsumedBlockSignal = useRef(0);

  const blockEvaluation = useMemo(() => {
    if (!activePlan?.activeBlock || activePlan.activeBlock.status !== 'active') return null;
    return evaluateBlockStatus({
      plan: activePlan,
      logs,
      exercises,
      exercisesMap,
      excludedExerciseIds,
      excludedMovements,
      exercisePrefs,
      userBodyweightKg,
      lang: language,
    });
  }, [
    activePlan,
    logs,
    exercises,
    exercisesMap,
    excludedExerciseIds,
    excludedMovements,
    exercisePrefs,
    userBodyweightKg,
    language,
  ]);
  const [planProgDraft, setPlanProgDraft] = useState<{
    strategy: Exclude<ProgressionStrategy, 'percent_1rm'>;
    targetRir: number | null;
  }>({ strategy: DEFAULT_PROGRESSION_STRATEGY, targetRir: null });

  const [exerciseHubOpen, setExerciseHubOpen] = useState(false);
  const [exerciseHubTab, setExerciseHubTab] = useTabValue<'catalog' | 'custom'>('exerciseHubTab', 'catalog');
  const [exerciseHubLockedTplId, setExerciseHubLockedTplId] = useState<string | null>(null);
  const [newExName, setNewExName] = useState('');
  const [newExMuscle, setNewExMuscle] = useState<MuscleGroup>('chest_upper');
  const [newExEquipment, setNewExEquipment] = useState<EquipmentCategory>('machine');
  const [newExUnit, setNewExUnit] = useState<WeightUnit>('total');
  const [newExStep, setNewExStep] = useState<number>(2.5);
  const [newExUnilateral, setNewExUnilateral] = useState(false);
  const [newExTimeBased, setNewExTimeBased] = useState(false);
  const [newExSecondary, setNewExSecondary] = useState<MuscleGroup[]>([]);
  const [newExMoreOpen, setNewExMoreOpen] = useState(false);
  const [newExTargetTplId, setNewExTargetTplId] = useState<string>('');
  const [addSlotQuery, setAddSlotQuery] = useState('');
  const [addSlotEquipFilter, setAddSlotEquipFilter] = useTabValue<'all' | EquipmentCategory>('addSlotEquipFilter', 'all');
  const [pendingDeleteCustom, setPendingDeleteCustom] = useState<{
    ex: Exercise;
    usage: CustomExerciseUsage;
  } | null>(null);
  const [deletingCustomId, setDeletingCustomId] = useState<string | null>(null);
  const [pickerNotice, setPickerNotice] = useState<string | null>(null);

  const openExerciseHub = (opts?: {
    lockedTemplateId?: string | null;
    defaultTab?: 'catalog' | 'custom';
  }) => {
    const lockedId = opts?.lockedTemplateId ?? null;
    const fallbackTplId =
      lockedId ??
      (sortedTemplates.some((t) => t.id === expandedId)
        ? expandedId
        : sortedTemplates[0]?.id ?? '');
    setExerciseHubLockedTplId(lockedId);
    setNewExTargetTplId(fallbackTplId);
    setExerciseHubTab(opts?.defaultTab ?? 'catalog');
    setAddSlotQuery('');
    setAddSlotEquipFilter('all');
    setPendingDeleteCustom(null);
    setPickerNotice(null);
    setExerciseHubOpen(true);
  };

  const selectNewExEquipment = (eq: EquipmentCategory) => {
    haptics.selection();
    setNewExEquipment(eq);
    if (eq === 'dumbbell') {
      setNewExUnit('per_hand');
      setNewExStep(2);
    } else if (eq === 'bodyweight') {
      setNewExUnit('bodyweight_plus');
      setNewExStep(2.5);
    } else {
      setNewExUnit('total');
      setNewExStep(2.5);
    }
  };

  const toggleNewExSecondary = (muscle: MuscleGroup) => {
    if (muscle === newExMuscle) return;
    haptics.selection();
    setNewExSecondary((prev) => {
      if (prev.includes(muscle)) return prev.filter((m) => m !== muscle);
      if (prev.length >= 3) return [...prev.slice(1), muscle];
      return [...prev, muscle];
    });
  };

  const closeExerciseHub = () => {
    setExerciseHubOpen(false);
    setExerciseHubLockedTplId(null);
    setAddSlotQuery('');
    setAddSlotEquipFilter('all');
    setPendingDeleteCustom(null);
    setPickerNotice(null);
    setNewExMoreOpen(false);
  };

  const startDeleteCustomExercise = async (ex: Exercise) => {
    if (!ex.isCustom) return;
    haptics.selection();
    setPickerNotice(null);
    const usage = await inspectCustomExerciseUsage(ex.id);
    setPendingDeleteCustom({ ex, usage });
  };

  const confirmDeleteCustomExercise = async () => {
    if (!pendingDeleteCustom || deletingCustomId) return;
    const { ex } = pendingDeleteCustom;
    setDeletingCustomId(ex.id);
    try {
      const res = await deleteCustomExercise(ex.id);
      if (res.deleted) {
        markLocalStateDirty();
        hapticNotification('warning');
        setPendingDeleteCustom(null);
        setPickerNotice(
          language === 'en'
            ? `Removed “${ex.name}”.`
            : `„${ex.name}“ entfernt.`,
        );
      } else if (res.blockedByTemplateCode) {
        setPickerNotice(
          language === 'en'
            ? `Only exercise in ${localizeTemplateText(res.blockedByTemplateCode, language)} — replace there first.`
            : `Einzige Übung in ${localizeTemplateText(res.blockedByTemplateCode, language)} – dort zuerst ersetzen.`,
        );
        setPendingDeleteCustom(null);
      }
    } finally {
      setDeletingCustomId(null);
    }
  };
  const [cardioSheet, setCardioSheet] = useState<{
    template: WorkoutTemplate;
    editingBlock?: PlannedCardioBlock;
  } | null>(null);

  const saveCardioBlockForTemplate = async (
    template: WorkoutTemplate,
    payload: CardioSavePayload,
    editingId?: string,
  ) => {
    const newBlock: PlannedCardioBlock = {
      id: editingId ?? `cb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      machineId: payload.machineId,
      mode: payload.mode,
      targetMinutes: payload.durationMinutes,
      effort: payload.effort,
      intervals: payload.intervals ? { ...payload.intervals } : undefined,
    };
    const existing = template.cardioBlocks ?? [];
    const nextBlocks = editingId
      ? existing.map((b) => (b.id === editingId ? newBlock : b))
      : [...existing, newBlock];
    const updatedTpl: WorkoutTemplate = {
      ...template,
      cardioBlocks: nextBlocks,
    };
    await db.transaction('rw', [db.templates, db.profiles, db.plans, db.settings], async () => {
      await db.templates.put(updatedTpl);
      await mirrorTemplateToActivePlan(updatedTpl);
    });
    markLocalStateDirty();
  };

  const removeCardioBlockForTemplate = async (template: WorkoutTemplate, blockId: string) => {
    const nextBlocks = (template.cardioBlocks ?? []).filter((b) => b.id !== blockId);
    const updatedTpl: WorkoutTemplate = {
      ...template,
      cardioBlocks: nextBlocks.length > 0 ? nextBlocks : undefined,
    };
    await db.transaction('rw', [db.templates, db.profiles, db.plans, db.settings], async () => {
      await db.templates.put(updatedTpl);
      await mirrorTemplateToActivePlan(updatedTpl);
    });
    markLocalStateDirty();
  };

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvRaw, setCsvRaw] = useState('');
  const [csvUnit, setCsvUnit] = useState<'kg' | 'lbs'>();
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const [csvOverrides, setCsvOverrides] = useState<Record<string, string | null>>({});
  const [csvImporting, setCsvImporting] = useState(false);
  const pro = usePro();
  const [requestedSection, setSection] = useTabValue<'plan' | 'settings'>('section', 'plan');
  const section = hasAccess(pro.isPro, 'plans') ? requestedSection : 'settings';
  const sortable = useSortableRows();

  useEffect(() => {
    if (openBlockSignal > 0 && openBlockSignal !== lastConsumedBlockSignal.current) {
      lastConsumedBlockSignal.current = openBlockSignal;
      setSection('plan');
      setBlockSheetOpen(true);
    }
  }, [openBlockSignal, setSection]);

  const openPlanProgressionSheet = () => {
    const curStrategy =
      planProgressionDefaults?.strategy && planProgressionDefaults.strategy !== 'percent_1rm'
        ? planProgressionDefaults.strategy
        : DEFAULT_PROGRESSION_STRATEGY;
    setPlanProgDraft({
      strategy: curStrategy,
      targetRir:
        typeof planProgressionDefaults?.targetRir === 'number'
          ? planProgressionDefaults.targetRir
          : null,
    });
    setPlanProgOpen(true);
  };

  const savePlanProgression = async (resetToDefault = false) => {
    const nextDefaults: PlanProgressionDefaults | undefined = resetToDefault
      ? undefined
      : planProgDraft.strategy === DEFAULT_PROGRESSION_STRATEGY &&
          planProgDraft.targetRir === null
        ? undefined
        : {
            ...(planProgDraft.strategy !== DEFAULT_PROGRESSION_STRATEGY
              ? { strategy: planProgDraft.strategy }
              : {}),
            ...(planProgDraft.targetRir !== null
              ? { targetRir: planProgDraft.targetRir }
              : {}),
          };
    await updateActivePlanProgressionDefaults(nextDefaults);
    markLocalStateDirty();
    haptics.stoneClick();
    setPlanProgOpen(false);
  };

  const openSlotEditor = (template: WorkoutTemplate, slot: TemplateSlot) => {
    const ex = exercisesMap.get(slot.primaryExerciseId);
    const prog = sanitizeProgressionConfig(slot.progression);
    setEditingSlot({ template, slot });
    setSlotProgOpen(false);
    setSlotAltsOpen(false);
    setSlotAltSearch('');
    setSlotDraft({
      targetSets: slot.targetSets,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      restSeconds: slot.restSeconds,
      customWeightStep: ex && hasCustomWeightStep(ex),
      stepKg: ex?.stepKg ?? 2.5,
      primaryExerciseId: slot.primaryExerciseId,
      alternativeExerciseIds: sanitizeSlotAlternatives(
        slot.primaryExerciseId,
        slot.alternativeExerciseIds,
        exercisesMap,
      ),
      progressionMode: prog?.strategy ?? 'inherit',
      targetRirMode:
        prog && 'targetRir' in prog && prog.targetRir !== undefined
          ? prog.targetRir === null
            ? 'none'
            : prog.targetRir
          : 'inherit',
      targetPercent1RmInput:
        prog?.targetPercent1Rm !== undefined ? String(prog.targetPercent1Rm) : '',
      reference1RmInput:
        prog?.reference1RmKg !== undefined
          ? String(Math.round(toDisplayWeight(prog.reference1RmKg, massUnit) * 10) / 10)
          : '',
    });
  };

  const saveSlotEdit = async () => {
    if (!editingSlot || !slotDraft) return;
    const { template, slot } = editingSlot;
    const ex = exercisesMap.get(slotDraft.primaryExerciseId);
    const effectiveStrategy =
      slotDraft.progressionMode === 'inherit'
        ? planProgressionDefaults?.strategy ?? DEFAULT_PROGRESSION_STRATEGY
        : slotDraft.progressionMode;
    const parsedPct = Number(slotDraft.targetPercent1RmInput.replace(',', '.'));
    const parsedRefDisplay = Number(slotDraft.reference1RmInput.replace(',', '.'));
    const rawSlotProgression: ProgressionConfig = {};
    if (slotDraft.progressionMode !== 'inherit') {
      rawSlotProgression.strategy = slotDraft.progressionMode;
    }
    if (slotDraft.targetRirMode === 'none') {
      if (typeof planProgressionDefaults?.targetRir === 'number') {
        rawSlotProgression.targetRir = null;
      }
    } else if (typeof slotDraft.targetRirMode === 'number') {
      rawSlotProgression.targetRir = slotDraft.targetRirMode;
    }
    if (effectiveStrategy === 'percent_1rm' && (!ex || isStrategyEligible('percent_1rm', ex))) {
      if (slotDraft.targetPercent1RmInput.trim() && Number.isFinite(parsedPct) && parsedPct > 0) {
        rawSlotProgression.targetPercent1Rm = parsedPct;
      }
      if (
        slotDraft.reference1RmInput.trim() &&
        Number.isFinite(parsedRefDisplay) &&
        parsedRefDisplay > 0
      ) {
        rawSlotProgression.reference1RmKg = toCanonicalWeight(parsedRefDisplay, massUnit);
      }
    }
    const cleanProgression = sanitizeProgressionConfig(rawSlotProgression);

    const cleanAlternatives = sanitizeSlotAlternatives(
      slotDraft.primaryExerciseId,
      slotDraft.alternativeExerciseIds,
      exercisesMap,
    );

    const updatedSlots = template.slots.map((s) =>
      s.slotId === slot.slotId
        ? {
            ...s,
            primaryExerciseId: slotDraft.primaryExerciseId,
            alternativeExerciseIds: cleanAlternatives,
            targetSets: Math.max(1, Math.min(8, slotDraft.targetSets)),
            minReps: Math.max(1, slotDraft.minReps),
            maxReps: Math.max(slotDraft.minReps, slotDraft.maxReps),
            restSeconds: Math.max(30, slotDraft.restSeconds),
            progression: cleanProgression,
          }
        : s,
    );

    const updatedTpl: WorkoutTemplate = { ...template, slots: updatedSlots };
    await db.transaction(
      'rw',
      [db.templates, db.exercises, db.exercisePrefs, db.settings, db.profiles, db.plans],
      async () => {
        await db.templates.put(updatedTpl);
        await mirrorTemplateToActivePlan(updatedTpl);
        if (ex && (ex.stepKg !== slotDraft.stepKg || hasCustomWeightStep(ex) !== !!slotDraft.customWeightStep)) {
          await db.exercises.put({ ...ex, customWeightStep: slotDraft.customWeightStep, stepKg: slotDraft.stepKg });
          const profileId =
            (await db.settings.get('app'))?.activeProfileId ??
            (await db.profiles.toCollection().first())?.id;
          if (profileId) {
            const prevPref = await db.exercisePrefs.get([profileId, ex.id]);
            await db.exercisePrefs.put({
              ...prevPref,
              profileId,
              exerciseId: ex.id,
              setup: prevPref?.setup ?? ex.setup ?? {},
              stepKgOverride: slotDraft.customWeightStep ? slotDraft.stepKg : null,
              updatedAt: Date.now(),
            });
          }
        }
      },
    );

    haptics.stoneClick();
    setEditingSlot(null);
    setSlotDraft(null);
    setSlotProgOpen(false);
    setSlotAltsOpen(false);
    setSlotAltSearch('');
    markLocalStateDirty();
  };

  const removeSlotFromTemplate = async () => {
    if (!editingSlot) return;
    const { template, slot } = editingSlot;
    if (template.slots.length <= 1) return;
    const updatedTpl: WorkoutTemplate = {
      ...template,
      slots: template.slots.filter((s) => s.slotId !== slot.slotId),
    };
    await db.transaction(
      'rw',
      [db.templates, db.settings, db.profiles, db.plans],
      async () => {
        await db.templates.put(updatedTpl);
        await mirrorTemplateToActivePlan(updatedTpl);
      },
    );
    markLocalStateDirty();
    setEditingSlot(null);
    setSlotDraft(null);
  };

  const appendExerciseToTemplate = async (
    template: WorkoutTemplate,
    exerciseId: string,
  ) => {
    const isTimed = Boolean(exercisesMap.get(exerciseId)?.isTimeBased);
    const newSlot: TemplateSlot = {
      slotId: `slot_${exerciseId}_${Date.now()}`,
      primaryExerciseId: exerciseId,
      alternativeExerciseIds: [],
      targetSets: 3,
      minReps: isTimed ? 30 : 8,
      maxReps: isTimed ? 60 : 12,
      restSeconds: isTimed ? 60 : 90,
    };
    const updatedTpl: WorkoutTemplate = {
      ...template,
      slots: [...template.slots, newSlot],
    };
    await db.transaction(
      'rw',
      [db.templates, db.settings, db.profiles, db.plans],
      async () => {
        await db.templates.put(updatedTpl);
        await mirrorTemplateToActivePlan(updatedTpl);
      },
    );
    markLocalStateDirty();
    setExpandedId(template.id);
    closeExerciseHub();
  };

  const reorderSlot = async (
    template: WorkoutTemplate,
    fromIndex: number,
    toIndex: number,
  ) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= template.slots.length ||
      toIndex >= template.slots.length
    ) {
      return;
    }
    let didChange = false;
    await db.transaction(
      'rw',
      [db.templates, db.settings, db.profiles, db.plans],
      async () => {
        const current = await db.templates.get(template.id);
        if (!current) return;
        const copy = [...current.slots];
        const from = copy.findIndex(
          (slot) => slot.slotId === template.slots[fromIndex].slotId,
        );
        const to = copy.findIndex(
          (slot) => slot.slotId === template.slots[toIndex].slotId,
        );
        if (from < 0 || to < 0 || from === to) return;
        const [removed] = copy.splice(from, 1);
        copy.splice(to, 0, removed);
        const updatedTpl: WorkoutTemplate = { ...current, slots: copy };
        await db.templates.put(updatedTpl);
        await mirrorTemplateToActivePlan(updatedTpl);
        didChange = true;
      },
    );
    if (didChange) {
      markLocalStateDirty();
    }
  };

  const createCustomExercise = async () => {
    const trimmed = newExName.trim().slice(0, 72);
    if (!trimmed) return;
    const id = `custom_${Date.now()}`;
    const targetTpl = newExTargetTplId
      ? sortedTemplates.find((t) => t.id === newExTargetTplId)
      : undefined;

    const cleanSecondary = newExSecondary.filter((m) => m !== newExMuscle).slice(0, 3);

    await db.transaction(
      'rw',
      [db.exercises, db.templates, db.settings, db.profiles, db.plans],
      async () => {
        await db.exercises.put({
          id,
          name: trimmed,
          primaryMuscle: newExMuscle,
          secondaryMuscles: cleanSecondary,
          equipment: newExEquipment,
          weightUnit: newExUnit,
          isUnilateral: newExUnilateral,
          stepKg: newExStep,
          bodyweightFactor: newExUnit === 'bodyweight_plus' ? 0.65 : undefined,
          isTimeBased: newExTimeBased || undefined,
          cues: [],
          setup: {},
          isCustom: true,
        });

        if (targetTpl) {
          const newSlot: TemplateSlot = {
            slotId: `slot_${id}_${Date.now()}`,
            primaryExerciseId: id,
            alternativeExerciseIds: [],
            targetSets: 3,
            minReps: newExTimeBased ? 30 : 8,
            maxReps: newExTimeBased ? 60 : 12,
            restSeconds: newExTimeBased ? 60 : 90,
          };
          const updatedTpl: WorkoutTemplate = {
            ...targetTpl,
            slots: [...targetTpl.slots, newSlot],
          };
          await db.templates.put(updatedTpl);
          await mirrorTemplateToActivePlan(updatedTpl);
        }
      },
    );

    markLocalStateDirty();
    if (targetTpl) setExpandedId(targetTpl.id);
    setNewExName('');
    setNewExEquipment('machine');
    setNewExUnit('total');
    setNewExStep(2.5);
    setNewExUnilateral(false);
    setNewExTimeBased(false);
    setNewExSecondary([]);
    setNewExMoreOpen(false);
    closeExerciseHub();
    setStatusMessage(
      targetTpl
        ? language === 'en'
          ? `Saved “${trimmed}” & added to ${localizeTemplateText(targetTpl.code, language)}.`
          : `Übung „${trimmed}“ angelegt & zu ${localizeTemplateText(targetTpl.code, language)} hinzugefügt.`
        : language === 'en'
          ? `Saved “${trimmed}” to catalog.`
          : `Übung „${trimmed}“ im Katalog gespeichert.`,
    );
  };

  const handleBackupExport = async () => {
    try {
      await exportFullBackup();
      setStatusMessage(
        language === 'en' ? 'Backup exported.' : 'Backup erfolgreich exportiert.',
      );
    } catch {
      setStatusMessage(
        language === 'en' ? 'Backup export failed.' : 'Backup-Export fehlgeschlagen.',
      );
    }
  };

  const handleBackupImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!pro.isPro) return pro.openPaywall();
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importFullBackup(text);
      setStatusMessage(
        language === 'en' ? 'Backup restored.' : 'Backup vollständig wiederhergestellt.',
      );
    } catch {
      setStatusMessage(
        language === 'en'
          ? 'Invalid backup file.'
          : 'Ungültige Backup-Datei.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleCsvExport = async () => {
    try {
      const allLogs = await db.workoutLogs.toArray();
      const activeProfile = settings.activeProfileId;
      const scopedLogs = activeProfile
        ? allLogs.filter((l) => !l.profileId || l.profileId === activeProfile)
        : allLogs;
      if (scopedLogs.length === 0) {
        setStatusMessage(
          language === 'en'
            ? 'No workouts logged yet to export.'
            : 'Noch keine Trainings zum Exportieren vorhanden.',
        );
        return;
      }
      const csv = exportWorkoutsToCsv(scopedLogs);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `training-workouts-${toLocalDateKey(new Date())}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMessage(
        language === 'en'
          ? `Exported ${scopedLogs.length} workouts as CSV.`
          : `${scopedLogs.length} Trainings als CSV exportiert.`,
      );
    } catch {
      setStatusMessage(
        language === 'en' ? 'CSV export failed.' : 'CSV-Export fehlgeschlagen.',
      );
    }
  };

  const handleCsvFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const existingLogs = await db.workoutLogs.toArray();
      const preview = parseWorkoutCsv(text, exercises, existingLogs, { includeWarmups: true });
      if (preview.format === 'unknown' || preview.workouts.length === 0) {
        setStatusMessage(
            (language === 'en'
              ? 'Could not read workouts from this CSV file.'
              : 'Keine Trainings in dieser CSV-Datei erkannt.'),
        );
        return;
      }
      setCsvUnit(undefined);
      setCsvRaw(text);
      const initialOverrides: Record<string, string | null> = Object.create(null);
      for (const item of preview.mappings) {
        initialOverrides[item.sourceName] = item.matchedExerciseId;
      }
      setCsvOverrides(initialOverrides);
      setCsvPreview(preview);
    } catch {
      setStatusMessage(
        language === 'en'
          ? 'Could not read CSV file.'
          : 'CSV-Datei konnte nicht gelesen werden.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmCsvImport = async () => {
    if (!pro.isPro) return pro.openPaywall();
    if (!csvPreview || csvImporting || (csvPreview.requiresUnit && !csvUnit)) return;
    setCsvImporting(true);
    try {
      const newLogs = await commitWorkoutCsv(csvRaw, csvOverrides, csvUnit);
      if (newLogs.length) markLocalStateDirty();
      const totalSets = newLogs.reduce((acc, l) => acc + l.totalSets, 0);
      setCsvRaw('');
      setCsvPreview(null);
      setCsvOverrides({});
      setStatusMessage(
        language === 'en'
          ? `Imported ${newLogs.length} workouts (${totalSets} sets).`
          : `${newLogs.length} Trainings (${totalSets} Sätze) importiert.`,
      );
    } catch {
      setStatusMessage(
        language === 'en' ? 'CSV import failed.' : 'CSV-Import fehlgeschlagen.',
      );
    } finally {
      setCsvImporting(false);
    }
  };

  const handleResetPlanOnly = async () => {
    if (!pro.isPro) return pro.openPaywall();
    const nowMs = Date.now();
    await db.transaction(
      'rw',
      [db.templates, db.exercises, db.settings, db.profiles, db.plans],
      async () => {
        if (activePlan?.activeBlock && activePlan.activeBlock.status === 'active') {
          const current = await db.plans.get(activePlan.id);
          if (current?.activeBlock && current.activeBlock.status === 'active') {
            const closed = closeBlockState({
              block: current.activeBlock,
              reason: 'plan_reset',
              planRevision: current.revision || 1,
              units: current.units,
              progressionDefaults: current.progressionDefaults,
              nowMs,
              lang: language,
            });
            await db.plans.put({
              ...current,
              activeBlock: undefined,
              blockHistory: [...(current.blockHistory ?? []), closed],
              updatedAt: nowMs,
            });
          }
        }
        await db.exercises.bulkPut(SEED_EXERCISES);
        await db.templates.bulkPut(SEED_TEMPLATES);
        for (const seedTpl of SEED_TEMPLATES) {
          await mirrorTemplateToActivePlan(seedTpl);
        }
      },
    );
    markLocalStateDirty();
    setResetConfirmOpen(false);
    setStatusMessage(
      language === 'en'
        ? 'Default plan restored.'
        : 'Standardplan wiederhergestellt.',
    );
  };

  return (
    <div className="app-tab-page mx-auto max-w-md px-4 pt-safe pb-28 space-y-4">
      <header data-motion-header className="pt-1 flex items-end justify-between cascade-1">
        <div>
          <p className="text-[13px] font-medium text-ink-secondary">
            {m.settings.planSubtitle}
          </p>
          <h1 className="text-[34px] font-bold tracking-tight text-white leading-tight">
            {m.settings.planTitle}
          </h1>
        </div>
      </header>

      {/* Ruhiges Segmented Control: Plan | Einstellungen */}
      <SlidingSegmentedControl
        index={section === 'settings' ? 1 : 0}
        count={2}
        label="Bereich"
        role="tablist"
        className="relative grid grid-cols-2 rounded-full border border-white/[0.09] bg-white/[0.04] p-1 cascade-2"
        pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/2)] rounded-full segment-pill-inset"
        pillStyle={{ backgroundColor: 'var(--app-action)' }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={section === 'plan'}
          onClick={() => pro.isPro ? setSection('plan') : pro.openPaywall()}
          className="relative z-10 min-h-11 rounded-full text-[13px] font-semibold transition-colors"
          style={{ color: section === 'plan' ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)' }}
        >
          {m.tabs.plan}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'settings'}
          onClick={() => setSection('settings')}
          className="relative z-10 min-h-11 rounded-full text-[13px] font-semibold transition-colors"
          style={{ color: section === 'settings' ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)' }}
        >
          {m.settings.settingsTab}
        </button>
      </SlidingSegmentedControl>

      {statusMessage && (
        <div className="rounded-2xl bg-app-action/15 px-4 py-3 text-[13px] text-white flex items-center justify-between">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-[12px] font-semibold text-app-action ml-2"
          >
            OK
          </button>
        </div>
      )}

      {/* ——— PLAN ——— */}
      {section === 'plan' && (
      <>
      {onOpenPlanVolume && (
        <button type="button" onClick={onOpenPlanVolume}
          className="apple-surface w-full min-h-11 rounded-[24px] py-3 px-4 flex items-center justify-between gap-3 text-left active:bg-white/[0.05]">
          <span>
            <span className="block text-[15px] font-semibold text-white">{language === 'en' ? 'Muscle distribution' : 'Muskelverteilung'}</span>
            {plannedVolumeSubtitle && <span className="block mt-0.5 text-[12px] text-ink-secondary">{plannedVolumeSubtitle}</span>}
          </span>
          <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" aria-hidden="true" />
        </button>
      )}
      <div className="flex items-center justify-between gap-3 px-1 pt-1 cascade-2">
        <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-white/80">
          {language === 'en' ? 'Your workouts' : 'Deine Einheiten'}
        </h2>
        <button
          type="button"
          onClick={() => openExerciseHub({ lockedTemplateId: null, defaultTab: 'catalog' })}
          className="rounded-full bg-white/[0.08] border border-white/[0.1] px-3.5 py-1.5 text-[12.5px] font-semibold text-white inline-flex items-center gap-1 active:bg-white/[0.14] transition-colors shrink-0"
        >
          <Plus className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
          {language === 'en' ? 'Exercise' : 'Übung'}
        </button>
      </div>

      {/* Apple Inset-Grouped Plan Accordion */}
      <section className="space-y-2.5 cascade-2">
        {sortedTemplates.map((tpl) => {
          const isOpen = expandedId === tpl.id;
          return (
            <div
              key={tpl.id}
              className="apple-surface rounded-[24px] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? '' : tpl.id)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:bg-white/[0.03]"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[16px] font-bold text-white leading-snug">
                    {localizeTemplateText(tpl.code, language)}
                  </p>
                  {tpl.title && tpl.title.trim() !== tpl.code.trim() && (
                    <p className="text-[13px] text-ink-secondary leading-snug">
                      {localizeTemplateText(tpl.title, language)}
                    </p>
                  )}
                  <p className="text-[12px] text-ink-tertiary tabular-nums whitespace-nowrap pt-0.5">
                    {tpl.slots.length} {m.common.exercises}
                    {tpl.cardioBlocks?.length
                      ? ` · ${tpl.cardioBlocks.reduce(
                          (s, b) =>
                            s +
                            (b.mode === 'intervals' && b.intervals
                              ? computeIntervalTotalMinutes(b.intervals)
                              : b.targetMinutes),
                          0,
                        )} ${m.common.minShort} Cardio`
                      : ''}{' '}
                    ·{' '}
                    {(() => {
                      const est = estimatePersonalWorkoutDuration({
                        template: tpl,
                        sessionMode: 'normal',
                        exercisesMap,
                        logs,
                        templates,
                        profileId: settings.activeProfileId,
                      });
                      return formatDurationRange(est.minMinutes, est.maxMinutes, language);
                    })()}
                  </p>
                </div>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 text-ink-secondary shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-ink-secondary shrink-0" />
                )}
              </button>

              <MotionDisclosure open={isOpen}>
                <div className="border-t border-white/[0.06] divide-y divide-white/[0.06]">
                  {tpl.slots.map((slot, idx) => {
                      const ex = exercisesMap.get(slot.primaryExerciseId);
                      const resolvedSlotProg = resolveProgressionConfig(
                        slot.progression,
                        planProgressionDefaults,
                      );
                      const slotProgCue = (() => {
                        const parts: string[] = [];
                        if (
                          resolvedSlotProg.strategy &&
                          resolvedSlotProg.strategy !== DEFAULT_PROGRESSION_STRATEGY &&
                          (!ex || isStrategyEligible(resolvedSlotProg.strategy, ex))
                        ) {
                          if (
                            resolvedSlotProg.strategy === 'percent_1rm' &&
                            resolvedSlotProg.targetPercent1Rm
                          ) {
                            parts.push(`${resolvedSlotProg.targetPercent1Rm} % 1RM`);
                          } else {
                            parts.push(
                              strategyShortLabel(resolvedSlotProg.strategy, language === 'en'),
                            );
                          }
                        }
                        if (typeof resolvedSlotProg.targetRir === 'number') {
                          parts.push(`RIR ${resolvedSlotProg.targetRir}`);
                        }
                        return parts.join(' · ');
                      })();
                      return (
                        <div
                          key={slot.slotId}
                          data-slot-row
                          className="px-4 py-3 flex items-center justify-between gap-2 motion-sort-row"
                        >
                          <button
                            type="button"
                            onClick={() => openSlotEditor(tpl, slot)}
                            className="flex-1 text-left min-w-0 active:opacity-75"
                          >
                            <p className="text-[14px] font-medium text-white truncate">
                              {idx + 1}.{' '}
                              {localizeExerciseName(
                                slot.primaryExerciseId,
                                ex?.name ?? slot.primaryExerciseId,
                                language,
                              )}
                            </p>
                            <p className="text-[12px] text-ink-secondary tabular-nums mt-0.5">
                              {slot.targetSets} ×{' '}
                              {slot.minReps === slot.maxReps
                                ? slot.minReps
                                : `${slot.minReps}–${slot.maxReps}`}{' '}
                              {ex?.isTimeBased
                                ? language === 'en'
                                  ? 'sec'
                                  : 'Sek.'
                                : m.common.repsShort}{' '}
                              · {m.workout.rest}{' '}
                              {Math.floor(slot.restSeconds / 60)}:
                              {String(slot.restSeconds % 60).padStart(2, '0')} ·{' '}
                              <span className="whitespace-nowrap">
                                ±{formatWeight(ex?.stepKg ?? 2.5)} {massUnit}
                              </span>
                              {slotProgCue && (
                                <span className="text-white/70"> · {slotProgCue}</span>
                              )}
                            </p>
                          </button>

                          <button
                            type="button"
                            aria-label={
                              language === 'en'
                                ? 'Hold and drag to reorder'
                                : 'Halten und ziehen zum Umsortieren'
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                void reorderSlot(tpl, idx, idx - 1);
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                void reorderSlot(tpl, idx, idx + 1);
                              }
                            }}
                            onPointerDown={e => sortable.start(e, (from, to) => { void reorderSlot(tpl, from, to); })}
                            onPointerMove={sortable.move}
                            onPointerUp={e => sortable.end(e)}
                            onPointerCancel={e => sortable.end(e, true)}
                            onLostPointerCapture={e => sortable.end(e, true)}
                            className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-ink-tertiary hover:text-ink-secondary active:bg-white/[0.10] active:text-white touch-none select-none cursor-grab active:cursor-grabbing transition-colors"
                          >
                            <GripVertical className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  {tpl.cardioBlocks && tpl.cardioBlocks.length > 0 && (
                    <div className="px-4 py-2.5 space-y-1.5 bg-white/[0.015]">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary flex items-center gap-1.5">
                        <Activity className="h-3 w-3" style={{ color: 'var(--app-action)' }} />
                        {language === 'en' ? 'Optional cardio' : 'Optionales Cardio'}
                      </p>
                      {tpl.cardioBlocks.map((block) => (
                        <button
                          key={block.id}
                          type="button"
                          onClick={() => setCardioSheet({ template: tpl, editingBlock: block })}
                          className="w-full rounded-xl bg-white/[0.04] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2 text-left active:bg-white/[0.08]"
                        >
                          <span className="text-[13px] font-medium text-white truncate">
                            {formatCardioBrief(block, language)}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-ink-tertiary shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="px-4 py-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openExerciseHub({ lockedTemplateId: tpl.id, defaultTab: 'catalog' })}
                      className="flex-1 h-10 rounded-xl bg-white/[0.04] border border-dashed border-white/[0.14] text-[13px] font-semibold text-white/85 flex items-center justify-center gap-1.5 active:bg-white/[0.09] transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                      {language === 'en' ? 'Add exercise' : 'Übung hinzufügen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCardioSheet({ template: tpl })}
                      className="h-10 px-3.5 rounded-xl bg-white/[0.04] border border-dashed border-white/[0.14] text-[12.5px] font-semibold text-ink-secondary flex items-center justify-center gap-1.5 active:bg-white/[0.09] active:text-white transition-colors shrink-0"
                    >
                      <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                      {language === 'en' ? 'Cardio' : 'Cardio'}
                    </button>
                  </div>
                </div>
              </MotionDisclosure>
            </div>
          );
        })}
      </section>

      {/* Optional Plan-Level Progression Default (Progressive Disclosure) */}
      <button
        type="button"
        onClick={openPlanProgressionSheet}
        className="apple-surface w-full rounded-[24px] p-4 flex items-center justify-between gap-3.5 text-left active:scale-[0.99] transition-transform cascade-3"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span
            className="h-10 w-10 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.14)' }}
          >
            <SlidersHorizontal className="h-5 w-5" style={{ color: 'var(--app-action)' }} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[15px] font-semibold text-white">
              {language === 'en' ? 'Progression' : 'Progression'}
            </p>
            <p className="text-[12px] leading-snug text-ink-secondary tabular-nums">
              {(() => {
                const en = language === 'en';
                const planStrat = planProgressionDefaults?.strategy ?? DEFAULT_PROGRESSION_STRATEGY;
                const rir = planProgressionDefaults?.targetRir;
                const isDefault =
                  planStrat === DEFAULT_PROGRESSION_STRATEGY && typeof rir !== 'number';
                if (isDefault) {
                  return en
                    ? 'Default · Double progression (adjustable per exercise)'
                    : 'Standard · Double Progression (pro Übung anpassbar)';
                }
                return [
                  strategyLabel(planStrat, en),
                  typeof rir === 'number' ? `${en ? 'Target' : 'Ziel'} RIR ${rir}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
              })()}
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
      </button>

      {/* Optional Multi-Week Training Block (Progressive Disclosure) */}
      {activePlan && (
        <button
          type="button"
          onClick={() => {
            haptics.selection();
            setBlockSheetOpen(true);
          }}
          className="apple-surface w-full rounded-[24px] p-4 flex items-center justify-between gap-3.5 text-left active:scale-[0.99] transition-transform cascade-3"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              className="h-10 w-10 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor:
                  activePlan.activeBlock?.currentPhase === 'deload'
                    ? 'rgba(255, 159, 10, 0.16)'
                    : 'rgba(var(--app-action-rgb, 126, 178, 232), 0.14)',
              }}
            >
              <Layers
                className="h-5 w-5"
                style={{
                  color:
                    activePlan.activeBlock?.currentPhase === 'deload'
                      ? '#FF9F0A'
                      : 'var(--app-action)',
                }}
              />
            </span>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <p className="text-[15px] font-semibold text-white truncate">
                  {language === 'en' ? 'Training block' : 'Trainingsblock'}
                </p>
                {blockEvaluation?.proposal && (
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                    style={{
                      backgroundColor:
                        blockEvaluation.proposal.kind === 'deload_suggestion'
                          ? 'rgba(255, 159, 10, 0.18)'
                          : 'rgba(var(--app-action-rgb, 126, 178, 232), 0.18)',
                      color:
                        blockEvaluation.proposal.kind === 'deload_suggestion'
                          ? '#FF9F0A'
                          : 'var(--app-action)',
                    }}
                  >
                    {language === 'en' ? 'Preview' : 'Vorschau'}
                  </span>
                )}
              </div>
              <p className="text-[12px] leading-snug text-ink-secondary tabular-nums truncate">
                {activePlan.activeBlock && activePlan.activeBlock.status === 'active' && blockEvaluation
                  ? [
                      activePlan.activeBlock.name,
                      activePlan.activeBlock.currentPhase === 'deload'
                        ? `${blockEvaluation.progress.deloadCompletedSessions}/${blockEvaluation.progress.deloadTargetSessions} ${
                            language === 'en' ? 'recovery' : 'Erholung'
                          }`
                        : `${blockEvaluation.progress.completedSessions}/${blockEvaluation.progress.targetSessions} ${
                            language === 'en' ? 'sessions' : 'Einheiten'
                          }`,
                      blockPhaseLabel(activePlan.activeBlock.currentPhase, language),
                    ].join(' · ')
                  : (activePlan.blockHistory?.length ?? 0) > 0
                    ? language === 'en'
                      ? `Optional · ${activePlan.blockHistory!.length} previous ${
                          activePlan.blockHistory!.length === 1 ? 'block' : 'blocks'
                        } saved`
                      : `Optional · ${activePlan.blockHistory!.length} ${
                          activePlan.blockHistory!.length === 1
                            ? 'früherer Block'
                            : 'frühere Blöcke'
                        } im Verlauf`
                    : language === 'en'
                      ? 'Optional · Multi-week goal, focus & recovery phase'
                      : 'Optional · Ziel, Fokus & Erholungsphase über mehrere Wochen'}
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
        </button>
      )}

      <SupplementRoutine placement="plan" lang={language} />

      {onOpenOnboarding && (
        <button
          type="button"
          onClick={() => pro.isPro ? onOpenOnboarding() : pro.openPaywall()}
          className="apple-surface w-full rounded-[24px] p-4 flex items-center justify-between gap-3.5 text-left active:scale-[0.99] transition-transform cascade-3"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              className="h-10 w-10 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.14)' }}
            >
              <Compass className="h-5 w-5" style={{ color: 'var(--app-action)' }} />
            </span>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[15px] font-semibold text-white">
                {m.settings.startOnboarding}
              </p>
              <p className="text-[12px] leading-snug text-ink-secondary">
                {language === 'en'
                  ? 'Plan finder for 2–6 days, 10 templates, or custom split · history, records & weights carry over'
                  : 'Plan-Finder für 2–6 Tage, 10 Vorlagen oder eigener Split · Verlauf, Rekorde & Gewichte bleiben erhalten'}
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
        </button>
      )}
      </>
      )}

      {/* ——— EINSTELLUNGEN & DATEN ——— */}
      {section === 'settings' && (
      <>
      <OMUSProSettings lang={language} />
      <section className="apple-surface rounded-[24px] p-4 omus-settings-group">
        <h2 className="text-[17px] font-semibold text-white">{language === 'en' ? 'Appearance & profile' : 'Darstellung & Profil'}</h2>
        {onOpenLook && <StoneLookRow grouped stone={stone} onOpen={onOpenLook} />}
        <AppIconPicker stone={stone} en={language === 'en'} />
        {CLOUD_ACCOUNT_UI_ENABLED && <CloudAccountSection onStatus={setStatusMessage} />}

        <div className="rounded-2xl bg-black/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe className="h-4 w-4 text-ink-secondary shrink-0" />
            <span className="text-[14px] font-medium text-white">
              {m.settings.languageLabel}
            </span>
          </div>
          <SlidingSegmentedControl
            index={language === 'en' ? 1 : 0}
            count={2}
            label={m.settings.languageLabel}
            role="group"
            className="relative grid grid-cols-2 rounded-full bg-white/[0.06] p-0.5"
            pillClassName="absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/2)] rounded-full segment-pill-inset"
            pillStyle={{
                backgroundColor: 'var(--app-action)',
              }}>
            {(
              [
                ['de', m.settings.languageGerman],
                ['en', m.settings.languageEnglish],
              ] as Array<[AppLanguage, string]>
            ).map(([code, label]) => {
              const active = language === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    void db.settings.update('app', { language: code });
                  }}
                  className="relative z-10 min-h-11 rounded-full px-3 text-[12px] font-semibold transition-colors"
                  style={{
                    color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </SlidingSegmentedControl>
        </div>

        <div className="rounded-2xl bg-black/40 px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-white">{language === 'en' ? 'Weight units' : 'Gewichtseinheit'}</p>
            <p className="text-[11px] text-ink-secondary">{language === 'en' ? 'Applies to display and input' : 'Für Anzeige und Eingabe'}</p>
          </div>
          <SlidingSegmentedControl index={massUnit === 'lbs' ? 1 : 0} count={2}
            label={language === 'en' ? 'Weight units' : 'Gewichtseinheit'} role="group"
            className="relative grid grid-cols-2 rounded-full bg-white/[0.06] p-1 shrink-0"
            pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/2)] rounded-full"
            pillStyle={{ backgroundColor: 'var(--app-action)' }}>
            {(['kg', 'lbs'] as const).map(unit => (
              <button key={unit} type="button" aria-pressed={massUnit === unit}
                className="relative z-10 min-h-11 px-4 rounded-full text-[13px] font-semibold"
                style={{ color: massUnit === unit ? '#0b0c0f' : 'rgba(255,255,255,.72)' }}
                onClick={() => { if (massUnit !== unit) { void db.settings.update('app', { weightUnit: unit }); markLocalStateDirty(); } }}>{unit}</button>
            ))}
          </SlidingSegmentedControl>
        </div>

        {onChangeBodyForm && (
          <div className="rounded-2xl bg-black/40 px-3.5 py-3 space-y-2">
            <div>
              <p className="text-[14px] font-medium text-white">
                {language === 'en' ? 'Calibration' : 'Kalibrierung'}
              </p>
              <p className="text-[11px] text-ink-secondary">
                {language === 'en'
                  ? 'Calibrates start weights, reps, recovery & 3D atlas'
                  : 'Kalibriert Startgewichte, Wiederholungen, Erholung & 3D-Atlas'}
              </p>
            </div>
            <SlidingSegmentedControl
              index={Math.max(0, BODY_FORM_ORDER.indexOf(bodyForm))}
              count={3}
              label={language === 'en' ? 'Calibration' : 'Kalibrierung'}
              role="group"
              className="relative grid grid-cols-3 rounded-full bg-white/[0.06] p-0.5"
              pillClassName="absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-full segment-pill-inset"
              pillStyle={{
                backgroundColor: 'var(--app-action)',
              }}
            >
              {(
                [
                  ['male', language === 'en' ? 'Male' : 'Männlich'],
                  ['female', language === 'en' ? 'Female' : 'Weiblich'],
                  ['neutral', language === 'en' ? 'Diverse' : 'Divers'],
                ] as Array<['male' | 'female' | 'neutral', string]>
              ).map(([code, label]) => {
                const active = bodyForm === code;
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeBodyForm(code)}
                    className="relative z-10 min-h-10 rounded-full px-2 text-[12.5px] font-semibold transition-colors"
                    style={{
                      color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </SlidingSegmentedControl>
          </div>
        )}

      </section>

      <section className="apple-surface rounded-[24px] p-4 omus-settings-group">
        <h2 className="text-[17px] font-semibold text-white">{language === 'en' ? 'Training & health' : 'Training & Gesundheit'}</h2>
        <HealthControl />
        <SupplementRoutine placement="settings" lang={language} />
        {notificationAccess && <NotificationSettingsRow access={notificationAccess} lang={language} />}
        {trainingReminders && <TrainingReminderSettings controller={trainingReminders} lang={language} />}

        <div className="rounded-2xl bg-black/40 px-3.5 py-3 space-y-2.5">
          <div>
            <p className="text-[14px] font-medium text-white">
              {language === 'en' ? 'Preferred free days' : 'Bevorzugt freie Tage'}
            </p>
            <p className="text-[11px] text-ink-secondary">
              {language === 'en'
                ? 'Skipped when shifting & balancing if possible'
                : 'Beim Verschieben & Ausbalancieren möglichst ausgespart'}
            </p>
          </div>
          <PreferredFreeDaysPicker
            value={settings.preferredFreeWeekdays}
            isEn={language === 'en'}
            hint={
              language === 'en'
                ? 'Kept free when shifting or balancing whenever possible.'
                : 'Werden beim Verschieben und Ausbalancieren möglichst freigehalten.'
            }
            onChange={(next) => {
              void db.settings.update('app', { preferredFreeWeekdays: next });
              void mirrorScheduleStateToActivePlan({ preferredFreeWeekdays: next });
              markLocalStateDirty();
            }}
          />
        </div>

        <div className="rounded-2xl bg-black/40 px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Volume2 className="h-4 w-4 text-ink-secondary shrink-0" />
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-white">
                  {language === 'en'
                    ? 'Rest chime (Spotify-safe)'
                    : 'Pausen-Signalton (Spotify-sicher)'}
                </p>
                <p className="text-[11px] text-ink-secondary">
                  {language === 'en'
                    ? 'Clean chime over music · iPhone silent switch must be off'
                    : 'Klarer Dreiklang über Musik · iPhone-Stummmodus (Glocke) muss aus sein'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  playTimerChime(true, settings.soundVolume ?? 0.45);
                }}
                className="rounded-full bg-white/[0.1] px-2.5 py-1 text-[12px] font-medium text-white active:bg-white/[0.18]"
              >
                Test
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={settings.soundEnabled}
                aria-label={language === 'en' ? 'Toggle rest chime' : 'Pausen-Signalton umschalten'}
                onClick={() => {
                  unlockAudio();
                  haptics.detent();
                  void db.settings.update('app', {
                    soundEnabled: !settings.soundEnabled,
                  });
                }}
                className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${
                  settings.soundEnabled
                    ? 'bg-accent-green justify-end'
                    : 'bg-surface-3 justify-start'
                }`}
              >
                <div className="h-5 w-5 rounded-full bg-white shadow" />
              </button>
            </div>
          </div>

          {settings.soundEnabled && (
            <div className="flex items-center gap-2.5 pt-1 border-t border-white/[0.06]">
              <span className="text-[11px] font-medium text-ink-secondary shrink-0">
                {m.settings.timerVolume}
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round((settings.soundVolume ?? 0.45) * 100)}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  void db.settings.update('app', {
                    soundVolume: Math.round(pct) / 100,
                  });
                }}
                onPointerUp={() => {
                  unlockAudio();
                  playTimerChime(true, settings.soundVolume ?? 0.45);
                }}
                aria-label="Signalton-Lautstärke"
                className="flex-1 h-1.5 accent-white cursor-pointer"
              />
              <span className="w-9 text-right text-[11px] font-semibold text-white tabular-nums">
                {Math.round((settings.soundVolume ?? 0.45) * 100)}%
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/[0.06]">
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-white">
                {language === 'en' ? 'Haptic feedback' : 'Haptisches Feedback'}
              </p>
              <p className="text-[11px] text-ink-secondary">
                {language === 'en'
                  ? 'Tactile cues for sets, progression & milestones'
                  : 'Feine Impulse bei Sätzen, Progression & Level-Ups'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.hapticsEnabled ?? true}
              aria-label={language === 'en' ? 'Toggle haptic feedback' : 'Haptisches Feedback umschalten'}
              onClick={() => {
                const next = !(settings.hapticsEnabled ?? true);
                setHapticsEnabled(next);
                if (next) haptics.selection();
                void db.settings.update('app', {
                  hapticsEnabled: next,
                });
              }}
              className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                (settings.hapticsEnabled ?? true)
                  ? 'bg-accent-green justify-end'
                  : 'bg-surface-3 justify-start'
              }`}
            >
              <div className="h-5 w-5 rounded-full bg-white shadow" />
            </button>
          </div>
        </div>

      </section>

      <section className="apple-surface rounded-[24px] p-4 omus-settings-group">
        <h2 className="text-[17px] font-semibold text-white">{language === 'en' ? 'Data & migration' : 'Daten & Migration'}</h2>
        <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleBackupExport}
            className="h-12 rounded-full bg-white text-[14px] font-semibold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <Download className="h-4 w-4" />
            {m.settings.backupExport}
          </button>

          <button
            type="button"
            onClick={() => hasAccess(pro.isPro, 'import') ? fileInputRef.current?.click() : pro.openPaywall()}
            className="h-12 rounded-full bg-white/[0.09] text-[14px] font-medium text-white flex items-center justify-center gap-2 active:bg-white/[0.15]"
          >
            <Upload className="h-4 w-4" />
            {m.settings.backupImport}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleBackupImport}
            className="hidden"
          />
        </div>

        {/* CSV Import (Hevy / Strong / App) & CSV Export */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--app-action)' }}
              />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-white">
                  {language === 'en'
                    ? 'CSV Import & Export'
                    : 'CSV-Import & -Export'}
                </p>
                <p className="text-[12px] text-ink-secondary">
                  {language === 'en'
                    ? 'Hevy, Strong & own workout CSVs'
                    : 'Hevy, Strong & eigene Trainings-CSVs'}
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => hasAccess(pro.isPro, 'import') ? csvFileInputRef.current?.click() : pro.openPaywall()}
              className="min-h-11 rounded-full bg-white/[0.09] text-[13px] font-semibold text-white flex items-center justify-center gap-1.5 active:bg-white/[0.15]"
            >
              <Upload className="h-3.5 w-3.5" />
              {language === 'en' ? 'Import CSV' : 'CSV importieren'}
            </button>
            <button
              type="button"
              onClick={handleCsvExport}
              className="min-h-11 rounded-full bg-white/[0.06] border border-white/[0.08] text-[13px] font-medium text-white flex items-center justify-center gap-1.5 active:bg-white/[0.12]"
            >
              <Download className="h-3.5 w-3.5" />
              {language === 'en' ? 'Export CSV' : 'CSV exportieren'}
            </button>
            <input
              ref={csvFileInputRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={handleCsvFileSelect}
              className="hidden"
            />
          </div>
        </div>

        {onOpenOnboarding && (
          <div className="space-y-1.5 pt-1">
            <button
              type="button"
              onClick={() => pro.isPro ? onOpenOnboarding() : pro.openPaywall()}
              className="w-full h-11 rounded-full bg-white/[0.08] border border-white/[0.09] text-[13px] font-semibold text-white flex items-center justify-center gap-2 active:scale-[0.985] transition"
            >
              <Compass className="h-4 w-4" style={{ color: 'var(--app-action)' }} />
              {m.settings.startOnboarding}
            </button>
            <p className="text-[11px] text-ink-tertiary text-center">
              {m.settings.startOnboardingHint}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => pro.isPro ? setResetConfirmOpen(true) : pro.openPaywall()}
          className="w-full h-11 rounded-full bg-black/35 text-[13px] font-medium text-ink-secondary flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {m.settings.resetDefaults}
        </button>
      </section>

      <PrivacySettings />

      {(import.meta.env.DEV || PREVIEW_SANDBOX_ENABLED) && (
      <section className="apple-surface rounded-[24px] p-4 omus-settings-group">
        <h2 className="text-[17px] font-semibold text-white">{language === 'en' ? 'Developer sandbox' : 'Entwickler-Sandbox'}</h2>
        <OMUSProDebug lang={language} />
        {PREVIEW_SANDBOX_ENABLED && onChangeDemoMode && (
          <div className="rounded-2xl bg-black/40 px-3.5 py-3 space-y-2.5">
            <div>
              <p className="text-[14px] font-medium text-white">
                {language === 'en' ? 'Example personas (preview)' : 'Beispiel-Personas (Vorschau)'}
              </p>
              <p className="text-[11px] text-ink-secondary">
                {language === 'en'
                  ? 'Shows 8 weeks of sample training in the atlas & app · your real data stays untouched'
                  : 'Zeigt 8 Wochen Trainingsdaten im 3D-Atlas & Startscreen · deine Daten bleiben unangetastet'}
              </p>
            </div>
            <SlidingSegmentedControl
              index={Math.max(0, DEMO_MODE_ORDER.indexOf(demoMode))}
              count={3}
              label={language === 'en' ? 'Example personas' : 'Beispiel-Personas'}
              role="group"
              className="relative grid grid-cols-3 rounded-full bg-white/[0.06] p-0.5"
              pillClassName="absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-full segment-pill-inset"
              pillStyle={{
                backgroundColor: 'var(--app-action)',
              }}
            >
              {(
                [
                  ['real', language === 'en' ? 'My data' : 'Meine Daten'],
                  ['male', language === 'en' ? 'Male' : 'Mann'],
                  ['female', language === 'en' ? 'Female' : 'Frau'],
                ] as Array<[DemoProfileKind, string]>
              ).map(([code, label]) => {
                const active = demoMode === code;
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeDemoMode(code)}
                    className="relative z-10 min-h-10 rounded-full px-2 text-[12.5px] font-semibold transition-colors"
                    style={{
                      color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </SlidingSegmentedControl>

            <MotionDetails
              className="border-t border-white/[0.07]"
              summaryClassName="flex items-center justify-between w-full cursor-pointer list-none py-2.5 text-[12.5px] font-semibold text-white/90"
              summary={
                <>
                  <span className="inline-flex items-center gap-2">
                    <span>{language === 'en' ? 'Preview Sandbox' : 'Vorschau-Sandbox'}</span>
                    <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/65">
                      {hasAnyPreviewOverride ? (language === 'en' ? 'Active' : 'Aktiv') : 'Test'}
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 text-ink-tertiary motion-details-chevron" />
                </>
              }
            >
              <div className="px-3 pb-3 pt-1 space-y-3 border-t border-white/[0.06]">
                {onChangeDevPrestigeTier && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                        {language === 'en' ? 'Tier / Marbling' : 'Marmorierung / Stufe'}
                      </span>
                      {onPlayPrestigeWave && (
                        <button
                          type="button"
                          onClick={onPlayPrestigeWave}
                          className="text-[11px] font-semibold active:opacity-70"
                          style={{ color: 'var(--app-action)' }}
                        >
                          {language === 'en' ? 'Play wave' : 'Welle abspielen'}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          [null, 'Auto'],
                          [0, '0 · Basalt'],
                          [1, '1 · Jade'],
                          [2, '2 · Bronze'],
                          [3, '3 · Silber'],
                          [4, '4 · Gold'],
                        ] as Array<[number | null, string]>
                      ).map(([val, label]) => {
                        const active = devPrestigeTier === val;
                        return (
                          <button
                            key={String(val)}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChangeDevPrestigeTier(val)}
                            className="h-8 px-2.5 rounded-full text-[11.5px] font-semibold transition active:scale-95"
                            style={{
                              backgroundColor: active
                                ? 'var(--app-action)'
                                : 'rgba(255, 255, 255, 0.06)',
                              color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.78)',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onChangeDevVeinIntensity && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="vein-intensity-slider"
                        className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary"
                      >
                        {language === 'en' ? 'Vein intensity' : 'Adern-Intensität'}
                      </label>
                      <span className="text-[11px] font-semibold tabular-nums text-white/80">
                        {Math.round(devVeinIntensity * 100)} %
                      </span>
                    </div>
                    <input
                      id="vein-intensity-slider"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(devVeinIntensity * 100)}
                      onChange={(e) => onChangeDevVeinIntensity(Number(e.target.value) / 100)}
                      className="w-full h-1.5 rounded-full bg-white/10 cursor-pointer"
                      style={{ accentColor: 'var(--app-action)' }}
                    />
                  </div>
                )}

                {onChangeDevSurfaceRoughness && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="surface-roughness-slider"
                        className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary"
                      >
                        {language === 'en' ? 'Surface roughness' : 'Oberflächen-Rauheit'}
                      </label>
                      <span className="text-[11px] font-semibold tabular-nums text-white/80">
                        {Math.round(devSurfaceRoughness * 100)} %
                      </span>
                    </div>
                    <input
                      id="surface-roughness-slider"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(devSurfaceRoughness * 100)}
                      onChange={(e) => onChangeDevSurfaceRoughness(Number(e.target.value) / 100)}
                      className="w-full h-1.5 rounded-full bg-white/10 cursor-pointer"
                      style={{ accentColor: 'var(--app-action)' }}
                    />
                  </div>
                )}

                {onChangeDevSurfaceContrast && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="surface-contrast-slider"
                        className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary"
                      >
                        {language === 'en' ? 'Sculpture contrast' : 'Skulptur-Kontrast'}
                      </label>
                      <span className="text-[11px] font-semibold tabular-nums text-white/80">
                        {Math.round(devSurfaceContrast * 100)} %
                      </span>
                    </div>
                    <input
                      id="surface-contrast-slider"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(devSurfaceContrast * 100)}
                      onChange={(e) => onChangeDevSurfaceContrast(Number(e.target.value) / 100)}
                      className="w-full h-1.5 rounded-full bg-white/10 cursor-pointer"
                      style={{ accentColor: 'var(--app-action)' }}
                    />
                  </div>
                )}

                {onChangePreviewBodyModel && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {language === 'en' ? '3D body model' : '3D-Körpermodell'}
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['auto', 'Auto'],
                          ['male', language === 'en' ? 'Male' : 'Mann'],
                          ['female', language === 'en' ? 'Female' : 'Frau'],
                        ] as Array<[PreviewBodyModel, string]>
                      ).map(([val, label]) => {
                        const active = previewBodyModel === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChangePreviewBodyModel(val)}
                            className="h-8 rounded-full text-[11.5px] font-semibold transition active:scale-95"
                            style={{
                              backgroundColor: active
                                ? 'var(--app-action)'
                                : 'rgba(255, 255, 255, 0.06)',
                              color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.78)',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onChangePreviewAtlasMode && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {language === 'en' ? 'Atlas mode' : 'Atlas-Ansicht'}
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['auto', 'Auto'],
                          ['volume', language === 'en' ? 'Volume' : 'Volumen'],
                          ['recovery', language === 'en' ? 'Recovery' : 'Erholung'],
                        ] as Array<[PreviewAtlasMode, string]>
                      ).map(([val, label]) => {
                        const active = previewAtlasMode === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChangePreviewAtlasMode(val)}
                            className="h-8 rounded-full text-[11.5px] font-semibold transition active:scale-95"
                            style={{
                              backgroundColor: active
                                ? 'var(--app-action)'
                                : 'rgba(255, 255, 255, 0.06)',
                              color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.78)',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onChangePreviewLoadPreset && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {language === 'en' ? 'Load preset' : 'Last-Zustand'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['auto', 'Auto'],
                          ['empty', language === 'en' ? 'Empty' : 'Leer'],
                          ['focus', language === 'en' ? 'Focus' : 'Fokus'],
                          ['even', language === 'en' ? 'Even' : 'Gleichmäßig'],
                          ['high', language === 'en' ? 'High' : 'Hoch'],
                        ] as Array<[PreviewLoadPreset, string]>
                      ).map(([val, label]) => {
                        const active = previewLoadPreset === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChangePreviewLoadPreset(val)}
                            className="h-8 px-2.5 rounded-full text-[11.5px] font-semibold transition active:scale-95"
                            style={{
                              backgroundColor: active
                                ? 'var(--app-action)'
                                : 'rgba(255, 255, 255, 0.06)',
                              color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.78)',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {PREVIEW_SANDBOX_ENABLED && onChangeHealthPreviewMode && (
                  <div className="space-y-1.5">
                    <label htmlFor="health-preview-mode" className="block text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">{language === 'en' ? 'Apple Health preview' : 'Apple-Health-Vorschau'}</label>
                    <select id="health-preview-mode" value={healthPreviewMode} onChange={event => { haptics.detent(); onChangeHealthPreviewMode(event.target.value as PreviewHealthMode); }}
                      className="w-full min-h-11 rounded-xl bg-white/[0.07] border border-white/[0.09] px-3 text-[16px] text-white">
                      <option value="off">{language === 'en' ? 'Off (Real / Fallback)' : 'Aus (Real / Fallback)'}</option>
                      <option value="optimal">{language === 'en' ? 'Optimal muscle gain' : 'Optimaler Aufbau'}</option>
                      <option value="deficit">{language === 'en' ? 'Deficit & protein gap' : 'Defizit & Proteinlücke'}</option>
                      <option value="sleep_plateau">{language === 'en' ? 'Short sleep plateau' : 'Schlafmangel-Plateau'}</option>
                      <option value="sleep_only">{language === 'en' ? 'Sleep only (partial data)' : 'Nur Schlaf (Teil-Daten)'}</option>
                      <option value="creatine">{language === 'en' ? 'Starting creatine' : 'Kreatin-Start'}</option>
                      <option value="none">{language === 'en' ? 'No samples (0 data)' : 'Keine Samples (0 Daten)'}</option>
                    </select>
                  </div>
                )}

                {onSelectStone && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {language === 'en' ? 'Theme accent' : 'Theme-Akzentfarbe'}
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {STONE_ORDER.map((id) => {
                        const active = stone === id;
                        const label = language === 'en' ? STONE_LABELS_EN[id] : STONE_LABELS[id];
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onSelectStone(id)}
                            className="h-8 rounded-full text-[11px] font-semibold transition active:scale-95 truncate px-1"
                            style={{
                              backgroundColor: active
                                ? 'var(--app-action)'
                                : 'rgba(255, 255, 255, 0.06)',
                              color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.78)',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-1.5 pt-1">
                  {onPlayTierUpgrade && (
                    <button
                      type="button"
                      onClick={onPlayTierUpgrade}
                      className="w-full h-9 rounded-full bg-white text-black text-[12.5px] font-semibold active:scale-[0.985] transition"
                    >
                      {language === 'en' ? 'Play level-up animation' : 'Level-Up-Animation testen'}
                    </button>
                  )}
                  {onPlayOnboardingReveal && (
                    <button
                      type="button"
                      onClick={onPlayOnboardingReveal}
                      className="w-full h-9 rounded-full bg-white/[0.08] border border-white/[0.1] text-[12.5px] font-semibold text-white active:scale-[0.985] transition"
                    >
                      {language === 'en' ? 'Replay 3D reveal' : 'Reveal-Sequenz abspielen'}
                    </button>
                  )}
                  {onOpenOnboardingPreview && (
                    <button
                      type="button"
                      onClick={onOpenOnboardingPreview}
                      className="w-full h-9 rounded-full bg-white/[0.08] border border-white/[0.1] text-[12.5px] font-semibold text-white active:scale-[0.985] transition"
                    >
                      {language === 'en'
                        ? 'Restart onboarding (Preview)'
                        : 'Onboarding neu starten (Vorschau)'}
                    </button>
                  )}
                  {onResetPreview && (
                    <button
                      type="button"
                      disabled={!hasAnyPreviewOverride}
                      onClick={onResetPreview}
                      className="w-full h-9 rounded-full border text-[12.5px] font-semibold disabled:opacity-35 active:scale-[0.985] transition"
                      style={{
                        borderColor: hasAnyPreviewOverride
                          ? 'rgba(var(--app-action-rgb, 126, 178, 232), 0.45)'
                          : 'rgba(255, 255, 255, 0.1)',
                        color: hasAnyPreviewOverride ? 'var(--app-action)' : 'rgba(255,255,255,0.6)',
                        backgroundColor: 'rgba(255, 255, 255, 0.03)',
                      }}
                    >
                      {language === 'en'
                        ? 'Restore real state'
                        : 'Echten Zustand wiederherstellen'}
                    </button>
                  )}
                </div>
              </div>
            </MotionDetails>
          </div>
        )}

      </section>

      )}


      <div className="pt-2 pb-1 flex justify-center">
        <button
          type="button"
          onClick={PREVIEW_SANDBOX_ENABLED ? handleVersionTap : undefined}
          className="px-3 py-1.5 text-[11px] font-medium text-ink-tertiary/60 hover:text-ink-tertiary select-none"
        >
          Training · v1.0
        </button>
      </div>
      </>
      )}

      {/* Verstecktes Entwickler-Menü (5× Tippen auf Versions-Fußzeile) */}
      {PREVIEW_SANDBOX_ENABLED && <ModalSheet
        open={devSheetOpen}
        onClose={() => setDevSheetOpen(false)}
        title="Entwickler-Tools"
        subtitle="Temporäre Vorschau · beeinflusst keine gespeicherten Daten"
      >
        <div className="space-y-4 pb-2">
          {onChangeDevPrestigeTier && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-tertiary">
                3D-Prestige-Vorschau
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    [null, 'Auto (echt)'],
                    [0, 'Stufe 0'],
                    [1, 'Stufe 1 · Jade'],
                    [2, 'Stufe 2 · Bronze'],
                    [3, 'Stufe 3 · Silber'],
                    [4, 'Stufe 4 · Gold'],
                  ] as Array<[number | null, string]>
                ).map(([tierVal, label]) => {
                  const active = devPrestigeTier === tierVal;
                  return (
                    <button
                      key={String(tierVal)}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeDevPrestigeTier(tierVal)}
                      className="h-10 rounded-xl px-2 text-[12px] font-semibold transition"
                      style={{
                        backgroundColor: active
                          ? 'var(--app-action)'
                          : 'rgba(255, 255, 255, 0.06)',
                        color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.82)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {onPlayPrestigeWave && (
                <button
                  type="button"
                  onClick={() => {
                    setDevSheetOpen(false);
                    onPlayPrestigeWave();
                  }}
                  className="w-full h-11 rounded-full bg-white text-black text-[13.5px] font-semibold active:scale-[0.985] transition"
                >
                  Aufstiegs-Welle abspielen
                </button>
              )}
            </div>
          )}

          {onPlayOnboardingReveal && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-tertiary">
                3D-Onboarding-Reveal
              </p>
              <button
                type="button"
                onClick={() => {
                  setDevSheetOpen(false);
                  onPlayOnboardingReveal();
                }}
                className="w-full h-11 rounded-full bg-white/[0.09] border border-white/[0.1] text-[13.5px] font-semibold text-white active:scale-[0.985] transition"
              >
                3D-Onboarding-Reveal testen
              </button>
            </div>
          )}

          {onChangeDemoMode && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-tertiary">
                Demo-Profil
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['real', 'Echte Daten'],
                    ['male', 'Demo · Mann'],
                    ['female', 'Demo · Frau'],
                  ] as Array<[DemoProfileKind, string]>
                ).map(([modeVal, label]) => {
                  const active = demoMode === modeVal;
                  return (
                    <button
                      key={modeVal}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeDemoMode(modeVal)}
                      className="h-10 rounded-xl px-2 text-[12px] font-semibold transition"
                      style={{
                        backgroundColor: active
                          ? 'var(--app-action)'
                          : 'rgba(255, 255, 255, 0.06)',
                        color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.82)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}


        </div>
      </ModalSheet>}

      {pro.isPro && <>
      {/* Edit Template Slot Modal */}
      <ModalSheet
        open={editingSlot !== null && slotDraft !== null}
        onClose={() => setEditingSlot(null)}
        title={language === 'en' ? 'Edit exercise in plan' : 'Übung im Plan anpassen'}
        subtitle={
          editingSlot ? localizeTemplateText(editingSlot.template.code, language) : undefined
        }
      >
        {slotDraft && (
          <div className="space-y-3 pb-2">
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                {language === 'en' ? 'Exercise' : 'Übung'}
              </label>
              <select
                value={slotDraft.primaryExerciseId}
                onChange={(e) => {
                  const chosen = exercisesMap.get(e.target.value);
                  setSlotDraft((d) => {
                    if (!d) return d;
                    const changedEx = e.target.value !== d.primaryExerciseId;
                    const keepStrategy =
                      d.progressionMode === 'inherit' ||
                      !chosen ||
                      isStrategyEligible(d.progressionMode, chosen);
                    return {
                      ...d,
                      primaryExerciseId: e.target.value,
                      alternativeExerciseIds: sanitizeSlotAlternatives(
                        e.target.value,
                        d.alternativeExerciseIds,
                        exercisesMap,
                      ),
                      customWeightStep: chosen && hasCustomWeightStep(chosen),
                      stepKg: chosen?.stepKg ?? d.stepKg,
                      progressionMode: keepStrategy ? d.progressionMode : 'inherit',
                      reference1RmInput: changedEx ? '' : d.reference1RmInput,
                    };
                  });
                }}
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white"
              >
                {exercises
                  .filter((ex) => !ex.isArchived || ex.id === slotDraft.primaryExerciseId)
                  .map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {localizeExerciseName(ex.id, ex.name, language)}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1">
                  {m.common.setPlural}
                </label>
                <input
                  type="number"
                  value={slotDraft.targetSets}
                  onChange={(e) =>
                    setSlotDraft((d) =>
                      d ? { ...d, targetSets: Number(e.target.value) || 1 } : d,
                    )
                  }
                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1">
                  {language === 'en' ? 'Min reps' : 'Min. Wdh.'}
                </label>
                <input
                  type="number"
                  value={slotDraft.minReps}
                  onChange={(e) =>
                    setSlotDraft((d) =>
                      d ? { ...d, minReps: Number(e.target.value) || 1 } : d,
                    )
                  }
                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1">
                  {language === 'en' ? 'Max reps' : 'Max. Wdh.'}
                </label>
                <input
                  type="number"
                  value={slotDraft.maxReps}
                  onChange={(e) =>
                    setSlotDraft((d) =>
                      d ? { ...d, maxReps: Number(e.target.value) || 1 } : d,
                    )
                  }
                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1">
                  {language === 'en' ? 'Rest (sec)' : 'Satzpause (Sek.)'}
                </label>
                <input
                  type="number"
                  step={15}
                  value={slotDraft.restSeconds}
                  onChange={(e) =>
                    setSlotDraft((d) =>
                      d
                        ? { ...d, restSeconds: Number(e.target.value) || 60 }
                        : d,
                    )
                  }
                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1">
                  {language === 'en' ? `Step (${massUnit})` : `Gewichtsschritt (${massUnit})`}
                </label>
                <select
                  value={exercisesMap.get(slotDraft.primaryExerciseId)?.weightUnit === 'per_hand' && !slotDraft.customWeightStep ? 'rack' : slotDraft.stepKg}
                  onChange={(e) =>
                    setSlotDraft((d) =>
                      d ? { ...d, customWeightStep: e.target.value !== 'rack', stepKg: e.target.value === 'rack' ? d.stepKg : Number(e.target.value) } : d,
                    )
                  }
                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                >
                  {exercisesMap.get(slotDraft.primaryExerciseId)?.weightUnit === 'per_hand' && <option value="rack">{language === 'en' ? 'Standard rack' : 'Standard-Hantelraster'}</option>}
                  {Array.from(new Set([slotDraft.stepKg, ...(massUnit === 'lbs' ? [2.5, 5, 10, 15, 25].map(n => toCanonicalWeight(n, massUnit)) : STEP_OPTIONS)])).sort((a,b) => a-b).map((st) => (
                    <option key={st} value={st}>
                      ±{formatWeight(st)} {massUnit}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Optional Per-Slot Progression (Progressive Disclosure) */}
            {(() => {
              const en = language === 'en';
              const selectedEx = exercisesMap.get(slotDraft.primaryExerciseId);
              const planStrat = planProgressionDefaults?.strategy ?? DEFAULT_PROGRESSION_STRATEGY;
              const planRir =
                typeof planProgressionDefaults?.targetRir === 'number'
                  ? planProgressionDefaults.targetRir
                  : null;
              const effectiveStrat =
                slotDraft.progressionMode === 'inherit' ? planStrat : slotDraft.progressionMode;
              const effectiveRir =
                slotDraft.targetRirMode === 'inherit'
                  ? planRir
                  : slotDraft.targetRirMode === 'none'
                    ? null
                    : slotDraft.targetRirMode;
              const hasOverride =
                slotDraft.progressionMode !== 'inherit' ||
                slotDraft.targetRirMode !== 'inherit' ||
                slotDraft.targetPercent1RmInput.trim().length > 0 ||
                slotDraft.reference1RmInput.trim().length > 0;
              const summaryLabel = (() => {
                const stratPart =
                  slotDraft.progressionMode === 'inherit'
                    ? `${en ? 'Plan' : 'Wie Plan'} (${strategyShortLabel(planStrat, en)})`
                    : strategyLabel(slotDraft.progressionMode, en);
                const rirPart =
                  typeof effectiveRir === 'number' ? `RIR ${effectiveRir}` : null;
                return [stratPart, rirPart].filter(Boolean).join(' · ');
              })();
              const est1Rm =
                selectedEx && effectiveStrat === 'percent_1rm' && isStrategyEligible('percent_1rm', selectedEx)
                  ? estimateReference1Rm(getHistoryForExercise(selectedEx.id, logs), {
                      weightUnit: selectedEx.weightUnit,
                      bodyweightFactor: selectedEx.bodyweightFactor,
                      isTimeBased: selectedEx.isTimeBased,
                    })
                  : undefined;
              const autoPct = deriveTargetPercent1Rm(slotDraft.minReps, effectiveRir);
              const chipCls = (on: boolean) =>
                'min-h-11 rounded-xl px-2.5 text-[13px] font-medium transition-colors active:opacity-75 disabled:opacity-35 ' +
                (on ? 'bg-[var(--app-action)] text-black' : 'bg-white/[0.055] text-white/85');

              return (
                <div className="rounded-2xl bg-white/[0.035] border border-white/[0.06] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={slotProgOpen}
                    onClick={() => {
                      haptics.detent();
                      setSlotProgOpen((v) => !v);
                    }}
                    className="min-h-11 w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.05]"
                  >
                    <span className="text-[13px] font-medium text-white">
                      {en ? 'Progression' : 'Progression'}
                    </span>
                    <span className="flex items-center gap-1.5 text-[12px] text-ink-secondary tabular-nums truncate">
                      <span className="truncate">{summaryLabel}</span>
                      {slotProgOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      )}
                    </span>
                  </button>

                  <MotionDisclosure open={slotProgOpen}>
                    <div className="border-t border-white/[0.06] px-3.5 py-3 space-y-3.5">
                      <div className="space-y-1.5">
                        <p className="text-[12px] text-ink-secondary">
                          {en ? 'Strategy' : 'Strategie'}
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            aria-pressed={slotDraft.progressionMode === 'inherit'}
                            className={chipCls(slotDraft.progressionMode === 'inherit')}
                            onClick={() => {
                              haptics.detent();
                              setSlotDraft((d) => (d ? { ...d, progressionMode: 'inherit' } : d));
                            }}
                          >
                            {en ? `Plan (${strategyShortLabel(planStrat, true)})` : `Wie Plan (${strategyShortLabel(planStrat, false)})`}
                          </button>
                          {(['double', 'linear_load', 'linear_reps', 'percent_1rm'] as const).map(
                            (strat) => {
                              const eligible = !selectedEx || isStrategyEligible(strat, selectedEx);
                              return (
                                <button
                                  key={strat}
                                  type="button"
                                  disabled={!eligible}
                                  aria-pressed={slotDraft.progressionMode === strat}
                                  className={chipCls(slotDraft.progressionMode === strat)}
                                  onClick={() => {
                                    haptics.detent();
                                    setSlotDraft((d) =>
                                      d ? { ...d, progressionMode: strat } : d,
                                    );
                                  }}
                                >
                                  {strategyLabel(strat, en)}
                                </button>
                              );
                            },
                          )}
                        </div>
                        <p className="text-[11.5px] leading-snug text-ink-secondary pt-0.5">
                          {strategyDescription(effectiveStrat, en)}
                        </p>
                        {selectedEx && !isStrategyEligible('percent_1rm', selectedEx) && (
                          <p className="text-[11px] text-ink-tertiary">
                            {selectedEx.isTimeBased
                              ? en
                                ? 'Timed exercises progress by hold duration.'
                                : 'Bei Zeitübungen wird die Haltedauer gesteigert.'
                              : en
                                ? '% of 1RM is only available for weighted lifts.'
                                : '% 1RM ist nur für freie und geführte Gewichtsübungen verfügbar.'}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-[12px] text-ink-secondary">
                          {en ? 'Target RIR · optional' : 'Ziel-RIR · optional'}
                        </p>
                        <div className={`grid gap-1 ${planRir !== null ? 'grid-cols-7' : 'grid-cols-6'}`}>
                          {planRir !== null && (
                            <button
                              type="button"
                              aria-pressed={slotDraft.targetRirMode === 'inherit'}
                              className={chipCls(slotDraft.targetRirMode === 'inherit')}
                              onClick={() => {
                                haptics.detent();
                                setSlotDraft((d) => (d ? { ...d, targetRirMode: 'inherit' } : d));
                              }}
                            >
                              {en ? 'Plan' : 'Plan'}
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={en ? 'No target RIR' : 'Kein Ziel-RIR'}
                            aria-pressed={
                              slotDraft.targetRirMode === 'none' ||
                              (planRir === null && slotDraft.targetRirMode === 'inherit')
                            }
                            className={chipCls(
                              slotDraft.targetRirMode === 'none' ||
                                (planRir === null && slotDraft.targetRirMode === 'inherit'),
                            )}
                            onClick={() => {
                              haptics.detent();
                              setSlotDraft((d) =>
                                d
                                  ? {
                                      ...d,
                                      targetRirMode: planRir !== null ? 'none' : 'inherit',
                                    }
                                  : d,
                              );
                            }}
                          >
                            –
                          </button>
                          {[0, 1, 2, 3, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              aria-label={`RIR ${n}`}
                              aria-pressed={slotDraft.targetRirMode === n}
                              className={chipCls(slotDraft.targetRirMode === n)}
                              onClick={() => {
                                haptics.detent();
                                setSlotDraft((d) => (d ? { ...d, targetRirMode: n } : d));
                              }}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>

                      {effectiveStrat === 'percent_1rm' &&
                        (!selectedEx || isStrategyEligible('percent_1rm', selectedEx)) && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[12px] text-ink-secondary mb-1">
                                  {en ? 'Target (% 1RM)' : 'Ziel (% 1RM)'}
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={50}
                                  max={95}
                                  step={0.5}
                                  placeholder={`${autoPct} %`}
                                  value={slotDraft.targetPercent1RmInput}
                                  onChange={(e) =>
                                    setSlotDraft((d) =>
                                      d ? { ...d, targetPercent1RmInput: e.target.value } : d,
                                    )
                                  }
                                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[12px] text-ink-secondary mb-1">
                                  {en ? `1RM (${massUnit})` : `Referenz-1RM (${massUnit})`}
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={1}
                                  max={1500}
                                  step={0.5}
                                  placeholder={en ? 'Auto' : 'Auto'}
                                  value={slotDraft.reference1RmInput}
                                  onChange={(e) =>
                                    setSlotDraft((d) =>
                                      d ? { ...d, reference1RmInput: e.target.value } : d,
                                    )
                                  }
                                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                                />
                              </div>
                            </div>
                            <p className="text-[11.5px] text-ink-secondary tabular-nums">
                              {est1Rm && est1Rm.valueKg > 0
                                ? en
                                  ? `Auto-estimated 1RM: ~${formatWeight(est1Rm.valueKg)} ${massUnit}${est1Rm.uncertain ? ' (rough)' : ''} · leave blank to use it.`
                                  : `Geschätztes 1RM: ~${formatWeight(est1Rm.valueKg)} ${massUnit}${est1Rm.uncertain ? ' (grob)' : ''} · leer lassen für Automatik.`
                                : en
                                  ? 'No recent history yet — enter a known 1RM or leave blank to calibrate on first session.'
                                  : 'Noch keine Historie — bekanntes 1RM eintragen oder leer lassen für Startkalibrierung.'}
                            </p>
                          </div>
                        )}

                      {hasOverride && (
                        <button
                          type="button"
                          onClick={() => {
                            haptics.detent();
                            setSlotDraft((d) =>
                              d
                                ? {
                                    ...d,
                                    progressionMode: 'inherit',
                                    targetRirMode: 'inherit',
                                    targetPercent1RmInput: '',
                                    reference1RmInput: '',
                                  }
                                : d,
                            );
                          }}
                          className="min-h-11 w-full rounded-xl bg-white/[0.04] text-[13px] font-medium text-[var(--app-action)] active:bg-white/[0.08]"
                        >
                          {en ? 'Reset to plan default' : 'Auf Planstandard zurücksetzen'}
                        </button>
                      )}
                    </div>
                  </MotionDisclosure>
                </div>
              );
            })()}

            {/* Personal Alternatives (Progressive Disclosure) */}
            {(() => {
              const en = language === 'en';
              const primaryEx = exercisesMap.get(slotDraft.primaryExerciseId);
              const savedIds = slotDraft.alternativeExerciseIds;
              const savedSet = new Set(savedIds);
              const altSummary =
                savedIds.length > 0
                  ? en
                    ? `${savedIds.length} saved`
                    : `${savedIds.length} gespeichert`
                  : en
                    ? 'Auto only'
                    : 'Nur Vorschläge';

              const pickerCandidates = primaryEx
                ? slotAltSearch.trim().length > 0
                  ? searchSwapExercises({
                      query: slotAltSearch,
                      currentExercise: primaryEx,
                      allExercises: exercises,
                      exercisesMap,
                      templates,
                      logs,
                      exclusions: {
                        excludedExerciseIds,
                        excludedMovements,
                        exercisePrefs,
                      },
                      sourceTemplateKey,
                      lang: language,
                      limit: 8,
                    }).filter((c) => !savedSet.has(c.exercise.id))
                  : getSwapRecommendations({
                      currentExercise: primaryEx,
                      slotAlternativeIds: [],
                      allExercises: exercises,
                      exercisesMap,
                      templates,
                      logs,
                      exclusions: {
                        excludedExerciseIds,
                        excludedMovements,
                        exercisePrefs,
                      },
                      sourceTemplateKey,
                      lang: language,
                      limit: 6,
                    }).recommended.filter((c) => !savedSet.has(c.exercise.id))
                : [];

              const moveAlt = (idx: number, delta: -1 | 1) => {
                const target = idx + delta;
                if (target < 0 || target >= savedIds.length) return;
                haptics.detent();
                setSlotDraft((d) => {
                  if (!d) return d;
                  const next = [...d.alternativeExerciseIds];
                  const [moved] = next.splice(idx, 1);
                  next.splice(target, 0, moved);
                  return { ...d, alternativeExerciseIds: next };
                });
              };

              const removeAlt = (id: string) => {
                haptics.detent();
                setSlotDraft((d) =>
                  d
                    ? {
                        ...d,
                        alternativeExerciseIds: d.alternativeExerciseIds.filter((x) => x !== id),
                      }
                    : d,
                );
              };

              const addAlt = (id: string) => {
                if (id === slotDraft.primaryExerciseId || savedSet.has(id)) return;
                haptics.detent();
                setSlotDraft((d) =>
                  d
                    ? {
                        ...d,
                        alternativeExerciseIds: [...d.alternativeExerciseIds, id],
                      }
                    : d,
                );
              };

              return (
                <div className="rounded-2xl bg-white/[0.035] border border-white/[0.06] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={slotAltsOpen}
                    onClick={() => {
                      haptics.detent();
                      setSlotAltsOpen((v) => !v);
                    }}
                    className="min-h-11 w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.05]"
                  >
                    <span className="text-[13px] font-medium text-white">
                      {en ? 'Personal alternatives' : 'Persönliche Alternativen'}
                    </span>
                    <span className="flex items-center gap-1.5 text-[12px] text-ink-secondary tabular-nums truncate">
                      <span className="truncate">{altSummary}</span>
                      {slotAltsOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      )}
                    </span>
                  </button>

                  <MotionDisclosure open={slotAltsOpen}>
                    <div className="border-t border-white/[0.06] px-3.5 py-3 space-y-3">
                      <p className="text-[11.5px] leading-snug text-ink-secondary">
                        {en
                          ? 'Shown first when equipment is busy during a workout. Each alternative keeps its own progression history.'
                          : 'Erscheinen im Training zuerst, wenn das Gerät besetzt ist. Jede Alternative behält ihre eigene Historie.'}
                      </p>

                      {savedIds.length > 0 ? (
                        <div className="rounded-xl bg-black/25 divide-y divide-white/[0.06] overflow-hidden">
                          {savedIds.map((altId, idx) => {
                            const altEx = exercisesMap.get(altId);
                            if (!altEx) return null;
                            return (
                              <div
                                key={altId}
                                className="flex items-center gap-1.5 pl-3 pr-1 py-1.5"
                              >
                                <span className="flex-1 text-[13.5px] text-white truncate">
                                  {localizeExerciseName(altEx.id, altEx.name, language)}
                                </span>
                                {savedIds.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      aria-label={en ? 'Move up' : 'Nach oben'}
                                      onClick={() => moveAlt(idx, -1)}
                                      className="h-11 w-9 flex items-center justify-center text-ink-secondary disabled:opacity-25 active:text-white"
                                    >
                                      <ChevronUp className="h-4 w-4" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === savedIds.length - 1}
                                      aria-label={en ? 'Move down' : 'Nach unten'}
                                      onClick={() => moveAlt(idx, 1)}
                                      className="h-11 w-9 flex items-center justify-center text-ink-secondary disabled:opacity-25 active:text-white"
                                    >
                                      <ChevronDown className="h-4 w-4" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  aria-label={en ? 'Remove alternative' : 'Alternative entfernen'}
                                  onClick={() => removeAlt(altId)}
                                  className="h-11 w-10 flex items-center justify-center text-ink-secondary active:text-accent-red"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[12px] text-ink-tertiary">
                          {en
                            ? 'No personal alternatives saved yet.'
                            : 'Noch keine persönlichen Alternativen gespeichert.'}
                        </p>
                      )}

                      <div className="space-y-2">
                        <div className="relative">
                          <input
                            type="search"
                            value={slotAltSearch}
                            onChange={(e) => setSlotAltSearch(e.target.value)}
                            placeholder={
                              en
                                ? 'Add alternative (search exercise)…'
                                : 'Alternative hinzufügen (suchen)…'
                            }
                            className="w-full rounded-xl bg-surface-2 pl-3 pr-9 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary"
                          />
                          {slotAltSearch && (
                            <button
                              type="button"
                              aria-label={en ? 'Clear search' : 'Suche leeren'}
                              onClick={() => setSlotAltSearch('')}
                              className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center text-ink-secondary"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        {pickerCandidates.length > 0 ? (
                          <div className="rounded-xl bg-white/[0.04] divide-y divide-white/[0.06] overflow-hidden">
                            {pickerCandidates.slice(0, 5).map((cand) => (
                              <button
                                key={cand.exercise.id}
                                type="button"
                                onClick={() => addAlt(cand.exercise.id)}
                                className="min-h-11 w-full px-3 py-2 flex items-center justify-between gap-2 text-left active:bg-white/[0.08]"
                              >
                                <div className="min-w-0">
                                  <p className="text-[13.5px] font-medium text-white truncate">
                                    {localizeExerciseName(
                                      cand.exercise.id,
                                      cand.exercise.name,
                                      language,
                                    )}
                                  </p>
                                  {cand.differences.length > 0 && (
                                    <p className="text-[11px] text-ink-tertiary truncate">
                                      {cand.differences.join(' · ')}
                                    </p>
                                  )}
                                </div>
                                <Plus className="h-4 w-4 shrink-0 text-[var(--app-action,#7eb2e8)]" />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[12px] text-ink-tertiary">
                            {en
                              ? 'No matching alternatives found.'
                              : 'Keine passenden Alternativen gefunden.'}
                          </p>
                        )}
                      </div>
                    </div>
                  </MotionDisclosure>
                </div>
              );
            })()}

            <button
              type="button"
              onClick={saveSlotEdit}
              className="w-full h-12 rounded-full bg-white text-[16px] font-semibold text-black mt-2"
            >
              {language === 'en' ? 'Save changes' : 'Änderung speichern'}
            </button>
            {(editingSlot?.template.slots.length ?? 0) > 1 && (
              <button
                type="button"
                onClick={() => void removeSlotFromTemplate()}
                className="w-full h-11 rounded-full bg-white/[0.06] text-[14px] font-medium text-accent-red flex items-center justify-center gap-1.5 active:bg-white/[0.12]"
              >
                <Trash2 className="h-4 w-4" />
                {language === 'en'
                  ? 'Remove from this workout'
                  : 'Aus dieser Einheit entfernen'}
              </button>
            )}
          </div>
        )}
      </ModalSheet>

      {/* Plan-Level Progression Default Sheet */}
      <ModalSheet
        open={planProgOpen}
        onClose={() => setPlanProgOpen(false)}
        title={language === 'en' ? 'Plan progression' : 'Plan-Progression'}
        subtitle={
          language === 'en'
            ? 'Applies to exercises without a custom slot setting'
            : 'Gilt für Übungen ohne eigene Slot-Einstellung'
        }
      >
        {(() => {
          const en = language === 'en';
          const planStrategies: Array<Exclude<ProgressionStrategy, 'percent_1rm'>> = [
            'double',
            'linear_load',
            'linear_reps',
          ];
          const isCustomPlan =
            (planProgressionDefaults?.strategy &&
              planProgressionDefaults.strategy !== DEFAULT_PROGRESSION_STRATEGY) ||
            typeof planProgressionDefaults?.targetRir === 'number';
          return (
            <div className="space-y-4 pb-2">
              <div className="space-y-2">
                <p className="text-[12px] text-ink-secondary">
                  {en ? 'Default strategy' : 'Standardstrategie'}
                </p>
                <div className="space-y-1.5">
                  {planStrategies.map((strat) => {
                    const active = planProgDraft.strategy === strat;
                    return (
                      <button
                        key={strat}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          haptics.detent();
                          setPlanProgDraft((d) => ({ ...d, strategy: strat }));
                        }}
                        className={`w-full rounded-2xl px-3.5 py-3 text-left border transition-colors active:opacity-80 ${
                          active
                            ? 'bg-white/[0.09] border-[var(--app-action)]'
                            : 'bg-white/[0.035] border-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold text-white">
                            {strategyLabel(strat, en)}
                            {strat === DEFAULT_PROGRESSION_STRATEGY && (
                              <span className="ml-1.5 text-[11px] font-medium text-ink-secondary">
                                ({en ? 'Default' : 'Standard'})
                              </span>
                            )}
                          </span>
                        </div>
                        <p className="mt-1 text-[12px] leading-snug text-ink-secondary">
                          {strategyDescription(strat, en)}
                        </p>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11.5px] text-ink-tertiary">
                  {en
                    ? '% of 1RM can be enabled per weighted exercise inside its slot editor. Your history stays intact when switching.'
                    : '% 1RM lässt sich gezielt pro geeigneter Übung im Slot-Editor aktivieren. Deine Historie bleibt bei jedem Wechsel erhalten.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-[12px] text-ink-secondary">
                  {en ? 'Default target RIR · optional' : 'Standard Ziel-RIR · optional'}
                </p>
                <div className="grid grid-cols-6 gap-1">
                  {[null, 0, 1, 2, 3, 4].map((n) => (
                    <button
                      key={String(n)}
                      type="button"
                      aria-label={n === null ? (en ? 'No target RIR' : 'Kein Ziel-RIR') : `RIR ${n}`}
                      aria-pressed={planProgDraft.targetRir === n}
                      onClick={() => {
                        haptics.detent();
                        setPlanProgDraft((d) => ({ ...d, targetRir: n }));
                      }}
                      className={`min-h-11 rounded-xl text-sm font-medium transition-colors active:opacity-75 ${
                        planProgDraft.targetRir === n
                          ? 'bg-[var(--app-action)] text-black'
                          : 'bg-white/[0.055] text-white/85'
                      }`}
                    >
                      {n ?? '–'}
                    </button>
                  ))}
                </div>
                <p className="text-[11.5px] text-ink-tertiary">
                  {en
                    ? 'Missing RIR logs never block workouts; logged RIR refines progression decisions.'
                    : 'Fehlende RIR-Werte blockieren nie; geloggtes RIR verfeinert die Empfehlung.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void savePlanProgression(false)}
                className="w-full h-12 rounded-full bg-white text-[16px] font-semibold text-black"
              >
                {en ? 'Save default' : 'Standard speichern'}
              </button>
              {isCustomPlan && (
                <button
                  type="button"
                  onClick={() => void savePlanProgression(true)}
                  className="w-full h-11 rounded-full bg-white/[0.06] text-[14px] font-medium text-ink-secondary active:bg-white/[0.12]"
                >
                  {en ? 'Restore Double Progression' : 'Auf Double Progression zurücksetzen'}
                </button>
              )}
            </div>
          );
        })()}
      </ModalSheet>

      {/* Unified Add / Create Exercise Sheet (Catalog <-> Custom) */}
      <ModalSheet
        open={exerciseHubOpen}
        onClose={closeExerciseHub}
        title={(() => {
          const lockedTpl = exerciseHubLockedTplId
            ? sortedTemplates.find((t) => t.id === exerciseHubLockedTplId)
            : undefined;
          const actionLabel =
            exerciseHubTab === 'custom'
              ? language === 'en'
                ? 'Create exercise'
                : 'Eigene Übung'
              : language === 'en'
                ? 'Add exercise'
                : 'Übung hinzufügen';
          return lockedTpl
            ? `${localizeTemplateText(lockedTpl.code, language)} · ${actionLabel}`
            : actionLabel;
        })()}
        subtitle={
          exerciseHubTab === 'catalog'
            ? language === 'en'
              ? '3 × 8–12 reps · 90s rest'
              : '3 × 8–12 Wdh. · 90 s Pause'
            : language === 'en'
              ? 'Available right away in your plan & swaps.'
              : 'Direkt im Plan & beim Tausch verfügbar.'
        }
      >
        {(() => {
          const activeTargetTpl =
            sortedTemplates.find((t) => t.id === (exerciseHubLockedTplId ?? newExTargetTplId)) ??
            sortedTemplates[0];
          const switchHubTab = (next: 'catalog' | 'custom') => {
            if (next === exerciseHubTab) return;
            haptics.selection();
            if (next === 'custom' && addSlotQuery.trim() && !newExName.trim()) {
              setNewExName(addSlotQuery.trim().slice(0, 72));
            }
            if (next === 'catalog' && !newExTargetTplId && sortedTemplates[0]) {
              setNewExTargetTplId(sortedTemplates[0].id);
            }
            setPendingDeleteCustom(null);
            setExerciseHubTab(next);
          };

          const eligible = exercises.filter((ex) => {
            if (ex.isArchived) return false;
            if (addSlotEquipFilter !== 'all' && inferExerciseEquipment(ex) !== addSlotEquipFilter) {
              return false;
            }
            return true;
          });
          const filtered = rankExercisesBySearch(
            eligible,
            addSlotQuery,
            (ex) => localizeExerciseName(ex.id, ex.name, language),
            (ex) => getMuscleLabel(ex.primaryMuscle, language),
          );
          const customMatches = filtered.filter((ex) => ex.isCustom);
          const catalogMatches = filtered.filter((ex) => !ex.isCustom);

          return (
            <div className="space-y-3.5 pb-2">
              <SlidingSegmentedControl
                index={exerciseHubTab === 'catalog' ? 0 : 1}
                count={2}
                role="tablist"
                label={language === 'en' ? 'Exercise source' : 'Übungsquelle'}
                className="relative grid grid-cols-2 rounded-full border border-white/[0.09] bg-white/[0.04] p-1"
                pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/2)] rounded-full segment-pill-inset"
                pillStyle={{ backgroundColor: 'var(--app-action)' }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={exerciseHubTab === 'catalog'}
                  onClick={() => switchHubTab('catalog')}
                  className="relative z-10 h-9 rounded-full text-[13px] font-semibold transition-colors"
                  style={{
                    color:
                      exerciseHubTab === 'catalog' ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
                  }}
                >
                  {language === 'en' ? 'Catalog' : 'Katalog'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={exerciseHubTab === 'custom'}
                  onClick={() => switchHubTab('custom')}
                  className="relative z-10 h-9 rounded-full text-[13px] font-semibold transition-colors"
                  style={{
                    color:
                      exerciseHubTab === 'custom' ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
                  }}
                >
                  {language === 'en' ? 'Create custom' : 'Eigene anlegen'}
                </button>
              </SlidingSegmentedControl>

              {/* Target workout selector when opened from Plan header (+ Übung) */}
              {!exerciseHubLockedTplId && sortedTemplates.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-tertiary px-1">
                    {language === 'en' ? 'Target workout' : 'Ziel-Einheit'}
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-7 [mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]">
                    {exerciseHubTab === 'custom' && (
                      <button
                        type="button"
                        onClick={() => setNewExTargetTplId('')}
                        className={`h-8 px-3 rounded-full text-[12px] font-semibold shrink-0 border transition-colors inline-flex items-center gap-1.5 ${
                          newExTargetTplId === ''
                            ? 'bg-white/[0.14] border-white/[0.24] text-white'
                            : 'bg-white/[0.04] border-white/[0.07] text-ink-secondary'
                        }`}
                      >
                        {newExTargetTplId === '' && (
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--app-action)' }}
                          />
                        )}
                        {language === 'en' ? 'Catalog only' : 'Nur im Katalog'}
                      </button>
                    )}
                    {sortedTemplates.map((tpl) => {
                      const selected =
                        exerciseHubTab === 'catalog'
                          ? activeTargetTpl?.id === tpl.id
                          : newExTargetTplId === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setNewExTargetTplId(tpl.id)}
                          className={`h-8 px-3 rounded-full text-[12px] font-semibold shrink-0 border transition-colors inline-flex items-center gap-1.5 ${
                            selected
                              ? 'bg-white/[0.14] border-white/[0.24] text-white'
                              : 'bg-white/[0.04] border-white/[0.07] text-ink-secondary'
                          }`}
                        >
                          {selected && (
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: 'var(--app-action)' }}
                            />
                          )}
                          {localizeTemplateText(tpl.code, language)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {exerciseHubTab === 'catalog' ? (
                <>
                  <input
                    type="search"
                    value={addSlotQuery}
                    onChange={(e) => setAddSlotQuery(e.target.value)}
                    placeholder={language === 'en' ? 'Search exercises…' : 'Übung suchen…'}
                    className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
                  />
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-7 [mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]">
                    {(
                      [
                        ['all', language === 'en' ? 'All' : 'Alle'],
                        ['machine', language === 'en' ? 'Machine' : 'Maschine'],
                        ['barbell', language === 'en' ? 'Barbell / EZ' : 'Langhantel / SZ'],
                        ['dumbbell', language === 'en' ? 'Dumbbell' : 'Kurzhantel'],
                        ['cable', language === 'en' ? 'Cable' : 'Kabel'],
                        ['bodyweight', language === 'en' ? 'Bodyweight' : 'Körpergewicht'],
                        ['band', language === 'en' ? 'Band' : 'Widerstandsband'],
                      ] as Array<['all' | EquipmentCategory, string]>
                    ).map(([cat, lbl]) => {
                      const activeCat = addSlotEquipFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setAddSlotEquipFilter(cat)}
                          className={`h-8 px-3 rounded-full text-[12px] font-semibold shrink-0 border transition-colors ${
                            activeCat
                              ? 'bg-white/[0.14] border-white/[0.24] text-white'
                              : 'bg-white/[0.04] border-white/[0.07] text-ink-secondary'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>

                  {pickerNotice && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3 py-2 text-[12px] text-ink-secondary">
                      <span className="truncate">{pickerNotice}</span>
                      <button
                        type="button"
                        onClick={() => setPickerNotice(null)}
                        className="text-[11px] font-semibold text-white/70 shrink-0"
                      >
                        OK
                      </button>
                    </div>
                  )}

                  <div data-dismiss-keyboard className="max-h-[42dvh] overflow-y-auto space-y-3 pr-0.5">
                    {customMatches.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-tertiary px-1">
                          {language === 'en'
                            ? `Custom exercises · ${customMatches.length}`
                            : `Eigene Übungen · ${customMatches.length}`}
                        </p>
                        <div className="rounded-2xl bg-white/[0.045] border border-white/[0.09] divide-y divide-white/[0.06] overflow-hidden">
                          {customMatches.map((ex) => {
                            const alreadyInTpl = activeTargetTpl
                              ? activeTargetTpl.slots.some((s) => s.primaryExerciseId === ex.id)
                              : false;
                            const isConfirming = pendingDeleteCustom?.ex.id === ex.id;
                            const usage = isConfirming ? pendingDeleteCustom.usage : null;
                            const blockedCode = usage?.soleSlotTemplateCodes[0];
                            const isDeleting = deletingCustomId === ex.id;

                            if (isConfirming && usage) {
                              const helperText = blockedCode
                                ? language === 'en'
                                  ? `Only exercise in ${localizeTemplateText(blockedCode, language)} — replace there first.`
                                  : `Einzige Übung in ${localizeTemplateText(blockedCode, language)} – dort zuerst ersetzen.`
                                : usage.templateCount > 0 && usage.logCount > 0
                                  ? language === 'en'
                                    ? `Removes from ${usage.templateCount} workout${usage.templateCount === 1 ? '' : 's'}. Past history stays.`
                                    : `Wird aus ${usage.templateCount} ${usage.templateCount === 1 ? 'Einheit' : 'Einheiten'} entfernt · Verlauf bleibt.`
                                  : usage.templateCount > 0
                                    ? language === 'en'
                                      ? `Also removes from ${usage.templateCount} workout${usage.templateCount === 1 ? '' : 's'}.`
                                      : `Wird auch aus ${usage.templateCount} ${usage.templateCount === 1 ? 'Einheit' : 'Einheiten'} entfernt.`
                                    : usage.logCount > 0
                                      ? language === 'en'
                                        ? 'Remove from catalog? Past workout history stays intact.'
                                        : 'Aus Katalog entfernen? Bisherige Trainings bleiben erhalten.'
                                      : language === 'en'
                                        ? 'Remove from your catalog?'
                                        : 'Aus deinem Katalog entfernen?';

                              return (
                                <div
                                  key={ex.id}
                                  className="px-3.5 py-3 bg-accent-red/[0.07] space-y-2.5"
                                >
                                  <div className="min-w-0">
                                    <p className="text-[13.5px] font-semibold text-white truncate">
                                      {localizeExerciseName(ex.id, ex.name, language)}
                                    </p>
                                    <p className="text-[11.5px] text-ink-secondary leading-snug mt-0.5">
                                      {helperText}
                                    </p>
                                  </div>
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setPendingDeleteCustom(null)}
                                      className="h-8 px-3 rounded-full bg-white/[0.08] border border-white/[0.10] text-[12px] font-medium text-ink-secondary active:bg-white/[0.14]"
                                    >
                                      {language === 'en' ? 'Cancel' : 'Abbrechen'}
                                    </button>
                                    {!blockedCode && (
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => void confirmDeleteCustomExercise()}
                                        className="h-8 px-3.5 rounded-full bg-accent-red/20 border border-accent-red/35 text-[12px] font-semibold text-accent-red active:bg-accent-red/30 disabled:opacity-50"
                                      >
                                        {isDeleting
                                          ? '…'
                                          : language === 'en'
                                            ? 'Remove'
                                            : 'Entfernen'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div key={ex.id} className="flex items-center">
                                <button
                                  type="button"
                                  disabled={!activeTargetTpl}
                                  onClick={() =>
                                    activeTargetTpl && void appendExerciseToTemplate(activeTargetTpl, ex.id)
                                  }
                                  className="flex-1 min-w-0 px-3.5 py-3 text-left flex items-center justify-between gap-2 active:bg-white/[0.08] transition-colors disabled:opacity-50"
                                >
                                  <div className="min-w-0">
                                    <p className="text-[14px] font-medium text-white truncate">
                                      {localizeExerciseName(ex.id, ex.name, language)}
                                    </p>
                                    <p className="text-[11.5px] text-ink-secondary">
                                      {getMuscleLabel(ex.primaryMuscle, language)}
                                      {alreadyInTpl
                                        ? language === 'en'
                                          ? ' · Already in workout'
                                          : ' · Bereits enthalten'
                                        : ''}
                                    </p>
                                  </div>
                                  <Plus
                                    className="h-4 w-4 shrink-0"
                                    style={{ color: 'var(--app-action)' }}
                                  />
                                </button>
                                <div className="w-px h-5 bg-white/[0.08] shrink-0" />
                                <button
                                  type="button"
                                  onClick={() => void startDeleteCustomExercise(ex)}
                                  aria-label={
                                    language === 'en'
                                      ? `Remove ${ex.name}`
                                      : `${ex.name} entfernen`
                                  }
                                  className="w-11 h-11 shrink-0 flex items-center justify-center text-ink-tertiary active:text-accent-red active:bg-accent-red/12 transition-colors"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {catalogMatches.length > 0 && (
                      <div className="space-y-1.5">
                        {customMatches.length > 0 && (
                          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-tertiary px-1">
                            {language === 'en' ? 'Catalog' : 'Katalog'}
                          </p>
                        )}
                        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
                          {catalogMatches.map((ex) => {
                            const alreadyInTpl = activeTargetTpl
                              ? activeTargetTpl.slots.some((s) => s.primaryExerciseId === ex.id)
                              : false;
                            return (
                              <button
                                key={ex.id}
                                type="button"
                                disabled={!activeTargetTpl}
                                onClick={() =>
                                  activeTargetTpl && void appendExerciseToTemplate(activeTargetTpl, ex.id)
                                }
                                className="w-full px-3.5 py-3 text-left flex items-center justify-between gap-2 active:bg-white/[0.08] disabled:opacity-50"
                              >
                                <div className="min-w-0">
                                  <p className="text-[14px] font-medium text-white truncate">
                                    {localizeExerciseName(ex.id, ex.name, language)}
                                  </p>
                                  <p className="text-[11.5px] text-ink-secondary">
                                    {getMuscleLabel(ex.primaryMuscle, language)}
                                    {alreadyInTpl
                                      ? language === 'en'
                                        ? ' · Already in workout'
                                        : ' · Bereits enthalten'
                                      : ''}
                                  </p>
                                </div>
                                <Plus className="h-4 w-4 shrink-0" style={{ color: 'var(--app-action)' }} />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {customMatches.length === 0 && catalogMatches.length === 0 && (
                      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] px-4 py-5 text-center space-y-2.5">
                        <p className="text-[13px] text-ink-secondary">
                          {language === 'en'
                            ? 'No matching exercise in catalog.'
                            : 'Keine passende Übung gefunden.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => switchHubTab('custom')}
                          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white/[0.08] border border-white/[0.12] text-[12.5px] font-semibold text-white active:bg-white/[0.14]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {addSlotQuery.trim()
                            ? language === 'en'
                              ? `Create “${addSlotQuery.trim().slice(0, 28)}”`
                              : `„${addSlotQuery.trim().slice(0, 28)}“ anlegen`
                            : language === 'en'
                              ? 'Create custom exercise'
                              : 'Eigene Übung anlegen'}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-3.5 pt-0.5">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-1.5">
                      {language === 'en' ? 'Exercise name' : 'Übungsname'}
                    </label>
                    <input
                      type="text"
                      value={newExName}
                      maxLength={72}
                      onChange={(e) => setNewExName(e.target.value)}
                      placeholder={
                        language === 'en' ? 'e.g. Landmine Press' : 'z. B. Technogym Chest Press'
                      }
                      className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-3 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-1.5">
                      {language === 'en' ? 'Equipment' : 'Gerätetyp'}
                    </label>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-7 [mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]">
                      {(
                        [
                          ['machine', language === 'en' ? 'Machine' : 'Maschine'],
                          ['barbell', language === 'en' ? 'Barbell / EZ' : 'Langhantel / SZ'],
                          ['dumbbell', language === 'en' ? 'Dumbbell' : 'Kurzhantel'],
                          ['cable', language === 'en' ? 'Cable' : 'Kabel'],
                          ['bodyweight', language === 'en' ? 'Bodyweight' : 'Körpergewicht'],
                          ['band', language === 'en' ? 'Band' : 'Widerstandsband'],
                        ] as Array<[EquipmentCategory, string]>
                      ).map(([eq, lbl]) => {
                        const activeEq = newExEquipment === eq;
                        return (
                          <button
                            key={eq}
                            type="button"
                            onClick={() => selectNewExEquipment(eq)}
                            className={`h-8 px-3 rounded-full text-[12px] font-semibold shrink-0 border transition-colors inline-flex items-center gap-1.5 ${
                              activeEq
                                ? 'bg-white/[0.14] border-white/[0.24] text-white'
                                : 'bg-white/[0.04] border-white/[0.07] text-ink-secondary'
                            }`}
                          >
                            {activeEq && (
                              <span
                                className="h-1.5 w-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: 'var(--app-action)' }}
                              />
                            )}
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-1.5">
                        {language === 'en' ? 'Target muscle' : 'Zielmuskel'}
                      </label>
                      <div className="relative h-[48px] rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 flex items-center justify-between gap-2 focus-within:ring-2 focus-within:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]">
                        <span className="text-[15px] text-white truncate">
                          {getMuscleLabel(newExMuscle, language)}
                        </span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                        <select
                          aria-label={language === 'en' ? 'Target muscle' : 'Zielmuskel'}
                          value={newExMuscle}
                          onChange={(e) => {
                            const next = e.target.value as MuscleGroup;
                            setNewExMuscle(next);
                            setNewExSecondary((prev) => prev.filter((m) => m !== next));
                          }}
                          className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                        >
                          {(Object.keys(MUSCLE_LABELS) as MuscleGroup[]).map((k) => (
                            <option key={k} value={k} className="bg-[#18181b] text-white">
                              {getMuscleLabel(k, language)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-1.5">
                        {language === 'en' ? 'Weight step' : 'Steigerungsschritt'}
                      </label>
                      <div className="relative h-[48px] rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 flex items-center justify-between gap-2 focus-within:ring-2 focus-within:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]">
                        <span className="text-[15px] text-white tabular-nums whitespace-nowrap">
                          ±{formatWeight(newExStep)} {massUnit}
                        </span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                        <select
                          aria-label={language === 'en' ? 'Weight step' : 'Steigerungsschritt'}
                          value={newExStep}
                          onChange={(e) => setNewExStep(Number(e.target.value))}
                          className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                        >
                          {Array.from(new Set([newExStep, ...(massUnit === 'lbs' ? [2.5, 5, 10, 15, 25].map(n => toCanonicalWeight(n, massUnit)) : STEP_OPTIONS)])).sort((a,b) => a-b).map((st) => (
                            <option key={st} value={st} className="bg-[#18181b] text-white">
                              ±{formatWeight(st)} {massUnit}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-1.5">
                      {language === 'en' ? 'Weight type' : 'Gewichtsart'}
                    </label>
                    <div className="relative h-[48px] rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 flex items-center justify-between gap-2 focus-within:ring-2 focus-within:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]">
                      <span className="text-[15px] text-white truncate">
                        {newExUnit === 'total'
                          ? language === 'en'
                            ? 'Machine / Total'
                            : 'Gerät / Gesamt'
                          : newExUnit === 'per_hand'
                            ? language === 'en'
                              ? 'Dumbbell (per hand)'
                              : 'Kurzhantel (pro Hand)'
                            : newExUnit === 'bodyweight_plus'
                              ? language === 'en'
                                ? 'Bodyweight + load'
                                : 'Körpergewicht + Zusatz'
                              : language === 'en'
                                ? 'Assisted (Pull-up/Dip)'
                                : 'Gegengewicht / Hilfe'}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                      <select
                        aria-label={language === 'en' ? 'Weight type' : 'Gewichtsart'}
                        value={newExUnit}
                        onChange={(e) => setNewExUnit(e.target.value as WeightUnit)}
                        className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                      >
                        <option value="total" className="bg-[#18181b] text-white">
                          {language === 'en' ? 'Machine / Total' : 'Gerät / Gesamt'}
                        </option>
                        <option value="per_hand" className="bg-[#18181b] text-white">
                          {language === 'en' ? 'Dumbbell (per hand)' : 'Kurzhantel (pro Hand)'}
                        </option>
                        <option value="bodyweight_plus" className="bg-[#18181b] text-white">
                          {language === 'en' ? 'Bodyweight + load' : 'Körpergewicht + Zusatz'}
                        </option>
                        <option value="assisted" className="bg-[#18181b] text-white">
                          {language === 'en' ? 'Assisted (Pull-up/Dip)' : 'Gegengewicht / Hilfe'}
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => { haptics.detent(); setNewExUnilateral((v) => !v); }}
                      className="w-full h-11 rounded-2xl text-[13.5px] font-medium border transition-colors"
                      style={
                        newExUnilateral
                          ? {
                              borderColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.55)',
                              backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.16)',
                              color: '#ffffff',
                            }
                          : {
                              borderColor: 'rgba(255, 255, 255, 0.09)',
                              backgroundColor: 'rgba(255, 255, 255, 0.04)',
                              color: 'rgba(255, 255, 255, 0.68)',
                            }
                      }
                    >
                      {m.workout.unilateral}
                    </button>
                    <button
                      type="button"
                      onClick={() => { haptics.detent(); setNewExTimeBased((v) => !v); }}
                      className="w-full h-11 rounded-2xl text-[13.5px] font-medium border transition-colors"
                      style={
                        newExTimeBased
                          ? {
                              borderColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.55)',
                              backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.16)',
                              color: '#ffffff',
                            }
                          : {
                              borderColor: 'rgba(255, 255, 255, 0.09)',
                              backgroundColor: 'rgba(255, 255, 255, 0.04)',
                              color: 'rgba(255, 255, 255, 0.68)',
                            }
                      }
                    >
                      {language === 'en' ? 'Time (sec)' : 'Zeit (Sek.)'}
                    </button>
                  </div>

                  {/* Optional collapsible secondary muscles for accurate 3D Atlas & symmetry on custom compounds */}
                  <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => { haptics.selection(); setNewExMoreOpen((v) => !v); }}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
                    >
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-medium text-white/85">
                          {language === 'en' ? 'Secondary muscles (optional)' : 'Nebenmuskeln (optional)'}
                        </p>
                        {newExSecondary.length > 0 && (
                          <p className="text-[11px] text-ink-secondary truncate mt-0.5">
                            {newExSecondary.map((m) => getMuscleLabel(m, language)).join(' · ')}
                          </p>
                        )}
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-ink-tertiary transition-transform ${
                          newExMoreOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    <MotionDisclosure open={newExMoreOpen}>
                      <div className="px-3.5 pb-3 pt-0.5 space-y-2 border-t border-white/[0.06]">
                        <p className="text-[11px] text-ink-tertiary pt-2">
                          {language === 'en'
                            ? 'Up to 3 supporting muscles (0.5× sets in 3D Atlas).'
                            : 'Bis zu 3 Hilfsmuskeln (zählen 0,5× im 3D-Atlas).'}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(Object.keys(MUSCLE_LABELS) as MuscleGroup[])
                            .filter((k) => k !== newExMuscle)
                            .map((k) => {
                              const picked = newExSecondary.includes(k);
                              return (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() => toggleNewExSecondary(k)}
                                  className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium border transition-colors ${
                                    picked
                                      ? 'bg-white/[0.14] border-white/[0.25] text-white'
                                      : 'bg-white/[0.04] border-white/[0.07] text-ink-secondary'
                                  }`}
                                >
                                  {getMuscleLabel(k, language)}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    </MotionDisclosure>
                  </div>

                  <button
                    type="button"
                    disabled={!newExName.trim()}
                    onClick={createCustomExercise}
                    className="w-full h-12 rounded-full bg-white text-[15.5px] font-semibold text-black active:scale-[0.98] transition-transform mt-1 disabled:opacity-40"
                  >
                    {newExTargetTplId
                      ? language === 'en'
                        ? 'Save & add to workout'
                        : 'Speichern & in Einheit einfügen'
                      : language === 'en'
                        ? 'Save to catalog'
                        : 'Im Katalog speichern'}
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </ModalSheet>

      <CardioPickerSheet
        open={cardioSheet !== null}
        onClose={() => setCardioSheet(null)}
        lang={language}
        modeVariant="plan"
        initialValue={cardioSheet?.editingBlock}
        onSave={(payload) => {
          if (!cardioSheet) return;
          void saveCardioBlockForTemplate(
            cardioSheet.template,
            payload,
            cardioSheet.editingBlock?.id,
          );
        }}
        onDelete={
          cardioSheet?.editingBlock
            ? () =>
                void removeCardioBlockForTemplate(
                  cardioSheet.template,
                  cardioSheet.editingBlock!.id,
                )
            : undefined
        }
      />

      {/* CSV Import Preview & Exercise Mapping Sheet */}
      <ModalSheet
        open={csvPreview !== null}
        onClose={() => {
          if (!csvImporting) { setCsvPreview(null); setCsvRaw(''); setCsvOverrides({}); }
        }}
        title={
          csvPreview?.format === 'hevy'
            ? 'Hevy CSV'
            : csvPreview?.format === 'strong'
              ? 'Strong CSV'
              : language === 'en'
                ? 'Workout CSV Import'
                : 'Trainings-CSV importieren'
        }
        subtitle={
          language === 'en'
            ? 'Existing logs stay untouched · duplicates are skipped automatically.'
            : 'Bestehende Daten bleiben erhalten · Duplikate werden automatisch übersprungen.'
        }
      >
        {csvPreview && (
          <div className="space-y-3.5 pb-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-2.5 text-center">
                <p className="text-[18px] font-bold text-white tabular-nums">
                  {csvPreview.newWorkoutCount}
                </p>
                <p className="text-[11px] text-ink-secondary">
                  {language === 'en' ? 'New sessions' : 'Neue Trainings'}
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-2.5 text-center">
                <p className="text-[18px] font-bold text-white tabular-nums">
                  {csvPreview.totalWorkingSets}
                </p>
                <p className="text-[11px] text-ink-secondary">
                  {language === 'en' ? 'Working sets' : 'Arbeitssätze'}
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-2.5 text-center">
                <p className="text-[18px] font-bold text-white tabular-nums">
                  {csvPreview.mappings.length}
                </p>
                <p className="text-[11px] text-ink-secondary">
                  {language === 'en' ? 'Exercises' : 'Übungen'}
                </p>
              </div>
            </div>

            {(csvPreview.duplicateWorkoutCount > 0 || csvPreview.skippedWarmupSets > 0) && (
              <p className="text-[12px] text-ink-secondary px-1">
                {csvPreview.duplicateWorkoutCount > 0 && (
                  <span>
                    {language === 'en'
                      ? `${csvPreview.duplicateWorkoutCount} duplicate session(s) skipped`
                      : `${csvPreview.duplicateWorkoutCount} bereits vorhandene Einheit(en) übersprungen`}
                  </span>
                )}
                {csvPreview.duplicateWorkoutCount > 0 && csvPreview.skippedWarmupSets > 0 && ' · '}
                {csvPreview.skippedWarmupSets > 0 && (
                  <span>
                    {language === 'en'
                      ? `${csvPreview.skippedWarmupSets} warmup sets ignored`
                      : `${csvPreview.skippedWarmupSets} Aufwärmsätze ignoriert`}
                  </span>
                )}
              </p>
            )}

            <CsvReview csvPreview={csvPreview} exercises={exercises} csvOverrides={csvOverrides}
              setCsvOverrides={setCsvOverrides} unit={csvUnit} onUnit={setCsvUnit} />

            <button
              type="button"
              disabled={csvPreview.newWorkoutCount === 0 || csvImporting || (csvPreview.requiresUnit && !csvUnit)}
              onClick={() => void handleConfirmCsvImport()}
              className="w-full h-12 rounded-full bg-white text-[15px] font-semibold text-black disabled:opacity-40 active:scale-[0.98] transition-transform"
            >
              {csvPreview.newWorkoutCount === 0
                ? language === 'en'
                  ? 'All sessions already imported'
                  : 'Alle Trainings bereits vorhanden'
                : language === 'en'
                  ? `Import ${csvPreview.newWorkoutCount} workout${csvPreview.newWorkoutCount === 1 ? '' : 's'}`
                  : `${csvPreview.newWorkoutCount} ${csvPreview.newWorkoutCount === 1 ? 'Training' : 'Trainings'} importieren`}
            </button>
          </div>
        )}
      </ModalSheet>

      {/* Reset Plan Confirmation */}
      <ModalSheet
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title={language === 'en' ? 'Restore default plan?' : 'Standardplan wiederherstellen?'}
        subtitle={
          language === 'en'
            ? 'Your logged workouts and body metrics stay 100% safe.'
            : 'Deine geloggten Trainings und Körperwerte bleiben zu 100 % erhalten.'
        }
      >
        <div className="space-y-2.5 pb-2">
          <button
            type="button"
            onClick={handleResetPlanOnly}
            className="w-full h-12 rounded-full bg-accent-red text-[15px] font-semibold text-white"
          >
            {language === 'en' ? 'Yes, restore defaults' : 'Ja, Standardwerte setzen'}
          </button>
          <button
            type="button"
            onClick={() => setResetConfirmOpen(false)}
            className="w-full h-12 rounded-full bg-white/[0.08] text-[15px] font-medium text-white"
          >
            {language === 'en' ? 'Cancel' : 'Abbrechen'}
          </button>
        </div>
      </ModalSheet>

      <TrainingBlockSheet
        open={blockSheetOpen}
        onClose={() => setBlockSheetOpen(false)}
        plan={activePlan}
        logs={logs}
        exercises={exercises}
        exercisesMap={exercisesMap}
        excludedExerciseIds={excludedExerciseIds}
        excludedMovements={excludedMovements}
        exercisePrefs={exercisePrefs}
        userBodyweightKg={userBodyweightKg}
        onChooseLowSleepForToday={onChooseLowSleep}
        onStatusMessage={setStatusMessage}
      />
      </>}
    </div>
  );
};
