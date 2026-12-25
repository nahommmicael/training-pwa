import { useEffect, useRef, useState } from 'react';
import { ChevronRight, List, PersonStanding, Info } from 'lucide-react';
import { SheetFrame } from './ui';
import { AtlasView } from './AtlasView';
const formatDay = (day: number, lang: 'de' | 'en' = 'de') =>
  new Date(day * 86400000).toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
import {
  balance,
  band,
  bins,
  recoveryBand,
  regions,
  type Area,
  type Period,
  type Region,
  type Summary,
} from './data';

const regionsEn: Record<Region, string> = {
  chest: 'Chest',
  lats: 'Lats',
  upper_back: 'Upper Back',
  traps: 'Traps & Neck',
  lower_back: 'Lower Back',
  front_delts: 'Front Delts',
  side_delts: 'Side Delts',
  rear_delts: 'Rear Delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  calves: 'Calves',
};

const regionName = (id: Region, lang: 'de' | 'en') => (lang === 'en' ? regionsEn[id] : regions[id]);

export const setText = (n: number, lang: 'de' | 'en' = 'de') =>
  lang === 'en' ? (n === 1 ? '1 set' : `${n} sets`) : n === 1 ? '1 Satz' : `${n} Sätze`;
export const dayText = (n: number, lang: 'de' | 'en' = 'de') =>
  lang === 'en'
    ? n === 1
      ? '1 training day'
      : `${n} training days`
    : n === 1
      ? '1 Trainingstag'
      : `${n} Trainingstage`;

