import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getAppScrollContainer } from '../../engine/scroll';

interface Props {
  children: ReactNode;
  onClick: () => void;
  context: string;
}

/** One visible action, with an in-flow slot that determines when docking is necessary. */
export function DockedWorkoutAction({ children, onClick, context }: Props) {
  const slot = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [docked, setDocked] = useState(false);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    setPortalHost(slot.current?.closest<HTMLElement>('[data-app-shell]') ?? document.body);
  }, []);

  useLayoutEffect(() => {
    const scroller = getAppScrollContainer();
    const element = slot.current;
    const target = dock.current;
    if (!element || !target) return;

    let frame = 0;
    const measure = () => {
      const natural = element.getBoundingClientRect();
      const position = target.getBoundingClientRect();
      // The slot and the dock share width/height, making the handover continuous.
      setDocked(natural.bottom > position.bottom + 1);
    };
    const requestMeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    measure();
    const observer = new ResizeObserver(requestMeasure);
    observer.observe(element);
    if (element.parentElement) observer.observe(element.parentElement);
    const home = element.closest('.home-training-screen');
    if (home) {
      observer.observe(home);
      home.addEventListener('animationend', requestMeasure, true);
    }
    if (scroller) {
      observer.observe(scroller);
      // Scrolling is already frame-coalesced by the browser. Measure the live slot
      // immediately so the dock cannot conceal the next section on a fast flick.
      scroller.addEventListener('scroll', measure, { passive: true });
    }
    window.addEventListener('resize', requestMeasure);
    window.visualViewport?.addEventListener('resize', requestMeasure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scroller?.removeEventListener('scroll', measure);
      home?.removeEventListener('animationend', requestMeasure, true);
      window.removeEventListener('resize', requestMeasure);
      window.visualViewport?.removeEventListener('resize', requestMeasure);
    };
  }, [portalHost]);

  useLayoutEffect(() => {
    const scroller = getAppScrollContainer();
    if (!scroller) return;
    if (docked) scroller.setAttribute('data-workout-action-docked', 'true');
    else scroller.removeAttribute('data-workout-action-docked');
    return () => scroller.removeAttribute('data-workout-action-docked');
  }, [docked, portalHost]);

  const actionClass = 'home-start-action w-full h-[52px] rounded-full bg-white text-[15.5px] font-semibold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform';

  return (
    <>
      <div ref={slot} className="h-[52px]">
        <button type="button" className={actionClass} onClick={onClick}
          style={{ visibility: docked ? 'hidden' : 'visible' }}
          aria-hidden={docked} tabIndex={docked ? -1 : undefined}>
          {children}
        </button>
      </div>
      {portalHost && createPortal(
        <div ref={dock} className="home-start-dock" data-visible={docked} aria-hidden={!docked}>
          <button type="button" className={actionClass} onClick={onClick} tabIndex={docked ? undefined : -1}>
            {children}
            <span className="max-w-[34%] truncate text-[12px] font-medium text-black/50">· {context}</span>
          </button>
        </div>,
        portalHost,
      )}
    </>
  );
}
