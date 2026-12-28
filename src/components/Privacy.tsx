import { eraseLocalData, erasePending, requestErasure } from '../db/eraseLocalData';
import { keepPrivacyVisible } from '../engine/releaseAccess';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ChevronRight, HeartPulse, ShieldCheck } from 'lucide-react';
import { legalDocuments } from '../config/legal';
import { CONSENT_KEY, readConsent, saveConsent, type ConsentRecord, type ConsentStatus } from '../engine/privacy';
import { isNativeIos } from '../engine/nativeBridge';
import { syncWorkoutActivity } from '../engine/workoutLiveActivity';
import { I18nProvider, detectInitialLanguage, useI18n, type AppLanguage } from '../i18n';
import { healthLink, useHealthControls } from './WeightProvider';
import { ModalSheet } from './ui/ModalSheet';
import { loadStoneTheme, StoneAppBackground } from './ui/StoneAppBackground';

const BootContext = createContext<() => void>(() => {});
export const useBootReady = () => useContext(BootContext);
const ConsentContext = createContext<{ record: ConsentRecord; withdraw: (language: AppLanguage) => void } | null>(null);
export const useConsentLanguage = () => useContext(ConsentContext)?.record.language;
const action = 'min-h-11 text-[14px] font-medium text-[var(--app-action)] disabled:opacity-50';
const muted = 'text-[13px] leading-relaxed text-ink-secondary';
type Page = keyof ReturnType<typeof legalDocuments>['pages'];

function LegalLinks() {
  const { language } = useI18n();
  const { pages } = legalDocuments(language);
  const [page, setPage] = useState<Page>();
  return <>
    <div className="divide-y divide-white/[0.07]">
      {(Object.keys(pages) as Page[]).map(id => <button key={id} type="button" aria-haspopup="dialog"
        className="w-full min-h-11 flex items-center justify-between gap-2 text-left text-[14px] text-white/90"
        onClick={() => setPage(id)}>{pages[id].title}<ChevronRight size={16} className="text-ink-secondary"/></button>)}
    </div>
    {page && <ModalSheet open title={pages[page].title} onClose={() => setPage(undefined)}>
      <div className="space-y-5 pb-4">{pages[page].sections.map(([title, body]) =>
        <section key={title}>
          <h3 className="font-semibold text-white mb-1">{title}</h3>
          <p className="text-[15px] leading-relaxed text-white/75 whitespace-pre-line break-words">{body}</p>
        </section>)}</div>
    </ModalSheet>}
  </>;
}

async function stopLocalServices() {
  if (!isNativeIos()) return;
  await syncWorkoutActivity(null, true);
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
}

function storedDecision() {
  try { return readConsent(localStorage); } catch { return undefined; }
}

// Mount data initialization, live queries and automatic imports only after explicit consent.
export function PrivacyGate({ children }: { children: ReactNode }) {
  // A fresh document stops all app writers before deleting snapshots and local tables.
  return erasePending() ? <ErasureScreen /> : <ConsentGate>{children}</ConsentGate>;
}

function ErasureScreen() {
  const [failed, setFailed] = useState(false);
  const en = storedDecision()?.language === 'en';
  useEffect(() => {
    void stopLocalServices().then(eraseLocalData).then(() => location.reload()).catch(() => setFailed(true));
  }, []);
  return <main className="grid place-items-center h-[100dvh] px-5 pt-safe pb-safe">
    {failed ? <button className={action} onClick={() => location.reload()}>
      {en ? 'Deletion incomplete · Retry' : 'Löschung unvollständig · Erneut versuchen'}
    </button> : <p role="status">{en ? 'Deleting local data…' : 'Lokale Daten werden gelöscht …'}</p>}
  </main>;
}

