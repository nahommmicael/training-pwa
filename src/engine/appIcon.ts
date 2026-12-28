import { Capacitor, registerPlugin } from '@capacitor/core';

export const iconNames = { graphit: null, blue: 'AppIconBlau', beige: 'AppIconBeige', rose: 'AppIconRose' } as const;
export type IconName = keyof typeof iconNames;
interface IconState { name: IconName; supported: boolean }
const native = registerPlugin<{
  getCurrentIcon(): Promise<IconState>;
  setIcon(options: { name: IconName }): Promise<void>;
}>('OMUSAppIcon');

export async function getCurrentIcon(): Promise<IconState> {
  if (Capacitor.isPluginAvailable('OMUSAppIcon')) {
    try { return await native.getCurrentIcon(); } catch { /* Web fallback */ }
  }
  return { name: 'graphit', supported: false };
}

export async function setIcon(name: IconName | 'default') {
  if (!Capacitor.isPluginAvailable('OMUSAppIcon')) return false;
  try {
    await native.setIcon({ name: name === 'default' ? 'graphit' : name });
    return true;
  } catch { return false; }
}

type Theme = import('../components/ui/StoneAppBackground').StoneTheme;

export function iconForTheme(theme: Theme): IconName {
  return theme === 'graphite' ? 'graphit' : theme;
}

export function iconMismatch(theme: Theme, current?: IconName) {
  return current !== undefined && current !== iconForTheme(theme);
}

// One explicit request per initial onboarding, consumed only after the plan screen settles.
export const ICON_SETTLE_MS = 300;

export function createIconOptIn(change = setIcon) {
  let used = false;
  let pendingAppIcon: IconName | undefined;
  const visible = (theme: Theme, current?: IconName) => !used && iconMismatch(theme, current);

  return {
    visible,
    queue(theme: Theme, current: IconName | undefined, enabled: boolean) {
      pendingAppIcon = enabled && visible(theme, current) ? iconForTheme(theme) : undefined;
    },
    cancel() {
      pendingAppIcon = undefined;
    },
    settle(planScreenVisible: boolean): (() => void) | undefined {
      if (!planScreenVisible || !pendingAppIcon || used) return;
      const timer = setTimeout(async () => {
        if (!pendingAppIcon || used) return;
        const target = pendingAppIcon;
        pendingAppIcon = undefined;
        used = true;
        try { await change(target); } catch { /* Onboarding continues regardless. */ }
      }, ICON_SETTLE_MS);
      return () => clearTimeout(timer);
    },
  };
}
