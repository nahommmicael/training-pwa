import React, { useEffect, useRef, useState } from 'react';
import { getStrengthTierFact } from '../../engine/standards';
import { haptics } from '../../engine/haptics';

export interface TierUpgradeOverlayProps {
  female: boolean;
  fromTier: number;
  toTier: number;
  fromLabel: string;
  toLabel: string;
  isEn: boolean;
  onDone: () => void;
}

const MATERIAL_DE = ['Basalt', 'Quarz', 'Bronze', 'Silber', 'Gold'];
const MATERIAL_EN = ['Basalt', 'Quartz', 'Bronze', 'Silver', 'Gold'];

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
  const hapticRef = useRef<{ cancel(): void } | null>(null);

  const clampedTo = Math.max(0, Math.min(4, Math.round(toTier)));
  const material = (isEn ? MATERIAL_EN : MATERIAL_DE)[clampedTo];
  const tierFact = getStrengthTierFact(clampedTo, isEn ? 'en' : 'de');
  const accentColor =
    clampedTo >= 4
      ? '#f5cf6a'
      : clampedTo >= 3
        ? '#dce6f4'
        : clampedTo >= 2
          ? '#dfb07c'
          : 'var(--app-action)';

  const auraRgb =
    clampedTo >= 4
      ? '242, 206, 128'
      : clampedTo >= 3
        ? '212, 224, 244'
        : clampedTo >= 2
          ? '214, 168, 122'
          : '188, 204, 228';

  const finishImmediately = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    hapticRef.current?.cancel();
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
    }, reduced ? 2720 : 4920);

    import('../../../shared/atlas/atlasRenderer')
      .then(({ renderTierUpgradeReveal }) => {
        if (aborted) return;
        handle = renderTierUpgradeReveal(el, female, fromTier, toTier, () => {
          if (!aborted) finishImmediately();
        }, () => {
          if (!aborted && !doneRef.current) hapticRef.current = haptics.tierUpgrade(clampedTo);
        });
      })
      .catch(() => {
        if (!aborted) finishImmediately();
      });

    return () => {
      aborted = true;
      window.clearTimeout(fadeTimer);
      hapticRef.current?.cancel();
      hapticRef.current = null;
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
        background: `radial-gradient(110% 72% at 50% 44%, rgba(${auraRgb}, 0.10), rgba(8, 9, 12, 0.96) 74%), #101216`,
      }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Borderless atmospheric scrim matching OnboardingRevealOverlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(115% 42% at 50% 61%, rgba(8, 9, 12, 0.58) 0%, rgba(8, 9, 12, 0.32) 48%, rgba(8, 9, 12, 0) 100%), linear-gradient(to top, rgba(8, 9, 12, 0.86) 0%, rgba(8, 9, 12, 0.40) 34%, rgba(8, 9, 12, 0) 64%)',
        }}
      />

      <span className="flex-1" aria-hidden="true" />

      <div
        className="relative z-10 flex flex-col items-center text-center gap-3.5 max-w-[320px] px-2 animate-apple-resolve-long motion-reduce:animate-none"
        style={{ animationDuration: '5400ms' }}
      >
        <div className="flex flex-col items-center gap-1.5">
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style={{
              color: accentColor,
              textShadow: '0 1px 16px rgba(4, 5, 7, 0.95)',
            }}
          >
            {isEn ? `New strength tier · ${material}` : `Neues Kraftlevel · ${material}`}
          </p>
          <p
            className="text-[25px] font-semibold tracking-[-0.028em] text-white leading-[1.18]"
            style={{
              textShadow: '0 2px 24px rgba(0, 0, 0, 0.92), 0 0 48px rgba(4, 5, 7, 0.80)',
            }}
          >
            {fromLabel} → {toLabel}
          </p>
          <p
            className="text-[14px] font-normal text-white/76 leading-[1.45] mt-0.5 max-w-[280px]"
            style={{ textShadow: '0 1px 16px rgba(0, 0, 0, 0.92)' }}
          >
            {tierFact.headline}
          </p>
        </div>

        <p
          className="text-[11.5px] font-medium tracking-[0.03em] text-white/48"
          style={{ textShadow: '0 1px 12px rgba(0, 0, 0, 0.9)' }}
        >
          {isEn ? 'Tap to continue to Progress' : 'Tippen für Fortschritt'}
        </p>
      </div>

      <span className="flex-[0.68] min-h-[24px]" aria-hidden="true" />
    </button>
  );
};
