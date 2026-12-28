import { describe, expect, it } from 'vitest';
import { onboardingLanding, TabMemory } from '../navigation';

describe('onboarding completion navigation', () => {
  it.each(['initial', 'manual'] as const)('lands a completed %s session at the top of training', mode => {
    const memory = new TabMemory();
    memory.save('scroll:training', 830);
    memory.save('scroll:onboarding', 177);
    expect(onboardingLanding(mode, 'plan', false, memory)).toEqual({ tab: 'training', resetWorkoutView: true, minimizeWorkout: false });
    expect(memory.scrollTarget('training')).toBe(0);
    expect(memory.scrollTarget('onboarding')).toBe(0);
  });
  it('keeps a running session available to resume and preserves sandbox preview navigation', () => {
    const memory = new TabMemory();
    expect(onboardingLanding('manual', 'plan', true, memory).minimizeWorkout).toBe(true);
    memory.save('scroll:training', 200);
    expect(onboardingLanding('preview', 'plan', false, memory)).toEqual({ tab: 'plan', resetWorkoutView: false, minimizeWorkout: false });
    expect(memory.scrollTarget('training')).toBe(200);
  });
});
