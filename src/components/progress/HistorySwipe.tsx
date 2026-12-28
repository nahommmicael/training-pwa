import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { haptics } from '../../engine/haptics';

export function confirmedLog(pendingId: string | undefined, requestedId: string) {
  return !!pendingId && pendingId === requestedId;
}

const width = 96;
export function swipeAxis(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return 'pending';
  return Math.abs(dx) > Math.abs(dy) * 1.5 ? 'horizontal' : 'scroll';
}
export function swipeOutcome(distance: number, rowWidth: number) {
  if (distance >= Math.max(164, rowWidth * .68)) return 'confirm';
  return distance >= width / 2 ? 'open' : 'close';
}

export function HistorySwipe({ children, open, onOpen, onConfirm, disabled, en }: {
  children: ReactNode; open: boolean; onOpen: (open: boolean) => void; onConfirm: () => void;
  disabled: boolean; en: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; horizontal: boolean; distance: number }>();
  const suppress = useRef(false);
  const [offset, setOffset] = useState<number>();
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) onOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open, onOpen]);
  if (disabled) return <>{children}</>;
  const distance = offset ?? (open ? width : 0);
  return <div ref={root} className="relative overflow-hidden">
    <button type="button" aria-hidden={!open} tabIndex={open ? 0 : -1}
      className="absolute inset-y-0 right-0 bg-[#a93636] text-white flex flex-col items-center justify-center gap-1 text-xs font-semibold overflow-hidden transition-[width] motion-reduce:transition-none"
      style={{ width: distance, transitionDuration: offset === undefined ? undefined : '0ms' }}
      onClick={onConfirm}><Trash2 size={19}/>{en ? 'Delete' : 'Löschen'}</button>
    <div style={{ touchAction: 'pan-y pinch-zoom', transform: distance ? `translateX(-${distance}px)` : undefined,
      transitionDuration: offset === undefined ? undefined : '0ms' }}
      className="transition-transform duration-200 ease-out motion-reduce:transition-none"
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        suppress.current = false;
        drag.current = { x: e.clientX, y: e.clientY, horizontal: false, distance };
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || !e.isPrimary) return;
        const dx = d.x - e.clientX;
        if (!d.horizontal) {
          const axis = swipeAxis(dx, e.clientY - d.y);
          if (axis === 'pending') return;
          if (axis === 'scroll') { drag.current = undefined; return; }
          e.currentTarget.setPointerCapture(e.pointerId);
          d.horizontal = true;
          suppress.current = true;
        }
        d.distance = Math.max(0, Math.min(e.currentTarget.clientWidth, (open ? width : 0) + dx));
        setOffset(d.distance);
      }}
      onPointerCancel={() => { drag.current = undefined; setOffset(undefined); }}
      onPointerUp={e => {
        const d = drag.current;
        drag.current = undefined;
        setOffset(undefined);
        if (!d?.horizontal) return;
        const result = swipeOutcome(d.distance, e.currentTarget.clientWidth);
        if (result === 'confirm') onConfirm();
        else {
          if (result === 'open' && !open) haptics.detent();
          onOpen(result === 'open');
        }
      }}
      onClickCapture={e => {
        if (suppress.current || open) {
          e.stopPropagation();
          if (!suppress.current) onOpen(false);
          suppress.current = false;
        }
      }}>{children}</div>
  </div>;
}
