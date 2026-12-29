import { db, DEFAULT_SETTINGS, CURRENT_PLAN_CALIBRATION_VERSION } from './database';
import { closeBlockState } from '../engine/trainingBlock';
import { getTemplateShortCode, toLocalDateKey } from '../engine/schedule';
import { SEED_TEMPLATES } from './seedPlanV2';
import type {
  CircumferenceKey,
  Exercise,
  LocalProfile,
  TrainingPlan,
  WeightUnit,
  WorkoutTemplate,
} from '../types/training';
import {
  evaluateDraft,
  goals,
  type BodyForm,
  type MeasureType,
  type OnboardingDraft,
  type ResolvedPlanKind,
} from '../components/onboarding/onboardingEngine';

export function shouldShowInitialOnboarding(params: {
  profile?: LocalProfile | null;
  logsCount: number;
  metricsCount: number;
  hasActiveWorkout: boolean;
}): boolean {
  const { profile, logsCount, metricsCount, hasActiveWorkout } = params;
  // Bestehende Nutzer mit Trainings- oder Körperdaten niemals durch Onboarding blockieren.
  if (logsCount > 0 || metricsCount > 0 || hasActiveWorkout) return false;
  if (profile?.onboardingCompletedAt) return false;
  return true;
}

function mapSourceTemplateKey(
  kind: ResolvedPlanKind,
): NonNullable<TrainingPlan['sourceTemplateKey']> {
  switch (kind) {
    case 'split':
      return 'aesthetic_torso_limbs';
    case 'two':
      return 'full_body_ab';
    case 'three':
      return 'full_body_abc';
    case 'upper_lower':
      return 'upper_lower';
    case 'glute_three':
      return 'glute_three';
    case 'glute_four':
      return 'glute_four';
    case 'home_full_body':
      return 'home_full_body';
    case 'home_glute_core':
      return 'home_glute_core';
    case 'ppl':
      return 'ppl';
    case 'ppl_ul':
      return 'ppl_ul';
    case 'coach':
      return 'coach';
    case 'free':
    default:
      return 'custom';
  }
}

function mapBodyForm(form: BodyForm | string): NonNullable<LocalProfile['bodyForm']> {
  if (form === 'Männlich') return 'male';
  if (form === 'Weiblich') return 'female';
  return 'neutral';
}