function ConsentGate({ children }: { children: ReactNode }) {
  const [transitioning, setTransitioning] = useState(false);
  const [ready, setReady] = useState(false);
  const [record, setRecord] = useState(storedDecision);
  const [lang, setLang] = useState(record?.language ?? detectInitialLanguage());
  const [review, setReview] = useState(!record);
  const [storageError, setStorageError] = useState(false);
  const [purge, setPurge] = useState<'idle' | 'pending' | 'error'>('idle');
  const en = lang === 'en';
  const { scope, version } = legalDocuments(lang);
  const stone = loadStoneTheme();

  const clear = async () => {
    setPurge('pending');
    try { await healthLink().disconnect(); setPurge('idle'); }
    catch { setPurge('error'); }
  };
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === CONSENT_KEY || event.key === null) {
        const next = storedDecision();
        setRecord(next);
        if (next?.status !== 'granted') setReview(false);
      }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  useEffect(() => {
    if (record?.status === 'granted') return;
    // Prepare the onboarding defaults and renderer while the gate is open.
    void import('./onboarding/onboardingEngine').then(module => module.prepareOnboarding()).catch(() => {});
    void import('../../shared/atlas/atlasRenderer').catch(() => {});
  }, [record?.status]);
  useEffect(() => {
    if (record?.status === 'granted') return;
    void stopLocalServices().catch(() => {});
    if (record?.status === 'withdrawn' || healthLink().profile || healthLink().pending) void clear();
  }, [record]);

  function decide(status: ConsentStatus, language = lang) {
    setLang(language);
    try {
      const saved = saveConsent(localStorage, status, language);
      setReady(false);
      setTransitioning(status === 'granted');
      setRecord(saved);
      setStorageError(false);
      if (status !== 'granted') setReview(false);
    } catch {
      // Fail closed on storage errors, even when replacing an older grant.
      try { localStorage.removeItem(CONSENT_KEY); } catch { /* Storage unavailable */ }
      setRecord(undefined);
      setStorageError(true);
      setReview(true);
    }
  }

  const granted = record?.status === 'granted';
  const keep = keepPrivacyVisible(granted, transitioning, ready);
  useEffect(() => {
    if (keep || !transitioning) return;
    const id = setTimeout(() => setTransitioning(false), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280);
    return () => clearTimeout(id);
  }, [keep, transitioning]);

  return <>
    {granted && <BootContext.Provider value={() => setReady(true)}>
      <ConsentContext.Provider value={{ record, withdraw: language => decide('withdrawn', language) }}>{children}</ConsentContext.Provider>
    </BootContext.Provider>}
    {(keep || transitioning) && <div className={`fixed inset-0 z-[60] ${granted ? 'pointer-events-none' : ''} ${!keep ? 'omus-handoff' : ''}`}>
    <I18nProvider language={lang}>
    <main data-stone={stone} data-app-shell className="app-glass-context relative isolate h-[100dvh] overflow-y-auto no-scrollbar bg-[#080808] text-white pt-safe pb-safe">
      <StoneAppBackground visible stone={stone} />
      <div className="relative z-10 mx-auto max-w-md px-5 py-5 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm tracking-[0.25em]">OMUS</span>
          <button type="button" className={action + ' min-w-11'} onClick={() => setLang(en ? 'de' : 'en')}>{en ? 'Deutsch' : 'English'}</button>
        </div>
        <section className="apple-surface rounded-[22px] p-5 space-y-3">
          <ShieldCheck size={26} className="text-[var(--app-action)]" />
          <h1 className="text-[25px] tracking-tight font-semibold">{en ? 'Your training data' : 'Deine Trainingsdaten'}</h1>
          {review ? <>
            <p className="text-[15px] leading-relaxed text-white/90">{scope}</p>
            <p className={muted}>{en
              ? 'Voluntary · You can withdraw in settings at any time. Without consent your log stays closed. Apple Health is separate and optional.'
              : 'Freiwillig · Du kannst jederzeit in den Einstellungen widerrufen. Ohne Einwilligung bleibt das Tagebuch geschlossen. Apple Health ist separat und optional.'}</p>
            <button type="button" disabled={purge === 'pending'} className="w-full min-h-12 rounded-full bg-[var(--app-action)] text-black font-semibold disabled:opacity-40"
              onClick={() => decide('granted')}>{en ? 'I expressly consent' : 'Ich willige ausdrücklich ein'}</button>
            <button type="button" className="w-full min-h-11 text-white/85 text-[15px]" onClick={() => record ? setReview(false) : decide('declined')}>
              {en ? 'Do not consent' : 'Nicht einwilligen'}</button>
          </> : <>
            <p role="status">{record?.status === 'withdrawn' ? (en ? 'Consent withdrawn' : 'Einwilligung widerrufen') : (en ? 'Consent not given' : 'Keine Einwilligung erteilt')}</p>
            <p className={muted}>{en ? 'Your log stays closed. Existing manual entries remain on your device.' : 'Das Tagebuch bleibt geschlossen. Vorhandene manuelle Einträge bleiben auf deinem Gerät.'}</p>
            <button type="button" className={action} onClick={() => setReview(true)}>{en ? 'Review consent' : 'Einwilligung ansehen'}</button>
          </>}
          {storageError && <p role="alert">{en ? 'Decision not saved. Check device storage.' : 'Entscheidung nicht gespeichert. Bitte Gerätespeicher prüfen.'}</p>}
          {purge === 'error' && <button type="button" className={action} onClick={() => void clear()}>
            {en ? 'Health cache not cleared · Retry' : 'Health-Cache nicht gelöscht · Erneut versuchen'}</button>}
          <p className="text-xs text-ink-secondary">Version {version}{record && ' · ' + new Date(record.timestamp).toLocaleString(lang)}</p>
        </section>
        <section className="apple-surface rounded-[22px] px-5 py-1"><LegalLinks /></section>
      </div>
    </main>
  </I18nProvider></div>}
  </>;
}

