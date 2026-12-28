import {
  chestSection,
  type Area,
  type ChestSection,
  type Region,
  type Summary,
} from './data';
import {
  inferExerciseEquipment,
  type EquipmentCategory,
  type Exercise,
  type MuscleGroup,
  type WorkoutTemplate,
} from '../../src/types/training';

export type FocusGroupId = 'chest' | 'shoulders' | 'back' | 'core';

export type FocusKey =
  // Chest
  | 'chest_upper'
  | 'chest_middle'
  | 'chest_lower'
  | 'chest_other'
  // Shoulders
  | 'front_delts'
  | 'side_delts'
  | 'rear_delts'
  // Back
  | 'back_width'
  | 'back_thickness'
  | 'back_lower'
  // Core
  | 'core_straight'
  | 'core_oblique'
  | 'core_stability'
  | 'core_other';

export interface FocusExerciseItem {
  name: string;
  sets: number;
}

export interface FocusRow {
  key: FocusKey;
  label: string;
  shortLabel: string;
  sets: number;
  exercises: FocusExerciseItem[];
  /** True when this Schwerpunkt corresponds directly to the region the user tapped. */
  isActiveRegion: boolean;
  /** True for fallback buckets (unclassified custom exercises); never suggests new exercises. */
  isFallback?: boolean;
}

export interface FocusBreakdown {
  groupId: FocusGroupId;
  title: string;
  subtitle: string;
  rows: FocusRow[];
  maxSets: number;
  defaultFilterKey: FocusKey | 'all';
}

const SHOULDER_REGIONS: Region[] = ['front_delts', 'side_delts', 'rear_delts'];
const BACK_REGIONS: Region[] = ['lats', 'upper_back', 'lower_back'];
const CORE_REGIONS: Region[] = ['abs', 'obliques'];

/**
 * Returns the Schwerpunkt group for a tapped atlas region, or `null` for muscles
 * that are intentionally NOT sub-divided (biceps, triceps, quads, calves, etc.).
 */
export function getFocusGroupForRegion(region: Region): FocusGroupId | null {
  if (region === 'chest') return 'chest';
  if (SHOULDER_REGIONS.includes(region)) return 'shoulders';
  if (BACK_REGIONS.includes(region)) return 'back';
  if (CORE_REGIONS.includes(region)) return 'core';
  return null;
}

/** Classifies a core exercise into straight abs, oblique/rotation, stability, or fallback. */
export function classifyCoreFocus(name: string, exerciseId = ''): 'core_straight' | 'core_oblique' | 'core_stability' | 'core_other' {
  const text = `${exerciseId} ${name}`.toLowerCase();
  if (/woodchop|pallof|side.plank|seitstütz|oblique|seitlich|rotation|twist|russian/.test(text)) {
    return 'core_oblique';
  }
  if (/\bplank\b|unterarmstütz|dead.bug|ab.wheel|bauchroller|hollow|bird.dog|stabil|rollout/.test(text)) {
    return 'core_stability';
  }
  if (/crunch|leg.raise|beinheben|sit.up|bauchmaschine|bauch|knee.raise|v.up/.test(text)) {
    return 'core_straight';
  }
  return 'core_other';
}

/** Detects exercises whose primary or major stimulus targets the lower back / spinal erectors. */
export function isLowerBackExercise(name: string, exerciseId = ''): boolean {
  const text = `${exerciseId} ${name}`.toLowerCase();
  return /lower.back|unterer rücken|rückenstrecker|back.extension|hyperextension|good.morning|barbell_deadlift|\bkreuzheben\b/.test(text);
}

/** Classifies an exercise for a given FocusGroup, with a clean fallback for custom exercises. */
export function classifyExerciseFocus(
  ex: Pick<Exercise, 'id' | 'name' | 'primaryMuscle'>,
  groupId: FocusGroupId,
): FocusKey | null {
  if (groupId === 'chest') {
    if (ex.primaryMuscle !== 'chest' && ex.primaryMuscle !== 'chest_upper') return null;
    const sec: ChestSection = chestSection(ex.name, ex.id, ex.primaryMuscle === 'chest_upper');
    if (sec === 'upper') return 'chest_upper';
    if (sec === 'middle') return 'chest_middle';
    if (sec === 'lower') return 'chest_lower';
    return 'chest_other';
  }
  if (groupId === 'shoulders') {
    if (ex.primaryMuscle === 'front_delts') return 'front_delts';
    if (ex.primaryMuscle === 'side_delts') return 'side_delts';
    if (ex.primaryMuscle === 'rear_delts') return 'rear_delts';
    return null;
  }
  if (groupId === 'back') {
    if (ex.primaryMuscle === 'lats') return 'back_width';
    if (ex.primaryMuscle === 'upper_back') return 'back_thickness';
    if (isLowerBackExercise(ex.name, ex.id)) return 'back_lower';
    return null;
  }
  if (groupId === 'core') {
    if (ex.primaryMuscle !== 'abs') return null;
    return classifyCoreFocus(ex.name, ex.id);
  }
  return null;
}