function syncAtlasForm(id: string, form: LocalProfile['bodyForm']) {
  try {
    const key = 'progress-options:' + id;
    const prefs = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (form === 'neutral') delete prefs.female;
    else prefs.female = form === 'female';
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch { /* The profile remains authoritative. */ }
}

// Calibration must survive leaving via CSV without creating or replacing a plan.
export async function persistCalibration(form: BodyForm) {
  const bodyForm = mapBodyForm(form);
  const id = await db.transaction('rw', db.profiles, db.settings, async () => {
    const settings = await db.settings.get('app') ?? DEFAULT_SETTINGS;
    const profile = settings.activeProfileId ? await db.profiles.get(settings.activeProfileId)
      : await db.profiles.toCollection().first();
    const id = profile?.id ?? settings.activeProfileId ?? 'profile_default';
    if (profile) await db.profiles.update(id, { bodyForm });
    else await db.profiles.put({ id, name: 'OMUS', bodyForm, createdAt: Date.now(),
      auth: { mode: 'local', provider: 'local' }, workoutsSinceBackup: 0,
      excludedExerciseIds: [], excludedMovements: [] });
    if (settings.activeProfileId !== id) await db.settings.put({ ...settings, activeProfileId: id });
    return id;
  });
  syncAtlasForm(id, bodyForm);
}

function mapMeasureToWeightUnit(measure: MeasureType): WeightUnit {
  if (measure === 'assistance') return 'assisted';
  if (measure === 'reps' || measure === 'time') return 'bodyweight_plus';
  return 'total';
}

/** Convert ux-lab Monday-based day index (0=Mo..6=So) to JS Date.getDay() (1=Mo..6=Sa, 0=So) */
export function mondayIndexToJsWeekday(monIdx: number): number {
  return (monIdx + 1) % 7;
}

export function buildWorkoutTemplatesFromOnboarding(
  draft: OnboardingDraft,
): {
  templates: WorkoutTemplate[];
  resolvedKind: ResolvedPlanKind;
  planName: string;
  trainingWeekdays: number[];
} {
  const evaluated = evaluateDraft(draft);
  const { plan, resolvedKind } = evaluated;
  const trainingWeekdays = plan.days.map(mondayIndexToJsWeekday);

  if (resolvedKind === 'split') {
    // Preserve exact Torso/Limbs template IDs for seamless compatibility with existing logs/engine
    const templates: WorkoutTemplate[] = plan.units.map((u, i) => {
      const seed = SEED_TEMPLATES[i];
      const unitName = u.name.trim() || seed?.code || u.code;
      return {
        id: seed?.id ?? `split_${u.code.toLowerCase()}`,
        code: unitName,
        shortCode: getTemplateShortCode(unitName, draft.shortCodes?.[u.code]),
        title: seed?.title ?? u.name,
        subtitle: seed?.subtitle ?? `${u.slots.length} Übungen`,
        estimatedMinutes: u.estimatedMinutes,
        order: i,
        slots: u.slots.map((s) => ({
          ...s,
          alternativeExerciseIds: [...s.alternativeExerciseIds],
        })),
        cardioBlocks: u.cardioBlocks?.length
          ? u.cardioBlocks.map((b) => ({
              ...b,
              intervals: b.intervals ? { ...b.intervals } : undefined,
            }))
          : undefined,
      };
    });
    return {
      templates,
      resolvedKind,
      planName: plan.name.trim() || 'Aesthetic Torso/Limbs',
      trainingWeekdays,
    };
  }

  const templates: WorkoutTemplate[] = plan.units.map((u, i) => {
    const unitName = u.name.trim() || u.code;
    const customUnit = draft.customUnits?.[i];
    const shortCode =
      resolvedKind === 'free' && customUnit?.shortCode
        ? customUnit.shortCode
        : draft.shortCodes?.[u.code];
    return {
      id: `${resolvedKind}_${u.code.toLowerCase()}_${i}`,
      code: unitName || u.code,
      shortCode: getTemplateShortCode(unitName || u.code, shortCode),
      title: unitName || `Einheit ${i + 1}`,
      subtitle: `${plan.name.trim() || 'Eigener Plan'} · ${u.time}`,
      estimatedMinutes: u.estimatedMinutes,
      order: i,
      slots: u.slots.map((s) => ({
        ...s,
        alternativeExerciseIds: [...s.alternativeExerciseIds],
      })),
      cardioBlocks: u.cardioBlocks?.length
        ? u.cardioBlocks.map((b) => ({
            ...b,
            intervals: b.intervals ? { ...b.intervals } : undefined,
          }))
        : undefined,
    };
  });

  return {
    templates,
    resolvedKind,
    planName: plan.name.trim() || 'Mein Trainingsplan',
    trainingWeekdays,
  };
}

export async function commitOnboardingPlan(draft: OnboardingDraft): Promise<{
  profileId: string;
  planId: string;
  templateIds: string[];
}> {
  const built = buildWorkoutTemplatesFromOnboarding(draft);
  const now = Date.now();
  const todayKey = toLocalDateKey(new Date(now));
  const bodyForm = mapBodyForm(draft.bodyForm);

  let savedProfileId = 'profile_default';
  const planId = `plan_${built.resolvedKind}_${now}`;

  await db.transaction(
    'rw',
    [db.profiles, db.plans, db.templates, db.exercises, db.settings],
    async () => {
      const existingSettings = (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
      const allProfiles = await db.profiles.toArray();
      const existingProfile =
        (existingSettings.activeProfileId
          ? allProfiles.find((p) => p.id === existingSettings.activeProfileId)
          : undefined) ?? allProfiles[0];

      const profileId = existingProfile?.id ?? 'profile_default';
      savedProfileId = profileId;

      // Save custom exercises added during onboarding (free plan or template swaps)
      const customEntries = Object.entries(draft.custom);
      if (customEntries.length > 0) {
        const customToPut: Exercise[] = customEntries.map(([id, item]) => ({
          id,
          name: item.name.trim(),
          primaryMuscle: item.muscle ?? 'chest',
          secondaryMuscles: [],
          weightUnit: mapMeasureToWeightUnit(item.measure),
          isUnilateral: false,
          stepKg: 2.5,
          cues: [],
          setup: item.gear ? { notes: item.gear } : {},
          isCustom: true,
          profileId,
        }));
        await db.exercises.bulkPut(customToPut);
      }

      // Archive previously active plans for this profile (never delete history!)
      const existingPlans = await db.plans.where('profileId').equals(profileId).toArray();
      for (const oldPlan of existingPlans) {
        if (oldPlan.status === 'active') {
          let nextHistory = oldPlan.blockHistory ? [...oldPlan.blockHistory] : [];
          if (oldPlan.activeBlock && oldPlan.activeBlock.status === 'active') {
            nextHistory = [
              ...nextHistory,
              closeBlockState({
                block: oldPlan.activeBlock,
                reason: 'plan_switched',
                planRevision: oldPlan.revision || 1,
                units: oldPlan.units,
                progressionDefaults: oldPlan.progressionDefaults,
                nowMs: now,
              }),
            ];
          }
          await db.plans.put({
            ...oldPlan,
            status: 'archived',
            activeBlock: undefined,
            ...(nextHistory.length > 0 ? { blockHistory: nextHistory } : {}),
            updatedAt: now,
          });
        }
      }

      const templateQueue = built.templates.map((t) => t.id);
      const nextTemplateId = templateQueue[0] ?? DEFAULT_SETTINGS.nextTemplateId;

      const newPlan: TrainingPlan = {
        id: planId,
        profileId,
        name: built.planName,
        status: 'active',
        revision: 1,
        sourceTemplateKey: mapSourceTemplateKey(built.resolvedKind),
        sourceTemplateVersion: CURRENT_PLAN_CALIBRATION_VERSION,
        splitRule: built.resolvedKind === 'split' ? 'torso_limbs_standard' : 'free',
        units: built.templates,
        cyclePositionIds: templateQueue,
        scheduleState: {
          nextTemplateId,
          templateQueue,
          hasCustomQueue: false,
          planStartDateKey: todayKey,
          trainingWeekdays: built.trainingWeekdays,
          weeklyOverride: undefined,
          postponedDates: [],
          forcedTrainingDates: [],
          ...(draft.preferredFreeWeekdays !== undefined
            ? { preferredFreeWeekdays: [...draft.preferredFreeWeekdays] }
            : {}),
        },
        createdAt: now,
        updatedAt: now,
      };

      await db.plans.put(newPlan);

      // Update active profile (keep future-ready local auth structure)
      const updatedProfile: LocalProfile = {
        id: profileId,
        name: existingProfile?.name ?? 'Mein Profil',
        activePlanId: planId,
        createdAt: existingProfile?.createdAt ?? now,
        onboardingCompletedAt: now,
        bodyForm,
        auth: existingProfile?.auth ?? { mode: 'local', provider: 'local' },
        workoutsSinceBackup: existingProfile?.workoutsSinceBackup ?? existingSettings.workoutsSinceBackup ?? 0,
        lastBackupAt: existingProfile?.lastBackupAt ?? existingSettings.lastBackupAt,
        creatineStartDate: existingProfile?.creatineStartDate ?? existingSettings.creatineStartDate,
        excludedExerciseIds: [...new Set([...(existingProfile?.excludedExerciseIds ?? []), ...draft.avoid])],
        excludedMovements: [...new Set([...(existingProfile?.excludedMovements ?? []), ...draft.movements])],
      };
      await db.profiles.put(updatedProfile);

      // Sync active templates & settings bridge
      await db.templates.clear();
      await db.templates.bulkPut(built.templates);

      const defaultMeasures: CircumferenceKey[] =
        existingSettings.trackedMeasures && existingSettings.trackedMeasures.length > 0
          ? existingSettings.trackedMeasures
          : bodyForm === 'female' || draft.goal === goals[3]
            ? ['waist', 'hip', 'thigh']
            : ['waist'];

      await db.settings.put({
        ...existingSettings,
        id: 'app',
        activeProfileId: profileId,
        nextTemplateId,
        templateQueue,
        hasCustomQueue: false,
        planStartDateKey: todayKey,
        planCalibrationVersion: CURRENT_PLAN_CALIBRATION_VERSION,
        trainingWeekdays: built.trainingWeekdays,
        weeklyOverride: undefined,
        postponedDates: [],
        forcedTrainingDates: [],
        trackedMeasures: defaultMeasures,
        ...(draft.preferredFreeWeekdays !== undefined
          ? { preferredFreeWeekdays: [...draft.preferredFreeWeekdays] }
          : {}),
      });
    },
  );

  syncAtlasForm(savedProfileId, bodyForm);

  return {
    profileId: savedProfileId,
    planId,
    templateIds: built.templates.map((t) => t.id),
  };
}
