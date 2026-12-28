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
