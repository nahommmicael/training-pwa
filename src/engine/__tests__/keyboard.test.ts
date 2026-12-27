import { describe, expect, it } from 'vitest';
import { keyboardInset, focusDelta } from '../keyboard';

describe('keyboard layout', () => {
  it('prefers native heights including hide over stale viewport dimensions', () => {
    expect(keyboardInset(874, 874, 336)).toBe(336);
    expect(keyboardInset(874, 538, 0)).toBe(0);
  });
  it('uses the visual viewport without reacting to browser chrome', () => {
    expect(keyboardInset(812, 500)).toBe(312);
    expect(keyboardInset(812, 768)).toBe(0);
  });
  it('centers a covered input above the Done bar without scrolling visible fields', () => {
    expect(focusDelta(100, 400, 590, 630)).toBe(360);
    expect(focusDelta(100, 400, 230, 270)).toBe(0);
    expect(focusDelta(100, 400, 104, 144)).toBeLessThan(0);
    expect(focusDelta(100, 88, 104, 144)).toBe(0);
  });
});
