import { syncTrialReminder } from '../../engine/notificationAccess';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { WorkoutTemplate } from '../../types/training';
import { useCallback, useEffect, useState } from 'react';
import { Activity, Check, ChevronLeft, ChevronRight, ChartNoAxesCombined, Share2, LockKeyhole } from 'lucide-react';
import { ModalSheet } from './ModalSheet';
import { localizeTemplateText, useI18n } from '../../i18n';
import { haptics } from '../../engine/haptics';
import { LEGAL_URLS, legalDocuments, publicLegalUrl } from '../../config/legal';
import { PRO_DEBUG_ENABLED, usePro } from '../../engine/storekit/ProProvider';
import { OMUS_PRODUCT_IDS, annualSavings, billingFeedback, defaultProduct, paywallPage, sevenDayTrial, introTerms, isProductId, periodLabel, type BillingFeedback, type ProductId, type ProFeature, type StoreProduct } from '../../engine/storekit/model';

type Language = 'de' | 'en';
function featureCopy(feature: ProFeature, en: boolean) {
  switch (feature) {
    case 'recovery': return { title: en ? 'Recovery atlas' : 'Erholungsatlas', intro: en ? 'See estimated recovery across muscle groups between sessions.' : 'Sieh geschätzte Erholung der Muskelgruppen zwischen Einheiten.' };
    case 'symmetry': return { title: en ? 'Symmetry analysis' : 'Symmetrieanalyse', intro: en ? 'Compare push, pull and leg volume over 28 days.' : 'Vergleiche Druck-, Zug- und Beinvolumen über 28 Tage.' };
    case 'share': return { title: en ? 'Share Studio' : 'Share-Studio', intro: en ? 'Create personal progress and workout cards in Story or Post format.' : 'Gestalte Fortschritts- und Trainingskarten im Story- oder Post-Format.' };
  }
}
const featureIcons = { recovery: Activity, symmetry: ChartNoAxesCombined, share: Share2 } as const;

function feedbackText(feedback: BillingFeedback, en: boolean, restoring = false): string {
  switch (feedback) {
    case 'success': return en ? 'OMUS Pro is active.' : 'OMUS Pro ist aktiv.';
    case 'pending': return en ? 'Purchase is awaiting approval. Pro unlocks when Apple confirms it.' : 'Der Kauf wartet auf Bestätigung. Pro wird nach der Freigabe durch Apple aktiviert.';
    case 'cancelled': return en ? 'Cancelled. Your subscription status is unchanged.' : 'Abgebrochen. Dein Abo-Status ist unverändert.';
    case 'noPurchase': return en ? 'No active subscription was found.' : 'Es wurde kein aktives Abo gefunden.';
    case 'unavailable': return en ? 'StoreKit purchases are available in the iOS app.' : 'StoreKit-Käufe sind in der iOS-App verfügbar.';
    case 'error': return restoring ? (en ? 'Purchases could not be restored. Please try again.' : 'Käufe konnten nicht wiederhergestellt werden. Versuche es erneut.')
      : (en ? 'The purchase could not be completed. Please try again.' : 'Der Kauf konnte nicht abgeschlossen werden. Versuche es erneut.');
    default: return '';
  }
}

function suitableProducts(products: StoreProduct[]): StoreProduct[] {
  return products.filter(product => isProductId(product.id) && Boolean(product.displayPrice) && Number.isFinite(Number(product.price)) &&
    Number(product.price) > 0 && product.period.value > 0 && ['day', 'week', 'month', 'year'].includes(product.period.unit));
}

