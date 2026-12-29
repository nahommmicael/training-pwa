import { atlasCluster } from './data';
import { getStrengthTierFact } from './strengthFacts';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Info, List, PersonStanding, Plus } from 'lucide-react';
import { SheetFrame } from './ui';
import { AtlasView } from './AtlasView';
import {
  inferExerciseEquipment,
  type EquipmentCategory,
  type Exercise,
  type WorkoutTemplate,
} from '../../src/types/training';
import {
  buildFocusBreakdown,
  classifyExerciseFocus,
  equipmentLabel,
  filterExercisesForAtlasRegion,
  focusShortLabel,
  getFocusGroupForRegion,
  sortExercisesPlannedFirst,
  summarizeRegionPlan,
  type FocusKey,
} from './muscleFocus';

const MemoAtlasView = memo(AtlasView);

const formatDay = (day: number, lang: 'de' | 'en' = 'de') =>
  new Date(day * 86400000).toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
import {
  balance,
  band,
  bins,
  recoveryBand,
  regions,
  type Area,
  type Period,
  type Region,
  type Summary,
} from './data';

const regionsEn: Record<Region, string> = {
  chest: 'Chest',
  lats: 'Lats',
  upper_back: 'Upper Back',
  traps: 'Traps & Neck',
  lower_back: 'Lower Back',
  front_delts: 'Front Delts',
  side_delts: 'Side Delts',
  rear_delts: 'Rear Delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  calves: 'Calves',
};

const regionName = (id: Region, lang: 'de' | 'en') => (lang === 'en' ? regionsEn[id] : regions[id]);

export const setText = (n: number, lang: 'de' | 'en' = 'de') =>
  lang === 'en' ? (n === 1 ? '1 set' : `${n} sets`) : n === 1 ? '1 Satz' : `${n} Sätze`;
export const dayText = (n: number, lang: 'de' | 'en' = 'de') =>
  lang === 'en'
    ? n === 1
      ? '1 training day'
      : `${n} training days`
    : n === 1
      ? '1 Trainingstag'
      : `${n} Trainingstage`;

const planNumber = (n: number, lang: 'de' | 'en') =>
  n.toLocaleString(lang === 'en' ? 'en-US' : 'de-DE', { maximumFractionDigits: 1 });

type PlannedAtlasContext = { scopeLabel: string; average: boolean };

