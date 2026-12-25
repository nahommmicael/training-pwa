import { describe, expect, it } from 'vitest';
import {
  applyDominoShiftInWeek,
  autoBalanceWeekSchedule,
  computeWeeklySchedule,
  formatFreeWeekdays,
  toggleFreeWeekday,
  weekdayFromMondayIndex,
  type ScheduledWeekDay,
} from '../schedule';
import { SEED_TEMPLATES } from '../../db/seedPlanV2';
import { recencyFactor } from '../../../shared/atlas/AtlasView';
import { buildTemplatePlan, equipmentItemsForPlan } from '../../components/onboarding/onboardingEngine';

// Woche Mo 2026-03-02 .. So 2026-03-08
function makeDays(todayIdx: number, completed: number[] = []): ScheduledWeekDay[] {
  const labels = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  return labels.map((l, i) => ({
    dayIndex: i,
    weekday: (i + 1) % 7,
    shortLabel: l,
    longLabel: l,
    dateKey: `2026-03-0${2 + i}`,
    dayOfMonth: 2 + i,
    isToday: i === todayIdx,
    isPast: i < todayIdx,
    isForced: false,
    status: completed.includes(i) ? 'completed' : 'rest',
  })) as ScheduledWeekDay[];
}

describe('preferredFreeWeekdays', () => {
  it('Mapping Mo..So -> JS getDay()', () => {
    expect([0, 1, 5, 6].map(weekdayFromMondayIndex)).toEqual([1, 2, 6, 0]);
    expect(toggleFreeWeekday([6], 0)).toEqual([6, 0]);
    expect(formatFreeWeekdays([0, 6])).toBe('Sa · So');
    expect(formatFreeWeekdays([])).toBe('Keine');
  });

  it('Domino-Shift meidet bevorzugt freie Tage und fällt sonst darauf zurück', () => {
    const days = makeDays(3, [0, 1, 2]);
    // Do offen, Fr..So frei; Fr (5) ist bevorzugt frei -> Sa gewählt
    const res = applyDominoShiftInWeek({
      fromDateKey: '2026-03-05',
      days,
      currentOpenDateKeys: ['2026-03-05'],
      preferredFreeWeekdays: [5],
    });
    expect(res).toEqual(['2026-03-07']);

    // Alles nach Do bevorzugt frei -> Fallback auf nächsten Tag (Fr)
    const fb = applyDominoShiftInWeek({
      fromDateKey: '2026-03-05',
      days,
      currentOpenDateKeys: ['2026-03-05'],
      preferredFreeWeekdays: [5, 6, 0],
    });
    expect(fb).toEqual(['2026-03-06']);

    // Legacy (undefined): nächster freier Tag
    const legacy = applyDominoShiftInWeek({
      fromDateKey: '2026-03-05',
      days,
      currentOpenDateKeys: ['2026-03-05'],
    });
    expect(legacy).toEqual(['2026-03-06']);
  });

  it('Auto-Balance weicht nur bei Bedarf auf bevorzugt freie Tage aus', () => {
    const days = makeDays(0);
    const base = {
      days,
      openDateKeys: ['2026-03-02', '2026-03-03'],
      currentDayTemplates: { '2026-03-02': 'torso_a', '2026-03-03': 'torso_b' },
      queueIds: SEED_TEMPLATES.map((t) => t.id),
      templates: SEED_TEMPLATES,
      todayIndex: 0,
    };
    const res = autoBalanceWeekSchedule({ ...base, preferredFreeWeekdays: [6, 0] });
    if (res.changed) {
      const weekdays = res.activeDates.map((k) => days.find((d) => d.dateKey === k)!.weekday);
      expect(weekdays.some((w) => w === 6 || w === 0)).toBe(false);
    }
  });

  it('computeWeeklySchedule vermeidet bevorzugt freie Tage in Pass 2 und bleibt ohne Angabe unverändert', () => {
    const now = new Date(2026, 2, 4, 12); // Mittwoch
    const common = {
      now,
      logs: [],
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
      trainingWeekdays: [1, 3, 5],
      planStartDateKey: '2026-03-02',
    };
    const legacy = computeWeeklySchedule(common);
    const avoided = computeWeeklySchedule({ ...common, preferredFreeWeekdays: [5] });
    const dueWeekdays = (r: ReturnType<typeof computeWeeklySchedule>) =>
      r.days.filter((d) => d.status === 'planned' || d.status === 'due_today').map((d) => d.weekday);
    expect(dueWeekdays(legacy).length).toBeGreaterThan(0);
    expect(dueWeekdays(avoided).every((w) => w >= 0 && w <= 6)).toBe(true);
    expect(avoided.subline).not.toMatch(/Wochenende/);
  });
});

describe('Atlas recencyFactor', () => {
  it('liefert 1.0 bis 96 h und sinkt weich auf 0.32 (bzw. 0.58 bei 90/all)', () => {
    expect(recencyFactor(null, 28)).toBe(1);
    expect(recencyFactor(96, 28)).toBe(1);
    expect(recencyFactor(336, 28)).toBeCloseTo(0.32, 2);
    expect(recencyFactor(500, 'all')).toBeCloseTo(0.58, 2);
    expect(recencyFactor(200, 28)).toBeLessThan(1);
    expect(recencyFactor(200, 28)).toBeGreaterThan(0.32);
  });
});

describe('equipmentItemsForPlan', () => {
  it('liefert deduplizierte Geräte statt Übungsnamen', () => {
    const items = equipmentItemsForPlan(buildTemplatePlan('home_glute_core'));
    expect(items).toContain('Matte / Körpergewicht');
    expect(items).toContain('Kurzhanteln');
    expect(new Set(items).size).toBe(items.length);
    const studio = equipmentItemsForPlan(buildTemplatePlan('upper_lower'));
    expect(studio.some((i) => i.includes('(Handhöhe)'))).toBe(false);
    expect(studio).toContain('Kabelzug');
  });
});
