import { describe, expect, it } from 'vitest';
import { SEED_TEMPLATES } from '../../db/seedPlanV2';
import {
  checkComebackBreak,
  checkMuscleRecoveryGuard,
  computeWeeklySchedule,
  toLocalDateKey,
} from '../schedule';
import type { WorkoutLog } from '../../types/training';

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
    expect(res.headline).toBe('Auf morgen verschoben');
    expect(res.days[1].status).toBe('postponed');
    expect(res.days[2].status).toBe('planned');
    expect(res.days[2].templateId).toBe('limbs_a');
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
});
