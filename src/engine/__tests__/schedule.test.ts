import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import type { Exercise, WorkoutLog } from '../../types/training';
import {
  advanceQueueAfterCompletion,
  applyDayTemplateChoiceInWeek,
  applyDominoShiftInWeek,
  autoBalanceWeekSchedule,
  buildAutoBalancedDayTemplates,
  checkComebackBreak,
  checkMuscleRecoveryGuard,
  checkTimeRecoveryStatus,
  computeTemplateMuscleOverlap,
  computeWeeklySchedule,
  moveSessionInWeek,
  reorderQueueForChoice,
  templatesConflictBackToBack,
  toLocalDateKey,
} from '../schedule';

function makeLog(id: string, templateId: string, localDateStr: string): WorkoutLog {
  const ts = new Date(`${localDateStr}T18:00:00`).getTime();
  return {
    id,
    templateId,
    templateTitle: `${templateId.toUpperCase()} · Training`,
    startedAt: ts - 3000000,
    finishedAt: ts,
    durationSec: 3000,
    lowSleepMode: false,
    totalVolumeKg: 4000,
    totalSets: 15,
    entries: [],
  };
}

describe('smart weekly schedule & recovery engine', () => {
  it('plans Mo, Di, Do, Fr and marks Mi rest & Sa/So free on Monday', () => {
    const mon = new Date('2026-12-14T10:00:00');
    const res = computeWeeklySchedule({
      now: mon,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
    });

    expect(res.todayMode).toBe('training_due');
    expect(res.dueTemplate?.id).toBe('torso_a');
    expect(res.days.map((d) => d.status)).toEqual([
      'due_today',
      'planned',
      'rest',
      'planned',
      'planned',
      'rest',
      'rest',
    ]);
  });

  it('keeps Wednesday as rest day when Mo & Di were completed', () => {
    const wed = new Date('2026-12-16T12:00:00');
    const res = computeWeeklySchedule({
      now: wed,
      logs: [
        makeLog('l1', 'torso_a', '2026-12-14'),
        makeLog('l2', 'limbs_a', '2026-12-15'),
      ],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_b',
    });

    expect(res.todayMode).toBe('rest_day');
    expect(res.headline).toContain('Regeneration');
    expect(res.days[2].status).toBe('rest');
    expect(res.days[3].status).toBe('planned');
    expect(res.days[3].templateId).toBe('torso_b');
    expect(res.days[4].status).toBe('planned');
    expect(res.days[4].templateId).toBe('limbs_b');
  });

  it('automatically recruits Wednesday when Tuesday was missed (keeping weekend free)', () => {
    const wed = new Date('2026-12-16T09:00:00');
    const res = computeWeeklySchedule({
      now: wed,
      logs: [makeLog('l1', 'torso_a', '2026-12-14')],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'limbs_a',
    });

    expect(res.todayMode).toBe('training_due');
    expect(res.wasAutoShiftedToToday).toBe(true);
    expect(res.dueTemplate?.id).toBe('limbs_a');
    expect(res.days[2].status).toBe('due_today');
    expect(res.days[5].status).toBe('rest');
    expect(res.days[6].status).toBe('rest');
  });

  it('handles manual "Heute verschieben" on Tuesday -> shifts training to Wednesday', () => {
    const tue = new Date('2026-12-15T15:00:00');
    const tueKey = toLocalDateKey(tue);
    const res = computeWeeklySchedule({
      now: tue,
      logs: [makeLog('l1', 'torso_a', '2026-12-14')],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'limbs_a',
      postponedDates: [tueKey],
    });

    expect(res.todayMode).toBe('rest_day');
    expect(res.isPostponedToday).toBe(true);
    expect(res.headline).toBe('Auf Mittwoch verschoben');
    expect(res.days[1].status).toBe('postponed');
    expect(res.days[2].status).toBe('planned');
    expect(res.days[2].templateId).toBe('limbs_a');
  });

  it('starts fresh Thursday onboarding on TORSO B -> LIMBS B with honest 2-session count', () => {
    const thu = new Date('2026-12-17T18:00:00');
    const res = computeWeeklySchedule({
      now: thu,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
      planStartDateKey: '2026-12-17',
    });

    expect(res.todayMode).toBe('training_due');
    expect(res.remainingThisWeek).toBe(2);
    expect(res.weekTarget).toBe(2);
    expect(res.subline).toContain('Noch 2 Einheiten');
    expect(res.days[3].status).toBe('due_today');
    expect(res.days[3].templateId).toBe('torso_b');
    expect(res.days[4].status).toBe('planned');
    expect(res.days[4].templateId).toBe('limbs_b');
    expect(res.days[5].status).toBe('rest');
  });

  it('cascades Domino-shift on Thursday onto Friday AND pushes Friday onto Saturday (never overwriting!)', () => {
    const thu = new Date('2026-12-17T18:00:00');
    const res = computeWeeklySchedule({
      now: thu,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
      planStartDateKey: '2026-12-17',
      postponedDates: ['2026-12-17'],
    });

    expect(res.days[3].status).toBe('postponed');
    expect(res.days[4].status).toBe('planned');
    expect(res.days[4].templateId).toBe('torso_b');
    expect(res.days[5].status).toBe('planned');
    expect(res.days[5].templateId).toBe('limbs_b');
    expect(res.remainingThisWeek).toBe(2);

    // Double postpone (Thu + Fri) cascades cleanly onto Saturday + Sunday!
    const resDouble = computeWeeklySchedule({
      now: thu,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
      planStartDateKey: '2026-12-17',
      postponedDates: ['2026-12-17', '2026-12-18'],
    });
    expect(resDouble.days[5].templateId).toBe('torso_b');
    expect(resDouble.days[6].templateId).toBe('limbs_b');
  });

  it('auto-balances when user deletes 1 or 2 training days (never leaving 2x/3x Leg Day) and resets next Monday', () => {
    const mon = new Date('2026-12-14T10:00:00');
    // User removes Mo & Do -> only Tue & Fri left (2-day week)
    const twoDayDates = ['2026-12-15', '2026-12-18'];
    const balancedTwo = buildAutoBalancedDayTemplates({
      openDateKeys: twoDayDates,
      completedTemplateIdsThisWeek: [],
      queueIds: ['torso_a', 'limbs_a', 'torso_b', 'limbs_b'],
      templates: SEED_TEMPLATES,
    });

    const res2 = computeWeeklySchedule({
      now: mon,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
      weeklyOverride: {
        weekKey: '2026-12-14',
        activeDates: twoDayDates,
        dayTemplates: balancedTwo,
      },
    });

    expect(res2.remainingThisWeek).toBe(2);
    expect(res2.weekTarget).toBe(2);
    expect(res2.balance.isBalanced).toBe(true);
    expect(res2.balance.torsoCount).toBe(1);
    expect(res2.balance.limbsCount).toBe(1);
    expect(res2.days[1].templateId).toBe('torso_a');
    expect(res2.days[4].templateId).toBe('limbs_a');

    // User edits Tuesday to LIMBS A -> Friday auto-heals to TORSO (no 2x Leg Day!)
    const editedMap = applyDayTemplateChoiceInWeek({
      targetDateKey: '2026-12-15',
      chosenTemplateId: 'limbs_a',
      openDateKeys: twoDayDates,
      currentDayTemplates: balancedTwo,
      queueIds: ['torso_a', 'limbs_a', 'torso_b', 'limbs_b'],
      templates: SEED_TEMPLATES,
    });
    expect(editedMap['2026-12-15']).toBe('limbs_a');
    expect(editedMap['2026-12-18']).toBe('torso_a');

    // Domino helper shifts Thursday -> Friday and cascades Friday -> Saturday
    const thu = new Date('2026-12-17T10:00:00');
    const thuBase = computeWeeklySchedule({
      now: thu,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_b',
      planStartDateKey: '2026-12-17',
    });
    const dominoDates = applyDominoShiftInWeek({
      fromDateKey: '2026-12-17',
      days: thuBase.days,
      currentOpenDateKeys: ['2026-12-17', '2026-12-18'],
    });
    expect(dominoDates).toEqual(['2026-12-18', '2026-12-19']);

    // Next Monday (Dec 21): old weeklyOverride (weekKey 2026-12-14) automatically expires -> back to 4 days!
    const nextMon = new Date('2026-12-21T10:00:00');
    const resNextWeek = computeWeeklySchedule({
      now: nextMon,
      logs: [makeLog('w1_1', 'torso_b', '2026-12-17'), makeLog('w1_2', 'limbs_b', '2026-12-18')],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
      hasCustomQueue: true,
      weeklyOverride: {
        weekKey: '2026-12-14',
        activeDates: twoDayDates,
        dayTemplates: balancedTwo,
      },
    });
    expect(resNextWeek.hasCustomWeekOverride).toBe(false);
    expect(resNextWeek.remainingThisWeek).toBe(4);
    expect(resNextWeek.days[0].templateId).toBe('torso_a');
  });

  it('reorders queue with split-healing so choosing Oberkörper today pushes displaced Unterkörper to tomorrow', () => {
    const initialQueue = ['limbs_a', 'torso_b', 'limbs_b', 'torso_a'];
    // User wants TORSO B today instead of LIMBS A
    const swapped = reorderQueueForChoice(SEED_TEMPLATES, initialQueue, 'torso_b');
    expect(swapped).toEqual(['torso_b', 'limbs_a', 'torso_a', 'limbs_b']);

    // Verify calendar reflects TORSO B on Thu and displaced LIMBS A on Fri immediately
    const thu = new Date('2026-12-17T18:00:00');
    const sched = computeWeeklySchedule({
      now: thu,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: swapped[0],
      templateQueue: swapped,
      hasCustomQueue: true,
      planStartDateKey: '2026-12-17',
    });
    expect(sched.days[3].templateId).toBe('torso_b');
    expect(sched.days[4].templateId).toBe('limbs_a');

    // After finishing TORSO B, LIMBS A becomes index 0 (next day) and nothing is lost!
    const afterFinish = advanceQueueAfterCompletion(
      SEED_TEMPLATES,
      swapped,
      'torso_b',
    );
    expect(afterFinish).toEqual(['limbs_a', 'torso_a', 'limbs_b', 'torso_b']);
  });

  it('shows completed_today after training today, detects 42h recovery conflict & >10d comeback', () => {
    const monEvening = new Date('2026-12-14T20:00:00');
    const logToday = makeLog('l1', 'torso_a', '2026-12-14');
    const res = computeWeeklySchedule({
      now: monEvening,
      logs: [logToday],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'limbs_a',
    });

    expect(res.todayMode).toBe('completed_today');
    expect(res.headline).toBe('Heute erledigt');

    // Recovery guard: if next candidate is torso_b within 24h of torso_a, suggest limbs_a instead
    const guard = checkMuscleRecoveryGuard({
      nowMs: new Date('2026-12-15T14:00:00').getTime(),
      logs: [logToday],
      templates: SEED_TEMPLATES,
      candidateTemplate: SEED_TEMPLATES[2], // torso_b
    });
    expect(guard.shouldSuggestSwap).toBe(true);
    expect(guard.suggestedTemplate?.id).toBe('limbs_a');

    // Comeback break: 11 full days (11.75d) after last workout
    const comeback = checkComebackBreak(
      [logToday],
      new Date('2026-12-26T12:00:00').getTime(),
    );
    expect(comeback.isComeback).toBe(true);
    expect(comeback.daysPaused).toBe(11);
  });

  it('respects real clock time: late evening workout warns gently next morning (<18h) without blocking', () => {
    const thuLateTs = new Date('2026-12-17T21:15:00').getTime();
    const thuLateLog: WorkoutLog = {
      ...makeLog('late1', 'torso_b', '2026-12-17'),
      startedAt: thuLateTs - 3000000,
      finishedAt: thuLateTs,
    };

    // Completed Thursday at 21:15 -> subline proactively mentions tomorrow optimal window (~15:15)
    const thuAfter = computeWeeklySchedule({
      now: new Date('2026-12-17T21:20:00'),
      logs: [thuLateLog],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'limbs_b',
      hasCustomQueue: true,
      planStartDateKey: '2026-12-17',
    });
    expect(thuAfter.todayMode).toBe('completed_today');
    expect(thuAfter.subline).toContain('15:15 Uhr');

    // Friday morning at 09:00 (only ~11.75h after 21:15!) even for opposite split LIMBS B:
    const friMorning = checkTimeRecoveryStatus({
      nowMs: new Date('2026-12-18T09:00:00').getTime(),
      logs: [thuLateLog],
      templates: SEED_TEMPLATES,
      candidateTemplate: SEED_TEMPLATES[3], // limbs_b
    });
    expect(friMorning.kind).toBe('too_soon_after_session');
    expect(friMorning.optimalReadyClock).toBe('15:15');
    expect(friMorning.headline).toContain('Letzte Einheit erst vor 12 Std.');
    expect(friMorning.detail).toContain('15:15 Uhr');

    const friMorningEn = checkTimeRecoveryStatus({
      nowMs: new Date('2026-12-18T09:00:00').getTime(),
      logs: [thuLateLog],
      templates: SEED_TEMPLATES,
      candidateTemplate: SEED_TEMPLATES[3],
      lang: 'en',
    });
    expect(friMorningEn.kind).toBe('too_soon_after_session');
    expect(friMorningEn.headline).toContain('12h ago');
    expect(friMorningEn.detail).toContain('15:15');

    // Friday afternoon at 16:00 (>18h later) -> fully ready!
    const friAfternoon = checkTimeRecoveryStatus({
      nowMs: new Date('2026-12-18T16:00:00').getTime(),
      logs: [thuLateLog],
      templates: SEED_TEMPLATES,
      candidateTemplate: SEED_TEMPLATES[3], // limbs_b
    });
    expect(friAfternoon.kind).toBe('ready');
  });

  it('fills mid-week start on a 3x Mo/Mi/Fr plan smartly with recovery spacing (Fr + So = 2x instead of 1x)', () => {
    const thu = new Date('2026-12-24T12:00:00'); // Thursday
    const custom3xTemplates = [
      { ...SEED_TEMPLATES[1], id: 'tpl_lower_a', code: 'Unterkörper A', title: 'Glutes', order: 0 },
      { ...SEED_TEMPLATES[0], id: 'tpl_upper_a', code: 'Oberkörper', title: 'Haltung', order: 1 },
      { ...SEED_TEMPLATES[3], id: 'tpl_lower_b', code: 'Unterkörper B', title: 'Rückseite', order: 2 },
    ];
    const res = computeWeeklySchedule({
      now: thu,
      logs: [],
      templates: custom3xTemplates,
      nextTemplateId: 'tpl_lower_a',
      trainingWeekdays: [1, 3, 5], // Mo, Mi, Fr
      planStartDateKey: '2026-12-24',
    });

    expect(res.weekTarget).toBe(2);
    expect(res.remainingThisWeek).toBe(2);
    expect(res.days[3].status).toBe('due_today'); // Do (start directly today!)
    expect(res.days[4].status).toBe('planned');   // Fr (preferred weekday)
    expect(res.days[5].status).toBe('rest');
  });

  it('respects weekend preferred weekdays (Di/Do/Sa) and detects back-to-back full-body conflicts', () => {
    const mon = new Date('2026-12-14T10:00:00');
    const gkTemplates = [
      { ...SEED_TEMPLATES[0], id: 'tpl_gk_a', code: 'Ganzkörper A', title: 'Ganzkörper A', order: 0 },
      { ...SEED_TEMPLATES[1], id: 'tpl_gk_b', code: 'Ganzkörper B', title: 'Ganzkörper B', order: 1 },
    ];
    const res = computeWeeklySchedule({
      now: mon,
      logs: [],
      templates: gkTemplates,
      nextTemplateId: 'tpl_gk_a',
      trainingWeekdays: [2, 4, 6], // Di, Do, Sa
    });

    expect(res.weekTarget).toBe(3);
    expect(res.days[1].status).toBe('planned'); // Di
    expect(res.days[3].status).toBe('planned'); // Do
    expect(res.days[5].status).toBe('planned'); // Sa
    expect(res.balance.hasBackToBackSameCategory).toBe(false);

    // Back-to-back Ganzkörper (within 24h) should trigger same_muscle_soon recovery hint
    const gkLog = makeLog('gk1', 'tpl_gk_a', '2026-12-14');
    const advice = checkTimeRecoveryStatus({
      nowMs: new Date('2026-12-15T12:00:00').getTime(),
      logs: [gkLog],
      templates: gkTemplates,
      candidateTemplate: gkTemplates[1],
    });
    expect(advice.kind).toBe('same_muscle_soon');
    expect(advice.headline).toContain('Ganzkörper');
  });
});