/** Maps an atlas region to the MuscleGroup values used in the exercise catalog. */
export function muscleGroupsForRegion(region: Region): MuscleGroup[] {
  switch (region) {
    case 'chest':
      return ['chest', 'chest_upper'];
    case 'lats':
      return ['lats'];
    case 'upper_back':
      return ['upper_back'];
    case 'traps':
      return ['upper_back'];
    case 'lower_back':
      return ['hamstrings', 'glutes', 'upper_back'];
    case 'front_delts':
      return ['front_delts'];
    case 'side_delts':
      return ['side_delts'];
    case 'rear_delts':
      return ['rear_delts'];
    case 'biceps':
      return ['biceps'];
    case 'triceps':
      return ['triceps'];
    case 'forearms':
      return ['biceps'];
    case 'abs':
    case 'obliques':
      return ['abs'];
    case 'glutes':
      return ['glutes'];
    case 'quads':
      return ['quads'];
    case 'hamstrings':
      return ['hamstrings'];
    case 'adductors':
      return ['adductors'];
    case 'calves':
      return ['calves'];
  }
}

function aggregateDirect(entries: Area['direct']): FocusExerciseItem[] {
  const map = new Map<string, number>();
  for (const { entry } of entries) {
    map.set(entry.name, (map.get(entry.name) ?? 0) + entry.sets);
  }
  return [...map.entries()]
    .map(([name, sets]) => ({ name, sets }))
    .sort((a, b) => b.sets - a.sets);
}

/**
 * Builds the Schwerpunkt visual balance breakdown for Chest, Shoulders, Back, or Core.
 * Returns `null` for non-split muscles (Biceps, Triceps, Quads, Calves, etc.).
 */
