import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Globe,
  Plus,
  RotateCcw,
  Upload,
  Volume2,
} from 'lucide-react';
import { db } from '../../db/database';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import { playTimerChime, unlockAudio } from '../../engine/hardware';
import { formatWeight } from '../../engine/progression';
import {
  estimateWorkoutMinutes,
  exportFullBackup,
  importFullBackup,
} from '../../engine/workoutActions';
import {
  MUSCLE_LABELS,
  type AppSettings,
  type Exercise,
  type MuscleGroup,
  type TemplateSlot,
  type WeightUnit,
  type WorkoutTemplate,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { useI18n, type AppLanguage } from '../../i18n';

interface PlanAndDataViewProps {
  templates: WorkoutTemplate[];
  exercises: Exercise[];
  exercisesMap: Map<string, Exercise>;
  settings: AppSettings;
  onOpenDesignLab?: () => void;
  onOpenOnboarding?: () => void;
}

const STEP_OPTIONS = [1, 1.25, 2, 2.5, 5];

export const PlanAndDataView: React.FC<PlanAndDataViewProps> = ({
  templates,
  exercises,
  exercisesMap,
  settings,
  onOpenOnboarding,
}) => {
  const { m, language } = useI18n();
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

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    await db.transaction('rw', [db.templates, db.exercises], async () => {
      await db.templates.put({ ...template, slots: updatedSlots });
      if (ex && ex.stepKg !== slotDraft.stepKg) {
        await db.exercises.put({ ...ex, stepKg: slotDraft.stepKg });
      }
    });

    setEditingSlot(null);
    setSlotDraft(null);
  };

  const moveSlot = async (
    template: WorkoutTemplate,
    slotIndex: number,
    direction: -1 | 1,
  ) => {
    const targetIdx = slotIndex + direction;
    if (targetIdx < 0 || targetIdx >= template.slots.length) return;
    const copy = [...template.slots];
    const [removed] = copy.splice(slotIndex, 1);
    copy.splice(targetIdx, 0, removed);
    await db.templates.put({ ...template, slots: copy });
  };

  const createCustomExercise = async () => {
    const trimmed = newExName.trim();
    if (!trimmed) return;
    const id = `custom_${Date.now()}`;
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
    setNewExName('');
    setNewExOpen(false);
    setStatusMessage(`Übung „${trimmed}“ angelegt.`);
  };

  const handleBackupExport = async () => {
    try {
      await exportFullBackup();
      setStatusMessage('Backup erfolgreich exportiert.');
    } catch {
      setStatusMessage('Backup-Export fehlgeschlagen.');
    }
  };

  const handleBackupImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importFullBackup(text);
      setStatusMessage('Backup vollständig wiederhergestellt.');
    } catch {
      setStatusMessage('Fehler: Ungültige Backup-Datei.');
    } finally {
      e.target.value = '';
    }
  };

  const handleResetPlanOnly = async () => {
    await db.transaction('rw', [db.templates, db.exercises], async () => {
      await db.exercises.bulkPut(SEED_EXERCISES);
      await db.templates.bulkPut(SEED_TEMPLATES);
    });
    setResetConfirmOpen(false);
    setStatusMessage('Master-Plan V2 auf Standardwerte zurückgesetzt.');
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-28 space-y-4">
      <header className="pt-1 flex items-end justify-between cascade-1">
        <div>
          <p className="text-[13px] font-medium text-ink-secondary">
            Trainingswoche & Datensicherung
          </p>
          <h1 className="text-[34px] font-bold tracking-tight text-white leading-tight">
            Plan & Daten
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setNewExOpen(true)}
          className="rounded-full bg-[#1C1C1E] px-3.5 py-2 text-[13px] font-semibold text-white flex items-center gap-1 active:bg-surface-3"
        >
          <Plus className="h-4 w-4 text-accent-blue" />
          Übung
        </button>
      </header>

      {statusMessage && (
        <div className="rounded-2xl bg-accent-blue/15 px-4 py-3 text-[13px] text-white flex items-center justify-between">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-[12px] font-semibold text-accent-blue ml-2"
          >
            OK
          </button>
        </div>
      )}

      {/* Apple Inset-Grouped 4-Day Plan V2 Accordion (no boxes inside boxes!) */}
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
                className="w-full p-4 flex items-center justify-between text-left active:bg-white/[0.03]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[16px] font-bold text-white">
                      {tpl.code}
                    </span>
                    <span className="text-[12px] text-ink-secondary tabular-nums">
                      {tpl.slots.length} Übungen · ~{estimateWorkoutMinutes(tpl.slots, 'normal')} Min.
                    </span>
                  </div>
                  <p className="text-[13px] text-ink-secondary mt-0.5">
                    {tpl.title}
                  </p>
                </div>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 text-ink-secondary shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-ink-secondary shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="border-t border-white/[0.06] divide-y divide-white/[0.06]">
                  {tpl.slots.map((slot, idx) => {
                    const ex = exercisesMap.get(slot.primaryExerciseId);
                    return (
                      <div
                        key={slot.slotId}
                        className="px-4 py-3 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => openSlotEditor(tpl, slot)}
                          className="flex-1 text-left min-w-0 active:opacity-75"
                        >
                          <p className="text-[14px] font-medium text-white truncate">
                            {idx + 1}. {ex?.name ?? slot.primaryExerciseId}
                          </p>
                          <p className="text-[12px] text-ink-secondary tabular-nums mt-0.5">
                            {slot.targetSets} × {slot.minReps}–{slot.maxReps} Wdh. · Pause{' '}
                            {Math.floor(slot.restSeconds / 60)}:
                            {String(slot.restSeconds % 60).padStart(2, '0')} · Schritt ±
                            {formatWeight(ex?.stepKg ?? 2.5)} kg
                          </p>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSlot(tpl, idx, -1)}
                            aria-label="Nach oben"
                            className="h-8 w-8 rounded-full bg-white/[0.06] flex items-center justify-center text-ink-secondary disabled:opacity-25"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === tpl.slots.length - 1}
                            onClick={() => moveSlot(tpl, idx, 1)}
                            aria-label="Nach unten"
                            className="h-8 w-8 rounded-full bg-white/[0.06] flex items-center justify-center text-ink-secondary disabled:opacity-25"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Audio, Language & Backup Settings */}
      <section className="apple-surface rounded-[24px] p-4 space-y-3 cascade-3">
        <h2 className="text-[17px] font-semibold text-white">
          {m.settings.sectionTitle}
        </h2>

        <div className="rounded-2xl bg-black/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe className="h-4 w-4 text-ink-secondary shrink-0" />
            <span className="text-[14px] font-medium text-white">
              {m.settings.languageLabel}
            </span>
          </div>
          <div className="inline-flex rounded-full bg-white/[0.06] p-0.5" role="group" aria-label={m.settings.languageLabel}>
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
                  className="h-7 rounded-full px-3 text-[12px] font-semibold transition"
                  style={
                    active
                      ? { backgroundColor: 'var(--app-action)', color: '#0b0c0f' }
                      : { color: 'rgba(255, 255, 255, 0.72)' }
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-black/40 px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Volume2 className="h-4 w-4 text-ink-secondary shrink-0" />
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-white">
                  Pausen-Signalton (Spotify-sicher)
                </p>
                <p className="text-[11px] text-ink-secondary">
                  Klarer Dreiklang über Musik · iPhone-Stummmodus (Glocke) muss aus sein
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
                Lautstärke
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
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleBackupExport}
            className="h-12 rounded-full bg-white text-[14px] font-semibold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <Download className="h-4 w-4" />
            Backup sichern
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-12 rounded-full bg-white/[0.09] text-[14px] font-medium text-white flex items-center justify-center gap-2 active:bg-white/[0.15]"
          >
            <Upload className="h-4 w-4" />
            Wiederherstellen
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleBackupImport}
            className="hidden"
          />
        </div>

        {onOpenOnboarding && (
          <div className="space-y-1.5 pt-1">
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="w-full h-11 rounded-full bg-white/[0.08] border border-white/[0.09] text-[13px] font-semibold text-white flex items-center justify-center gap-2 active:scale-[0.985] transition"
            >
              <Compass className="h-4 w-4" style={{ color: 'var(--app-action)' }} />
              Einrichtung / neuen Plan starten
            </button>
            <p className="text-[11px] text-ink-tertiary text-center">
              Jederzeit abbrechbar · Trainings- & Körperdaten bleiben erhalten
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => setResetConfirmOpen(true)}
          className="w-full h-11 rounded-full bg-black/35 text-[13px] font-medium text-ink-secondary flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Plan V2 Standardwerte wiederherstellen
        </button>
      </section>

      {/* Edit Template Slot Modal */}
      <ModalSheet
        open={editingSlot !== null && slotDraft !== null}
        onClose={() => setEditingSlot(null)}
        title="Übung im Plan anpassen"
        subtitle={editingSlot?.template.code}
      >
        {slotDraft && (
          <div className="space-y-3 pb-2">
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Übung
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
                    {ex.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1">
                  Sätze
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
                  Min. Wdh.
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
                  Max. Wdh.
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
                  Satzpause (Sek.)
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
                  Gewichtsschritt (kg)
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
              Änderung speichern
            </button>
          </div>
        )}
      </ModalSheet>

      {/* Create Custom Exercise Modal */}
      <ModalSheet
        open={newExOpen}
        onClose={() => setNewExOpen(false)}
        title="Neue Übung anlegen"
        subtitle="Danach direkt im Plan oder beim Besetzt-Tausch verfügbar."
      >
        <div className="space-y-3 pb-2">
          <div>
            <label className="block text-[12px] text-ink-secondary mb-1">
              Übungsname
            </label>
            <input
              type="text"
              value={newExName}
              onChange={(e) => setNewExName(e.target.value)}
              placeholder="z. B. Technogym Chest Press"
              className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Zielmuskel
              </label>
              <select
                value={newExMuscle}
                onChange={(e) => setNewExMuscle(e.target.value as MuscleGroup)}
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white"
              >
                {Object.entries(MUSCLE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Steigerungsschritt
              </label>
              <select
                value={newExStep}
                onChange={(e) => setNewExStep(Number(e.target.value))}
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white"
              >
                {STEP_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    ±{formatWeight(st)} kg
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Gewichtsart
              </label>
              <select
                value={newExUnit}
                onChange={(e) => setNewExUnit(e.target.value as WeightUnit)}
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white"
              >
                <option value="total">Gerät / Gesamt</option>
                <option value="per_hand">Kurzhantel (pro Hand)</option>
                <option value="bodyweight_plus">Körpergewicht + Zusatz</option>
                <option value="assisted">Gegengewicht / Hilfe (Klimmzug/Dip)</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setNewExUnilateral((v) => !v)}
                className={`w-full h-[46px] rounded-xl text-[14px] font-medium border ${
                  newExUnilateral
                    ? 'border-accent-blue bg-accent-blue/15 text-white'
                    : 'border-transparent bg-surface-2 text-ink-secondary'
                }`}
              >
                Einseitig (L+R)
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={createCustomExercise}
            className="w-full h-12 rounded-full bg-white text-[16px] font-semibold text-black"
          >
            Übung speichern
          </button>
        </div>
      </ModalSheet>

      {/* Reset Plan Confirmation */}
      <ModalSheet
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Plan V2 zurücksetzen?"
        subtitle="Deine geloggten Trainings und Körperwerte bleiben zu 100 % erhalten."
      >
        <div className="space-y-2.5 pb-2">
          <button
            type="button"
            onClick={handleResetPlanOnly}
            className="w-full h-12 rounded-full bg-accent-red text-[15px] font-semibold text-white"
          >
            Ja, Plan V2 auf Standard setzen
          </button>
          <button
            type="button"
            onClick={() => setResetConfirmOpen(false)}
            className="w-full h-12 rounded-full bg-white/[0.08] text-[15px] font-medium text-white"
          >
            Abbrechen
          </button>
        </div>
      </ModalSheet>
    </div>
  );
};
