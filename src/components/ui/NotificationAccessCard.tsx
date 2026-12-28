import { Bell, ChevronRight } from 'lucide-react';
import type { NotificationAccessController } from '../../engine/useNotificationAccess';

export function NotificationSoftAsk({ access, lang, onEnableReminders }: {
  access: NotificationAccessController;
  lang: 'de' | 'en';
  onEnableReminders: () => void;
}) {
  const en = lang === 'en';
  if (!access.homeOffer) return null;
  return (
    <section className="apple-surface rounded-[22px] p-4 space-y-3">
      <div className="flex items-start gap-3">
        <Bell size={19} className="mt-0.5 shrink-0 text-[var(--app-action)]" />
        <div className="min-w-0 space-y-1">
          <h2 className="text-[15px] font-semibold text-white">{en ? 'Stay on track' : 'Im Trainingsrhythmus bleiben'}</h2>
          <p className="text-[13px] leading-relaxed text-ink-secondary">{en ? 'Get reminders on planned workout days and when a rest ends, even when your iPhone is locked.' : 'Erhalte Erinnerungen an geplanten Trainingstagen und am Pausenende, auch bei gesperrtem iPhone.'}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-8">
        <button type="button" disabled={access.busy} className="min-h-11 rounded-full bg-white px-4 text-[13px] font-semibold text-black disabled:opacity-40 active:scale-[0.98]" onClick={() => {
          void access.request().then(granted => { if (granted) onEnableReminders(); });
        }}>{en ? 'Enable reminders' : 'Erinnerungen aktivieren'}</button>
        <button type="button" className="min-h-11 px-2 text-[13px] font-medium text-ink-secondary" onClick={access.later}>{en ? 'Later' : 'Später'}</button>
      </div>
    </section>
  );
}

export function RestNotificationSoftAsk({ access, lang }: { access: NotificationAccessController; lang: 'de' | 'en' }) {
  const en = lang === 'en';
  if (!access.restOffer) return null;
  return (
    <div className="border-t border-white/[0.08] px-3.5 flex flex-wrap items-center justify-between gap-x-2">
      <div className="flex items-center gap-1.5 min-w-0 text-[12px] text-ink-secondary">
        <Bell size={14} className="shrink-0" />{en ? 'Rest alerts when locked' : 'Pausenhinweis beim Sperren'}
      </div>
      <div className="flex items-center gap-2 ml-auto shrink-0">
        <button type="button" className="min-h-11 text-[12px] font-semibold text-[var(--app-action)]" onClick={() => void access.request()} disabled={access.busy}>{en ? 'Allow' : 'Erlauben'}</button>
        <button type="button" className="min-h-11 px-1 text-[12px] text-ink-secondary" onClick={access.dismissRest}>{en ? 'Later' : 'Später'}</button>
      </div>
    </div>
  );
}

export function NotificationSettingsRow({ access, lang }: { access: NotificationAccessController; lang: 'de' | 'en' }) {
  const en = lang === 'en';
  const { permission } = access;
  if (permission === 'unknown' || permission === 'unavailable') return null;
  return (
    <div className="rounded-2xl bg-black/40 px-3.5 py-3 flex items-center justify-between gap-3">
      <div className="min-w-0 flex items-start gap-2.5">
        <Bell size={17} className="shrink-0 mt-0.5 text-ink-secondary" />
        <div>
          <p className="text-[14px] font-medium text-white">{en ? 'Notifications' : 'Mitteilungen'}</p>
          <p className="mt-1 text-[12px] text-ink-secondary">{permission === 'granted' ? en ? 'Allowed' : 'Erlaubt' : permission === 'denied' ? en ? 'Disabled in iOS' : 'In iOS deaktiviert' : en ? 'Not enabled' : 'Noch nicht aktiviert'}</p>
        </div>
      </div>
      {permission !== 'granted' && <button type="button" disabled={access.busy} className="min-h-11 flex items-center gap-1 text-[13px] font-medium text-[var(--app-action)] shrink-0 disabled:opacity-40" onClick={() => {
        if (permission === 'denied') void access.openSettings();
        else void access.request();
      }}>{permission === 'denied' ? en ? 'Settings' : 'Einstellungen' : en ? 'Allow' : 'Erlauben'}<ChevronRight size={14} /></button>}
    </div>
  );
}
