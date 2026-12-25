import { useSheetGesture } from './SheetGesture';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Delete } from 'lucide-react';

interface NumberPadSheetProps {
  open: boolean;
  title: string;
  unitLabel: string;
  initialValue: number;
  allowDecimal?: boolean;
  quickAdds?: number[];
  onConfirm: (value: number) => void;
  onClose: () => void;
}

export const NumberPadSheet: React.FC<NumberPadSheetProps> = ({
  open,
  title,
  unitLabel,
  initialValue,
  allowDecimal = true,
  quickAdds = [1.25, 2.5, 5],
  onConfirm,
  onClose,
}) => {
  const [raw, setRaw] = useState('0');
  const [pristine, setPristine] = useState(true);

  useEffect(() => {
    if (open) {
      const formatted =
        initialValue === 0
          ? '0'
          : Number.isInteger(initialValue)
            ? String(initialValue)
            : String(initialValue).replace('.', ',');
      setRaw(formatted);
      setPristine(true);
    }
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, onClose]);
  const gesture = useSheetGesture(open, onClose);
  if (!open) return null;

  const parseNumeric = (text: string): number => {
    const normalized = text.replace(',', '.');
    const n = parseFloat(normalized);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
  };

  const handleDigit = (digit: string) => {
    if (pristine) {
      setRaw(digit === ',' ? '0,' : digit);
      setPristine(false);
      return;
    }
    if (digit === ',') {
      if (!allowDecimal || raw.includes(',')) return;
      setRaw(raw + ',');
      return;
    }
    if (raw === '0') {
      setRaw(digit);
      return;
    }
    if (raw.length >= 6) return;
    setRaw(raw + digit);
  };

  const handleBackspace = () => {
    setPristine(false);
    if (raw.length <= 1) {
      setRaw('0');
    } else {
      setRaw(raw.slice(0, -1));
    }
  };

  const handleQuickAdd = (delta: number) => {
    const next = Math.max(0, Math.round((parseNumeric(raw) + delta) * 100) / 100);
    setRaw(
      Number.isInteger(next)
        ? String(next)
        : String(next).replace('.', ','),
    );
    setPristine(false);
  };

  const handleSave = () => {
    onConfirm(parseNumeric(raw));
    onClose();
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', allowDecimal ? ',' : 'C', '0', 'BACK'];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center "
      onClick={onClose}
    >
      <div ref={gesture.scrim} aria-hidden="true" className="absolute inset-0 bg-black/70 backdrop-blur-sm motion-sheet-scrim animate-backdrop" />
      <div
        ref={gesture.panel}
        role="dialog" aria-modal="true" aria-label={title}
        className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-white/10 bg-[#1C1C1E] px-4 pt-3 pb-safe shadow-2xl animate-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...gesture.handle} className="motion-sheet-handle"><div className="h-1 w-10 rounded-full bg-white/25" /></div>

        <div className="flex items-center justify-between mb-3">
          <span className="text-[14px] font-medium text-ink-secondary">{title}</span>
          <button
            type="button"
            onClick={() => {
              setRaw('0');
              setPristine(false);
            }}
            className="text-[13px] font-medium text-ink-secondary px-2 py-1 rounded-lg active:bg-surface-2"
          >
            Zurücksetzen
          </button>
        </div>

        <div className="flex items-baseline justify-center gap-2 rounded-2xl bg-black/70 border border-white/[0.08] py-4 mb-3">
          <span className="text-[38px] font-semibold tracking-tight text-white tabular-nums">
            {raw}
          </span>
          <span className="text-[16px] font-medium text-ink-secondary">
            {unitLabel}
          </span>
        </div>

        {quickAdds.length > 0 && (
          <div className="grid grid-cols-3 gap-2 mb-3">
            {quickAdds.map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() => handleQuickAdd(delta)}
                className="h-10 rounded-xl bg-surface-2 text-[14px] font-medium text-white tabular-nums active:bg-surface-3 active:scale-[0.98] transition-transform"
              >
                +{String(delta).replace('.', ',')} {unitLabel}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 mb-3">
          {keys.map((k) => {
            if (k === 'BACK') {
              return (
                <button
                  key={k}
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Löschen"
                  className="h-14 rounded-2xl bg-surface-2 flex items-center justify-center text-white active:bg-surface-3 active:scale-[0.97] transition-transform"
                >
                  <Delete className="h-5 w-5" strokeWidth={1.75} />
                </button>
              );
            }
            if (k === 'C') {
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setRaw('0');
                    setPristine(false);
                  }}
                  className="h-14 rounded-2xl bg-surface-2 text-[18px] font-medium text-ink-secondary active:bg-surface-3 active:scale-[0.97] transition-transform"
                >
                  C
                </button>
              );
            }
            return (
              <button
                key={k}
                type="button"
                onClick={() => handleDigit(k)}
                className="h-14 rounded-2xl bg-surface-2 text-[22px] font-medium text-white tabular-nums active:bg-surface-3 active:scale-[0.97] transition-transform"
              >
                {k}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-14 py-3.5 rounded-2xl bg-surface-2 text-[16px] font-medium text-white active:bg-surface-3"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="h-14 py-3.5 rounded-2xl bg-accent-blue text-[16px] font-semibold text-white active:opacity-90"
          >
            Übernehmen
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
