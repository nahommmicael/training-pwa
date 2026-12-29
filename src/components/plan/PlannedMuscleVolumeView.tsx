import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronLeft } from 'lucide-react';
import { MuscleAtlas } from '../../../shared/atlas/MuscleAtlas';
import { AtlasContext } from '../../../shared/atlas/ui';
import { localizeExerciseByName, localizeExerciseName, localizeTemplateText } from '../../i18n';
import { haptics } from '../../engine/haptics';
import type { PlannedMuscleVolume, PlannedVolumeIssue } from '../../engine/plannedMuscleVolume';
import { blockPhaseLabel } from '../../engine/trainingBlock';
import { toLocalDateKey } from '../../engine/schedule';
import { ModalSheet } from '../ui/ModalSheet';
import '../progress/dashboard.css';

function AtlasSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <ModalSheet open title={title} onClose={onClose}><div className="progress-modern detail">{children}</div></ModalSheet>;
}

const fmt = (n: number, lang: 'de' | 'en') => n.toLocaleString(lang === 'en' ? 'en-US' : 'de-DE', { maximumFractionDigits: 1 });

function shortDate(key: string, lang: 'de' | 'en') {
  return new Date(key + 'T12:00:00').toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', { day: 'numeric', month: 'short' });
}

function issueLabel(reason: PlannedVolumeIssue['reason'], en: boolean) {
  switch (reason) {
    case 'unknown': return en ? 'Exercise missing' : 'Übung fehlt';
    case 'unmapped': return en ? 'Muscle mapping missing' : 'Muskelzuordnung fehlt';
    case 'archived': return en ? 'Archived exercise' : 'Archivierte Übung';
    case 'invalidSelection': return en ? 'Selection unavailable' : 'Auswahl nicht verfügbar';
  }
}