export function buildFocusBreakdown(
  region: Region,
  summary: Summary,
  lang: 'de' | 'en' = 'de',
): FocusBreakdown | null {
  const groupId = getFocusGroupForRegion(region);
  if (!groupId) return null;
  const isEn = lang === 'en';
  const getRow = (id: Region) => summary.rows.find((r) => r.id === id);

  if (groupId === 'chest') {
    const chestRow = getRow('chest');
    const direct = chestRow?.direct ?? [];
    const buckets: Record<'chest_upper' | 'chest_middle' | 'chest_lower' | 'chest_other', Area['direct']> = {
      chest_upper: [],
      chest_middle: [],
      chest_lower: [],
      chest_other: [],
    };
    for (const item of direct) {
      const sec = item.entry.chestSection ?? chestSection(item.entry.name);
      if (sec === 'upper') buckets.chest_upper.push(item);
      else if (sec === 'middle') buckets.chest_middle.push(item);
      else if (sec === 'lower') buckets.chest_lower.push(item);
      else buckets.chest_other.push(item);
    }

    const specs: Array<{ key: 'chest_upper' | 'chest_middle' | 'chest_lower' | 'chest_other'; de: string; en: string; shortDe: string; shortEn: string; fallback?: boolean }> = [
      { key: 'chest_upper', de: 'Obere Brust', en: 'Upper chest', shortDe: 'Obere', shortEn: 'Upper' },
      { key: 'chest_middle', de: 'Mittlere Brust', en: 'Middle chest', shortDe: 'Mittlere', shortEn: 'Middle' },
      { key: 'chest_lower', de: 'Untere Brust', en: 'Lower chest', shortDe: 'Untere', shortEn: 'Lower' },
      { key: 'chest_other', de: 'Allgemein', en: 'General', shortDe: 'Allgemein', shortEn: 'General', fallback: true },
    ];

    const rows: FocusRow[] = specs
      .map((s) => {
        const exercises = aggregateDirect(buckets[s.key]);
        const sets = exercises.reduce((sum, e) => sum + e.sets, 0);
        return {
          key: s.key,
          label: isEn ? s.en : s.de,
          shortLabel: isEn ? s.shortEn : s.shortDe,
          sets,
          exercises,
          isActiveRegion: false,
          isFallback: s.fallback,
        };
      })
      .filter((r) => !r.isFallback || r.sets > 0);

    return {
      groupId,
      title: isEn ? 'Chest emphasis' : 'Brust-Schwerpunkte',
      subtitle: isEn ? 'Direct sets across chest angles' : 'Direkte Sätze nach Winkel & Schwerpunkt',
      rows,
      maxSets: Math.max(1, ...rows.map((r) => r.sets)),
      defaultFilterKey: 'all',
    };
  }

  if (groupId === 'shoulders') {
    const specs: Array<{ regionId: 'front_delts' | 'side_delts' | 'rear_delts'; de: string; en: string; shortDe: string; shortEn: string }> = [
      { regionId: 'front_delts', de: 'Vordere Schulter', en: 'Front delts', shortDe: 'Vordere', shortEn: 'Front' },
      { regionId: 'side_delts', de: 'Seitliche Schulter', en: 'Side delts', shortDe: 'Seitliche', shortEn: 'Side' },
      { regionId: 'rear_delts', de: 'Hintere Schulter', en: 'Rear delts', shortDe: 'Hintere', shortEn: 'Rear' },
    ];
    const rows: FocusRow[] = specs.map((s) => {
      const r = getRow(s.regionId);
      const exercises = aggregateDirect(r?.direct ?? []);
      return {
        key: s.regionId,
        label: isEn ? s.en : s.de,
        shortLabel: isEn ? s.shortEn : s.shortDe,
        sets: exercises.reduce((sum, e) => sum + e.sets, 0),
        exercises,
        isActiveRegion: region === s.regionId,
      };
    });
    return {
      groupId,
      title: isEn ? 'Shoulder balance' : 'Schulter-Schwerpunkte',
      subtitle: isEn ? 'Direct sets across all three heads' : 'Direkte Sätze über alle drei Anteile',
      rows,
      maxSets: Math.max(1, ...rows.map((r) => r.sets)),
      defaultFilterKey: region as FocusKey,
    };
  }

  if (groupId === 'back') {
    const latsDirect = getRow('lats')?.direct ?? [];
    const upperDirect = getRow('upper_back')?.direct ?? [];
    const lowerDirectRaw = getRow('lower_back')?.direct ?? [];
    // Also surface logged lower-back exercises (e.g. back_extension_lower_back, good mornings, deadlifts)
    const lowerExtra: Area['direct'] = [];
    for (const r of summary.rows) {
      if (r.id === 'lower_back') continue;
      for (const item of r.direct) {
        if (isLowerBackExercise(item.entry.name)) {
          lowerExtra.push(item);
        }
      }
    }
    const lowerDirect = [...lowerDirectRaw, ...lowerExtra];

    const specs: Array<{
      key: 'back_width' | 'back_thickness' | 'back_lower';
      regionId: Region;
      de: string;
      en: string;
      shortDe: string;
      shortEn: string;
      direct: Area['direct'];
    }> = [
      { key: 'back_width', regionId: 'lats', de: 'Breite (Lat)', en: 'Width (Lats)', shortDe: 'Breite', shortEn: 'Width', direct: latsDirect },
      { key: 'back_thickness', regionId: 'upper_back', de: 'Dichte / Oberer Rücken', en: 'Thickness / Upper back', shortDe: 'Oberer Rücken', shortEn: 'Upper back', direct: upperDirect },
      { key: 'back_lower', regionId: 'lower_back', de: 'Unterer Rücken', en: 'Lower back', shortDe: 'Unterer Rücken', shortEn: 'Lower back', direct: lowerDirect },
    ];

    const rows: FocusRow[] = specs.map((s) => {
      const exercises = aggregateDirect(s.direct);
      return {
        key: s.key,
        label: isEn ? s.en : s.de,
        shortLabel: isEn ? s.shortEn : s.shortDe,
        sets: exercises.reduce((sum, e) => sum + e.sets, 0),
        exercises,
        isActiveRegion: region === s.regionId,
      };
    });

    const defaultFilterKey: FocusKey =
      region === 'lats' ? 'back_width' : region === 'upper_back' ? 'back_thickness' : 'back_lower';

    return {
      groupId,
      title: isEn ? 'Back emphasis' : 'Rücken-Schwerpunkte',
      subtitle: isEn ? 'Direct sets across width, thickness & lower back' : 'Direkte Sätze nach Breite, Dichte & unterem Rücken',
      rows,
      maxSets: Math.max(1, ...rows.map((r) => r.sets)),
      defaultFilterKey,
    };
  }

  // Core / Abs & Obliques
  const absDirect = getRow('abs')?.direct ?? [];
  const obliqueDirect = getRow('obliques')?.direct ?? [];
  const buckets: Record<'core_straight' | 'core_oblique' | 'core_stability' | 'core_other', Area['direct']> = {
    core_straight: [],
    core_oblique: [...obliqueDirect],
    core_stability: [],
    core_other: [],
  };
  for (const item of absDirect) {
    const k = classifyCoreFocus(item.entry.name);
    buckets[k].push(item);
  }

  const coreSpecs: Array<{ key: 'core_straight' | 'core_oblique' | 'core_stability' | 'core_other'; de: string; en: string; shortDe: string; shortEn: string; fallback?: boolean }> = [
    { key: 'core_straight', de: 'Gerade', en: 'Straight abs', shortDe: 'Gerade', shortEn: 'Straight' },
    { key: 'core_oblique', de: 'Seitliche / Rotation', en: 'Obliques / Rotation', shortDe: 'Rotation', shortEn: 'Obliques' },
    { key: 'core_stability', de: 'Stabilität', en: 'Stability', shortDe: 'Stabilität', shortEn: 'Stability' },
    { key: 'core_other', de: 'Allgemein', en: 'General', shortDe: 'Allgemein', shortEn: 'General', fallback: true },
  ];

  const rows: FocusRow[] = coreSpecs
    .map((s) => {
      const exercises = aggregateDirect(buckets[s.key]);
      return {
        key: s.key,
        label: isEn ? s.en : s.de,
        shortLabel: isEn ? s.shortEn : s.shortDe,
        sets: exercises.reduce((sum, e) => sum + e.sets, 0),
        exercises,
        isActiveRegion:
          (region === 'abs' && s.key === 'core_straight') ||
          (region === 'obliques' && s.key === 'core_oblique'),
        isFallback: s.fallback,
      };
    })
    .filter((r) => !r.isFallback || r.sets > 0);

  return {
    groupId,
    title: isEn ? 'Core emphasis' : 'Core-Schwerpunkte',
    subtitle: isEn ? 'Direct sets by movement function' : 'Direkte Sätze nach Funktion',
    rows,
    maxSets: Math.max(1, ...rows.map((r) => r.sets)),
    defaultFilterKey: region === 'obliques' ? 'core_oblique' : 'all',
  };
}

