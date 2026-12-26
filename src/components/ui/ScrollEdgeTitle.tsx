import { useEffect, useRef } from 'react';
import { getAppScrollContainer } from '../../engine/scroll';
import { clamp, reducedMotion } from './motionPhysics';

/** Scroll-linked title on a fixed sibling, outside the scrolling content. */
export function ScrollEdgeTitle({ viewKey }: { viewKey: string }) {
  const edge = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-motion-header]');
    const overlay = edge.current;
    const label = title.current;
    if (!header || !overlay || !label) return;
    const scroller = getAppScrollContainer();
    const scrollTarget: EventTarget = scroller ?? window;
    let frame = 0;
    label.textContent = header.querySelector('h1')?.textContent ?? '';
    const paint = () => {
      frame = 0;
      const anchor = header.getBoundingClientRect().bottom;
      const edgeHeight = overlay.getBoundingClientRect().height;
      const progress = clamp((edgeHeight - anchor) / 34, 0, 1);
      const opacity = reducedMotion() ? Number(progress > 0.6) : progress;
      overlay.style.opacity = String(opacity);
      label.style.opacity = String(opacity);
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    scrollTarget.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    paint();
    return () => {
      cancelAnimationFrame(frame);
      scrollTarget.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, [viewKey]);
  return (
    <div ref={edge} aria-hidden="true" className="motion-scroll-edge">
      <span ref={title} />
    </div>
  );
}
