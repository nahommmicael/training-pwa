import { useEffect, useMemo, useState, useId, useLayoutEffect, useRef } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  Clock3,
  Layers,
  Moon,
  Play,
  Undo2,
  Zap,
} from 'lucide-react';
import { ActivityRing } from '../../src/components/ui/ActivityRing';
import { SheetFrame, toggle, useLab } from '../components/ui';
import { LookRow } from '../components/Appearance';
import { applySessionMode, total, weekdays, dayText } from '../data/catalog';
import { copy as t } from '../data/copy';
import { describe, detail, prescription } from '../data/personal';
import { evaluate } from '../state/planning';
import {
  formatDay,
  localDay,
  localDate,
  monday,
  move,
  recovery,
  schedule,
  upcoming,
} from '../state/calendar';
import { capture, history, sessionKey } from '../state/progress';

function useSchedule() {
  const { s } = useLab();
  const d = s.active!;
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const refresh = () => setToday(localDay());
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const { plan } = evaluate(d);
  const cal = s.calendar;
  return { d, plan, cal, ...upcoming(plan, cal, today) };
}
export function Home() {
  const launch = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = launch.current!;
    const tabs = area.closest('.shell')?.querySelector<HTMLElement>('.lab-tabbar-wrap');
    if (!tabs) return;
    // Text zoom can wrap the tab labels. Reserve the actual height, including after rotation.
    const main = area.parentElement!;
    const measure = () => main.style.setProperty('--tab-height', tabs.offsetHeight + 'px');
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tabs);
    return () => {
      observer.disconnect();
      main.style.removeProperty('--tab-height');
    };
  }, []);
  const { s, go, open, setCalendar, mode, setMode } = useLab();
  const { d, plan, cal, pending, now, week, completed, additional, unit, next } = useSchedule();
  const latestLogs = useMemo(
    () =>
      history(s.progress ?? {}, cal.done)
        .slice(-4)
        .reverse(),
    [s.progress, cal.done],
  );
  const today = next === now;
  const trained = cal.done.includes(now);
  const full = completed === d.frequency;
  const thisWeek = pending.filter((day) => day < week + 7);
  const appointments = [...cal.done.filter((day) => day >= week), ...thisWeek].map((day) => {
    const index = pending.indexOf(day);
    const done = index < 0;
    const name = done
      ? (s.progress?.records?.find((log) => log.day === day)?.unit ??
        plan.units[cal.done.indexOf(day) % plan.units.length].name)
      : unit(index).name;
    return { day, name, done };
  });
  const description = appointments
    .map(({ day, name, done }) =>
      [formatDay(day), name, done && t.completed].filter(Boolean).join(' '),
    )
    .join(', ');
  const baseUnit = unit(0);
  const listId = useId();
  const [expandedUnit, expand] = useState<string>();
  const expansionKey = JSON.stringify([plan.name, cal.done.length, baseUnit.code]);
  const expanded = expandedUnit === expansionKey;
  const entry = plan.level === 'Einstieg';
  const u = applySessionMode(baseUnit, mode, entry);
  const remaining = u.slots.length - 3;
  const recent = [...cal.done.slice(-2), ...pending.slice(0, 3)];
  const note =
    recent.includes(next - 1) || recent.includes(next + 1)
      ? recovery(
          recent.filter((n) => n >= next - 2 && n <= next + 2),
          d.kind,
          false,
        )
      : null;
  const manual = recovery(d.days, d.kind)?.manual;
  const edit = () => go('edit', d.kind);
  return (
    <>
      <div className="launch" ref={launch}>
        <header className="between heading">
          <div>
            <small>
              {cal.done.length > 0 && t.sim + ' · '}
              {formatDay(now, true)}
            </small>
            <h1>{t.training}</h1>
          </div>
          <div
            title={t.weekGoal}
            className="goal"
            role="img"
            aria-label={t.weekGoal + ' ' + completed + '/' + d.frequency}
          >
            <ActivityRing completed={completed} target={d.frequency} size={56} />
          </div>
        </header>
        <section className="panel week-panel">
          <div className="between">
            <strong>
              {t.weekGoal} · {d.frequency}×
            </strong>
            <button className="text" onClick={() => open('week')}>
              <CalendarDays size={16} />
              {t.week}
            </button>
          </div>
          <button
            type="button"
            className="strip"
            aria-label={t.calendarLabel + ' · ' + (description || t.emptyWeek)}
            onClick={() => open('week')}
          >
            {weekdays.map((label, i) => {
              const day = week + i;
              const index = pending.indexOf(day);
              const done = cal.done.includes(day);
              return (
                <span
                  key={label}
                  className={
                    'strip-day ' + (day === next ? 'scheduled' : day === now ? 'today' : '')
                  }
                  aria-current={day === now ? 'date' : undefined}
                >
                  <small>{label}</small>
                  <strong>{localDate(day).getDate()}</strong>
                  <span className={done ? 'completed' : index >= 0 ? 'planned' : ''}>
                    {done ? (
                      <Check size={14} aria-label={t.completed} />
                    ) : index >= 0 ? (
                      unit(index).code
                    ) : (
                      '·'
                    )}
                  </span>
                </span>
              );
            })}
          </button>
          <button
            className="agenda"
            onClick={() => open('week')}
            aria-label={t.calendarLabel + ' · ' + (description || t.emptyWeek)}
          >
            {appointments.map(({ day, name, done }) => (
              <span key={day} aria-current={day === now ? 'date' : undefined}>
                <small>
                  {formatDay(day)} {done && <Check size={16} />}
                </small>
                {name}
              </span>
            ))}
            {!appointments.length && t.emptyWeek}
          </button>
          {!full && completed + thisWeek.length < d.frequency && (
            <small className="week-remaining">
              {thisWeek.length ? t.thisWeek(thisWeek.length) : t.emptyWeek}
            </small>
          )}
          {additional > 0 && <small>{t.extraCount(additional)}</small>}
          {cal.undo && (
            <div className="between" role="status">
              <small>{t.moved}</small>
              <button
                className="text"
                onClick={() => setCalendar({ done: cal.done, pending: cal.undo! })}
              >
                <Undo2 size={16} />
                {t.undo}
              </button>
            </div>
          )}
        </section>
        <section className="workout">
          <div className="panel hero-surface" aria-hidden="true" />
          <div className="workout-body">
            <div className="between">
              <div className="eyebrow">{today ? t.today : trained ? t.finishedToday : t.rest}</div>
              <button className="text" onClick={() => open('shift')}>
                <CalendarRange size={16} />
                {t.shift}
              </button>
            </div>
            {!today && (
              <small className="next-date">
                {t.nextSession} · {formatDay(next, true)}
              </small>
            )}
            <h2>{u.name}</h2>
            <div className="metrics" role="status" aria-atomic="true">
              <span>
                <Clock3 size={15} />
                {u.time}
              </span>
              <span>
                <Layers size={15} />
                {t.sets(total(u))}
              </span>
              <span>{t.sessionCount(u.slots.length)}</span>
              {mode !== 'normal' && <span className="sr-only">{t.modeNotes[mode]}</span>}
            </div>
            {(manual || note?.manual) && <small className="mode-note">{t.scheduleReminder}</small>}
            <div className="mode-box">
              <div className="mode-switch" role="group" aria-label={t.modeLabel}>
                {(['normal', 'low_sleep', 'express'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => setMode(m)}
                  >
                    {m === 'low_sleep' && <Moon size={13} />}
                    {m === 'express' && <Zap size={13} />}
                    {t.modes[m]}
                  </button>
                ))}
              </div>
            </div>
            <div id={listId}>
              {u.slots.slice(0, expanded ? undefined : 3).map((slot, i) => (
                <div className="line" key={slot.slotId}>
                  <span className="index">{i + 1}</span>
                  <span>
                    {describe(d, slot.primaryExerciseId).name}
                    {d.custom[slot.primaryExerciseId] && (
                      <small>{detail(d, slot.primaryExerciseId)}</small>
                    )}
                  </span>
                  <small>{prescription(d, slot)}</small>
                </div>
              ))}
            </div>
            {remaining > 0 && (
              <button
                className="text disclosure"
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() => expand(expanded ? undefined : expansionKey)}
              >
                {expanded ? t.less : t.more(remaining)}
                <ChevronDown size={16} />
              </button>
            )}
            {note && (
              <details className="hint">
                <summary className="between">
                  {note.title}
                  <ChevronDown size={16} />
                </summary>
                <small>
                  {note.body} {note.manual && t.unverified}
                </small>
              </details>
            )}
          </div>
          <div className="start-actions">
            <button className="primary" onClick={() => open('start')}>
              {today && <Play size={16} fill="currentColor" />}
              {today ? t.start : t.inspect}
            </button>
            {!today && !trained && (
              <button className="secondary" onClick={() => open(full ? 'extra' : 'advance')}>
                {full ? t.extra : t.advance}
              </button>
            )}
          </div>
        </section>
      </div>
      <section className="between plan-link">
        <strong>{plan.name}</strong>
        <button className="text" onClick={edit}>
          {t.edit}
        </button>
      </section>
      {s.profile === 5 && (
        <section className="stack">
          <h3>{t.last}</h3>
          <div className="list">
            {latestLogs.map((x) => (
              <div className="row" key={sessionKey(x)}>
                <span>
                  {x.unit}
                  <small>
                    {formatDay(x.day)} · {x.mode ? t.modes[x.mode] : 'Modus unbekannt'}
                    {x.source === 'example' &&
                      ' · ' +
                        (x.entries.find((entry) => entry.first)?.first?.station ?? 'Beispiel')}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="stack">
        <h3>{t.settings}</h3>
        <LookRow settings />
      </section>
    </>
  );
}

export function WeekSheet() {
  const { s, open, go, replace } = useLab();
  const { plan, pending, unit, d, cal } = useSchedule();
  const [days, setDays] = useState<number[]>(plan.days);
  const countMatch = days.length === d.frequency;
  const changed = String(days) !== String(plan.days);
  const note = recovery(days, d.kind);
  function applyWeek() {
    if (!countMatch) return;
    const updated = { ...d, days };
    replace({
      ...s,
      active: updated,
      drafts: { ...s.drafts, [d.kind]: updated },
      calendar: { done: cal.done, pending: [] },
    });
    open(null);
  }
  return (
    <SheetFrame title={t.week}>
      <p>
        {t.weekGoal} · {t.goal(d.frequency)}
      </p>
      <p>
        {t.routine} · {dayText(days) || t.noDays}
      </p>
      <div className="days" role="group" aria-label={t.daysLabel}>
        {weekdays.map((day, i) => (
          <button
            key={day}
            type="button"
            aria-pressed={days.includes(i)}
            onClick={() => setDays(toggle(days, i).sort())}
          >
            {day}
          </button>
        ))}
      </div>
      {!countMatch && <p className="calm-hint">{t.chooseDays(d.frequency, days.length)}</p>}
      {countMatch && note && (
        <div className="calm-hint" role="status">
          <strong>{note.title}</strong>
          <p>
            {note.body} {note.manual && t.unverified}
          </p>
        </div>
      )}
      {countMatch && (
        <div className="list appointments">
          {(changed ? schedule(days, { done: cal.done, pending: [] }, localDay()).pending : pending)
            .slice(0, d.frequency)
            .map((day, i) => (
              <div className="row" key={day}>
                <span>{unit(i).name}</span>
                <small>{formatDay(day)}</small>
              </div>
            ))}
        </div>
      )}
      {changed && cal.undo && <small>{t.resetMoves}</small>}
      {changed ? (
        <button className="primary" disabled={!countMatch} onClick={applyWeek}>
          {note?.manual ? t.accept : t.saveWeek}
        </button>
      ) : (
        <button className="primary" onClick={() => open('shift')}>
          {unit(0).name} · {t.shift}
        </button>
      )}
      <button
        className="secondary"
        onClick={() => {
          open(null);
          go('edit', d.kind);
        }}
      >
        {t.edit}
      </button>
    </SheetFrame>
  );
}

export function ShiftSheet({ advance = false }: { advance?: boolean }) {
  const { open, setCalendar } = useLab();
  const { d, cal, pending, now, unit, next, week, completed } = useSchedule();
  const first =
    completed === d.frequency ? week + 7 : Math.max(now, (cal.done.at(-1) ?? now - 1) + 1);
  const targets = Array.from({ length: 8 }, (_, i) => first + i).filter((n) => n !== next);
  const [choice, choose] = useState<number | undefined>(advance ? now : undefined);
  const target =
    choice && targets.includes(choice) ? choice : (targets.find((n) => n > next) ?? targets[0]);
  const compact = (day: number) =>
    localDate(day).toLocaleDateString(t.dateLocale, { day: 'numeric', month: 'numeric' });
  const shifted = move(pending, target);
  const crossesWeek = monday(target) !== monday(next);
  const overflow = !crossesWeek && shifted.length < pending.length;
  const showWeeks = crossesWeek || overflow;
  const weeks = [
    Math.min(monday(next), monday(target)),
    Math.max(monday(next), monday(target)) + (overflow ? 7 : 0),
  ];
  const affected = shifted.filter((day, i) => day !== pending[i] && day < monday(target) + 7);
  const note = recovery(
    [...cal.done.slice(-1), ...shifted.slice(0, affected.length + 1)],
    d.kind,
    false,
  );
  return (
    <SheetFrame title={t.change}>
      <h3>
        {unit(0).name} · {formatDay(next)}
      </h3>
      <p>{t.changeNote}</p>
      <div className="dates" role="group" aria-label={t.change}>
        {targets.map((day) => (
          <button
            key={day}
            aria-label={formatDay(day, true)}
            aria-pressed={day === target}
            onClick={() => choose(day)}
          >
            <small>{weekdays[(localDate(day).getDay() + 6) % 7]}</small>
            {localDate(day).getDate()}
          </button>
        ))}
      </div>
      <div className="stack impact" aria-live="polite">
        <h3>{showWeeks ? t.afterShift : t.impact}</h3>
        {showWeeks ? (
          <>
            {weeks.map((start) => {
              const inWeek = (day: number) => monday(day) === start;
              const done = cal.done.filter(inWeek);
              const dates = shifted.filter(inWeek);
              return (
                <section key={start} className="list changes">
                  <strong>
                    {t.occupancy(
                      compact(start),
                      Math.min(done.length, d.frequency) + dates.length,
                      d.frequency,
                    )}
                  </strong>
                  {done.length > 0 && (
                    <small>
                      {done.length} · {t.completed}
                    </small>
                  )}
                  {dates.map((day) => (
                    <div className="row" key={day}>
                      <span>{unit(shifted.indexOf(day)).name}</span>
                      <small>{formatDay(day)}</small>
                    </div>
                  ))}
                </section>
              );
            })}
            {target > next && <p>{overflow ? t.overflow : t.nextWeek}</p>}
          </>
        ) : (
          <div className="list changes">
            {affected.map((day, i) => (
              <div key={day} className="row">
                <span>{unit(i).name}</span>
                <small>
                  {compact(pending[i])} → {compact(day)}
                </small>
              </div>
            ))}
          </div>
        )}
        {!showWeeks && affected.length > 1 && <p>{t.later}</p>}
      </div>
      {note && (
        <div className="calm-hint" role="status">
          <strong>{note.title}</strong>
          <p>
            {note.body} {note.manual && t.unverified}
          </p>
        </div>
      )}
      <button
        className="primary"
        onClick={() => {
          setCalendar({ pending: shifted, done: cal.done, undo: pending });
          open(null);
        }}
      >
        {t.confirm}
      </button>
    </SheetFrame>
  );
}

export function StartSheet({ extra = false }: { extra?: boolean }) {
  const { open, setCalendar, mode } = useLab();
  const { d, plan, cal, unit, next, pending, now } = useSchedule();
  const u = applySessionMode(unit(0), mode, plan.level === 'Einstieg');
  const slot = u.slots[0];
  const separate = extra && cal.done.includes(now);
  const date = extra ? now : next;
  const future = date > now;
  return (
    <SheetFrame title={u.name}>
      <div className="eyebrow">
        {t.first(u.slots.length)} · {formatDay(date)}
        {mode !== 'normal' ? ' · ' + t.modes[mode] : ''}
      </div>
      <h2>{describe(d, slot.primaryExerciseId).name}</h2>
      <p>
        {prescription(d, slot)} · {detail(d, slot.primaryExerciseId) ?? t.repeats} ·{' '}
        {t.pause(slot.restSeconds)}
      </p>
      {mode !== 'normal' && <p>{t.modeNotes[mode]}</p>}
      <p>
        {separate
          ? 'Diese zusätzliche Einheit zählt zum Volumen. Dein Wochenziel und dein nächster Plantermin bleiben unverändert.'
          : extra
            ? t.extraNote
            : future
              ? t.future(formatDay(date, true))
              : t.simulation}
      </p>
      <button
        className="primary"
        onClick={() => {
          setCalendar(
            separate
              ? cal
              : { done: [...cal.done, date], pending: extra ? pending : pending.slice(1) },
            { ...capture(date, u, mode, extra, d.custom), separate },
          );
          open(null);
          window.scrollTo(0, 0);
        }}
      >
        {extra ? t.simulateExtra : future ? t.simulateDate(formatDay(date)) : t.done}
      </button>
      <button className="link" onClick={() => open(null)}>
        {t.return}
      </button>
    </SheetFrame>
  );
}
