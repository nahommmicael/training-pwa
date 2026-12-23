import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { copy as t } from '../data/copy';
import { kitLabels, type Personal } from '../data/personal';
import { SheetFrame, toggle, useLab } from '../components/ui';

export function ExtraKit() {
  const { d, patch } = useLab();
  const [name, setName] = useState('');
  function button(key: string) {
    const active = d.kit.includes(key);
    return (
      <button key={key} aria-pressed={active} onClick={() => patch({ kit: toggle(d.kit, key) })}>
        {active ? <Check size={15} /> : <Plus size={15} />}
        {Object.hasOwn(kitLabels, key) ? kitLabels[key] : key}
      </button>
    );
  }
  const key = name.trim();
  return (
    <section className="stack kit">
      {t.gearGroups.map(({ title, items }) => (
        <div key={title}>
          <h3>{title}</h3>
          <div className="choices">{Object.keys(items).map(button)}</div>
        </div>
      ))}
      <div>
        <h3>{t.ownGear}</h3>
        <div className="choices">
          {d.kit.filter((id) => !Object.hasOwn(kitLabels, id)).map(button)}
        </div>
        <form
          className="between"
          onSubmit={(e) => {
            e.preventDefault();
            if (key && !d.kit.includes(key)) {
              patch({ kit: [...d.kit, key] });
              setName('');
            }
          }}
        >
          <input
            placeholder={t.gearName}
            aria-label={t.gearName}
            maxLength={54}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            className="secondary"
            disabled={!key || d.kit.includes(key)}
            aria-label={t.addGear}
          >
            <Plus size={18} />
          </button>
        </form>
      </div>
    </section>
  );
}

export function CustomSheet() {
  const { d, open, patch } = useLab();
  const [name, setName] = useState('');
  const [measure, setMeasure] = useState<Personal['custom'][string]['measure']>('reps');
  const [gear, setGear] = useState(d.kit[0] ?? '');
  return (
    <SheetFrame title={t.addExercise}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          let index = 1;
          while (d.custom['own-' + index]) index++;
          const id = 'own-' + index;
          patch({
            custom: { ...d.custom, [id]: { name: name.trim(), measure, gear } },
            exercises: [...d.exercises, id],
          });
          open(null);
        }}
      >
        <label>
          {t.exerciseName}
          <input required maxLength={72} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          {t.measure}
          <select value={measure} onChange={(e) => setMeasure(e.target.value as typeof measure)}>
            {Object.entries(t.measureTypes).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.extraLabel}
          <select value={gear} onChange={(e) => setGear(e.target.value)}>
            <option value="">{t.none}</option>
            {d.kit.map((k) => (
              <option key={k} value={k}>
                {Object.hasOwn(kitLabels, k) ? kitLabels[k] : k}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" disabled={!name.trim()}>
          {t.saveExercise}
        </button>
      </form>
    </SheetFrame>
  );
}