export default function PlannedMuscleVolumeView({ data, lang, female, profile, prestigeTier, veinIntensity, surfaceRoughness, surfaceContrast, restTimerVisible, onBack, onAdjustPlan }: {
  data: PlannedMuscleVolume;
  lang: 'de' | 'en';
  female: boolean;
  profile: string;
  prestigeTier: number;
  veinIntensity: number;
  surfaceRoughness: number;
  surfaceContrast: number;
  restTimerVisible: boolean;
  onBack: () => void;
  onAdjustPlan: () => void;
}) {
  const en = lang === 'en';
  const [scope, setScope] = useState<'regularWeek' | 'remainingWeek'>('regularWeek');
  const [scopeOpen, setScopeOpen] = useState(false);
  const volume = data[scope];
  const isAverage = scope === 'regularWeek' && !Number.isInteger(data.regularWeek.scale);
  const regularLabel = !Number.isInteger(data.regularWeek.scale)
    ? en ? 'Average week' : 'Ø pro Woche'
    : en ? 'Regular week' : 'Reguläre Woche';
  const remainingLabel = en ? 'Remaining this week' : 'Diese Woche · noch geplant';
  const scopeLabel = scope === 'regularWeek' ? regularLabel : remainingLabel;
  const calendarLabel = `${shortDate(data.todayKey, lang)} – ${shortDate(addDays(data.weekKey, 6), lang)}`;
  const rotationCount = data.rotation.occurrences.length;
  const details = scope === 'regularWeek'
    ? en ? `${data.sessionsPerWeek} sessions/week · ${rotationCount} per rotation` : `${data.sessionsPerWeek} Einheiten/Woche · ${rotationCount} je Rotation`
    : en ? `${volume.occurrences.length} sessions · ${calendarLabel}` : `${volume.occurrences.length} Einheiten · ${calendarLabel}`;
  const issueGroups = new Map<string, PlannedVolumeIssue>();
  for (const issue of volume.issues) {
    const key = `${issue.exerciseId}:${issue.reason}`;
    const previous = issueGroups.get(key);
    issueGroups.set(key, previous ? { ...issue, sets: previous.sets + issue.sets } : issue);
  }
  return (
    <main className="mx-auto max-w-md px-4 pt-safe pb-safe space-y-4 planned-atlas-page" data-rest-timer={restTimerVisible ? 'true' : undefined}>
      <header className="flex items-center justify-between gap-2">
        <button type="button" data-edge-back="planned-volume" onClick={onBack} className="min-h-11 flex items-center gap-1 pr-3 text-app-action text-[15px] font-medium active:opacity-70">
          <ChevronLeft size={22} />{en ? 'Back' : 'Zurück'}
        </button>
        <button type="button" onClick={onAdjustPlan} className="min-h-11 px-2 text-[14px] font-semibold text-app-action active:opacity-70">
          {en ? 'Edit plan' : 'Plan anpassen'}
        </button>
      </header>
      <div className="space-y-2">
        <h1 className="text-[30px] font-bold tracking-tight leading-[1.12]">{en ? 'Muscle distribution' : 'Muskelverteilung'}</h1>
        <button type="button" onClick={() => setScopeOpen(true)} className="w-full min-h-11 flex items-center justify-between gap-3 text-left rounded-xl active:bg-white/[0.05]">
          <span className="min-w-0">
            <span className="flex flex-wrap items-baseline gap-x-1.5 text-[15px] font-semibold text-white">{scopeLabel}{data.phase && <span className="text-[12px] text-ink-secondary">· {blockPhaseLabel(data.phase, lang)}</span>}</span>
            <span className="block text-[13px] text-ink-secondary leading-snug">{details}</span>
          </span>
          <ChevronDown size={18} className="text-ink-secondary shrink-0" aria-hidden="true" />
        </button>
      </div>
      <div className="progress-modern">
        <AtlasContext.Provider value={{ female, updateProgress: () => {}, Sheet: AtlasSheet }}>
          <MuscleAtlas profile={profile} summary={volume.summary} period={7} days={7} lang={lang}
            planned={{ scopeLabel, average: isAverage }} prestigeTier={prestigeTier}
            veinIntensity={veinIntensity} surfaceRoughness={surfaceRoughness} surfaceContrast={surfaceContrast}
            formatExerciseName={name => localizeExerciseByName(name, lang)}
            onRotateSnap={() => haptics.atlasSnap()} onRegionSelect={() => haptics.regionDetent()} onNeighborSelect={() => haptics.selection()} />
        </AtlasContext.Provider>
      </div>
      {scope === 'remainingWeek' && volume.occurrences.length > 0 && (
        <div className="apple-surface rounded-[22px] px-4 py-2 divide-y divide-white/[0.06]">
          {volume.occurrences.map(({ id, template, dateKey }) => (
            <div key={id} className="min-h-11 flex items-center justify-between gap-2 text-[13px]">
              <span className="text-ink-secondary">{shortDate(dateKey!, lang)}</span>
              <span className="font-medium text-right">{localizeTemplateText(template.title, lang)}</span>
            </div>
          ))}
        </div>
      )}
      {issueGroups.size > 0 && (
        <section className="px-1 space-y-2" aria-label={en ? 'Plan data notes' : 'Hinweise zu Plandaten'}>
          <h2 className="text-[14px] font-semibold">{en ? 'Plan data notes' : 'Hinweise zum Plan'}</h2>
          {[...issueGroups.values()].map(issue => (
            <div key={`${issue.exerciseId}:${issue.reason}`} className="flex justify-between gap-3 text-[13px] text-ink-secondary">
              <span className="min-w-0 break-words">{localizeExerciseName(issue.exerciseId, issue.name, lang)} · {issueLabel(issue.reason, en)}</span>
              <span className="shrink-0 tabular-nums">{fmt(issue.sets, lang)} {en ? 'sets' : 'Sätze'}</span>
            </div>
          ))}
        </section>
      )}
      <p className="text-[13px] leading-relaxed text-ink-secondary px-1">
        {scope === 'regularWeek'
          ? en ? 'Based on the full rotation and your regular training frequency. One-off calendar changes are shown under Remaining this week.' : 'Grundlage sind die gesamte Rotation und deine reguläre Trainingsfrequenz. Einmalige Kalenderänderungen findest du unter Diese Woche.'
          : en ? 'Based on the open sessions in your weekly calendar and the current plan prescription.' : 'Grundlage sind die offenen Einheiten deines Wochenkalenders und die aktuelle Planvorgabe.'}
      </p>
      <ModalSheet open={scopeOpen} title={en ? 'Time period' : 'Zeitraum'} onClose={() => setScopeOpen(false)}>
        {(['regularWeek', 'remainingWeek'] as const).map(key => (
          <button type="button" key={key} aria-pressed={scope === key} className="w-full min-h-11 flex items-center justify-between gap-3 py-3 border-b border-white/[0.07] text-left" onClick={() => { haptics.selection(); setScope(key); setScopeOpen(false); }}>
            <span><span className="block text-[15px] font-medium">{key === 'regularWeek' ? regularLabel : remainingLabel}</span><small className="text-[12px] text-ink-secondary">{key === 'regularWeek' ? (en ? 'Full rotation, scaled to weekly frequency' : 'Gesamte Rotation, auf Wochenfrequenz gerechnet') : calendarLabel}</small></span>
            {scope === key && <Check size={18} className="text-app-action shrink-0" />}
          </button>
        ))}
      </ModalSheet>
    </main>
  );
}

function addDays(key: string, count: number): string {
  const date = new Date(key + 'T12:00:00');
  date.setDate(date.getDate() + count);
  return toLocalDateKey(date);
}
