import { describe, expect, it } from 'vitest';
import {
  INLINE_HISTORY_LIMIT,
  computeScrollTargetTop,
  consumeStrengthFocusJump,
  createStrengthFocusJump,
  filterStrengthSeriesByRange,
  getInlineHistorySlice,
  groupSessionsByMonth,
  shouldShowChartRangeControl,
  shouldShowIndividualChartDots,
} from './exerciseHistory';

const DAY_MS = 86_400_000;

describe('Teil 3: Langzeit-Skalierung Übungshistorie & 1RM-Chart', () => {
  it('begrenzt die Inline-Vorschau auf maximal 5 Einheiten (neueste zuerst) und signalisiert hasMore', () => {
    const sessions = Array.from({ length: 12 }, (_, idx) => ({
      id: idx + 1,
      date: Date.UTC(2026, 0, idx + 1),
    }));

    const slice = getInlineHistorySlice(sessions);
    expect(INLINE_HISTORY_LIMIT).toBe(5);
    expect(slice.items).toHaveLength(5);
    expect(slice.items[0].id).toBe(12);
    expect(slice.items[4].id).toBe(8);
    expect(slice.totalCount).toBe(12);
    expect(slice.hasMore).toBe(true);

    const shortSlice = getInlineHistorySlice(sessions.slice(0, 4));
    expect(shortSlice.items).toHaveLength(4);
    expect(shortSlice.hasMore).toBe(false);
  });

  it('gruppiert Einheiten sauber nach Monat & Jahr in DE und EN', () => {
    const newestFirst = [
      { date: Date.UTC(2026, 11, 22, 12, 0), label: 'a' },
      { date: Date.UTC(2026, 11, 5, 12, 0), label: 'b' },
      { date: Date.UTC(2026, 10, 18, 12, 0), label: 'c' },
      { date: Date.UTC(2025, 11, 29, 12, 0), label: 'd' },
    ];

    const deGroups = groupSessionsByMonth(newestFirst, 'de-DE');
    expect(deGroups.map((g) => g.key)).toEqual(['2026-12', '2026-11', '2025-12']);
    expect(deGroups[0].label).toBe('DEZEMBER 2026');
    expect(deGroups[0].items).toHaveLength(2);
    expect(deGroups[1].label).toBe('NOVEMBER 2026');
    expect(deGroups[2].label).toBe('DEZEMBER 2025');

    const enGroups = groupSessionsByMonth(newestFirst, 'en-US');
    expect(enGroups[0].label).toBe('DECEMBER 2026');
  });

  it('zeigt Zeitraum-Wahl erst ab > 12 Einheiten oder > 90 Tagen Spanne und filtert 3M / 1J / Alle korrekt', () => {
    const now = Date.UTC(2026, 11, 27, 12, 0);

    // 6 sessions within 30 days → no range control
    const shortSeries = Array.from({ length: 6 }, (_, i) => ({
      date: now - (5 - i) * 5 * DAY_MS,
      bestE1Rm: 80 + i,
    }));
    expect(shouldShowChartRangeControl(shortSeries)).toBe(false);

    // 4 sessions spanning 120 days → show range control
    const wideSeries = [
      { date: now - 120 * DAY_MS, bestE1Rm: 70 },
      { date: now - 80 * DAY_MS, bestE1Rm: 75 },
      { date: now - 30 * DAY_MS, bestE1Rm: 80 },
      { date: now, bestE1Rm: 82.5 },
    ];
    expect(shouldShowChartRangeControl(wideSeries)).toBe(true);

    // 14 sessions within 40 days → show range control
    const denseSeries = Array.from({ length: 14 }, (_, i) => ({
      date: now - (13 - i) * 3 * DAY_MS,
      bestE1Rm: 60 + i,
    }));
    expect(shouldShowChartRangeControl(denseSeries)).toBe(true);

    // Filtering 3M (90d), 1Y (365d), All
    const multiYear = [
      { date: now - 420 * DAY_MS, bestE1Rm: 60 },
      { date: now - 200 * DAY_MS, bestE1Rm: 70 },
      { date: now - 60 * DAY_MS, bestE1Rm: 78 },
      { date: now - 10 * DAY_MS, bestE1Rm: 82 },
    ];
    expect(filterStrengthSeriesByRange(multiYear, '3m', now)).toHaveLength(2);
    expect(filterStrengthSeriesByRange(multiYear, '1y', now)).toHaveLength(3);
    expect(filterStrengthSeriesByRange(multiYear, 'all', now)).toHaveLength(4);
  });

  it('blendet Einzelpunkte im 1RM-Chart ab > 16 Punkten aus', () => {
    expect(shouldShowIndividualChartDots(2)).toBe(true);
    expect(shouldShowIndividualChartDots(16)).toBe(true);
    expect(shouldShowIndividualChartDots(17)).toBe(false);
    expect(shouldShowIndividualChartDots(120)).toBe(false);
  });

  it('setzt das einmalige Sprungziel für Rekord → Kraft-Screen, klappt die Ziel-Übung auf und verbraucht es direkt', () => {
    const jump = createStrengthFocusJump('barbell_bench_press');
    expect(jump).toEqual({
      segment: 'strength',
      dayFilter: 'all',
      strengthQuery: '',
      selectedExerciseId: 'barbell_bench_press',
      pendingFocusExerciseId: 'barbell_bench_press',
    });

    // Solange noch nicht im Kraft-Tab: Sprungziel bleibt unangetastet
    const waiting = consumeStrengthFocusJump({
      segment: 'overview',
      pendingFocusExerciseId: jump.pendingFocusExerciseId,
      visibleExerciseIds: ['incline_chest_press', 'barbell_bench_press'],
    });
    expect(waiting.targetExerciseId).toBeNull();
    expect(waiting.nextPendingFocusExerciseId).toBe('barbell_bench_press');

    // Im Kraft-Tab: Ziel wird einmalig ausgelöst und sofort verbraucht
    const consumed = consumeStrengthFocusJump({
      segment: 'strength',
      pendingFocusExerciseId: jump.pendingFocusExerciseId,
      visibleExerciseIds: ['incline_chest_press', 'barbell_bench_press'],
    });
    expect(consumed.targetExerciseId).toBe('barbell_bench_press');
    expect(consumed.nextPendingFocusExerciseId).toBeNull();

    // Zweiter Durchlauf ohne neues Sprungziel löst nichts mehr aus
    const secondPass = consumeStrengthFocusJump({
      segment: 'strength',
      pendingFocusExerciseId: consumed.nextPendingFocusExerciseId,
      visibleExerciseIds: ['incline_chest_press', 'barbell_bench_press'],
    });
    expect(secondPass.targetExerciseId).toBeNull();

    // Scroll-Berechnung im Scroll-Container mit Header-/Safe-Area-Offset
    expect(
      computeScrollTargetTop({
        elementTop: 640,
        containerTop: 0,
        containerScrollTop: 120,
        offsetPx: 72,
      }),
    ).toBe(688);
    expect(
      computeScrollTargetTop({
        elementTop: 20,
        containerTop: 0,
        containerScrollTop: 0,
        offsetPx: 72,
      }),
    ).toBe(0);
  });
});
