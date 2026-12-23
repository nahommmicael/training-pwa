import { Check, ChevronRight, ChevronDown, Minus } from 'lucide-react';
import { copy as t } from '../data/copy';
import { ExtraKit } from './Personal';
import { Choices, OtherPaths, Row, SheetFrame, toggle, useLab } from '../components/ui';
import { Machine } from '../components/Machine';
import { alternatives, exercise, template } from '../data/catalog';
import {
  allowed,
  family,
  focus,
  gear,
  groups,
  machine,
  required,
  statuses,
  usable,
  type Status,
} from '../data/equipment';
import { evaluate } from '../state/planning';

export function EquipmentList() {
  const { d, patch, open } = useLab();
  const { plan, conflicts } = evaluate(d);
  const keys = required(template(d.frequency === 3 ? 'three' : 'two'));
  const pending = keys.filter((k) => !d.available[k]);
  const extra = [
    ...new Set([
      ...required(plan),
      ...conflicts.flatMap((c) => (c.unknown ? [] : (alternatives[c.id] ?? []).map(machine))),
    ]),
  ].filter((k) => !keys.includes(k) && allowed(d, k));
  function device(key: string) {
    const value = d.available[key];
    const excluded = Object.keys(alternatives).some((id) => machine(id) === key && !allowed(d, id));
    return (
      <div key={key} className="device">
        <button
          aria-label={t.gearStatus(gear[key][0])}
          aria-pressed={value === 'Vorhanden'}
          onClick={() =>
            value && value !== 'Vorhanden'
              ? open({ device: key })
              : patch({
                  available: {
                    ...d.available,
                    [key]: value === 'Vorhanden' ? 'Unsicher' : 'Vorhanden',
                  },
                })
          }
        >
          {value === 'Vorhanden' ? (
            <Check size={19} />
          ) : value === 'Fehlt' ? (
            <Minus size={19} />
          ) : (
            <i className="empty" />
          )}
        </button>
        <button className="row" onClick={() => open({ device: key })}>
          <span>
            {gear[key][0]}
            {(excluded || (value && value !== 'Vorhanden')) && (
              <small className="warn">{excluded ? 'Persönlicher Ausschluss' : value}</small>
            )}
          </span>
          <ChevronRight size={17} />
        </button>
      </div>
    );
  }
  return (
    <>
      <p>
        Setze einen Haken für jedes vorhandene Gerät. Tippe auf den Namen für Erkennungshilfen und
        Alternativen.
      </p>
      {pending.length > 0 && (
        <button
          className="secondary"
          onClick={() =>
            patch({
              available: {
                ...d.available,
                ...Object.fromEntries(pending.map((k) => [k, 'Vorhanden'])),
              },
            })
          }
        >
          {pending.length === keys.length ? 'Alle Geräte vorhanden' : 'Übrige Geräte vorhanden'}
        </button>
      )}

      {groups.map((group, i) => (
        <section className="stack" key={group}>
          <h3>{group}</h3>
          <div className="list">{keys.filter((k) => gear[k][1] === i).map(device)}</div>
        </section>
      ))}
      {extra.length > 0 && (
        <>
          <h3>Mögliche Alternativen</h3>
          <div className="list">{extra.map(device)}</div>
        </>
      )}
      <details className="panel kit-details">
        <summary className="row">
          {t.extras} · {d.kit.length}
          <ChevronDown size={18} />
        </summary>
        <p>{t.extraHelp}</p>
        <ExtraKit />
      </details>
      <p aria-live="polite">
        {keys.filter((k) => !d.available[k] || d.available[k] === 'Unsicher').length} von{' '}
        {keys.length} Geräten offen
      </p>
    </>
  );
}

export function DeviceSheet({ id }: { id: string }) {
  const { d, patch, open, go } = useLab();
  const needsSwap = evaluate(d).conflicts.some((c) => !c.unknown && machine(c.id) === id);
  const ids = Object.keys(alternatives).filter((x) => machine(x) === id);
  if (!ids.length) ids.push(id);
  const candidates = [...new Set(ids.flatMap((x) => alternatives[x] ?? []).map(machine))].filter(
    (x) => x !== id && allowed(d, x),
  );
  return (
    <SheetFrame title={gear[id][0]}>
      <Machine id={id} />
      <p>{gear[id][2]}</p>
      <Choices<Status>
        vertical
        label="Verfügbarkeit"
        items={statuses}
        value={d.available[id]}
        set={(value) => patch({ available: { ...d.available, [id]: value } })}
      />
      <h3>Persönliche Ausschlüsse</h3>
      <div className="list">
        {ids.map((x) => (
          <button
            key={x}
            className="row"
            aria-pressed={d.avoid.includes(x)}
            onClick={() => patch({ avoid: toggle(d.avoid, x) })}
          >
            <span>
              Übung meiden<small>{exercise(x).name}</small>
            </span>
            {d.avoid.includes(x) ? <Check /> : <i className="empty" />}
          </button>
        ))}
        <button
          className="row"
          aria-pressed={d.movements.includes(family(id))}
          onClick={() => patch({ movements: toggle(d.movements, family(id)) })}
        >
          Ganze Bewegung meiden
          {d.movements.includes(family(id)) ? <Check /> : <i className="empty" />}
        </button>
      </div>
      {candidates.length > 0 && (
        <>
          <h3>Alternativgeräte</h3>
          <div className="list">
            {candidates.map((k) => (
              <Row
                key={k}
                title={gear[k][0]}
                info={d.available[k]}
                onClick={() => open({ device: k })}
              />
            ))}
          </div>
        </>
      )}
      <button
        className="primary"
        onClick={() => {
          open(null);
          if (needsSwap) go('replacement');
        }}
      >
        {needsSwap ? t.replacements : 'Fertig'}
      </button>
    </SheetFrame>
  );
}