/**
 * Filters active (non-archived) catalog & custom exercises matching a region,
 * optional Schwerpunkt focus key, and optional equipment filter.
 */
export function filterExercisesForAtlasRegion(params: {
  exercises: Exercise[];
  region: Region;
  focusKey?: FocusKey | 'all';
  equipment?: EquipmentCategory | 'all';
}): Exercise[] {
  const { exercises, region, focusKey = 'all', equipment = 'all' } = params;
  const groupId = getFocusGroupForRegion(region);

  const active = exercises.filter((ex) => !ex.isArchived);

  const matchesRegionOrFocus = active.filter((ex) => {
    if (groupId) {
      const classified = classifyExerciseFocus(ex, groupId);
      if (!classified) return false;
      if (focusKey === 'all') return true;
      return classified === focusKey;
    }

    // Non-split regions: match primaryMuscle cleanly
    const allowedMuscles = muscleGroupsForRegion(region);
    if (region === 'traps') {
      return /shrug|nacken|trapez/i.test(`${ex.id} ${ex.name}`);
    }
    if (region === 'forearms') {
      return /wrist|unterarm|forearm|reverse_curl|hammer/i.test(`${ex.id} ${ex.name}`);
    }
    return allowedMuscles.includes(ex.primaryMuscle);
  });

  const byEquipment =
    equipment === 'all'
      ? matchesRegionOrFocus
      : matchesRegionOrFocus.filter((ex) => inferExerciseEquipment(ex) === equipment);

  // Custom exercises first? No — keep catalog clean and sort custom alongside alphabetically,
  // prioritizing primary matches cleanly.
  return [...byEquipment].sort((a, b) => {
    if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1;
    return a.name.localeCompare(b.name, 'de');
  });
}

