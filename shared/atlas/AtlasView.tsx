import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Rotate3D } from 'lucide-react';
import { useAtlas } from './ui';
// 2D-Ansicht (./Anatomy.tsx) bewusst im Repo behalten, aber in der Haupt-App
// pausiert, um ein kurzes 2D->3D-Aufploppen beim Wechseln zu Verlauf zu vermeiden.
import { band, recoveryBand, regionKeys, type Region, type Period, type Summary } from './data';
import type { renderAtlas } from './atlasRenderer';

/**
 * Sanfter Recency-Faktor (0.32..1.0) für die Leuchtkraft im Volumen-Modus.
 * 0–96 h (oder unbekannt): 1.0 · 96–336 h: weicher Abfall; bei 90 Tagen/Gesamt max. bis 0.58.
 */
export function recencyFactor(lastLoadHours: number | null | undefined, period: Period): number {
  if (lastLoadHours == null || lastLoadHours <= 96) return 1;
  const floor = period === 90 || period === 'all' ? 0.58 : 0.32;
  const t = Math.min(1, (lastLoadHours - 96) / (336 - 96));
  const eased = t * t * (3 - 2 * t);
  return 1 - (1 - floor) * eased;
}

type Props = {
  highlighted?: Region;
  summary: Summary;
  period: Period;
  days?: number;
  select: (id: Region) => void;
  phase: string;
  mode?: 'volume' | 'recovery';
  readiness?: Record<Region, { readiness: number; lastLoadHours: number | null }>;
  prestigeTier?: number;
  prestigeWaveKey?: number;
  veinIntensity?: number;
  surfaceRoughness?: number;
  surfaceContrast?: number;
  lang?: 'de' | 'en';
  paused?: boolean;
  onRotateSnap?: () => void;
};
export function AtlasView({
  summary,
  period,
  days,
  select,
  highlighted,
  phase,
  mode = 'volume',
  readiness,
  prestigeTier = 0,
  prestigeWaveKey = 0,
  veinIntensity = 0.25,
  surfaceRoughness = 0.5,
  surfaceContrast = 1.0,
  lang = 'de',
  paused = false,
  onRotateSnap,
}: Props) {
  const isEn = lang === 'en';
  const { female } = useAtlas();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, fail] = useState(false);
  const [recoverKey, setRecoverKey] = useState(0);
  const [offScreen, setOffScreen] = useState(false);
  const autoRetriesRef = useRef(0);
  const [engine, ready] = useState<ReturnType<typeof renderAtlas>>();
  const pauseRef = useRef(paused || offScreen);
  pauseRef.current = paused || offScreen;
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    last: number;
    moved: boolean;
  }>();
  const angleRef = useRef(0);
  const lastQuadrantRef = useRef(0);
  const levels = regionKeys
    .map((id) => {
      if (mode === 'recovery' && readiness) {
        // Frische (hohe Readiness) -> kühles Frisch-Grün = hoher Level (4);
        // Ermüdung -> warmes Kupfer = niedriger Level (0).
        return recoveryBand(readiness[id]?.readiness ?? 100);
      }
      return band(summary.rows.find((row) => row.id === id)!.sets, period, days);
    })
    .join('');
  const secondary = regionKeys
    .map((id) => {
      const row = summary.rows.find((r) => r.id === id)!;
      return row.sets === 0 && row.involved > 0 ? 1 : 0;
    })
    .join('');
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    if (el.closest('.sample')) return;
    let aborted = false,
      view: ReturnType<typeof renderAtlas> | undefined,
      retryTimer = 0;
    fail(false);
    const scheduleQuietRetry = (delayMs: number) => {
      if (aborted) return;
      if (autoRetriesRef.current < 5) {
        autoRetriesRef.current += 1;
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          if (!aborted) setRecoverKey((k) => k + 1);
        }, delayMs);
      } else {
        fail(true);
      }
    };
    const fallback = () => {
      if (aborted) return;
      if (!document.hidden && autoRetriesRef.current < 3) {
        scheduleQuietRetry(250 * (autoRetriesRef.current + 1));
        return;
      }
      fail(true);
    };
    const recreate = () => {
      scheduleQuietRetry(300);
    };
    import('./atlasRenderer')
      .then(({ renderAtlas }) => {
        if (aborted) return;
        view = renderAtlas(el, !!female, fallback, recreate);
        view.setPaused(pauseRef.current);
        autoRetriesRef.current = 0;
        ready(view);
      })
      .catch(fallback);
    return () => {
      aborted = true;
      window.clearTimeout(retryTimer);
      // Release WebGL context & framebuffer VRAM immediately when leaving Progress (e.g. entering ActiveWorkoutView).
      view?.dispose(true);
      ready(undefined);
    };
  }, [female, recoverKey]);

  useEffect(() => {
    const host = stageRef.current;
    if (!host || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setOffScreen(!entry.isIntersecting);
      },
      { rootMargin: '80px' },
    );
    io.observe(host);
    return () => io.disconnect();
  }, []);

  useLayoutEffect(() => {
    engine?.setPaused(paused || offScreen);
  }, [engine, paused, offScreen]);

  useEffect(() => {
    if (!failed) return;
    const onVisible = () => {
      if (!document.hidden) {
        autoRetriesRef.current = 0;
        fail(false);
        setRecoverKey((k) => k + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [failed]);
  const lastWaveKey = useRef(prestigeWaveKey);
  const decay =
    mode === 'volume' && readiness
      ? regionKeys.map((id) => recencyFactor(readiness[id]?.lastLoadHours, period).toFixed(3)).join(',')
      : '';
  useEffect(() => {
    engine?.paint(
      levels.split('').map(Number),
      phase,
      secondary.split('').map(Number),
      mode,
      decay ? decay.split(',').map(Number) : undefined,
      highlighted,
    );
  }, [engine, levels, secondary, phase, mode, decay, highlighted]);
  useEffect(() => {
    if (!engine) return;
    const shouldWave = prestigeWaveKey > 0 && prestigeWaveKey !== lastWaveKey.current;
    lastWaveKey.current = prestigeWaveKey;
    engine.setPrestige(prestigeTier, shouldWave);
  }, [engine, prestigeTier, prestigeWaveKey]);
  useEffect(() => {
    engine?.setVeinIntensity(veinIntensity);
  }, [engine, veinIntensity]);
  useEffect(() => {
    engine?.setSurface(surfaceRoughness, surfaceContrast);
  }, [engine, surfaceRoughness, surfaceContrast]);
  const tierLevel = Math.min(4, Math.max(0, Math.round(prestigeTier)));
  return (
    <>
      <div ref={stageRef} className="atlas-stage" data-live={!!engine && !failed} data-tier={tierLevel}>
        {failed ? (
          <div className="atlas-fallback" role="status">
            <small>
              {isEn
                ? '3D view is temporarily unavailable. Tap below to reload or switch to “List” above.'
                : '3D-Ansicht wurde kurz pausiert. Lade sie neu oder wechsle oben auf „Liste“.'}
            </small>
            <button
              type="button"
              className="text"
              style={{ marginTop: 8 }}
              onClick={() => {
                autoRetriesRef.current = 0;
                fail(false);
                setRecoverKey((k) => k + 1);
              }}
            >
              {isEn ? 'Reload 3D model' : '3D-Ansicht neu laden'}
            </button>
          </div>
        ) : (
          <canvas
            key={recoverKey}
            ref={canvas}
            aria-label={
              isEn
                ? '3D Muscle Atlas. Swipe horizontally or use the arrows to rotate.'
                : 'Muskelatlas in 3D. Zum Drehen horizontal wischen oder Pfeile verwenden.'
            }
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                id: e.pointerId,
                x: e.clientX,
                last: e.clientX,
                y: e.clientY,
                moved: false,
              };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId || !e.buttons) return;
              if (!d.moved) {
                const dx = Math.abs(e.clientX - d.x),
                  dy = Math.abs(e.clientY - d.y);
                if (dy >= 5 && dy > dx) {
                  drag.current = undefined;
                  return;
                }
                if (dx < 5) return;
              }
              d.moved = true;
              const deltaRad =
                ((e.clientX - d.last) * Math.PI * 1.6) / e.currentTarget.clientWidth;
              engine?.rotate(deltaRad);
              angleRef.current += deltaRad;
              const quad = Math.round(angleRef.current / (Math.PI / 2));
              if (quad !== lastQuadrantRef.current) {
                lastQuadrantRef.current = quad;
                onRotateSnap?.();
              }
              d.last = e.clientX;
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = undefined;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                /* ignore */
              }
              if (
                d &&
                d.id === e.pointerId &&
                !d.moved &&
                Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7
              ) {
                const id = engine?.hit(e.clientX, e.clientY);
                if (id) select(id);
              }
            }}
            onLostPointerCapture={() => {
              drag.current = undefined;
            }}
            onPointerCancel={() => {
              drag.current = undefined;
            }}
          />
        )}
        {engine && !failed && (
          <>
            <button
              className="turn left"
              aria-label={isEn ? 'Rotate 90 degrees left' : '90 Grad nach links drehen'}
              onClick={() => {
                engine.step(-1);
                lastQuadrantRef.current -= 1;
                angleRef.current = lastQuadrantRef.current * (Math.PI / 2);
                onRotateSnap?.();
              }}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              className="turn right"
              aria-label={isEn ? 'Rotate 90 degrees right' : '90 Grad nach rechts drehen'}
              onClick={() => {
                engine.step(1);
                lastQuadrantRef.current += 1;
                angleRef.current = lastQuadrantRef.current * (Math.PI / 2);
                onRotateSnap?.();
              }}
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>
      <div className="atlas-tools">
        {!failed && engine && (
          <button
            aria-label={isEn ? 'Reset to front view' : 'Zur Vorderansicht'}
            onClick={() => {
              engine.step(0);
              lastQuadrantRef.current = Math.round(angleRef.current / (2 * Math.PI)) * 4;
              angleRef.current = lastQuadrantRef.current * (Math.PI / 2);
              onRotateSnap?.();
            }}
          >
            <Rotate3D size={18} />
            {isEn ? '360° · Swipe' : '360° · Wischen'}
          </button>
        )}
      </div>
    </>
  );
}
