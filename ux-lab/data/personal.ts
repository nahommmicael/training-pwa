import { copy as t } from './copy';
import { exercise, type Slot } from './catalog';
export type Personal = {
  kit: string[];
  custom: Record<string, { name: string; measure: keyof typeof t.measureTypes; gear: string }>;
};
export const kitLabels: Record<string, string> = Object.assign(
  {},
  ...t.gearGroups.map((g) => g.items),
);
export function describe(d: Personal, id: string) {
  const item = d.custom[id];
  return item ? { name: item.name, muscle: t.own } : exercise(id);
}
export function prescription(d: Personal, slot: Slot) {
  const item = d.custom[slot.primaryExerciseId];
  return item?.measure === 'time'
    ? t.sets(slot.targetSets)
    : slot.targetSets + ' × ' + slot.minReps + '–' + slot.maxReps;
}
export function detail(d: Personal, id: string) {
  const item = d.custom[id];
  return (
    item &&
    [
      t.measureTypes[item.measure],
      Object.hasOwn(kitLabels, item.gear) ? kitLabels[item.gear] : item.gear,
    ]
      .filter(Boolean)
      .join(' · ')
  );
}
