import { useSortableRows } from '../ui/useSortableRows';
import { MotionDisclosure } from '../ui/MotionDisclosure';
import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';
import React, { useMemo, useRef, useState } from 'react';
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
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { markLocalStateDirty } from '../../cloud/syncEngine';
import { db } from '../../db/database';
import {
  mirrorScheduleStateToActivePlan,
  mirrorTemplateToActivePlan,
} from '../../db/planSync';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import {
  buildImportPayload,
  exportWorkoutsToCsv,
  parseWorkoutCsv,
  type CsvImportPreview,
} from '../../engine/csvTransfer';
import {
  computeIntervalTotalMinutes,
  formatCardioBrief,
  type PlannedCardioBlock,
} from '../../engine/cardio';
import { haptics, setHapticsEnabled } from '../../engine/haptics';
import { playTimerChime, unlockAudio } from '../../engine/hardware';
import { formatWeight } from '../../engine/progression';
import { toLocalDateKey } from '../../engine/schedule';
import {
  estimateWorkoutMinutes,
  exportFullBackup,
  getLatestUserBodyweightKg,
  importFullBackup,
} from '../../engine/workoutActions';
import {
  inferExerciseEquipment,
  matchesExerciseSearch,
  MUSCLE_LABELS,
  type AppSettings,
  type EquipmentCategory,
  type Exercise,
  type MuscleGroup,
  type TemplateSlot,
  type WeightUnit,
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
  settings: AppSettings;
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
  onChangePreviewLoadPreset?: (preset: PreviewLoadPreset) => void;
  hasAnyPreviewOverride?: boolean;
  onResetPreview?: () => void;
  onOpenLook?: () => void;
  onOpenDesignLab?: () => void;
  onOpenOnboarding?: () => void;
}

const STEP_OPTIONS = [1, 1.25, 2, 2.5, 5];
const BODY_FORM_ORDER: Array<'male' | 'female' | 'neutral'> = ['male', 'female', 'neutral'];
const DEMO_MODE_ORDER: DemoProfileKind[] = ['real', 'male', 'female'];

