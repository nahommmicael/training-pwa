import { describe, expect, it } from 'vitest';
import {
  blankDraft,
  buildTemplatePlan,
  defaultSlotForExercise,
  evaluateDraft,
  guidedTemplate,
  planNeedsStudioGear,
  requiredStudioGear,
  scalePlanToDuration,
  studioOptOutAvailable,
  weekProblem,
  type CustomUnitDraft,
  type OnboardingDraft,
} from '../onboardingEngine';
import { SEED_EXERCISES } from '../../../db/seedPlanV2';
import { estimateWorkoutMinutes } from '../../../engine/workoutActions';

function makeGuided(overrides: Partial<OnboardingDraft> = {}): OnboardingDraft {
  return {
    ...blankDraft('guided'),
    place: 'Fitnessstudio',
    studio: 'Ja',
    frequency: 3,
    days: [0, 2, 4],
    duration: 60,
    experience: 'Ich trainiere regelmäßig.',
    goal: 'Allgemeine Kraft und Fitness',
    ...overrides,
  };
}

describe('onboardingEngine', () => {
  it('routet 5× zu ppl_ul und 6× zu ppl', () => {
    expect(guidedTemplate(5, 'Allgemeine Kraft und Fitness')).toBe('ppl_ul');
    expect(guidedTemplate(6, 'Allgemeine Kraft und Fitness')).toBe('ppl');
  });

  it('weekProblem erlaubt 2–6 Tage und blockiert 30 Min. nicht mehr', () => {
    const d5 = makeGuided({ frequency: 5, days: [0, 1, 2, 3, 4], duration: 30 });
    expect(weekProblem(d5)).toBe('');
    const d6 = makeGuided({ frequency: 6, days: [0, 1, 2, 3, 4, 5], duration: 30 });
    expect(weekProblem(d6)).toBe('');
  });

  it('studioOptOutAvailable setzt alle Standard-Geräte als vorhanden', () => {
    const plan = buildTemplatePlan('two');
    const available = studioOptOutAvailable(plan);
    expect(Object.keys(available).length).toBeGreaterThan(0);
    expect(Object.values(available).every((v) => v === 'Vorhanden')).toBe(true);
  });

  it('Ganzkörper B/C enthalten eine Hip-Hinge-Übung', () => {
    const plan = buildTemplatePlan('three');
    const ids = plan.units.flatMap((u) => u.slots.map((s) => s.primaryExerciseId));
    expect(ids).toContain('db_rdl');
    expect(ids).toContain('glute_hyperextension');
  });

  it('Upper/Lower UB gleicht Push:Pull aus (direkte Arme vorhanden)', () => {
    const plan = buildTemplatePlan('upper_lower');
    const ub = plan.units.find((u) => u.code === 'UB')!;
    const ids = ub.slots.map((s) => s.primaryExerciseId);
    expect(ids).toContain('horizontal_chest_press');
    expect(ids).toContain('cable_triceps_pushdown_rope');
    expect(ids).toContain('preacher_curl');
  });

  it('Glute 4× UB enthält zweite Brust- und eine Bizeps-Übung', () => {
    const plan = buildTemplatePlan('glute_four');
    const ub = plan.units.find((u) => u.code === 'UB')!;
    const ids = ub.slots.map((s) => s.primaryExerciseId);
    expect(ids).toContain('incline_chest_press');
    expect(ids).toContain('preacher_curl');
  });

  it('scalePlanToDuration reduziert Volumen unter das Zeitbudget', () => {
    const plan = buildTemplatePlan('upper_lower');
    const scaled = scalePlanToDuration(plan, 45);
    const exercises = new Map(SEED_EXERCISES.map((e) => [e.id, e]));
    for (const u of scaled.units) {
      expect(estimateWorkoutMinutes(u.slots, 'normal', exercises)).toBeLessThanOrEqual(45);
    }
  });

  it('Multi-Unit-Eigenplan wird zu mehreren Einheiten evaluiert', () => {
    const units: CustomUnitDraft[] = [
      { id: 'a', name: 'Push', shortCode: 'PU', slots: [{ exerciseId: 'horizontal_chest_press', targetSets: 2, minReps: 8, maxReps: 12, restSeconds: 90 }] },
      { id: 'b', name: 'Pull', shortCode: 'PL', slots: [{ exerciseId: 'lat_pulldown_wide', targetSets: 2, minReps: 8, maxReps: 12, restSeconds: 90 }] },
    ];
    const free: OnboardingDraft = {
      ...blankDraft('free'),
      days: [0, 2],
      frequency: 2,
      names: { plan: 'Mein Split' },
      customUnits: units,
    };
    const res = evaluateDraft(free);
    expect(res.plan.units).toHaveLength(2);
    expect(res.plan.units[0].name).toBe('Push');
    expect(res.plan.units[1].name).toBe('Pull');
  });

  it('informative Hinweise setzen recommended nicht mehr auf false', () => {
    const d = makeGuided({
      experience: 'Ich fange gerade an.',
      goal: 'Fokus Oberkörper & V-Form',
      frequency: 4,
      days: [0, 1, 3, 4],
    });
    const res = evaluateDraft(d);
    // 4× Split hat ohnehin einen Hinweis; wichtig: kein Konflikt/Issue drückt empfohlen.
    expect(res.ready).toBe(true);
    expect(res.recommended).toBe(true);
  });

  it('Latzug fehlt → Ersatz vorhanden & keine Sackgasse', () => {
    // Die Vorlage "drei" enthält lat_machine in Einheit B. Wird es als fehlend markiert,
    // muss evaluateDraft einen Konflikt MIT Optionen liefern (lat_pulldown_wide etc.).
    const d = makeGuided({
      frequency: 3,
      days: [0, 2, 4],
      goal: 'Allgemeine Kraft und Fitness',
    });
    d.available = studioOptOutAvailable(buildTemplatePlan(guidedTemplate(3, d.goal)));
    d.available.lat_machine = 'Fehlt';
    const res = evaluateDraft(d);
    const latConflict = res.conflicts.find((c) => c.id === 'lat_machine');
    expect(latConflict).toBeDefined();
    // Kein nicht-klärbarer Konflikt ohne Optionen.
    expect(res.conflicts.every((c) => c.options.length > 0)).toBe(true);
  });

  it('Unsicher blockiert nicht', () => {
    const d = makeGuided({
      frequency: 3,
      days: [0, 2, 4],
      goal: 'Allgemeine Kraft und Fitness',
    });
    d.available = studioOptOutAvailable(buildTemplatePlan(guidedTemplate(3, d.goal)));
    d.available.lat_machine = 'Unsicher';
    const res = evaluateDraft(d);
    // „Unsicher“ erzeugt keinen Konflikt für dieses Gerät.
    expect(res.conflicts.some((c) => c.id === 'lat_machine')).toBe(false);
    expect(res.ready).toBe(true);
  });

  it('Zuhause-Vorlagen benötigen keine Studio-Geräte und überspringen GearStep', () => {
    const fullBody = buildTemplatePlan('home_full_body');
    const gluteCore = buildTemplatePlan('home_glute_core');

    expect(fullBody.units).toHaveLength(3);
    expect(gluteCore.units).toHaveLength(3);
    expect(requiredStudioGear(fullBody)).toEqual([]);
    expect(requiredStudioGear(gluteCore)).toEqual([]);
    expect(planNeedsStudioGear(fullBody)).toBe(false);
    expect(planNeedsStudioGear(gluteCore)).toBe(false);

    // Alle Übungs-IDs der Zuhause-Vorlagen existieren in SEED_EXERCISES
    const seedIds = new Set(SEED_EXERCISES.map((e) => e.id));
    for (const plan of [fullBody, gluteCore]) {
      for (const unit of plan.units) {
        for (const slot of unit.slots) {
          expect(seedIds.has(slot.primaryExerciseId)).toBe(true);
        }
      }
    }
  });

  it('routet Zuhause-Onboarding mit 3 Tagen auf home_full_body / home_glute_core', () => {
    expect(guidedTemplate(3, 'Allgemeine Kraft und Fitness', 'Zuhause')).toBe('home_full_body');
    expect(guidedTemplate(3, 'Fokus Unterkörper & Gesäß', 'Zuhause')).toBe('home_glute_core');

    const homeDraft = makeGuided({
      place: 'Zuhause',
      studio: '',
      frequency: 3,
      days: [0, 2, 4],
      goal: 'Fokus Unterkörper & Gesäß',
    });
    expect(weekProblem(homeDraft)).toBe('');
    const res = evaluateDraft(homeDraft);
    expect(res.resolvedKind).toBe('home_glute_core');
    expect(res.conflicts).toEqual([]);
    expect(res.ready).toBe(true);
  });

  it('liefert sinnvolle Smart-Defaults für Grundübungen, Isolationen und Zeitübungen', () => {
    const compound = defaultSlotForExercise('db_bent_over_row');
    expect(compound.targetSets).toBe(3);
    expect(compound.minReps).toBe(6);
    expect(compound.maxReps).toBe(10);

    const isolation = defaultSlotForExercise('db_lateral_raise');
    expect(isolation.targetSets).toBe(3);
    expect(isolation.minReps).toBe(10);
    expect(isolation.maxReps).toBe(15);

    const timed = defaultSlotForExercise('plank');
    expect(timed.targetSets).toBe(3);
    expect(timed.minReps).toBe(30);
    expect(timed.maxReps).toBe(60);
  });
});