export function Replacement() {
  const { d, go, open } = useLab();
  const { conflicts, changes, issue } = evaluate(d);
  const known = conflicts.filter((c) => !c.unknown);
  const groups = known.filter((c, i) => known.findIndex((x) => x.id === c.id) === i);
  const unknown = conflicts.some((c) => c.unknown);
  return (
    <>
      <h1>{t.replacements}</h1>
      <p role="status">
        {!conflicts.length
          ? t.solved
          : known.some((c) => c.options.length)
            ? t.reviewed
            : t.noMatch}
      </p>
      {groups.map((c) => (
        <section className="panel stack" key={c.id}>
          <small>
            {known
              .filter((x) => x.id === c.id)
              .map((x) => x.key)
              .join(' · ')}{' '}
            · {gear[machine(c.id)][0]}
          </small>
          <h2>{exercise(c.id).name}</h2>
          {c.options.length ? (
            <button className="primary" onClick={() => open({ slot: c.key })}>
              {t.alternative}
              {c.options.length === 1 ? ' · ' + gear[machine(c.options[0])][0] : ''}
            </button>
          ) : (
            <p className="notice">{c.id === 'lat_machine' ? t.noPull : t.missing}</p>
          )}
        </section>
      ))}
      {changes.length > 0 && (
        <div className="list">
          {changes.map((c) => (
            <Row
              key={c.key}
              title={exercise(c.to).name}
              info={c.key + ' ✓'}
              onClick={() => open({ slot: c.key })}
            />
          ))}
        </div>
      )}
      {unknown && (
        <p className="notice">
          {t.openGear} ·{' '}
          {[...new Set(conflicts.filter((c) => c.unknown).map((c) => gear[machine(c.id)][0]))].join(
            ', ',
          )}
        </p>
      )}
      {!conflicts.length && (
        <button className="primary" onClick={() => go(issue ? 'summary' : 'result')}>
          {issue ? t.check : t.next}
        </button>
      )}
      <button className="secondary" onClick={() => go('gear')}>
        {t.checkGear}
      </button>
      {!!conflicts.length && <OtherPaths />}
    </>
  );
}
export function SwapSheet({ slot }: { slot: string }) {
  const { d, open, patch, s } = useLab();
  const { plan, changes, conflicts } = evaluate(d);
  const item = plan.units.flatMap((u) => u.slots).find((x) => x.slotId === slot)!;
  const original = changes.find((c) => c.key === slot)?.from ?? item.primaryExerciseId;
  const options = alternatives[original].filter(
    (id) => allowed(d, id) && !['Fehlt', 'Passt für mich nicht'].includes(d.available[machine(id)]),
  );
  return (
    <SheetFrame title={'Alternative · ' + slot}>
      <p>
        Statt {exercise(original).name}. Prüfe, ob Gerät und Ausführung für dich passen. Wähle das
        Gewicht neu.
      </p>
      {options.map((id) => {
        const key = machine(id);
        const same = conflicts
          .filter((c) => c.id === original && !c.unknown && c.options.includes(id))
          .map((c) => c.key);
        const keys = s.page.screen === 'replacement' && same.includes(slot) ? same : [slot];
        return (
          <section className="stack" key={id}>
            <h3>{exercise(id).name}</h3>
            <p>{gear[key][2]}</p>
            {focus[id] && <p className="notice">{focus[id]}</p>}
            {!usable(d, id) && (
              <button
                className="secondary"
                onClick={() => patch({ available: { ...d.available, [key]: 'Vorhanden' } })}
              >
                Ausstattung vorhanden und geeignet
              </button>
            )}
            <button
              className="primary"
              disabled={!usable(d, id)}
              onClick={() => {
                patch({ swaps: { ...d.swaps, ...Object.fromEntries(keys.map((k) => [k, id])) } });
                open(null);
              }}
            >
              {t.allSlots(keys.join(' · '))}
            </button>
          </section>
        );
      })}
      {!options.length && <p>Für diesen Platz ist keine geeignete Alternative bestätigt.</p>}
      {d.swaps[slot] && (
        <button
          className="link"
          onClick={() => {
            const swaps = { ...d.swaps };
            delete swaps[slot];
            patch({ swaps });
            open(null);
          }}
        >
          Tausch zurücknehmen
        </button>
      )}
    </SheetFrame>
  );
}
