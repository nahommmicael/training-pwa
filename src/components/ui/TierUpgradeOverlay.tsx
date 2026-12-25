import React, { useEffect, useRef, useState } from 'react';
import { getStrengthTierFact } from '../../engine/standards';

export interface TierUpgradeOverlayProps {
  female: boolean;
  fromTier: number;
  toTier: number;
  fromLabel: string;
  toLabel: string;
  isEn: boolean;
  onDone: () => void;
}

const MATERIAL_DE = ['Basalt', 'Quarz', 'Silber', 'Bronze', 'Gold'];
const MATERIAL_EN = ['Basalt', 'Quartz', 'Silver', 'Bronze', 'Gold'];

export const TierUpgradeOverlay: React.FC<TierUpgradeOverlayProps> = ({
  female,
  fromTier,
  toTier,
  fromLabel,
  toLabel,
  isEn,
  onDone,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fadingOut, setFadingOut] = useState(false);
  const doneRef = useRef(false);

  const clampedTo = Math.max(0, Math.min(4, Math.round(toTier)));
  const material = (isEn ? MATERIAL_EN : MATERIAL_DE)[clampedTo];
  const tierFact = getStrengthTierFact(clampedTo, isEn ? 'en' : 'de');
  const accentColor =
    clampedTo >= 4
      ? '#f5cf6a'
      : clampedTo >= 3
        ? '#dfb07c'
        : clampedTo >= 2
          ? '#d8e2ee'
          : 'var(--app-action)';

  const finishImmediately = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let aborted = false;
    let handle: { dispose(): void } | undefined;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fadeTimer = window.setTimeout(() => {
      if (!aborted) setFadingOut(true);
    }, reduced ? 1800 : 3320);

    import('../../../shared/atlas/atlasRenderer')
      .then(({ renderTierUpgradeReveal }) => {
        if (aborted) return;
        handle = renderTierUpgradeReveal(el, female, fromTier, toTier, () => {
          if (!aborted) finishImmediately();
        });
      })
      .catch(() => {
        if (!aborted) finishImmediately();
      });

    return () => {
      aborted = true;
      window.clearTimeout(fadeTimer);
      handle?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [female, fromTier, toTier]);

  return (
    <button
      type="button"
      onClick={finishImmediately}
      aria-label={isEn ? 'Tap to skip' : 'Tippen zum Überspringen'}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between pt-safe pb-[max(env(safe-area-inset-bottom,0px),24px)] px-6 select-none cursor-pointer transition-opacity duration-[480ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      style={{
        opacity: fadingOut ? 0 : 1,
        background:
          'radial-gradient(110% 72% at 50% 44%, rgba(255, 224, 160, 0.08), rgba(8, 9, 12, 0.96) 74%)',
      }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(115% 42% at 50% 62%, rgba(8, 9, 12, 0.72) 0%, rgba(8, 9, 12, 0.42) 48%, rgba(8, 9, 12, 0) 100%), linear-gradient(to top, rgba(8, 9, 12, 0.92) 0%, rgba(8, 9, 12, 0.50) 34%, rgba(8, 9, 12, 0) 64%)',
        }}
      />

      <span className="flex-1" aria-hidden="true" />

      <div
        className="relative z-10 flex flex-col items-center text-center gap-3 max-w-[320px] px-2 animate-apple-resolve-long motion-reduce:animate-none"
        style={{ animationDuration: '3800ms' }}
      >
        <div className="flex flex-col items-center gap-1.5">
          <p
            className="text-[11.5px] font-semibold uppercase tracking-[0.22em]"
            style={{
              color: accentColor,
              textShadow: '0 1px 16px rgba(8, 9, 12, 0.9)',
            }}
          >
            {isEn ? `New strength tier · ${material}` : `Neues Kraftlevel · ${material}`}
          </p>
          <p
            className="text-[24px] font-semibold tracking-[-0.028em] text-white leading-[1.2]"
            style={{
              textShadow: '0 2px 24px rgba(0, 0, 0, 0.9), 0 0 48px rgba(8, 9, 12, 0.78)',
            }}
          >
            {fromLabel} → {toLabel}
          </p>
          <p
            className="text-[14px] font-normal text-white/78 leading-[1.45] mt-1 max-w-[280px]"
            style={{ textShadow: '0 1px 16px rgba(0, 0, 0, 0.9)' }}
          >
            {tierFact.headline}
          </p>
        </div>

        <p
          className="text-[12px] font-medium tracking-[0.03em] text-white/50"
          style={{ textShadow: '0 1px 12px rgba(0, 0, 0, 0.85)' }}
        >
          {isEn ? 'Tap to continue to Progress' : 'Tippen für Fortschritt'}
        </p>
      </div>

      <span className="flex-[0.68] min-h-[24px]" aria-hidden="true" />
    </button>
  );
};
