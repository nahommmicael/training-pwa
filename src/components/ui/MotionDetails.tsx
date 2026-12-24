import { useState, type ReactNode } from 'react';
import { MotionDisclosure } from './MotionDisclosure';

export function MotionDetails({
  className,
  summaryClassName,
  summary,
  children,
}: {
  className?: string;
  summaryClassName?: string;
  summary: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className + ' motion-details'} data-open={open}>
      <button
        type="button"
        className={summaryClassName + ' text-left'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {summary}
      </button>
      <MotionDisclosure open={open}>{children}</MotionDisclosure>
    </div>
  );
}
