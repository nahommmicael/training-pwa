import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  Minus,
  Pause,
  Play,
  Plus,
  SkipForward,
  Timer,
  Trash2,
} from 'lucide-react';
import {
  CARDIO_INTERVAL_PRESETS,
  CARDIO_MACHINES,
  computeIntervalTotalMinutes,
  computeIntervalTotalSeconds,
  estimateCardioLoad,
  getCardioEffortLabel,
  getCardioMachine,
  getCardioMachineName,
  getCardioIntervalPhase,
  sanitizeCardioMetrics,
  type ActiveCardioEntry,
  type CardioEffort,
  type CardioIntervalConfig,
  type CardioMachineId,
  type CardioMetricKey,
  type CardioMetrics,
  type CardioMode,
  type PlannedCardioBlock,
} from '../../engine/cardio';
import { haptics } from '../../engine/haptics';
import type { CardioActivityState } from '../../engine/workoutLiveActivity';
import { playTimerChime, unlockAudio } from '../../engine/hardware';
import { ModalSheet } from '../ui/ModalSheet';
import { MotionDetails } from '../ui/MotionDetails';
import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';

export interface CardioSavePayload {
  machineId: CardioMachineId;
  mode: CardioMode;
  durationMinutes: number;
  effort: CardioEffort;
  metrics?: CardioMetrics;
  intervals?: CardioIntervalConfig;
  startLiveRunner?: boolean;
}

export interface CardioPickerSheetProps {
  open: boolean;
  onClose: () => void;
  lang: 'de' | 'en';
  modeVariant: 'plan' | 'log';
  initialValue?: Partial<PlannedCardioBlock & ActiveCardioEntry>;
  onSave: (payload: CardioSavePayload) => void;
  onDelete?: () => void;
}

const STEADY_QUICK_MINS = [10, 15, 20, 30] as const;
const EFFORT_OPTIONS: readonly CardioEffort[] = ['easy', 'moderate', 'hard'];

const METRIC_LABELS: Record<CardioMetricKey, { de: string; en: string; unit: string; step: string }> = {
  distanceKm: { de: 'Distanz', en: 'Distance', unit: 'km', step: '0.1' },
  level: { de: 'Stufe / Widerstand', en: 'Level / Resistance', unit: '', step: '1' },
  speedKmh: { de: 'Tempo', en: 'Speed', unit: 'km/h', step: '0.5' },
  inclinePct: { de: 'Steigung', en: 'Incline', unit: '%', step: '0.5' },
};

