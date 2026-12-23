import { useEffect, useRef, useState } from 'react';
import { ChevronRight, List, PersonStanding, Info } from 'lucide-react';
import { SheetFrame } from './ui';
import { AtlasView } from './AtlasView';
const formatDay = (day: number) =>
  new Date(day * 86400000).toLocaleDateString('de-DE', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
import {
  balance,
  band,
  bins,
  regions,
  type Area,
  type Period,
  type Region,
  type Summary,
} from './data';

export const setText = (n: number) => (n === 1 ? '1 Satz' : n + ' Sätze');
export const dayText = (n: number) => (n === 1 ? '1 Trainingstag' : n + ' Trainingstage');

function AreaDetails({
  row,
  prior,
  close,
  period,
  gap,
}: {
  row: Area;
  prior?: Area;
  close: () => void;
  period: Period;
  gap: boolean;
}) {
  const sources = [...row.direct].reverse();
  return (
    <SheetFrame title={regions[row.id]} onClose={close}>
      <small>
        {period === 'all' ? 'Gesamtverlauf' : 'Letzte ' + period + ' Tage'} · {dayText(row.days)}{' '}
        als Hauptziel
      </small>
      <div className="region-counts">
        <span>
          <strong>{gap && !row.sets ? '–' : setText(row.sets)}</strong> Hauptziel
        </span>
        <span>
          <strong>{gap && !row.involved ? '–' : setText(row.involved)}</strong> Zusätzlich beteiligt
        </span>
      </div>
      {prior && !gap && (
        <p className="period-comparison">
          <strong>
            {row.sets === prior.sets
              ? 'Gleich viele Sätze'
              : setText(Math.abs(row.sets - prior.sets)) +
                (row.sets > prior.sets ? ' mehr' : ' weniger')}
          </strong>
          <small>
            Als Hauptziel in den {period} Tagen davor · {setText(prior.sets)}
          </small>
        </p>
      )}
      {['forearms', 'traps', 'obliques', 'lower_back'].includes(row.id) && (
        <small>
          Für diesen Bereich liegen nur begrenzte Zuordnungen vor. Eine fehlende Zuordnung sagt
          nichts über die tatsächliche Belastung aus.
        </small>
      )}
      <h3>Übungen mit diesem Hauptziel</h3>
      {gap && (
        <p className="calm-hint">Unvollständige Zuordnung. Angezeigt sind nur bekannte Sätze.</p>
      )}
      {sources.length > 0 ? (
        <div className="list region-sources">
          {sources.map(({ day, entry }, i) => (
            <div className="row" key={i}>
              <span>
                {entry.name}
                <small>{formatDay(day)}</small>
              </span>
              <small>{setText(entry.sets)}</small>
            </div>
          ))}
        </div>
      ) : (
        <p>Kein dokumentierter Satz mit diesem Hauptziel.</p>
      )}
      <h3>Zusätzlich beteiligt</h3>
      {row.involved > 0 ? (
        <>
          <p>
            {setText(row.involved)} bei anderen Übungen. Diese Sätze sind bereits beim jeweiligen
            Hauptziel gezählt.
          </p>
          <div className="list region-sources">
            {[...row.indirect].reverse().map(({ day, entry }, i) => (
              <div className="row" key={i}>
                <span>
                  {entry.name}
                  <small>{formatDay(day)}</small>
                </span>
                <small>{setText(entry.sets)}</small>
              </div>
            ))}
          </div>
        </>
      ) : (
        <small>Keine weiteren Beteiligungen hinterlegt.</small>
      )}
    </SheetFrame>
  );
}

const visits = new Map<number | string, number>();
function due(id: number | string) {
  return Date.now() - (visits.get(id) ?? 0) >= 15 * 60 * 1000;
}
export function MuscleAtlas({
  summary,
  previous,
  period,
  profile,
  days,
}: {
  summary: Summary;
  previous?: Summary;
  period: Period;
  profile: number | string;
  days?: number;
}) {
  const [list, setList] = useState(false);
  const [selected, select] = useState<Region | 'info'>();
  const panel = useRef<HTMLElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const [play, setPlay] = useState<'waiting' | 'playing' | 'still'>(() =>
    due(profile) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'waiting'
      : 'still',
  );
  const limits = bins(period, days);
  const split = balance(summary);
  const gaps = summary.unknown > 0 || summary.gaps;
  const close = () => select(undefined);

  // Replay only after a longer absence from this profile’s atlas.
  useEffect(() => {
    const target = plate.current;
    if (!target || !summary.hasData || panel.current?.closest('.sample') || list) {
      setPlay('still');
      return;
    }
    let timer: number | undefined;
    let visible = false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let pending = due(profile) && !reduced.matches;
    const reveal = () => {
      if (document.hidden || !visible || !pending) return;
      pending = false;
      visits.set(profile, Date.now());
      setPlay('playing');
      timer = window.setTimeout(() => setPlay('still'), 1500);
    };
    const visibility = () => {
      if (document.hidden) {
        if (!pending) visits.set(profile, Date.now());
        return;
      }
      pending = due(profile) && !reduced.matches;
      reveal();
    };
    setPlay(pending ? 'waiting' : 'still');
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.3;
        reveal();
      },
      { threshold: 0.3 },
    );
    observer.observe(target);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      if (!pending && !document.hidden) visits.set(profile, Date.now());
      observer.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [profile, summary.hasData, list]);
  return (
    <section ref={panel} className="panel atlas-card">
      <div className="between">
        <h2>Muskelatlas</h2>
        <button
          className="text atlas-switch"
          aria-label={list ? 'Karte' : 'Liste'}
          onClick={() => {
            setList(!list);
          }}
        >
          {list ? <PersonStanding size={16} /> : <List size={16} />}
          {list ? 'Karte' : 'Liste'}
        </button>
      </div>
      <small>
        {summary.hasData
          ? setText(summary.total) + (period === 'all' ? ' gesamt' : ' in ' + period + ' Tagen')
          : gaps
            ? 'Satzdaten unvollständig'
            : 'Noch keine Trainingsdaten'}
      </small>
      {gaps && (
        <p className="dash-note">
          {summary.unknown > 0 && setText(summary.unknown) + ' ohne Zuordnung. '}
          {summary.gaps && 'Für ältere Einheiten fehlen Details.'}
        </p>
      )}
      {list ? (
        <div className="atlas-list">
          {summary.rows.map((row) => (
            <button
              key={row.id}
              className="region-line"
              onClick={() => select(row.id)}
              disabled={!summary.hasData}
            >
              <span>
                {regions[row.id]}
                {row.involved > 0 && (
                  <small>
                    Bei {row.involved === 1 ? 'einem Satz' : row.involved + ' Sätzen'} zusätzlich
                    beteiligt
                  </small>
                )}
              </span>
              {(() => {
                const lvl = band(row.sets, period, days);
                const tierAttr = lvl > 0 ? String(lvl) : row.involved > 0 ? 'sub' : '0';
                return (
                  <span className="region-value" data-tier={tierAttr}>
                    <i
                      style={{
                        background:
                          lvl > 0
                            ? 'var(--atlas-' + lvl + ')'
                            : row.involved > 0
                              ? 'var(--atlas-sub)'
                              : 'var(--atlas-0)',
                      }}
                    />
                    {!summary.hasData || (!row.sets && gaps) ? '–' : row.sets}
                  </span>
                );
              })()}
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      ) : (
        <>
          <div ref={plate} className="atlas-plate" data-reveal={play}>
            <AtlasView
              phase={play}
              summary={summary}
              period={period}
              days={days}
              select={(id) => summary.hasData && select(id)}
            />
          </div>
          {summary.hasData && (
            <div className="atlas-key" aria-label="Heatmap nach Sätzen als Hauptziel">
              <small>Arbeitssätze als Hauptziel</small>
              <div className="atlas-heatbar" aria-hidden="true" />
              <div className="atlas-key-ticks">
                {[0, ...limits].map((n, i) => (
                  <span key={n} data-tier={i}>
                    <i style={{ background: 'var(--atlas-' + i + ')' }} />
                    {i === 0 ? (gaps ? '–' : '0') : i === 4 ? n + '+' : n + '–' + (limits[i] - 1)}
                  </span>
                ))}
              </div>
              <small className="secondary-key">
                <i /> Nur mitbeteiligt · separat gezählt
              </small>
            </div>
          )}
          {summary.hasData && (split.pushPull > 0 || split.upperLower > 0) && (
            <details className="distribution">
              <summary>
                Trainingsverteilung <ChevronRight size={16} />
              </summary>
              <div className="balance-capsule" aria-label="Trainingsbalance nach direkten Sätzen">
                {split.pushPull > 0 && (
                  <div className="balance-row">
                    <div className="balance-labels">
                      <span>
                        Drücken <strong>{split.pushPct} %</strong>
                      </span>
                      <span>
                        Ziehen <strong>{split.pullPct} %</strong>
                      </span>
                    </div>
                    <div className="balance-track" aria-hidden="true">
                      <i style={{ width: split.pushPct + '%' }} />
                    </div>
                  </div>
                )}
                {split.upperLower > 0 && (
                  <div className="balance-row">
                    <div className="balance-labels">
                      <span>
                        Oberkörper <strong>{split.upperPct} %</strong>
                      </span>
                      <span>
                        Unterkörper <strong>{split.lowerPct} %</strong>
                      </span>
                    </div>
                    <div className="balance-track" aria-hidden="true">
                      <i style={{ width: split.upperPct + '%' }} />
                    </div>
                  </div>
                )}
                <small>
                  Nach Hauptmuskel, ohne Rumpf.{' '}
                  {split.pushPull > 0 && setText(split.pushPull) + ' für Druck- und Zugmuskeln. '}
                  {setText(split.upperLower)} für Ober- und Unterkörper. Keine Zielvorgabe.
                </small>
              </div>
            </details>
          )}
          {!summary.hasData && (
            <p className="dash-note">
              Nach deiner ersten Einheit mit Satzdaten leuchten die trainierten Bereiche auf.
            </p>
          )}
        </>
      )}
      <button className="atlas-help text" onClick={() => select('info')}>
        <Info size={15} />
        So zählen die Sätze
      </button>
      {!list && summary.hasData && (
        <small className="atlas-tip">Tippe auf eine Muskelgruppe für Details.</small>
      )}
      {selected === 'info' ? (
        <SheetFrame title="So zählt der Atlas" onClose={close}>
          <p>
            Jeder zugeordnete Satz im Trainingsprotokoll zählt einmal für den Hauptmuskel. Bei
            einseitigen Übungen zählt ein protokolliertes Seitenpaar als ein Satz.
          </p>
          <p>
            Beim Brustdrücken ist zum Beispiel der Trizeps mitbeteiligt. Diese Sätze stehen separat
            in den Details zum Trizeps.
          </p>
          <p>
            Alle Bereiche teilen dieselbe Heatmap-Skala für{' '}
            {period === 'all' ? 'den Gesamtverlauf' : period + ' Tage'} – von kühlem Steingrau über
            Glutrot und Orange bis Weißgold. Je heller und wärmer ein Bereich leuchtet, desto mehr
            direkte Arbeitssätze wurden dort erfasst. Bereiche mit 0 Hauptzielsätzen, die bei
            anderen Übungen mitarbeiten, schimmern nur ganz zart. Die Skala ist kein festes
            Trainingsziel und sagt nichts über Wachstum oder Erholung aus.
          </p>
          <p>
            Steingrau kennzeichnet Bereiche ohne erfasste Aktivität sowie Körperteile außerhalb der
            18 Gruppen. Bei Datenlücken ist die Summe unvollständig.
          </p>
        </SheetFrame>
      ) : (
        selected && (
          <AreaDetails
            prior={
              previous?.hasData && !previous.gaps && !previous.unknown
                ? previous.rows.find((r) => r.id === selected)
                : undefined
            }
            row={summary.rows.find((r) => r.id === selected)!}
            period={period}
            close={close}
            gap={gaps}
          />
        )
      )}
    </section>
  );
}
