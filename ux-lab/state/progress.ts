import type { MuscleGroup } from '../../src/types/training';
import { catalog, template, type LabSessionMode, type Unit } from '../data/catalog';
import type { Personal } from '../data/personal';
import { monday } from './calendar';

import {regions, type Region,type Period} from '../../shared/atlas/data';
export * from '../../shared/atlas/data';
const region = (muscle: MuscleGroup): Region => (muscle === 'chest_upper' ? 'chest' : muscle);

// Honest secondary involvement for the four extended anatomical regions without inflating direct sets.
const extraSecondary: Partial<Record<string, Region[]>> = {
  ab_crunch_machine: ['obliques'],
  kneeling_cable_crunch: ['obliques'],
  captain_chair_leg_raise: ['obliques'],
  reverse_crunch: ['obliques'],
  one_arm_db_row: ['obliques', 'traps', 'forearms'],
  bulgarian_split_squat: ['obliques'],
  goblet_squat: ['obliques', 'lower_back'],
  smith_squat: ['obliques', 'lower_back'],
  db_rdl: ['lower_back', 'traps', 'forearms'],
  glute_hyperextension: ['lower_back'],
  seated_cable_row_close: ['lower_back', 'traps', 'forearms'],
  chest_supported_db_row: ['traps', 'forearms'],
  chest_supported_machine_row: ['traps', 'forearms'],
  reverse_pec_deck: ['traps'],
  face_pulls: ['traps'],
  cable_lateral_raise: ['traps'],
  machine_lateral_raise: ['traps'],
  incline_db_lateral_raise: ['traps'],
  lat_pulldown_wide: ['forearms'],
  lat_machine: ['forearms'],
  assisted_pullup: ['forearms'],
  close_grip_pulldown: ['forearms'],
  assisted_chinup: ['forearms'],
  preacher_curl: ['forearms'],
  incline_db_curl: ['forearms'],
  bayesian_cable_curl: ['forearms'],
  cable_rope_hammer_curl: ['forearms'],
  smith_rdl: ['lower_back', 'forearms'],
  single_arm_lat_pulldown: ['forearms'],
  single_arm_cable_row: ['obliques', 'traps', 'forearms'],
  cable_bicep_curl: ['forearms'],
  cable_pull_through: ['lower_back'],
  cable_woodchopper: ['obliques'],
  cable_pallof_press: ['obliques'],
  side_plank: ['obliques'],
  barbell_sumo_deadlift: ['lower_back', 'traps', 'forearms'],
  db_reverse_lunges: ['obliques'],
  barbell_good_morning: ['lower_back'],
  kettlebell_swing: ['lower_back', 'forearms'],
  barbell_shrugs: ['traps', 'forearms'],
  back_extension_lower_back: ['lower_back'],
  ez_reverse_curl: ['forearms'],
  wrist_curl_db: ['forearms'],
};

export type Reading = { kg: number; reps: number; station: string };
export type Entry = {
  id: string;
  name: string;
  main?: Region;
  secondary?: Region[];
  sets: number;
  first?: Reading;
  rest: number;
};
export type Session = {
  id?: string;
  weeklyGoal?: number;
  separate?: boolean;
  day: number;
  unit: string;
  mode?: LabSessionMode;
  extra?: boolean;
  source: 'example' | 'simulation' | 'legacy';
  entries: Entry[];
};
export type Progress = {
  anchor?: number;
  records?: Session[];
  removed?: string[];
  sequence?: number;
  hideBody?: boolean;
  period?: Period;
  liveFox?: boolean;
  flat?: boolean;
  female?: boolean;
};

// Freeze the mapping at completion. Unknown custom movements never get a guessed muscle.
export function capture(
  day: number,
  unit: Unit,
  mode: LabSessionMode,
  extra = false,
  custom: Personal['custom'] = {},
): Session {
  return {
    day,
    unit: unit.name,
    mode,
    extra,
    source: 'simulation',
    entries: unit.slots.map(({ primaryExerciseId: id, targetSets: sets, restSeconds: rest }) => {
      const ex = catalog.get(id);
      const main = ex && region(ex.primaryMuscle);
      const secondary =
        ex &&
        [...new Set([...ex.secondaryMuscles.map(region), ...(extraSecondary[id] ?? [])])].filter(
          (key) => key !== main,
        );
      return {
        id,
        name: ex?.name ?? custom[id]?.name ?? 'Eigene Übung',
        sets,
        rest,
        main,
        secondary,
      };
    }),
  };
}