function AreaDetails({
  row,
  prior,
  close,
  period,
  days,
  gap,
  lang,
  formatExerciseName,
}: {
  row: Area;
  prior?: Area;
  close: () => void;
  period: Period;
  days?: number;
  gap: boolean;
  lang: 'de' | 'en';
  formatExerciseName: (name: string) => string;
}) {
  const isEn = lang === 'en';
  const [showLog, setShowLog] = useState(false);
  const sources = [...row.direct].reverse();
  const span = Math.max(7, period === 'all' ? (days ?? 28) : period);
  const effSets = row.effectiveSets ?? Math.round((row.sets + row.involved * 0.5) * 10) / 10;
  const setsPerWeek = Math.round((effSets / (span / 7)) * 10) / 10;

  // Group direct exercises so the user sees a clean, scannable breakdown instead of endless scrolling
  const groupedDirect = (() => {
    const map = new Map<string, { name: string; sets: number; sessions: number; lastDay: number }>();
    for (const { day, entry } of sources) {
      const displayName = formatExerciseName(entry.name);
      const existing = map.get(displayName);
      if (existing) {
        existing.sets += entry.sets;
        existing.sessions += 1;
        existing.lastDay = Math.max(existing.lastDay, day);
      } else {
        map.set(displayName, { name: displayName, sets: entry.sets, sessions: 1, lastDay: day });
      }
    }
    return [...map.values()].sort((a, b) => b.sets - a.sets);
  })();

  const maxExSets = Math.max(1, groupedDirect[0]?.sets ?? 1);
  const delta = prior && !gap ? row.sets - prior.sets : null;

  return (
    <SheetFrame title={regionName(row.id, lang)} onClose={close}>
      <small>
        {period === 'all'
          ? isEn
            ? 'All time'
            : 'Gesamtverlauf'
          : isEn
            ? `Last ${period} days`
            : `Letzte ${period} Tage`}{' '}
        · {dayText(row.days, lang)} {isEn ? 'as primary target' : 'als Hauptziel'}
      </small>

      <div className="region-counts">
        <span>
          <strong>
            {gap && !row.sets
              ? '–'
              : row.involved > 0
                ? `${effSets.toLocaleString(isEn ? 'en-US' : 'de-DE')} ${isEn ? 'eff.' : 'eff.'}`
                : setText(row.sets, lang)}
          </strong>
          {effSets > 0
            ? isEn
              ? `${row.sets} direct · ~${setsPerWeek} / wk`
              : `${row.sets} direkt · ~${setsPerWeek.toLocaleString('de-DE')} / Wo.`
            : isEn
              ? 'Primary'
              : 'Hauptziel'}
        </span>
        <span>
          <strong>
            {gap && !row.involved
              ? '–'
              : delta !== null
                ? `${delta > 0 ? '+' : ''}${delta}`
                : setText(row.involved, lang)}
          </strong>
          {delta !== null
            ? isEn
              ? `vs. prior ${period}d (${prior!.sets})`
              : `zu den ${period} T. davor (${prior!.sets})`
            : isEn
              ? 'Secondary (×0.5)'
              : 'Mitbeteiligt (×0,5)'}
        </span>
      </div>

      {['forearms', 'traps', 'obliques', 'lower_back'].includes(row.id) && (
        <small>
          {isEn
            ? 'Limited exercise mappings exist for this area. Fewer logged sets do not mean zero load.'
            : 'Für diesen Bereich liegen nur begrenzte Zuordnungen vor. Eine fehlende Zuordnung sagt nichts über die tatsächliche Belastung aus.'}
        </small>
      )}

      <h3>{isEn ? 'Top exercises' : 'Übungs-Aufteilung'}</h3>
      {gap && (
        <p className="calm-hint">
          {isEn
            ? 'Incomplete mapping. Only known sets are shown.'
            : 'Unvollständige Zuordnung. Angezeigt sind nur bekannte Sätze.'}
        </p>
      )}
      {groupedDirect.length > 0 ? (
        <div className="list region-sources">
          {groupedDirect.map((item) => {
            const pct = Math.max(8, Math.round((item.sets / maxExSets) * 100));
            return (
              <div
                className="row"
                key={item.name}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontWeight: 600, minWidth: 0 }}>{item.name}</span>
                  <small style={{ whiteSpace: 'nowrap', opacity: 0.9 }}>
                    {setText(item.sets, lang)} · {item.sessions}×
                  </small>
                </div>
                <div
                  style={{
                    height: 4,
                    borderRadius: 99,
                    background: 'rgba(255,255,255,0.08)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      borderRadius: 99,
                      background: 'var(--action, #7eb2e8)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p>
          {isEn
            ? 'No logged sets with this primary target yet.'
            : 'Kein dokumentierter Satz mit diesem Hauptziel.'}
        </p>
      )}

      {sources.length > groupedDirect.length && (
        <button
          type="button"
          className="text"
          style={{ marginTop: 4 }}
          onClick={() => setShowLog((v) => !v)}
        >
          {showLog
            ? isEn
              ? 'Hide individual entries'
              : 'Einzeleinträge ausblenden'
            : isEn
              ? `Show all ${sources.length} entries`
              : `Alle ${sources.length} Einzeleinträge anzeigen`}
        </button>
      )}

      {showLog && sources.length > 0 && (
        <div className="list region-sources">
          {sources.map(({ day, entry }, i) => (
            <div className="row" key={i}>
              <span>
                {formatExerciseName(entry.name)}
                <small>{formatDay(day, lang)}</small>
              </span>
              <small>{setText(entry.sets, lang)}</small>
            </div>
          ))}
        </div>
      )}

      {row.involved > 0 && (
        <>
          <h3>{isEn ? 'Secondary involvement' : 'Zusätzlich beteiligt'}</h3>
          <p>
            {isEn
              ? `${setText(row.involved, lang)} from other exercises (counted under their primary muscle).`
              : `${setText(row.involved, lang)} bei anderen Übungen. Diese Sätze sind bereits beim jeweiligen Hauptziel gezählt.`}
          </p>
        </>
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
  lang = 'de',
  formatExerciseName = (name) => name,
  mode = 'volume',
  readiness,
  prestigeTier = 0,
  prestigeLabel,
  prestigeWaveKey = 0,
}: {
  summary: Summary;
  previous?: Summary;
  period: Period;
  profile: number | string;
  days?: number;
  lang?: 'de' | 'en';
  formatExerciseName?: (name: string) => string;
  mode?: 'volume' | 'recovery';
  readiness?: Record<Region, { readiness: number; lastLoadHours: number | null }>;
  prestigeTier?: number;
  prestigeLabel?: string;
  prestigeWaveKey?: number;
}) {
  const isEn = lang === 'en';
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
    <section ref={panel} className="panel apple-surface atlas-card" data-mode={mode}>
      <div className="between">
        <h2>{isEn ? 'Muscle Atlas' : 'Muskelatlas'}</h2>
        <button
          className="text atlas-switch"
          aria-label={list ? (isEn ? 'Body' : 'Karte') : isEn ? 'List' : 'Liste'}
          onClick={() => {
            setList(!list);
          }}
        >
          {list ? <PersonStanding size={16} /> : <List size={16} />}
          {list ? (isEn ? 'Body' : 'Karte') : isEn ? 'List' : 'Liste'}
        </button>
      </div>
      <small>
        {summary.hasData
          ? isEn
            ? `${summary.total} ${summary.total === 1 ? 'set' : 'sets'}` +
              (period === 'all' ? ' total' : ` in ${period} days`)
            : setText(summary.total) + (period === 'all' ? ' gesamt' : ' in ' + period + ' Tagen')
          : gaps
            ? isEn
              ? 'Incomplete set data'
              : 'Satzdaten unvollständig'
            : isEn
              ? 'No workout data yet'
              : 'Noch keine Trainingsdaten'}
        {prestigeTier >= 1 && (
          <span
            style={{
              marginLeft: 8,
              padding: '2px 8px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: '0.01em',
              background:
                prestigeTier >= 4
                  ? 'rgba(242, 196, 92, 0.14)'
                  : prestigeTier >= 3
                    ? 'rgba(214, 162, 115, 0.14)'
                    : 'rgba(255, 255, 255, 0.08)',
              color:
                prestigeTier >= 4
                  ? '#f2cb72'
                  : prestigeTier >= 3
                    ? '#d9ae84'
                    : 'rgba(255, 255, 255, 0.82)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
            }}
          >
            {prestigeLabel ??
              (isEn
                ? ['Basalt', 'Sculpture · Quartz', 'Sculpture · Silver', 'Sculpture · Bronze', 'Sculpture · Kintsugi'][
                    Math.min(4, Math.max(0, Math.round(prestigeTier)))
                  ]
                : ['Basalt', 'Skulptur · Quarz', 'Skulptur · Silber', 'Skulptur · Bronze', 'Skulptur · Kintsugi'][
                    Math.min(4, Math.max(0, Math.round(prestigeTier)))
                  ])}
          </span>
        )}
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
                {regionName(row.id, lang)}
                {row.involved > 0 && (
                  <small>
                    {isEn
                      ? `Secondary in ${setText(row.involved, lang)}`
                      : `Bei ${row.involved === 1 ? 'einem Satz' : row.involved + ' Sätzen'} zusätzlich beteiligt`}
                  </small>
                )}
              </span>
              {(() => {
                const lvl = mode === 'recovery' ? recoveryBand(readiness?.[row.id]?.readiness ?? 100) : band(row.sets, period, days);
                const tierAttr = lvl > 0 ? String(lvl) : mode === 'recovery' && lvl >= 0 ? '0' : row.involved > 0 ? 'sub' : '0';
                const bg =
                  mode === 'recovery'
                    ? 'var(--rec-' + lvl + ')'
                    : lvl > 0
                      ? 'var(--atlas-' + lvl + ')'
                      : row.involved > 0
                        ? 'var(--atlas-sub)'
                        : 'var(--atlas-0)';
                return (
                  <span className="region-value" data-tier={tierAttr}>
                    <i style={{ background: bg }} />
                    {!summary.hasData || (!row.sets && gaps) ? '–' : mode === 'recovery' ? Math.round(readiness?.[row.id]?.readiness ?? 100) + ' %' : row.sets}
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
              mode={mode}
              readiness={readiness}
              prestigeTier={prestigeTier}
              prestigeWaveKey={prestigeWaveKey}
              select={(id) => (mode === 'recovery' || summary.hasData) && select(id)}
            />
          </div>
          {summary.hasData && (
            <div className="atlas-key" aria-label={mode === 'recovery' ? 'Erholungsgrad' : 'Heatmap nach Sätzen als Hauptziel'}>
              <small>
                {mode === 'recovery'
                  ? isEn
                    ? 'Readiness (0–100 % recovered)'
                    : 'Erholung (0–100 % frisch)'
                  : 'Arbeitssätze als Hauptziel'}
              </small>
              <div className="atlas-heatbar" aria-hidden="true" />
              <div className="atlas-key-ticks">
                {[0, ...limits].map((n, i) => (
                  <span key={n} data-tier={i}>
                    <i
                      style={{
                        background:
                          mode === 'recovery' ? 'var(--rec-' + i + ')' : 'var(--atlas-' + i + ')',
                      }}
                    />
                    {mode === 'recovery'
                      ? ['Belegt', 'Müde', 'Regenerierend', 'Bereit', 'Frisch'][i]
                      : i === 0
                        ? gaps
                          ? '–'
                          : '0'
                        : i === 4
                          ? n + '+'
                          : n + '–' + (limits[i] - 1)}
                  </span>
                ))}
              </div>
              {mode !== 'recovery' && (
                <small className="secondary-key">
                  <i /> Nur mitbeteiligt · separat gezählt
                </small>
              )}
            </div>
          )}
          {summary.hasData && (split.pushPull > 0 || split.upperLower > 0) && (
            <details className="distribution">
              <summary>
                {isEn ? 'Training balance' : 'Trainingsverteilung'} <ChevronRight size={16} />
              </summary>
              <div className="balance-capsule" aria-label={isEn ? 'Training balance' : 'Trainingsbalance nach direkten Sätzen'}>
                {split.pushPull > 0 && (
                  <div className="balance-row">
                    <div className="balance-labels">
                      <span>
                        {isEn ? 'Push' : 'Drücken'} <strong>{split.pushPct} %</strong>
                      </span>
                      <span>
                        {isEn ? 'Pull' : 'Ziehen'} <strong>{split.pullPct} %</strong>
                      </span>
                    </div>
                    <div className="balance-track" aria-hidden="true">
                      <i style={{ flexGrow: split.pushPct, flexBasis: 0 }} />
                      <i style={{ flexGrow: split.pullPct, flexBasis: 0 }} />
                    </div>
                  </div>
                )}
                {split.upperLower > 0 && (
                  <div className="balance-row">
                    <div className="balance-labels">
                      <span>
                        {isEn ? 'Upper' : 'Oberkörper'} <strong>{split.upperPct} %</strong>
                      </span>
                      <span>
                        {isEn ? 'Lower' : 'Unterkörper'} <strong>{split.lowerPct} %</strong>
                      </span>
                    </div>
                    <div className="balance-track" aria-hidden="true">
                      <i style={{ flexGrow: split.upperPct, flexBasis: 0 }} />
                      <i style={{ flexGrow: split.lowerPct, flexBasis: 0 }} />
                    </div>
                  </div>
                )}
                <small>
                  {isEn
                    ? `Primary muscle only, excluding core. ${split.pushPull > 0 ? `${setText(split.pushPull, lang)} push/pull. ` : ''}${setText(split.upperLower, lang)} upper/lower.`
                    : `Nach Hauptmuskel, ohne Rumpf. ${split.pushPull > 0 ? `${setText(split.pushPull)} für Druck- und Zugmuskeln. ` : ''}${setText(split.upperLower)} für Ober- und Unterkörper. Keine Zielvorgabe.`}
                </small>
              </div>
            </details>
          )}
          {!summary.hasData && (
            <p className="dash-note">
              {mode === 'recovery'
                ? isEn
                  ? 'All muscles are fresh — after your first workout the atlas tracks your recovery.'
                  : 'Alle Muskeln sind frisch — nach deiner ersten Einheit zeigt der Atlas deine Erholung.'
                : isEn
                  ? 'Trained muscle groups will light up after your first logged workout.'
                  : 'Nach deiner ersten Einheit mit Satzdaten leuchten die trainierten Bereiche auf.'}
            </p>
          )}
        </>
      )}
      <button className="atlas-help text" onClick={() => select('info')}>
        <Info size={15} />
        {isEn ? 'How sets are counted' : 'So zählen die Sätze'}
      </button>
      {!list && summary.hasData && (
        <small className="atlas-tip">
          {isEn
            ? 'Tap any muscle group for details.'
            : 'Tippe auf eine Muskelgruppe für Details.'}
        </small>
      )}
      {selected === 'info' ? (
        <SheetFrame title={isEn ? 'How the atlas counts' : 'So zählt der Atlas'} onClose={close}>
          <p>
            {isEn
              ? 'Each logged working set counts once toward its primary muscle. For unilateral exercises, a logged left+right pair counts as one set.'
              : 'Jeder zugeordnete Satz im Trainingsprotokoll zählt einmal für den Hauptmuskel. Bei einseitigen Übungen zählt ein protokolliertes Seitenpaar als ein Satz.'}
          </p>
          <p>
            {isEn
              ? 'Secondary muscles (like triceps during chest presses) are credited as 0.5 fractional sets in effective weekly volume — matching recent hypertrophy meta-analyses (Pelland et al., 2025).'
              : 'Mitbeteiligte Muskeln (z. B. Trizeps beim Brustdrücken) fließen im effektiven Wochenvolumen als 0,5-Fractional-Sätze ein – entsprechend aktueller Hypertrophie-Metaanalysen (Pelland et al., 2025).'}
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
            days={days}
            close={close}
            gap={gaps}
            lang={lang}
            formatExerciseName={formatExerciseName}
          />
        )
      )}
    </section>
  );
}
