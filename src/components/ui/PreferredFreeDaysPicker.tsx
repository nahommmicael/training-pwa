import { haptics } from '../../engine/haptics';
import { Check } from 'lucide-react';
import { MotionDetails } from './MotionDetails';
import { ChevronDown } from 'lucide-react';
import {
  WEEKEND_WEEKDAYS,
  formatFreeWeekdays,
  isWeekendFree,
  toggleFreeWeekday,
  weekdayFromMondayIndex,
} from '../../engine/schedule';

const LABELS_DE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const LABELS_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** Wochentags-Kreise Mo..So (JS getDay() intern) + „Wochenende freihalten“ + Hinweis. */
export function PreferredFreeDaysPicker({
  value,
  onChange,
  isEn,
  hint,
}: {
  value: number[] | undefined;
  onChange: (next: number[]) => void;
  isEn: boolean;
  hint: string;
}) {
  const current = value ?? [];
  const labels = isEn ? LABELS_EN : LABELS_DE;
  const weekendOn = isWeekendFree(current);
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-7 gap-1">
        {labels.map((label, idx) => {
          const js = weekdayFromMondayIndex(idx);
          const active = current.includes(js);
          return (
            <button
              key={label + idx}
              type="button"
              aria-pressed={active}
              onClick={() => { haptics.detent(); onChange(toggleFreeWeekday(current, js)); }}
              className="h-10 w-full rounded-full text-[12.5px] font-semibold transition active:scale-90"
              style={{
                backgroundColor: active ? 'var(--app-action)' : 'rgba(255, 255, 255, 0.06)',
                color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-pressed={weekendOn}
        onClick={() => { haptics.detent(); onChange(weekendOn ? [] : [...WEEKEND_WEEKDAYS]); }}
        className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-[12.5px] font-medium text-white/90 active:scale-95 transition"
      >
        {weekendOn && <Check className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />}
        {isEn ? 'Keep weekend free' : 'Wochenende freihalten'}
      </button>
      <p className="text-[11.5px] leading-snug text-ink-tertiary">{hint}</p>
    </div>
  );
}

/** Eingeklappte Zeile (Onboarding & Planer) mit Kurzauswahl rechts. */
export function PreferredFreeDaysDetails({
  value,
  onChange,
  isEn,
  title,
  subtitle,
  badge,
  hint,
  className = 'apple-surface rounded-[20px]',
}: {
  value: number[] | undefined;
  onChange: (next: number[]) => void;
  isEn: boolean;
  title: string;
  subtitle?: string;
  badge?: string;
  hint: string;
  className?: string;
}) {
  return (
    <MotionDetails
      className={className}
      summaryClassName="flex items-center justify-between gap-3 w-full cursor-pointer list-none px-4 py-3"
      summary={
        <>
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold text-white">
              {title}
              {badge && <span className="ml-1.5 text-[12px] font-normal text-ink-tertiary">· {badge}</span>}
            </span>
            {subtitle && <span className="block text-[11.5px] text-ink-secondary">{subtitle}</span>}
          </span>
          <span className="flex items-center gap-1.5 shrink-0 text-[13px] text-ink-secondary">
            {formatFreeWeekdays(value, isEn)}
            <ChevronDown className="h-4 w-4 text-ink-tertiary motion-details-chevron" />
          </span>
        </>
      }
    >
      <div className="px-4 pb-4 pt-1">
        <PreferredFreeDaysPicker value={value} onChange={onChange} isEn={isEn} hint={hint} />
      </div>
    </MotionDetails>
  );
}
