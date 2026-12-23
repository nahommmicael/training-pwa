import { describe, expect, it } from 'vitest';
import { SEED_TEMPLATES } from '../../src/db/seedPlanV2';
import { applySessionMode, catalog, template, total } from '../data/catalog';
import { family } from '../data/equipment';
import { blank, evaluate, weekProblem } from '../state/planning';
import { scenario } from '../state/scenarios';
import { initial, reducer } from '../state/state';
import { decode } from '../state/storage';

describe('Studiozyklen', () => {
  it.each([
    [1, 'Einstieg', [8, 8], '30–45 Min.'],
    [2, 'Aufbau', [13, 13], '35–55 Min.'],
    [4, 'Basis', [10, 10, 10], '25–45 Min.'],
    [7, 'Einstieg', [8, 8, 8], '30–45 Min.'],
    [8, 'Aufbau', [11, 11, 11], '30–50 Min.'],
  ] as const)('Profil %i Umfang und Zeit', (profile, level, counts, time) => {
    const { plan } = evaluate(scenario(profile));
    expect(plan.level).toBe(level);
    expect(plan.units.map(total)).toEqual(counts);
    for (const u of plan.units) {
      expect(u.time).toBe(time);
      expect(u.slots.map((s) => [s.minReps, s.maxReps, s.restSeconds])).toEqual([
        [8, 12, 120],
        [8, 12, 120],
        [8, 12, 120],
        [10, 15, 90],
        [12, 15, 90],
      ]);
      for (const slot of u.slots)
        for (const key of [slot.primaryExerciseId, ...slot.alternativeExerciseIds])
          expect(catalog.has(key)).toBe(true);
    }
  });
  it('Kim hat sonntags C, der folgende Dienstag bleibt A', () => {
    const { plan, ready } = evaluate(scenario(4));
    expect(ready).toBe(true);
    expect(plan.days).toEqual([1, 3, 6]);
    expect(plan.units.map((u) => u.code)).toEqual(['A', 'B', 'C']);
  });
  it('keine Zusage für ungeprüfte Wochen und fehlende Antworten', () => {
    for (const values of [
      { days: [0, 0] },
      { days: [0, 7] },
      { days: [0] },
      { frequency: 5 },
      { frequency: 1 },
      { place: 'Zuhause' },
      { place: 'Beides' },
      { place: '?' },
      { duration: 30 },
    ])
      expect(weekProblem({ ...scenario(1), ...values })).toBeTruthy();
    for (const values of [
      { goal: '?' },
      { experience: '' },
      { days: [] },
      { available: {} },
      { duration: 52 },
    ])
      expect(evaluate({ ...scenario(1), ...values }).ready).toBe(false);
    expect(evaluate({ ...scenario(1), place: 'Beides', studio: 'Ja' }).ready).toBe(true);
  });
  it.each(
    [
      [0, 6],
      [1, 2],
      [5, 6],
      [0, 1, 3],
      [0, 1, 2],
      [0, 5, 6],
    ].map((days) => ({ days })),
  )('erlaubt $days bewusst ohne Empfehlung', ({ days }) => {
    const s = initial(days.length === 3 ? 4 : 1);
    s.drafts.guided.days = days;
    expect(weekProblem(s.drafts.guided)).toBe('');
    expect(evaluate(s.drafts.guided)).toMatchObject({
      ready: true,
      recommended: false,
      caution: { manual: true },
    });
    expect(reducer(s, { type: 'apply' }).active).toBeNull();
    expect(reducer(s, { type: 'apply', manual: true }).active?.days).toEqual(days);
  });
  it('Basis bei Zeitmangel nur nach Bestätigung', () => {
    const d = { ...scenario(8), duration: 45 };
    expect(evaluate(d)).toMatchObject({ ready: false, fallback: true, plan: { level: 'Basis' } });
    expect(evaluate({ ...d, basis: true }).ready).toBe(true);
    expect(evaluate({ ...d, basis: true, duration: 30 }).ready).toBe(false);
  });
  it('Sam bestätigt nur B1, A2 bleibt unabhängig', () => {
    const d = scenario(2);
    expect(evaluate(d).ready).toBe(false);
    d.swaps.B1 = 'horizontal_chest_press';
    const result = evaluate(d);
    expect(result.ready).toBe(true);
    expect(result.changes.map((c) => c.key)).toEqual(['B1']);
    expect(result.plan.units[1].slots[0].primaryExerciseId).toBe('horizontal_chest_press');
    d.movements = [family('incline_chest_press')];
    expect(evaluate(d).changes).toHaveLength(0);
    expect(evaluate(d).conflicts.map((c) => c.key)).toEqual(['A2', 'B1']);
  });
  it('Jo muss alle drei Plätze bestätigen, Bewegungsausschluss sperrt alle Varianten', () => {
    const d = scenario(7);
    for (const key of ['A4', 'B4', 'C4']) {
      expect(evaluate(d).ready).toBe(false);
      d.swaps[key] = 'lying_leg_curl';
    }
    expect(evaluate(d).ready).toBe(true);
    d.movements = [family('lying_leg_curl')];
    expect(evaluate(d).conflicts.every((c) => !c.options.length)).toBe(true);
    expect(evaluate(d).ready).toBe(false);
  });
  it('Toni kann keinen ungeprüften Ersatz aktivieren', () => {
    const d = scenario(3);
    d.swaps.B3 = 'chest_supported_machine_row';
    expect(evaluate(d).conflicts).toMatchObject([{ key: 'B3', options: [] }]);
    expect(evaluate(d).ready).toBe(false);
    d.available.close_grip_pulldown = 'Vorhanden';
    d.swaps.B3 = 'close_grip_pulldown';
    expect(evaluate(d).ready).toBe(true);
  });
  it('keine Beinpresse, kein hoher oder mittlerer Stand', () => {
    const d = scenario(1);
    d.available.leg_press_mid = 'Fehlt';
    expect(evaluate(d).conflicts.map((c) => c.key)).toEqual(['A1', 'B2']);
    expect(evaluate(d).conflicts[1].options).toEqual([]);
  });
  it('trennt eine einzelne Fußposition von einem Bewegungsausschluss', () => {
    const d = scenario(4);
    d.avoid = ['leg_press_high'];
    expect(evaluate(d).conflicts.map((c) => c.key)).toEqual(['B2']);
    d.movements = [family('leg_press_mid')];
    const { conflicts } = evaluate(d);
    expect(conflicts.map((c) => c.key)).toEqual(['A1', 'B2', 'C2']);
    expect(conflicts.every((c) => !c.options.length)).toBe(true);
  });
  it('bewahrt die komplette Standardvorlage und tauscht nur persönlich', () => {
    const original = JSON.stringify(SEED_TEMPLATES);
    const copy = template('split');
    expect(copy.units.map(total)).toEqual([16, 22, 20, 22]);
    expect(copy.units.map((u) => u.slots)).toEqual(SEED_TEMPLATES.map((t) => t.slots));
    copy.units[2].slots[5].alternativeExerciseIds.pop();
    const neutral = scenario(5);
    expect(evaluate(neutral).ready).toBe(true);
    const d = { ...neutral, blockedReverse: true };
    expect(evaluate(d).ready).toBe(false);
    d.face = true;
    expect(evaluate(d).plan.units[2].slots[5]).toMatchObject({
      primaryExerciseId: 'face_pulls',
      targetSets: 3,
      restSeconds: 75,
      minReps: 12,
      maxReps: 16,
    });
    expect(JSON.stringify(SEED_TEMPLATES)).toBe(original);
  });
  it('passt Trainingsmodi auf Home ehrlich an, ohne 1-Satz-Plätze in Express zu erhöhen', () => {
    const entryPlan = evaluate(scenario(1)).plan;
    const unitA = entryPlan.units[0]; // [2, 2, 2, 1, 1] Sätze
    const lowSleep = applySessionMode(unitA, 'low_sleep', true);
    const express = applySessionMode(unitA, 'express', true);
    expect(lowSleep.slots.map((s) => s.targetSets)).toEqual([1, 1, 1, 1, 1]);
    expect(express.slots.map((s) => s.targetSets)).toEqual([2, 2, 2, 1, 1]);
    expect(express.slots.map((s) => s.restSeconds)).toEqual([90, 90, 90, 60, 60]);
  });
  it('empfiehlt bei 3–4 Tagen den passenden Schwerpunkt-Plan inkl. Glute-Fokus', () => {
    const glute3 = template('glute_three', 'Basis');
    const glute4 = template('glute_four', 'Basis');
    const ul4 = template('upper_lower', 'Basis');
    const ppl5 = template('ppl_ul', 'Aufbau');
    expect(glute3.units).toHaveLength(3);
    expect(glute4.units).toHaveLength(4);
    expect(ul4.units).toHaveLength(4);
    expect(ppl5.units).toHaveLength(5);
    expect(catalog.has('hip_thrust_machine')).toBe(true);
    expect(catalog.has('hip_abduction_machine')).toBe(true);

    const d = { ...scenario(4), days: [0, 1, 3, 4], frequency: 4, duration: 75, goal: 'Fokus Unterkörper & Gesäß' };
    expect(evaluate(d).plan.name).toBe(glute4.name);
  });
});
describe('Vorschauzustand', () => {
  it('behält Eingaben beim Zurückgehen und trennt Profile', () => {
    let s = initial();
    s = reducer(s, { type: 'go', screen: 'week', y: 103 });
    s = reducer(s, { type: 'patch', values: { frequency: 2 } });
    s = reducer(s, { type: 'back' });
    expect(s.page.y).toBe(103);
    expect(s.drafts.guided.frequency).toBe(2);
    expect(reducer(s, { type: 'replace', state: initial() })).toEqual(initial());
    const lea = initial(1);
    lea.drafts.guided.days.pop();
    expect(initial(1).drafts.guided.days).toHaveLength(2);
  });
  it('verhindert Übernahme leerer Entwürfe und trennt aktive Kopien', () => {
    expect(reducer(initial(6), { type: 'apply' }).active).toBeNull();
    const s = reducer(initial(1), { type: 'apply' });
    expect(reducer(s, { type: 'patch', values: { names: { plan: 'Neu' } } }).active?.names).toEqual(
      {},
    );
    expect(
      evaluate({
        ...blank('free'),
        days: [0],
        frequency: 1,
        names: { plan: ' ', A: 'Test' },
        exercises: ['leg_press_mid'],
      }).ready,
    ).toBe(false);
  });
  it('öffnet eine Korrektur direkt über der Zusammenfassung', () => {
    let s = initial(1);
    s.trail.push(
      { screen: 'week', kind: 'guided', y: 0 },
      { screen: 'past', kind: 'guided', y: 0 },
    );
    s = reducer(s, { type: 'go', screen: 'week', y: 256 });
    s = reducer(s, { type: 'patch', values: { duration: 60 } });
    s = reducer(s, { type: 'back' });
    expect(s.page).toMatchObject({ screen: 'summary', y: 256 });
    expect(s.drafts.guided.experience).toBeTruthy();
  });
  it('verwirft ungültig gewordene Alternativen, erhält unabhängige Bestätigungen', () => {
    let s = reducer(initial(2), {
      type: 'patch',
      values: { swaps: { B1: 'horizontal_chest_press' } },
    });
    s = reducer(s, { type: 'patch', values: { duration: 75 } });
    expect(s.drafts.guided.swaps.B1).toBeTruthy();
    s = reducer(s, { type: 'patch', values: { avoid: ['horizontal_chest_press'] } });
    expect(s.drafts.guided.swaps).toEqual({});
    expect(evaluate(s.drafts.guided).ready).toBe(false);
  });
  it('ignoriert defekte Daten, ungültige Verweise und fremde Versionen', () => {
    const state = initial(2);
    const snapshot = () => JSON.stringify({ v: 1, state });
    expect(decode(snapshot())).toEqual(state);
    for (const raw of ['{', 'null', JSON.stringify({ v: 2, state })])
      expect(decode(raw)).toEqual(initial());
    state.drafts.free.exercises = ['invalid'];
    expect(decode(snapshot())).toEqual(initial());
    expect(decode(JSON.stringify({ v: 1, state: initial(5) }))).toEqual(initial(5));
  });
});
