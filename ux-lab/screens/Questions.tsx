import { copy as t } from '../data/copy';
import { recovery } from '../state/calendar';
import { ExtraKit } from './Personal';
import { Choices, Days, OtherPaths, Row, useLab } from '../components/ui';
import { dayText, examples, template } from '../data/catalog';
import { gear, required } from '../data/equipment';
import {
  bodyForms,
  evaluate,
  goals,
  guidedTemplate,
  minutes,
  places,
  practice,
  weekProblem,
  type Draft,
} from '../state/planning';
import { EquipmentList } from './Equipment';

export function Frequency() {
  const { d, patch } = useLab();
  const free = d.kind === 'free';
  return (
    <>
      <h3>Wie oft pro Woche?</h3>
      <Choices
        label="Häufigkeit"
        items={free ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6]}
        value={d.frequency}
        format={(n) => (n === 6 && !free ? '6+' : String(n))}
        set={(frequency) => patch({ frequency })}
      />
    </>
  );
}
export function RecoveryNote() {
  const { d } = useLab();
  const free = d.kind === 'guided' && (d.place === places[1] || d.studio === 'Nein');
  if (d.kind === 'guided' && !free && ![2, 3, 4].includes(d.frequency)) return null;
  const note = recovery(d.days, free ? 'free' : d.kind);
  return note && d.days.length >= 2 ? (
    <div className="calm-hint" role="status">
      <strong>{note.title}</strong>
      <p>
        {note.body} {note.manual && t.unverified}
      </p>
    </div>
  ) : null;
}
export function Dates() {
  const { d, patch } = useLab();
  const proposed = examples[d.frequency - 1];
  return (
    <section className="stack" id="dates">
      <h3>Trainingstage {d.kind === 'guided' && <small>Optional</small>}</h3>
      <Days />
      <RecoveryNote />
      {d.days.length > 0 && d.frequency > 0 && d.days.length !== d.frequency && (
        <p className="notice">
          Du hast {d.days.length} von {d.frequency} Tagen gewählt. Passe die Auswahl oder die
          Häufigkeit an.
        </p>
      )}
      {proposed && !d.days.length && (
        <button className="secondary" onClick={() => patch({ days: [...proposed] })}>
          {dayText(proposed)} übernehmen
        </button>
      )}
    </section>
  );
}
export function Questions() {
  const { s, d, patch, go, back, freePlan } = useLab();
  const step = ['week', 'past', 'gear'].indexOf(s.page.screen);
  const correction = ['summary', 'result', 'edit', 'replacement'].includes(
    s.trail.at(-1)?.screen ?? '',
  );
  const issue = weekProblem(d);
  const home = d.place === places[1] || d.studio === 'Nein';
  const replace = step === 2 && evaluate(d).conflicts.some((c) => !c.unknown);
  const unsupported =
    d.place === places[1] ||
    d.studio === 'Nein' ||
    (d.frequency > 0 && ![2, 3, 4].includes(d.frequency)) ||
    d.duration === 30;
  const disabled = step === 0 ? !!issue : step === 1 ? !d.experience : false;
  return (
    <>
      <h1>{['Deine Woche', 'Dein bisheriges Training', 'Deine Ausstattung'][step]}</h1>
      {step === 0 && (
        <>
          <p>{t.weekIntro}</p>
          <section id="place" className="stack">
            <h3>Wo trainierst du?</h3>
            <Choices
              items={places}
              label="Trainingsort"
              value={d.place}
              set={(place) => patch({ place })}
            />
            {d.place === places[2] && (
              <>
                <h3>Kannst du alle geplanten Einheiten im Studio machen?</h3>
                <Choices
                  items={['Ja', 'Nein']}
                  label="Alle Termine im Studio"
                  value={d.studio}
                  set={(studio) => patch({ studio })}
                />
              </>
            )}
          </section>
          <section id="frequency" className="stack">
            <Frequency />
          </section>
          <section id="duration" className="stack">
            <h3>Minuten pro Einheit</h3>
            <Choices
              items={minutes}
              label="Minuten"
              value={d.duration}
              set={(duration) => patch({ duration })}
              format={(n) => (n === 90 ? '90+' : String(n))}
            />
          </section>
          <Dates />
          {home ? (
            <>
              <p className="notice">{t.homeNote}</p>
              <ExtraKit />
            </>
          ) : (
            (unsupported || d.days.length > 0) && issue && <p className="notice">{issue}</p>
          )}
        </>
      )}
      {step === 1 && (
        <>
          <section id="experience" className="stack">
            <h3>Wie hast du zuletzt trainiert?</h3>
            <Choices
              vertical
              label="Erfahrung"
              items={practice}
              value={d.experience}
              set={(experience) => patch({ experience })}
            />
          </section>
          <section id="goal" className="stack">
            <h3>Dein Ziel</h3>
            <Choices
              vertical
              label="Trainingsziel"
              items={goals}
              value={d.goal}
              set={(goal) => patch({ goal })}
            />
          </section>
          <section id="bodyform" className="stack">
            <h3>
              Körperform in 3D <small>Optional</small>
            </h3>
            <Choices
              label="Körperform"
              items={[...bodyForms]}
              value={d.bodyForm ?? 'Neutral'}
              set={(bodyForm) => patch({ bodyForm: bodyForm as Draft['bodyForm'] })}
            />
            <small>
              Beeinflusst nur die Darstellung im Muskelatlas – jeder Plan bleibt frei wählbar.
            </small>
          </section>
        </>
      )}
      {step === 2 && <EquipmentList />}
      <button
        className="primary"
        disabled={!home && disabled}
        onClick={() =>
          home
            ? freePlan()
            : replace
              ? go('replacement')
              : correction
                ? back()
                : go(step === 0 ? 'past' : step === 1 ? 'gear' : 'summary')
        }
      >
        {home
          ? t.freePath
          : replace
            ? t.replacements
            : correction
              ? 'Fertig'
              : step === 2
                ? t.check
                : t.next}
      </button>
      {!home && <OtherPaths />}
    </>
  );
}
export function Summary() {
  const { d, go, patch } = useLab();
  const { conflicts } = evaluate(d);
  const problem = weekProblem(d);
  const devices = required(template(guidedTemplate(d.frequency, d.goal))).filter((k) =>
    Object.hasOwn(gear, k),
  );
  const open = devices.filter((key) => !d.available[key] || d.available[key] === 'Unsicher');
  const edit = (field: string) => () => go('week', 'guided', field);
  const proposed = examples[d.frequency - 1];
  return (
    <>
      <h1>Deine Angaben</h1>
      <p>Tippe auf eine Angabe, um sie zu ändern.</p>
      <div className="list">
        <Row title="Trainingsort" info={d.place || 'Offen'} onClick={edit('place')} />
        <Row
          title="Pro Woche"
          info={d.frequency === 6 ? '6+' : d.frequency ? d.frequency + '×' : 'Offen'}
          onClick={edit('frequency')}
        />
        <Row title="Tage" info={dayText(d.days) || 'Offen'} onClick={edit('dates')} />
        <Row
          title="Dauer"
          info={d.duration ? d.duration + (d.duration === 90 ? '+' : '') + ' Min.' : 'Offen'}
          onClick={edit('duration')}
        />
        <Row
          title="Erfahrung"
          info={
            ['Einstieg', 'Nach Pause', 'Regelmäßig', 'Unsicher'][practice.indexOf(d.experience)] ??
            'Offen'
          }
          onClick={() => go('past', 'guided', 'experience')}
        />
        <Row title="Ziel" info={d.goal} onClick={() => go('past', 'guided', 'goal')} />
        {!problem && (
          <Row
            title="Ausstattung"
            info={
              open.length
                ? open.length + ' offen'
                : conflicts.length
                  ? 'Anpassung nötig'
                  : devices.length + ' Geräte geprüft'
            }
            onClick={() => go('gear')}
          />
        )}
      </div>
      {!problem && !d.days.length && (
        <button className="secondary" onClick={() => patch({ days: [...proposed] })}>
          Vorschlag bestätigen · {dayText(proposed)}
        </button>
      )}
      {problem ? (
        <p className="notice">{problem}</p>
      ) : !d.experience ? (
        <p className="notice">Wähle unter „Erfahrung“, wie du zuletzt trainiert hast.</p>
      ) : open.length > 0 ? (
        <p className="notice">Noch offen · {open.map((k) => gear[k][0]).join(', ')}</p>
      ) : (
        conflicts.length > 0 && (
          <p className="notice">
            Im nächsten Schritt prüfen wir, für welche Übungen es Alternativen gibt.
          </p>
        )
      )}
      <button
        className="primary"
        disabled={!!problem || !d.days.length || !d.experience || !!open.length}
        onClick={() => go(conflicts.length ? 'replacement' : 'result')}
      >
        {conflicts.length ? t.replacements : 'Trainingsplan finden'}
      </button>
      <OtherPaths />
    </>
  );
}