export function OMUSProPaywall({ templates, workouts }: { templates: WorkoutTemplate[]; workouts: number }) {
  const [continued, setContinued] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const pro = usePro();
  const { language } = useI18n();
  const en = language === 'en';
  useEffect(() => {
    if (pro.source === 'live') syncTrialReminder(en, pro.status === 'pro' && pro.snapshot?.productId === OMUS_PRODUCT_IDS.yearly);
  }, [en, pro.source, pro.snapshot, pro.status]);
  const open = pro.destination !== null;
  const page = paywallPage(pro.isPro, continued);
  const overview = page === 'benefits';
  useEffect(() => {
    if (!open || !pro.available) return;
    void LocalNotifications.checkPermissions().then(({ display }) => setNotifications(display === 'granted')).catch(() => setNotifications(false));
  }, [open, pro.available]);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [selectedId, select] = useState<ProductId>(OMUS_PRODUCT_IDS.yearly);
  const [feedback, setFeedback] = useState<BillingFeedback>('idle');
  const [restoring, setRestoring] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const privacyURL = publicLegalUrl(LEGAL_URLS.privacy);
  const termsURL = publicLegalUrl(LEGAL_URLS.terms);
  const close = useCallback(() => {
    setContinued(false); setShowPrivacy(false); setFeedback('idle'); setLinkError(false); pro.closePaywall();
  }, [pro.closePaywall]);

  useEffect(() => {
    if (!open || pro.isPro) return;
    let cancelled = false;
    setLoading(true); setLoadError(false); setProducts([]);
    void pro.getProducts().then(items => {
      if (cancelled) return;
      const valid = suitableProducts(items);
      setProducts(valid);
      select(defaultProduct(valid)?.id ?? OMUS_PRODUCT_IDS.yearly);
    }).catch(() => { if (!cancelled) setLoadError(true); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, reload, pro.isPro, pro.getProducts]);

  const selected = products.find(item => item.id === selectedId);
  const monthly = products.find(item => item.id === OMUS_PRODUCT_IDS.monthly);
  const annual = products.find(item => item.id === OMUS_PRODUCT_IDS.yearly);
  const savings = annualSavings(monthly, annual);
  const trial = sevenDayTrial(selected);
  const paymentText = selected && introTerms(selected, language);
  const busy = pro.busy || feedback === 'working';
  const requestedFeature = pro.destination && pro.destination !== 'overview' ? featureCopy(pro.destination, en) : null;
  const orderedProducts = [annual, monthly].filter((product): product is StoreProduct => Boolean(product));

  const buy = async () => {
    if (!selected || busy || !pro.canPurchase) return;
    haptics.detent(); setRestoring(false); setFeedback('working');
    const result = await pro.purchase(selected.id);
    setFeedback(billingFeedback(result, Date.now()));
  };
  const restore = async () => {
    if (busy) return;
    haptics.detent(); setRestoring(true); setFeedback('working');
    setFeedback(billingFeedback(await pro.restore(), Date.now()));
  };
  const openLink = async (url: string) => { setLinkError(!(await pro.openLegalURL(url))); };

  return (
    <ModalSheet open={open} onClose={close} title={showPrivacy ? (en ? 'Privacy policy' : 'Datenschutz') : 'OMUS Pro'}
      subtitle={showPrivacy ? undefined : (pro.isPro ? (en ? 'Your subscription is active' : 'Dein Abo ist aktiv') : undefined)}
      footer={showPrivacy ? <button type="button" className="w-full min-h-11 rounded-full bg-white/[0.08] text-[14px] font-semibold flex items-center justify-center gap-1" onClick={() => setShowPrivacy(false)}><ChevronLeft size={17} />{en ? 'Back to OMUS Pro' : 'Zurück zu OMUS Pro'}</button> : <div className="space-y-2">
        {page === 'plans' && selected && <p className="text-center text-[12px] leading-snug text-ink-secondary">
          {paymentText ?? (en ? `${selected.displayPrice} per ${periodLabel(selected.period, language)}.` : `${selected.displayPrice} je ${periodLabel(selected.period, language)}.`)}{' '}
          {en ? 'Renews automatically unless cancelled at least 24 hours before the period ends.' : 'Automatische Verlängerung, sofern nicht spätestens 24 Stunden vor Ablauf gekündigt.'}
        </p>}
        {overview ? <button type="button" className="w-full min-h-[52px] bg-white rounded-full text-black font-semibold" onClick={() => setContinued(true)}>
          {en ? 'View subscriptions' : 'Abos ansehen'}
        </button> : pro.isPro ? <button type="button" onClick={close} className="w-full min-h-[52px] bg-white rounded-full text-black font-semibold text-[16px] motion-reduce:transition-none">{en ? 'Done' : 'Fertig'}</button> :
          <button type="button" onClick={() => void buy()} disabled={!selected || !pro.canPurchase || busy || loading || feedback === 'pending'} className="w-full min-h-[52px] bg-white rounded-full text-black font-semibold text-[16px] disabled:opacity-35 active:scale-[0.985] motion-reduce:transform-none transition">
            {busy ? (en ? 'Processing…' : 'Wird verarbeitet …') : selected ? trial ? (en ? 'Start 7-day free trial' : '7 Tage kostenlos testen') : (en ? 'Subscribe' : 'Abo abschließen') : (en ? 'Subscription unavailable' : 'Abo nicht verfügbar')}
          </button>}
        <button type="button" className="w-full min-h-11 text-[13px] text-[var(--app-action)] font-medium disabled:opacity-40" disabled={busy} onClick={() => void restore()}>{en ? 'Restore Purchases' : 'Käufe wiederherstellen'}</button>
      </div>}>
      {showPrivacy ? <div className="space-y-4 pb-2">
        {!privacyURL && <p className="text-[12px] text-ink-secondary">{en ? 'Local policy preview. The public policy URL is not yet configured.' : 'Lokale Datenschutzvorschau. Die öffentliche URL ist noch nicht hinterlegt.'}</p>}
        {legalDocuments(language).pages.privacy.sections.map(([title, body]) => <section key={title}><h3 className="text-white font-semibold text-[15px] mb-1">{title}</h3><p className="text-[13px] leading-relaxed text-ink-secondary whitespace-pre-line break-words">{body}</p></section>)}
      </div> : <div className="space-y-4 pb-2">
        {pro.isPro ? <div className="rounded-2xl bg-white/[0.055] p-4 flex gap-3 items-center"><span className="w-9 h-9 rounded-full bg-[var(--app-action)]/15 text-[var(--app-action)] flex items-center justify-center shrink-0"><Check size={19} /></span><div><h3 className="font-semibold text-white">{en ? 'OMUS Pro unlocked' : 'OMUS Pro freigeschaltet'}</h3><p className="mt-1 text-[13px] text-ink-secondary">{en ? 'All training and analysis features are available.' : 'Alle Trainings- und Analysefunktionen sind verfügbar.'}</p></div></div> : <>
          {overview ? <>
          <div className="space-y-1.5">
            <h2 className="text-[25px] leading-tight font-bold tracking-tight text-white">{requestedFeature?.title ?? (en ? 'More insight into your training' : 'Mehr Einblick in dein Training')}</h2>
            <p className="text-[14px] leading-relaxed text-ink-secondary">{requestedFeature?.intro ?? (en ? 'Tools for understanding your training load and sharing your progress.' : 'Werkzeuge, um deine Trainingsbelastung besser einzuordnen und deinen Fortschritt zu teilen.')}</p>
          </div>
          <div className="rounded-2xl bg-white/[0.05] p-4 space-y-2">
            <h3 className="font-semibold">{en ? 'Your training' : 'Dein Training'}</h3>
            <p className="text-sm text-ink-secondary">{templates.length} {en ? 'planned sessions' : 'geplante Einheiten'} · {workouts} {en ? 'logged' : 'abgeschlossen'}</p>
            <p className="text-sm">{templates.slice().sort((a,b) => a.order - b.order).map(t => localizeTemplateText(t.title, language)).join(' · ')}</p>
          </div>
          <p className="text-sm">{en ? 'Train with your plan, log sets, track progression and explore your 3D muscle volume.' : 'Trainiere nach deinem Plan, protokolliere Sätze und verfolge deine Fortschritte im 3D-Volumenatlas.'}</p>
          <ul className="space-y-3">
            {(['recovery', 'symmetry', 'share'] as ProFeature[]).map(feature => {
              const copy = featureCopy(feature, en); const Icon = featureIcons[feature];
              return <li key={feature} className="flex gap-3 items-start"><span className="w-9 h-9 rounded-xl bg-white/[0.065] flex items-center justify-center text-[var(--app-action)] shrink-0"><Icon size={18}/></span><div className="min-w-0"><p className="font-semibold text-[14px] text-white">{copy.title}</p><p className="text-[12px] leading-snug text-ink-secondary mt-0.5">{copy.intro}</p></div></li>;
            })}
          </ul>
          </> : <>
          <button type="button" className="flex items-center gap-1 text-sm min-h-11" onClick={() => setContinued(false)}>
            <ChevronLeft size={16}/>{en ? 'Benefits' : 'Vorteile'}
          </button>
          <h2 className="text-2xl font-semibold">{trial ? en ? '7 days free' : '7 Tage kostenlos' : en ? 'Choose your subscription' : 'Dein Abo wählen'}</h2>
          {trial && selected && <ol className="space-y-3 border-l border-white/15 pl-4 text-sm">
            <li><strong>{en ? 'Today' : 'Heute'}</strong> · {en ? 'Full access, no charge' : 'Voller Zugriff, keine Zahlung'}</li>
            <li><strong>{en ? 'Day 5' : 'Tag 5'}</strong> · {notifications ? en ? 'Local reminder if notifications stay enabled' : 'Lokale Erinnerung bei aktivierten Mitteilungen' : en ? 'Reminder requires notification permission' : 'Erinnerung erfordert erlaubte Mitteilungen'}</li>
            <li><strong>{en ? 'After 7 days' : 'Nach 7 Tagen'}</strong> · {selected.displayPrice} {en ? 'per year unless cancelled' : 'pro Jahr, sofern du nicht kündigst'}</li>
          </ol>}
          <div className="space-y-2" role="group" aria-label={en ? 'Subscription duration' : 'Abo-Laufzeit'}>
            {loading ? <div role="status" className="rounded-2xl bg-white/[0.045] p-4 text-[13px] text-ink-secondary">{en ? 'Loading App Store prices…' : 'App-Store-Preise werden geladen …'}</div> : orderedProducts.map(product => {
              const active = product.id === selectedId;
              const offer = introTerms(product, language);
              return <button key={product.id} type="button" aria-pressed={active} disabled={busy} onClick={() => { haptics.detent(); select(product.id); setFeedback('idle'); }}
                className={`w-full rounded-2xl px-3.5 py-3 border text-left flex items-center gap-3 motion-reduce:transition-none transition-colors ${active ? 'bg-white/[0.08] border-[var(--app-action)]' : 'bg-white/[0.035] border-white/[0.10]'}`}>
                <span aria-hidden="true" className={`w-5 h-5 shrink-0 rounded-full border flex items-center justify-center ${active ? 'border-[var(--app-action)]' : 'border-white/30'}`}>{active && <span className="w-2.5 h-2.5 rounded-full bg-[var(--app-action)]" />}</span>
                <span className="flex-1 min-w-0"><span className="block text-[15px] font-semibold text-white">{product.id === OMUS_PRODUCT_IDS.yearly ? en ? 'Yearly' : 'Jährlich' : en ? 'Monthly' : 'Monatlich'}</span><span className="block text-[12px] text-ink-secondary mt-0.5">{offer || (en ? `Billed every ${periodLabel(product.period, language)}` : `Abrechnung je ${periodLabel(product.period, language)}`)}</span>
                {product.id === OMUS_PRODUCT_IDS.yearly && savings !== undefined && <span className="block mt-1 text-[12px] font-medium text-[var(--app-action)]">{en ? `${savings}% less than 12 regular monthly payments` : `${savings} % günstiger als 12 reguläre Monatszahlungen`}</span>}</span>
                <span className="shrink-0 text-right"><span className="block text-[17px] font-semibold text-white tabular-nums">{product.displayPrice}</span><span className="block text-[11px] text-ink-secondary">{periodLabel(product.period, language)}</span></span>
              </button>;
            })}
            {!loading && (loadError || !products.length) && <div role="status" className="rounded-2xl bg-white/[0.045] p-4 space-y-1.5"><p className="text-[13px] text-ink-secondary">{!pro.available ? en ? 'Subscriptions are available in the iOS app.' : 'Abos sind in der iOS-App verfügbar.' : en ? 'App Store prices are currently unavailable. Try again when you are online.' : 'App-Store-Preise sind gerade nicht verfügbar. Versuche es mit Internetverbindung erneut.'}</p>{pro.available && <button type="button" className="min-h-11 text-[13px] text-[var(--app-action)] font-medium" onClick={() => setReload(value => value + 1)}>{en ? 'Try again' : 'Erneut versuchen'}</button>}</div>}
          </div>
          {!pro.canPurchase && pro.available && <p role="status" className="text-[12px] text-ink-secondary">{en ? 'Purchases are not available in this build yet.' : 'Käufe sind in diesem Build noch nicht verfügbar.'}</p>}
          {selected && <p className="text-[12px] leading-relaxed text-ink-secondary">{en ? 'Manage or cancel in your Apple Account settings.' : 'Verwaltung und Kündigung in deinen Apple-Account-Einstellungen.'}</p>}
          </>}
          <p className="text-[12px] leading-relaxed text-ink-secondary">{en ? 'Without a subscription you can view and delete history, export data and access settings.' : 'Im Lesemodus kannst du deine Historie ansehen, Einträge löschen, Daten exportieren und die Einstellungen öffnen.'}</p>
        </>}
        {feedbackText(feedback, en, restoring) && <p role="status" className="rounded-xl bg-white/[0.05] p-3 text-[13px] leading-snug text-ink-secondary">{feedbackText(feedback, en, restoring)}</p>}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-white/[0.06] pt-1">
          {privacyURL ? <a href={privacyURL} onClick={event => { event.preventDefault(); void openLink(privacyURL); }} className="min-h-11 inline-flex items-center text-[12px] text-ink-secondary underline underline-offset-2">{en ? 'Privacy Policy' : 'Datenschutz'}</a> : <button type="button" className="min-h-11 text-[12px] text-ink-secondary underline underline-offset-2" onClick={() => setShowPrivacy(true)}>{en ? 'Privacy Policy' : 'Datenschutz'}</button>}
          {termsURL && <a href={termsURL} onClick={event => { event.preventDefault(); void openLink(termsURL); }} className="min-h-11 inline-flex items-center text-[12px] text-ink-secondary underline underline-offset-2">{en ? 'Terms of Use' : 'Nutzungsbedingungen'}</a>}
        </div>
        {PRO_DEBUG_ENABLED && <div className="flex flex-wrap justify-center gap-x-4 text-xs text-ink-secondary">
          <button type="button" className="min-h-11" onClick={() => { pro.setOverride('pro'); close(); }}>
            {en ? 'Dev · Continue with Pro' : 'Dev · Mit Pro fortfahren'}
          </button>
          <button type="button" className="min-h-11" onClick={() => { pro.setOverride('free'); close(); }}>
            {en ? 'Dev · Read only' : 'Dev · Lesemodus'}
          </button>
        </div>}
        {linkError && <p role="status" className="text-[12px] text-ink-secondary">{en ? 'The link could not be opened.' : 'Der Link konnte nicht geöffnet werden.'}</p>}
      </div>}
    </ModalSheet>
  );
}

export function OMUSProSettings({ lang }: { lang: Language }) {
  const pro = usePro();
  const en = lang === 'en';
  const [feedback, setFeedback] = useState<BillingFeedback>('idle');
  const [manageError, setManageError] = useState(false);
  const expiry = pro.snapshot?.accessUntil ?? pro.snapshot?.expiresAt;
  const detail = pro.isPro ? expiry ? `${en ? 'Access until' : 'Zugang bis'} ${new Date(expiry).toLocaleDateString(en ? 'en-US' : 'de-DE')}` : (en ? 'Subscription active' : 'Abo aktiv') :
    pro.source === 'checking' ? (en ? 'Checking subscription…' : 'Abo wird geprüft …') : pro.status === 'expired' || pro.status === 'revoked' ? en ? 'Subscription inactive' : 'Abo inaktiv' : en ? 'Read-only access' : 'Lesemodus';
  return <section className="apple-surface rounded-[22px] p-4 space-y-3">
    <div className="flex justify-between items-start gap-3"><div className="min-w-0"><h2 className="text-[17px] font-semibold text-white">OMUS <span style={{ color: 'var(--app-action)' }}>Pro</span></h2><p className="text-[13px] text-ink-secondary mt-1">{detail}{pro.source === 'cache' && pro.isPro ? en ? ' · Last verified' : ' · Zuletzt bestätigt' : ''}</p></div><span className="text-[12px] font-semibold border border-white/[0.1] rounded-full px-3 py-1.5 text-white/85">{pro.isPro ? 'Pro' : 'Free'}</span></div>
    {!pro.isPro && <button type="button" className="w-full min-h-12 rounded-full bg-white text-black flex items-center justify-center gap-2 text-[14px] font-semibold active:scale-[0.985] motion-reduce:transform-none transition" onClick={() => pro.openPaywall()}>{en ? 'Explore OMUS Pro' : 'OMUS Pro entdecken'}<ChevronRight size={17}/></button>}
    {pro.isPro && <button type="button" className="w-full flex items-center justify-between min-h-11 border-t border-white/[0.06] text-[14px] text-white" onClick={() => void pro.manage().then(ok => setManageError(!ok))}>{en ? 'Manage subscription' : 'Abo verwalten'}<ChevronRight size={17} className="text-ink-secondary"/></button>}
    <button type="button" className="min-h-11 w-full text-center text-[13px] font-medium text-[var(--app-action)] disabled:opacity-40" disabled={pro.busy} onClick={() => { setFeedback('working'); void pro.restore().then(result => setFeedback(billingFeedback(result, Date.now()))); }}>{en ? 'Restore Purchases' : 'Käufe wiederherstellen'}</button>
    {feedbackText(feedback, en, true) && <p role="status" className="text-[12px] text-ink-secondary">{feedbackText(feedback, en, true)}</p>}
    {manageError && <p role="status" className="text-[12px] text-ink-secondary">{en ? 'Subscription management is unavailable here.' : 'Die Abo-Verwaltung ist hier nicht verfügbar.'}</p>}

  </section>;
}

export function OMUSProDebug({ lang }: { lang: Language }) {
  const pro = usePro();
  if (!PRO_DEBUG_ENABLED) return null;
  return <div className="space-y-1.5">
    <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">{lang === 'en' ? 'OMUS Pro access' : 'OMUS-Pro-Zugang'}</span>
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={lang === 'en' ? 'Entitlement preview' : 'Abo-Vorschau'}>
      {(['auto', 'free', 'pro'] as const).map(mode => {
        const active = pro.override === mode;
        return <button key={mode} type="button" aria-pressed={active} onClick={() => { haptics.detent(); pro.setOverride(mode); }}
          className="h-8 rounded-full text-[11.5px] font-semibold transition active:scale-95"
          style={{ backgroundColor: active ? 'var(--app-action)' : 'rgba(255,255,255,0.06)', color: active ? '#0b0c0f' : 'rgba(255,255,255,0.78)' }}>
          {mode === 'auto' ? 'StoreKit' : mode === 'free' ? 'Free' : 'Pro'}
        </button>;
      })}
    </div>
  </div>;
}

export function ProBadge() {
  return <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--app-action)' }}><LockKeyhole size={10} aria-hidden="true"/>Pro</span>;
}
