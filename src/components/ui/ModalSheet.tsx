import { useSheetGesture } from './SheetGesture';
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const ModalSheet: React.FC<ModalSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const gesture = useSheetGesture(open, onClose);
  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center "
      onClick={onClose}
    >
      <div ref={gesture.scrim} aria-hidden="true" className="absolute inset-0 bg-black/75 backdrop-blur-md motion-sheet-scrim animate-backdrop" />
      <div
        ref={gesture.panel}
        role="dialog" aria-modal="true" aria-label={title}
        className="relative w-full max-w-md rounded-t-[30px] bg-[#141416] px-5 pt-2.5 pb-safe shadow-[0_-20px_56px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.1)] max-h-[88dvh] flex flex-col animate-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...gesture.handle} className="motion-sheet-handle"><div className="h-1 w-9 rounded-full bg-white/25" /></div>
        <div className="flex items-start justify-between gap-3 pb-3">
          <div>
            <h2 className="text-[19px] font-semibold tracking-tight text-white">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-[13px] text-ink-secondary">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-ink-secondary active:scale-95 transition-transform"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain pt-1 pb-2">{children}</div>
      </div>
    </div>,
    document.body,
  );
};
