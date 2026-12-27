import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronDown, ChevronRight, Plus, Pill, X } from 'lucide-react';
import { ModalSheet } from './ModalSheet';
import { NativeTimeInput } from './NativeTimeInput';
import { QuietSwitch } from './QuietSwitch';
import { toLocalDateKey } from '../../engine/schedule';
import { haptics } from '../../engine/haptics';
import {
  allocateSupplementId, loadRoutine, EMPTY_ROUTINE, saveRoutine,
  SUPPLEMENT_PRESETS, syncSupplementNotifications, takenToday,
  type Supplement, type ReminderStatus,
} from '../../engine/supplements';
import { ENABLED, RECOMMENDATIONS } from '../../engine/supplementRecommendations';

const field = 'block w-full max-w-full min-w-0 box-border min-h-11 rounded-xl bg-black/35 border border-white/10 px-3 text-[16px] text-white';
const blank = { name: '', dose: '', time: '09:00', active: true };
type Draft = Omit<Supplement, 'id'> & { id?: number };

export function SupplementRoutine({ placement, lang = 'de' }: {
  placement: 'home' | 'plan' | 'settings';
  lang?: 'de' | 'en';
}) {
  const en = lang === 'en';
  const storedRoutine = useLiveQuery(loadRoutine);
  const [routine, setRoutine] = useState(EMPTY_ROUTINE);
  useEffect(() => { if (storedRoutine) setRoutine(storedRoutine); }, [storedRoutine]);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [reminderStatus, setReminderStatus] = useState<ReminderStatus>('web');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: number;
    const reload = () => {
      setNow(new Date());
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(reload, Math.max(100, next.getTime() - Date.now()));
    };
    reload();
    document.addEventListener('visibilitychange', reload);
    window.addEventListener('focus', reload);
    return () => {
      document.removeEventListener('visibilitychange', reload);
      window.removeEventListener('focus', reload);
      window.clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (open) void syncSupplementNotifications(false, lang).then(setReminderStatus);
  }, [open, lang]);

  const update = (items: Supplement[], reschedule = false, request = false, nextId = routine.nextId) => {
    const next = { items, dismissed: true, nextId };
    setRoutine(next);
    void saveRoutine(next).then(() => { if (reschedule) return syncSupplementNotifications(request, lang).then(setReminderStatus); }).catch(() => { setReminderStatus('error'); void loadRoutine().then(setRoutine); });
  };
  const cancelEdit = () => {
    setDraft(null);
    setConfirmDelete(false);
  };
  const edit = (value: Draft) => {
    haptics.detent();
    setConfirmDelete(false);
    setDraft(value);
  };
  const close = () => {
    setOpen(false);
    cancelEdit();
  };
  const save = (value: Draft) => {
    if (!value.name.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time)) return;
    const id = value.id ?? allocateSupplementId(routine);
    const item = { ...value, id, name: value.name.trim().slice(0, 60), dose: value.dose.trim().slice(0, 40) };
    update(
      [...routine.items.filter(i => i.id !== id), item].sort((a, b) => a.id - b.id),
      true,
      item.active,
      Math.max(routine.nextId, id + 1),
    );
    haptics.stoneClick();
    cancelEdit();
  };
  const toggleTaken = (item: Supplement) => {
    const checked = takenToday(item, now);
    update(routine.items.map(i => i.id === item.id
      ? { ...i, takenDate: checked ? undefined : toLocalDateKey(new Date()) }
      : i));
    if (checked) haptics.detent();
    else haptics.stoneClick();
  };
  const active = routine.items.filter(i => i.active);
  const count = active.filter(i => takenToday(i, now)).length;
  const presets = SUPPLEMENT_PRESETS.filter(p => !routine.items.some(i => i.name === p.name));
  const creatine = presets.find(p => p.name === 'Kreatin');
  const otherPresets = presets.filter(p => p.name !== 'Kreatin');
  const title = draft
    ? draft.id ? (en ? 'Edit supplement' : 'Supplement bearbeiten') : (en ? 'New supplement' : 'Neues Supplement')
    : (en ? 'Daily routine' : 'Tägliche Routine');

  return (
    <>
      {placement === 'home' ? active.length ? (
        <section className="apple-surface rounded-[22px] px-4 py-2">
          <div className="flex items-center justify-between gap-2 min-h-11">
            <h2 className="text-[14px] font-semibold text-white">{en ? 'Taken today' : 'Heute genommen'}</h2>
            <button type="button" className="min-h-11 inline-flex items-center gap-1.5 text-[12px] text-ink-secondary"
              aria-label={en ? 'Manage supplements' : 'Supplements verwalten'} onClick={() => setOpen(true)}>
              <span className="tabular-nums">{count}/{active.length}</span><ChevronRight size={15} />
            </button>
          </div>
          <div className="divide-y divide-white/[0.065]">
            {(expanded ? active : active.slice(0, 2)).map(item => {
              const checked = takenToday(item, now);
              return (
                <button key={item.id} type="button" aria-pressed={checked} onClick={() => toggleTaken(item)}
                  className="w-full min-h-11 flex items-center gap-3 text-left py-2">
                  <span className={`w-[22px] h-[22px] rounded-full border flex items-center justify-center shrink-0 ${checked ? 'bg-[var(--app-action)] text-black border-[var(--app-action)]' : 'border-white/30'}`}>
                    {checked && <Check size={14} strokeWidth={2.5} />}
                  </span>
                  <span className="flex-1 min-w-0 text-[14px] text-white break-words">{item.name}</span>
                  <span className="shrink-0 max-w-[42%] text-right text-[12px] text-ink-secondary break-words">{item.dose}</span>
                </button>
              );
            })}
          </div>
          {active.length > 2 && (
            <button type="button" aria-expanded={expanded} className="min-h-11 flex items-center gap-1 text-[12px] text-ink-secondary"
              onClick={() => setExpanded(value => !value)}>
              {expanded ? (en ? 'Show less' : 'Weniger anzeigen') : (en ? `All ${active.length}` : `Alle ${active.length} anzeigen`)}
              <ChevronDown size={14} className={expanded ? 'rotate-180' : ''} />
            </button>
          )}
        </section>
      ) : !routine.dismissed && (
        <section className="apple-surface rounded-[20px] px-4 py-1.5 flex items-center gap-1.5">
          <button type="button" className="min-h-12 flex-1 min-w-0 flex gap-3 items-center text-left"
            onClick={() => { haptics.detent(); setOpen(true); }}>
            <Pill size={17} className="shrink-0 text-[var(--app-action)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium text-white">{en ? 'Daily routine' : 'Tägliche Routine'}</span>
              <small className="block text-[12px] text-ink-secondary">{en ? 'Creatine & other supplements' : 'Kreatin & weitere Supplements'}</small>
            </span>
            <ChevronRight size={15} className="shrink-0 text-ink-secondary" />
          </button>
          <button type="button" aria-label={en ? 'Dismiss reminder' : 'Hinweis ausblenden'} className="w-11 h-11 flex shrink-0 justify-center items-center text-ink-tertiary"
            onClick={() => update(routine.items)}><X size={15} /></button>
        </section>
      ) : (
        <button type="button"
          className={`w-full min-h-[64px] flex items-center gap-3 px-4 py-2.5 text-left ${placement === 'plan' ? 'apple-surface rounded-[24px]' : 'rounded-2xl bg-black/40'}`}
          onClick={() => { haptics.detent(); setOpen(true); }}>
          <span className="w-9 h-9 flex shrink-0 items-center justify-center rounded-full bg-white/[0.055]">
            <Pill size={18} className="text-[var(--app-action)]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-semibold text-white">{placement === 'plan' ? (en ? 'Daily routine' : 'Tägliche Routine') : 'Supplements'}</span>
            <small className="block text-[12px] text-ink-secondary">
              {active.length ? (en ? `${active.length} active · ${count} taken today` : `${active.length} aktiv · ${count} heute genommen`) : (en ? 'Supplements & reminders' : 'Supplements & Erinnerungen')}
            </small>
          </span>
          <ChevronRight size={18} className="shrink-0 text-ink-secondary" />
        </button>
      )}

      <ModalSheet open={open} onClose={close} title={title}
        footer={draft ? (
          <div className="space-y-2">
            {confirmDelete ? (
              <>
                <p className="text-center text-[13px] text-ink-secondary">{en ? 'Remove this supplement and its reminder?' : 'Dieses Supplement und seine Erinnerung entfernen?'}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="min-h-12 rounded-full bg-white/[0.075] text-white font-semibold text-[14px]"
                    onClick={() => setConfirmDelete(false)}>{en ? 'Cancel' : 'Abbrechen'}</button>
                  <button type="button" className="min-h-12 rounded-full bg-accent-red/15 text-accent-red font-semibold text-[14px]"
                    onClick={() => { update(routine.items.filter(i => i.id !== draft.id), true); haptics.stoneClick(); cancelEdit(); }}>
                    {en ? 'Delete' : 'Löschen'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <button type="button" className="w-full min-h-12 rounded-full bg-[var(--app-action)] text-black font-semibold text-[15px] disabled:opacity-40 active:scale-[0.985]"
                  disabled={!draft.name.trim()} onClick={() => save(draft)}>{en ? 'Save' : 'Speichern'}</button>
                <div className={draft.id ? 'grid grid-cols-2 gap-2' : 'grid'}>
                  <button type="button" className="min-h-11 text-[14px] font-medium text-ink-secondary" onClick={cancelEdit}>{en ? 'Cancel' : 'Abbrechen'}</button>
                  {draft.id != null && <button type="button" className="min-h-11 text-[14px] font-medium text-accent-red/90" onClick={() => setConfirmDelete(true)}>{en ? 'Delete' : 'Löschen'}</button>}
                </div>
              </>
            )}
          </div>
        ) : (
          <button type="button" className="w-full min-h-12 rounded-full bg-[var(--app-action)] text-black font-semibold text-[15px] flex justify-center items-center gap-2 active:scale-[0.985]"
            onClick={() => edit(blank)}><Plus size={17} />{en ? 'Add supplement' : 'Eigenes Supplement'}</button>
        )}
      >
        {draft ? (
          <div className="min-w-0 space-y-4 pb-2">
            <div className="space-y-2.5">
              <label className="block min-w-0 space-y-1.5">
                <span className="block text-[13px] text-ink-secondary font-medium">Name</span>
                <input className={field} value={draft.name} maxLength={60} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder={en ? 'e.g. Creatine' : 'z. B. Kreatin'} />
              </label>
              <label className="block min-w-0 space-y-1.5">
                <span className="block text-[13px] text-ink-secondary font-medium">{en ? 'Dose (optional)' : 'Dosis (optional)'}</span>
                <input className={field} value={draft.dose} maxLength={40} onChange={e => setDraft({ ...draft, dose: e.target.value })} placeholder="5 g" />
              </label>
            </div>
            <div className="border-t border-white/[0.07] pt-3 space-y-3">
              <div className="flex justify-between items-center gap-2">
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-white">{en ? 'Daily reminder' : 'Tägliche Erinnerung'}</p>
                  <p className="text-[12px] text-ink-secondary">{en ? 'Include in your daily routine' : 'In täglicher Routine anzeigen'}</p>
                </div>
                <QuietSwitch checked={draft.active} label={en ? 'Activate supplement' : 'Supplement aktivieren'}
                  onChange={() => { haptics.detent(); setDraft({ ...draft, active: !draft.active }); }} />
              </div>
              <div className="flex items-center justify-between gap-3 min-w-0">
                <span className="min-w-0 text-[13px] text-ink-secondary font-medium">{en ? 'Reminder time' : 'Erinnerungszeit'}</span>
                <div className="w-[124px] max-w-full min-w-0 shrink-0">
                  <NativeTimeInput label={en ? 'Reminder time' : 'Erinnerungszeit'} value={draft.time} disabled={!draft.active}
                    onChange={time => setDraft({ ...draft, time })} />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="min-w-0 space-y-4 pb-2">
            {(reminderStatus === 'permission' || reminderStatus === 'error') && (
              <div className="rounded-2xl bg-white/[0.05] p-3 text-[13px] text-ink-secondary" role="status">
                {reminderStatus === 'permission' ? (en ? 'Enable notifications in iOS Settings to receive reminders.' : 'Erlaube Mitteilungen in den iOS-Einstellungen, um Erinnerungen zu erhalten.') : (en ? 'Reminders could not be scheduled. Try again.' : 'Erinnerungen konnten nicht geplant werden. Versuche es erneut.')}
                <button type="button" className="block min-h-11 text-[var(--app-action)]" onClick={() => void syncSupplementNotifications(true, lang).then(setReminderStatus)}>{en ? 'Retry reminders' : 'Erinnerungen erneut aktivieren'}</button>
              </div>
            )}

            {routine.items.length > 0 && (
              <div className="rounded-2xl bg-white/[0.035] divide-y divide-white/[0.07] px-3">
                {routine.items.map(item => (
                  <div key={item.id} className="flex items-center gap-2 min-h-[66px] py-1">
                    <button type="button" className="flex-1 min-w-0 text-left min-h-11 flex items-center gap-2" onClick={() => edit(item)}>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] font-medium text-white break-words">{item.name}</span>
                        <small className="block text-ink-secondary text-[12px] break-words">{[item.dose, item.time].filter(Boolean).join(' · ')}</small>
                      </span>
                      <ChevronRight size={15} className="shrink-0 text-ink-tertiary" />
                    </button>
                    <QuietSwitch checked={item.active} label={item.name} onChange={() => {
                      haptics.detent();
                      update(routine.items.map(i => i.id === item.id ? { ...i, active: !i.active } : i), true, !item.active);
                    }} />
                  </div>
                ))}
              </div>
            )}

            {presets.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-[13px] font-medium text-ink-secondary">{en ? 'Quick start' : 'Schnell hinzufügen'}</h3>
                {creatine && (
                  <button type="button" className="w-full min-h-[56px] flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3 text-left active:bg-white/[0.08]"
                    onClick={() => save({ ...blank, ...creatine })}>
                    <Pill size={17} className="text-[var(--app-action)] shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block text-white font-medium text-[14px]">{en ? 'Creatine' : 'Kreatin'}</span><small className="text-ink-secondary">{en ? '5 g · daily · 09:00' : '5 g · täglich · 09:00'}</small></span>
                    <Plus size={19} className="text-[var(--app-action)] shrink-0" />
                  </button>
                )}
                {otherPresets.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {otherPresets.map((preset, index) => (
                      <button key={preset.name} type="button" className={`min-h-11 min-w-0 px-3 rounded-xl bg-white/[0.05] flex items-center gap-2 text-left text-[13px] text-white active:bg-white/[0.1] ${index === otherPresets.length - 1 && otherPresets.length % 2 ? 'col-span-2' : ''}`}
                        onClick={() => edit({ ...blank, ...preset })}>
                        <span className="min-w-0 flex-1 break-words">{preset.name}</span><Plus size={15} className="shrink-0 text-ink-secondary" />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {ENABLED && RECOMMENDATIONS.length > 0 && <section><h3 className="text-white font-semibold">Kuratierte Basics</h3><p className="text-xs text-ink-secondary">Anzeige · Affiliate-Link · Keine medizinische Beratung</p>{RECOMMENDATIONS.map(r => <a className="block min-h-11 text-[var(--app-action)]" key={r.url} href={r.url} target="_blank" rel="noopener noreferrer">{r.name}</a>)}</section>}
          </div>
        )}
      </ModalSheet>
    </>
  );
}
