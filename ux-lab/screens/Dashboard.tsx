import { useMemo, useState, useEffect } from 'react';
import { Award, ChevronDown, ChevronRight, Check } from 'lucide-react';
import { ActivityRing } from '../../src/components/ui/ActivityRing';
import {
  Companion2D,
  InteractiveMascot,
  MILESTONE_META,
  type MascotKind,
  type MascotMood,
  type MilestoneTier,
} from '../components/Mascot';
import { SheetFrame, useLab } from '../components/ui';
import { MuscleAtlas, dayText } from '../components/MuscleAtlas';
import {
  Performance,
  History,
  BodyTrend,
  LiftDetail,
  deltaText,
  shortDate,
} from '../components/ProgressDetails';
import { localDay, schedule } from '../state/calendar';
import {
  consistency,
  history,
  within,
  series,
  spanDays,
  summarize,
  type Period,
  type Trend,
} from '../state/progress';

export function Dashboard() {
  const { s, replace, updateProgress } = useLab();
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const refresh = () => setToday(localDay());
    document.addEventListener('visibilitychange', refresh);
    const id = setInterval(refresh, 30000);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const {
    now,
    completed: completedThisWeek,
    additional,
  } = schedule(s.active?.days ?? [], s.calendar, today);
  const goal = s.active?.frequency ?? 0;
  const [pick, setPick] = useState(false);
  const [past, setPast] = useState(false);
  const [lift, open] = useState<Trend>();
  const period = s.progress?.period ?? 28;
  const logs = useMemo(
    () => history(s.progress ?? {}, s.calendar.done),
    [s.progress, s.calendar.done],
  );
  const recent = within(logs, now, period);
  const daysSpan = spanDays(logs, now, period);
  const summary = summarize(recent);
  const lifts = series(logs, now, period);
  const weekTrack = useMemo(() => consistency(logs, now, goal, 12), [logs, now, goal]);
  const [weeks, showWeeks] = useState(false);
  const currentWeek = weekTrack.buckets.at(-1)!;
  const extras =
    additional +
    logs.filter((r) => r.day >= currentWeek.start && r.day <= now && r.separate).length;
  const previous =
    period !== 'all' && logs[0]?.day <= now - 2 * period + 1
      ? summarize(within(logs, now - period, period))
      : undefined;
  const best =
    lifts.find((row) => row.record && row.delta !== undefined && row.delta > 0) ??
    lifts.find((row) => row.delta !== undefined && row.delta > 0);
  const periodLabel = period === 'all' ? 'Alle' : period + ' Tage';
  const rangeStart = period === 'all' ? (logs[0]?.day ?? now) : now - period + 1;
  const [companionSheet, setCompanionSheet] = useState(false);
  const rawMascot = s.mascot ?? 'light';
  const mascot: MascotKind =
    rawMascot === 'fox' || rawMascot === 'orb' || rawMascot === 'fireflies' ? 'light' : rawMascot;
  const earnedWeeks = Math.max(weekTrack.streak, weekTrack.bestStreak);
  const earnedTier: MilestoneTier =
    earnedWeeks >= 52
      ? 'platinum'
      : earnedWeeks >= 24
        ? 'gold'
        : earnedWeeks >= 12
          ? 'silver'
          : earnedWeeks >= 4
            ? 'bronze'
            : 'base';
  const [previewTier, setPreviewTier] = useState<MilestoneTier | null>(null);
  const activeTier = previewTier ?? earnedTier;
  const mood: MascotMood = completedThisWeek >= goal && goal > 0 ? 'celebrate' : 'ready';
  const setMascot = (next: MascotKind) => replace({ ...s, mascot: next });
  const hasHighlight =
    (goal > 0 && completedThisWeek >= goal) || (!!best?.record && best.last.day === now);
  const messages = useMemo(() => {
    const out: string[] = [];
    if (goal > 0 && completedThisWeek >= goal) out.push('Wochenziel erreicht.');
    if (best?.record && best.last.day === now)
      out.push(`Neuer Rekord: ${best.name.split(' (')[0]}.`);
    if (goal > completedThisWeek) {
      const left = goal - completedThisWeek;
      out.push(
        left === 1
          ? 'Noch eine Einheit bis zum Wochenziel.'
          : 'Noch ' + left + ' Einheiten bis zum Wochenziel.',
      );
    }
    if (!out.length) {
      out.push(
        goal > 0
          ? `${completedThisWeek} von ${goal} Einheiten diese Woche.`
          : `${weekTrack.totalSessions} Einheiten dokumentiert.`,
      );
    }
    return out;
  }, [goal, completedThisWeek, best, now, weekTrack.totalSessions]);
  return (
    <>
      <header className="progress-header">
        <div className="between">
          <h1>Fortschritt</h1>
          <button className="period-button" aria-haspopup="dialog" onClick={() => setPick(true)}>
            {periodLabel} <ChevronDown size={16} />
          </button>
        </div>
        <small>
          {s.progress?.anchor !== undefined ? 'Beispieldaten' : 'Simulation'} ·{' '}
          {shortDate(rangeStart)} – {shortDate(now)} ·{' '}
          <span className="progress-days">{dayText(new Set(recent.map((r) => r.day)).size)}</span>
        </small>
        <div className="plot-pick" role="group" aria-label="Ansicht">
          <button aria-pressed={!past} onClick={() => setPast(false)}>
            Übersicht
          </button>
          <button aria-pressed={past} onClick={() => setPast(true)}>
            Historie
          </button>
        </div>
      </header>
      {past ? (
        <History logs={recent} />
      ) : (
        <>
          <section className="panel week-progress weekly-summary">
            <div className="week-compact">
              <button
                className="week-open dash-kpi"
                data-goal={mood === 'celebrate'}
                aria-haspopup="dialog"
                onClick={() => showWeeks(true)}
              >
                <ActivityRing completed={completedThisWeek} target={goal} size={48} />
                <span>
                  <strong>
                    {mood === 'celebrate' ? 'Ziel erreicht' : 'Wochenziel'}{' '}
                    {extras > 0 && ' · +' + extras + ' extra'}
                  </strong>
                  <small>
                    {weekTrack.streak > 0
                      ? weekTrack.streak +
                        (weekTrack.streak === 1 ? ' Woche in Folge' : ' Wochen Serie')
                      : 'Wochenverlauf'}{' '}
                    <ChevronRight size={14} />
                  </small>
                </span>
              </button>
              {mascot !== 'off' && (
                <InteractiveMascot
                  kind={mascot}
                  mood={mood}
                  tier={earnedTier}
                  highlight={hasHighlight}
                  autoShowOnce={false}
                  messages={messages}
                />
              )}
            </div>
            {best && (
              <button
                className="record-link"
                aria-label={(best.record ? 'Rekord · ' : '') + best.name + ' · ' + deltaText(best)}
                onClick={() => open(best)}
              >
                {best.record && <Award className="best" aria-label="Rekord" size={17} />}
                <span>{best.name.split(' (')[0].replace(/ am Gerät$/, '')}</span>
                <strong className={best.record ? 'best' : 'up'}>{deltaText(best)}</strong>
                <ChevronRight size={16} />
              </button>
            )}
          </section>
          {weeks && (
            <SheetFrame title="Wochenverlauf" onClose={() => showWeeks(false)}>
              <small>
                {weekTrack.totalSessions} Einheiten insgesamt · Längste Serie {weekTrack.bestStreak}{' '}
                Wo.
              </small>
              <div className="list">
                {[...weekTrack.buckets].reverse().map((w) => (
                  <div key={w.start} className="row week-row">
                    <span>
                      {w.current
                        ? 'Diese Woche'
                        : shortDate(w.start) + ' – ' + shortDate(w.start + 6)}
                      <small>
                        {w.missing ? 'Satzdaten unvollständig' : w.sets + ' Sätze'}
                        {w.extra > 0 && ' · +' + w.extra + ' extra'}
                      </small>
                    </span>
                    <span>
                      {w.hit && <Check size={16} />} {w.count}
                      {w.goal ? ' / ' + w.goal : ' Einh.'}
                    </span>
                  </div>
                ))}
              </div>
              {completedThisWeek !== currentWeek.count && (
                <small>
                  Der Ring zeigt deinen aktiven Plan. Im Verlauf bleiben auch Einheiten vor dem
                  Planwechsel erhalten.
                </small>
              )}
              <small>
                Zusatztrainings zählen zum Volumen. Für die Serie zählen nur Wochen mit bekanntem
                Ziel. Die laufende Woche bleibt bis Sonntag offen.
              </small>
              <button
                className="secondary"
                onClick={() => {
                  showWeeks(false);
                  setPreviewTier(null);
                  setCompanionSheet(true);
                }}
              >
                Begleiter anpassen
              </button>
            </SheetFrame>
          )}
          <MuscleAtlas
            previous={previous}
            profile={s.profile}
            summary={summary}
            period={period}
            days={daysSpan}
          />
          <Performance lifts={lifts} open={open} />
          <BodyTrend end={now} period={period} />
        </>
      )}
      {lift && <LiftDetail lift={lift} close={() => open(undefined)} />}
      {pick && (
        <SheetFrame title="Zeitraum" onClose={() => setPick(false)}>
          <p>
            Der Zeitraum gilt für die Auswertungen und die Historie. Das Wochenziel zeigt immer die
            laufende Kalenderwoche.
          </p>
          <div className="list">
            {([7, 28, 90, 'all'] as const satisfies readonly Period[]).map((p) => (
              <button
                key={String(p)}
                className="row"
                aria-pressed={period === p}
                onClick={() => {
                  updateProgress({ period: p });
                  setPick(false);
                }}
              >
                <span>
                  {p === 'all' ? 'Gesamtverlauf (Alle)' : 'Letzte ' + p + ' Tage'}
                  <small>
                    {p === 'all'
                      ? logs.length
                        ? 'Seit ' + shortDate(logs[0].day) + ' · ' + logs.length + ' Einheiten'
                        : 'Alle erfassten Einheiten'
                      : shortDate(now - p + 1) + ' – ' + shortDate(now)}
                  </small>
                </span>
                {period === p && <Check size={18} />}
              </button>
            ))}
          </div>
        </SheetFrame>
      )}
      {/* Companion & Milestone Sheet (clean 2.5D selection, no 3D debug clutter) */}
      {companionSheet && (
        <SheetFrame title="Begleiter" onClose={() => setCompanionSheet(false)}>
          <div className="companion-preview">
            {mascot === 'off' ? (
              <small>
                Begleiter ist ausgeblendet – alle Fortschrittsdaten bleiben unverändert.
              </small>
            ) : (
              <>
                <Companion2D kind={mascot} tier={activeTier} size="preview" active />
                <strong>
                  {mascot === 'stone' ? 'Kiesel' : 'Lichtquelle'} ·{' '}
                  {MILESTONE_META[activeTier].label}
                </strong>
                <small>
                  Aktuell erreicht: {MILESTONE_META[earnedTier].label} ({earnedWeeks}{' '}
                  {earnedWeeks === 1 ? 'Woche' : 'Wochen'} Serie). Passt sich deinem Theme an und
                  leuchtet bei Rekorden oder Meilensteinen stärker auf.
                </small>
              </>
            )}
          </div>

          <h3>Darstellung</h3>
          <div className="choices">
            {(
              [
                ['light', 'Licht'],
                ['stone', 'Kiesel'],
                ['off', 'Aus'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={mascot === id}
                onClick={() => setMascot(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {mascot !== 'off' && (
            <>
              <h3>Stufen-Vorschau</h3>
              <div className="choices">
                {(['base', 'bronze', 'silver', 'gold', 'platinum'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={activeTier === lvl}
                    onClick={() => setPreviewTier(lvl === earnedTier ? null : lvl)}
                  >
                    {MILESTONE_META[lvl].label}
                  </button>
                ))}
              </div>
              <small>
                Tippe auf der Übersicht auf deinen Begleiter für einen kurzen Wochenhinweis.
              </small>
            </>
          )}

          <button type="button" className="primary" onClick={() => setCompanionSheet(false)}>
            Fertig
          </button>
        </SheetFrame>
      )}
    </>
  );
}
