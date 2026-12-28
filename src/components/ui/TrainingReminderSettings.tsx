import { Bell } from 'lucide-react';
import type { TrainingReminderController } from '../../engine/useTrainingReminders';
import { haptics } from '../../engine/haptics';
import { NativeTimeInput } from './NativeTimeInput';
import { QuietSwitch } from './QuietSwitch';
import { openNotificationSettings } from '../../engine/notificationAccess';

export function TrainingReminderSettings({ controller, lang }: {
  controller: TrainingReminderController;
  lang: 'de' | 'en';
}) {
  const en = lang === 'en';
  const { preferences, status, setEnabled, setTime, retry } = controller;

  return (
    <section className="rounded-2xl bg-black/40 px-3.5 py-3 space-y-3">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-start gap-2.5 min-w-0">
          <Bell size={17} className="shrink-0 mt-0.5 text-ink-secondary" />
          <div className="min-w-0">
            <h3 className="text-[14px] font-medium text-white">{en ? 'Workout reminders' : 'Trainingserinnerungen'}</h3>
            <p className="mt-1 text-[12px] leading-snug text-ink-secondary">{en ? 'Only on planned training days.' : 'Nur an geplanten Trainingstagen.'}</p>
          </div>
        </div>
        <QuietSwitch checked={preferences.enabled} label={en ? 'Workout reminders' : 'Trainingserinnerungen'}
          onChange={() => { haptics.detent(); setEnabled(!preferences.enabled); }} />
      </div>
      <div className="border-t border-white/[0.065] pt-3 flex items-center justify-between gap-3">
        <span className="min-w-0 break-words text-[13px] text-ink-secondary">{en ? 'Reminder time' : 'Erinnerungszeit'}</span>
        <div className="w-[124px] max-w-full min-w-0 shrink-0">
          <NativeTimeInput label={en ? 'Workout reminder time' : 'Trainings-Erinnerungszeit'}
            value={preferences.time} onChange={time => { haptics.detent(); setTime(time); }} />
        </div>
      </div>
      {preferences.enabled && (status === 'permission' || status === 'error') && (
        <div className="rounded-xl bg-white/[0.045] p-3 text-[12px] leading-snug text-ink-secondary" role="status">
          {status === 'permission'
            ? (en ? 'Allow notifications in iOS Settings to receive reminders.' : 'Erlaube Mitteilungen in den iOS-Einstellungen, um Erinnerungen zu erhalten.')
            : (en ? 'Reminders could not be updated.' : 'Erinnerungen konnten nicht aktualisiert werden.')}
          <button type="button" className="block min-h-11 text-[var(--app-action)] text-[13px] font-medium" onClick={() => { if (status === 'permission') void openNotificationSettings(); else retry(); }}>{status === 'permission' ? en ? 'Open iOS Settings' : 'iOS-Einstellungen öffnen' : en ? 'Try again' : 'Erneut versuchen'}</button>
        </div>
      )}
    </section>
  );
}