export function HealthControl({ onboarding = false }: { onboarding?: boolean }) {
  const { language } = useI18n();
  const en = language === 'en';
  const { provider, samples, connected, disconnect } = useHealthControls();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'failed' | 'cleared' | 'retry'>();
  const linked = connected || !!healthLink().profile || healthLink().pending || result === 'retry';
  const change = async () => {
    if (busy) return;
    setBusy(true);
    setResult(undefined);
    try {
      if (linked) {
        await disconnect();
        setResult('cleared');
      } else {
        await provider.requestReadAccess?.();
      }
    } catch { setResult(linked ? 'retry' : 'failed'); }
    finally { setBusy(false); }
  };
  if (onboarding && !provider.requestReadAccess && !linked) return <p className={muted}>
    {en ? 'You can enter your weight manually later.' : 'Gewicht kannst du später manuell eintragen.'}
  </p>;
  return <div className={onboarding ? 'text-center' : ''}>
    <button type="button" className={action + ' inline-flex items-center gap-1.5'} disabled={busy || (!linked && !provider.requestReadAccess)}
      onClick={() => void change()}>
      <HeartPulse size={16}/> {linked
        ? (en ? 'Disconnect Health & clear cache' : 'Health trennen & Cache löschen')
        : (en ? 'Use Apple Health for weight' : 'Gewicht aus Apple Health nutzen')}
    </button>
    <p role="status" className={muted}>
      {result === 'retry' ? (en ? 'Cache deletion failed. Please retry.' : 'Cache nicht gelöscht. Bitte erneut versuchen.')
        : result === 'cleared' ? (en ? 'Cache cleared. Manage permissions in Apple Health.' : 'Cache gelöscht. Rechte verwaltest du in Apple Health.')
        : result === 'failed' || (!linked && !provider.requestReadAccess) ? (en ? 'Unavailable here. Manual entry is always possible.' : 'Hier nicht verfügbar. Manuelle Eingabe bleibt möglich.')
        : linked ? (samples.length ? (en ? 'Weight sync on. Health entries remain in Apple Health when you disconnect.' : 'Gewichtsabgleich aktiv. Beim Trennen bleiben Einträge in Apple Health erhalten.')
          : (en ? 'No readable weights. Check access or enter manually.' : 'Keine lesbaren Gewichtswerte. Prüfe den Zugriff oder trage sie manuell ein.'))
        : (en ? 'Optional. With write access, manual weights are also saved to Health.' : 'Optional. Mit Schreibfreigabe landen manuelle Werte auch in Health.')}
    </p>
  </div>;
}

