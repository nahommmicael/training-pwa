import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { haptics } from './haptics';
import type { AppTab } from '../components/layout/BottomTabBar';

// Lifetime is one mounted app/profile. Keep only scalar UI state, never DOM or renderer references.
type Selection = string | number | boolean | null;
export class TabMemory {
  private values = new Map<string, Selection>();
  save(key: string, value: Selection) { this.values.set(key, value); }
  read<T extends Selection>(key: string, fallback: T): T {
    return this.values.has(key) ? this.values.get(key) as T : fallback;
  }
  scrollTarget(tab: string) {
    if (tab === 'progress' && this.read<string | null>('pendingFocusExerciseId', null)) return undefined;
    return this.read<number>('scroll:' + tab, 0);
  }
}
export type OnboardingMode = 'closed' | 'initial' | 'manual' | 'preview';

export function onboardingLanding(mode: OnboardingMode, currentTab: AppTab, hasActiveWorkout: boolean, memory: TabMemory) {
  if (mode === 'preview') return { tab: currentTab, resetWorkoutView: false, minimizeWorkout: false };
  memory.save('scroll:training', 0);
  memory.save('scroll:onboarding', 0);
  return { tab: 'training' as const, resetWorkoutView: true, minimizeWorkout: hasActiveWorkout };
}

export const TabContext = createContext<TabMemory | null>(null);

export function useTabValue<T extends Selection>(key: string, initial: T) {
  const memory = useContext(TabContext);
  const [value, setValue] = useState<T>(() => memory ? memory.read(key, initial) : initial);
  useLayoutEffect(() => { memory?.save(key, value); }, [memory, key, value]);
  return [value, setValue] as const;
}

export function useTabScroll(memory: TabMemory, screen: string, ready: boolean) {
  useLayoutEffect(() => {
    if (!ready) return;
    const scroller = document.querySelector<HTMLElement>('[data-app-scroll]');
    if (!scroller) return;
    const target = memory.scrollTarget(screen);
    window.scrollTo(0, 0);
    if (target !== undefined) scroller.scrollTop = target;
    const save = () => memory.save('scroll:' + screen, Math.max(0, scroller.scrollTop));
    scroller.addEventListener('scroll', save, { passive: true });
    return () => scroller.removeEventListener('scroll', save);
  }, [screen, ready, memory]);
}

export function acceptsEdgeBack(startX: number, dx: number, dy: number, blocked: boolean) {
  return !blocked && startX >= 0 && startX <= 28 && dx > 64 && dx > Math.abs(dy) * 1.6;
}

function blocked(target: Element) {
  if (document.querySelector('[aria-modal="true"],[role="dialog"],dialog[open]') ||
    document.activeElement?.matches('input,textarea,select,[contenteditable="true"]') ||
    target.closest('input,textarea,select,button,a,[role="slider"],[contenteditable],canvas,.atlas-stage,.sliding-segment-control,[data-no-edge]')) return true;
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

// Only views with an explicit, visible back action opt in. Never take ownership of scrolling.
export function useEdgeBack(enabled: boolean) {
  useLayoutEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number; id: number; button: HTMLButtonElement; route: string } | undefined;
    const cancel = () => { start = undefined; };
    const begin = (e: TouchEvent) => {
      cancel();
      if (e.touches.length !== 1 || e.touches[0].clientX > 28 || !(e.target instanceof Element)) return;
      const button = document.querySelector<HTMLButtonElement>('button[data-edge-back]:not(:disabled)');
      if (!button?.getClientRects().length || blocked(e.target)) return;
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, id: t.identifier, button, route: button.dataset.edgeBack! };
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      if (e.touches.length !== 1 || (Math.abs(t.clientY - start.y) > 10 &&
          Math.abs(t.clientY - start.y) >= Math.abs(t.clientX - start.x))) cancel();
    };
    const end = (e: TouchEvent) => {
      const from = start;
      cancel();
      const t = e.changedTouches[0];
      if (!from || !t || t.identifier !== from.id || !from.button.isConnected || from.button.disabled ||
          from.button.dataset.edgeBack !== from.route || !(e.target instanceof Element)) return;
      if (acceptsEdgeBack(from.x, t.clientX - from.x, t.clientY - from.y, blocked(e.target))) {
        haptics.selection();
        from.button.click();
      }
    };
    const options = { capture: true, passive: true };
    document.addEventListener('touchstart', begin, options);
    document.addEventListener('touchmove', move, options);
    document.addEventListener('touchend', end, options);
    document.addEventListener('touchcancel', cancel, options);
    return () => {
      document.removeEventListener('touchstart', begin, true);
      document.removeEventListener('touchmove', move, true);
      document.removeEventListener('touchend', end, true);
      document.removeEventListener('touchcancel', cancel, true);
    };
  }, [enabled]);
}