describe('muskelbasierte Kollision & echtes Ausbalancieren', () => {
  it('erkennt OK:Torso und OK:Limbs als konfliktfrei ohne exercisesMap (Fallback)', () => {
    const torso = SEED_TEMPLATES.find((t) => t.id === 'torso_a')!;
    const limbs = SEED_TEMPLATES.find((t) => t.id === 'limbs_a')!;
    expect(templatesConflictBackToBack(torso, limbs)).toBe(false);
    expect(templatesConflictBackToBack(torso, torso)).toBe(true);
  });

  it('computeTemplateMuscleOverlap meldet echte betroffene Gruppen für gleiche Torso-Templates', () => {
    const exercisesMap = new Map<string, Exercise>(
      SEED_EXERCISES.map((e) => [e.id, e]),
    );
    const torso_a = SEED_TEMPLATES.find((t) => t.id === 'torso_a')!;
    const torso_b = SEED_TEMPLATES.find((t) => t.id === 'torso_b')!;
    const overlap = computeTemplateMuscleOverlap(torso_a, torso_b, exercisesMap);
    expect(overlap.conflict).toBe(true);
    expect(overlap.affectedGroups.length).toBeGreaterThan(0);
  });

  it('autoBalanceWeekSchedule verschiebt GA+GB an Do+Fr zu Do+Sa (maximaler Abstand)', () => {
    const gkA = { ...SEED_TEMPLATES[0], id: 'gk_a', code: 'GA', order: 0 };
    const gkB = { ...SEED_TEMPLATES[0], id: 'gk_b', code: 'GB', order: 1 };
    const days = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((label, i) => ({
      dayIndex: i,
      weekday: i + 1 > 6 ? 0 : i + 1,
      shortLabel: label,
      longLabel: label,
      dateKey: `2026-12-${14 + i}`,
      dayOfMonth: 14 + i,
      isToday: i === 3,
      isPast: i < 3,
      status: 'rest' as const,
    }));
    const res = autoBalanceWeekSchedule({
      days,
      openDateKeys: ['2026-12-17', '2026-12-18'], // Do + Fr
      currentDayTemplates: { '2026-12-17': 'gk_a', '2026-12-18': 'gk_b' },
      queueIds: ['gk_a', 'gk_b'],
      templates: [gkA, gkB],
      todayIndex: 3,
    });
    expect(res.changed).toBe(true);
    expect(res.activeDates).toContain('2026-12-17');
    expect(res.activeDates).toContain('2026-12-19'); // Sa
    expect(res.activeDates).not.toContain('2026-12-18');
  });

  it('applies calibrated recovery windows by bodyForm (male 42/18, neutral 39/17, female 36/16)', () => {
    const now = Date.UTC(2026, 11, 20, 18, 0, 0);
    const tplUpper = SEED_TEMPLATES[0];
    const log38hAgo: WorkoutLog = {
      id: 'log_38h',
      templateId: tplUpper.id,
      templateTitle: tplUpper.title,
      startedAt: now - 39 * 3600 * 1000,
      finishedAt: now - 38 * 3600 * 1000,
      durationSec: 2700,
      lowSleepMode: false,
      totalVolumeKg: 3000,
      totalSets: 12,
      entries: [],
    };
    expect(
      checkTimeRecoveryStatus({
        nowMs: now,
        logs: [log38hAgo],
        templates: SEED_TEMPLATES,
        candidateTemplate: tplUpper,
        bodyForm: 'male',
      }).kind,
    ).toBe('same_muscle_soon');
    expect(
      checkTimeRecoveryStatus({
        nowMs: now,
        logs: [log38hAgo],
        templates: SEED_TEMPLATES,
        candidateTemplate: tplUpper,
        bodyForm: 'neutral',
      }).kind,
    ).toBe('same_muscle_soon');
    expect(
      checkTimeRecoveryStatus({
        nowMs: now,
        logs: [log38hAgo],
        templates: SEED_TEMPLATES,
        candidateTemplate: tplUpper,
        bodyForm: 'female',
      }).kind,
    ).toBe('ready');
  });

  it('non-destructively moves Sa -> So (replacing So without stacking) and restores So when moved to Mo, keeping base plan intact', () => {
    const monday = new Date(2026, 11, 14, 10, 0, 0); // Mo 2026-12-14
    const baseSchedule = computeWeeklySchedule({
      now: monday,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: SEED_TEMPLATES[0].id,
      trainingWeekdays: [6, 0], // Sa (2026-12-19) & So (2026-12-20)
    });
    const satKey = '2026-12-19';
    const sunKey = '2026-12-20';
    const monKey = '2026-12-14';
    const satOrigTpl = baseSchedule.days.find((d) => d.dateKey === satKey)!.templateId!;
    const sunOrigTpl = baseSchedule.days.find((d) => d.dateKey === sunKey)!.templateId!;
    expect(satOrigTpl).not.toBe(sunOrigTpl);

    // 1) Move Sa -> So: Sa becomes rest, So holds Sa's workout (no stacking), displacedTemplates[So] = sunOrigTpl
    const step1 = moveSessionInWeek({
      fromDateKey: satKey,
      toDateKey: sunKey,
      days: baseSchedule.days,
      currentOpenDateKeys: [satKey, sunKey],
      currentDayTemplates: { [satKey]: satOrigTpl, [sunKey]: sunOrigTpl },
    });
    expect(step1.changed).toBe(true);
    expect(step1.activeDates).toEqual([sunKey]);
    expect(step1.dayTemplates[sunKey]).toBe(satOrigTpl);
    expect(step1.displacedTemplates[sunKey]).toBe(sunOrigTpl);

    const afterMove1 = computeWeeklySchedule({
      now: monday,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: SEED_TEMPLATES[0].id,
      trainingWeekdays: [6, 0],
      weeklyOverride: {
        weekKey: baseSchedule.weekKey,
        activeDates: step1.activeDates,
        dayTemplates: step1.dayTemplates,
        displacedTemplates: step1.displacedTemplates,
      },
    });
    expect(afterMove1.days.find((d) => d.dateKey === satKey)!.status).toBe('rest');
    expect(afterMove1.days.find((d) => d.dateKey === sunKey)!.templateId).toBe(satOrigTpl);
    expect(afterMove1.days.filter((d) => d.status === 'planned')).toHaveLength(1);

    // 2) Move So -> Mo: Mo gets satOrigTpl AND So automatically restores sunOrigTpl!
    const step2 = moveSessionInWeek({
      fromDateKey: sunKey,
      toDateKey: monKey,
      days: afterMove1.days,
      currentOpenDateKeys: step1.activeDates,
      currentDayTemplates: step1.dayTemplates,
      currentDisplacedTemplates: step1.displacedTemplates,
    });
    expect(step2.changed).toBe(true);
    expect(step2.activeDates).toEqual([monKey, sunKey]);
    expect(step2.dayTemplates[monKey]).toBe(satOrigTpl);
    expect(step2.dayTemplates[sunKey]).toBe(sunOrigTpl);
    expect(step2.displacedTemplates[sunKey]).toBeUndefined();

    // 3) Next week automatically resets to unchanged base plan (Sa & So)
    const nextMonday = new Date(2026, 11, 21, 10, 0, 0);
    const nextWeekSchedule = computeWeeklySchedule({
      now: nextMonday,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: SEED_TEMPLATES[0].id,
      trainingWeekdays: [6, 0],
      weeklyOverride: {
        weekKey: baseSchedule.weekKey,
        activeDates: step1.activeDates,
        dayTemplates: step1.dayTemplates,
        displacedTemplates: step1.displacedTemplates,
      },
    });
    expect(nextWeekSchedule.days[5].status).toBe('planned');
    expect(nextWeekSchedule.days[6].status).toBe('planned');

    // 4) Completed days cannot be overwritten
    const completedSunDays = baseSchedule.days.map((d) =>
      d.dateKey === sunKey ? { ...d, status: 'completed' as const } : d,
    );
    const blocked = moveSessionInWeek({
      fromDateKey: satKey,
      toDateKey: sunKey,
      days: completedSunDays,
      currentOpenDateKeys: [satKey, sunKey],
      currentDayTemplates: { [satKey]: satOrigTpl, [sunKey]: sunOrigTpl },
    });
    expect(blocked.changed).toBe(false);
  });
});

it('keeps the late Sunday workout inside the 169-hour autumn DST week', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'Europe/Berlin';
  try {
    const monday = new Date(2026, 9, 19, 0);
    const nextMonday = new Date(2026, 9, 26, 0);
    expect((nextMonday.getTime() - monday.getTime()) / 3600000).toBe(169);
    const sunday = makeLog('dst', 'torso_a', '2026-10-25');
    sunday.finishedAt = new Date(2026, 9, 25, 23, 45).getTime();
    const result = computeWeeklySchedule({ now: new Date(2026, 9, 25, 23, 50), logs: [sunday], templates: SEED_TEMPLATES, nextTemplateId: 'limbs_a' });
    expect(result.completedThisWeek).toBe(1);
    expect(result.days[6].status).toBe('completed');
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});