export function PrivacySettings() {
  const consent = useContext(ConsentContext);
  const { language, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const en = language === 'en';
  const [erase, setErase] = useState(false);
  const [failed, setFailed] = useState(false);
  const title = en ? 'Data & consent' : 'Daten & Einwilligung';
  return <section className="apple-surface rounded-[24px] p-4 omus-settings-group">
    <h3 className="text-[17px] font-semibold text-white">{en ? 'Privacy & legal' : 'Datenschutz & Rechtliches'}</h3>
    {consent && <>
      <button type="button" className={action + ' w-full text-left flex items-center justify-between'} aria-haspopup="dialog"
        onClick={() => setOpen(true)}>{title}<ChevronRight size={16}/></button>
      <ModalSheet open={open} title={title} onClose={() => setOpen(false)}>
        <div className="space-y-4 pb-2 text-[15px] text-white/90">
          <p className={muted}>{en ? 'Granted' : 'Erteilt'} · {new Date(consent.record.timestamp).toLocaleString(locale)} · Version {consent.record.version}</p>
          <p>{legalDocuments(language).scope}</p>
          <p>{en ? 'Withdrawal closes your log and clears the Health cache. Workouts and manual entries remain on your device. Export first if needed.'
            : 'Der Widerruf schließt das Tagebuch und löscht den Health-Cache. Trainings und manuelle Einträge bleiben auf deinem Gerät. Exportiere sie bei Bedarf vorher.'}</p>
          <button type="button" className="min-h-12 w-full rounded-full bg-white/[0.07] text-[var(--app-action)] font-semibold"
            onClick={() => consent.withdraw(language)}>{en ? 'Withdraw consent' : 'Einwilligung widerrufen'}</button>
        </div>
      </ModalSheet>
    </>}
    <LegalLinks />
    <button type="button" className="text-accent-red w-full text-left min-h-12 text-sm font-medium" onClick={() => setErase(true)}>
      {en ? 'Delete all data' : 'Alle Daten löschen'}
    </button>
    <ModalSheet open={erase} onClose={() => setErase(false)} title={en ? 'Delete all local data?' : 'Alle lokalen Daten löschen?'}>
      <div className="space-y-3 pb-3">
        <p className={muted}>{en ? 'This permanently deletes workouts, plans, measurements, settings and the automatic local backup. Your Apple subscription, Health entries and exported files are separate.' : 'Trainings, Pläne, Messwerte, Einstellungen und die automatische lokale Sicherung werden dauerhaft gelöscht. Dein Apple-Abo, Health-Einträge und exportierte Dateien bleiben bestehen.'}</p>
        {failed && <p role="alert">{en ? 'Could not start deletion.' : 'Löschung konnte nicht gestartet werden.'}</p>}
        <button type="button" className="w-full min-h-12 rounded-full bg-[#a93636] font-semibold" onClick={() => {
          try { requestErasure(); } catch { setFailed(true); }
        }}>{en ? 'Delete permanently' : 'Endgültig löschen'}</button>
        <button type="button" className="w-full min-h-11" onClick={() => setErase(false)}>{en ? 'Cancel' : 'Abbrechen'}</button>
      </div>
    </ModalSheet>
  </section>;
}