// A closed, dated history for the existing member only. No fictional measurements for new plans.
function sampleReading(id: string, week: number): Reading | undefined {
  const block = Math.floor(week / 4);
  switch (id) {
    case 'incline_chest_press':
      return {
        kg: 40 + block * 2.5,
        reps: [8, 9, 10, 10][week % 4],
        station: 'Brustpresse · Sitz 4',
      };
    case 'leg_press_mid':
      return {
        kg: 110 + block * 5,
        reps: [9, 10, 10, 12][week % 4],
        station: 'Beinpresse · Lehne 3',
      };
    case 'lat_pulldown_wide':
      return { kg: 45 + Math.floor(week / 3) * 2.5, reps: 10, station: 'Kabelzug · Polster 2' };
    case 'seated_cable_row_close':
      return {
        kg: 50,
        reps: [8, 8, 8, 8, 8, 8, 8, 8, 8, 9, 8, 9][week],
        station: 'Rudermaschine · Sitz 2',
      };
    case 'seated_leg_curl':
      return week === 11 ? { kg: 35, reps: 12, station: 'Beinbeuger · Rolle 3' } : undefined;
  }
}
function examples(anchor: number) {
  const plan = template('split');
  return Array.from({ length: 12 }, (_, week) =>
    plan.units.map((unit, i) => {
      const log = capture(anchor - (12 - week) * 7 + plan.days[i], unit, 'normal');
      log.source = 'example';
      log.id = 'example-' + log.day;
      log.weeklyGoal = plan.days.length;
      for (const entry of log.entries) {
        if (entry.id === 'seated_leg_curl' && i !== 3) continue;
        entry.first = sampleReading(entry.id, week);
      }
      return log;
    }),
  ).flat();
}
export const sessionKey = (log: Session) => log.id ?? log.source + '-' + log.day;

export function history(progress: Progress, days: number[]) {
  const index = new Map<string, Session>();
  const records = progress.records ?? [];
  if (progress.anchor !== undefined)
    for (const log of examples(progress.anchor)) index.set(sessionKey(log), log);
  for (const day of days) {
    if (!records.some((log) => log.source === 'simulation' && !log.separate && log.day === day))
      index.set('legacy-' + day, {
        day,
        source: 'legacy',
        unit: 'Früherer Abschluss',
        entries: [],
      });
  }
  for (const log of records) {
    // Older saved corrections used a day key. Restore the original example target.
    const key = sessionKey(log);
    const original = index.get(key);
    index.set(key, original?.source === 'example' ? { ...original, ...log } : log);
  }
  for (const id of progress.removed ?? []) index.delete(id);
  return [...index.values()].sort((a, b) => a.day - b.day);
}

// A new simulated session always gets its own identity, even on a previously logged day.
export function appendRecord(p: Progress, log: Session, goal?: number) {
  let sequence = (p.sequence ?? 0) + 1;
  while (p.records?.some((r) => r.id === 'log-' + sequence)) sequence++;
  return saveRecord({ ...p, sequence }, { ...log, id: 'log-' + sequence, weeklyGoal: goal });
}
export function saveRecord(p: Progress, log: Session): Progress {
  const records = [...(p.records ?? [])];
  const i = records.findIndex((r) => sessionKey(r) === sessionKey(log));
  if (i < 0) records.push(log);
  else records[i] = log;
  return { ...p, records };
}
export function removeRecord(p: Progress, log: Session): Progress {
  const id = sessionKey(log);
  return {
    ...p,
    records: p.records?.filter((row) => sessionKey(row) !== id),
    removed: log.source === 'example' ? [...(p.removed ?? []), id] : p.removed,
  };
}
export function weightSummary(readings: { kg: number }[]) {
  const average = (rows: { kg: number }[]) => rows.reduce((n, row) => n + row.kg, 0) / rows.length;
  const last = readings.slice(-7);
  const mean = last.length ? average(last) : undefined;
  const delta =
    readings.length >= 14
      ? Math.round((mean! - average(readings.slice(0, 7))) * 10) / 10
      : undefined;
  return { mean, delta, count: last.length };
}
export type WeekBucket = {
  goal?: number;
  extra: number;
  missing: boolean;
  start: number;
  count: number;
  sets: number;
  hit: boolean;
  partial: boolean;
  current: boolean;
};

