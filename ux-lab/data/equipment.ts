import { alternatives, type Plan } from './catalog';

export const groups = ['Beine', 'Oberkörper', 'Ergänzende Übungen'];
// Several exercises can share one physical machine.
export const machine = (id: string) => (id === 'leg_press_high' ? 'leg_press_mid' : id);
export const gear: Record<string, [string, number, string]> = {
  leg_press_mid: [
    'Beinpresse',
    0,
    'Du sitzt mit dem Rücken am Polster und drückst eine große Fußplatte weg. Die Füße stehen mittig oder etwas höher.',
  ],
  seated_leg_curl: [
    'Beinbeuger im Sitzen',
    0,
    'Ein Polster hält die Oberschenkel. Mit den Fersen ziehst du eine Rolle unter den Sitz.',
  ],
  horizontal_chest_press: [
    'Brustpresse',
    1,
    'Du sitzt aufrecht und drückst zwei Griffe auf Brusthöhe gerade nach vorn.',
  ],
  incline_chest_press: [
    'Schrägbrustpresse',
    1,
    'Die Rückenlehne ist geneigt. Du drückst die Griffe schräg nach oben.',
  ],
  chest_supported_machine_row: [
    'Rudermaschine',
    1,
    'Die Brust liegt am Polster. Du ziehst die breiten Griffe zu dir.',
  ],
  lat_machine: [
    'Latzugmaschine',
    1,
    'Die Oberschenkel liegen unter den Polstern. Du ziehst zwei Hebel von oben zur Brust.',
  ],
  machine_lateral_raise: [
    'Seithebemaschine',
    2,
    'Die Oberarme liegen seitlich an Polstern, die du nach außen anhebst.',
  ],
  ab_crunch_machine: [
    'Bauchmaschine',
    2,
    'Im Sitzen rollst du den Oberkörper gegen ein Brust- oder Schulterpolster ein.',
  ],
  standing_calf_raise: [
    'Wadenmaschine im Stehen',
    2,
    'Unter Schulterpolstern hebst du die Fersen auf einer erhöhten Standfläche.',
  ],
  hack_squat: [
    'Hackenschmidt-Presse',
    0,
    'Rücken und Schultern liegen am geführten Schlitten. Beide Füße stehen auf der Plattform.',
  ],
  lying_leg_curl: [
    'Beinbeuger im Liegen',
    0,
    'Auf dem Bauch liegend ziehst du die Rolle mit den Fersen nach oben.',
  ],
  seated_cable_row_close: [
    'Ruderzug mit engem Griff',
    1,
    'Sitzender Kabelzug mit engem Griff. Die Bruststütze entfällt. Der breite Rückenmuskel arbeitet stärker.',
  ],
  lat_pulldown_wide: [
    'Latzug mit Stange',
    1,
    'Hoher Kabelzug mit Sitz, Beinpolster und langer Stange für einen mittelweiten Griff.',
  ],
  close_grip_pulldown: [
    'Latzug mit engem Griff',
    1,
    'Hoher Kabelzug mit Sitz, Beinpolster und engem Parallelgriff.',
  ],
  incline_db_lateral_raise: [
    'Kurzhanteln und Schrägbank',
    2,
    'Verstellbare Bank und zwei Kurzhanteln. Das Gewicht gilt je Hand.',
  ],
  kneeling_cable_crunch: [
    'Kabelzug mit Seil',
    2,
    'Hohe Rolle mit Seil. Du kannst dich davor hinknien und den Oberkörper einrollen.',
  ],
  leg_press_calf_raise: [
    'Beinpresse für Wadenheben',
    2,
    'Die Fußplatte muss sich ausdrücklich für Wadenheben eignen.',
  ],
  hip_thrust_machine: [
    'Hip-Thrust-Maschine / Bank',
    0,
    'Geführte Hip-Thrust-Maschine oder stabile Flachbank mit Langhantel & Polster.',
  ],
  hip_abduction_machine: [
    'Abduktoren-Maschine',
    0,
    'Sitzmaschine für die äußere Hüft- und Gesäßmuskulatur.',
  ],
};
const movement: Record<string, string> = {};
for (const [id, alts] of Object.entries(alternatives)) {
  const key = movement[machine(id)] ?? machine(id);
  for (const item of [id, ...alts]) movement[item] = movement[item] ?? key;
}
export const family = (id: string) => movement[id] ?? id;
export const statuses = ['Vorhanden', 'Fehlt', 'Unsicher', 'Passt für mich nicht'] as const;
export type Status = (typeof statuses)[number];
export type Equipment = {
  available: Record<string, Status>;
  avoid: string[];
  movements: string[];
  swaps: Record<string, string>;
};
export const required = (plan: Plan) => [
  ...new Set(plan.units.flatMap((u) => u.slots.map((s) => machine(s.primaryExerciseId)))),
];
export function allowed(e: Equipment, id: string) {
  return (
    !e.avoid.includes(id) &&
    !e.movements.includes(family(id)) &&
    (id !== 'leg_press_calf_raise' || e.available.leg_press_mid === 'Vorhanden')
  );
}
export const usable = (e: Equipment, id: string) =>
  allowed(e, id) && e.available[machine(id)] === 'Vorhanden';
export const focus: Record<string, string> = {
  horizontal_chest_press: 'Du drückst gerade nach vorne. Der Fokus auf der oberen Brust nimmt ab.',
  incline_chest_press: 'Du drückst schräg nach oben. Der Fokus verlagert sich auf die obere Brust.',
  leg_press_mid:
    'Die mittlere Fußposition verlagert den Schwerpunkt vom Gesäß auf die vorderen Oberschenkel.',
};
