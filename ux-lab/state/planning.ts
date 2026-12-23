import { catalog, estimate, template, type Level, type Plan, type Template } from '../data/catalog';
import { allowed, gear, machine, usable, type Equipment } from '../data/equipment';

import { recovery } from './calendar';
import { copy as t } from '../data/copy';
import type { Personal } from '../data/personal';
export const places = ['Fitnessstudio', 'Zuhause', 'Beides'];
export const practice = [
  'Ich fange gerade an.',
  'Ich steige nach einer Pause wieder ein.',
  'Ich trainiere regelmäßig.',
  'Ich bin mir unsicher.',
];
export const goals = [
  'Allgemeine Kraft und Fitness',
  'Ausgewogener Muskelaufbau',
  'Fokus Oberkörper & V-Form',
  'Fokus Unterkörper & Gesäß',
];
export const bodyForms = ['Neutral', 'Männlich', 'Weiblich'] as const;
export type BodyForm = (typeof bodyForms)[number];
export const minutes = [30, 45, 60, 75, 90];
export type Draft = Personal &
  Equipment & {
    kind: Template | 'guided' | 'free';
    names: Record<string, string>;
    days: number[];
    frequency: number;
    place: string;
    studio: string;
    duration: number;
    experience: string;
    goal: string;
    bodyForm?: BodyForm;
    basis: boolean;
    exercises: string[];
    face: boolean;
    blockedReverse: boolean;
  };
export function blank(kind: Draft['kind'] = 'guided'): Draft {
  const days = kind === 'guided' || kind === 'free' ? [] : template(kind).days;
  return {
    kind,
    days,
    frequency: days.length,
    place: '',
    studio: '',
    duration: 0,
    experience: '',
    goal: goals[0],
    basis: false,
    kit: [],
    custom: {},
    available: {},
    avoid: [],
    movements: [],
    swaps: {},
    names: {},
    exercises: [],
    face: false,
    blockedReverse: false,
  };
}
export function weekProblem(d: Draft) {
  if (!places.includes(d.place)) return 'Wähle deinen Trainingsort.';
  if (d.place === places[1] || (d.place === places[2] && d.studio === 'Nein'))
    return 'Für zu Hause haben wir noch keinen geprüften Vorschlag.';
  if (d.place === places[2] && d.studio !== 'Ja') return 'Bestätige bitte die Termine im Studio.';
  if (!d.frequency) return 'Wie oft möchtest du trainieren?';
  if (![2, 3, 4].includes(d.frequency))
    return 'Wir können derzeit zwei, drei oder vier Studiotage empfehlen.';
  if (
    d.days.some((n, i) => !Number.isInteger(n) || n < 0 || n > 6 || (i > 0 && n <= d.days[i - 1]))
  )
    return t.check;
  if (d.days.length && d.days.length !== d.frequency)
    return 'Wähle genau ' + d.frequency + ' Tage oder lass die Auswahl offen.';
  if (!minutes.includes(d.duration)) return 'Wähle deine Zeit pro Einheit.';
  if (d.duration < 45)
    return 'Für unsere kürzeste Empfehlung solltest du bis zu 45 Minuten einplanen.';
  return '';
}
export function guidedTemplate(frequency: number, goal: string): Template {
  if (frequency === 4) {
    if (goal === goals[3]) return 'glute_four';
    if (goal === goals[2]) return 'split';
    return 'upper_lower';
  }
  if (frequency === 3) {
    return goal === goals[3] ? 'glute_three' : 'three';
  }
  return 'two';
}

export function evaluate(d: Draft) {
  const guided = d.kind === 'guided';
  const build = guided && d.experience === practice[2] && d.goal !== goals[0];
  const fallback = build && d.duration < (d.frequency >= 3 ? 50 : 55);
  const level: Level =
    guided && d.experience !== practice[2] ? 'Einstieg' : build && !fallback ? 'Aufbau' : 'Basis';
  const kind = d.kind === 'guided' ? guidedTemplate(d.frequency, d.goal) : d.kind;
  let plan: Plan;
  if (kind === 'free') {
    const slots = d.exercises
      .filter((id) => catalog.has(id) || Object.hasOwn(d.custom, id))
      .map((id, i) => ({
        primaryExerciseId: id,
        slotId: 'F' + i,
        alternativeExerciseIds: [],
        targetSets: 2,
        minReps: 8,
        maxReps: 12,
        restSeconds: 90,
      }));
    plan = {
      name: '',
      days: d.days,
      level: 'Eigener Plan',
      units: [
        {
          name: '',
          code: 'A',
          slots,
          time: d.exercises.some((id) => d.custom[id]) ? t.noDuration : estimate(slots).text,
        },
      ],
    };
  } else plan = template(kind, level);
  plan.days = [...d.days];
  plan.name = d.names.plan ?? plan.name;
  let issue = guided ? weekProblem(d) : '';
  if (guided && (!practice.includes(d.experience) || !goals.includes(d.goal)))
    issue ||= 'Prüfe deine Erfahrung und dein Ziel.';
  if (!d.days.length || d.days.length !== d.frequency)
    issue ||= 'Bestätige die Trainingstage deiner Woche.';
  if (kind !== 'free' && plan.units.length !== d.frequency)
    issue ||= 'Die Häufigkeit passt nicht zur Vorlage.';
  if (!plan.name.trim() || plan.units.some((u) => !(d.names[u.code] ?? u.name).trim()))
    issue ||= 'Gib deinem Plan und jeder Einheit einen Namen.';
  if (
    !plan.units[0].slots.length ||
    (kind === 'free' && plan.units[0].slots.length !== d.exercises.length)
  )
    issue ||= 'Füge mindestens eine Übung hinzu.';
  const changes: { key: string; from: string; to: string }[] = [];
  const conflicts: { key: string; id: string; options: string[]; unknown: boolean }[] = [];
  for (const u of plan.units) {
    u.name = d.names[u.code] ?? u.name;
    for (const slot of u.slots) {
      const { slotId: key, primaryExerciseId: id, alternativeExerciseIds: alts } = slot;
      if (kind === 'split' && id === 'reverse_pec_deck') {
        if (d.face) {
          changes.push({ key, from: id, to: 'face_pulls' });
          slot.primaryExerciseId = 'face_pulls';
          slot.alternativeExerciseIds = [];
        } else if (d.blockedReverse)
          issue ||= 'Für Reverse Butterfly in Torso B fehlt noch eine Alternative.';
      }
      if (!guided || !Object.hasOwn(gear, machine(id))) continue;
      const status = d.available[machine(id)];
      const unknown = !status || status === 'Unsicher';
      const options = alts.filter(
        (a) =>
          allowed(d, a) && !['Fehlt', 'Passt für mich nicht'].includes(d.available[machine(a)]),
      );
      const swap = d.swaps[key];
      if (!unknown && options.includes(swap) && usable(d, swap)) {
        changes.push({ key, from: id, to: swap });
        slot.primaryExerciseId = swap;
      } else if (!usable(d, id)) conflicts.push({ key, id, options, unknown });
    }
    if (guided) {
      const time = estimate(u.slots, level === 'Einstieg');
      u.time = time.text;
      if (time.max > d.duration) issue ||= 'Die geschätzte Dauer überschreitet deine Zeit.';
    }
  }
  const caution = recovery(d.days, d.kind);
  const ready = !issue && !conflicts.length && (!fallback || d.basis);
  return {
    plan,
    issue,
    conflicts,
    changes,
    ready,
    fallback,
    caution,
    recommended: guided && ready && !caution,
  };
}
