import { LookRow } from './Appearance';
import { copy as t } from '../data/copy';
import { initial, withLooks, type Screen } from '../state/state';
import { profiles } from '../state/scenarios';
import { blank } from '../state/planning';
import { Row, SheetFrame, useLab } from './ui';

export function Control() {
  const { s, replace: reset } = useLab();
  const replace = (state: ReturnType<typeof initial>) => reset(withLooks(s, state));
  function jump(screen: Screen, id: number) {
    const next = initial(id, s.variant);
    if (next.page.screen !== screen) next.trail.push(next.page);
    next.page = { ...next.page, screen };
    replace(next);
  }
  const style = s.style ?? t.styles[0];
  return (
    <SheetFrame title={t.labName}>
      <p>Profil und Direkteinstieg laden jeweils frische Beispieldaten.</p>
      <h3>
        {t.background} · {style}
      </h3>
      <LookRow />
      <h3>Willkommen vergleichen</h3>
      <div className="choices">
        {(['A', 'B'] as const).map((v) => (
          <button
            key={v}
            aria-pressed={s.variant === v}
            onClick={() =>
              replace({
                ...s,
                variant: v,
                page: { screen: 'welcome', kind: 'guided', y: 0 },
                trail: [],
              })
            }
          >
            {v} · {v === 'A' ? 'Klar' : 'Marmor'}
          </button>
        ))}
      </div>
      <h3>Testprofil</h3>
      <div className="list">
        {profiles.map((name, i) => (
          <Row
            key={name}
            title={name}
            info={
              [
                'Leer',
                'Einstieg',
                'Ersatz',
                'Lücke',
                'Sonntag',
                'Standard',
                'Eigener Plan',
                'Pause',
                'Aufbau',
              ][i] + (s.profile === i ? ' ✓' : '')
            }
            onClick={() => replace(initial(i, s.variant))}
          />
        ))}
      </div>
      <h3>Direkteinstieg</h3>
      <div className="list">
        <Row title="Deine Woche" onClick={() => jump('week', 0)} />
        <Row title="Bisheriges Training" info="Lea" onClick={() => jump('past', 1)} />
        <Row title="Ausstattung" info="Sam" onClick={() => jump('gear', 2)} />
        <Row title={t.replacements} info="Sam" onClick={() => jump('replacement', 2)} />
        <Row title="Empfehlung" info="Kim" onClick={() => jump('result', 4)} />
        <Row title="Vorlagen" onClick={() => jump('templates', 0)} />
        <Row title="Training" info="Bestand" onClick={() => jump('home', 5)} />
        <Row title="Fortschritt · Dashboard" info="Neu" onClick={() => jump('dashboard', 5)} />
      </div>
      <h3>Steuerung</h3>
      <p>
        Nach dem Ausblenden oben rechts auf die freie Stelle tippen, um das Labor wieder zu öffnen.
      </p>
      <div className="list">
        <Row
          title={s.hidden ? 'Steuerung einblenden' : 'Steuerung ausblenden'}
          onClick={() => replace({ ...s, hidden: !s.hidden })}
        />
        <Row
          title="Einrichtung zurücksetzen"
          onClick={() =>
            replace({
              ...s,
              drafts: { ...s.drafts, guided: blank() },
              page: { screen: 'week', kind: 'guided', y: 0 },
              trail: [{ screen: 'welcome', kind: 'guided', y: 0 }],
            })
          }
        />
        <Row title="Leer neu starten" onClick={() => replace(initial(0, s.variant))} />
        <Row title="Gesamtes Labor zurücksetzen" onClick={() => reset(initial())} />
        <Row
          title="Labor verlassen"
          onClick={() => replace({ ...s, trail: [], page: { ...s.page, screen: 'exit' } })}
        />
      </div>
    </SheetFrame>
  );
}
