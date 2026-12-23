import { copy as t } from '../data/copy';
import { describe, detail, prescription } from '../data/personal';
import { ExtraKit } from './Personal';
import { useState } from 'react';
import { Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { OtherPaths, Row, SheetFrame, toggle, useLab } from '../components/ui';
import { LookRow } from '../components/Appearance';
import { calendarForPlan } from '../state/state';
import { formatDay, localDay, upcoming } from '../state/calendar';
import {
  catalog,
  exercise,
  splitGear,
  template,
  templates,
  total,
  type Plan,
  type Template,
  type Unit,
} from '../data/catalog';
import { focus, gear, machine, required } from '../data/equipment';
import { evaluate, practice } from '../state/planning';
import { Dates, Frequency, RecoveryNote } from './Questions';

function equipment(plan: Plan) {
  return plan.level === 'Standard'
    ? splitGear
    : required(plan)
        .map((k) => gear[k]?.[0] ?? catalog.get(k)?.name ?? k)
        .join(', ');
}
export function Templates() {
  const { go } = useLab();
  return (
    <>
      <h1>Vorlagen</h1>
      <p>Wähle einen Plan als Ausgangspunkt. Deine Änderungen gelten nur für deine Kopie.</p>
      {(Object.keys(templates) as Template[]).map((kind) => {
        const plan = template(kind);
        return (
          <section className="panel stack" key={kind}>
            <div className="eyebrow">
              {plan.level} · {plan.days.length} Tage · ca.{' '}
              {kind === 'split' ? '45–85 Min.' : plan.units[0].time}
            </div>
            <h2>{plan.name}</h2>
            <p>{templates[kind][1]}</p>
            <strong>{plan.units.map((u) => u.name).join(' · ')}</strong>
            <small>{equipment(plan)}</small>
            <button className="secondary" onClick={() => go('result', kind)}>
              Vorlage ansehen
            </button>
          </section>
        );
      })}
      <button className="link" onClick={() => go('edit', 'free')}>
        Eigenen Plan erstellen
      </button>
    </>
  );
}

function PlanDates({ plan }: { plan: Plan }) {
  const { s, d } = useLab();
  const { pending, unit } = upcoming(plan, calendarForPlan(s, d), localDay());
  if (!pending.length) return null;
  return (
    <section className="stack">
      <h3>{t.appointments}</h3>
      <div className="list appointments">
        {pending.slice(0, plan.days.length).map((day, i) => (
          <div key={day} className="row">
            <span>{unit(i).name}</span>
            <small>{formatDay(day)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

export function UnitDetails({ unit, editable = false }: { unit: Unit; editable?: boolean }) {
  const { d, open } = useLab();
  const conflicts = editable || d.kind === 'guided' ? evaluate(d).conflicts : [];
  return (
    <details>
      <summary className="row">
        <span>
          {unit.name}
          <small>
            {total(unit)} Sätze · {unit.time}
          </small>
        </span>
        <ChevronDown size={18} />
      </summary>
      <div className="details">
        <small>
          {[...new Set(unit.slots.map((slot) => describe(d, slot.primaryExerciseId).muscle))].join(
            ' · ',
          )}
        </small>
        {unit.slots.map((slot, i) => (
          <div className="line" key={slot.slotId}>
            <span className="index">{i + 1}</span>
            <div>
              {conflicts.some((c) => c.key === slot.slotId) && (
                <small className="warn">Noch offen</small>
              )}
              {describe(d, slot.primaryExerciseId).name}
              <small>
                {prescription(d, slot)} · {detail(d, slot.primaryExerciseId) ?? t.repeats} ·{' '}
                {t.pause(slot.restSeconds)}
              </small>
              {slot.supersetWithNext && <small>Supersatz mit der nächsten Übung</small>}
              {d.kind === 'split' && slot.alternativeExerciseIds.length > 0 && (
                <small>
                  Alternativen ·{' '}
                  {slot.alternativeExerciseIds.map((id) => exercise(id).name).join(', ')}
                </small>
              )}
              {editable && d.kind === 'split' && slot.slotId === 'tb_6' && (
                <button className="text" onClick={() => open('face')}>
                  {t.switch}
                </button>
              )}
              {editable && d.kind === 'guided' && (
                <button className="text" onClick={() => open({ slot: slot.slotId })}>
                  Alternative wählen
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
function Adjustments() {
  const { d, go, open, patch } = useLab();
  const { changes, conflicts, fallback } = evaluate(d);
  return (
    <>
      {fallback && (
        <div className="panel stack">
          <h3>Basis statt Aufbau</h3>
          <p>
            Für Aufbau brauchst du bis zu {d.frequency === 2 ? 55 : 50} Minuten. Mit der Basis
            schaffst du alle fünf Übungen in geschätzt 25–45 Minuten.
          </p>
          <button
            className="secondary"
            aria-pressed={d.basis}
            onClick={() => patch({ basis: !d.basis })}
          >
            {d.basis ? 'Basis bestätigt ✓' : 'Basis verwenden'}
          </button>
        </div>
      )}
      {conflicts.length > 0 && (
        <section className="stack">
          <h2>
            {conflicts.every((c) => c.options.length && !c.unknown)
              ? 'Ersatz prüfen'
              : conflicts.length === 1
                ? 'Für deinen Plan fehlt noch eine Übung.'
                : 'Diese Übungen sind noch offen.'}
          </h2>
          {conflicts.map((c) => (
            <div key={c.key} className="notice stack">
              <strong>
                {c.key} · {exercise(c.id).name}
              </strong>
              {c.unknown ? (
                <p>Die Ausstattung ist noch unklar.</p>
              ) : c.options.length ? (
                <>
                  <p>Diese Übung fällt aus. Prüfe den Ersatz für diesen Platz.</p>
                  <button className="secondary" onClick={() => open({ slot: c.key })}>
                    Alternative prüfen · {gear[machine(c.options[0])][0]}
                  </button>
                </>
              ) : (
                <p>
                  {c.id === 'lat_machine'
                    ? 'Für den vertikalen Zug fehlt eine geeignete Latzugmaschine oder ein Kabelzug mit passendem Griff. Rudern deckt diese Bewegung nicht ab.'
                    : 'Für diese Bewegung ist keine passende Ausführung verfügbar.'}
                </p>
              )}
            </div>
          ))}
          <button className="secondary" onClick={() => go('gear')}>
            Ausstattung überprüfen
          </button>
        </section>
      )}
      {changes.length > 0 && (
        <section className="stack">
          <h3>Deine Anpassungen</h3>
          {changes.map((c) => (
            <div key={c.key}>
              <strong>
                {c.key.toUpperCase().replace('_', '')} · {exercise(c.to).name}
              </strong>
              <small>
                Statt {exercise(c.from).name}. {focus[c.to]}
              </small>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export function Result() {
  const { d, go, apply } = useLab();
  const { plan, issue, ready, conflicts, caution, recommended } = evaluate(d);
  const guided = d.kind === 'guided';
  const unit = plan.units[0];
  const free = d.kind === 'free';
  return (
    <>
      <div className="hero">
        <div className="eyebrow">
          {guided
            ? recommended
              ? 'Deine Empfehlung'
              : t.manual
            : free
              ? 'Vorschau'
              : 'Deine Vorlage'}{' '}
          · {plan.level}
        </div>
        <h1>{plan.name || 'Unbenannter Plan'}</h1>
        <p>
          {plan.days.length}× pro Woche · {d.kind === 'split' ? 'ca. 45–85 Min.' : unit.time}
        </p>
      </div>
      {issue && <p className="notice">{issue}</p>}
      <Adjustments />
      {conflicts.length > 0 && (
        <>
          <button className="link" onClick={() => go('summary')}>
            Angaben ändern
          </button>
          <OtherPaths />
        </>
      )}
      <PlanDates plan={plan} />
      <RecoveryNote />
      {guided && !issue && !caution && (
        <p>
          {d.experience === practice[2]
            ? plan.level === 'Aufbau'
              ? 'Du trainierst regelmäßig und hast Zeit für zusätzliche Sätze zum Muskelaufbau.'
              : 'Du trainierst regelmäßig. Mit zwei Sätzen pro Übung verteilst du das Training auf deine Studiotage.'
            : 'Du beginnst mit weniger Sätzen und hast Zeit, die Geräte und dein Arbeitsgewicht kennenzulernen.'}{' '}
          Pro Einheit sind es {total(unit)} Arbeitssätze.
        </p>
      )}
      <section className="stack">
        <h3>{conflicts.length ? 'Einheiten mit offenen Plätzen' : 'Trainingseinheiten'}</h3>
        <div className="list">
          {plan.units.map((u) => (
            <UnitDetails key={u.code} unit={u} />
          ))}
        </div>
        <small>
          {[
            ...new Set(
              plan.units.flatMap((u) =>
                u.slots.map((s) => describe(d, s.primaryExerciseId).muscle),
              ),
            ),
          ].join(' · ')}
        </small>
      </section>
      {!free && (
        <section className="stack">
          <h3>Ausstattung</h3>
          <p>{equipment(plan)}</p>
        </section>
      )}
      <LookRow />
      <button className="primary" disabled={!ready} onClick={() => apply(!!caution?.manual)}>
        {caution?.manual ? t.accept : 'Plan übernehmen'}
      </button>
      <button className="secondary" onClick={() => go('edit')}>
        Plan anpassen
      </button>
      {guided && !conflicts.length && (
        <button className="link" onClick={() => go('summary')}>
          Angaben ändern
        </button>
      )}
      <button className="link" onClick={() => go('templates')}>
        Andere Pläne ansehen
      </button>
    </>
  );
}

export function Editor() {
  const { d, patch, go, open } = useLab();
  const { plan, issue } = evaluate(d);
  const free = d.kind === 'free';
  function name(key: string, label: string, value: string) {
    return (
      <label>
        {label}
        <input
          type="text"
          value={value}
          onChange={(e) => patch({ names: { ...d.names, [key]: e.target.value } })}
        />
      </label>
    );
  }
  return (
    <>
      <h1>{free ? 'Eigener Plan' : 'Plan anpassen'}</h1>
      {name('plan', 'Planname', plan.name)}
      {free && <Frequency />}
      {d.kind === 'guided' ? (
        <div className="list">
          <Row title="Trainingsangaben ändern" onClick={() => go('summary')} />
        </div>
      ) : (
        <Dates />
      )}
      {plan.units.map((u) => (
        <section className="stack" key={u.code}>
          {name(u.code, free ? 'Name der ersten Einheit' : 'Einheit ' + u.code, u.name)}
          {!free && (
            <div className="list">
              <UnitDetails unit={u} editable />
            </div>
          )}
        </section>
      ))}
      {free ? (
        <>
          <details className="panel kit-details">
            <summary className="row">
              {t.equipment} · {d.kit.length}
              <ChevronDown size={18} />
            </summary>
            <ExtraKit />
          </details>
          <p>{t.planInfo}</p>
          <div className="list">
            {d.exercises.map((id) => (
              <button
                className="row"
                key={id}
                aria-label={describe(d, id).name + ' entfernen'}
                onClick={() => patch({ exercises: toggle(d.exercises, id) })}
              >
                <span>
                  {describe(d, id).name}
                  <small>{detail(d, id)}</small>
                </span>
                <Minus size={18} />
              </button>
            ))}
          </div>
          <button className="secondary" onClick={() => open('catalog')}>
            <Plus size={19} />
            Übungen hinzufügen
          </button>
          <button className="secondary" onClick={() => open('custom')}>
            <Plus size={19} />
            {t.addExercise}
          </button>
        </>
      ) : (
        <Adjustments />
      )}
      {issue && <p className="notice">{issue}</p>}
      <button className="primary" disabled={!!issue} onClick={() => go('result')}>
        Plan ansehen
      </button>
    </>
  );
}

export function CatalogSheet() {
  const { d, patch, open } = useLab();
  const [query, set] = useState('');
  const entries = [
    ...Object.keys(d.custom).map((id) => [id, describe(d, id)] as const),
    ...catalog,
  ].filter(([, e]) => (e.name + ' ' + e.muscle).toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <SheetFrame title="Übungen auswählen">
      <button className="secondary" onClick={() => open('custom')}>
        <Plus size={19} />
        {t.addExercise}
      </button>
      <input
        type="search"
        aria-label="Übung oder Muskel suchen"
        placeholder="Übung oder Muskel"
        value={query}
        onChange={(e) => set(e.target.value)}
      />
      <button className="primary" onClick={() => open(null)}>
        Fertig · {d.exercises.length} ausgewählt
      </button>
      {!entries.length && <p>Keine Übung gefunden. Versuche einen anderen Begriff.</p>}
      <div className="list">
        {entries.map(([id, e]) => (
          <button
            className="row"
            key={id}
            aria-pressed={d.exercises.includes(id)}
            onClick={() => patch({ exercises: toggle(d.exercises, id) })}
          >
            <span>
              {e.name}
              <small>{detail(d, id) ?? e.muscle}</small>
            </span>
            {d.exercises.includes(id) ? <Check /> : <Plus />}
          </button>
        ))}
      </div>
    </SheetFrame>
  );
}

export function FaceSheet() {
  const { d, patch, open } = useLab();
  const [confirmed, set] = useState(d.face);
  return (
    <SheetFrame title="Torso B · Übung 6">
      <p>
        Face Pulls ersetzen Reverse Butterfly nur in deinem Plan. Du brauchst einen Kabelzug auf
        Gesichtshöhe mit Seil.
      </p>
      <strong>3 × 12–16 Wdh. · 75 s Pause</strong>
      <button className="secondary" aria-pressed={confirmed} onClick={() => set(!confirmed)}>
        {confirmed && <Check />}Kabelzug und Seil vorhanden und geeignet
      </button>
      <button
        className="primary"
        disabled={!confirmed}
        onClick={() => {
          patch({ face: true });
          open(null);
        }}
      >
        Face Pulls bestätigen
      </button>
      {d.face && (
        <button
          className="link"
          onClick={() => {
            patch({ face: false });
            open(null);
          }}
        >
          Tausch zurücknehmen
        </button>
      )}
    </SheetFrame>
  );
}
