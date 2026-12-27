import { describe, expect, it } from 'vitest';
import {
  STRENGTH_TIERS,
  getStrengthTierFact,
  getStrengthTierMaterial,
  getStrengthTierMeta,
} from '../standards';
import {
  TIER_HIGHLIGHT_MAX_FOLLOWUP_WORKOUTS,
  TIER_HIGHLIGHT_TTL_MS,
  countFollowUpWorkouts,
  createTierHighlightRecord,
  dismissTierHighlightRecord,
  parseTierHighlight,
  visibleTierHighlight,
} from '../tierHighlight';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

describe('Teil 1: Prestige-Tier-Leiter (Jade statt Quarz, stabil & kontrastreich)', () => {
  it('hält alle internen Tier-IDs und Indizes non-destruktiv stabil und ersetzt Quarz zentral durch Jade (DE & EN)', () => {
    expect(STRENGTH_TIERS.map((t) => [t.index, t.id])).toEqual([
      [0, 'beginner'],
      [1, 'average'],
      [2, 'intermediate'],
      [3, 'athletic'],
      [4, 'elite'],
    ]);

    const materialsDe = STRENGTH_TIERS.map((t) => getStrengthTierMaterial(t.index, 'de'));
    const materialsEn = STRENGTH_TIERS.map((t) => getStrengthTierMaterial(t.index, 'en'));
    expect(materialsDe).toEqual(['Basalt', 'Jade', 'Bronze', 'Silber', 'Gold']);
    expect(materialsEn).toEqual(['Basalt', 'Jade', 'Bronze', 'Silver', 'Gold']);
    expect(materialsDe.join(' ')).not.toMatch(/Quarz/i);
    expect(materialsEn.join(' ')).not.toMatch(/Quartz/i);
  });

  it('grenzt Stufe 1 (Jade) farblich klar von Stufe 3 (Silber) und allen Nachbarstufen ab', () => {
    const jade = getStrengthTierMeta(1);
    const silver = getStrengthTierMeta(3);
    const basalt = getStrengthTierMeta(0);
    const bronze = getStrengthTierMeta(2);

    // Deutlicher Farbabstand im RGB-Raum (früher Quarz #b6c2d4 vs. Silber #d6e0ef ≈ 49)
    expect(rgbDistance(jade.color, silver.color)).toBeGreaterThan(140);
    expect(rgbDistance(jade.color, basalt.color)).toBeGreaterThan(50);
    expect(rgbDistance(jade.color, bronze.color)).toBeGreaterThan(110);

    for (const language of ['de', 'en'] as const) {
      for (let tier = 0; tier < 5; tier++) {
        const { headline, badge } = getStrengthTierFact(tier, language);
        expect(badge).toContain((tier + 1) + '/5');
        expect(headline + badge).not.toMatch(/%|lifters|Trainierenden|percentile/i);
      }
    }
  });
});

describe('Teil 2: Temporärer Fitness-Level-Meilenstein (Aufstieg, 72h / 2 Workouts, Dismiss)', () => {
  const t0 = Date.UTC(2026, 11, 20, 12, 0);

  it('löst ausschließlich bei echtem Aufstieg aus — niemals bei Gleichstand, Downgrade oder bereits gesehener Stufe', () => {
    expect(createTierHighlightRecord({ fromTier: 1, toTier: 1, now: t0 })).toBeNull();
    expect(createTierHighlightRecord({ fromTier: 3, toTier: 2, now: t0 })).toBeNull();
    expect(createTierHighlightRecord({ fromTier: 0, toTier: 0, now: t0 })).toBeNull();

    const earned = createTierHighlightRecord({ fromTier: 0, toTier: 1, now: t0 });
    expect(earned).toEqual({
      tier: 1,
      fromTier: 0,
      at: t0,
      source: 'workout',
    });

    // Dieselbe oder niedrigere Stufe darf nicht erneut getriggert werden
    expect(
      createTierHighlightRecord({ fromTier: 0, toTier: 1, now: t0 + 1000, existing: earned }),
    ).toBeNull();
  });

  it('läuft nach 72 Stunden ODER 2 abgeschlossenen Folge-Workouts automatisch ab', () => {
    expect(TIER_HIGHLIGHT_TTL_MS).toBe(72 * 60 * 60 * 1000);
    expect(TIER_HIGHLIGHT_MAX_FOLLOWUP_WORKOUTS).toBe(2);

    const record = createTierHighlightRecord({ fromTier: 1, toTier: 2, now: t0 })!;

    // Direkt nach Aufstieg sichtbar (0 Folge-Workouts, < 72h)
    expect(
      visibleTierHighlight(record, 2, false, { now: t0 + 60_000, followUpWorkouts: 0 }),
    ).toEqual(record);

    // Nach 1 Folge-Workout weiterhin sichtbar
    const oneFollowUp = countFollowUpWorkouts(
      [{ finishedAt: t0 - 1000 }, { finishedAt: t0 + 86_400_000 }],
      record.at,
    );
    expect(oneFollowUp).toBe(1);
    expect(
      visibleTierHighlight(record, 2, false, {
        now: t0 + 24 * 60 * 60 * 1000,
        followUpWorkouts: oneFollowUp,
      }),
    ).toEqual(record);

    // Nach 2 Folge-Workouts automatisch ausgeblendet
    const twoFollowUps = countFollowUpWorkouts(
      [{ finishedAt: t0 + 1000 }, { finishedAt: t0 + 2000 }],
      record.at,
    );
    expect(twoFollowUps).toBe(2);
    expect(
      visibleTierHighlight(record, 2, false, {
        now: t0 + 10_000,
        followUpWorkouts: twoFollowUps,
      }),
    ).toBeNull();

    // Nach 72 Stunden auch ohne Folge-Workouts abgelaufen
    expect(
      visibleTierHighlight(record, 2, false, {
        now: t0 + TIER_HIGHLIGHT_TTL_MS,
        followUpWorkouts: 0,
      }),
    ).toBeNull();
  });

  it('bleibt nach Wegdrücken (Dismiss) über Neustart verborgen, erscheint aber beim nächsten höheren Aufstieg wieder', () => {
    const first = createTierHighlightRecord({ fromTier: 1, toTier: 2, now: t0 })!;
    const dismissed = dismissTierHighlightRecord(first, t0 + 5_000);

    // Simulierter App-Neustart: Persistierten Eintrag erneut parsen
    const reloaded = parseTierHighlight(JSON.parse(JSON.stringify(dismissed)), t0 + 10_000);
    expect(reloaded?.dismissedAt).toBe(t0 + 5_000);
    expect(visibleTierHighlight(reloaded, 2, false, { now: t0 + 10_000 })).toBeNull();

    // Nächster echter Aufstieg (Stufe 2 → Stufe 3 Silber) erzeugt einen frischen, sichtbaren Meilenstein
    const nextLevel = createTierHighlightRecord({
      fromTier: 2,
      toTier: 3,
      now: t0 + 20_000,
      existing: reloaded,
    });
    expect(nextLevel).toEqual({
      tier: 3,
      fromTier: 2,
      at: t0 + 20_000,
      source: 'workout',
    });
    expect(visibleTierHighlight(nextLevel, 3, false, { now: t0 + 25_000 })).toEqual(nextLevel);
  });
});
