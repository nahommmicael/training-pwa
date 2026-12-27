import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
  type PointerEvent,
} from 'react';
import {
  beginHapticSelection,
  endHapticSelection,
  hapticSelection,
  haptics,
} from '../../engine/nativeBridge';
import { clamp, createSpring, projectedSegment, reducedMotion, rubberBand } from './motionPhysics';

interface Props {
  index: number;
  count: number;
  children: ReactNode;
  className: string;
  pillClassName: string;
  pillStyle?: CSSProperties;
  label?: string;
  role?: 'group' | 'tablist';
  allowDrag?: boolean;
}

export function SlidingSegmentedControl({
  index,
  count,
  children,
  className,
  pillClassName,
  pillStyle,
  label,
  role = 'group',
  allowDrag = true,
}: Props) {
  const initialIndex = useRef(index);
  const root = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    origin: number;
    width: number;
    lastX: number;
    time: number;
    velocity: number;
    crossed: number;
    dragging: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const spring = useRef<ReturnType<typeof createSpring>>();
  if (!spring.current)
    spring.current = createSpring((value) => {
      if (pill.current) pill.current.style.transform = `translate3d(${value * 100}%,0,0)`;
    }, index);
  const physics = spring.current;
  useLayoutEffect(() => {
    if (!gesture.current?.dragging) physics.to(index);
  }, [index, physics]);
  useLayoutEffect(
    () => () => {
      physics.stop();
      if (gesture.current?.dragging) endHapticSelection();
    },
    [physics],
  );

  function buttons() {
    return Array.from(root.current?.querySelectorAll<HTMLButtonElement>(':scope > button') ?? []);
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!allowDrag || !e.isPrimary || e.button !== 0) return;
    suppressClick.current = false;
    if (reducedMotion()) return;
    const selected = buttons()[index];
    const rect = selected?.getBoundingClientRect();
    // Only the active pill can be grabbed. Other segments remain simple tap targets.
    if (!rect || e.clientX < rect.left || e.clientX > rect.right) return;
    gesture.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      origin: physics.value,
      width: rect.width,
      lastX: e.clientX,
      time: performance.now(),
      velocity: 0,
      crossed: index,
      dragging: false,
    };
    suppressClick.current = false;
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.dragging) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      if (Math.abs(dx) < 7) return;
      g.dragging = true;
      beginHapticSelection();
      g.origin = physics.value;
      physics.stop();
      e.currentTarget.setPointerCapture(e.pointerId);
      root.current?.setAttribute('data-grabbed', 'true');
    }
    const now = performance.now();
    const elapsed = Math.max(1, now - g.time);
    g.velocity = 0.5 * g.velocity + (((0.5 * (e.clientX - g.lastX)) / elapsed) * 1000) / g.width;
    g.lastX = e.clientX;
    g.time = now;
    const raw = g.origin + dx / g.width;
    const bounded = clamp(raw, 0, count - 1);
    physics.set(bounded + rubberBand(raw - bounded, 1));
    const crossed = Math.round(bounded);
    while (g.crossed !== crossed) {
      g.crossed += Math.sign(crossed - g.crossed);
      hapticSelection();
    }
  }
  function finish(e: PointerEvent<HTMLDivElement>, cancelled = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    root.current?.removeAttribute('data-grabbed');
    if (!g.dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    suppressClick.current = true;
    const velocity = performance.now() - g.time > 90 ? 0 : g.velocity;
    const target = cancelled ? index : projectedSegment(physics.value, velocity, count);
    if (!cancelled && target !== g.crossed) hapticSelection();
    physics.to(target, cancelled ? 0 : velocity);
    endHapticSelection();
    if (!cancelled && target !== index) {
      // Trigger the original controlled button handler exactly once.
      suppressClick.current = false;
      buttons()[target]?.click();
      suppressClick.current = true;
    }
  }
  return (
    <div
      ref={root}
      role={role}
      aria-label={label}
      className={className + ' sliding-segment-control'}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => finish(e)}
      onPointerCancel={(e) => finish(e, true)}
      onLostPointerCapture={(e) => {
        if (e.target === e.currentTarget) finish(e, true);
      }}
      onPointerLeave={(e) => {
        if (!gesture.current?.dragging) finish(e, true);
      }}
      onClickCapture={(e) => {
        if (suppressClick.current && e.detail !== 0) {
          suppressClick.current = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const target = (e.target as Element).closest('button');
        if (
          target &&
          buttons().indexOf(target) !== index &&
          !gesture.current?.dragging &&
          e.detail !== 0
        )
          haptics.detent();
      }}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? count - 1
              : clamp(index + (e.key === 'ArrowRight' ? 1 : -1), 0, count - 1);
        if (next !== index) {
          buttons()[next]?.focus();
          buttons()[next]?.click();
          haptics.detent();
        }
      }}
    >
      <div
        ref={pill}
        aria-hidden="true"
        className={pillClassName + ' sliding-segment-pill'}
        style={{ ...pillStyle, transform: `translate3d(${initialIndex.current * 100}%,0,0)` }}
      />
      {children}
    </div>
  );
}
