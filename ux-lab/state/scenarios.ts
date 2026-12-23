import { template } from '../data/catalog';
import { required } from '../data/equipment';
import { blank, goals, places, practice } from './planning';

export const profiles = [
  'Neuer Nutzer',
  'Lea',
  'Sam',
  'Toni',
  'Kim',
  'Bestehender Nutzer',
  'Freier Trainingsplan',
  'Jo',
  'Alex',
];
export function scenario(id: number) {
  if (id === 0) return blank();
  if (id === 5) return blank('split');
  if (id === 6) return blank('free');
  const days = id === 2 ? [1, 5] : id === 4 ? [1, 3, 6] : id >= 7 ? [0, 2, 4] : [0, 3];
  const d = {
    ...blank(),
    days,
    frequency: days.length,
    place: places[0],
    duration: [1, 4, 7].includes(id) ? 45 : 60,
    goal: goals[+[2, 7, 8].includes(id)],
    experience: practice[id === 1 ? 0 : id === 7 ? 1 : 2],
  };
  for (const key of required(template(days.length === 2 ? 'two' : 'three')))
    d.available[key] = 'Vorhanden';
  if (id === 2) d.available.incline_chest_press = 'Fehlt';
  if (id === 3)
    for (const key of ['lat_machine', 'lat_pulldown_wide', 'close_grip_pulldown'])
      d.available[key] = 'Fehlt';
  if (id === 7) {
    d.available.seated_leg_curl = 'Fehlt';
    d.available.lying_leg_curl = 'Vorhanden';
  }
  return d;
}
