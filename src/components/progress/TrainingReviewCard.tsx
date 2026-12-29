import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronRight,
  Layers,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { haptics } from '../../engine/haptics';
import {
  buildTrainingReview,
  type EpistemicKind,
  type ReviewAction,
  type ReviewScope,
} from '../../engine/trainingReview';
import { useI18n } from '../../i18n';
import type {
  AppSettings,
  BodyMetric,
  Exercise,
  TrainingPlan,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { MotionDisclosure } from '../ui/MotionDisclosure';

interface Props {
  logs: WorkoutLog[];
  exercises: Map<string, Exercise>;
  templates: WorkoutTemplate[];
  settings: AppSettings;
  activePlan?: TrainingPlan | null;
  bodyMetrics: BodyMetric[];
  hideBodyMetrics: boolean;
  userBodyweightKg: number;
  previewReadOnly?: boolean;
  onOpenExercise: (exerciseId: string) => void;
  onOpenPlan?: () => void;
  onOpenBlockInPlan?: () => void;
  onChooseLowSleep?: () => void;
}

function epistemicLabel(kind: EpistemicKind, en: boolean): string {
  if (kind === 'observation') return en ? 'Observation' : 'Beobachtung';
  if (kind === 'estimate') return en ? 'Model estimate' : 'Modellbasierte Schätzung';
  return en ? 'Suggestion' : 'Vorschlag';
}

export function TrainingReviewCard({
  logs,
  exercises,
  templates,
  settings,
  activePlan,
  bodyMetrics,
  hideBodyMetrics,
  userBodyweightKg,
  previewReadOnly = false,
  onOpenExercise,
  onOpenPlan,
  onOpenBlockInPlan,
  onChooseLowSleep,
}: Props) {
  const { language, massUnit, numberText } = useI18n();
  const en = language === 'en';
  const [scope, setScope] = useState<ReviewScope>('week');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showAllTrends, setShowAllTrends] = useState(false);
  const [showAllRegions, setShowAllRegions] = useState(false);
  const [basisOpen, setBasisOpen] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setNowTick(Date.now());
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const report = useMemo(
    () =>
      buildTrainingReview({
        logs,
        exercises,
        templates,
        settings,
        activePlan,
        bodyMetrics,
        hideBodyMetrics,
        scope,
        now: new Date(nowTick),
        userBodyweightKg,
        lang: language,
        massUnit,
      }),
    [
      logs,
      exercises,
      templates,
      settings,
      activePlan,
      bodyMetrics,
      hideBodyMetrics,
      scope,
      nowTick,
      userBodyweightKg,
      language,
      massUnit,
    ],
  );

  // If block disappears (e.g. switched profile/plan), fall back cleanly to week.
  useEffect(() => {
    if (report.scope !== scope) setScope(report.scope);
  }, [report.scope, scope]);

  const handleSelectScope = (next: ReviewScope) => {
    if (next === scope) return;
    haptics.selection();
    setScope(next);
    setShowAllTrends(false);
    setShowAllRegions(false);
  };

  const canRunAction = (action: ReviewAction): boolean => {
    if (action.kind === 'open_exercise') return Boolean(action.exerciseId);
    if (action.kind === 'open_block') return Boolean(!previewReadOnly && (onOpenBlockInPlan || onOpenPlan));
    if (action.kind === 'open_plan') return Boolean(!previewReadOnly && onOpenPlan);
    if (action.kind === 'choose_low_sleep') return Boolean(!previewReadOnly && onChooseLowSleep);
    return false;
  };

  const runAction = (action: ReviewAction) => {
    haptics.selection();
    setSheetOpen(false);
    if (action.kind === 'open_exercise' && action.exerciseId) {
      onOpenExercise(action.exerciseId);
    } else if (action.kind === 'open_block') {
      (onOpenBlockInPlan ?? onOpenPlan)?.();
    } else if (action.kind === 'open_plan') {
      onOpenPlan?.();
    } else if (action.kind === 'choose_low_sleep') {
      onChooseLowSleep?.();
    }
  };

  const scopeLabel = (s: ReviewScope) => {
    if (s === 'week') return en ? 'Week' : 'Woche';
    if (s === 'month') return en ? 'Month' : 'Monat';
    return en ? 'Block' : 'Block';
  };

  const fmt1 = (n: number) => numberText(n, 1, 1);
  const fmtSignedPct = (n: number) => `${n > 0 ? '+' : ''}${fmt1(n)}\u00a0%`;

  // Compact card summary values
  const progressValue = (() => {
    const p = report.progress;
    if (p.comparableCount === 0) {
      return en ? 'No match yet' : 'Noch offen';
    }
    const parts: string[] = [];
    if (p.risingCount > 0) parts.push(`${p.risingCount}\u00a0↑`);
    if (p.steadyCount > 0) parts.push(`${p.steadyCount}\u00a0→`);
    if (p.fallingCount > 0) parts.push(`${p.fallingCount}\u00a0↓`);
    return parts.join(' · ');
  })();

  const progressSub = (() => {
    const p = report.progress;
    if (p.comparableCount === 0) {
      return en ? 'Needs ≥ 2 comparable sessions' : 'Ab 2 vergleichbaren Einheiten';
    }
    if (p.medianE1RmChangePct !== null) {
      return en
        ? `Median ${fmtSignedPct(p.medianE1RmChangePct)} est. e1RM`
        : `Median ${fmtSignedPct(p.medianE1RmChangePct)} gesch. e1RM`;
    }
    return en
      ? `${p.comparableCount} comparable`
      : `${p.comparableCount} vergleichbar`;
  })();

  const adherenceValue = (() => {
    const a = report.adherence;
    if (report.scope === 'block' && report.blockContext) {
      const b = report.blockContext;
      return b.isDeloadActive
        ? `${b.deloadCompletedSessions} / ${b.deloadTargetSessions}`
        : `${b.completedSessions} / ${b.targetSessions}`;
    }
    if (a.planMatchedSessions === 0 && a.otherPlanOrImportedSessions > 0) {
      return String(a.completedStrengthSessions);
    }
    if (a.plannedNominal !== null) {
      return `${a.planMatchedSessions} / ${a.plannedNominal}`;
    }
    return String(a.completedStrengthSessions);
  })();

  const adherenceSub = (() => {
    const a = report.adherence;
    if (report.scope === 'block' && report.blockContext) {
      return report.blockContext.phaseLabel;
    }
    if (a.planMatchedSessions === 0 && a.otherPlanOrImportedSessions > 0) {
      return en
        ? 'Other plan / import (0 on current plan)'
        : 'Anderer Plan / Import (0 im aktuellen Plan)';
    }
    if (a.partialSessions > 0) {
      return en
        ? `${a.partialSessions} partial`
        : `${a.partialSessions} Teil-Workout${a.partialSessions === 1 ? '' : 's'}`;
    }
    if (a.otherPlanOrImportedSessions > 0) {
      return en
        ? `+${a.otherPlanOrImportedSessions} other/import`
        : `+${a.otherPlanOrImportedSessions} fremd/Import`;
    }
    if (report.currentWindow.isInProgress && a.plannedToDate !== null) {
      return en
        ? `${a.plannedToDate} planned to date`
        : `${a.plannedToDate} bis heute geplant`;
    }
    return a.workSetsCompleted > 0
      ? en
        ? `${a.workSetsCompleted} working sets`
        : `${a.workSetsCompleted} Arbeitssätze`
      : en
        ? 'No sessions yet'
        : 'Noch keine Einheit';
  })();

  const stagnationValue =
    report.plateaus.length > 0
      ? en
        ? `${report.plateaus.length} ${report.plateaus.length === 1 ? 'exercise' : 'exercises'}`
        : `${report.plateaus.length} ${report.plateaus.length === 1 ? 'Übung' : 'Übungen'}`
      : report.dataQuality === 'empty'
        ? '–'
        : en
          ? 'None'
          : 'Keine';

  const stagnationSub =
    report.plateaus.length > 0
      ? `${report.plateaus[0].exerciseName} (${report.plateaus[0].sessionsCount}×)`
      : report.dataQuality === 'solid'
        ? en
          ? '≥ 3 regular sessions'
          : '≥ 3 reguläre Einheiten'
        : en
          ? 'Checked from 3 sessions'
          : 'Prüfung ab 3 Einheiten';

  const primaryAction = report.actions[0];
  const visibleTrends = showAllTrends
    ? report.progress.exercises
    : report.progress.exercises.slice(0, 5);
  const visibleRegions = showAllRegions
    ? report.volume.allRegions
    : report.volume.topRegions;

  const renderScopeSwitch = (compact: boolean) => (
    <div
      className={`review-scope-switch${compact ? '' : ' is-sheet'}`}
      role="group"
      aria-label={en ? 'Review timeframe' : 'Auswertungszeitraum'}
    >
      {report.availableScopes.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={report.scope === s}
          onClick={() => handleSelectScope(s)}
        >
          {scopeLabel(s)}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <section
        className="panel apple-surface review-card"
        aria-label={en ? 'Training review' : 'Trainingsauswertung'}
      >
        <div className="review-card-head">
          <div className="min-w-0">
            <h2>{en ? 'Training review' : 'Trainingsauswertung'}</h2>
            <small className="tabular-nums">
              {report.currentWindow.label} · {report.dataBasis.currentRangeLabel}
            </small>
          </div>
        </div>
        {renderScopeSwitch(true)}

        <div className="review-lead">
          <span className="review-epistemic">
            {epistemicLabel(report.headlineEpistemic, en)}
          </span>
          <strong className="review-headline">{report.headline}</strong>
          <p className="review-summary">{report.summaryText}</p>
          {report.limitedDataNotice && (
            <small className="review-limited-note">{report.limitedDataNotice}</small>
          )}
        </div>

        <div className="review-kpi-list" role="list">
          <div className="review-kpi-row" role="listitem">
            <span className="review-kpi-label">
              {en ? 'Comparable progress' : 'Fortschritt'}
              <small>{progressSub}</small>
            </span>
            <strong
              className={`review-kpi-val tabular-nums${
                report.progress.status === 'rising'
                  ? ' is-positive'
                  : report.progress.status === 'falling'
                    ? ' is-caution'
                    : ''
              }`}
            >
              {progressValue}
            </strong>
          </div>

          <div className="review-kpi-row" role="listitem">
            <span className="review-kpi-label">
              {en ? 'Plan adherence' : 'Planumsetzung'}
              <small>{adherenceSub}</small>
            </span>
            <strong className="review-kpi-val tabular-nums">
              {adherenceValue}
              {report.adherence.plannedNominal !== null || report.scope === 'block'
                ? ` ${en ? 'sess.' : 'Einh.'}`
                : ''}
            </strong>
          </div>

          <div className="review-kpi-row" role="listitem">
            <span className="review-kpi-label">
              {en ? 'Stagnation' : 'Stagnation'}
              <small className="truncate">{stagnationSub}</small>
            </span>
            <strong
              className={`review-kpi-val tabular-nums${
                report.plateaus.length > 0 ? ' is-caution' : ''
              }`}
            >
              {stagnationValue}
            </strong>
          </div>
        </div>

        {primaryAction && (
          <div className="review-next-step">
            <span className="review-epistemic">
              {en ? 'Next step · Suggestion' : 'Nächster Schritt · Vorschlag'}
            </span>
            <p className="review-next-title">{primaryAction.title}</p>
            <small>{primaryAction.detail}</small>
            {canRunAction(primaryAction) && primaryAction.actionLabel && (
              <button
                type="button"
                className="review-inline-action text"
                onClick={() => runAction(primaryAction)}
              >
                <span>{primaryAction.actionLabel}</span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          className="review-detail-trigger"
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          onClick={() => {
            haptics.selection();
            setSheetOpen(true);
          }}
        >
          <span>{en ? 'Details & data basis' : 'Details & Datengrundlage'}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </section>

      <ModalSheet
        open={sheetOpen}
        title={en ? 'Training review' : 'Trainingsauswertung'}
        onClose={() => setSheetOpen(false)}
      >
        <div className="progress-modern detail review-sheet">
          {renderScopeSwitch(false)}

          <div className="review-sheet-intro">
            <small className="tabular-nums">
              {report.currentWindow.label} ({report.dataBasis.currentRangeLabel})
              {report.baselineWindow && report.dataBasis.baselineRangeLabel
                ? ` · ${en ? 'vs.' : 'ggü.'} ${report.baselineWindow.label} (${report.dataBasis.baselineRangeLabel})`
                : ''}
            </small>
            <span className="review-epistemic">
              {epistemicLabel(report.headlineEpistemic, en)}
            </span>
            <strong className="review-headline">{report.headline}</strong>
            <p className="review-summary">{report.summaryText}</p>
            {report.limitedDataNotice && (
              <small className="review-limited-note">{report.limitedDataNotice}</small>
            )}
          </div>

          {/* 1. Comparable Strength Progress */}
          <section className="review-sheet-section">
            <div className="review-sheet-section-head">
              <h3>{en ? 'Comparable exercises' : 'Vergleichbare Übungen'}</h3>
              <span className="review-epistemic">
                {report.progress.medianE1RmChangePct !== null
                  ? en
                    ? 'Observation & estimate'
                    : 'Beobachtung & Schätzung'
                  : en
                    ? 'Observation'
                    : 'Beobachtung'}
              </span>
            </div>

            {report.progress.exercises.length === 0 ? (
              <p className="review-sheet-empty">
                {en
                  ? 'No directly comparable regular exercise pairs in this timeframe yet.'
                  : 'In diesem Zeitraum liegen noch keine direkt vergleichbaren regulären Übungspaare vor.'}
              </p>
            ) : (
              <>
                <div className="review-sheet-list">
                  {visibleTrends.map((item) => {
                    const deltaDisplay = item.isTimeBased
                      ? `${item.repsDelta > 0 ? '+' : ''}${item.repsDelta}\u00a0${en ? 's' : 'Sek.'}`
                      : item.e1RmDeltaPct !== null
                        ? fmtSignedPct(item.e1RmDeltaPct)
                        : en
                          ? 'Steady'
                          : 'Konstant';
                    return (
                      <button
                        key={item.exerciseId}
                        type="button"
                        className="review-exercise-row"
                        onClick={() => {
                          haptics.selection();
                          setSheetOpen(false);
                          onOpenExercise(item.exerciseId);
                        }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="review-ex-title">
                            {item.exerciseName}
                            {item.isPrInPeriod && (
                              <Award
                                size={13}
                                className="best inline-block ml-1 align-[-2px]"
                                aria-label={en ? 'Personal record' : 'Rekord'}
                              />
                            )}
                          </span>
                          <small className="tabular-nums">
                            {item.summaryText}
                            {item.rirDelta !== null && Math.abs(item.rirDelta) >= 0.5
                              ? ` · RIR ${item.rirDelta > 0 ? '+' : ''}${fmt1(item.rirDelta)}`
                              : ''}
                            {item.contextConfidence === 'legacy'
                              ? en
                                ? ' · legacy match'
                                : ' · Altdaten'
                              : ''}
                          </small>
                        </span>
                        <span
                          className={`review-trend-val tabular-nums is-${item.direction}`}
                        >
                          {item.direction === 'rising' ? (
                            <TrendingUp size={14} aria-hidden="true" />
                          ) : item.direction === 'falling' ? (
                            <TrendingDown size={14} aria-hidden="true" />
                          ) : (
                            <Minus size={13} aria-hidden="true" />
                          )}
                          <span>{deltaDisplay}</span>
                        </span>
                        <ChevronRight size={15} className="text-ink-tertiary shrink-0" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>

                {report.progress.exercises.length > 5 && (
                  <button
                    type="button"
                    className="review-disclosure-btn text"
                    aria-expanded={showAllTrends}
                    onClick={() => setShowAllTrends((v) => !v)}
                  >
                    <span>
                      {showAllTrends
                        ? en
                          ? 'Show fewer exercises'
                          : 'Weniger Übungen anzeigen'
                        : en
                          ? `Show all ${report.progress.exercises.length} comparable exercises`
                          : `Alle ${report.progress.exercises.length} vergleichbaren Übungen`}
                    </span>
                    <ChevronDown
                      size={15}
                      className={showAllTrends ? 'rotate-180 transition-transform' : 'transition-transform'}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </>
            )}
          </section>

          {/* 2. Plan adherence & observed deviations */}
          <section className="review-sheet-section">
            <div className="review-sheet-section-head">
              <h3>{en ? 'Plan adherence' : 'Planumsetzung'}</h3>
              <span className="review-epistemic">{epistemicLabel('observation', en)}</span>
            </div>

            <div className="review-sheet-list">
              <div className="review-stat-row">
                <span>
                  {en ? 'Completed strength sessions' : 'Absolvierte Krafteinheiten'}
                  {report.adherence.plannedNominal !== null && (
                    <small>
                      {report.scope === 'block' && report.blockContext
                        ? `${report.blockContext.goalLabel} · ${report.blockContext.phaseLabel}`
                        : report.adherence.plannedIsEstimate
                          ? en
                            ? `Plan reference: ${report.adherence.plannedNominal} (${report.adherence.plannedToDate ?? report.adherence.plannedNominal} to date)`
                            : `Plan-Richtwert: ${report.adherence.plannedNominal} (${report.adherence.plannedToDate ?? report.adherence.plannedNominal} bis heute)`
                          : en
                            ? `Planned: ${report.adherence.plannedNominal} (${report.adherence.plannedToDate ?? report.adherence.plannedNominal} to date)`
                            : `Geplant: ${report.adherence.plannedNominal} (${report.adherence.plannedToDate ?? report.adherence.plannedNominal} bis heute)`}
                    </small>
                  )}
                </span>
                <strong className="tabular-nums">
                  {report.adherence.completedStrengthSessions}
                  {report.adherence.previousCompletedStrengthSessions > 0 && report.baselineWindow
                    ? ` (${en ? 'prev.' : 'vorher'} ${report.adherence.previousCompletedStrengthSessions})`
                    : ''}
                </strong>
              </div>

              {report.adherence.otherPlanOrImportedSessions > 0 && (
                <div className="review-stat-row">
                  <span>
                    {en ? 'Current plan vs. other / imported' : 'Aktueller Plan vs. fremd / Import'}
                  </span>
                  <strong className="tabular-nums">
                    {report.adherence.planMatchedSessions} · {report.adherence.otherPlanOrImportedSessions}
                  </strong>
                </div>
              )}

              <div className="review-stat-row">
                <span>
                  {en ? 'Working sets (excl. warm-ups)' : 'Arbeitssätze (ohne Aufwärmen)'}
                  {report.adherence.workSetsPlanned !== null &&
                    report.adherence.setCompletionPct !== null && (
                      <small className="tabular-nums">
                        {en
                          ? `${report.adherence.setCompletionPct}% of ${report.adherence.workSetsPlanned} planned sets`
                          : `${report.adherence.setCompletionPct} % von ${report.adherence.workSetsPlanned} geplanten Sätzen`}
                      </small>
                    )}
                </span>
                <strong className="tabular-nums">{report.adherence.workSetsCompleted}</strong>
              </div>

              {report.adherence.partialSessions > 0 && (
                <div className="review-stat-row">
                  <span>{en ? 'Partial workouts' : 'Teil-Workouts'}</span>
                  <strong className="tabular-nums">{report.adherence.partialSessions}</strong>
                </div>
              )}

              {report.adherence.cardioOnlySessions > 0 && (
                <div className="review-stat-row">
                  <span>{en ? 'Standalone cardio (separate)' : 'Eigenständiges Cardio (getrennt)'}</span>
                  <strong className="tabular-nums">{report.adherence.cardioOnlySessions}</strong>
                </div>
              )}
            </div>

            {report.blockContext && report.blockContext.priorityStatuses.length > 0 && (
              <div className="review-block-focus">
                <div className="review-sheet-section-head">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-white">
                    <Layers size={14} style={{ color: 'var(--action)' }} aria-hidden="true" />
                    {en ? 'Block focus (eff. sets/wk)' : 'Blockfokus (eff. Sätze/Wo.)'}
                  </span>
                  <span className="review-epistemic">{epistemicLabel('estimate', en)}</span>
                </div>
                <div className="review-sheet-list">
                  {report.blockContext.priorityStatuses.map((p) => (
                    <div key={p.focus} className="review-stat-row">
                      <span>
                        {p.label}
                        <small>
                          {en
                            ? `Planned ~${fmt1(p.plannedEffectivePerWeek)}/wk (incl. 0.5× sec.)`
                            : `Plan ~${fmt1(p.plannedEffectivePerWeek)}/Wo. (inkl. 0,5× Sek.)`}
                        </small>
                      </span>
                      <strong className="tabular-nums">
                        ~{fmt1(p.actualEffectivePerWeek)}/{en ? 'wk' : 'Wo.'}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {report.explanations.length > 0 && (
              <ul className="review-explanations">
                {report.explanations.map((exp) => (
                  <li key={exp.id}>{exp.text}</li>
                ))}
              </ul>
            )}

            {report.bodyContextNote && (
              <p className="review-body-context">{report.bodyContextNote}</p>
            )}

            {!previewReadOnly && (onOpenBlockInPlan || onOpenPlan) && (
              <button
                type="button"
                className="review-inline-action text"
                onClick={() => {
                  haptics.selection();
                  setSheetOpen(false);
                  if (report.scope === 'block' && onOpenBlockInPlan) onOpenBlockInPlan();
                  else onOpenPlan?.();
                }}
              >
                <span>
                  {report.scope === 'block' && onOpenBlockInPlan
                    ? en
                      ? 'Open training block in Plan'
                      : 'Trainingsblock im Plan öffnen'
                    : en
                      ? 'Open training plan'
                      : 'Trainingsplan öffnen'}
                </span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            )}
          </section>

          {/* 3. Weighted muscle volume (1.0x direct + 0.5x secondary) */}
          {report.volume.allRegions.length > 0 && (
            <section className="review-sheet-section">
              <div className="review-sheet-section-head">
                <h3>{en ? 'Muscle volume' : 'Muskelvolumen'}</h3>
                <span className="review-epistemic">{epistemicLabel('estimate', en)}</span>
              </div>
              <small className="review-section-sub">
                {en
                  ? 'Direct working sets + 0.5× secondary involvement (matches Muscle Atlas).'
                  : 'Direkte Arbeitssätze + 0,5× Sekundärbeteiligung (konsistent zum Muskelatlas).'}
              </small>
              <div className="review-sheet-list">
                {visibleRegions.map((row) => (
                  <div key={row.region} className="review-stat-row">
                    <span>
                      {row.label}
                      <small className="tabular-nums">
                        {row.directSets} {en ? 'direct' : 'direkt'}
                        {row.secondarySets > 0
                          ? ` · +${row.secondarySets}×${fmt1(0.5)} ${en ? 'sec.' : 'sek.'}`
                          : ''}
                      </small>
                    </span>
                    <strong className="tabular-nums">
                      {fmt1(row.effectiveSets)}
                      {report.baselineWindow && row.previousEffectiveSets > 0 && (
                        <span className="review-vol-delta">
                          {' '}
                          ({row.deltaEffectiveSets > 0 ? '+' : ''}
                          {fmt1(row.deltaEffectiveSets)})
                        </span>
                      )}
                    </strong>
                  </div>
                ))}
              </div>
              {report.volume.allRegions.length > report.volume.topRegions.length && (
                <button
                  type="button"
                  className="review-disclosure-btn text"
                  aria-expanded={showAllRegions}
                  onClick={() => setShowAllRegions((v) => !v)}
                >
                  <span>
                    {showAllRegions
                      ? en
                        ? 'Show top regions'
                        : 'Nur Top-Regionen anzeigen'
                      : en
                        ? `Show all ${report.volume.allRegions.length} regions`
                        : `Alle ${report.volume.allRegions.length} Muskelregionen`}
                  </span>
                  <ChevronDown
                    size={15}
                    className={showAllRegions ? 'rotate-180 transition-transform' : 'transition-transform'}
                    aria-hidden="true"
                  />
                </button>
              )}
            </section>
          )}

          {/* 4. Stagnating exercises */}
          <section className="review-sheet-section">
            <div className="review-sheet-section-head">
              <h3>{en ? 'Stagnating exercises' : 'Stagnierende Übungen'}</h3>
              <span className="review-epistemic">{epistemicLabel('observation', en)}</span>
            </div>
            {report.plateaus.length === 0 ? (
              <p className="review-sheet-empty">
                {report.dataQuality === 'solid'
                  ? en
                    ? 'No exercise has stayed unchanged across 3 comparable regular sessions.'
                    : 'Keine Übung stagniert über 3 vergleichbare reguläre Einheiten.'
                  : en
                    ? 'Plateau detection requires at least 3 complete regular sessions in the same context.'
                    : 'Für eine Plateau-Prüfung braucht eine Übung mind. 3 vollständige reguläre Einheiten im selben Kontext.'}
              </p>
            ) : (
              <div className="review-sheet-list">
                {report.plateaus.map((item) => (
                  <button
                    key={item.exerciseId}
                    type="button"
                    className="review-exercise-row"
                    onClick={() => {
                      haptics.selection();
                      setSheetOpen(false);
                      onOpenExercise(item.exerciseId);
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="review-ex-title">
                        {item.exerciseName} · {item.sessionsCount}×
                      </span>
                      <small className="tabular-nums">{item.lastSetLabel}</small>
                      <small>{item.note}</small>
                    </span>
                    <ChevronRight size={15} className="text-ink-tertiary shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 5. Concrete next steps */}
          {report.actions.length > 0 && (
            <section className="review-sheet-section">
              <div className="review-sheet-section-head">
                <h3>{en ? 'Possible next steps' : 'Mögliche nächste Schritte'}</h3>
                <span className="review-epistemic">{epistemicLabel('suggestion', en)}</span>
              </div>
              <div className="review-actions-list">
                {report.actions.map((action) => (
                  <div key={action.id} className="review-action-item">
                    <strong className="review-next-title">{action.title}</strong>
                    <small>{action.detail}</small>
                    {canRunAction(action) && action.actionLabel && (
                      <button
                        type="button"
                        className="review-inline-action text"
                        onClick={() => runAction(action)}
                      >
                        <span>{action.actionLabel}</span>
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 6. Collapsible Data Basis & Methodology */}
          <section className="review-sheet-section">
            <button
              type="button"
              className="review-disclosure-head"
              aria-expanded={basisOpen}
              onClick={() => {
                haptics.selection();
                setBasisOpen((v) => !v);
              }}
            >
              <span>{en ? 'Data basis & methodology' : 'Datengrundlage & Methodik'}</span>
              <ChevronDown
                size={16}
                className={basisOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
                aria-hidden="true"
              />
            </button>
            <MotionDisclosure open={basisOpen}>
              <div className="review-basis-body">
                <div className="review-sheet-list">
                  <div className="review-stat-row">
                    <span>{en ? 'Local period' : 'Lokaler Zeitraum'}</span>
                    <strong className="tabular-nums">{report.dataBasis.currentRangeLabel}</strong>
                  </div>
                  {report.dataBasis.baselineRangeLabel && (
                    <div className="review-stat-row">
                      <span>{en ? 'Comparison window' : 'Vergleichszeitraum'}</span>
                      <strong className="tabular-nums">{report.dataBasis.baselineRangeLabel}</strong>
                    </div>
                  )}
                  <div className="review-stat-row">
                    <span>{en ? 'Regular / reduced sessions' : 'Reguläre / reduzierte Einheiten'}</span>
                    <strong className="tabular-nums">
                      {report.dataBasis.regularStrengthSessions} / {report.dataBasis.reducedModeSessions}
                    </strong>
                  </div>
                  <div className="review-stat-row">
                    <span>{en ? 'Comparable / excluded exercises' : 'Vergleichbare / ausgeschlossene Übungen'}</span>
                    <strong className="tabular-nums">
                      {report.dataBasis.comparableExercises} / {report.dataBasis.nonComparableExercises}
                    </strong>
                  </div>
                  {report.dataBasis.prCountInPeriod > 0 && (
                    <div className="review-stat-row">
                      <span>{en ? 'New PRs in period' : 'Neue Rekorde im Zeitraum'}</span>
                      <strong className="tabular-nums">{report.dataBasis.prCountInPeriod}</strong>
                    </div>
                  )}
                </div>
                <p className="review-methodology-note">
                  {en
                    ? '100% calculated locally on your device. Working sets exclude warm-ups; secondary muscles count 0.5×. Strength trends compare regular sessions of the same exercise, equipment variant, and compatible rep range. e1RM (Epley) and fractional volume are model estimates. Patterns in logged data do not prove cause and effect.'
                    : '100 % lokal auf deinem Gerät berechnet. Arbeitssätze schließen Aufwärmsätze aus; Sekundärmuskeln zählen 0,5×. Kraftvergleiche nutzen reguläre Einheiten derselben Übung, Gerätevariante und passender Wdh.-Bereiche. e1RM (Epley) und fraktionales Volumen sind Modellschätzungen. Muster in Trainingsdaten belegen keine kausale Ursache.'}
                </p>
              </div>
            </MotionDisclosure>
          </section>
        </div>
      </ModalSheet>
    </>
  );
}
