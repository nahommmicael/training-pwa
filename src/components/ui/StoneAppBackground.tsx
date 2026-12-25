import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { ModalSheet } from './ModalSheet';
import { useI18n } from '../../i18n';

export type StoneTheme = 'graphite' | 'blue' | 'beige' | 'rose';

export const STONE_LABELS: Record<StoneTheme, string> = {
  graphite: 'Graphit',
  blue: 'Blau',
  beige: 'Beige',
  rose: 'Rosé',
};

export const STONE_LABELS_EN: Record<StoneTheme, string> = {
  graphite: 'Graphite',
  blue: 'Blue',
  beige: 'Beige',
  rose: 'Rosé',
};

export const STONE_ORDER: readonly StoneTheme[] = ['graphite', 'blue', 'beige', 'rose'];

const LIGHT_STONES: ReadonlySet<StoneTheme> = new Set<StoneTheme>(['beige', 'rose']);
export const isLightStone = (stone: StoneTheme) => LIGHT_STONES.has(stone);

const STORAGE_KEY = 'app-stone-theme';

export function loadStoneTheme(): StoneTheme {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'graphite' || raw === 'blue' || raw === 'beige' || raw === 'rose') return raw;
  } catch {
    /* ignore */
  }
  return 'graphite';
}

export function saveStoneTheme(stone: StoneTheme) {
  try {
    localStorage.setItem(STORAGE_KEY, stone);
  } catch {
    /* ignore */
  }
}

export const StoneAppBackground: React.FC<{ visible: boolean; stone?: StoneTheme }> = ({
  visible,
  stone,
}) => {
  const prevRef = useRef<StoneTheme | undefined>(stone);
  const [fadingStone, setFadingStone] = useState<StoneTheme | null>(null);

  useEffect(() => {
    if (!stone || !prevRef.current || prevRef.current === stone) {
      prevRef.current = stone;
      return;
    }
    const previous = prevRef.current;
    prevRef.current = stone;
    setFadingStone(previous);
    const timer = window.setTimeout(() => setFadingStone(null), 480);
    return () => window.clearTimeout(timer);
  }, [stone]);

  if (!visible) return null;
  return (
    <>
      <div className="app-stone-bg" aria-hidden="true" />
      {fadingStone && (
        <div
          key={`fade-${fadingStone}-${stone}`}
          data-stone={fadingStone}
          className="app-stone-bg app-stone-bg-fade"
          aria-hidden="true"
        />
      )}
    </>
  );
};

export const StoneLookRow: React.FC<{
  stone: StoneTheme;
  onOpen: () => void;
}> = ({ stone, onOpen }) => {
  const { language } = useI18n();
  const labels = language === 'en' ? STONE_LABELS_EN : STONE_LABELS;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="apple-surface w-full rounded-[22px] px-4 py-3.5 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform"
    >
      <div className="min-w-0">
        <p className="text-[14px] font-semibold text-white">
          {language === 'en' ? 'Your look' : 'Dein Look'}
        </p>
        <p className="text-[12px] text-ink-secondary">{labels[stone]}</p>
      </div>
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5" aria-hidden="true">
          {STONE_ORDER.map((id) => (
            <span
              key={id}
              data-stone={id}
              className={`app-stone-swatch h-5 w-5 rounded-full ${
                id === stone ? 'ring-2 ring-white/80 scale-105' : 'opacity-75'
              }`}
            />
          ))}
        </span>
        <ChevronRight className="h-4 w-4 text-ink-secondary" />
      </div>
    </button>
  );
};

export const StoneThemeSheet: React.FC<{
  open: boolean;
  stone: StoneTheme;
  onSelect: (stone: StoneTheme) => void;
  onClose: () => void;
}> = ({ open, stone, onSelect, onClose }) => {
  const { m, language } = useI18n();
  const labels = language === 'en' ? STONE_LABELS_EN : STONE_LABELS;
  return (
    <ModalSheet open={open} title={m.home.appearance} onClose={onClose}>
      <div className="space-y-4 pb-2">
        <p className="text-[13px] leading-relaxed text-ink-secondary">
          {language === 'en'
            ? 'Choose your stone color. Accent colors and the 3D muscle atlas adapt automatically.'
            : 'Wähle deine Steinfarbe. Akzentfarben und 3D-Modell passen sich automatisch an.'}
        </p>
        <div className="grid grid-cols-2 gap-2.5" role="group" aria-label={m.home.appearance}>
          {STONE_ORDER.map((id) => {
            const active = id === stone;
            return (
              <button
                key={id}
                type="button"
                data-stone={id}
                aria-pressed={active}
                onClick={() => onSelect(id)}
                className={`app-stone-tile relative flex min-h-[76px] items-end justify-between rounded-[18px] p-3 text-left transition-transform active:scale-[0.98] ${
                  active
                    ? isLightStone(id)
                      ? 'ring-2 ring-black/70 shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
                      : 'ring-2 ring-white/85 shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
                    : 'border border-white/10'
                }`}
              >
                <span
                  className={`text-[14px] font-semibold drop-shadow ${
                    isLightStone(id) ? 'text-[#241d18]' : 'text-white'
                  }`}
                >
                  {labels[id]}
                </span>
                {active && (
                  <Check
                    className={`h-4 w-4 drop-shadow ${isLightStone(id) ? 'text-[#241d18]' : 'text-white'}`}
                    strokeWidth={2.6}
                  />
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-full h-12 rounded-full bg-white text-black text-[15px] font-semibold active:scale-[0.98] transition-transform"
        >
          {m.common.done}
        </button>
      </div>
    </ModalSheet>
  );
};
