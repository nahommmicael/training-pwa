import { describe, expect, it } from 'vitest';
import { allocateSupplementId, takenToday, type Supplement } from '../supplements';
import { parseTierHighlight, visibleTierHighlight, TIER_HIGHLIGHT_TTL_MS } from '../tierHighlight';

describe('daily supplement routine', () => {
  const item: Supplement = { id: 21000, name: 'Kreatin', dose: '5 g', time: '09:00', active: true, takenDate: '2026-12-26' };
  it('resets the checkmark at local midnight without deleting the reminder', () => {
    expect(takenToday(item, new Date(2026, 11, 26, 23, 59))).toBe(true);
    expect(takenToday(item, new Date(2026, 11, 27, 0, 0))).toBe(false);
  });
  it('allocates a distinct notification ID in the supplement namespace', () => {
    expect(allocateSupplementId({ items: [item], nextId: 21000, dismissed: true })).toBe(21001);
  });
});

describe('real tier highlights', () => {
  const now = 10000000;
  it('discards legacy or sandbox data and expired notices', () => {
    expect(parseTierHighlight({ tier: 4, at: now }, now)).toBeNull();
    expect(parseTierHighlight({ tier: 4, at: now, source: 'preview' }, now)).toBeNull();
    expect(parseTierHighlight({ tier: 4, at: now - TIER_HIGHLIGHT_TTL_MS, source: 'workout' }, now)).toBeNull();
  });
  it('only displays an earned notice matching the current real tier', () => {
    const item = parseTierHighlight({ tier: 4, at: now, source: 'workout' }, now);
    expect(visibleTierHighlight(item, 2, false)).toBeNull();
    expect(visibleTierHighlight(item, 4, true)).toBeNull();
    expect(visibleTierHighlight(item, 4, false)).toEqual(item);
  });
});