/** Multi-week consistency overview (rest days inside a week never break a weekly streak). */
export function consistency(logs: Session[], end: number, goal: number, weeks = 12) {
  const currentMonday = monday(end);
  const byWeek = new Map<number, Session[]>();
  let totalSessions = 0;
  for (const log of logs) {
    if (log.day > end) continue;
    const week = monday(log.day);
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week)!.push(log);
    totalSessions++;
  }
  function bucket(start: number): WeekBucket {
    const rows = byWeek.get(start) ?? [];
    const current = start === currentMonday;
    const target = current ? goal : rows.filter((r) => !r.extra).at(-1)?.weeklyGoal;
    const count = rows.filter((r) => !r.extra).length;
    return {
      start,
      current,
      count,
      goal: target,
      extra: rows.length - count,
      missing: rows.some((r) => !r.entries.length),
      sets: rows.reduce((sum, r) => sum + r.entries.reduce((n, e) => n + e.sets, 0), 0),
      hit: !!target && count >= target,
      partial: !!target && count > 0 && count < target,
    };
  }
  const buckets = Array.from({ length: weeks }, (_, i) =>
    bucket(currentMonday - (weeks - 1 - i) * 7),
  );
  let streak = 0,
    bestStreak = 0,
    run = 0,
    prev = -Infinity;
  for (const week of [...byWeek.keys()].sort((a, b) => a - b)) {
    run = bucket(week).hit ? (week - prev === 7 ? run + 1 : 1) : 0;
    bestStreak = Math.max(run, bestStreak);
    prev = week;
  }
  for (let week = currentMonday - (bucket(currentMonday).hit ? 0 : 7); bucket(week).hit; week -= 7)
    streak++;
  return { buckets, streak, bestStreak, totalSessions };
}

export function est1RM(kg: number, reps: number) {
  if (kg <= 0 || reps <= 0) return 0;
  return reps === 1 ? kg : Math.round(kg * (1 + reps / 30) * 10) / 10;
}

export type Point = Reading & { day: number };
export type LiftStatus = 'record' | 'progressing' | 'plateau' | 'steady';
export function change(points: Point[]) {
  const last = points.at(-1)!;
  const prev = points.at(-2);
  const earlier = points.slice(0, -1);
  const atLoad = earlier.filter((p) => p.kg === last.kg);
  const atReps = earlier.filter((p) => p.reps === last.reps);
  const repRecord = atLoad.length > 0 && atLoad.every((p) => last.reps > p.reps);
  const loadRecord = atReps.length > 0 && atReps.every((p) => last.kg > p.kg);
  const metric: 'kg' | 'reps' | null =
    prev?.kg === last.kg ? 'reps' : prev?.reps === last.reps ? 'kg' : null;
  const delta = metric && prev ? last[metric] - prev[metric] : undefined;
  const six = points.slice(-6);
  const baseline = six
    .slice(0, 3)
    .map((x) => x.reps)
    .sort((a, b) => a - b)[1];
  const sustained =
    six.length === 6 &&
    six.every((p) => p.kg === last.kg) &&
    six.slice(3).filter((p) => p.reps > baseline).length >= 2;

  // Only identical first sets count as repeats.
  let stallCount = 1;
  for (let i = points.length - 1; i > 0; i--) {
    const cur = points[i];
    const prior = points[i - 1];
    const noGain = cur.kg === prior.kg && cur.reps === prior.reps;
    if (noGain) stallCount++;
    else break;
  }

  const record: 'reps' | 'kg' | null = repRecord ? 'reps' : loadRecord ? 'kg' : null;
  const status: LiftStatus = record
    ? 'record'
    : (delta !== undefined && delta > 0) || sustained
      ? 'progressing'
      : points.length >= 3 && stallCount >= 3
        ? 'plateau'
        : 'steady';

  return {
    last,
    prev,
    metric,
    delta,
    record,
    sustained,
    stallCount,
    status,
  };
}
export function series(logs: Session[], end: number, period: Period) {
  const groups = new Map<
    string,
    {
      id: string;
      name: string;
      points: Point[];
      mode: LabSessionMode;
      rest: number;
      position: number;
    }
  >();
  for (const log of logs) {
    if (!log.mode || log.day > end) continue;
    for (const [position, e] of log.entries.entries()) {
      if (!e.first) continue;
      const key = JSON.stringify([e.id, e.first.station, log.mode, e.rest, position]);
      const group = groups.get(key) ?? {
        id: e.id,
        name: e.name,
        points: [],
        mode: log.mode,
        rest: e.rest,
        position: position + 1,
      };
      group.points.push({ ...e.first, day: log.day });
      groups.set(key, group);
    }
  }
  return [...groups]
    .flatMap(([key, g]) => {
      const points = period === 'all' ? g.points : g.points.filter((p) => p.day > end - period);
      if (!points.length) return [];
      const comparison = change(points);
      return [{ ...g, key, points, ...comparison, record: change(g.points).record }];
    })
    .sort(
      (a, b) =>
        Number(!!b.record) - Number(!!a.record) ||
        Number(b.status === 'plateau') - Number(a.status === 'plateau') ||
        b.last.day - a.last.day,
    );
}
export type Trend = ReturnType<typeof series>[number];

