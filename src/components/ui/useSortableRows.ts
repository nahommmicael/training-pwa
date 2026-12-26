import { useEffect, useRef, type PointerEvent } from 'react';
import {
  beginHapticSelection,
  endHapticSelection,
  hapticSelection,
} from '../../engine/nativeBridge';
import { getAppScrollContainer } from '../../engine/scroll';
import { reducedMotion } from './motionPhysics';

function readScrollY(): number {
  return getAppScrollContainer()?.scrollTop ?? window.scrollY;
}

function scrollByY(dy: number): void {
  const scroller = getAppScrollContainer();
  if (scroller) scroller.scrollBy(0, dy);
  else window.scrollBy(0, dy);
}

type Drag = {
  id: number;
  rows: HTMLElement[];
  offsets: number[];
  heights: number[];
  origin: number;
  over: number;
  startY: number;
  y: number;
  scroll: number;
  commit: (origin: number, over: number) => void;
  frame: number;
};
export function useSortableRows() {
  const drag = useRef<Drag | null>(null);
  const settle = useRef<(() => void) | null>(null);
  function cleanup(commit: boolean, animate = true) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    endHapticSelection();
    cancelAnimationFrame(d.frame);
    const parent = d.rows[0]?.parentElement;
    const validCommit = commit && d.origin !== d.over;
    // Keep the dragged presentation positions until React applies the persisted order.
    // FLIP uses their final layout positions to settle without teleporting.
    const before = d.rows.map((row) => row.getBoundingClientRect().top + readScrollY());
    let observer: MutationObserver | undefined;
    let timeout = 0;
    function finish() {
      observer?.disconnect();
      window.clearTimeout(timeout);
      settle.current = null;
      for (const row of d!.rows) {
        row.style.removeProperty('transform');
        row.removeAttribute('data-sort-active');
        row.removeAttribute('data-sort-moving');
      }
      if (!animate || reducedMotion()) return;
      const after = d!.rows.map((row) => row.getBoundingClientRect().top + readScrollY());
      d!.rows.forEach((row, i) => {
        if (!row.isConnected) return;
        const delta = before[i] - after[i];
        if (Math.abs(delta) > 0.5)
          row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
            duration: 230,
            easing: 'cubic-bezier(.22,1,.36,1)',
          });
      });
    }
    if (validCommit && parent) {
      settle.current = finish;
      observer = new MutationObserver(() => {
        const order = Array.from(parent.querySelectorAll(':scope > [data-slot-row]'));
        if (order[d.over] === d.rows[d.origin]) finish();
      });
      observer.observe(parent, { childList: true });
      timeout = window.setTimeout(finish, 500);
      d.commit(d.origin, d.over);
    } else finish();
  }
  useEffect(
    () => () => {
      cleanup(false, false);
      settle.current?.();
    },
    [],
  );
  function render(d: Drag) {
    const delta = d.y - d.startY + readScrollY() - d.scroll;
    const center = d.offsets[d.origin] + d.heights[d.origin] / 2 + delta;
    let over = d.origin;
    for (let i = 0; i < d.rows.length; i++) {
      if (i > d.origin && center > d.offsets[i] + d.heights[i] / 2) over = i;
      if (i < d.origin && center < d.offsets[i] + d.heights[i] / 2) {
        over = i;
        break;
      }
    }
    while (d.over !== over) {
      d.over += Math.sign(over - d.over);
      hapticSelection();
    }
    const min = d.offsets[0] - d.offsets[d.origin];
    const max = d.offsets.at(-1)! + d.heights.at(-1)! - d.offsets[d.origin] - d.heights[d.origin];
    const height = d.heights[d.origin];
    d.rows.forEach((row, i) => {
      const shift =
        i === d.origin
          ? Math.max(min, Math.min(max, delta))
          : i > d.origin && i <= over
            ? -height
            : i < d.origin && i >= over
              ? height
              : 0;
      row.style.transform = `translate3d(0,${shift}px,0)`;
    });
  }
  function tick() {
    const d = drag.current;
    if (!d) return;
    // Scroll at a controlled speed near the screen edge while the handle remains grabbed.
    const bottom = window.innerHeight - 100;
    const top = 88;
    const speed =
      d.y < top
        ? -Math.min(10, (top - d.y) / 5)
        : d.y > bottom
          ? Math.min(10, (d.y - bottom) / 5)
          : 0;
    if (speed) scrollByY(speed);
    render(d);
    d.frame = requestAnimationFrame(tick);
  }
  return {
    start(e: PointerEvent<HTMLButtonElement>, commit: Drag['commit']) {
      if (!e.isPrimary || e.button !== 0 || drag.current) return;
      settle.current?.();
      const row = e.currentTarget.closest<HTMLElement>('[data-slot-row]');
      if (!row?.parentElement) return;
      const rows = Array.from(
        row.parentElement.querySelectorAll<HTMLElement>(':scope > [data-slot-row]'),
      );
      const origin = rows.indexOf(row);
      if (origin < 0) return;
      const rects = rows.map((r) => r.getBoundingClientRect());
      for (const r of rows) r.getAnimations().forEach((animation) => animation.cancel());
      drag.current = {
        id: e.pointerId,
        rows,
        offsets: rects.map((r) => r.top),
        heights: rects.map((r) => r.height),
        origin,
        over: origin,
        startY: e.clientY,
        y: e.clientY,
        scroll: readScrollY(),
        commit,
        frame: 0,
      };
      for (const r of rows) r.setAttribute('data-sort-moving', 'true');
      row.setAttribute('data-sort-active', 'true');
      e.currentTarget.setPointerCapture(e.pointerId);
      beginHapticSelection();
      if (!reducedMotion()) hapticSelection();
      drag.current.frame = requestAnimationFrame(tick);
    },
    move(e: PointerEvent<HTMLButtonElement>) {
      if (drag.current?.id === e.pointerId) drag.current.y = e.clientY;
    },
    end(e: PointerEvent<HTMLButtonElement>, cancelled = false) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (!cancelled) {
        d.y = e.clientY;
        render(d);
      }
      cleanup(!cancelled);
      if (e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.releasePointerCapture(e.pointerId);
    },
  };
}
