import { Activity, ChartNoAxesCombined, ClipboardList, LockKeyhole } from 'lucide-react';

type Language = 'de' | 'en';

export function loggedWorkouts(count: number, language: Language) {
  if (language === 'en') return `${count} ${count === 1 ? 'workout' : 'workouts'} logged`;
  return `${count} ${count === 1 ? 'Einheit' : 'Einheiten'} protokolliert`;
}

const benefits = [
  {
    icon: Activity,
    de: ['Aktives Training & Progression', 'Sätze, Pausentimer, Live Activities und automatische Double Progression.'],
    en: ['Workout tracking & progression', 'Set logging, rest timers, Live Activities and automatic double progression.'],
  },
  {
    icon: ChartNoAxesCombined,
    de: ['3D-Muskelatlas & Analysen', 'Trainingsvolumen, Erholungsstatus und 28-Tage-Symmetrie auf einen Blick.'],
    en: ['3D muscle atlas & analytics', 'See training volume, recovery status and 28-day symmetry at a glance.'],
  },
  {
    icon: ClipboardList,
    de: ['Pläne & 1-Klick-Import', 'Eigene Splits, Vorlagen und nahtloser CSV-Import aus Hevy oder Strong.'],
    en: ['Plans & one-tap import', 'Custom splits, templates and seamless CSV imports from Hevy or Strong.'],
  },
  {
    icon: LockKeyhole,
    de: ['100 % lokal & ohne Unruhe', 'Offline im Studio, kein Account, kein Social Feed, kein Tracking.'],
    en: ['100% local & distraction-free', 'Train offline at the gym. No account, no social feed, no tracking.'],
  },
];

export function ProBenefits({ language, compact = false }: { language: Language; compact?: boolean }) {
  return <ul className={compact ? 'space-y-2' : 'divide-y divide-white/[0.07]'}>
    {benefits.map(benefit => {
      const [title, description] = benefit[language];
      const Icon = benefit.icon;
      return <li key={title} className={compact ? 'flex items-center gap-2' : 'flex gap-3 items-start py-3'}>
        <span className={compact ? 'text-[var(--app-action)]' : 'w-9 h-9 rounded-full bg-[rgba(var(--app-action-rgb),0.09)] flex items-center justify-center text-[var(--app-action)] shrink-0'}>
          <Icon aria-hidden="true" size={compact ? 15 : 18} />
        </span>
        <div className="min-w-0">
          <p className={compact ? 'text-[13px] text-ink-secondary' : 'font-semibold text-[14px] text-white'}>{title}</p>
          {!compact && <p className="text-[13px] leading-snug text-ink-secondary mt-0.5">{description}</p>}
        </div>
      </li>;
    })}
  </ul>;
}