export interface RegionPlanSummary {
  plannedExerciseIds: string[];
  templateCodes: string[];
}

/**
 * Summarizes which matching exercises for an atlas region are already part of
 * the user's current training plan templates.
 */
export function summarizeRegionPlan(params: {
  exercises: Exercise[];
  templates: WorkoutTemplate[];
  formatTemplateLabel?: (label: string) => string;
}): RegionPlanSummary {
  const { exercises, templates, formatTemplateLabel } = params;
  const sorted = [...templates].sort((a, b) => a.order - b.order);
  const plannedExerciseIds: string[] = [];
  const matchedTemplateIds = new Set<string>();

  for (const ex of exercises) {
    let inPlan = false;
    for (const tpl of sorted) {
      if (tpl.slots.some((s) => s.primaryExerciseId === ex.id)) {
        inPlan = true;
        matchedTemplateIds.add(tpl.id);
      }
    }
    if (inPlan) plannedExerciseIds.push(ex.id);
  }

  const templateCodes: string[] = [];
  for (const tpl of sorted) {
    if (!matchedTemplateIds.has(tpl.id)) continue;
    const code = formatTemplateLabel ? formatTemplateLabel(tpl.code) : tpl.code;
    if (!templateCodes.includes(code)) templateCodes.push(code);
  }

  return { plannedExerciseIds, templateCodes };
}

/**
 * Sorts exercises so those already in the user's current plan appear first,
 * preserving relative order within planned and unplanned groups.
 */
export function sortExercisesPlannedFirst(
  exercises: Exercise[],
  templates: WorkoutTemplate[],
): Exercise[] {
  if (templates.length === 0 || exercises.length <= 1) return exercises;
  const plannedIds = new Set<string>();
  for (const tpl of templates) {
    for (const slot of tpl.slots) {
      plannedIds.add(slot.primaryExerciseId);
    }
  }
  return [...exercises].sort((a, b) => {
    const aIn = plannedIds.has(a.id) ? 0 : 1;
    const bIn = plannedIds.has(b.id) ? 0 : 1;
    return aIn - bIn;
  });
}

/** Returns the localized short label for a FocusKey (for compact exercise subtitles). */
export function focusShortLabel(key: FocusKey | null, lang: 'de' | 'en' = 'de'): string | null {
  if (!key) return null;
  const isEn = lang === 'en';
  const map: Record<FocusKey, [string, string]> = {
    chest_upper: ['Obere Brust', 'Upper chest'],
    chest_middle: ['Mittlere Brust', 'Middle chest'],
    chest_lower: ['Untere Brust', 'Lower chest'],
    chest_other: ['Allgemein', 'General'],
    front_delts: ['Vordere Schulter', 'Front delts'],
    side_delts: ['Seitliche Schulter', 'Side delts'],
    rear_delts: ['Hintere Schulter', 'Rear delts'],
    back_width: ['Breite (Lat)', 'Width (Lats)'],
    back_thickness: ['Oberer Rücken', 'Upper back'],
    back_lower: ['Unterer Rücken', 'Lower back'],
    core_straight: ['Gerade', 'Straight abs'],
    core_oblique: ['Rotation / Seitlich', 'Obliques'],
    core_stability: ['Stabilität', 'Stability'],
    core_other: ['Allgemein', 'General'],
  };
  return isEn ? map[key][1] : map[key][0];
}

export function equipmentLabel(eq: EquipmentCategory | 'all', lang: 'de' | 'en' = 'de'): string {
  const isEn = lang === 'en';
  switch (eq) {
    case 'all':
      return isEn ? 'All' : 'Alle';
    case 'machine':
      return isEn ? 'Machine' : 'Maschine';
    case 'dumbbell':
      return isEn ? 'Dumbbell' : 'Kurzhantel';
    case 'barbell':
      return isEn ? 'Barbell / EZ' : 'Langhantel / SZ';
    case 'cable':
      return isEn ? 'Cable' : 'Kabel';
    case 'bodyweight':
      return isEn ? 'Bodyweight' : 'Körpergewicht';
    case 'band':
      return isEn ? 'Band' : 'Widerstandsband';
  }
}
