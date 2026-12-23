import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Rotate3D, SlidersHorizontal, Check } from 'lucide-react';
import { SheetFrame, useAtlas } from './ui';
import { Anatomy } from './Anatomy';
import { band, regionKeys, type Region, type Period, type Summary } from './data';
import type { renderAtlas } from './atlasRenderer';

type Props = {
  summary: Summary;
  period: Period;
  days?: number;
  select: (id: Region) => void;
  phase: string;
};
export function AtlasView({ summary, period, days, select, phase }: Props) {
  const {flat,female,updateProgress}=useAtlas();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, fail] = useState(false),
    [settings, open] = useState(false);
  const [engine, ready] = useState<ReturnType<typeof renderAtlas>>();
  const drag = useRef<{ id: number; x: number; y: number; last: number; moved: boolean }>();
  const useFlat = !!flat || failed;
  const levels = regionKeys
    .map((id) => band(summary.rows.find((row) => row.id === id)!.sets, period, days))
    .join('');
  const secondary = regionKeys
    .map((id) => {
      const row = summary.rows.find((r) => r.id === id)!;
      return row.sets === 0 && row.involved > 0 ? 1 : 0;
    })
    .join('');
  useEffect(() => {
    const el = canvas.current;
    if (!el || useFlat) return;
    if (el.closest('.sample')) return;
    let aborted = false,
      view: ReturnType<typeof renderAtlas> | undefined;
    const fallback = () => {
      if (!aborted) fail(true);
    };
    import('./atlasRenderer')
      .then(({ renderAtlas }) => {
        if (aborted) return;
        view = renderAtlas(el, !!female, fallback);
        ready(view);
      })
      .catch(fallback);
    return () => {
      aborted = true;
      view?.dispose();
      ready(undefined);
    };
  }, [female, useFlat]);
  useEffect(() => {
    engine?.paint(levels.split('').map(Number), phase, secondary.split('').map(Number));
  }, [engine, levels, secondary, phase]);
  return (
    <>
      <div className="atlas-stage" data-live={!!engine && !useFlat}>
        {(!engine || useFlat) && (
          <>
            <Anatomy
              summary={summary}
              period={period}
              days={days}
              select={select}
              reveal={phase === 'playing'}
            />
            <div className="atlas-sides">
              <span>Vorderseite</span>
              <span>Rückseite</span>
            </div>
          </>
        )}
        {!useFlat && (
          <canvas
            ref={canvas}
            aria-label="Muskelatlas in 3D. Zum Drehen horizontal wischen oder Pfeile verwenden."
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
              engine?.rotate(((e.clientX - d.last) * Math.PI * 1.6) / e.currentTarget.clientWidth);
              d.last = e.clientX;
            }}
            onPointerCancel={() => (drag.current = undefined)}
            onClick={(e) => {
              const d = drag.current;
              if (!d) return;
              drag.current = undefined;
              if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) {
                const id = engine?.hit(e.clientX, e.clientY);
                if (id) select(id);
              }
            }}
          />
        )}
        {engine && !useFlat && (
          <>
            <button
              className="turn left"
              aria-label="90 Grad nach links drehen"
              onClick={() => engine.step(-1)}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              className="turn right"
              aria-label="90 Grad nach rechts drehen"
              onClick={() => engine.step(1)}
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>
      <div className="atlas-tools">
        {!useFlat && engine && (
          <button aria-label="Zur Vorderansicht" onClick={() => engine.step(0)}>
            <Rotate3D size={18} />
            360° · Wischen
          </button>
        )}
        <button onClick={() => open(true)} aria-haspopup="dialog">
          <SlidersHorizontal size={15} />
          {useFlat ? '2D' : '3D'} · Ansicht
        </button>
      </div>
      {failed && (
        <small>
          3D ist auf diesem Gerät eingeschränkt. In 2D bleiben alle 18 Gruppen verfügbar.
        </small>
      )}
      {settings && (
        <SheetFrame title="Atlasansicht" onClose={() => open(false)}>
          <div className="choices">
            {['3D drehen', '2D vergleichen'].map((label, i) => (
              <button
                key={label}
                aria-pressed={useFlat === !!i}
                onClick={() => {
                  fail(false);
                  updateProgress({ flat: !!i });
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {!useFlat && (
            <>
              <h3>Körperform in 3D</h3>
              <div className="list">
                {['Männlich', 'Weiblich'].map((label, i) => (
                  <button
                    className="row"
                    key={label}
                    aria-pressed={!!female === !!i}
                    onClick={() => updateProgress({ female: !!i })}
                  >
                    {label}
                    {!!female === !!i && <Check size={18} />}
                  </button>
                ))}
              </div>
              <small>
                Die Körperform verändert nur die Darstellung. Tippe auf 360° für die Vorderansicht.
              </small>
            </>
          )}
          <button className="primary" onClick={() => open(false)}>
            Fertig
          </button>
        </SheetFrame>
      )}
    </>
  );
}