export const PlanAndDataView: React.FC<PlanAndDataViewProps> = ({
  templates,
  exercises,
  exercisesMap,
  settings,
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
  onChangePreviewLoadPreset,
  hasAnyPreviewOverride = false,
  onResetPreview,
  onOpenLook,
  onOpenDesignLab,
  onOpenOnboarding,
}) => {
  const { m, language } = useI18n();
  const [devSheetOpen, setDevSheetOpen] = useState(false);
  const devTapTimesRef = useRef<number[]>([]);

  const handleVersionTap = () => {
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

  const [expandedId, setExpandedId] = useState<string>('torso_a');
  const [editingSlot, setEditingSlot] = useState<{
    template: WorkoutTemplate;
    slot: TemplateSlot;
  } | null>(null);
  const [slotDraft, setSlotDraft] = useState<{
    targetSets: number;
    minReps: number;
    maxReps: number;
    restSeconds: number;
    stepKg: number;
    primaryExerciseId: string;
  } | null>(null);

  const [newExOpen, setNewExOpen] = useState(false);
  const [newExName, setNewExName] = useState('');
  const [newExMuscle, setNewExMuscle] = useState<MuscleGroup>('chest_upper');
  const [newExUnit, setNewExUnit] = useState<WeightUnit>('total');
  const [newExStep, setNewExStep] = useState<number>(2.5);
  const [newExUnilateral, setNewExUnilateral] = useState(false);
  const [newExTargetTplId, setNewExTargetTplId] = useState<string>('');
  const [addSlotTpl, setAddSlotTpl] = useState<WorkoutTemplate | null>(null);
  const [addSlotQuery, setAddSlotQuery] = useState('');
  const [addSlotEquipFilter, setAddSlotEquipFilter] = useState<'all' | EquipmentCategory>('all');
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
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const [csvOverrides, setCsvOverrides] = useState<Record<string, string | null>>({});
  const [csvImporting, setCsvImporting] = useState(false);
  const [section, setSection] = useState<'plan' | 'settings'>('plan');
  const sortable = useSortableRows();

  const openSlotEditor = (template: WorkoutTemplate, slot: TemplateSlot) => {
    const ex = exercisesMap.get(slot.primaryExerciseId);
    setEditingSlot({ template, slot });
    setSlotDraft({
      targetSets: slot.targetSets,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      restSeconds: slot.restSeconds,
      stepKg: ex?.stepKg ?? 2.5,
      primaryExerciseId: slot.primaryExerciseId,
    });
  };

  const saveSlotEdit = async () => {
    if (!editingSlot || !slotDraft) return;
    const { template, slot } = editingSlot;
    const updatedSlots = template.slots.map((s) =>
      s.slotId === slot.slotId
        ? {
            ...s,
            primaryExerciseId: slotDraft.primaryExerciseId,
            targetSets: Math.max(1, Math.min(8, slotDraft.targetSets)),
            minReps: Math.max(1, slotDraft.minReps),
            maxReps: Math.max(slotDraft.minReps, slotDraft.maxReps),
            restSeconds: Math.max(30, slotDraft.restSeconds),
          }
        : s,
    );

    const ex = exercisesMap.get(slotDraft.primaryExerciseId);
    const updatedTpl: WorkoutTemplate = { ...template, slots: updatedSlots };
    await db.transaction(
      'rw',
      [db.templates, db.exercises, db.settings, db.profiles, db.plans],
      async () => {
        await db.templates.put(updatedTpl);
        await mirrorTemplateToActivePlan(updatedTpl);
        if (ex && ex.stepKg !== slotDraft.stepKg) {
          await db.exercises.put({ ...ex, stepKg: slotDraft.stepKg });
        }
      },
    );

    haptics.stoneClick();
    setEditingSlot(null);
    setSlotDraft(null);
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
    const newSlot: TemplateSlot = {
      slotId: `slot_${exerciseId}_${Date.now()}`,
      primaryExerciseId: exerciseId,
      alternativeExerciseIds: [],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      restSeconds: 90,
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
    setAddSlotTpl(null);
    setAddSlotQuery('');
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
    const trimmed = newExName.trim();
    if (!trimmed) return;
    const id = `custom_${Date.now()}`;
    const targetTpl = newExTargetTplId
      ? sortedTemplates.find((t) => t.id === newExTargetTplId)
      : undefined;

    await db.transaction(
      'rw',
      [db.exercises, db.templates, db.settings, db.profiles, db.plans],
      async () => {
        await db.exercises.put({
          id,
          name: trimmed,
          primaryMuscle: newExMuscle,
          secondaryMuscles: [],
          weightUnit: newExUnit,
          isUnilateral: newExUnilateral,
          stepKg: newExStep,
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
            minReps: 8,
            maxReps: 12,
            restSeconds: 90,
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
    setNewExOpen(false);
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
      const preview = parseWorkoutCsv(text, exercises, existingLogs);
      if (preview.format === 'unknown' || preview.workouts.length === 0) {
        setStatusMessage(
          preview.warnings[0] ??
            (language === 'en'
              ? 'Could not read workouts from this CSV file.'
              : 'Keine Trainings in dieser CSV-Datei erkannt.'),
        );
        return;
      }
      const initialOverrides: Record<string, string | null> = {};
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
    if (!csvPreview || csvImporting) return;
    setCsvImporting(true);
    try {
      const [existingLogs, allMetrics] = await Promise.all([
        db.workoutLogs.toArray(),
        db.bodyMetrics.toArray(),
      ]);
      const scopedMetrics = settings.activeProfileId
        ? allMetrics.filter(
            (metric) => !metric.profileId || metric.profileId === settings.activeProfileId,
          )
        : allMetrics;
      const userBodyweightKg = getLatestUserBodyweightKg(
        scopedMetrics,
        bodyForm === 'female',
      );
      const { newLogs, newExercises } = buildImportPayload({
        preview: csvPreview,
        mappingOverrides: csvOverrides,
        catalog: exercises,
        existingLogs,
        profileId: settings.activeProfileId,
        userBodyweightKg,
      });

      await db.transaction('rw', [db.workoutLogs, db.exercises], async () => {
        if (newExercises.length > 0) {
          await db.exercises.bulkPut(newExercises);
        }
        if (newLogs.length > 0) {
          await db.workoutLogs.bulkPut(newLogs);
        }
      });

      const totalSets = newLogs.reduce((acc, l) => acc + l.totalSets, 0);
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
    await db.transaction(
      'rw',
      [db.templates, db.exercises, db.settings, db.profiles, db.plans],
      async () => {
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
    <div className="mx-auto max-w-md px-4 pt-safe pb-28 space-y-4">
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
          onClick={() => setSection('plan')}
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
      <div className="flex items-center justify-between gap-3 px-1 pt-1 cascade-2">
        <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-white/80">
          {language === 'en' ? 'Your workouts' : 'Deine Einheiten'}
        </h2>
        <button
          type="button"
          onClick={() => {
            setNewExTargetTplId(
              sortedTemplates.some((t) => t.id === expandedId)
                ? expandedId
                : sortedTemplates[0]?.id ?? '',
            );
            setNewExOpen(true);
          }}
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
                    · ~{estimateWorkoutMinutes(tpl.slots, 'normal', exercisesMap, tpl.cardioBlocks)}{' '}
                    {m.common.minShort}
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
                              {slot.targetSets} × {slot.minReps}–{slot.maxReps}{' '}
                              {m.common.repsShort} · {m.workout.rest}{' '}
                              {Math.floor(slot.restSeconds / 60)}:
                              {String(slot.restSeconds % 60).padStart(2, '0')} ·{' '}
                              <span className="whitespace-nowrap">
                                ±{formatWeight(ex?.stepKg ?? 2.5)} kg
                              </span>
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
                      onClick={() => {
                        setAddSlotQuery('');
                        setAddSlotTpl(tpl);
                      }}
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

      {onOpenOnboarding && (
        <button
          type="button"
          onClick={onOpenOnboarding}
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
                  ? 'Plan finder, 10 templates, or custom split · your workout history & weights stay intact'
                  : 'Plan-Finder, 10 Vorlagen oder eigener Split · Verlauf, Rekorde & Gewichte bleiben erhalten'}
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
      {onOpenLook && <StoneLookRow stone={stone} onOpen={onOpenLook} />}

      {/* Audio, Language & Backup Settings */}
      <section className="apple-surface rounded-[24px] p-4 space-y-3 cascade-3">
        <h2 className="text-[17px] font-semibold text-white">
          {m.settings.sectionTitle}
        </h2>

        <CloudAccountSection onStatus={setStatusMessage} />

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
                    void db.settings.put({ ...settings, language: code });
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
              className="rounded-xl bg-white/[0.03] border border-white/[0.07]"
              summaryClassName="flex items-center justify-between w-full cursor-pointer list-none px-3 py-2.5 text-[12.5px] font-semibold text-white/90"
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
                          [1, '1 · Quarz'],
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
              void db.settings.put({ ...settings, preferredFreeWeekdays: next });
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
                  playTimerChime(true, settings.soundVolume ?? 0.75);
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
                  void db.settings.put({
                    ...settings,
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
                value={Math.round((settings.soundVolume ?? 0.75) * 100)}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  void db.settings.put({
                    ...settings,
                    soundVolume: Math.round(pct) / 100,
                  });
                }}
                onPointerUp={() => {
                  unlockAudio();
                  playTimerChime(true, settings.soundVolume ?? 0.75);
                }}
                aria-label="Signalton-Lautstärke"
                className="flex-1 h-1.5 accent-white cursor-pointer"
              />
              <span className="w-9 text-right text-[11px] font-semibold text-white tabular-nums">
                {Math.round((settings.soundVolume ?? 0.75) * 100)}%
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
                void db.settings.put({
                  ...settings,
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

        <div className="grid grid-cols-2 gap-2.5">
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
            onClick={() => fileInputRef.current?.click()}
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
        <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--app-action)' }}
              />
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-white">
                  {language === 'en'
                    ? 'CSV Import & Export'
                    : 'CSV-Import & -Export'}
                </p>
                <p className="text-[11px] text-ink-secondary">
                  {language === 'en'
                    ? 'Hevy, Strong & own workout CSVs'
                    : 'Hevy, Strong & eigene Trainings-CSVs'}
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => csvFileInputRef.current?.click()}
              className="h-10 rounded-full bg-white/[0.09] text-[13px] font-semibold text-white flex items-center justify-center gap-1.5 active:bg-white/[0.15]"
            >
              <Upload className="h-3.5 w-3.5" />
              {language === 'en' ? 'Import CSV' : 'CSV importieren'}
            </button>
            <button
              type="button"
              onClick={handleCsvExport}
              className="h-10 rounded-full bg-white/[0.06] border border-white/[0.08] text-[13px] font-medium text-white flex items-center justify-center gap-1.5 active:bg-white/[0.12]"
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
              onClick={onOpenOnboarding}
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
          onClick={() => setResetConfirmOpen(true)}
          className="w-full h-11 rounded-full bg-black/35 text-[13px] font-medium text-ink-secondary flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {m.settings.resetDefaults}
        </button>
      </section>

      <div className="pt-2 pb-1 flex justify-center">
        <button
          type="button"
          onClick={handleVersionTap}
          className="px-3 py-1.5 text-[11px] font-medium text-ink-tertiary/60 hover:text-ink-tertiary select-none"
        >
          Training · v1.0
        </button>
      </div>
      </>
      )}

      {/* Verstecktes Entwickler-Menü (5× Tippen auf Versions-Fußzeile) */}
      <ModalSheet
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
                    [1, 'Stufe 1 · Quarz'],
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

          {onOpenDesignLab && (
            <button
              type="button"
              onClick={() => {
                setDevSheetOpen(false);
                onOpenDesignLab();
              }}
              className="w-full h-11 rounded-full bg-white/[0.06] border border-white/[0.09] text-[13.5px] font-medium text-white/90 active:scale-[0.985] transition"
            >
              Design-Lab öffnen
            </button>
          )}
        </div>
      </ModalSheet>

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
                  setSlotDraft((d) =>
                    d
                      ? {
                          ...d,
                          primaryExerciseId: e.target.value,
                          stepKg: chosen?.stepKg ?? d.stepKg,
                        }
                      : d,
                  );
                }}
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white"
              >
                {exercises.map((ex) => (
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
                  {language === 'en' ? 'Step (kg)' : 'Gewichtsschritt (kg)'}
                </label>
                <select
                  value={slotDraft.stepKg}
                  onChange={(e) =>
                    setSlotDraft((d) =>
                      d ? { ...d, stepKg: Number(e.target.value) } : d,
                    )
                  }
                  className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                >
                  {STEP_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      ±{formatWeight(st)} kg
                    </option>
                  ))}
                </select>
              </div>
            </div>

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

      {/* Create Custom Exercise Modal */}
      <ModalSheet
        open={newExOpen}
        onClose={() => setNewExOpen(false)}
        title={language === 'en' ? 'Create custom exercise' : 'Neue Übung anlegen'}
        subtitle={
          language === 'en'
            ? 'Available right away in your plan and quick swap.'
            : 'Danach direkt im Plan oder beim Besetzt-Tausch verfügbar.'
        }
      >
        <div className="space-y-3.5 pb-2">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-1.5">
              {language === 'en' ? 'Exercise name' : 'Übungsname'}
            </label>
            <input
              type="text"
              value={newExName}
              onChange={(e) => setNewExName(e.target.value)}
              placeholder={
                language === 'en' ? 'e.g. Chest Press Machine' : 'z. B. Technogym Chest Press'
              }
              className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-3 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
            />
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
                  onChange={(e) => setNewExMuscle(e.target.value as MuscleGroup)}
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
                  ±{formatWeight(newExStep)} kg
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                <select
                  aria-label={language === 'en' ? 'Weight step' : 'Steigerungsschritt'}
                  value={newExStep}
                  onChange={(e) => setNewExStep(Number(e.target.value))}
                  className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                >
                  {STEP_OPTIONS.map((st) => (
                    <option key={st} value={st} className="bg-[#18181b] text-white">
                      ±{formatWeight(st)} kg
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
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
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setNewExUnilateral((v) => !v)}
                className="w-full h-[48px] rounded-2xl text-[14px] font-medium border transition-colors"
                style={
                  newExUnilateral
                    ? {
                        borderColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.55)',
                        backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.16)',
                        color: '#ffffff',
                      }
                    : {
                        borderColor: 'rgba(255, 255, 255, 0.10)',
                        backgroundColor: 'rgba(255, 255, 255, 0.06)',
                        color: 'rgba(255, 255, 255, 0.65)',
                      }
                }
              >
                {m.workout.unilateral}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-1.5">
              {language === 'en'
                ? 'Add directly to workout (optional)'
                : 'Direkt in Trainingseinheit einfügen (optional)'}
            </label>
            <div className="relative h-[48px] rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 flex items-center justify-between gap-2 focus-within:ring-2 focus-within:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]">
              <span className="text-[14.5px] text-white truncate">
                {(() => {
                  const chosen = sortedTemplates.find((t) => t.id === newExTargetTplId);
                  return chosen
                    ? localizeTemplateText(chosen.code, language)
                    : language === 'en'
                      ? 'Save to catalog only'
                      : 'Nur im Katalog speichern';
                })()}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
              <select
                aria-label={
                  language === 'en'
                    ? 'Add directly to workout'
                    : 'Direkt in Trainingseinheit einfügen'
                }
                value={newExTargetTplId}
                onChange={(e) => setNewExTargetTplId(e.target.value)}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
              >
                <option value="" className="bg-[#18181b] text-white">
                  {language === 'en'
                    ? 'Save to catalog only'
                    : 'Nur im Katalog speichern'}
                </option>
                {sortedTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id} className="bg-[#18181b] text-white">
                    {localizeTemplateText(tpl.code, language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={createCustomExercise}
            className="w-full h-12 rounded-full bg-white text-[15.5px] font-semibold text-black active:scale-[0.98] transition-transform mt-1"
          >
            {newExTargetTplId
              ? language === 'en'
                ? 'Save & add to workout'
                : 'Speichern & in Einheit einfügen'
              : language === 'en'
                ? 'Save exercise'
                : 'Übung speichern'}
          </button>
        </div>
      </ModalSheet>

      {/* Add Existing/Custom Exercise to Specific Template Sheet */}
      <ModalSheet
        open={addSlotTpl !== null}
        onClose={() => {
          setAddSlotTpl(null);
          setAddSlotQuery('');
          setAddSlotEquipFilter('all');
        }}
        title={
          addSlotTpl
            ? `${localizeTemplateText(addSlotTpl.code, language)} · ${
                language === 'en' ? 'Add exercise' : 'Übung hinzufügen'
              }`
            : ''
        }
        subtitle={
          language === 'en'
            ? 'Appends the exercise with 3 × 8–12 reps (90s rest).'
            : 'Fügt die Übung mit 3 × 8–12 Wdh. (90 s Pause) am Ende hinzu.'
        }
      >
        {addSlotTpl && (
          <div className="space-y-3 pb-2">
            <input
              type="search"
              value={addSlotQuery}
              onChange={(e) => setAddSlotQuery(e.target.value)}
              placeholder={language === 'en' ? 'Search exercises…' : 'Übung suchen…'}
              className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {(
                [
                  ['all', language === 'en' ? 'All' : 'Alle'],
                  ['machine', language === 'en' ? 'Machine' : 'Maschine'],
                  ['barbell', language === 'en' ? 'Barbell / EZ' : 'Langhantel / SZ'],
                  ['dumbbell', language === 'en' ? 'Dumbbell' : 'Kurzhantel'],
                  ['cable', language === 'en' ? 'Cable' : 'Kabel'],
                  ['bodyweight', language === 'en' ? 'Bodyweight' : 'Körpergewicht'],
                ] as Array<['all' | EquipmentCategory, string]>
              ).map(([cat, lbl]) => {
                const activeCat = addSlotEquipFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAddSlotEquipFilter(cat)}
                    className={`h-8 px-3 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                      activeCat
                        ? 'bg-white text-black'
                        : 'bg-white/[0.06] border border-white/[0.08] text-ink-secondary'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <div className="max-h-[44dvh] overflow-y-auto rounded-2xl bg-white/[0.04] border border-white/[0.07] divide-y divide-white/[0.06]">
              {[...exercises]
                .filter((ex) => {
                  if (addSlotEquipFilter !== 'all' && inferExerciseEquipment(ex) !== addSlotEquipFilter) {
                    return false;
                  }
                  const loc = localizeExerciseName(ex.id, ex.name, language);
                  const mus = getMuscleLabel(ex.primaryMuscle, language);
                  return matchesExerciseSearch(ex, addSlotQuery, loc, mus);
                })
                .sort((a, b) => {
                  // Put user custom exercises at the very top so newly created ones are instantly visible!
                  if (Boolean(a.isCustom) !== Boolean(b.isCustom)) {
                    return a.isCustom ? -1 : 1;
                  }
                  return localizeExerciseName(a.id, a.name, language).localeCompare(
                    localizeExerciseName(b.id, b.name, language),
                  );
                })
                .map((ex) => {
                  const alreadyInTpl = addSlotTpl.slots.some(
                    (s) => s.primaryExerciseId === ex.id,
                  );
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => void appendExerciseToTemplate(addSlotTpl, ex.id)}
                      className="w-full px-3.5 py-3 text-left flex items-center justify-between gap-2 active:bg-white/[0.08]"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-white truncate">
                          {localizeExerciseName(ex.id, ex.name, language)}
                        </p>
                        <p className="text-[11.5px] text-ink-secondary">
                          {getMuscleLabel(ex.primaryMuscle, language)}
                          {ex.isCustom
                            ? language === 'en'
                              ? ' · Custom'
                              : ' · Eigene Übung'
                            : ''}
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
          if (!csvImporting) setCsvPreview(null);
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

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/65 px-1">
                {language === 'en' ? 'Exercise mapping' : 'Übungs-Zuordnung'}
              </p>
              <div className="max-h-[34dvh] overflow-y-auto rounded-2xl bg-white/[0.04] border border-white/[0.08] divide-y divide-white/[0.06]">
                {csvPreview.mappings.map((item) => {
                  const selectedId = csvOverrides[item.sourceName] ?? '';
                  const matchedEx = selectedId ? exercisesMap.get(selectedId) : undefined;
                  return (
                    <div key={item.sourceName} className="px-3 py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-white truncate">
                          {item.sourceName}
                        </span>
                        <span className="text-[11px] text-ink-secondary tabular-nums shrink-0">
                          {item.setCount} {language === 'en' ? 'sets' : 'Sätze'}
                        </span>
                      </div>
                      <div className="relative h-9 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3 flex items-center justify-between gap-2">
                        <span
                          className={`text-[12.5px] truncate ${
                            matchedEx ? 'text-white' : 'text-status-warn'
                          }`}
                        >
                          {matchedEx
                            ? localizeExerciseName(matchedEx.id, matchedEx.name, language)
                            : language === 'en'
                              ? `+ Create custom (${getMuscleLabel(item.inferredMuscle, language)})`
                              : `+ Neu anlegen (${getMuscleLabel(item.inferredMuscle, language)})`}
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
                        <select
                          aria-label={item.sourceName}
                          value={selectedId}
                          onChange={(e) =>
                            setCsvOverrides((prev) => ({
                              ...prev,
                              [item.sourceName]: e.target.value || null,
                            }))
                          }
                          className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                        >
                          <option value="" className="bg-[#18181b] text-white">
                            {language === 'en'
                              ? `+ Create custom (${getMuscleLabel(item.inferredMuscle, language)})`
                              : `+ Neu anlegen (${getMuscleLabel(item.inferredMuscle, language)})`}
                          </option>
                          {[...exercises]
                            .sort((a, b) =>
                              localizeExerciseName(a.id, a.name, language).localeCompare(
                                localizeExerciseName(b.id, b.name, language),
                              ),
                            )
                            .map((ex) => (
                              <option key={ex.id} value={ex.id} className="bg-[#18181b] text-white">
                                {localizeExerciseName(ex.id, ex.name, language)}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={csvPreview.newWorkoutCount === 0 || csvImporting}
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
    </div>
  );
};