function PlannedAreaDetails({ row, summary, planned, lang, close, onNeighbor, formatExerciseName }: {
  row: Area;
  summary: Summary;
  planned: PlannedAtlasContext;
  lang: 'de' | 'en';
  close: () => void;
  onNeighbor: (id: Region) => void;
  formatExerciseName: (name: string) => string;
}) {
  const en = lang === 'en';
  const focus = buildFocusBreakdown(row.id, summary, lang);
  const contributions = new Map<string, { direct: number; secondary: number }>();
  for (const [kind, sources] of [['direct', row.direct], ['secondary', row.indirect]] as const) {
    for (const { entry } of sources) {
      const current = contributions.get(entry.name) ?? { direct: 0, secondary: 0 };
      current[kind] += entry.sets;
      contributions.set(entry.name, current);
    }
  }
  return (
    <SheetFrame title={regionName(row.id, lang)} onClose={close}>
      <small>{planned.scopeLabel}</small>
      {atlasCluster(row.id).length > 0 && (
        <div className="atlas-region-pills" role="group" aria-label={en ? 'Muscles' : 'Muskeln'}>
          {atlasCluster(row.id).map(id => (
            <button type="button" key={id} aria-pressed={id === row.id} onClick={() => onNeighbor(id)}>
              {regionName(id, lang)}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 my-4">
        <div><strong className="text-[26px] tabular-nums">{planNumber(row.sets, lang)}</strong><small>{en ? 'Direct sets' : 'Direkte Sätze'}</small></div>
        <div><strong className="text-[26px] tabular-nums">{planNumber(row.effectiveSets, lang)}</strong><small>{en ? 'Weighted · model estimate' : 'Gewichtet · Modellschätzung'}</small></div>
      </div>
      <small>{en ? 'Secondary sets count at half weight.' : 'Mitbeteiligte Sätze zählen zur Hälfte.'}</small>
      {focus && focus.rows.some(item => item.sets > 0) && (
        <div className="atlas-focus-section">
          <h3>{focus.title}</h3>
          <small>{focus.subtitle}</small>
          <div className="region-sources list">
            {focus.rows.map(item => (
              <div className="row atlas-focus-row" key={item.key}>
                <div className="atlas-focus-top"><span>{item.label}</span><strong>{planNumber(item.sets, lang)}</strong></div>
                <div className="atlas-focus-bar"><div className="atlas-focus-fill" style={{ width: `${item.sets / focus.maxSets * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}
      <h3>{en ? 'Planned exercises' : 'Geplante Übungen'}</h3>
      {contributions.size ? (
        <div className="region-sources list">
          {[...contributions].map(([name, value]) => (
            <div className="row atlas-focus-row" key={name}>
              <div className="atlas-focus-top"><span>{formatExerciseName(name)}</span>
                <strong className="text-right tabular-nums">
                  {value.direct > 0 && `${planNumber(value.direct, lang)} ${en ? 'direct' : 'direkt'}`}
                  {value.direct > 0 && value.secondary > 0 && ' · '}
                  {value.secondary > 0 && `${planNumber(value.secondary, lang)} ${en ? 'secondary' : 'mitbeteiligt'}`}
                </strong>
              </div>
            </div>
          ))}
        </div>
      ) : <small>{en ? 'No sets planned for this region.' : 'Für diese Region sind keine Sätze geplant.'}</small>}
    </SheetFrame>
  );
}

const EQUIPMENT_ORDER: EquipmentCategory[] = [
  'machine',
  'dumbbell',
  'barbell',
  'cable',
  'bodyweight',
  'band',
];

function AreaDetails({
  onNeighbor,
  row,
  summary,
  prior,
  close,
  period,
  days,
  gap,
  lang,
  formatExerciseName,
  formatExerciseById,
  formatTemplateLabel,
  catalogExercises,
  templates,
  previewReadOnly = false,
  getRecommendedTemplateId,
  onAddExerciseToTemplate,
}: {
  row: Area;
  onNeighbor: (id: Region) => void;
  summary: Summary;
  prior?: Area;
  close: () => void;
  period: Period;
  days?: number;
  gap: boolean;
  lang: 'de' | 'en';
  formatExerciseName: (name: string) => string;
  formatExerciseById?: (id: string, fallbackName: string) => string;
  formatTemplateLabel?: (label: string) => string;
  catalogExercises?: Exercise[];
  templates?: WorkoutTemplate[];
  previewReadOnly?: boolean;
  getRecommendedTemplateId?: (exercise: Exercise) => string | null;
  onAddExerciseToTemplate?: (
    templateId: string,
    exerciseId: string,
  ) => Promise<{ added: boolean; reason?: string }>;
}) {
  const isEn = lang === 'en';
  const focusBreakdown = useMemo(
    () => buildFocusBreakdown(row.id, summary, lang),
    [row.id, summary, lang],
  );
  const focusGroupId = getFocusGroupForRegion(row.id);

  const [tab, setTab] = useState<'overview' | 'exercises'>('overview');
  const [focusFilter, setFocusFilter] = useState<FocusKey | 'all'>(
    focusBreakdown?.defaultFilterKey ?? 'all',
  );
  const [equipmentFilter, setEquipmentFilter] = useState<EquipmentCategory | 'all'>('all');
  const [expandedFocuses, setExpandedFocuses] = useState<Record<string, boolean>>({});
  const [pickerExerciseId, setPickerExerciseId] = useState<string | null>(null);
  const [busyExerciseId, setBusyExerciseId] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState<Record<string, string>>({});
  const [showLog, setShowLog] = useState(false);

  const scroll = useRef<HTMLDivElement>(null);
  const oldContent = useRef<HTMLElement | null>(null);
  const switchRegion = (id: Region) => {
    if (row.id === id) return;
    const viewport = scroll.current;
    const panel = viewport?.firstElementChild;
    if (viewport && panel && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const copy = panel.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.setAttribute('aria-hidden', 'true');
      copy.className = 'atlas-detail-outgoing';
      copy.style.top = `-${viewport.scrollTop}px`;
      oldContent.current = copy;
    }
    onNeighbor(id);
  };
  useLayoutEffect(() => {
    const viewport = scroll.current;
    if (!viewport) return;
    viewport.scrollTop = 0;
    setFocusFilter(focusBreakdown?.defaultFilterKey ?? 'all');
    setEquipmentFilter('all');
    setExpandedFocuses({});
    setPickerExerciseId(null);
    setShowLog(false);
    const copy = oldContent.current;
    oldContent.current = null;
    if (!copy) return;
    viewport.parentElement?.appendChild(copy);
    const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], 165);
    const enter = viewport.animate([{ opacity: 0 }, { opacity: 1 }], 165);
    fade.onfinish = () => copy.remove();
    return () => { fade.cancel(); enter.cancel(); copy.remove(); };
  }, [row.id, focusBreakdown?.defaultFilterKey]);

  const hasCatalog = Boolean(catalogExercises && catalogExercises.length > 0);
  const sortedTemplates = useMemo(
    () => [...(templates ?? [])].sort((a, b) => a.order - b.order),
    [templates],
  );

  const sources = [...row.direct].reverse();
  const span = Math.max(7, period === 'all' ? (days ?? 28) : period);
  const effSets = row.effectiveSets ?? Math.round((row.sets + row.involved * 0.5) * 10) / 10;
  const setsPerWeek = Math.round((effSets / (span / 7)) * 10) / 10;

  // Group direct exercises for non-split muscles
  const groupedDirect = useMemo(() => {
    const map = new Map<string, { name: string; sets: number; sessions: number; lastDay: number }>();
    for (const { day, entry } of sources) {
      const displayName = formatExerciseName(entry.name);
      const existing = map.get(displayName);
      if (existing) {
        existing.sets += entry.sets;
        existing.sessions += 1;
        existing.lastDay = Math.max(existing.lastDay, day);
      } else {
        map.set(displayName, { name: displayName, sets: entry.sets, sessions: 1, lastDay: day });
      }
    }
    return [...map.values()].sort((a, b) => b.sets - a.sets);
  }, [sources, formatExerciseName]);

  const maxExSets = Math.max(1, groupedDirect[0]?.sets ?? 1);
  const delta = prior && !gap ? row.sets - prior.sets : null;

  // Exercises available for this region + selected Schwerpunkt (before equipment filter, so we know which equipment pills exist)
  const focusMatchedExercises = useMemo(() => {
    if (!catalogExercises || catalogExercises.length === 0) return [];
    return filterExercisesForAtlasRegion({
      exercises: catalogExercises,
      region: row.id,
      focusKey: focusFilter,
      equipment: 'all',
    });
  }, [catalogExercises, row.id, focusFilter]);

  const availableEquipment = useMemo(() => {
    const set = new Set<EquipmentCategory>(
      focusMatchedExercises.map((e) => inferExerciseEquipment(e)),
    );
    return EQUIPMENT_ORDER.filter((eq) => set.has(eq));
  }, [focusMatchedExercises]);

  const visibleExercises = useMemo(() => {
    const filtered =
      equipmentFilter === 'all'
        ? focusMatchedExercises
        : focusMatchedExercises.filter((e) => inferExerciseEquipment(e) === equipmentFilter);
    return sortExercisesPlannedFirst(filtered, sortedTemplates);
  }, [focusMatchedExercises, equipmentFilter, sortedTemplates]);

  const regionPlan = useMemo(() => {
    if (!catalogExercises || catalogExercises.length === 0) {
      return { plannedExerciseIds: [], templateCodes: [] };
    }
    const regionExercises = filterExercisesForAtlasRegion({
      exercises: catalogExercises,
      region: row.id,
      focusKey: focusBreakdown?.defaultFilterKey ?? 'all',
      equipment: 'all',
    });
    return summarizeRegionPlan({
      exercises: regionExercises,
      templates: sortedTemplates,
      formatTemplateLabel,
    });
  }, [catalogExercises, row.id, focusBreakdown?.defaultFilterKey, sortedTemplates, formatTemplateLabel]);

  const openSuggestionsForFocus = (key: FocusKey | 'all') => {
    setFocusFilter(key);
    setEquipmentFilter('all');
    setPickerExerciseId(null);
    setTab('exercises');
  };

  const resolveExerciseName = (ex: Exercise) =>
    formatExerciseById ? formatExerciseById(ex.id, ex.name) : formatExerciseName(ex.name);

  const resolveTplCode = (tpl: WorkoutTemplate) =>
    formatTemplateLabel ? formatTemplateLabel(tpl.code) : tpl.code;

  const handleAddToTemplate = async (template: WorkoutTemplate, ex: Exercise) => {
    if (previewReadOnly || !onAddExerciseToTemplate || busyExerciseId) return;
    setBusyExerciseId(ex.id);
    try {
      const res = await onAddExerciseToTemplate(template.id, ex.id);
      if (res.added) {
        const label = resolveTplCode(template);
        setAddedFeedback((prev) => ({ ...prev, [ex.id]: label }));
        setPickerExerciseId(null);
      }
    } finally {
      setBusyExerciseId(null);
    }
  };

  const focusFilterChips = useMemo(() => {
    if (!focusBreakdown) return [];
    return focusBreakdown.rows.filter((r) => !r.isFallback);
  }, [focusBreakdown]);

  return (
    <SheetFrame title={regionName(row.id, lang)} onClose={close}>
      <small>
        {period === 'all'
          ? isEn
            ? 'All time'
            : 'Gesamtverlauf'
          : isEn
            ? `Last ${period} days`
            : `Letzte ${period} Tage`}{' '}
        · {dayText(row.days, lang)} {isEn ? 'as primary target' : 'als Hauptziel'}
      </small>

      {atlasCluster(row.id).length > 0 && <div className="atlas-region-pills" role="group" aria-label={isEn ? 'Muscles' : 'Muskeln'}>
        {atlasCluster(row.id).map(id => <button key={id} type="button" aria-pressed={row.id === id}
          onClick={() => switchRegion(id)}>{regionName(id, lang)}</button>)}
      </div>}

      {hasCatalog && (
        <div
          className="atlas-detail-seg"
          role="tablist"
          aria-label={isEn ? 'Muscle details view' : 'Muskel-Detailansicht'}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            data-active={tab === 'overview'}
            onClick={() => setTab('overview')}
          >
            {isEn ? 'Overview' : 'Übersicht'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'exercises'}
            data-active={tab === 'exercises'}
            onClick={() => setTab('exercises')}
          >
            {isEn ? 'Exercises' : 'Übungen'}
          </button>
        </div>
      )}

      <div className="atlas-detail-stage"><div ref={scroll} className="atlas-detail-scroll"><div className="atlas-detail-content">
      {tab === 'overview' ? (
        <>
          <div className="region-counts">
            <span>
              <strong>
                {gap && !row.sets
                  ? '–'
                  : row.involved > 0
                    ? `${effSets.toLocaleString(isEn ? 'en-US' : 'de-DE')} eff.`
                    : setText(row.sets, lang)}
              </strong>
              {effSets > 0
                ? isEn
                  ? `${row.sets} direct · ~${setsPerWeek} / wk`
                  : `${row.sets} direkt · ~${setsPerWeek.toLocaleString('de-DE')} / Wo.`
                : isEn
                  ? 'Primary'
                  : 'Hauptziel'}
            </span>
            <span>
              <strong>
                {gap && !row.involved
                  ? '–'
                  : delta !== null
                    ? `${delta > 0 ? '+' : ''}${delta}`
                    : setText(row.involved, lang)}
              </strong>
              {delta !== null
                ? isEn
                  ? `vs. prior ${period}d (${prior!.sets})`
                  : `zu den ${period} T. davor (${prior!.sets})`
                : isEn
                  ? 'Secondary (×0.5)'
                  : 'Mitbeteiligt (×0,5)'}
            </span>
          </div>

          {['forearms', 'traps', 'obliques', 'lower_back'].includes(row.id) && (
            <small>
              {isEn
                ? 'This area works passively during many compound lifts and is rarely logged as a main target. Few direct sets here are completely normal.'
                : 'Dieser Bereich arbeitet bei vielen Grundübungen passiv mit und wird selten als Hauptmuskel geloggt. Wenige direkte Sätze sind hier völlig normal.'}
            </small>
          )}

          {focusBreakdown ? (
            <div className="atlas-focus-section">
              <div className="atlas-focus-head">
                <h3>{focusBreakdown.title}</h3>
                <small>{focusBreakdown.subtitle}</small>
              </div>
              <div className="list region-sources atlas-focus-list">
                {focusBreakdown.rows.map((item) => {
                  const pct =
                    item.sets > 0
                      ? Math.max(8, Math.round((item.sets / focusBreakdown.maxSets) * 100))
                      : 0;
                  const canFillGap = item.sets === 0 && hasCatalog && !item.isFallback;
                  const isExpanded = Boolean(expandedFocuses[item.key]);
                  const visibleItems =
                    isExpanded || item.exercises.length <= 3
                      ? item.exercises
                      : item.exercises.slice(0, 2);
                  const hiddenCount = item.exercises.length - visibleItems.length;

                  if (canFillGap) {
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className="row atlas-focus-row atlas-focus-gap-btn"
                        data-active-region={item.isActiveRegion ? 'true' : undefined}
                        onClick={() => openSuggestionsForFocus(item.key)}
                      >
                        <div className="atlas-focus-top">
                          <span className="atlas-focus-title">
                            {item.isActiveRegion && <i className="atlas-focus-dot" aria-hidden="true" />}
                            {item.label}
                          </span>
                          <span className="atlas-gap-cta">
                            <Plus size={13} aria-hidden="true" />
                            {isEn ? 'Exercise' : 'Übung'}
                          </span>
                        </div>
                        <div className="atlas-focus-bar" aria-hidden="true">
                          <div className="atlas-focus-fill" style={{ width: '0%' }} />
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      className="row atlas-focus-row"
                      key={item.key}
                      data-active-region={item.isActiveRegion ? 'true' : undefined}
                    >
                      <div className="atlas-focus-top">
                        <span className="atlas-focus-title">
                          {item.isActiveRegion && <i className="atlas-focus-dot" aria-hidden="true" />}
                          {item.label}
                        </span>
                        <span className="atlas-focus-sets">{setText(item.sets, lang)}</span>
                      </div>
                      <div className="atlas-focus-bar" aria-hidden="true">
                        <div className="atlas-focus-fill" style={{ width: `${pct}%` }} />
                      </div>
                      {item.exercises.length === 1 ? (
                        <small className="atlas-focus-single-ex">
                          {formatExerciseName(item.exercises[0].name)}
                        </small>
                      ) : item.exercises.length > 1 ? (
                        <div className="atlas-focus-exercises">
                          {visibleItems.map((ex) => (
                            <div key={ex.name} className="atlas-focus-ex-line">
                              <small>{formatExerciseName(ex.name)}</small>
                              <small className="tabular-nums">{setText(ex.sets, lang)}</small>
                            </div>
                          ))}
                          {hiddenCount > 0 && (
                            <button
                              type="button"
                              className="atlas-focus-more"
                              onClick={() =>
                                setExpandedFocuses((prev) => ({ ...prev, [item.key]: true }))
                              }
                            >
                              {isEn
                                ? `+ ${hiddenCount} more`
                                : `+ ${hiddenCount} weitere`}
                            </button>
                          )}
                        </div>
                      ) : (
                        <small>{isEn ? 'No direct sets yet' : 'Noch keine direkten Sätze'}</small>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <h3>{isEn ? 'Top exercises' : 'Übungen'}</h3>
              {gap && (
                <p className="calm-hint">
                  {isEn
                    ? 'Some older sets have no muscle mapping. Showing known sets only.'
                    : 'Einige ältere Sätze sind keinem Muskel zugeordnet. Gezeigt werden alle bekannten Sätze.'}
                </p>
              )}
              {groupedDirect.length > 0 ? (
                <div className="list region-sources">
                  {groupedDirect.map((item) => {
                    const pct = Math.max(8, Math.round((item.sets / maxExSets) * 100));
                    return (
                      <div className="row atlas-focus-row" key={item.name}>
                        <div className="atlas-focus-top">
                          <span className="atlas-focus-title">{item.name}</span>
                          <span className="atlas-focus-sets">
                            {setText(item.sets, lang)}
                            {item.sessions > 1 ? ` · ${item.sessions}×` : ''}
                          </span>
                        </div>
                        <div className="atlas-focus-bar" aria-hidden="true">
                          <div className="atlas-focus-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="atlas-empty-cta">
                  <small>
                    {isEn
                      ? 'No direct sets logged for this muscle group yet.'
                      : 'Noch keine direkten Sätze für diese Muskelgruppe eingetragen.'}
                  </small>
                  {hasCatalog && (
                    <button
                      type="button"
                      className="atlas-browse-btn"
                      onClick={() => openSuggestionsForFocus('all')}
                    >
                      <span>{isEn ? 'Discover matching exercises' : 'Passende Übungen entdecken'}</span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {sources.length > groupedDirect.length && (
            <button
              type="button"
              className="text"
              style={{ marginTop: 4 }}
              onClick={() => setShowLog((v) => !v)}
            >
              {showLog
                ? isEn
                  ? 'Hide individual entries'
                  : 'Einzeleinträge ausblenden'
                : isEn
                  ? `Show all ${sources.length} entries`
                  : `Alle ${sources.length} Einzeleinträge anzeigen`}
            </button>
          )}

          {showLog && sources.length > 0 && (
            <div className="list region-sources">
              {sources.map(({ day, entry }, i) => (
                <div className="row" key={i}>
                  <span>
                    {formatExerciseName(entry.name)}
                    <small>{formatDay(day, lang)}</small>
                  </span>
                  <small className="tabular-nums">{setText(entry.sets, lang)}</small>
                </div>
              ))}
            </div>
          )}

          {row.involved > 0 && (
            <>
              <h3>{isEn ? 'Secondary involvement' : 'Zusätzlich beteiligt'}</h3>
              <p>
                {isEn
                  ? `${setText(row.involved, lang)} from other exercises (counted under their primary muscle).`
                  : `${setText(row.involved, lang)} bei anderen Übungen. Diese Sätze sind bereits beim jeweiligen Hauptziel gezählt.`}
              </p>
            </>
          )}

          {hasCatalog && (
            <button
              type="button"
              className="atlas-plan-row"
              data-empty={regionPlan.plannedExerciseIds.length === 0 ? 'true' : undefined}
              onClick={() => openSuggestionsForFocus(focusBreakdown?.defaultFilterKey ?? 'all')}
            >
              <span className="atlas-plan-row-text">
                {regionPlan.plannedExerciseIds.length > 0
                  ? isEn
                    ? `In plan: ${regionPlan.plannedExerciseIds.length} ${regionPlan.plannedExerciseIds.length === 1 ? 'exercise' : 'exercises'}${regionPlan.templateCodes.length > 0 ? ` · ${regionPlan.templateCodes.join(', ')}` : ''}`
                    : `Im Plan: ${regionPlan.plannedExerciseIds.length} ${regionPlan.plannedExerciseIds.length === 1 ? 'Übung' : 'Übungen'}${regionPlan.templateCodes.length > 0 ? ` · ${regionPlan.templateCodes.join(', ')}` : ''}`
                  : isEn
                    ? 'Not in plan yet'
                    : 'Noch nicht im Plan'}
              </span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          )}

          {hasCatalog && (groupedDirect.length > 0 || Boolean(focusBreakdown)) && (
            <button
              type="button"
              className="atlas-browse-btn"
              onClick={() => openSuggestionsForFocus(focusBreakdown?.defaultFilterKey ?? 'all')}
            >
              <span>
                {isEn ? 'Browse & add exercises to plan' : 'Passende Übungen entdecken & ergänzen'}
              </span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          )}
        </>
      ) : (
        <div className="atlas-suggestions-view">
          {focusFilterChips.length > 0 && (
            <div
              className="atlas-pill-scroll"
              role="group"
              aria-label={isEn ? 'Filter by emphasis' : 'Nach Schwerpunkt filtern'}
            >
              <button
                type="button"
                className="atlas-filter-pill"
                aria-pressed={focusFilter === 'all'}
                onClick={() => {
                  setFocusFilter('all');
                  setEquipmentFilter('all');
                  setPickerExerciseId(null);
                }}
              >
                {isEn ? 'All' : 'Alle'}
              </button>
              {focusFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  className="atlas-filter-pill"
                  aria-pressed={focusFilter === chip.key}
                  onClick={() => {
                    setFocusFilter(chip.key);
                    setEquipmentFilter('all');
                    setPickerExerciseId(null);
                  }}
                >
                  {chip.shortLabel}
                </button>
              ))}
            </div>
          )}

          {availableEquipment.length > 1 && (
            <div
              className="atlas-pill-scroll atlas-pill-scroll--sub"
              role="group"
              aria-label={isEn ? 'Filter by equipment' : 'Nach Gerät filtern'}
            >
              <button
                type="button"
                className="atlas-filter-pill atlas-filter-pill--sub"
                aria-pressed={equipmentFilter === 'all'}
                onClick={() => setEquipmentFilter('all')}
              >
                {equipmentLabel('all', lang)}
              </button>
              {availableEquipment.map((eq) => (
                <button
                  key={eq}
                  type="button"
                  className="atlas-filter-pill atlas-filter-pill--sub"
                  aria-pressed={equipmentFilter === eq}
                  onClick={() => setEquipmentFilter(eq)}
                >
                  {equipmentLabel(eq, lang)}
                </button>
              ))}
            </div>
          )}

          {previewReadOnly && (
            <small className="atlas-readonly-note">
              {isEn
                ? 'Preview mode · adding to plans is enabled for your real data.'
                : 'Vorschau-Modus · Übernehmen in den Plan ist bei deinen echten Daten aktiv.'}
            </small>
          )}

          {visibleExercises.length === 0 ? (
            <p className="calm-hint">
              {isEn
                ? 'No matching exercises for this filter.'
                : 'Keine passenden Übungen für diesen Filter.'}
            </p>
          ) : (
            <div className="list atlas-suggestion-list">
              {visibleExercises.map((ex) => {
                const inTemplates = sortedTemplates.filter((tpl) =>
                  tpl.slots.some((s) => s.primaryExerciseId === ex.id),
                );
                const eligibleTemplates = sortedTemplates.filter(
                  (tpl) => !tpl.slots.some((s) => s.primaryExerciseId === ex.id),
                );
                const recommendedId = getRecommendedTemplateId
                  ? getRecommendedTemplateId(ex)
                  : eligibleTemplates[0]?.id ?? null;
                const focusTag =
                  focusFilter === 'all' && focusGroupId
                    ? focusShortLabel(classifyExerciseFocus(ex, focusGroupId), lang)
                    : null;
                const justAddedLabel = addedFeedback[ex.id];
                const isPickerOpen = pickerExerciseId === ex.id;
                const isBusy = busyExerciseId === ex.id;
                const canAdd =
                  !previewReadOnly &&
                  Boolean(onAddExerciseToTemplate) &&
                  eligibleTemplates.length > 0;

                const metaParts: string[] = [equipmentLabel(inferExerciseEquipment(ex), lang)];
                if (focusTag) metaParts.push(focusTag);
                if (ex.isTimeBased) metaParts.push(isEn ? 'Timed' : 'Zeitbasiert');
                if (ex.isCustom) metaParts.push(isEn ? 'Custom' : 'Eigene');

                return (
                  <div
                    className="row atlas-suggestion-row"
                    data-in-plan={inTemplates.length > 0 ? 'true' : undefined}
                    key={ex.id}
                  >
                    <div className="atlas-suggestion-main">
                      <div className="atlas-suggestion-copy">
                        <span className="atlas-suggestion-name">{resolveExerciseName(ex)}</span>
                        <small className="atlas-suggestion-meta">{metaParts.join(' · ')}</small>
                        {justAddedLabel ? (
                          <span className="atlas-added-pill">
                            <Check size={12} aria-hidden="true" />
                            {isEn ? `Added to ${justAddedLabel}` : `In ${justAddedLabel} übernommen`}
                          </span>
                        ) : (
                          inTemplates.length > 0 && (
                            <div
                              className="atlas-plan-badges"
                              aria-label={isEn ? 'In plan' : 'Im Plan'}
                            >
                              {inTemplates.map((tpl) => (
                                <span key={tpl.id} className="atlas-plan-badge">
                                  <Check size={10} aria-hidden="true" />
                                  {resolveTplCode(tpl)}
                                </span>
                              ))}
                            </div>
                          )
                        )}
                      </div>

                      {eligibleTemplates.length === 0 && inTemplates.length > 0 ? (
                        <span className="atlas-done-badge" aria-label={isEn ? 'In plan' : 'Im Plan'}>
                          <Check size={14} aria-hidden="true" />
                        </span>
                      ) : sortedTemplates.length > 0 ? (
                        <button
                          type="button"
                          className="atlas-add-btn"
                          data-open={isPickerOpen ? 'true' : undefined}
                          disabled={!canAdd || isBusy}
                          aria-expanded={eligibleTemplates.length > 1 ? isPickerOpen : undefined}
                          aria-label={
                            isEn
                              ? `Add ${resolveExerciseName(ex)} to plan`
                              : `${resolveExerciseName(ex)} in Plan übernehmen`
                          }
                          onClick={() => {
                            if (!canAdd) return;
                            if (eligibleTemplates.length === 1) {
                              void handleAddToTemplate(eligibleTemplates[0], ex);
                            } else {
                              setPickerExerciseId(isPickerOpen ? null : ex.id);
                            }
                          }}
                        >
                          <Plus size={14} aria-hidden="true" />
                          {inTemplates.length === 0 && <span>{isEn ? 'Plan' : 'Plan'}</span>}
                        </button>
                      ) : null}
                    </div>

                    {isPickerOpen && eligibleTemplates.length > 1 && (
                      <div
                        className="atlas-unit-picker"
                        role="group"
                        aria-label={isEn ? 'Choose workout unit' : 'Ziel-Einheit wählen'}
                      >
                        <small className="atlas-unit-picker-label">
                          {isEn ? 'Add to workout:' : 'In welche Einheit übernehmen?'}
                        </small>
                        <div className="atlas-unit-list">
                          {[...sortedTemplates]
                            .sort((a, b) => {
                              const aRec = a.id === recommendedId ? 0 : 1;
                              const bRec = b.id === recommendedId ? 0 : 1;
                              if (aRec !== bRec) return aRec - bRec;
                              return a.order - b.order;
                            })
                            .map((tpl) => {
                              const alreadyIn = tpl.slots.some(
                                (s) => s.primaryExerciseId === ex.id,
                              );
                              const isRecommended = !alreadyIn && tpl.id === recommendedId;
                              return (
                                <button
                                  key={tpl.id}
                                  type="button"
                                  className="atlas-unit-option"
                                  data-recommended={isRecommended ? 'true' : undefined}
                                  disabled={alreadyIn || isBusy}
                                  onClick={() => void handleAddToTemplate(tpl, ex)}
                                >
                                  <span className="atlas-unit-option-title">
                                    <strong>{resolveTplCode(tpl)}</strong>
                                    {tpl.title && tpl.title !== tpl.code && (
                                      <small>
                                        {formatTemplateLabel
                                          ? formatTemplateLabel(tpl.title)
                                          : tpl.title}
                                      </small>
                                    )}
                                  </span>
                                  {alreadyIn ? (
                                    <span className="atlas-unit-state">
                                      <Check size={12} aria-hidden="true" />
                                      {isEn ? 'Included' : 'Enthalten'}
                                    </span>
                                  ) : isRecommended ? (
                                    <span className="atlas-unit-rec">
                                      {isEn ? 'Suggested' : 'Empfohlen'}
                                    </span>
                                  ) : (
                                    <Plus size={14} aria-hidden="true" />
                                  )}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      </div></div></div>
    </SheetFrame>
  );
}

export function MuscleAtlas({
  initialList = false, onListChange,
  summary,
  previous,
  period,
  days,
  lang = 'de',
  formatExerciseName = (name) => name,
  formatExerciseById,
  formatTemplateLabel,
  catalogExercises,
  templates,
  previewReadOnly = false,
  getRecommendedTemplateId,
  onAddExerciseToTemplate,
  mode = 'volume',
  readiness,
  prestigeTier = 0,
  prestigeLabel,
  prestigeWaveKey = 0,
  veinIntensity = 0.25,
  surfaceRoughness = 0.5,
  surfaceContrast = 1.0,
  onRotateSnap,
  onRegionSelect,
  onNeighborSelect,
  planned,
  paused = false,
  onOpenPlanVolume,
}: {
  summary: Summary;
  previous?: Summary;
  period: Period;
  initialList?: boolean;
  onListChange?: (list: boolean) => void;
  profile: number | string;
  days?: number;
  lang?: 'de' | 'en';
  formatExerciseName?: (name: string) => string;
  formatExerciseById?: (id: string, fallbackName: string) => string;
  formatTemplateLabel?: (label: string) => string;
  catalogExercises?: Exercise[];
  templates?: WorkoutTemplate[];
  previewReadOnly?: boolean;
  getRecommendedTemplateId?: (exercise: Exercise) => string | null;
  onAddExerciseToTemplate?: (
    templateId: string,
    exerciseId: string,
  ) => Promise<{ added: boolean; reason?: string }>;
  mode?: 'volume' | 'recovery';
  readiness?: Record<Region, { readiness: number; lastLoadHours: number | null }>;
  prestigeTier?: number;
  prestigeLabel?: string;
  prestigeWaveKey?: number;
  veinIntensity?: number;
  surfaceRoughness?: number;
  surfaceContrast?: number;
  onRotateSnap?: () => void;
  onRegionSelect?: () => void;
  onNeighborSelect?: () => void;
  planned?: PlannedAtlasContext;
  paused?: boolean;
  onOpenPlanVolume?: () => void;
}) {
  const isEn = lang === 'en';
  const [list, setList] = useState(initialList);
  const [selected, select] = useState<Region | 'info' | 'tier'>();
  const limits = bins(period, days);
  const split = balance(summary);
  const gaps = summary.unknown > 0 || summary.gaps;
  const close = useCallback(() => select(undefined), []);

  // Keep AtlasView callback referentially stable so opening/using the detail sheet never triggers 3D re-renders.
  const onRegionSelectRef = useRef(onRegionSelect);
  onRegionSelectRef.current = onRegionSelect;

  const handleAtlasSelect = useCallback((id: Region) => {
    select((prev) => {
      if (prev === id) return prev;
      onRegionSelectRef.current?.();
      return id;
    });
  }, []);

  const selectRegion = (id: Region) => {
    if (selected === id) return;
    onRegionSelect?.();
    select(id);
  };

  return (
    <section className="panel apple-surface atlas-card" data-mode={mode}>
      <div className="between">
        <h2>{isEn ? 'Muscle Atlas' : 'Muskelatlas'}</h2>
        <button
          className="text atlas-switch"
          aria-label={list ? (isEn ? 'Body' : 'Karte') : isEn ? 'List' : 'Liste'}
          onClick={() => {
            setList(!list);
            onListChange?.(!list);
          }}
        >
          {list ? <PersonStanding size={16} /> : <List size={16} />}
          {list ? (isEn ? 'Body' : 'Karte') : isEn ? 'List' : 'Liste'}
        </button>
      </div>
      <div className="atlas-meta" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 0 }}>
        <small style={{ margin: 0 }}>
          {planned
            ? `${planNumber(summary.total, lang)} ${isEn ? 'planned working sets' : 'geplante Arbeitssätze'}`
            : summary.hasData
            ? isEn
              ? `${summary.total} ${summary.total === 1 ? 'set' : 'sets'}` + (period === 'all' ? ' total' : ` in ${period} days`)
              : setText(summary.total) + (period === 'all' ? ' gesamt' : ' in ' + period + ' Tagen')
            : gaps ? (isEn ? 'Incomplete set data' : 'Satzdaten unvollständig') : (isEn ? 'No workout data yet' : 'Noch keine Trainingsdaten')}
        </small>
        {!planned && prestigeTier >= 1 && (() => {
          const t = Math.min(4, Math.max(1, Math.round(prestigeTier)));
          const material = (isEn ? ['Basalt', 'Jade', 'Bronze', 'Silver', 'Gold'] : ['Basalt', 'Jade', 'Bronze', 'Silber', 'Gold'])[t];
          const rank = (isEn ? ['Beginner', 'Average', 'Intermediate', 'Athletic', 'Elite'] : ['Einsteiger', 'Durchschnitt', 'Fortgeschritten', 'Athletisch', 'Elite'])[t];
          const color = ['#8e95a0', '#5ea894', '#cf9f72', '#d6e0ef', '#e8c97a'][t];
          return (
            <button
              type="button"
              onClick={() => select('tier')}
              aria-label={isEn ? `Strength tier: ${rank}, ${material}. Show details` : `Kraftlevel: ${rank}, ${material}. Details anzeigen`}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 44,
                fontSize: 12, fontWeight: 550, color: 'var(--secondary)',
                padding: 0, background: 'transparent', border: 0, textAlign: 'left',
              }}
            >
              <i aria-hidden="true" style={{
                width: 5, height: 5, borderRadius: '50%', background: color,
                boxShadow: `0 0 7px ${color}70`, flexShrink: 0,
              }} />
              {prestigeLabel ? <span style={{ color }}>{prestigeLabel}</span> : <>
                <strong style={{ color, fontWeight: 600 }}>{material}</strong>
                <span aria-hidden="true">·</span><span>{rank}</span>
              </>}
              <ChevronRight size={12} aria-hidden="true" style={{ flexShrink: 0, opacity: .7 }} />
            </button>
          );
        })()}
      </div>
      {gaps && (
        <p className="dash-note">
          {summary.unknown > 0 &&
            (isEn
              ? `${planned ? planNumber(summary.unknown, lang) + ' sets' : setText(summary.unknown, 'en')} without muscle mapping. `
              : `${planned ? planNumber(summary.unknown, lang) + ' Sätze' : setText(summary.unknown)} ohne Zuordnung. `)}
          {summary.gaps &&
            (isEn
              ? 'Details are missing for some older workouts.'
              : 'Für ältere Einheiten fehlen Details.')}
        </p>
      )}
      {list && (
        <div className="atlas-list">
          {planned && <div className="between pb-2"><small>{isEn ? 'Muscle region' : 'Muskelregion'}</small><small>{isEn ? 'Direct sets' : 'Direkte Sätze'}</small></div>}
          {summary.rows.map((row) => (
            <button
              key={row.id}
              className="region-line"
              onClick={() => selectRegion(row.id)}
            >
              <span>
                {regionName(row.id, lang)}
                {planned ? (
                  row.involved > 0 && <small>{planNumber(row.effectiveSets, lang)} {isEn ? 'weighted · model estimate' : 'gewichtet · Modellschätzung'}</small>
                ) : row.involved > 0 && (
                  <small>
                    {isEn
                      ? `Secondary in ${setText(row.involved, lang)}`
                      : `Bei ${row.involved === 1 ? 'einem Satz' : row.involved + ' Sätzen'} zusätzlich beteiligt`}
                  </small>
                )}
              </span>
              {(() => {
                const lvl = mode === 'recovery' ? recoveryBand(readiness?.[row.id]?.readiness ?? 100) : band(row.sets, period, days);
                const tierAttr = lvl > 0 ? String(lvl) : mode === 'recovery' && lvl >= 0 ? '0' : row.involved > 0 ? 'sub' : '0';
                const bg =
                  mode === 'recovery'
                    ? 'var(--rec-' + lvl + ')'
                    : lvl > 0
                      ? 'var(--atlas-' + lvl + ')'
                      : row.involved > 0
                        ? 'var(--atlas-sub)'
                        : 'var(--atlas-0)';
                return (
                  <span className="region-value" data-tier={tierAttr}>
                    <i style={{ background: bg }} />
                    {planned ? planNumber(row.sets, lang) : !summary.hasData || (!row.sets && gaps) ? '–' : mode === 'recovery' ? Math.round(readiness?.[row.id]?.readiness ?? 100) + ' %' : row.sets}
                  </span>
                );
              })()}
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
      <div style={{ display: list ? 'none' : 'contents' }}>
          <div className="atlas-plate" data-reveal="still">
            <MemoAtlasView
              highlighted={selected === 'tier' || selected === 'info' ? undefined : selected}
              phase="still"
              summary={summary}
              period={period}
              days={days}
              mode={mode}
              readiness={readiness}
              prestigeTier={prestigeTier}
              prestigeWaveKey={prestigeWaveKey}
              veinIntensity={veinIntensity}
              surfaceRoughness={surfaceRoughness}
              surfaceContrast={surfaceContrast}
              lang={lang}
              paused={list || paused}
              onRotateSnap={onRotateSnap}
              select={handleAtlasSelect}
            />
          </div>
          {(summary.hasData || mode === 'recovery') && (
            <div className="atlas-key" aria-label={mode === 'recovery' ? (isEn ? 'Recovery level' : 'Erholungsgrad') : (isEn ? 'Heatmap by primary sets' : 'Heatmap nach Sätzen als Hauptziel')}>
              <small>
                {mode === 'recovery'
                  ? isEn
                    ? 'Readiness (0–100 % recovered)'
                    : 'Erholung (0–100 % frisch)'
                  : isEn
                    ? 'Working sets as primary target'
                    : 'Arbeitssätze als Hauptziel'}
              </small>
              <div className="atlas-heatbar" aria-hidden="true" />
              <div className="atlas-key-ticks">
                {[0, ...limits].map((n, i) => (
                  <span key={n} data-tier={i}>
                    <i
                      style={{
                        background:
                          mode === 'recovery' ? 'var(--rec-' + i + ')' : 'var(--atlas-' + i + ')',
                      }}
                    />
                    {mode === 'recovery'
                      ? (isEn
                          ? ['Taxed', 'Tired', 'Recovering', 'Ready', 'Fresh']
                          : ['Belegt', 'Müde', 'Regenerierend', 'Bereit', 'Frisch'])[i]
                      : i === 0
                        ? planned?.average ? '<1' : gaps ? '–' : '0'
                        : i === 4
                          ? n + '+'
                          : planned?.average ? n + '–<' + limits[i] : n + '–' + (limits[i] - 1)}
                  </span>
                ))}
              </div>
              {mode !== 'recovery' && (
                <small className="secondary-key">
                  <i /> {isEn ? 'Secondary only · counted separately' : 'Nur mitbeteiligt · separat gezählt'}
                </small>
              )}
            </div>
          )}
          {!planned && summary.hasData && (split.pushPull > 0 || split.upperLower > 0) && (
            <details className="distribution">
              <summary>
                {isEn ? 'Training balance' : 'Trainingsverteilung'} <ChevronRight size={16} />
              </summary>
              <div className="balance-capsule" aria-label={isEn ? 'Training balance' : 'Trainingsbalance nach direkten Sätzen'}>
                {split.pushPull > 0 && (
                  <div className="balance-row">
                    <div className="balance-labels">
                      <span>
                        {isEn ? 'Push' : 'Drücken'} <strong>{split.pushPct} %</strong>
                      </span>
                      <span>
                        {isEn ? 'Pull' : 'Ziehen'} <strong>{split.pullPct} %</strong>
                      </span>
                    </div>
                    <div className="balance-track" aria-hidden="true">
                      <i style={{ flexGrow: split.pushPct, flexBasis: 0 }} />
                      <i style={{ flexGrow: split.pullPct, flexBasis: 0 }} />
                    </div>
                  </div>
                )}
                {split.upperLower > 0 && (
                  <div className="balance-row">
                    <div className="balance-labels">
                      <span>
                        {isEn ? 'Upper' : 'Oberkörper'} <strong>{split.upperPct} %</strong>
                      </span>
                      <span>
                        {isEn ? 'Lower' : 'Unterkörper'} <strong>{split.lowerPct} %</strong>
                      </span>
                    </div>
                    <div className="balance-track" aria-hidden="true">
                      <i style={{ flexGrow: split.upperPct, flexBasis: 0 }} />
                      <i style={{ flexGrow: split.lowerPct, flexBasis: 0 }} />
                    </div>
                  </div>
                )}
                <small>
                  {isEn
                    ? `Shows how your direct working sets split in the selected range (${period === 'all' ? 'all time' : `${period} days`}). Counts only each exercise’s main target muscle, excluding core.`
                    : `Zeigt, wie sich deine direkten Arbeitssätze im gewählten Zeitraum (${period === 'all' ? 'gesamt' : `${period} Tage`}) verteilen. Gezählt wird nur der Hauptmuskel jeder Übung, ohne Rumpf.`}
                </small>
              </div>
            </details>
          )}
          {!summary.hasData && (
            <p className="dash-note">
              {planned
                ? (isEn ? 'No strength working sets planned for this period.' : 'Für diesen Zeitraum sind keine Kraft-Arbeitssätze geplant.')
                : mode === 'recovery'
                ? isEn
                  ? 'All muscles are fresh. After your first workout the atlas tracks your recovery.'
                  : 'Alle Muskeln sind frisch. Nach deiner ersten Einheit zeigt der Atlas deine Erholung.'
                : isEn
                  ? 'Trained muscle groups will light up after your first logged workout.'
                  : 'Nach deiner ersten Einheit mit Satzdaten leuchten die trainierten Bereiche auf.'}
            </p>
          )}
      </div>
      {onOpenPlanVolume && mode === 'volume' && (
        <button type="button" className="atlas-plan-link" onClick={onOpenPlanVolume}>
          <span>{isEn ? 'Planned muscle distribution' : 'Geplante Muskelverteilung'}</span><ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
      <button className="atlas-help text" onClick={() => select('info')}>
        <Info size={15} />
        {isEn ? 'How sets are counted' : 'So zählen die Sätze'}
      </button>
      {!list && (
        <small className="atlas-tip">
          {isEn
            ? 'Tap any muscle group for details.'
            : 'Tippe auf eine Muskelgruppe für Details.'}
        </small>
      )}
      {selected === 'tier' ? (() => {
        const t = Math.min(4, Math.max(0, Math.round(prestigeTier)));
        const tiers = isEn
          ? [
              { name: 'Beginner', mat: 'Basalt', dot: '#8e95a0' },
              { name: 'Average', mat: 'Jade', dot: '#5ea894' },
              { name: 'Intermediate', mat: 'Bronze', dot: '#cf9f72' },
              { name: 'Athletic', mat: 'Silver', dot: '#d6e0ef' },
              { name: 'Elite', mat: 'Gold', dot: '#e8c97a' },
            ]
          : [
              { name: 'Einsteiger', mat: 'Basalt', dot: '#8e95a0' },
              { name: 'Durchschnitt', mat: 'Jade', dot: '#5ea894' },
              { name: 'Fortgeschritten', mat: 'Bronze', dot: '#cf9f72' },
              { name: 'Athletisch', mat: 'Silber', dot: '#d6e0ef' },
              { name: 'Elite', mat: 'Gold', dot: '#e8c97a' },
            ];
        const current = tiers[t];
        return (
          <SheetFrame
            title={`${current.name} (${current.mat})`}
            onClose={close}
          >
            <p style={{ color: '#fff', fontSize: '0.96rem', fontWeight: 560, marginTop: 2 }}>
              {getStrengthTierFact(t, isEn ? 'en' : 'de').headline}
            </p>
            <small>
              {isEn
                ? 'Calculated from your estimated 1RM across rated muscle groups, scaled to body weight and profile.'
                : 'Berechnet aus deinem geschätzten 1RM über alle bewerteten Muskelgruppen, skaliert auf Körpergewicht und Profil.'}
            </small>
            <div className="list" style={{ marginTop: 12 }}>
              {tiers.map((item, idx) => {
                const active = idx === t;
                return (
                  <div
                    className="row"
                    key={item.mat}
                    style={{
                      opacity: active ? 1 : idx < t ? 0.68 : 0.42,
                      fontWeight: active ? 620 : 450,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <i
                        aria-hidden="true"
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: item.dot,
                          boxShadow: active ? `0 0 8px ${item.dot}` : 'none',
                          flexShrink: 0,
                        }}
                      />
                      {item.name} · {item.mat}
                    </span>
                    <small style={{ color: active ? item.dot : undefined, fontWeight: active ? 620 : 400 }}>
                      {getStrengthTierFact(idx, isEn ? 'en' : 'de').badge}
                    </small>
                  </div>
                );
              })}
            </div>
          </SheetFrame>
        );
      })() : selected === 'info' ? (
        <SheetFrame title={isEn ? 'How the atlas counts' : 'So zählt der Atlas'} onClose={close}>
          <p>
            {planned ? (isEn ? 'Every planned working set counts once for its main target. Left and right together count as one set for unilateral exercises.' : 'Jeder geplante Arbeitssatz zählt einmal für seinen Hauptmuskel. Bei einseitigen Übungen zählen links und rechts zusammen als ein Satz.') : isEn
              ? 'Every logged working set counts once toward its main target muscle. On single-arm or single-leg exercises, left and right together count as one set.'
              : 'Jeder geloggte Arbeitssatz zählt einmal für seinen Hauptmuskel. Bei einseitigen Übungen gelten links und rechts zusammen als ein Satz.'}
          </p>
          <p>
            {planned ? (isEn ? 'Weighted volume is a model estimate: 1.0 per primary set, 0.5 per distinct secondary region. The heatmap uses direct sets.' : 'Das gewichtete Volumen ist eine Modellschätzung: 1,0 je direktem Satz, 0,5 je zusätzlicher Muskelregion. Die Heatmap zeigt direkte Sätze.') : isEn
              ? 'Muscles that assist during a lift (such as triceps on chest presses) are tracked separately and count at half weight toward weekly volume and symmetry.'
              : 'Muskeln, die bei einer Übung mithelfen (etwa der Trizeps beim Brustdrücken), werden separat erfasst und zählen für Wochenvolumen und Symmetrie zur Hälfte mit.'}
          </p>
        </SheetFrame>
      ) : (
        selected && (planned ? (
          <PlannedAreaDetails row={summary.rows.find(r => r.id === selected)!} summary={summary} planned={planned}
            close={close} lang={lang} formatExerciseName={formatExerciseName}
            onNeighbor={id => { onNeighborSelect?.(); select(id); }} />
        ) : (
          <AreaDetails
            onNeighbor={id => { onNeighborSelect?.(); select(id); }}
            prior={
              previous?.hasData && !previous.gaps && !previous.unknown
                ? previous.rows.find((r) => r.id === selected)
                : undefined
            }
            row={summary.rows.find((r) => r.id === selected)!}
            summary={summary}
            period={period}
            days={days}
            close={close}
            gap={gaps}
            lang={lang}
            formatExerciseName={formatExerciseName}
            formatExerciseById={formatExerciseById}
            formatTemplateLabel={formatTemplateLabel}
            catalogExercises={catalogExercises}
            templates={templates}
            previewReadOnly={previewReadOnly}
            getRecommendedTemplateId={getRecommendedTemplateId}
            onAddExerciseToTemplate={onAddExerciseToTemplate}
          />
        ))
      )}
    </section>
  );
}
