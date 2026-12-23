import { useState } from 'react';
import {
  Award,
  ChevronRight,
  Download,
  EyeOff,
  Eye,
  Minus,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { SheetFrame, useLab } from './ui';
import { copy as t } from '../data/copy';
import { formatDay, localDate, localDay } from '../state/calendar';
import {
  est1RM,
  exportCsv,
  nextCue,
  saveRecord,
  removeRecord,
  sessionKey,
  weightSummary,
  type Session,
  type Trend,
  type Period,
  type Point,
} from '../state/progress';
import { setText } from './MuscleAtlas';

export const num = (n: number) => n.toLocaleString(t.dateLocale, { maximumFractionDigits: 2 });
const raw = (p: Point) => num(p.kg) + ' kg × ' + p.reps;
export const shortDate = (day: number) =>
  localDate(day).toLocaleDateString(t.dateLocale, { day: 'numeric', month: 'numeric' });
export function deltaText(lift: Trend) {
  if (lift.delta === undefined) return lift.points.length === 1 ? '1 Wert' : 'Offen';
  if (!lift.delta) return 'Gleich';
  return (lift.delta > 0 ? '+' : '') + num(lift.delta) + (lift.metric === 'kg' ? ' kg' : ' Wdh.');
}

function Plot({ points, metric }: { points: Point[]; metric: 'kg' | 'reps' | 'e1rm' }) {
  const read = (p: Point) => (metric === 'e1rm' ? est1RM(p.kg, p.reps) : p[metric]);
  const values = points.map(read);
  const low = Math.min(...values),
    high = Math.max(...values);
  const gap = metric === 'reps' ? 1 : 2.5;
  const min = low === high ? Math.max(0, low - gap) : low;
  const max = low === high ? high + gap : high;
  const ticks = [
    ...new Set([max, metric === 'reps' ? Math.round((max + min) / 2) : (max + min) / 2, min]),
  ];
  const topY = 14;
  const botY = 104;
  const leftX = 40;
  const rightX = 328;
  const y = (n: number) => topY + ((botY - topY) * (max - n)) / Math.max(0.001, max - min);
  const span = Math.max(1, points.at(-1)!.day - points[0].day);
  const x = (day: number) => leftX + ((rightX - leftX) * (day - points[0].day)) / span;
  const line = points.map((p) => `${x(p.day).toFixed(1)},${y(read(p)).toFixed(1)}`).join(' ');
  const gradId = `lift-grad-${metric}`;
  return (
    <svg className="progress-plot" viewBox="0 0 340 128" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--action)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--action)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((n) => (
        <g key={n}>
          <text x={leftX - 7} y={y(n) + 3.5} textAnchor="end">
            {num(n)}
          </text>
          <path
            d={`M${leftX} ${y(n).toFixed(1)}H${rightX}`}
            stroke="var(--line)"
            strokeWidth="0.75"
            strokeDasharray="2 3"
            opacity="0.65"
          />
        </g>
      ))}
      <polygon points={`${leftX},${botY} ${line} ${rightX},${botY}`} fill={`url(#${gradId})`} />
      <polyline
        points={line}
        fill="none"
        stroke="var(--action)"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.map((p, i) => {
        const isLast = i === points.length - 1;
        const cx = x(p.day);
        const cy = y(read(p));
        return (
          <g key={i}>
            {isLast && <circle cx={cx} cy={cy} r="6.5" fill="var(--action)" opacity="0.16" />}
            <circle
              cx={cx}
              cy={cy}
              r={isLast ? 3.2 : 2.4}
              fill="var(--solid)"
              stroke="var(--action)"
              strokeWidth="1.7"
            />
            {(i === 0 ||
              isLast ||
              (points.length <= 5 &&
                cx - x(points[i - 1].day) > 54 &&
                x(points[i + 1].day) - cx > 54)) && (
              <text x={cx} y="122" textAnchor={i === 0 ? 'start' : isLast ? 'end' : 'middle'}>
                {shortDate(p.day)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function LiftDetail({ lift, close }: { lift: Trend; close: () => void }) {
  const [metric, setMetric] = useState<'kg' | 'reps' | 'e1rm'>(lift.metric ?? 'e1rm');
  return (
    <SheetFrame title={lift.name} onClose={close}>
      <small>
        {lift.last.station} · Übung {lift.position} · {t.modes[lift.mode]} · {lift.rest} s Pause
      </small>
      <h3>
        {lift.prev && raw(lift.prev) + ' → '}
        {raw(lift.last)}
      </h3>
      {lift.record && (
        <strong className="progress-best">
          <Award size={17} />{' '}
          {lift.record === 'kg'
            ? 'Lastrekord bei gleicher Wiederholungszahl'
            : 'Wiederholungsrekord bei gleicher Last'}
        </strong>
      )}
      <div className="next-cue" data-status={lift.status}>
        <Sparkles size={15} />
        <span>{nextCue(lift)}</span>
      </div>
      {lift.points.length > 1 ? (
        <div className="graph-card">
          <div className="plot-pick" role="group" aria-label="Messwert">
            <button aria-pressed={metric === 'reps'} onClick={() => setMetric('reps')}>
              Wdh.
            </button>
            <button aria-pressed={metric === 'kg'} onClick={() => setMetric('kg')}>
              Last (kg)
            </button>
            <button aria-pressed={metric === 'e1rm'} onClick={() => setMetric('e1rm')}>
              Gesch. 1RM
            </button>
          </div>
          <Plot points={lift.points} metric={metric} />
          {metric === 'e1rm' && (
            <small className="plot-footnote">
              Epley-Schätzwert zur Orientierung bei Last-/Wdh.-Wechsel.
            </small>
          )}
        </div>
      ) : (
        <p className="calm-hint">
          Ein Wert im Zeitraum. Für eine Kurve brauchst du zwei vergleichbare Einheiten.
        </p>
      )}
      {lift.prev && !lift.metric && (
        <p>Last und Wiederholungen haben sich verändert. Die Richtung bleibt offen.</p>
      )}
      {lift.sustained && lift.points.length >= 6 && (
        <p>
          Bei gleicher Last lagen mindestens zwei der letzten drei Sätze über dem mittleren
          Wiederholungswert der drei davor.
        </p>
      )}
      <small>
        Erster Arbeitssatz am selben Gerät. Rekorde vergleichen alle früheren passenden ersten
        Sätze, auch außerhalb des gewählten Zeitraums.
      </small>
      <div className="list">
        {[...lift.points].reverse().map((p, i) => (
          <div className="row" key={i}>
            <span>{formatDay(p.day)}</span>
            <strong>{raw(p)}</strong>
          </div>
        ))}
      </div>
      <button className="primary" onClick={close}>
        Fertig
      </button>
    </SheetFrame>
  );
}

export function Performance({ lifts, open }: { lifts: Trend[]; open: (lift: Trend) => void }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded || lifts.length <= 3 ? lifts : lifts.slice(0, 3);
  return (
    <section className="panel data-panel">
      <h2>Kraftentwicklung</h2>
      <small>Erster Arbeitssatz je Übung</small>
      {!lifts.length && (
        <p className="dash-note">
          Noch kein erster Satz mit Gewicht. Unter „Historie“ kannst du die Werte einer Einheit
          ergänzen.
        </p>
      )}
      {visible.map((lift) => (
        <button key={lift.key} className="lift-line" onClick={() => open(lift)}>
          <span>
            {lift.name}
            {lifts.some((other) => other !== lift && other.name === lift.name) && (
              <small>
                {lift.last.station} · Übung {lift.position} · {t.modes[lift.mode]}
              </small>
            )}
            <small>
              {lift.prev ? raw(lift.prev) + ' → ' : ''}
              {raw(lift.last)}
            </small>
          </span>
          <span
            className={
              'lift-delta ' +
              (lift.record
                ? 'best'
                : lift.status === 'plateau'
                  ? 'plateau'
                  : lift.delta && lift.delta > 0
                    ? 'up'
                    : lift.delta && lift.delta < 0
                      ? 'down'
                      : '')
            }
          >
            {lift.record ? (
              <Award size={15} aria-label="Rekord" />
            ) : lift.status === 'plateau' ? (
              <Minus size={14} aria-hidden="true" />
            ) : lift.delta && lift.delta > 0 ? (
              <TrendingUp size={15} />
            ) : null}
            {lift.status === 'plateau' ? lift.stallCount + '× gleich' : deltaText(lift)}
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      {lifts.length > 3 && (
        <button type="button" className="text lifts-toggle" onClick={() => setExpanded((e) => !e)}>
          {expanded ? 'Weniger anzeigen' : `Alle ${lifts.length} Übungen anzeigen`}
        </button>
      )}
    </section>
  );
}

function EditRecord({ log, close }: { log: Session; close: () => void }) {
  const { s, updateProgress, replace } = useLab();
  const [confirm, ask] = useState(false);
  const onCalendar =
    log.source !== 'example' &&
    !log.separate &&
    s.calendar.done.includes(log.day) &&
    !(s.progress?.records ?? []).some(
      (r) => !r.separate && r.day === log.day && sessionKey(r) !== sessionKey(log),
    );
  function remove() {
    replace({
      ...s,
      progress: removeRecord(s.progress ?? {}, log),
      calendar: onCalendar
        ? { done: s.calendar.done.filter((d) => d !== log.day), pending: [] }
        : s.calendar,
    });
    close();
  }
  const [edit, editing] = useState(false);
  const [draft, setDraft] = useState(() =>
    log.entries.map((e) => ({
      sets: String(e.sets),
      kg: e.first ? num(e.first.kg) : '',
      reps: String(e.first?.reps ?? ''),
      station: e.first?.station ?? '',
    })),
  );
  const update = (i: number, key: keyof (typeof draft)[number], value: string) =>
    setDraft(draft.map((d, j) => (j === i ? { ...d, [key]: value } : d)));
  const integer = (n: string) => /^[1-9]\d{0,2}$/.test(n);
  const valid = draft.every(
    (d, i) =>
      integer(d.sets) &&
      ((!log.entries[i].first && !d.kg && !d.reps && !d.station.trim()) ||
        (/^\d{1,3}([.,]\d{1,2})?$/.test(d.kg) &&
          Number(d.kg.replace(',', '.')) > 0 &&
          integer(d.reps) &&
          d.station.trim().length > 0)),
  );
  function save() {
    if (!valid) return;
    const entries = log.entries.map((e, i) => ({
      ...e,
      sets: Number(draft[i].sets),
      first: draft[i].kg
        ? {
            station: draft[i].station.trim(),
            kg: Number(draft[i].kg.replace(',', '.')),
            reps: Number(draft[i].reps),
          }
        : undefined,
    }));
    updateProgress(saveRecord(s.progress ?? {}, { ...log, entries }));
    close();
  }
  return (
    <SheetFrame title={log.unit} onClose={close}>
      <small>
        {formatDay(log.day, true)} · {log.mode ? t.modes[log.mode] : 'Modus unbekannt'}
      </small>
      {edit && (
        <p>
          Ergänze bei Bedarf Gewicht, Wiederholungen und Gerät für den ersten Arbeitssatz. Verwende
          für vergleichbare Einheiten denselben Gerätenamen.
        </p>
      )}
      {!log.entries.length ? (
        <p>Keine Satzdaten für diesen Abschluss vorhanden.</p>
      ) : (
        <>
          <div className="list">
            {log.entries.map((entry, i) => (
              <div className="entry-detail" key={i}>
                <strong>{entry.name}</strong>
                {edit ? (
                  <div className="entry-controls">
                    <label>
                      Sätze
                      <input
                        value={draft[i].sets}
                        inputMode="numeric"
                        onChange={(event) => update(i, 'sets', event.target.value)}
                      />
                    </label>
                    <label>
                      kg
                      <input
                        value={draft[i].kg}
                        inputMode="decimal"
                        onChange={(event) => update(i, 'kg', event.target.value)}
                      />
                    </label>
                    <label>
                      Wdh.
                      <input
                        value={draft[i].reps}
                        inputMode="numeric"
                        onChange={(event) => update(i, 'reps', event.target.value)}
                      />
                    </label>
                    {(draft[i].kg || draft[i].reps || draft[i].station) && (
                      <label className="station-input">
                        Gerät oder Variante
                        <input
                          maxLength={70}
                          value={draft[i].station}
                          placeholder="z. B. Kabelzug 2"
                          onChange={(event) => update(i, 'station', event.target.value)}
                        />
                      </label>
                    )}
                  </div>
                ) : (
                  <small>
                    {setText(entry.sets)}
                    {entry.first &&
                      ' · Erster Satz ' + num(entry.first.kg) + ' kg × ' + entry.first.reps}
                  </small>
                )}
              </div>
            ))}
          </div>
          {edit && !valid && (
            <p role="alert">
              Für den ersten Satz sind kg, Wdh. und Gerät zusammen nötig. Gib positive Werte und
              ganze Satz- und Wiederholungszahlen ein.
            </p>
          )}
          {confirm ? null : edit ? (
            <>
              <button className="primary" disabled={!valid} onClick={save}>
                Korrektur speichern
              </button>
              <button className="link" onClick={close}>
                Abbrechen
              </button>
            </>
          ) : (
            <button className="secondary" onClick={() => editing(true)}>
              Einheit korrigieren
            </button>
          )}
        </>
      )}
      {!edit &&
        (confirm ? (
          <div className="stack" role="group" aria-label="Löschen bestätigen">
            <p>
              Diese Einheit und ihre Sätze dauerhaft löschen?
              {onCalendar && ' Die nächsten Plantermine werden neu berechnet.'}
            </p>
            <button className="secondary delete-log" onClick={remove}>
              Endgültig löschen
            </button>
            <button className="link" onClick={() => ask(false)}>
              Abbrechen
            </button>
          </div>
        ) : (
          <button className="link delete-log" onClick={() => ask(true)}>
            Einheit löschen
          </button>
        ))}
    </SheetFrame>
  );
}

export function History({ logs }: { logs: Session[] }) {
  const { s, open } = useLab();
  const [selected, select] = useState<Session>();
  const [exported, setExported] = useState(false);
  function downloadCsv() {
    const csv = exportCsv(logs, (day) => formatDay(day));
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'training-verlauf.csv';
    a.click();
    URL.revokeObjectURL(url);
    setExported(true);
    window.setTimeout(() => setExported(false), 2400);
  }
  return (
    <section className="panel data-panel">
      <div className="between">
        <h2>Einheiten</h2>
        {logs.length > 0 && (
          <button className="text" onClick={downloadCsv} aria-label="Verlauf als CSV exportieren">
            <Download size={15} />
            {exported ? 'Exportiert' : 'CSV'}
          </button>
        )}
      </div>
      <small>
        {logs.length
          ? 'Tippe auf einen Eintrag für Details und Korrekturen.'
          : 'Keine Einheiten in diesem Zeitraum.'}
      </small>
      {(s.calendar.done.at(-1) ?? -Infinity) >= localDay() && (
        <button className="text add-log" onClick={() => open('extra')}>
          Zusatztraining simulieren
        </button>
      )}
      {[...logs].reverse().map((log) => (
        <button className="lift-line" key={sessionKey(log)} onClick={() => select(log)}>
          <span>
            {log.unit}
            <small>
              {formatDay(log.day)} · {log.mode ? t.modes[log.mode] : 'Modus unbekannt'}
            </small>
            <small>
              {log.source === 'example' ? 'Beispiel' : 'Simulation'}
              {log.extra ? ' · Zusatztraining' : ''}
            </small>
          </span>
          <span>
            {log.entries.length ? setText(log.entries.reduce((n, e) => n + e.sets, 0)) : '–'}
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      {selected && <EditRecord log={selected} close={() => select(undefined)} />}
    </section>
  );
}

type BodyPoint = { day: number; value: number; trend?: number };

function BodyPlot({ points, unit }: { points: BodyPoint[]; unit: 'kg' | 'cm' }) {
  const showRawDots = points[0].trend !== undefined && points.length <= 35;
  const allVals = showRawDots
    ? points.flatMap((p) => [p.value, p.trend!])
    : points.map((p) => p.trend ?? p.value);
  const low = Math.min(...allVals);
  const high = Math.max(...allVals);
  const pad = unit === 'kg' ? 0.3 : 0.4;
  const min = Math.floor((low - pad) * 2) / 2;
  const max = Math.ceil((high + pad) * 2) / 2;
  const spanY = Math.max(0.5, max - min);
  const ticks = [max, Math.round(((max + min) / 2) * 10) / 10, min];
  const topY = 14;
  const botY = 104;
  const leftX = 40;
  const rightX = 328;
  const y = (n: number) => topY + ((botY - topY) * (max - n)) / spanY;
  const spanX = Math.max(1, points.at(-1)!.day - points[0].day);
  const x = (day: number) => leftX + ((rightX - leftX) * (day - points[0].day)) / spanX;
  const line = points
    .map((p) => `${x(p.day).toFixed(1)},${y(p.trend ?? p.value).toFixed(1)}`)
    .join(' ');
  const midIdx = Math.floor((points.length - 1) / 2);
  const fmt = (n: number) =>
    n.toLocaleString(t.dateLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const gradId = `body-grad-${unit}`;
  const last = points.at(-1)!;
  return (
    <svg className="progress-plot" viewBox="0 0 340 128" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--action)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--action)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((n) => (
        <g key={n}>
          <text x={leftX - 7} y={y(n) + 3.5} textAnchor="end">
            {fmt(n)}
          </text>
          <path
            d={`M${leftX} ${y(n).toFixed(1)}H${rightX}`}
            stroke="var(--line)"
            strokeWidth="0.75"
            strokeDasharray="2 3"
            opacity="0.65"
          />
        </g>
      ))}
      <polygon points={`${leftX},${botY} ${line} ${rightX},${botY}`} fill={`url(#${gradId})`} />
      {showRawDots &&
        points.map((p) => (
          <circle
            key={'raw-' + p.day}
            cx={x(p.day)}
            cy={y(p.value)}
            r="1.4"
            fill="var(--secondary)"
            opacity="0.35"
          />
        ))}
      <polyline
        points={line}
        fill="none"
        stroke="var(--action)"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.length <= 14 &&
        points
          .slice(0, -1)
          .map((p) => (
            <circle
              key={p.day}
              cx={x(p.day)}
              cy={y(p.trend ?? p.value)}
              r="2.2"
              fill="var(--solid)"
              stroke="var(--action)"
              strokeWidth="1.5"
            />
          ))}
      <circle
        cx={x(last.day)}
        cy={y(last.trend ?? last.value)}
        r="6.5"
        fill="var(--action)"
        opacity="0.16"
      />
      <circle
        cx={x(last.day)}
        cy={y(last.trend ?? last.value)}
        r="3.2"
        fill="var(--solid)"
        stroke="var(--action)"
        strokeWidth="1.8"
      />
      <text x={leftX} y="122" textAnchor="start">
        {shortDate(points[0].day)}
      </text>
      {points.length > 2 && (
        <text x={x(points[midIdx].day)} y="122" textAnchor="middle">
          {shortDate(points[midIdx].day)}
        </text>
      )}
      <text x={rightX} y="122" textAnchor="end">
        {shortDate(last.day)}
      </text>
    </svg>
  );
}

function BodyDetail({
  initialTab,
  values,
  period,
  close,
}: {
  initialTab: 'weight' | 'waist';
  values: { day: number; kg: number; waist: number | null }[];
  period: Period;
  close: () => void;
}) {
  const [tab, setTab] = useState<'weight' | 'waist'>(initialTab);
  const fmt = (n: number) =>
    n.toLocaleString(t.dateLocale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const weightPoints: BodyPoint[] = values.map((v, i) => {
    const slice = values.slice(Math.max(0, i - 6), i + 1);
    const avg = weightSummary(slice).mean!;
    return { day: v.day, value: v.kg, trend: avg };
  });
  const waistPoints: BodyPoint[] = values
    .filter((v): v is { day: number; kg: number; waist: number } => v.waist !== null)
    .map((v) => ({ day: v.day, value: v.waist }));
  const activePoints = tab === 'weight' ? weightPoints : waistPoints;
  const unit = tab === 'weight' ? 'kg' : 'cm';
  const latest = activePoints.at(-1);
  const first = activePoints[0];
  const delta =
    tab === 'weight'
      ? weightSummary(values).delta
      : latest && first && activePoints.length > 1
        ? Math.round((latest.value - first.value) * 10) / 10
        : undefined;

  return (
    <SheetFrame title="Körperwerte" onClose={close}>
      <small>
        {period === 'all' ? 'Gesamtverlauf' : `Letzte ${period} Tage`} ·{' '}
        {activePoints.length === 1 ? '1 Messung' : `${activePoints.length} Messungen`}
      </small>
      <div className="plot-pick" role="group" aria-label="Messwert">
        <button aria-pressed={tab === 'weight'} onClick={() => setTab('weight')}>
          Gewicht (kg)
        </button>
        <button aria-pressed={tab === 'waist'} onClick={() => setTab('waist')}>
          Bauchumfang (cm)
        </button>
      </div>
      {latest && (
        <div className="body-detail-summary">
          <h3>
            {fmt(latest.trend ?? latest.value)} {unit}
          </h3>
          {delta !== undefined && (
            <small>
              {delta > 0 ? `+${fmt(delta)}` : fmt(delta)} {unit}{' '}
              {tab === 'weight' ? 'zum ersten 7-Tage-Ø' : 'seit ' + shortDate(first.day)}
            </small>
          )}
        </div>
      )}
      {activePoints.length > 1 ? (
        <div className="graph-card">
          <BodyPlot points={activePoints} unit={unit} />
          {tab === 'weight' && (
            <small className="plot-footnote">
              {activePoints.length <= 35
                ? 'Linie: gleitender 7-Tage-Durchschnitt · Punkte: Einzelmessungen.'
                : 'Gleitender 7-Tage-Durchschnitt (glättet tägliche Schwankungen).'}
            </small>
          )}
        </div>
      ) : (
        <p className="calm-hint">
          Für eine Kurve brauchst du mindestens zwei Messungen im Zeitraum.
        </p>
      )}
      {activePoints.length > 0 && (
        <div className="list">
          {[...activePoints]
            .reverse()
            .slice(0, 14)
            .map((p) => (
              <div className="row" key={p.day}>
                <span>{formatDay(p.day)}</span>
                <strong>
                  {fmt(p.value)} {unit}
                </strong>
              </div>
            ))}
        </div>
      )}
      <button type="button" className="primary" onClick={close}>
        Fertig
      </button>
    </SheetFrame>
  );
}

export function BodyTrend({ end, period }: { end: number; period: Period }) {
  const { s, updateProgress } = useLab();
  const { hideBody, anchor } = s.progress ?? {};
  const [detail, setDetail] = useState<'weight' | 'waist' | null>(null);
  // Dated sample check-ins exist only for the existing member.
  const values =
    anchor === undefined
      ? []
      : Array.from({ length: 100 }, (_, i) => ({
          day: anchor - 99 + i,
          kg: 81.8 - i * 0.02 + Math.sin(i) * 0.27,
          waist: i % 7 === 1 ? 86 - Math.floor(i / 7) * 0.18 : null,
        })).filter((v) => (period === 'all' ? v.day <= end : v.day > end - period && v.day <= end));
  const weight = weightSummary(values);
  const waist = values.filter((v) => v.waist !== null);
  function spark(values: number[]) {
    if (values.length < 2) return null;
    const lo = Math.min(...values),
      range = Math.max(0.4, Math.max(...values) - lo);
    const points = values
      .map((n, i) => [(100 * i) / (values.length - 1), 24 - ((n - lo) / range) * 20].join(','))
      .join(' ');
    return (
      <svg className="body-spark" viewBox="0 0 100 28" aria-hidden="true">
        <polyline
          points={points}
          fill="none"
          stroke="var(--action)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  const formatted = (n: number) =>
    n.toLocaleString(t.dateLocale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const diff = (a: number, b: number) => {
    const n = Math.round((a - b) * 10) / 10;
    return (
      <span className="body-delta">
        {n > 0 ? '↗ +' : n < 0 ? '↘ ' : '→ '}
        {formatted(n || 0)}
      </span>
    );
  };
  return (
    <section className="panel data-panel">
      <div className="between">
        <h2>Körperwerte</h2>
        <button
          className="text"
          aria-label={hideBody ? 'Körperwerte einblenden' : 'Körperwerte ausblenden'}
          aria-expanded={!hideBody}
          onClick={() => updateProgress({ hideBody: !hideBody })}
        >
          {hideBody ? <Eye size={16} /> : <EyeOff size={16} />}
          {hideBody ? 'Anzeigen' : 'Ausblenden'}
        </button>
      </div>
      {hideBody ? (
        <small>Ausgeblendet</small>
      ) : values.length ? (
        <>
          <small>Beispielmessungen bis {formatDay(values.at(-1)!.day)} · Tippe für Verlauf</small>
          <div className="checkins">
            <button type="button" className="checkin-card" onClick={() => setDetail('weight')}>
              <span className="checkin-head">
                <small>Gewicht · Ø {weight.count} T.</small>
                <ChevronRight size={14} />
              </span>
              <strong>{formatted(weight.mean!)} kg</strong>
              {spark(
                values.map((_, i) => weightSummary(values.slice(Math.max(0, i - 6), i + 1)).mean!),
              )}
              {weight.delta !== undefined && (
                <small>{diff(weight.delta, 0)} kg zum ersten 7-Tage-Ø</small>
              )}
            </button>
            <button type="button" className="checkin-card" onClick={() => setDetail('waist')}>
              <span className="checkin-head">
                <small>Bauchumfang</small>
                <ChevronRight size={14} />
              </span>
              <strong>{waist.length ? formatted(waist.at(-1)!.waist!) + ' cm' : '–'}</strong>
              {spark(waist.map((row) => row.waist!))}
              {waist.length > 1 && (
                <small>
                  {diff(waist.at(-1)!.waist!, waist[0].waist!)} cm seit {shortDate(waist[0].day)}
                </small>
              )}
            </button>
          </div>
        </>
      ) : (
        <small>Keine Messungen im Zeitraum.</small>
      )}
      {detail && (
        <BodyDetail
          initialTab={detail}
          values={values}
          period={period}
          close={() => setDetail(null)}
        />
      )}
    </section>
  );
}
