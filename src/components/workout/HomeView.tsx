import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  Flame,
  Moon,
  Play,
  Scale,
  Share,
  Target,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { unlockAudio } from '../../engine/hardware';
import { formatWeight } from '../../engine/progression';
import { calculateRolling7DayWeight, calculateWaistDelta } from '../../engine/recomp';
import {
  calculateWeeklyStreak,
  getTodayTargetsInReach,
} from '../../engine/standards';
import {
  exportFullBackup,
  getLatestUserBodyweightKg,
  startWorkoutFromTemplate,
} from '../../engine/workoutActions';
import type {
  AppSettings,
  BodyMetric,
  Exercise,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';
import { ActivityRing } from '../ui/ActivityRing';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';

interface HomeViewProps {
  templates: WorkoutTemplate[];
  exercisesMap: Map<string, Exercise>;
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  settings: AppSettings;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

export const HomeView: React.FC<HomeViewProps> = ({
  templates,
  exercisesMap,
  logs,
  bodyMetrics,
  settings,
}) => {
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.order - b.order),
    [templates],
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [lowSleepMode, setLowSleepMode] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [padTarget, setPadTarget] = useState<'weight' | 'waist' | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const activeTemplate = useMemo(() => {
    const targetId = selectedTemplateId ?? settings.nextTemplateId;
    return (
      sortedTemplates.find((t) => t.id === targetId) ?? sortedTemplates[0] ?? null
    );
  }, [selectedTemplateId, settings.nextTemplateId, sortedTemplates]);

  const userBodyweightKg = useMemo(
    () => getLatestUserBodyweightKg(bodyMetrics),
    [bodyMetrics],
  );

  const streakStats = useMemo(() => calculateWeeklyStreak(logs), [logs]);
  const weekCount = streakStats.currentWeekCount;

  const todayMissions = useMemo(() => {
    if (!activeTemplate) return [];
    return getTodayTargetsInReach({
      template: activeTemplate,
      logs,
      exercisesMap,
      userBodyweightKg,
    });
  }, [activeTemplate, logs, exercisesMap, userBodyweightKg]);

  const weightSummary = useMemo(
    () => calculateRolling7DayWeight(bodyMetrics),
    [bodyMetrics],
  );
  const waistSummary = useMemo(
    () => calculateWaistDelta(bodyMetrics),
    [bodyMetrics],
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMetric = bodyMetrics.find((m) => m.date === todayStr);

  const lastPerformedForTemplate = useMemo(() => {
    if (!activeTemplate) return null;
    const match = [...logs]
      .filter((l) => l.templateId === activeTemplate.id)
      .sort((a, b) => b.finishedAt - a.finishedAt)[0];
    if (!match) return null;
    const daysAgo = Math.floor(
      (Date.now() - match.finishedAt) / (1000 * 60 * 60 * 24),
    );
    if (daysAgo === 0) return 'Heute zuletzt';
    if (daysAgo === 1) return 'Gestern zuletzt';
    return `Vor ${daysAgo} Tagen`;
  }, [activeTemplate, logs]);

  const showInstallHint = !isStandaloneMode() && !settings.installHintDismissed;

  const handleStart = async () => {
    if (!activeTemplate) return;
    unlockAudio();
    await startWorkoutFromTemplate({
      template: activeTemplate,
      lowSleepMode,
      exercisesMap,
      logs,
      userBodyweightKg,
    });
  };

  const handleSaveBodyMetric = async (field: 'weight' | 'waist', val: number) => {
    if (val <= 0) return;
    const existing = bodyMetrics.find((m) => m.date === todayStr);
    const updated: BodyMetric = existing
      ? {
          ...existing,
          ...(field === 'weight' ? { weightKg: val } : { waistCm: val }),
        }
      : {
          id: `bm_${todayStr}_${Date.now()}`,
          date: todayStr,
          ...(field === 'weight' ? { weightKg: val } : { waistCm: val }),
          createdAt: Date.now(),
        };
    await db.bodyMetrics.put(updated);
  };

  const handleBackup = async () => {
    setBackupBusy(true);
    try {
      await exportFullBackup();
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-28 space-y-4 animate-view-in">
      {/* Header with #14 Apple-Fitness Activity Ring & #7 Fair Weekly Streak */}
      <header className="pt-1 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-medium uppercase tracking-wider text-ink-secondary">
            Plan V2 · Torso / Limbs
          </p>
          <h1 className="text-[30px] font-bold tracking-tight text-white leading-tight">
            Training
          </h1>
          <div className="mt-1 flex items-center gap-2">
            {streakStats.streakWeeks > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-amber/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent-amber tabular-nums">
                <Flame className="h-3 w-3" />
                {streakStats.streakWeeks}{' '}
                {streakStats.streakWeeks === 1 ? 'Woche' : 'Wochen'} Serie
              </span>
            ) : (
              <span className="text-[12px] text-ink-secondary tabular-nums">
                {Math.max(0, 3 - weekCount) > 0
                  ? `Noch ${3 - weekCount} ${3 - weekCount === 1 ? 'Einheit' : 'Einheiten'} bis Serie`
                  : 'Wochenziel aktiv'}
              </span>
            )}
          </div>
        </div>

        <ActivityRing completed={weekCount} target={4} size={58} />
      </header>

      {/* iPhone Safari Homescreen hint */}
      {showInstallHint && (
        <div className="rounded-2xl border border-white/[0.08] bg-surface-1 p-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-blue/15 text-accent-blue">
              <Share className="h-4 w-4" strokeWidth={2} />
            </div>
            <div>
              <p className="text-[14px] font-medium text-white">
                Als App auf dein iPhone legen
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                In Safari unten auf <span className="text-white">Teilen</span> und dann{' '}
                <span className="text-white">„Zum Home-Bildschirm“</span> tippen – für Vollbild, Offline-Modus & geschützte Daten.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              db.settings.put({ ...settings, installHintDismissed: true })
            }
            aria-label="Hinweis ausblenden"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-secondary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Weekly backup reminder pill */}
      {settings.workoutsSinceBackup >= 4 && (
        <button
          type="button"
          onClick={handleBackup}
          disabled={backupBusy}
          className="w-full rounded-2xl border border-accent-blue/30 bg-accent-blue/10 px-4 py-3 flex items-center justify-between active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-2.5 text-left">
            <Download className="h-4 w-4 text-accent-blue shrink-0" />
            <div>
              <p className="text-[13px] font-medium text-white">
                Wochen-Backup empfohlen ({settings.workoutsSinceBackup} neue Trainings)
              </p>
              <p className="text-[11px] text-ink-secondary">
                Mit 1 Tap in Apple Dateien / iCloud sichern
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-accent-blue shrink-0" />
        </button>
      )}

      {/* Next-Up Rolling Queue Card */}
      {activeTemplate && (
        <section className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-accent-blue/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-accent-blue">
                  {activeTemplate.id === settings.nextTemplateId
                    ? 'NÄCHSTE EINHEIT'
                    : 'AUSGEWÄHLT'}
                </span>
                <span className="text-[12px] text-ink-secondary tabular-nums">
                  ~{activeTemplate.estimatedMinutes} Min.
                </span>
                {lastPerformedForTemplate && (
                  <span className="text-[12px] text-ink-tertiary">
                    · {lastPerformedForTemplate}
                  </span>
                )}
              </div>
              <h2 className="mt-2 text-[22px] font-bold tracking-tight text-white">
                {activeTemplate.code}
              </h2>
              <p className="text-[14px] text-ink-secondary">
                {activeTemplate.title}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="flex items-center gap-1 rounded-xl bg-surface-2 px-3 py-1.5 text-[12px] font-medium text-white active:bg-surface-3"
            >
              Wechseln
              <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
            </button>
          </div>

          {/* #6 "Heute in Reichweite" Mission Banner */}
          {todayMissions.length > 0 && (
            <div className="rounded-2xl bg-black/50 border border-white/[0.07] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                <Target className="h-3.5 w-3.5 text-accent-green" />
                Heute in Reichweite
              </div>
              <div className="space-y-1.5">
                {todayMissions.map((m) => (
                  <div
                    key={m.exerciseName}
                    className="flex items-center justify-between gap-2 text-[12px]"
                  >
                    <span className="text-white/95 font-medium truncate">
                      {m.exerciseName}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        m.accent === 'green'
                          ? 'bg-accent-green/15 text-accent-green'
                          : 'bg-[#32ADE6]/15 text-[#5AC8FA]'
                      }`}
                    >
                      {m.tag}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Exercise preview list */}
          <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
            {activeTemplate.slots.map((slot, idx) => {
              const ex = exercisesMap.get(slot.primaryExerciseId);
              const setsCount = lowSleepMode
                ? Math.max(1, slot.targetSets - 1)
                : slot.targetSets;
              return (
                <div
                  key={slot.slotId}
                  className="flex items-center justify-between gap-2 text-[13px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-4 text-[12px] font-medium text-ink-tertiary tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="text-white/90 truncate">
                      {ex?.name ?? slot.primaryExerciseId}
                    </span>
                  </div>
                  <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                    {setsCount} × {slot.minReps}–{slot.maxReps}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Low Sleep / Recovery Mode Toggle */}
          <button
            type="button"
            onClick={() => setLowSleepMode((v) => !v)}
            className={`w-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between transition-colors ${
              lowSleepMode
                ? 'border-accent-amber/40 bg-accent-amber/10'
                : 'border-white/[0.06] bg-surface-2/60'
            }`}
          >
            <div className="flex items-center gap-2.5 text-left">
              <Moon
                className={`h-4 w-4 shrink-0 ${
                  lowSleepMode ? 'text-accent-amber' : 'text-ink-secondary'
                }`}
              />
              <div>
                <p className="text-[13px] font-medium text-white">
                  Erholungs-Modus (wenig Schlaf)
                </p>
                <p className="text-[11px] text-ink-secondary">
                  Heute -1 Satz pro Übung · Fokus auf saubere 2 RIR
                </p>
              </div>
            </div>
            <div
              className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${
                lowSleepMode ? 'bg-accent-amber justify-end' : 'bg-surface-3 justify-start'
              }`}
            >
              <div className="h-5 w-5 rounded-full bg-white shadow" />
            </div>
          </button>

          {/* Start Workout CTA */}
          <button
            type="button"
            onClick={handleStart}
            className="w-full h-14 rounded-2xl bg-accent-blue text-[16px] font-semibold text-white flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform"
          >
            <Play className="h-4 w-4 fill-current" />
            Training starten
          </button>
        </section>
      )}

      {/* Quick Body Check-In Card */}
      <section className="rounded-[24px] border border-white/[0.08] bg-surface-1 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-ink-secondary" />
            <h3 className="text-[15px] font-semibold text-white">
              Körper-Check-In
            </h3>
          </div>
          {weightSummary.current7dAvg !== null && (
            <span className="text-[12px] text-ink-secondary tabular-nums">
              7-Tage-Ø: {formatWeight(weightSummary.current7dAvg)} kg
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setPadTarget('weight')}
            className="rounded-2xl bg-surface-2 p-3 text-left active:bg-surface-3 transition-colors"
          >
            <p className="text-[11px] font-medium text-ink-secondary">
              Gewicht heute
            </p>
            <p className="mt-1 text-[18px] font-semibold text-white tabular-nums">
              {todayMetric?.weightKg
                ? `${formatWeight(todayMetric.weightKg)} kg`
                : weightSummary.latestRawKg
                  ? `${formatWeight(weightSummary.latestRawKg)} kg`
                  : 'Eintragen'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setPadTarget('waist')}
            className="rounded-2xl bg-surface-2 p-3 text-left active:bg-surface-3 transition-colors"
          >
            <p className="text-[11px] font-medium text-ink-secondary">
              Bauchumfang (alle 14 T.)
            </p>
            <p className="mt-1 text-[18px] font-semibold text-white tabular-nums">
              {todayMetric?.waistCm
                ? `${formatWeight(todayMetric.waistCm)} cm`
                : waistSummary.latestWaistCm
                  ? `${formatWeight(waistSummary.latestWaistCm)} cm`
                  : 'Eintragen'}
            </p>
          </button>
        </div>
      </section>

      {/* Template Switcher Modal */}
      <ModalSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Trainingseinheit wählen"
        subtitle="Standardmäßig folgt die App automatisch der Queue."
      >
        <div className="space-y-2 pb-2">
          {sortedTemplates.map((tpl) => {
            const isSelected = activeTemplate?.id === tpl.id;
            const isNext = tpl.id === settings.nextTemplateId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setSelectedTemplateId(tpl.id);
                  setPickerOpen(false);
                }}
                className={`w-full rounded-2xl border p-3.5 text-left flex items-center justify-between transition-colors ${
                  isSelected
                    ? 'border-accent-blue bg-accent-blue/10'
                    : 'border-white/[0.06] bg-surface-2/70'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-white">
                      {tpl.code}
                    </span>
                    {isNext && (
                      <span className="rounded bg-accent-blue/20 px-1.5 py-0.5 text-[10px] font-semibold text-accent-blue">
                        DRAN
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] text-ink-secondary">{tpl.title}</p>
                </div>
                {isSelected && <Check className="h-5 w-5 text-accent-blue" />}
              </button>
            );
          })}
        </div>
      </ModalSheet>

      <NumberPadSheet
        open={padTarget !== null}
        title={
          padTarget === 'weight'
            ? 'Morgengewicht (nüchtern)'
            : 'Bauchumfang (Bauchnabelhöhe)'
        }
        unitLabel={padTarget === 'weight' ? 'kg' : 'cm'}
        initialValue={
          padTarget === 'weight'
            ? todayMetric?.weightKg ?? weightSummary.latestRawKg ?? 80
            : todayMetric?.waistCm ?? waistSummary.latestWaistCm ?? 85
        }
        quickAdds={padTarget === 'weight' ? [0.1, 0.5, 1] : [0.5, 1, 2]}
        onConfirm={(val) => {
          if (padTarget) {
            void handleSaveBodyMetric(padTarget, val);
          }
        }}
        onClose={() => setPadTarget(null)}
      />
    </div>
  );
};
