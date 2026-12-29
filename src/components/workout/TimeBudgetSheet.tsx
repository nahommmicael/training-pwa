import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  Minus,
  Pin,
  Plus,
} from 'lucide-react';
import { haptics } from '../../engine/nativeBridge';
import {
  formatDurationRange,
  type PersonalDurationEstimate,
  type PersonalPaceCalibration,
  type SessionTimeBudgetConfig,
  type TimeBudgetPlan,
} from '../../engine/timeBudget';
import { planSessionWithTimeBudget } from '../../engine/workoutActions';
import { localizeExerciseName } from '../../i18n';
import type {
  Exercise,
  SessionMode,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { MotionDisclosure } from '../ui/MotionDisclosure';
import { QuietSwitch } from '../ui/QuietSwitch';

interface TimeBudgetSheetProps {
  open: boolean;
  onClose: () => void;
  template: WorkoutTemplate;
  sessionMode: SessionMode;
  exercisesMap: ReadonlyMap<string, Exercise>;
  logs: readonly WorkoutLog[];
  templates: readonly WorkoutTemplate[];
  profileId?: string;
  nowMs: number;
  baseEstimate: PersonalDurationEstimate;
  calibration: PersonalPaceCalibration;
  currentBudget: SessionTimeBudgetConfig | null;
  lang: 'de' | 'en';
  onApply: (config: SessionTimeBudgetConfig | null) => void;
}

const PRESET_MINUTES = [20, 30, 40, 45, 60] as const;

export const TimeBudgetSheet: React.FC<TimeBudgetSheetProps> = ({
  open,
  onClose,
  template,
  sessionMode,
  exercisesMap,
  logs,
  templates,
  profileId,
  nowMs,
  baseEstimate,
  calibration,
  currentBudget,
  lang,
  onApply,
}) => {
  const isEn = lang === 'en';
  const [enabled, setEnabled] = useState(Boolean(currentBudget));
  const [targetMinutes, setTargetMinutes] = useState<number>(
    currentBudget?.targetMinutes ?? Math.max(20, Math.floor((baseEstimate.estimatedMinutes - 10) / 5) * 5),
  );
  const [customText, setCustomText] = useState<string>('');
  const [prioritySlotIds, setPrioritySlotIds] = useState<string[]>(
    currentBudget?.prioritySlotIds ?? [],
  );
  const [keepCardio, setKeepCardio] = useState<boolean>(currentBudget?.keepCardio ?? true);
  const [allowSupersets, setAllowSupersets] = useState<boolean>(
    currentBudget?.allowSupersets ?? true,
  );
  const [optionsOpen, setOptionsOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const validIds = new Set(template.slots.map((s) => s.slotId));
    const hasExisting = Boolean(currentBudget);
    const defaultMinutes = Math.max(
      20,
      Math.min(60, Math.floor((Math.max(25, baseEstimate.estimatedMinutes - 10)) / 5) * 5),
    );
    const initMin = currentBudget?.targetMinutes ?? defaultMinutes;
    setEnabled(hasExisting);
    setTargetMinutes(initMin);
    setCustomText(String(initMin));
    setPrioritySlotIds((currentBudget?.prioritySlotIds ?? []).filter((id) => validIds.has(id)));
    setKeepCardio(currentBudget?.keepCardio ?? true);
    setAllowSupersets(currentBudget?.allowSupersets ?? true);
    setOptionsOpen(false);
  }, [open, currentBudget, template, baseEstimate.estimatedMinutes]);

  const draftConfig = useMemo<SessionTimeBudgetConfig>(
    () => ({
      targetMinutes,
      prioritySlotIds,
      keepCardio,
      allowSupersets,
    }),
    [targetMinutes, prioritySlotIds, keepCardio, allowSupersets],
  );

  const previewPlan = useMemo<TimeBudgetPlan | null>(() => {
    if (!enabled) return null;
    return planSessionWithTimeBudget({
      template,
      budget: draftConfig,
      baseSessionMode: sessionMode,
      exercisesMap,
      logs,
      templates,
      profileId,
      nowMs,
      lang,
      calibrationOverride: calibration,
    });
  }, [
    enabled,
    template,
    draftConfig,
    sessionMode,
    exercisesMap,
    logs,
    templates,
    profileId,
    nowMs,
    lang,
    calibration,
  ]);

  const hasCardio = (template.cardioBlocks?.length ?? 0) > 0;

  const selectMinutes = (mins: number) => {
    const clamped = Math.max(15, Math.min(150, Math.round(mins)));
    setEnabled(true);
    setTargetMinutes(clamped);
    setCustomText(String(clamped));
    haptics.selection();
  };

  const togglePriority = (slotId: string) => {
    haptics.selection();
    setPrioritySlotIds((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId],
    );
  };

  const handleSuggestion = (suggestion: TimeBudgetPlan['suggestions'][number]) => {
    haptics.selection();
    if (suggestion.id === 'omit_cardio') {
      setKeepCardio(false);
    } else if (suggestion.id === 'release_priorities') {
      setPrioritySlotIds([]);
    } else if (suggestion.id === 'enable_supersets') {
      setAllowSupersets(true);
    } else if (suggestion.id === 'raise_budget' && suggestion.suggestedBudgetMinutes) {
      selectMinutes(suggestion.suggestedBudgetMinutes);
    }
  };

  const calibrationSummary = useMemo(() => {
    if (calibration.confidence === 'personalized') {
      const paceDeltaPct = Math.round((calibration.paceFactor - 1) * 100);
      const paceNote =
        Math.abs(paceDeltaPct) >= 5
          ? isEn
            ? ` (${paceDeltaPct > 0 ? `+${paceDeltaPct}` : paceDeltaPct}% vs. baseline)`
            : ` (${paceDeltaPct > 0 ? `+${paceDeltaPct}` : paceDeltaPct} % zum Richtwert)`
          : '';
      return isEn
        ? `Calibrated from ${calibration.sampleCount} comparable sessions${paceNote}.`
        : `Aus ${calibration.sampleCount} vergleichbaren Einheiten gelernt${paceNote}.`;
    }
    if (calibration.confidence === 'learning') {
      return isEn
        ? `Early personal estimate from ${calibration.sampleCount} sessions · gets sharper over time.`
        : `Erste persönliche Anpassung aus ${calibration.sampleCount} Einheiten · wird mit mehr Daten genauer.`;
    }
    return isEn
      ? 'Rule-based estimate from sets, reps, rest and transitions (too little history for personal pacing yet).'
      : 'Richtwert aus Sätzen, Pausen, Warm-ups und Wechseln (noch zu wenig Historie für persönliches Tempo).';
  }, [calibration, isEn]);

  const activeEstimate = previewPlan ? previewPlan.estimate : baseEstimate;

  const handleConfirm = () => {
    haptics.stoneClick();
    onApply(enabled ? draftConfig : null);
    onClose();
  };

  const omittedSet = useMemo(
    () => new Set(previewPlan?.omittedSlots.map((o) => o.slot.slotId) ?? []),
    [previewPlan],
  );
  const adaptedBySlotId = useMemo(
    () => new Map(previewPlan?.slots.map((s) => [s.slot.slotId, s]) ?? []),
    [previewPlan],
  );

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={isEn ? 'Session duration & budget' : 'Trainingszeit & Budget'}
      subtitle={
        isEn
          ? 'Applies to today only · your regular plan stays unchanged.'
          : 'Gilt nur für diese Einheit · dein regulärer Plan bleibt unverändert.'
      }
      footer={
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleConfirm}
            className="w-full h-[50px] rounded-full bg-white text-[15px] font-semibold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <Check className="h-4 w-4" strokeWidth={2.4} />
            {enabled
              ? isEn
                ? `Use ${targetMinutes} min budget today`
                : `${targetMinutes} Min. für heute übernehmen`
              : isEn
                ? 'Use full session (no limit)'
                : 'Ohne Zeitlimit übernehmen'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        {/* Personal Estimate Summary */}
        <div className="rounded-[20px] bg-white/[0.04] border border-white/[0.07] p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary">
              <Clock3 className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
              {enabled
                ? isEn
                  ? 'Adapted estimate'
                  : 'Angepasste Schätzung'
                : isEn
                  ? 'Estimated duration'
                  : 'Geschätzte Dauer'}
            </span>
            <span className="text-[15px] font-bold text-white tabular-nums">
              {formatDurationRange(activeEstimate.minMinutes, activeEstimate.maxMinutes, lang)}
            </span>
          </div>
          <p className="text-[12px] leading-relaxed text-ink-secondary">
            {calibrationSummary}
          </p>
          {calibration.excludedOutlierCount > 0 && calibration.sampleCount > 0 && (
            <p className="text-[11px] text-ink-tertiary">
              {isEn
                ? `${calibration.excludedOutlierCount} interrupted or outlier ${calibration.excludedOutlierCount === 1 ? 'session' : 'sessions'} ignored.`
                : `${calibration.excludedOutlierCount} unterbrochene oder ungewöhnliche ${calibration.excludedOutlierCount === 1 ? 'Einheit' : 'Einheiten'} ausgeblendet.`}
            </p>
          )}
        </div>

        {/* One-Handed Preset Picker */}
        <div className="space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-secondary px-0.5">
            {isEn ? 'Time budget for today' : 'Zeitbudget für heute'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setEnabled(false);
                haptics.selection();
              }}
              aria-pressed={!enabled}
              className={`min-h-11 px-3.5 rounded-full text-[13px] font-semibold transition-colors border ${
                !enabled
                  ? 'bg-white text-black border-transparent'
                  : 'bg-white/[0.06] border-white/[0.08] text-ink-secondary active:bg-white/[0.12]'
              }`}
            >
              {isEn ? 'No limit' : 'Kein Limit'}
            </button>
            {PRESET_MINUTES.map((mins) => {
              const activePreset = enabled && targetMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => selectMinutes(mins)}
                  aria-pressed={activePreset}
                  className={`min-h-11 px-3.5 rounded-full text-[13px] font-semibold tabular-nums transition-colors border ${
                    activePreset
                      ? 'text-white border-transparent'
                      : 'bg-white/[0.06] border-white/[0.08] text-ink-secondary active:bg-white/[0.12]'
                  }`}
                  style={
                    activePreset
                      ? {
                          backgroundColor: 'rgba(var(--app-action-rgb), 0.24)',
                          borderColor: 'rgba(var(--app-action-rgb), 0.45)',
                          color: 'var(--app-action)',
                        }
                      : undefined
                  }
                >
                  {mins} {isEn ? 'min' : 'Min.'}
                </button>
              );
            })}
          </div>

          {/* Fine +/- 5 min & Custom Input (16px+ for iOS Safari) */}
          {enabled && (
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => selectMinutes(targetMinutes - 5)}
                aria-label={isEn ? 'Decrease by 5 minutes' : '5 Minuten weniger'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.07] border border-white/[0.09] text-white active:bg-white/[0.14]"
              >
                <Minus className="h-4 w-4" />
              </button>
              <div className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-black/45 border border-white/[0.09] px-3 min-h-11">
                <input
                  type="number"
                  inputMode="numeric"
                  min={15}
                  max={150}
                  value={customText}
                  aria-label={isEn ? 'Custom minutes' : 'Eigenes Zeitbudget in Minuten'}
                  onChange={(e) => {
                    setCustomText(e.target.value);
                    const n = parseInt(e.target.value, 10);
                    if (Number.isFinite(n) && n >= 15 && n <= 150) {
                      setTargetMinutes(n);
                    }
                  }}
                  onBlur={() => {
                    const n = parseInt(customText, 10);
                    if (!Number.isFinite(n)) {
                      setCustomText(String(targetMinutes));
                    } else {
                      const clamped = Math.max(15, Math.min(150, n));
                      setTargetMinutes(clamped);
                      setCustomText(String(clamped));
                    }
                  }}
                  className="w-16 bg-transparent text-center text-[16px] font-semibold text-white tabular-nums focus:outline-none"
                />
                <span className="text-[13px] text-ink-secondary">
                  {isEn ? 'minutes' : 'Minuten'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => selectMinutes(targetMinutes + 5)}
                aria-label={isEn ? 'Increase by 5 minutes' : '5 Minuten mehr'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.07] border border-white/[0.09] text-white active:bg-white/[0.14]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Live Adaptation Preview */}
        {previewPlan && (
          <div className="space-y-3">
            {/* Conflict Warning + 1-Tap Choices when constraints don't fit */}
            {!previewPlan.fitsBudget && previewPlan.conflictReason && (
              <div className="rounded-[20px] bg-status-warn/10 border border-status-warn/25 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-status-warn shrink-0 mt-0.5" />
                  <p className="text-[12.5px] leading-relaxed text-white/90">
                    {previewPlan.conflictReason}
                  </p>
                </div>
                {previewPlan.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {previewPlan.suggestions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleSuggestion(s)}
                        className="min-h-11 px-3 rounded-full bg-black/45 border border-white/[0.12] text-[12px] font-semibold text-white active:bg-white/[0.12]"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Concise Change Summary */}
            <div className="rounded-[20px] bg-[#1C1C1F] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="font-semibold text-white">
                  {isEn ? 'Today’s adjustment' : 'Anpassung für heute'}
                </span>
                <span className="text-ink-secondary tabular-nums">
                  {previewPlan.slots.reduce((s, item) => s + item.targetSets, 0)}{' '}
                  {isEn ? 'sets' : 'Sätze'} · {previewPlan.slots.length}{' '}
                  {isEn ? 'exercises' : 'Übungen'}
                </span>
              </div>
              <ul className="space-y-1 text-[12.5px] text-ink-secondary">
                {previewPlan.summaryChanges.map((line) => (
                  <li key={line} className="flex items-center gap-2">
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--app-action)' }}
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Progressive Disclosure: Priorities & Optional Switches */}
            <div className="rounded-[20px] bg-[#1C1C1F] overflow-hidden">
              <button
                type="button"
                onClick={() => setOptionsOpen((v) => !v)}
                aria-expanded={optionsOpen}
                className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.04]"
              >
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-white">
                    {isEn ? 'Priorities & options' : 'Prioritäten & Optionen'}
                  </p>
                  <p className="text-[11.5px] text-ink-secondary">
                    {prioritySlotIds.length > 0
                      ? isEn
                        ? `${prioritySlotIds.length} pinned · supersets ${allowSupersets ? 'on' : 'off'}`
                        : `${prioritySlotIds.length} priorisiert · Supersätze ${allowSupersets ? 'an' : 'aus'}`
                      : isEn
                        ? 'Main lifts protected first · optional tweaks'
                        : 'Hauptübungen zuerst geschützt · optional anpassen'}
                  </p>
                </div>
                {optionsOpen ? (
                  <ChevronUp className="h-4 w-4 text-ink-secondary shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-ink-secondary shrink-0" />
                )}
              </button>

              <MotionDisclosure open={optionsOpen}>
                <div className="border-t border-white/[0.06] px-3.5 pb-3 pt-2 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-white">
                        {isEn ? 'Suggest antagonist supersets' : 'Supersätze vorschlagen'}
                      </p>
                      <p className="text-[11.5px] text-ink-secondary">
                        {isEn
                          ? 'Saves time without cutting muscle recovery.'
                          : 'Spart Zeit, ohne Muskelpausen zu kürzen.'}
                      </p>
                    </div>
                    <QuietSwitch
                      checked={allowSupersets}
                      onChange={() => {
                        haptics.selection();
                        setAllowSupersets((v) => !v);
                      }}
                      label={isEn ? 'Suggest antagonist supersets' : 'Supersätze vorschlagen'}
                    />
                  </div>

                  {hasCardio && (
                    <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.06]">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-white">
                          {isEn ? 'Keep planned cardio today' : 'Geplantes Cardio heute behalten'}
                        </p>
                        <p className="text-[11.5px] text-ink-secondary">
                          {isEn
                            ? 'Can be skipped for today if time is tight.'
                            : 'Kann bei knapper Zeit heute ausgelassen werden.'}
                        </p>
                      </div>
                      <QuietSwitch
                        checked={keepCardio}
                        onChange={() => {
                          haptics.selection();
                          setKeepCardio((v) => !v);
                        }}
                        label={isEn ? 'Keep planned cardio today' : 'Geplantes Cardio heute behalten'}
                      />
                    </div>
                  )}

                  {/* Per-Exercise Priority Pinning */}
                  <div className="pt-1 border-t border-white/[0.06] space-y-1.5">
                    <p className="text-[11.5px] font-medium text-ink-secondary">
                      {isEn
                        ? 'Tap to pin must-keep exercises for today:'
                        : 'Antippen, um Übungen für heute zu priorisieren:'}
                    </p>
                    <div className="divide-y divide-white/[0.06]">
                      {template.slots.map((slot) => {
                        const ex = exercisesMap.get(slot.primaryExerciseId);
                        const isPinned = prioritySlotIds.includes(slot.slotId);
                        const isOmitted = omittedSet.has(slot.slotId);
                        const adapted = adaptedBySlotId.get(slot.slotId);
                        return (
                          <button
                            key={slot.slotId}
                            type="button"
                            onClick={() => togglePriority(slot.slotId)}
                            className="w-full min-h-11 py-1.5 flex items-center justify-between gap-2 text-left active:opacity-75"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Pin
                                className="h-3.5 w-3.5 shrink-0 transition-colors"
                                style={{
                                  color: isPinned ? 'var(--app-action)' : 'rgba(142,142,147,0.45)',
                                }}
                              />
                              <span
                                className={`text-[13px] truncate ${
                                  isOmitted ? 'text-ink-tertiary line-through' : 'text-white/95'
                                }`}
                              >
                                {localizeExerciseName(
                                  slot.primaryExerciseId,
                                  ex?.name ?? slot.primaryExerciseId,
                                  lang,
                                )}
                              </span>
                            </div>
                            <span className="shrink-0 text-[11.5px] tabular-nums text-ink-secondary">
                              {isOmitted
                                ? isEn
                                  ? 'Skipped'
                                  : 'Ausgelassen'
                                : adapted
                                  ? `${adapted.targetSets} ${adapted.targetSets === 1 ? (isEn ? 'set' : 'Satz') : (isEn ? 'sets' : 'Sätze')}${adapted.supersetAdded ? ' · ⇄' : ''}`
                                  : `${slot.targetSets} ${slot.targetSets === 1 ? (isEn ? 'set' : 'Satz') : (isEn ? 'sets' : 'Sätze')}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </MotionDisclosure>
            </div>
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
