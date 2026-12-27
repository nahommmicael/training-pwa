import { inferExerciseEquipment, type Exercise } from '../types/training';
import { toDisplayWeight, type MassUnit } from './weightUnits';

const discs = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lbs: [45, 35, 25, 10, 5, 2.5] };
export const barOptions = { kg: [20, 15, 10, 0], lbs: [45, 35, 25, 0] };

export function plateBase(ex: Exercise, unit: MassUnit, female = false) {
  const bar = inferExerciseEquipment(ex) === 'barbell';
  const sled = ex.setup.plateLoaded ?? (/^(leg_press|single_leg_press|hack_squat|pendulum_squat|smith_|hip_thrust_machine|t_bar_row|calf_raise_seated)/.test(ex.id)
    || /plate[- ]?loaded|scheibenbeladen|schlitten/i.test(ex.name));
  if (ex.isTimeBased || ex.weightUnit !== 'total' || (!bar && !sled)) return undefined;
  const ez = /ez_|_ez|sz[- ]|preacher_curl/i.test(ex.id + ' ' + ex.name);
  return ex.setup.plateBase?.[unit] ?? barOptions[unit][sled ? 3 : ez ? 2 : female ? 1 : 0];
}

// Standard matched pairs, unlimited inventory. Work in hundredths of the selected unit.
export function calculatePlates(targetKg: number, base: number, unit: MassUnit) {
  const target = Math.round(toDisplayWeight(targetKg, unit) * 100);
  const empty = Math.round(base * 100);
  const step = discs[unit].at(-1)! * 200;
  const load = Math.max(0, target - empty);
  const pairs = Math.floor((load + step / 2 - 1) / step);
  let side = pairs * step / 2;
  const perSide = discs[unit].flatMap(weight => {
    const count = Math.floor(side / (weight * 100));
    side -= count * weight * 100;
    return count ? [{ weight, count }] : [];
  });
  const result = empty + pairs * step;
  return { perSide, total: result / 100, exact: result === target };
}
