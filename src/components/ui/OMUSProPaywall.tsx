import { loggedWorkouts, ProBenefits } from './ProBenefits';
import { hasActiveTrial, syncTrialReminder } from '../../engine/notificationAccess';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { WorkoutTemplate } from '../../types/training';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react';
import { ModalSheet } from './ModalSheet';
import { localizeTemplateText, useI18n } from '../../i18n';
import { haptics } from '../../engine/haptics';
import { LEGAL_URLS, legalDocuments, publicLegalUrl } from '../../config/legal';
import { PRO_DEBUG_ENABLED, usePro } from '../../engine/storekit/ProProvider';
import { OMUS_PRODUCT_IDS, annualSavings, billingFeedback, defaultProduct, paywallPage, sevenDayTrial, introTerms, isProductId, periodLabel, type BillingFeedback, type ProductId, type StoreProduct } from '../../engine/storekit/model';

type Language = 'de' | 'en';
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

function AccessLabel({ en }: { en: boolean }) {
  const pro = usePro();
  const [trial, setTrial] = useState(false);
  const annual = pro.isPro && pro.override === 'auto' && pro.snapshot?.productId === OMUS_PRODUCT_IDS.yearly;
  useEffect(() => {
    let current = true;
    setTrial(false);
    if (annual) void hasActiveTrial().then(value => { if (current) setTrial(value); });
    return () => { current = false; };
  }, [annual, pro.snapshot]);
  return <span className="omus-access">
    {pro.isPro ? trial && annual ? en ? 'Free trial' : 'Testzeitraum' : en ? 'Pro active' : 'Pro aktiv'
      : pro.source === 'checking' ? en ? 'Checking…' : 'Prüfung …' : en ? 'Read only' : 'Lesemodus'}
  </span>;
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
  const content = useRef<HTMLDivElement>(null);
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
  useLayoutEffect(() => {
    const scroll = content.current?.closest('[data-sheet-scroll]');
    if (scroll) scroll.scrollTop = 0;
  }, [page, showPrivacy, open]);
  const message = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (feedback !== 'success') message.current?.scrollIntoView({ block: 'nearest' });
  }, [feedback]);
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

      footer={showPrivacy ? <button type="button" className="w-full min-h-11 rounded-full bg-white/[0.08] text-[14px] font-semibold flex items-center justify-center gap-1" onClick={() => setShowPrivacy(false)}><ChevronLeft size={17} />{en ? 'Back to OMUS Pro' : 'Zurück zu OMUS Pro'}</button> : <div className="omus-pro-footer">
        {page === 'plans' && selected && <p className="text-center text-[12px] leading-snug text-ink-secondary">
          <strong className="block text-white mb-1">{paymentText ?? (en ? `${selected.displayPrice} per ${periodLabel(selected.period, language)}.` : `${selected.displayPrice} je ${periodLabel(selected.period, language)}.`)}</strong>
          {en ? 'Renews automatically unless cancelled at least 24 hours before the period ends.' : 'Automatische Verlängerung, sofern nicht spätestens 24 Stunden vor Ablauf gekündigt.'}
        </p>}
        {overview ? <button type="button" className="omus-pro-cta" onClick={() => setContinued(true)}>
          {en ? 'View subscriptions' : 'Abos ansehen'}
        </button> : pro.isPro ? <button type="button" onClick={close} className="omus-pro-cta">{en ? 'Done' : 'Fertig'}</button> :
          <button type="button" onClick={() => void buy()} disabled={!selected || !pro.canPurchase || busy || loading || feedback === 'pending'} className="omus-pro-cta">
            {busy ? (en ? 'Processing…' : 'Wird verarbeitet …') : selected ? trial ? (en ? 'Start 7-day free trial' : '7 Tage kostenlos testen') : (en ? 'Subscribe' : 'Abo abschließen') : (en ? 'Subscription unavailable' : 'Abo nicht verfügbar')}
          </button>}
        <button type="button" className="w-full min-h-11 text-[13px] text-[var(--app-action)] font-medium disabled:opacity-40" disabled={busy} onClick={() => void restore()}>{en ? 'Restore Purchases' : 'Käufe wiederherstellen'}</button>
      </div>}>
      {showPrivacy ? <div ref={content} className="space-y-4 pb-2">
        {!privacyURL && <p className="text-[12px] text-ink-secondary">{en ? 'Local policy preview. The public policy URL is not yet configured.' : 'Lokale Datenschutzvorschau. Die öffentliche URL ist noch nicht hinterlegt.'}</p>}
        {legalDocuments(language).pages.privacy.sections.map(([title, body]) => <section key={title}><h3 className="text-white font-semibold text-[15px] mb-1">{title}</h3><p className="text-[13px] leading-relaxed text-ink-secondary whitespace-pre-line break-words">{body}</p></section>)}
      </div> : <div key={page} ref={content} className={`omus-pro-page pb-2 ${page === 'plans' ? 'space-y-3' : 'space-y-4'}`}>
        {pro.isPro ? <>
        <div className="omus-pro-hero">
          <AccessLabel en={en} />
          <h3>{en ? 'Ready to train' : 'Bereit fürs Training'}</h3>
          <p>{en ? 'Your plans, workouts and analyses are unlocked.' : 'Deine Pläne, Workouts und Analysen sind freigeschaltet.'}</p>
        </div>
        <ProBenefits language={language} compact />
        </> : <>
          {overview ? <>
          <div className="omus-pro-hero">
            <div className="flex gap-1 mb-4" aria-hidden="true">
              {templates.map(t => <span key={t.order} className="h-[3px] flex-1 max-w-8 rounded-full bg-[var(--app-action)]" />)}
            </div>
            <h3>{templates.length ? en ? 'Your plan is ready' : 'Dein Plan steht' : en ? 'Your training in OMUS' : 'Dein Training in OMUS'}</h3>
            {templates.length > 0 && <p>{templates.slice().sort((a,b) => a.order - b.order).map(t => localizeTemplateText(t.title, language)).join(' · ')}</p>}
            {workouts > 0 && <p>{loggedWorkouts(workouts, language)}</p>}
          </div>
          </> : <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button type="button" className="flex items-center gap-1 text-sm min-h-11 text-[var(--app-action)]" onClick={() => setContinued(false)}>
              <ChevronLeft size={16}/>{en ? 'Benefits' : 'Vorteile'}
            </button>
            <h2 className="text-[18px] tracking-tight font-semibold">{trial ? en ? '7 days free' : '7 Tage kostenlos' : en ? 'Subscriptions' : 'Abo wählen'}</h2>
          </div>
          <div className="space-y-2" role="group" aria-label={en ? 'Subscription duration' : 'Abo-Laufzeit'}>
            {loading ? <div role="status" className="rounded-2xl bg-white/[0.045] p-4 text-[13px] text-ink-secondary">{en ? 'Loading App Store prices…' : 'App-Store-Preise werden geladen …'}</div> : orderedProducts.map(product => {
              const active = product.id === selectedId;
              const offer = introTerms(product, language);
              return <button key={product.id} type="button" aria-pressed={active} disabled={busy} onClick={() => { haptics.detent(); select(product.id); setFeedback('idle'); }}
                className="omus-plan-choice">
                <span aria-hidden="true" className="omus-plan-mark">{active && <Check size={14} strokeWidth={3} />}</span>
                <span className="flex flex-wrap gap-x-2 gap-y-1 justify-between items-baseline font-semibold">
                  <span>{product.id === OMUS_PRODUCT_IDS.yearly ? en ? 'Yearly' : 'Jährlich' : en ? 'Monthly' : 'Monatlich'}</span>
                  <span className="tabular-nums">{product.displayPrice} <span className="text-xs font-normal text-ink-secondary">/ {periodLabel(product.period, language)}</span></span>
                </span>
                {offer && <span className="col-start-2 text-[13px] text-ink-secondary">{sevenDayTrial(product) ? en ? '7 days free' : '7 Tage kostenlos' : offer}</span>}
                {product.id === OMUS_PRODUCT_IDS.yearly && savings !== undefined && <span className="col-start-2 text-[12px] font-medium text-[var(--app-action)]">{en ? `${savings}% less than 12 monthly payments` : `${savings} % günstiger als 12 Monatsraten`}</span>}
              </button>;
            })}
            {!loading && (loadError || !products.length) && <div role="status" className="rounded-2xl bg-white/[0.045] p-4 space-y-1.5"><p className="text-[13px] text-ink-secondary">{!pro.available ? en ? 'Subscriptions are available in the iOS app.' : 'Abos sind in der iOS-App verfügbar.' : en ? 'App Store prices are currently unavailable. Try again when you are online.' : 'App-Store-Preise sind gerade nicht verfügbar. Versuche es mit Internetverbindung erneut.'}</p>{pro.available && <button type="button" className="min-h-11 text-[13px] text-[var(--app-action)] font-medium" onClick={() => setReload(value => value + 1)}>{en ? 'Try again' : 'Erneut versuchen'}</button>}</div>}
          </div>
          {trial && selected && <ol className="omus-timeline">
            <li><strong>{en ? 'Today' : 'Heute'}</strong><span>{en ? 'Full access, no charge' : 'Voller Zugriff ohne Zahlung'}</span></li>
            <li><strong>{en ? 'Day 5' : 'Tag 5'}</strong><span>{notifications ? en ? 'Reminder if notifications stay on' : 'Erinnerung, wenn Mitteilungen aktiviert bleiben' : en ? 'Enable notifications for a reminder' : 'Für eine Erinnerung Mitteilungen erlauben'}</span></li>
            <li><strong>{en ? 'Day 7' : 'Tag 7'}</strong><span>{selected.displayPrice} {en ? 'per year unless cancelled' : 'pro Jahr, sofern du nicht kündigst'}</span></li>
          </ol>}
          {!pro.canPurchase && pro.available && <p role="status" className="text-[12px] text-ink-secondary">{en ? 'Purchases are not available in this build yet.' : 'Käufe sind in diesem Build noch nicht verfügbar.'}</p>}
          {selected && <p className="text-[13px] leading-relaxed text-center text-ink-secondary">{en ? 'Manage or cancel in your Apple Account settings.' : 'Verwaltung und Kündigung in deinen Apple-Account-Einstellungen.'}</p>}
          </>}
          <ProBenefits language={language} compact={!overview} />
          <p className="text-[13px] leading-relaxed text-center text-ink-secondary">{en ? 'Without a subscription you can view and delete history, export data and access settings.' : 'Im Lesemodus kannst du deine Historie ansehen, Einträge löschen, Daten exportieren und die Einstellungen öffnen.'}</p>
        </>}
        {feedbackText(feedback, en, restoring) && <p ref={message} role="status" className="rounded-xl bg-white/[0.05] p-3 text-[13px] leading-snug text-ink-secondary">{feedbackText(feedback, en, restoring)}</p>}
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
          {pro.override !== 'auto' && <button type="button" className="min-h-11" onClick={() => { pro.setOverride('auto'); close(); }}>
            {en ? 'Dev · Reset override' : 'Dev · Override zurücksetzen'}
          </button>}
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
  const detail = pro.isPro
    ? expiry && pro.override === 'auto' ? `${en ? 'Access until' : 'Zugang bis'} ${new Date(expiry).toLocaleDateString(en ? 'en-US' : 'de-DE')}` : null
    : pro.status === 'expired' || pro.status === 'revoked' ? en ? 'Subscription inactive' : 'Abo inaktiv' : null;
  return <section className="apple-surface rounded-[24px] p-4 omus-settings-group">
    <div>
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="text-[17px] font-semibold text-white">OMUS <span className="text-[var(--app-action)]">Pro</span></h2>
        <AccessLabel en={en} />
      </div>
      {detail && <p className="text-[13px] text-ink-secondary mt-1">{detail}{pro.source === 'cache' && pro.isPro ? en ? ' · Last verified' : ' · Zuletzt bestätigt' : ''}</p>}
    </div>
    <ProBenefits language={lang} compact />
    <button type="button" className="w-full flex items-center justify-between text-[14px] font-medium"
      onClick={() => pro.isPro ? void pro.manage().then(ok => setManageError(!ok)) : pro.openPaywall()}>
      {pro.isPro ? en ? 'Manage subscription' : 'Abo verwalten' : en ? 'Explore OMUS Pro' : 'OMUS Pro entdecken'}
      <ChevronRight size={17} className="text-ink-secondary"/>
    </button>
    <button type="button" className="w-full text-left text-[14px] font-medium text-[var(--app-action)] disabled:opacity-40" disabled={pro.busy} onClick={() => { setFeedback('working'); void pro.restore().then(result => setFeedback(billingFeedback(result, Date.now()))); }}>{en ? 'Restore Purchases' : 'Käufe wiederherstellen'}</button>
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
