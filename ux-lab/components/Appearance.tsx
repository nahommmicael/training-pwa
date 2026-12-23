import { useState } from 'react';
import { Check, ChevronRight, Play } from 'lucide-react';
import { weekdays } from '../data/catalog';
import { copy as t } from '../data/copy';
import type { State } from '../state/state';
import { SheetFrame, useLab } from './ui';

export type Background = keyof typeof t.backgrounds;
const colors = Object.keys(t.backgrounds) as Background[];
const defaults = { Monolith: 'graphite' } as const;

export function backgroundFor(s: State, style = s.style ?? t.styles[0]) {
  return s.backgrounds?.[style] ?? defaults[style];
}

export function LookRow({ settings = false }: { settings?: boolean }) {
  const { s, open } = useLab();
  const current = backgroundFor(s);
  return (
    <button className="look-row" onClick={() => open('appearance')} aria-haspopup="dialog">
      <span>
        {settings ? t.appearance : t.look}
        <small>{t.backgrounds[current]}</small>
      </span>
      <span className="look-colors" aria-hidden="true">
        {colors.map((id) => (
          <span key={id} data-stone={id} className={id === current ? 'chosen' : ''} />
        ))}
      </span>
      <ChevronRight size={17} />
    </button>
  );
}

export function Appearance() {
  const { s, chooseBackground, open } = useLab();
  const [light, setLight] = useState<'off' | 'light' | 'stone'>(
    s.mascot === 'off' || s.mascot === 'stone' ? s.mascot : 'light',
  );
  const [choice, choose] = useState(() => backgroundFor(s));
  return (
    <SheetFrame title={t.appearance}>
      <div className="look-editor stack" data-stone={choice}>
        <p>{t.backgroundDetail(s.style ?? t.styles[0])}</p>
        <div className="look-preview" aria-hidden="true">
          <strong>{t.training}</strong>
          <div className="look-week">
            {weekdays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <span className="look-start">
            <Play size={12} fill="currentColor" />
            {t.start}
          </span>
        </div>
        <div className="swatches" role="group" aria-label={t.background}>
          {colors.map((id) => (
            <button
              key={id}
              data-stone={id}
              onClick={() => choose(id)}
              aria-pressed={choice === id}
            >
              <span>{t.backgrounds[id]}</span>
              {choice === id && <Check size={18} />}
            </button>
          ))}
        </div>
        <h3>Begleiter im Fortschritt</h3>
        <div className="choices" role="group" aria-label="Begleiter">
          {(
            [
              ['light', 'Licht'],
              ['stone', 'Kiesel'],
              ['off', 'Aus'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} aria-pressed={light === id} onClick={() => setLight(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="look-actions">
          <button className="primary" onClick={() => chooseBackground(choice, light)}>
            {t.saveLook}
          </button>
          <button className="link" onClick={() => open(null)}>
            {t.cancel}
          </button>
        </div>
      </div>
    </SheetFrame>
  );
}
