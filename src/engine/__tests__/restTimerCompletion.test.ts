import { describe, expect, it } from 'vitest';
import { RestTimerCompletionTracker, restTimerIdentity } from '../restTimerCompletion';

const foreground = { isActive: true, activeSince: 100 };
const endsAt = 10_000;

describe('rest completion lifecycle', () => {
  it('fires once when a continuously foreground timer crosses its end', () => {
    const tracker = new RestTimerCompletionTracker();
    expect(tracker.observe('session:one', endsAt, 9_000, foreground)).toBe('waiting');
    expect(tracker.observe('session:one', endsAt, 10_010, foreground)).toBe('foreground');
    expect(tracker.observe('session:one', endsAt, 10_030, foreground)).toBe('already-completed');
  });

  it('consumes an expired timer silently on resume even within the normal grace interval', () => {
    const tracker = new RestTimerCompletionTracker();
    tracker.observe('session:one', endsAt, 9_000, foreground);
    expect(tracker.observe('session:one', endsAt, 10_020, { isActive: true, activeSince: 10_015 })).toBe('silent');
    expect(tracker.observe('session:one', endsAt, 10_030, foreground)).toBe('already-completed');
  });

  it('does not replay a timer that expired while inactive or was restored already expired', () => {
    const tracker = new RestTimerCompletionTracker();
    tracker.observe('session:one', endsAt, 9_000, foreground);
    expect(tracker.observe('session:one', endsAt, 10_010, { ...foreground, isActive: false })).toBe('silent');
    expect(tracker.observe('session:one', endsAt, 10_020, foreground)).toBe('already-completed');
    expect(tracker.observe('restored', endsAt, 10_020, foreground)).toBe('silent');
  });

  it('permits a new expiry after extending a completed rest without replaying the old expiry', () => {
    const tracker = new RestTimerCompletionTracker();
    tracker.observe('session:one', endsAt, 9_000, foreground);
    expect(tracker.observe('session:one', endsAt, 10_010, foreground)).toBe('foreground');
    expect(tracker.observe('session:one', 40_000, 10_100, foreground)).toBe('waiting');
    expect(tracker.observe('session:one', 40_000, 40_010, foreground)).toBe('foreground');
    expect(tracker.observe('session:one', endsAt, 40_020, foreground)).toBe('already-completed');
    expect(restTimerIdentity({ endsAt, durationSec: 90, exerciseName: 'A', instanceId: 'one' }, 'session')).toBe('session:one');
  });
});
