import { describe, expect, it } from 'vitest';
import { displayStepKg, formatDisplayWeight, formatLocalizedNumber, toCanonicalWeight, toDisplayWeight } from '../weightUnits';
import { formatWeight } from '../progression';

describe('canonical mass units and localized formatting', () => {
  it('round-trips kg and lbs without altering canonical history', () => {
    const stored = 40;
    const displayed = toDisplayWeight(stored, 'lbs');
    expect(displayed).toBeCloseTo(88.1849048, 7);
    expect(toCanonicalWeight(displayed, 'lbs')).toBeCloseTo(stored, 10);
    expect(toDisplayWeight(stored, 'kg')).toBe(stored);
    expect(toCanonicalWeight(100, 'lbs')).toBeCloseTo(45.359237, 5);
  });
  it('formats decimal values in DE and EN, independently of mass unit', () => {
    expect(formatWeight(12.5, 'kg', 'de')).toBe('12,5');
    expect(formatWeight(12.5, 'kg', 'en')).toBe('12.5');
    expect(formatDisplayWeight(40, 'lbs', 'de')).toBe('88,18');
    expect(formatDisplayWeight(40, 'lbs', 'en')).toBe('88.18');
    expect(formatLocalizedNumber(3.75, 'de')).toBe('3,75');
    expect(formatLocalizedNumber(3.75, 'en')).toBe('3.75');
  });
  it('makes manual plate increments practical without storing pounds', () => {
    const step = displayStepKg(2.5, 'lbs');
    expect(toDisplayWeight(step, 'lbs')).toBeCloseTo(5, 8);
    expect(displayStepKg(2.5, 'kg')).toBe(2.5);
    expect(toDisplayWeight(displayStepKg(1.25, 'lbs'), 'lbs')).toBeCloseTo(2.5, 8);
  });
});