export function nextCue(lift: Trend): string {
  if (!lift.prev) return 'Erster Vergleichswert im Zeitraum.';
  if (lift.status === 'plateau')
    return (
      'In ' +
      lift.stallCount +
      ' vergleichbaren Einheiten blieb der erste Satz gleich. Prüfe beim nächsten Training dein Planziel.'
    );
  if (!lift.metric)
    return 'Last und Wiederholungen haben sich verändert. Ein direkter Vergleich ist offen.';
  return (
    'Zuletzt ' +
    lift.last.kg.toLocaleString('de-DE') +
    ' kg × ' +
    lift.last.reps +
    '. Für die nächste Einheit gilt dein Trainingsplan.'
  );
}

/** Clean UTF-8 CSV export for full data portability (Strong-grade ownership). */
export function exportCsv(logs: Session[], formatDayFn: (day: number) => string) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const rows = [
    'Datum,Einheit,Modus,Übung,Sätze,Erster Satz (kg),Erster Satz (Wdh.),Gerät,Einheits-ID',
  ];
  for (const log of [...logs].reverse()) {
    if (!log.entries.length) {
      rows.push(
        [formatDayFn(log.day), log.unit, log.mode ?? '', '', '', '', '', '', sessionKey(log)]
          .map(esc)
          .join(','),
      );
      continue;
    }
    for (const e of log.entries) {
      rows.push(
        [
          formatDayFn(log.day),
          log.unit,
          log.mode ?? '',
          e.name,
          e.sets,
          e.first?.kg ?? '',
          e.first?.reps ?? '',
          e.first?.station ?? '',
          sessionKey(log),
        ]
          .map(esc)
          .join(','),
      );
    }
  }
  return rows.join('\n');
}

export function validProgress(p: Progress) {
  const day = (n: number) => Number.isInteger(n) && n > 0 && n < 100000;
  const positive = (n: number) => Number.isInteger(n) && n > 0 && n <= 999;
  const validKey = (key: Region) => Object.hasOwn(regions, key);
  return (
    !!p &&
    typeof p === 'object' &&
    !Array.isArray(p) &&
    (p.anchor === undefined || (day(p.anchor) && monday(p.anchor) === p.anchor)) &&
    (p.period === undefined || [7, 28, 90, 'all'].includes(p.period)) &&
    (p.flat === undefined || typeof p.flat === 'boolean') &&
    (p.female === undefined || typeof p.female === 'boolean') &&
    (p.liveFox === undefined || typeof p.liveFox === 'boolean') &&
    (p.hideBody === undefined || typeof p.hideBody === 'boolean') &&
    (p.sequence === undefined || (Number.isSafeInteger(p.sequence) && p.sequence >= 0)) &&
    (p.removed === undefined ||
      (Array.isArray(p.removed) && p.removed.every((id) => typeof id === 'string'))) &&
    (p.records === undefined ||
      (Array.isArray(p.records) &&
        p.records.every(
          (log) =>
            !!log &&
            day(log.day) &&
            (log.id === undefined || (typeof log.id === 'string' && log.id.length > 0)) &&
            (log.weeklyGoal === undefined || positive(log.weeklyGoal)) &&
            (log.separate === undefined ||
              log.separate === false ||
              (log.separate === true && log.extra === true)) &&
            typeof log.unit === 'string' &&
            ['simulation', 'example'].includes(log.source) &&
            ['normal', 'express', 'low_sleep'].includes(log.mode ?? '') &&
            (log.extra === undefined || typeof log.extra === 'boolean') &&
            Array.isArray(log.entries) &&
            log.entries.every(
              (e) =>
                !!e &&
                typeof e.id === 'string' &&
                typeof e.name === 'string' &&
                positive(e.sets) &&
                Number.isFinite(e.rest) &&
                (e.main === undefined || validKey(e.main)) &&
                (e.secondary === undefined ||
                  (Array.isArray(e.secondary) && e.secondary.every(validKey))) &&
                (e.first === undefined ||
                  (!!e.first &&
                    typeof e.first.station === 'string' &&
                    Number.isFinite(e.first.kg) &&
                    e.first.kg >= 0 &&
                    positive(e.first.reps))),
            ),
        )))
  );
}
