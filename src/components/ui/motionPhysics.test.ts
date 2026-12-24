import { describe, expect, it } from 'vitest';
import { projectedSegment, rubberBand } from './motionPhysics';

describe('gesture physics', () => {
  it('resists increasingly at both bounds and remains continuous at zero', () => {
    expect(rubberBand(0, 1)).toBe(0);
    expect(rubberBand(-2, 1)).toBe(-rubberBand(2, 1));
    expect(rubberBand(10, 1)).toBeLessThan(1);
    expect(rubberBand(2, 1) - rubberBand(1, 1)).toBeLessThan(rubberBand(1, 1));
  });
  it('projects a flick and always lands on a legal segment', () => {
    expect(projectedSegment(0.35, 3, 3)).toBe(1);
    expect(projectedSegment(1.7, -4, 3)).toBe(1);
    expect(projectedSegment(-0.2, -10, 3)).toBe(0);
    expect(projectedSegment(2.4, 20, 3)).toBe(2);
  });
});