function parseOptionalNumber(raw: string): number | undefined {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return undefined;
  const n = parseFloat(normalized);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export const CardioPickerSheet: React.FC<CardioPickerSheetProps> = ({
  open,
  onClose,
  lang,
  modeVariant,
  initialValue,
  onSave,
  onDelete,
}) => {
  const isEn = lang === 'en';
  const [tier, setTier] = useState<'core' | 'extended'>('core');
  const [machineId, setMachineId] = useState<CardioMachineId>('treadmill');
  const [mode, setMode] = useState<CardioMode>('steady');
  const [durationMinutes, setDurationMinutes] = useState<number>(15);
  const [effort, setEffort] = useState<CardioEffort>('moderate');
  const [distanceRaw, setDistanceRaw] = useState('');
  const [levelRaw, setLevelRaw] = useState('');
  const [speedRaw, setSpeedRaw] = useState('');
  const [inclineRaw, setInclineRaw] = useState('');
  const [workSec, setWorkSec] = useState<number>(30);
  const [restSec, setRestSec] = useState<number>(30);
  const [rounds, setRounds] = useState<number>(8);

  useEffect(() => {
    if (!open) return;
    const initMachine = initialValue?.machineId ?? 'treadmill';
    const spec = getCardioMachine(initMachine);
    setTier(spec.tier);
    setMachineId(initMachine);
    setMode(initialValue?.mode ?? 'steady');
    setDurationMinutes(
      initialValue?.durationMinutes ?? initialValue?.targetMinutes ?? 15,
    );
    setEffort(initialValue?.effort ?? 'moderate');
    setDistanceRaw(
      initialValue?.metrics?.distanceKm ? String(initialValue.metrics.distanceKm) : '',
    );
    setLevelRaw(
      initialValue?.metrics?.level ? String(initialValue.metrics.level) : '',
    );
    setSpeedRaw(
      initialValue?.metrics?.speedKmh ? String(initialValue.metrics.speedKmh) : '',
    );
    setInclineRaw(
      initialValue?.metrics?.inclinePct ? String(initialValue.metrics.inclinePct) : '',
    );
    setWorkSec(initialValue?.intervals?.workSec ?? 30);
    setRestSec(initialValue?.intervals?.restSec ?? 30);
    setRounds(initialValue?.intervals?.rounds ?? 8);
  }, [open, initialValue]);

  const machineSpec = useMemo(() => getCardioMachine(machineId), [machineId]);
  const visibleMachines = useMemo(
    () => CARDIO_MACHINES.filter((m) => m.tier === tier),
    [tier],
  );

  const effectiveIntervalCfg: CardioIntervalConfig = useMemo(
    () => ({
      workSec: Math.max(5, workSec),
      restSec: Math.max(0, restSec),
      rounds: Math.max(1, rounds),
    }),
    [workSec, restSec, rounds],
  );

  const effectiveMinutes =
    mode === 'intervals'
      ? computeIntervalTotalMinutes(effectiveIntervalCfg)
      : Math.max(1, Math.round(durationMinutes || 1));

  const parsedMetrics = useMemo(
    () =>
      sanitizeCardioMetrics({
        distanceKm: machineSpec.optionalMetrics.includes('distanceKm')
          ? parseOptionalNumber(distanceRaw)
          : undefined,
        level: machineSpec.optionalMetrics.includes('level')
          ? parseOptionalNumber(levelRaw)
          : undefined,
        speedKmh: machineSpec.optionalMetrics.includes('speedKmh')
          ? parseOptionalNumber(speedRaw)
          : undefined,
        inclinePct: machineSpec.optionalMetrics.includes('inclinePct')
          ? parseOptionalNumber(inclineRaw)
          : undefined,
      }),
    [machineSpec.optionalMetrics, distanceRaw, levelRaw, speedRaw, inclineRaw],
  );

  const estLoad = useMemo(
    () =>
      estimateCardioLoad({
        machineId,
        mode,
        durationMinutes: effectiveMinutes,
        effort,
        metrics: parsedMetrics,
      }),
    [machineId, mode, effectiveMinutes, effort, parsedMetrics],
  );

  const buildPayload = (startLiveRunner = false): CardioSavePayload => ({
    machineId,
    mode,
    durationMinutes: effectiveMinutes,
    effort,
    metrics: parsedMetrics,
    intervals: mode === 'intervals' ? effectiveIntervalCfg : undefined,
    startLiveRunner,
  });

  const handleSubmit = (startLiveRunner = false) => {
    haptics.selection();
    if (startLiveRunner) unlockAudio();
    onSave(buildPayload(startLiveRunner));
    onClose();
  };

  const metricInputValue = (key: CardioMetricKey) => {
    if (key === 'distanceKm') return distanceRaw;
    if (key === 'level') return levelRaw;
    if (key === 'speedKmh') return speedRaw;
    return inclineRaw;
  };
  const setMetricInputValue = (key: CardioMetricKey, val: string) => {
    if (key === 'distanceKm') setDistanceRaw(val);
    else if (key === 'level') setLevelRaw(val);
    else if (key === 'speedKmh') setSpeedRaw(val);
    else setInclineRaw(val);
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={
        modeVariant === 'plan'
          ? isEn
            ? 'Cardio block (optional)'
            : 'Cardio-Block (optional)'
          : isEn
            ? 'Log cardio'
            : 'Cardio loggen'
      }
      subtitle={
        isEn
          ? 'Indoor gym machines · kept separate from strength volume'
          : 'Studio-Geräte · getrennt vom Kraft-Volumen'
      }
    >
      <div className="space-y-4 pb-3">
        {/* Geräte-Kategorie (Kern vs. Erweitert) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-white/65">
              {isEn ? 'Machine' : 'Gerät'}
            </span>
            <div className="inline-flex rounded-full bg-white/[0.06] p-0.5">
              {(
                [
                  ['core', isEn ? 'Core (8)' : 'Kern (8)'],
                  ['extended', isEn ? 'More (4)' : 'Weitere (4)'],
                ] as const
              ).map(([tKey, label]) => {
                const active = tier === tKey;
                return (
                  <button
                    key={tKey}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      haptics.selection();
                      setTier(tKey);
                    }}
                    className={`h-7 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors ${
                      active ? 'bg-white text-black' : 'text-ink-secondary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {visibleMachines.map((m) => {
              const active = m.id === machineId;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    haptics.selection();
                    setMachineId(m.id);
                  }}
                  className={`min-h-[42px] rounded-2xl px-3 py-2 text-left text-[13px] font-medium flex items-center justify-between gap-1.5 transition-colors active:scale-[0.98] ${
                    active
                      ? 'bg-white text-black font-semibold'
                      : 'bg-white/[0.05] border border-white/[0.08] text-white/88'
                  }`}
                >
                  <span className="truncate">{isEn ? m.nameEn : m.nameDe}</span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.6} />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Modus: Standard (Steady) | Intervalle */}
        <SlidingSegmentedControl
          index={mode === 'intervals' ? 1 : 0}
          count={2}
          label={isEn ? 'Cardio mode' : 'Cardio-Modus'}
          role="tablist"
          className="relative grid grid-cols-2 rounded-full border border-white/[0.09] bg-white/[0.04] p-1"
          pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/2)] rounded-full segment-pill-inset"
          pillStyle={{ backgroundColor: 'var(--app-action)' }}
        >
          {(
            [
              ['steady', isEn ? 'Steady' : 'Standard'],
              ['intervals', isEn ? 'Intervals' : 'Intervalle'],
            ] as const
          ).map(([mKey, label]) => {
            const active = mode === mKey;
            return (
              <button
                key={mKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  haptics.selection();
                  setMode(mKey);
                }}
                className="relative z-10 min-h-10 rounded-full text-[13px] font-semibold transition-colors"
                style={{ color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)' }}
              >
                {label}
              </button>
            );
          })}
        </SlidingSegmentedControl>

        {mode === 'steady' ? (
          <div className="space-y-3.5">
            {/* Dauer (Pflichtfeld) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[12px] font-semibold uppercase tracking-wider text-white/65">
                  {isEn ? 'Duration (min)' : 'Dauer (Min.)'}
                </label>
                <span className="text-[11.5px] text-ink-secondary tabular-nums">
                  {isEn ? `Est. load ≈ ${estLoad}` : `Geschätzte Belastung ≈ ${estLoad}`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={isEn ? 'Decrease minutes' : 'Minuten verringern'}
                  onClick={() => {
                    haptics.stepperTick();
                    setDurationMinutes((v) => Math.max(1, v - 5));
                  }}
                  className="h-11 w-11 shrink-0 rounded-2xl bg-white/[0.06] border border-white/[0.09] flex items-center justify-center text-white active:bg-white/[0.12]"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setDurationMinutes(Number.isFinite(n) && n >= 0 ? Math.min(240, n) : 0);
                  }}
                  className="flex-1 h-11 rounded-2xl bg-black/45 border border-white/[0.10] text-center text-[18px] font-semibold text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
                />
                <button
                  type="button"
                  aria-label={isEn ? 'Increase minutes' : 'Minuten erhöhen'}
                  onClick={() => {
                    haptics.stepperTick();
                    setDurationMinutes((v) => Math.min(240, v + 5));
                  }}
                  className="h-11 w-11 shrink-0 rounded-2xl bg-white/[0.06] border border-white/[0.09] flex items-center justify-center text-white active:bg-white/[0.12]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {STEADY_QUICK_MINS.map((mins) => {
                  const active = durationMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setDurationMinutes(mins);
                      }}
                      className={`flex-1 h-8 rounded-full text-[12.5px] font-semibold tabular-nums transition-colors ${
                        active
                          ? 'bg-white/[0.18] text-white border border-white/[0.22]'
                          : 'bg-white/[0.05] text-ink-secondary border border-white/[0.07]'
                      }`}
                    >
                      {mins} {isEn ? 'm' : 'Min.'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Subjektive Belastung */}
            <div className="space-y-1.5">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-white/65">
                {isEn ? 'Effort (optional)' : 'Belastung (optional)'}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {EFFORT_OPTIONS.map((eff) => {
                  const active = effort === eff;
                  return (
                    <button
                      key={eff}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        haptics.selection();
                        setEffort(eff);
                      }}
                      className={`h-10 rounded-full text-[12.5px] font-semibold transition-colors ${
                        active
                          ? 'bg-white text-black'
                          : 'bg-white/[0.06] border border-white/[0.08] text-ink-secondary'
                      }`}
                    >
                      {getCardioEffortLabel(eff, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optionale gerätespezifische Werte */}
            {modeVariant === 'log' && (
              <MotionDetails
                className="rounded-2xl bg-white/[0.03] border border-white/[0.07] px-3.5 py-2.5"
                summaryClassName="flex items-center justify-between cursor-pointer list-none text-[13px] font-medium text-white/85 w-full"
                summary={
                  <>
                    <span>{isEn ? 'Optional machine details' : 'Optionale Gerätewerte'}</span>
                    <ChevronDown className="h-4 w-4 text-ink-secondary" />
                  </>
                }
              >
                <div className="grid grid-cols-2 gap-2.5 pt-3">
                  {machineSpec.optionalMetrics.map((mKey) => {
                    const meta = METRIC_LABELS[mKey];
                    return (
                      <label key={mKey} className="space-y-1">
                        <span className="block text-[11.5px] text-ink-secondary">
                          {isEn ? meta.en : meta.de}
                          {meta.unit ? ` (${meta.unit})` : ''}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step={meta.step}
                          min={0}
                          value={metricInputValue(mKey)}
                          onChange={(e) => setMetricInputValue(mKey, e.target.value)}
                          placeholder="—"
                          className="w-full h-10 rounded-xl bg-black/45 border border-white/[0.09] px-3 text-[16px] text-white tabular-nums placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
                        />
                      </label>
                    );
                  })}
                </div>
              </MotionDetails>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Presets */}
            <div className="space-y-1.5">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-white/65">
                {isEn ? 'Presets' : 'Vorlagen'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CARDIO_INTERVAL_PRESETS.map((preset) => {
                  const active =
                    workSec === preset.workSec &&
                    restSec === preset.restSec &&
                    rounds === preset.rounds;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setWorkSec(preset.workSec);
                        setRestSec(preset.restSec);
                        setRounds(preset.rounds);
                        setEffort('hard');
                      }}
                      className={`h-8 rounded-full px-3 text-[12px] font-semibold tabular-nums transition-colors ${
                        active
                          ? 'bg-white text-black'
                          : 'bg-white/[0.06] border border-white/[0.08] text-ink-secondary'
                      }`}
                    >
                      {isEn ? preset.labelEn : preset.labelDe}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Work / Rest / Rounds Stepper */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-black/40 border border-white/[0.07] p-2.5 text-center space-y-1.5">
                <p className="text-[11px] text-ink-secondary">
                  {isEn ? 'Fast (s)' : 'Schnell (s)'}
                </p>
                <p className="text-[17px] font-semibold text-white tabular-nums">{workSec}</p>
                <div className="flex items-center justify-center gap-1">
                  <button
                    type="button"
                    aria-label={isEn ? 'Less fast time' : 'Schnelle Phase kürzer'}
                    onClick={() => {
                      haptics.stepperTick();
                      setWorkSec((v) => Math.max(10, v - 5));
                    }}
                    className="h-8 w-8 rounded-lg bg-white/[0.08] text-white flex items-center justify-center active:bg-white/[0.16]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={isEn ? 'More fast time' : 'Schnelle Phase länger'}
                    onClick={() => {
                      haptics.stepperTick();
                      setWorkSec((v) => Math.min(300, v + 5));
                    }}
                    className="h-8 w-8 rounded-lg bg-white/[0.08] text-white flex items-center justify-center active:bg-white/[0.16]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-black/40 border border-white/[0.07] p-2.5 text-center space-y-1.5">
                <p className="text-[11px] text-ink-secondary">
                  {isEn ? 'Easy (s)' : 'Langsam (s)'}
                </p>
                <p className="text-[17px] font-semibold text-white tabular-nums">{restSec}</p>
                <div className="flex items-center justify-center gap-1">
                  <button
                    type="button"
                    aria-label={isEn ? 'Less recovery time' : 'Langsame Phase kürzer'}
                    onClick={() => {
                      haptics.stepperTick();
                      setRestSec((v) => Math.max(0, v - 5));
                    }}
                    className="h-8 w-8 rounded-lg bg-white/[0.08] text-white flex items-center justify-center active:bg-white/[0.16]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={isEn ? 'More recovery time' : 'Langsame Phase länger'}
                    onClick={() => {
                      haptics.stepperTick();
                      setRestSec((v) => Math.min(300, v + 5));
                    }}
                    className="h-8 w-8 rounded-lg bg-white/[0.08] text-white flex items-center justify-center active:bg-white/[0.16]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-black/40 border border-white/[0.07] p-2.5 text-center space-y-1.5">
                <p className="text-[11px] text-ink-secondary">
                  {isEn ? 'Rounds' : 'Runden'}
                </p>
                <p className="text-[17px] font-semibold text-white tabular-nums">{rounds}</p>
                <div className="flex items-center justify-center gap-1">
                  <button
                    type="button"
                    aria-label={isEn ? 'Fewer rounds' : 'Weniger Runden'}
                    onClick={() => {
                      haptics.stepperTick();
                      setRounds((v) => Math.max(1, v - 1));
                    }}
                    className="h-8 w-8 rounded-lg bg-white/[0.08] text-white flex items-center justify-center active:bg-white/[0.16]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={isEn ? 'More rounds' : 'Mehr Runden'}
                    onClick={() => {
                      haptics.stepperTick();
                      setRounds((v) => Math.min(30, v + 1));
                    }}
                    className="h-8 w-8 rounded-lg bg-white/[0.08] text-white flex items-center justify-center active:bg-white/[0.16]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] px-3.5 py-2.5 flex items-center justify-between text-[12.5px]">
              <span className="text-ink-secondary tabular-nums">
                {isEn ? 'Total time' : 'Gesamtdauer'}:{' '}
                <strong className="text-white">
                  {formatClock(computeIntervalTotalSeconds(effectiveIntervalCfg))}
                </strong>{' '}
                ({effectiveMinutes} {isEn ? 'min' : 'Min.'})
              </span>
              <span className="text-ink-secondary tabular-nums">≈ {estLoad} Load</span>
            </div>
          </div>
        )}

        {/* Primäre Aktionen */}
        <div className="space-y-2 pt-1">
          {modeVariant === 'plan' ? (
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              className="w-full h-12 rounded-full bg-white text-black text-[15px] font-semibold active:scale-[0.985] transition"
            >
              {isEn ? 'Save cardio block' : 'Cardio-Block speichern'}
            </button>
          ) : mode === 'intervals' ? (
            <>
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                className="w-full h-12 rounded-full bg-white text-black text-[15px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.985] transition"
              >
                <Play className="h-4 w-4 fill-current" />
                {isEn ? 'Start interval timer' : 'Intervall-Timer starten'}
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(false)}
                className="w-full h-10 rounded-full bg-white/[0.06] border border-white/[0.09] text-[13px] font-semibold text-white/85 active:bg-white/[0.12]"
              >
                {isEn ? 'Log completed now' : 'Direkt als erledigt speichern'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSubmit(false)}
                className="w-full h-12 rounded-full bg-white text-black text-[15px] font-semibold active:scale-[0.985] transition"
              >
                {isEn ? 'Save & complete' : 'Speichern & abhaken'}
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                className="w-full h-10 rounded-full bg-white/[0.06] border border-white/[0.09] text-[13px] font-semibold text-white/85 inline-flex items-center justify-center gap-1.5 active:bg-white/[0.12]"
              >
                <Timer className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                {isEn ? 'Start with timer' : 'Mit Timer starten'}
              </button>
            </>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className="w-full h-10 rounded-full text-[13px] font-medium text-accent-red inline-flex items-center justify-center gap-1.5 active:opacity-75"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isEn ? 'Remove cardio' : 'Cardio entfernen'}
            </button>
          )}
        </div>
      </div>
    </ModalSheet>
  );
};

export interface CardioLiveRunnerProps {
  open: boolean;
  onClose: () => void;
  lang: 'de' | 'en';
  entry: {
    id: string;
    machineId: CardioMachineId;
    mode: CardioMode;
    durationMinutes: number;
    effort: CardioEffort;
    intervals?: CardioIntervalConfig;
  };
  onComplete: (completedMinutes: number) => void;
  onActivityChange?: (state: CardioActivityState | null) => void;
  workoutSessionId?: string;
}

export const CardioLiveRunner: React.FC<CardioLiveRunnerProps> = ({
  open,
  onClose,
  lang,
  entry,
  onComplete,
  onActivityChange,
  workoutSessionId,
}) => {
  const isEn = lang === 'en';
  const [clock, setClock] = useState<{ startedAt: number; pausedAt?: number }>(() => ({ startedAt: Date.now() }));
  const [now, setNow] = useState(Date.now);
  const running = clock.pausedAt === undefined;
  const elapsedSec = Math.max(0, Math.floor(((clock.pausedAt ?? now) - clock.startedAt) / 1000));
  const lastPhaseRef = useRef<string>('');
  const finishedRef = useRef(false);

  const isIntervals = entry.mode === 'intervals' && Boolean(entry.intervals);
  const cfg = entry.intervals ?? { workSec: 30, restSec: 30, rounds: 8 };
  const totalSec = isIntervals
    ? computeIntervalTotalSeconds(cfg)
    : Math.max(60, Math.round((entry.durationMinutes || 15) * 60));

  useEffect(() => {
    if (!open) return;
    const timestamp = Date.now();
    setClock({ startedAt: timestamp });
    setNow(timestamp);
    lastPhaseRef.current = '';
    finishedRef.current = false;
  }, [open, entry.id]);

  useEffect(() => {
    if (!open || !running) return;
    let timeout: number;
    const refresh = () => {
      window.clearTimeout(timeout);
      const timestamp = Date.now();
      setNow(timestamp);
      const elapsedMs = Math.max(0, timestamp - clock.startedAt);
      timeout = window.setTimeout(refresh, 1000 - elapsedMs % 1000);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [open, running, clock.startedAt]);

  const intervalState = useMemo(
    () => isIntervals ? getCardioIntervalPhase(cfg, elapsedSec) : null,
    [isIntervals, cfg.workSec, cfg.restSec, cfg.rounds, elapsedSec],
  );

  useEffect(() => {
    if (!open || !isIntervals || !intervalState) return;
    if (intervalState.done) {
      if (!finishedRef.current) {
        finishedRef.current = true;
        setClock((previous) => ({ ...previous, pausedAt: previous.startedAt + totalSec * 1000 }));
        haptics.restTimerDone();
        playTimerChime(true, 0.7);
      }
      return;
    }
    const phaseKey = `${intervalState.round}:${intervalState.inWork ? 'w' : 'r'}`;
    if (lastPhaseRef.current && lastPhaseRef.current !== phaseKey) {
      haptics.stepperTick();
      playTimerChime(true, 0.45);
    }
    lastPhaseRef.current = phaseKey;
  }, [open, isIntervals, intervalState, totalSec]);

  const progressPct = totalSec > 0 ? Math.min(100, (elapsedSec / totalSec) * 100) : 0;
  const finishWithElapsed = () => {
    const mins = isIntervals
      ? computeIntervalTotalMinutes(cfg)
      : Math.max(1, Math.round(elapsedSec / 60) || entry.durationMinutes || 1);
    haptics.restTimerDone();
    onComplete(mins);
    onClose();
  };

  const skipToNextPhase = () => {
    if (!isIntervals || !intervalState || intervalState.done) return;
    haptics.selection();
    const timestamp = Date.now();
    const phaseEndOffset = intervalState.endSec * 1000;
    setClock((previous) => ({
      ...previous,
      startedAt: (previous.pausedAt ?? timestamp) - phaseEndOffset,
    }));
    setNow(timestamp);
  };

  const machineName = getCardioMachineName(entry.machineId, lang);
  const round = intervalState?.round;
  const inWork = intervalState?.inWork;
  const done = intervalState?.done;
  const phaseStartSec = intervalState?.startSec ?? 0;
  const phaseEndSec = intervalState?.endSec ?? 0;

  useEffect(() => {
    if (!open || !onActivityChange) return;
    const phaseStart = clock.startedAt + phaseStartSec * 1000;
    const phaseEnd = clock.startedAt + phaseEndSec * 1000;
    const phaseLabel = done
      ? (isEn ? 'Completed' : 'Fertig')
      : `${inWork ? (isEn ? 'Fast' : 'Schnell') : (isEn ? 'Easy' : 'Langsam')} · ${isEn ? 'Round' : 'Runde'} ${round}/${cfg.rounds}`;
    onActivityChange({
      sessionId: `cardio:${entry.id}`,
      workoutSessionId,
      mode: isIntervals ? 'interval' : 'cardio',
      title: machineName,
      subtitle: isIntervals ? phaseLabel : '',
      language: lang,
      startedAt: clock.startedAt,
      timerStartedAt: isIntervals ? phaseStart : clock.startedAt,
      timerEndsAt: isIntervals ? phaseEnd : undefined,
      pausedAt: done ? clock.startedAt + totalSec * 1000 : clock.pausedAt,
      intervalEndsAt: isIntervals ? clock.startedAt + totalSec * 1000 : undefined,
    });
  }, [open, onActivityChange, workoutSessionId, entry.id, machineName, lang, isEn, isIntervals, clock, round, inWork, done, phaseStartSec, phaseEndSec, cfg.rounds, totalSec]);

  useEffect(() => {
    if (!open || !onActivityChange) return;
    return () => onActivityChange(null);
  }, [open, onActivityChange]);

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={machineName}
      subtitle={
        isIntervals
          ? isEn
            ? `Intervals · ${cfg.rounds}× ${cfg.workSec}/${cfg.restSec} s`
            : `Intervalle · ${cfg.rounds}× ${cfg.workSec}/${cfg.restSec} s`
          : isEn
            ? `Steady · target ${entry.durationMinutes} min`
            : `Standard · Ziel ${entry.durationMinutes} Min.`
      }
    >
      <div className="space-y-5 pb-3 pt-1">
        <div className="rounded-[26px] bg-black/50 border border-white/[0.08] px-5 py-7 text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-white/80">
            <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
            {isIntervals && intervalState ? (
              intervalState.done
                ? isEn
                  ? 'Completed'
                  : 'Fertig'
                : intervalState.inWork
                  ? isEn
                    ? `Fast · Round ${intervalState.round}/${cfg.rounds}`
                    : `Schnell · Runde ${intervalState.round}/${cfg.rounds}`
                  : isEn
                    ? `Easy · Round ${intervalState.round}/${cfg.rounds}`
                    : `Langsam · Runde ${intervalState.round}/${cfg.rounds}`
            ) : isEn ? (
              'Elapsed time'
            ) : (
              'Laufzeit'
            )}
          </div>

          <p className="text-[52px] font-bold tracking-[-0.04em] text-white leading-none tabular-nums">
            {isIntervals && intervalState
              ? formatClock(intervalState.phaseRemaining)
              : formatClock(elapsedSec)}
          </p>

          <p className="text-[12.5px] text-ink-secondary tabular-nums">
            {isIntervals
              ? `${formatClock(Math.min(elapsedSec, totalSec))} / ${formatClock(totalSec)}`
              : `${isEn ? 'Target' : 'Ziel'} ${formatClock(totalSec)}`}
          </p>

          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPct}%`,
                backgroundColor:
                  isIntervals && intervalState?.inWork
                    ? 'var(--app-action)'
                    : 'rgba(255, 255, 255, 0.72)',
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              haptics.selection();
              unlockAudio();
              if (done) return;
              const timestamp = Date.now();
              setClock((previous) => previous.pausedAt === undefined
                ? { ...previous, pausedAt: timestamp }
                : { startedAt: previous.startedAt + timestamp - previous.pausedAt });
              setNow(timestamp);
            }}
            disabled={Boolean(done)}
            className="flex-1 h-12 rounded-full bg-white/[0.08] border border-white/[0.11] text-[14.5px] font-semibold text-white inline-flex items-center justify-center gap-2 active:bg-white/[0.14]"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? (isEn ? 'Pause' : 'Pause') : isEn ? 'Resume' : 'Weiter'}
          </button>

          {isIntervals && intervalState && !intervalState.done && (
            <button
              type="button"
              onClick={skipToNextPhase}
              aria-label={isEn ? 'Skip phase' : 'Phase überspringen'}
              className="h-12 px-4 rounded-full bg-white/[0.06] border border-white/[0.09] text-[13px] font-semibold text-ink-secondary inline-flex items-center gap-1.5 active:bg-white/[0.12]"
            >
              <SkipForward className="h-4 w-4" />
              {isEn ? 'Next' : 'Weiter'}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={finishWithElapsed}
          className="w-full h-12 rounded-full bg-white text-black text-[15px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.985] transition"
        >
          <Check className="h-4 w-4" strokeWidth={2.6} />
          {isEn ? 'Apply time & complete' : 'Zeit übernehmen & abschließen'}
        </button>
      </div>
    </ModalSheet>
  );
};
