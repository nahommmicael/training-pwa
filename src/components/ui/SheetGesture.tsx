import { useEffect, useRef, type PointerEvent } from 'react';
import { clamp, createSpring, reducedMotion, rubberBand } from './motionPhysics';

/** The handle owns the vertical gesture. The scrollable body keeps native pan-y. */
export function useSheetGesture(open: boolean, onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const gesture = useRef<{
    id: number;
    start: number;
    origin: number;
    height: number;
    last: number;
    time: number;
    velocity: number;
  } | null>(null);
  const spring = useRef<ReturnType<typeof createSpring>>();
  if (!spring.current)
    spring.current = createSpring((value) => {
      if (panel.current) panel.current.style.transform = `translate3d(0,${value * 100}%,0)`;
      if (scrim.current) scrim.current.style.opacity = String(clamp(1 - value, 0, 1));
    });
  const physics = spring.current;
  useEffect(() => {
    physics.stop();
    gesture.current = null;
    if (open) {
      // The entrance animation owns the transform until a handle is grabbed.
      if (panel.current) {
        panel.current.style.transform = '';
        panel.current.removeAttribute('data-interactive');
      }
      if (scrim.current) {
        scrim.current.style.opacity = '';
        scrim.current.removeAttribute('data-interactive');
      }
    }
    return () => physics.stop();
  }, [open, physics]);
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || !panel.current) return;
    if (reducedMotion()) return;
    const rect = panel.current.getBoundingClientRect();
    const transform = getComputedStyle(panel.current).transform;
    const y = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
    physics.set(y / Math.max(1, rect.height));
    panel.current.setAttribute('data-interactive', 'true');
    scrim.current?.setAttribute('data-interactive', 'true');
    gesture.current = {
      id: e.pointerId,
      start: e.clientY,
      origin: physics.value,
      height: rect.height,
      last: e.clientY,
      time: performance.now(),
      velocity: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const now = performance.now();
    g.velocity =
      0.5 * g.velocity +
      (((0.5 * (e.clientY - g.last)) / Math.max(1, now - g.time)) * 1000) / g.height;
    g.last = e.clientY;
    g.time = now;
    const raw = g.origin + (e.clientY - g.start) / g.height;
    physics.set(raw < 0 ? rubberBand(raw, 0.25) : Math.min(raw, 1.15));
  }
  function finish(e: PointerEvent<HTMLDivElement>, cancelled = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    const velocity = performance.now() - g.time < 100 ? g.velocity : 0;
    const dismiss =
      !cancelled &&
      (physics.value > 0.32 || (physics.value > 0.035 && physics.value + velocity * 0.17 > 0.24));
    physics.to(
      dismiss ? 1.05 : 0,
      cancelled ? 0 : velocity,
      dismiss ? () => closeRef.current() : undefined,
    );
  }
  return {
    panel,
    scrim,
    handle: {
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => finish(e),
      onPointerCancel: (e: PointerEvent<HTMLDivElement>) => finish(e, true),
      onLostPointerCapture: (e: PointerEvent<HTMLDivElement>) => finish(e, true),
    },
  };
}
