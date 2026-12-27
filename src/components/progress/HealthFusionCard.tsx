import { useWeightProvider } from '../WeightProvider';
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, HeartPulse, Info, X } from 'lucide-react';
import { ModalSheet } from '../ui/ModalSheet';
import { useI18n } from '../../i18n';
import { toDisplayWeight } from '../../engine/weightUnits';
import { evaluateHealthFusion, formatHealthWeightChange, healthDateRange, type HealthDataProvider, type HealthSnapshot } from '../../engine/healthFusion';
import { toLocalDateKey } from '../../engine/schedule';
import type { BodyMetric, Exercise, WorkoutLog } from '../../types/training';
import type { PreviewHealthMode } from '../../config/previewFlags';
import type { HealthPreviewData } from '../../engine/healthPreview';

interface Props {
  profile: string;
  logs: WorkoutLog[];
  exercises: Map<string, Exercise>;
  metrics: BodyMetric[];
  creatineStartDate?: string;
  hidden: boolean;
  previewMode?: PreviewHealthMode;
  provider?: HealthDataProvider;
  onChooseLowSleep?: () => void;
}

const readDismissed = (key: string) => {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
};

export function HealthFusionCard({ profile, logs, exercises, metrics, creatineStartDate, hidden, provider: override, previewMode = 'off', onChooseLowSleep }: Props) {
  const weightProvider = useWeightProvider();
  const provider = override ?? weightProvider;
  const { language, massUnit, numberText } = useI18n();
  const en = language === 'en';
  const mode = import.meta.env.VITE_ENABLE_SANDBOX === 'true' ? previewMode : 'off';
  const dismissKey = `health-opt-in-dismissed-v1:${profile}`;
  const [dismissed, setDismissed] = useState(() => readDismissed(dismissKey));
  const [detailOpen, setDetailOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const [day, setDay] = useState(() => toLocalDateKey(new Date()));
  const [loaded, setLoaded] = useState<{ mode: PreviewHealthMode; day: string; snapshot: HealthSnapshot; preview?: HealthPreviewData }>();
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { setDismissed(readDismissed(dismissKey)); }, [dismissKey]);
  useEffect(() => {
    const update = () => { if (!document.hidden) { setDay(toLocalDateKey(new Date())); setRefresh(current => current + 1); } };
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    const timer = window.setInterval(() => setDay(toLocalDateKey(new Date())), 60000);
    return () => { document.removeEventListener('visibilitychange', update); window.removeEventListener('pageshow', update); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    let canceled = false;
    const now = new Date(`${day}T12:00:00`);
    const read = async () => {
      let resolved = provider;
      let preview: HealthPreviewData | undefined;
      if (import.meta.env.VITE_ENABLE_SANDBOX === 'true' && mode !== 'off') {
        const { createHealthPreview } = await import('../../engine/healthPreview');
        preview = createHealthPreview(mode, now, exercises);
        resolved = preview.provider;
      }
      const snapshot = await resolved.readSnapshot(healthDateRange(now));
      if (!canceled) setLoaded({ mode, day, snapshot, preview });
    };
    void read().catch(() => { if (!canceled) setLoaded({ mode, day, snapshot: { state: 'disconnected', samples: [] } }); });
    return () => { canceled = true; };
  }, [provider, mode, day, exercises, refresh]);

  const result = useMemo(() => {
    if (!loaded || loaded.mode !== mode || loaded.day !== day) return undefined;
    const preview = loaded.preview;
    return evaluateHealthFusion({ snapshot: loaded.snapshot, exercises,
      logs: preview?.logs ?? logs, bodyMetrics: preview?.bodyMetrics ?? metrics,
      creatineStartDate: preview ? preview.creatineStartDate : creatineStartDate,
      now: new Date(`${day}T12:00:00`), hidden, language, weightUnit: massUnit });
  }, [loaded, mode, day, logs, exercises, metrics, creatineStartDate, hidden, language, massUnit]);
  if (!result) return null;

  const previewActive = mode !== 'off';
  const requestConnection = async () => {
    if (!provider.requestReadAccess || connecting) return;
    setConnecting(true);
    setConnectionError(false);
    try { await provider.requestReadAccess(); setRefresh(current => current + 1); }
    catch { setConnectionError(true); }
    finally { setConnecting(false); }
  };
  const title = en ? 'Fuel & Recovery' : 'Versorgung & Erholung';
  const period = en ? '7 Days' : '7 Tage';
  const path = en ? 'Health app → Profile picture → Privacy → Apps' : 'Health-App → Profilbild → Datenschutz → Apps';
  const disconnect = result.state === 'disconnected';
  const noSamples = result.state === 'no_samples';
  if (disconnect && dismissed && !previewActive && !detailOpen) return null;
  const proteinRatio = result.proteinPerKg === undefined ? undefined : result.proteinPerKg / toDisplayWeight(1, massUnit);
  const value = (n: number) => numberText(n, 1, 1);
  const daily = (n: number) => `${numberText(n, 0)} g/${en ? 'day' : 'Tag'}`;
  const displayedMetrics = [
    ...(result.protein ? [{ label: 'Protein', value: proteinRatio === undefined ? `${numberText(result.protein.value, 0)} g` : `${value(proteinRatio)} g/${massUnit === 'kg' ? 'kg' : 'lb'}`,
      detail: proteinRatio === undefined ? (en ? 'Daily average' : 'Ø pro Tag') : `Ø ${daily(result.protein.value)}` }] : []),
    ...(result.sleep ? [{ label: en ? 'Sleep' : 'Schlaf', value: `${value(result.sleep.value)} ${en ? 'h' : 'Std.'}`, detail: en ? 'Nightly average' : 'Ø pro Nacht' }] : []),
    ...(result.weightChangeKg !== undefined && !hidden ? [{ label: en ? 'Weight' : 'Gewicht', value: formatHealthWeightChange(result.weightChangeKg, massUnit, language), detail: en ? 'vs. prior week' : 'zur Vorwoche' }] : []),
  ];
  const detailRows = [
    ...(result.protein ? [{ label: 'Protein', value: daily(result.protein.value), days: result.protein.days }] : []),
    ...(result.calories ? [{ label: en ? 'Energy intake' : 'Energiezufuhr', value: `${numberText(result.calories.value, 0)} kcal/${en ? 'day' : 'Tag'}`, days: result.calories.days }] : []),
    ...(result.sleep ? [{ label: en ? 'Sleep' : 'Schlaf', value: `${value(result.sleep.value)} ${en ? 'h' : 'Std.'}`, days: result.sleep.days }] : []),
  ];

  return <>
    {disconnect ? <section className="panel apple-surface health-fusion-card health-opt-in">
      <button type="button" className="health-opt-in-main" aria-haspopup="dialog" aria-expanded={detailOpen} onClick={() => { setConnectionError(false); setDetailOpen(true); }}>
        <HeartPulse size={19} aria-hidden="true" className="health-accent shrink-0" />
        <span className="min-w-0 flex-1 text-left"><strong>{en ? 'Connect Apple Health' : 'Apple Health verbinden'}</strong>
          <small>{provider.requestReadAccess ? (en ? 'Use body weight from Apple Health.' : 'Körpergewicht aus Apple Health übernehmen.') : en ? 'Unavailable here. You can enter your weight manually.' : 'Hier nicht verfügbar. Du kannst dein Gewicht manuell eintragen.'}</small></span>
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />
      </button>
      <button type="button" aria-label={en ? 'Dismiss Apple Health suggestion' : 'Apple-Health-Hinweis ausblenden'} className="health-icon-button text" onClick={() => { setDismissed(true); try { localStorage.setItem(dismissKey, '1'); } catch { /* session only */ } }}><X size={15}/></button>
    </section> : <section data-health-state={result.state} className="panel apple-surface health-fusion-card">
      <div className="health-card-heading">
        <div className="min-w-0"><h2>{title}</h2><small>{period}{previewActive ? (en ? ' · Preview' : ' · Vorschau') : ''}</small></div>
        <button type="button" className="health-icon-button text" aria-label={en ? 'About health averages' : 'Informationen zu Gesundheitsdurchschnitten'} aria-haspopup="dialog" aria-expanded={detailOpen} onClick={() => setDetailOpen(true)}><Info size={19}/></button>
      </div>
      {noSamples ? <div className="health-insight"><p>{en ? 'No readable weights. Check access or enter manually.' : 'Keine lesbaren Gewichtswerte. Prüfe den Zugriff oder trage dein Gewicht manuell ein.'}</p><small>{path}</small></div> : <>
        {displayedMetrics.length > 0 && <div className="health-micro-grid" style={{ gridTemplateColumns: `repeat(${displayedMetrics.length}, minmax(0, 1fr))` }}>
          {displayedMetrics.map(metric => <div key={metric.label} className="health-micro"><small>{metric.label}</small><strong>{metric.value}</strong><small>{metric.detail}</small></div>)}
        </div>}
        <div className="health-insight"><p>{result.insight?.text}</p>
          {result.insight?.suggestLowSleep && onChooseLowSleep && <button type="button" className="health-mode-action text" onClick={onChooseLowSleep}>{en ? 'Choose low-sleep mode' : 'Modus Wenig Schlaf wählen'}<ChevronRight size={15}/></button>}
        </div>
      </>}
    </section>}
    <ModalSheet open={detailOpen} title={disconnect ? (en ? 'Apple Health' : 'Apple Health') : `${title} · ${period}`} onClose={() => setDetailOpen(false)}>
      <div className="space-y-4 pb-2">
        {disconnect ? <>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-3">
            <HeartPulse size={28} className="health-accent" />
            <h3 className="text-[18px] font-semibold text-white">{en ? 'Your training, in context' : 'Dein Training im Zusammenhang'}</h3>
            <p className="text-[14px] leading-relaxed text-ink-secondary">{provider.requestReadAccess ? (en ? 'Manual entries take priority for the day. Allow writing to also save new entries in Health.' : 'Manuelle Werte haben am selben Tag Vorrang. Mit Schreibfreigabe werden neue Einträge auch in Health gespeichert.') : en ? 'You can always enter your weight manually.' : 'Du kannst dein Gewicht jederzeit manuell eintragen.'}</p>
          </div>
          {provider.requestReadAccess ? <>
            <button type="button" className="w-full min-h-12 rounded-full bg-[var(--app-action)] text-black font-semibold disabled:opacity-40" disabled={connecting} onClick={() => void requestConnection()}>{en ? 'Connect Apple Health' : 'Apple Health verbinden'}</button>
            {connectionError && <p role="alert" className="text-[13px] text-ink-secondary">{en ? 'Connection unavailable. Please try again.' : 'Verbindung derzeit nicht verfügbar. Bitte erneut versuchen.'}</p>}
          </> : <p className="text-[14px] leading-relaxed text-white/85">{en ? 'Apple Health is unavailable here.' : 'Apple Health ist hier nicht verfügbar.'}</p>}
        </> : noSamples ? <div className="space-y-2"><p className="text-[15px] text-white">{en ? 'No readable weights. Check access or enter manually.' : 'Keine lesbaren Gewichtswerte. Prüfe den Zugriff oder trage dein Gewicht manuell ein.'}</p><p className="text-[14px] text-ink-secondary">{path}</p></div> : <>
          <p className="text-[14px] leading-relaxed text-ink-secondary">{en ? 'Nutrition averages use recorded completed days. Sleep uses recorded nights ending within the last seven days. Missing days are omitted.' : 'Ernährungsdurchschnitte nutzen erfasste, abgeschlossene Tage. Schlaf nutzt aufgezeichnete Nächte der letzten sieben Tage. Fehlende Tage bleiben unberücksichtigt.'}{!hidden && (en ? ' The weight trend compares the latest seven days with the prior seven.' : ' Der Gewichtstrend vergleicht die letzten sieben Tage mit den sieben davor.')}</p>
          {detailRows.length > 0 && <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.04] px-4">{detailRows.map(row => <div key={row.label} className="min-h-12 py-2 flex items-center justify-between gap-3"><div><p className="text-[14px] text-white">{row.label}</p><small className="text-ink-secondary">{row.days}/7 {en ? 'days recorded' : 'Tage erfasst'}</small></div><strong className="text-[14px] text-white tabular-nums text-right">{row.value}</strong></div>)}</div>}
          {result.weightChangeKg !== undefined && !hidden && <div className="rounded-2xl bg-white/[0.04] p-3 flex items-center justify-between gap-2"><div><p className="text-[14px] text-white">{en ? 'Weight trend' : 'Gewichtstrend'}</p><small className="text-ink-secondary">{result.weightDays}/14 {en ? 'days recorded' : 'Tage erfasst'}</small></div><strong className="text-[14px] text-white tabular-nums">{formatHealthWeightChange(result.weightChangeKg, massUnit, language)}</strong></div>}
          <p className="text-[14px] leading-relaxed text-ink-secondary">{en ? 'Guidance uses available signals and comparable workouts; patterns are estimates for training decisions.' : 'Die Einordnung nutzt vorhandene Signale und vergleichbare Trainings. Die Muster dienen als Orientierung für deine Trainingsentscheidungen.'}</p>
          {previewActive && <p className="text-[13px] text-ink-secondary">{en ? 'Simulated data for this preview.' : 'Simulierte Daten für diese Vorschau.'}</p>}
        </>}
        <div className="border-t border-white/[0.08] pt-3 text-[13px] text-ink-secondary">{provider.requestReadAccess && !previewActive ? (en ? 'Body weight · Stored locally' : 'Körpergewicht · Lokal gespeichert') : en ? '100% on your device · Read-only via Apple Health' : '100 % lokal auf deinem Gerät · Read-Only über Apple Health'}</div>
      </div>
    </ModalSheet>
  </>;
}
