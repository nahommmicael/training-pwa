import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Keep content mounted through the closing animation; exclude closed content from interaction. */
export function MotionDisclosure({ open, children }: { open: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [present, setPresent] = useState(open);
  useLayoutEffect(() => {
    if (ref.current) ref.current.inert = !open;
    if (open) setPresent(true);
    else if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPresent(false);
    else {
      const timeout = window.setTimeout(() => setPresent(false), 300);
      return () => window.clearTimeout(timeout);
    }
  }, [open]);
  return (
    <div ref={ref} className="motion-disclosure" data-open={open} aria-hidden={!open}>
      <div className="motion-disclosure-content">{(open || present) && children}</div>
    </div>
  );
}
