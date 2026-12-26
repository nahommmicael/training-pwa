import { Capacitor, registerPlugin } from '@capacitor/core';

export type TexturePreset = 'sandShift' | 'stoneClick' | 'goldPulse' | 'weightLock' | 'restDone' | 'detent';

interface TextureHapticsPlugin {
  play(options: { preset: TexturePreset; id: string }): Promise<{ handled: boolean }>;
  stop(options: { id?: string }): Promise<void>;
}

const native = registerPlugin<TextureHapticsPlugin>('TextureHaptics');

export function supportsTextureHaptics(): boolean {
  return Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('TextureHaptics');
}

export async function playTexture(preset: TexturePreset, id: string): Promise<boolean> {
  try {
    if (!supportsTextureHaptics()) return false;
    return (await native.play({ preset, id })).handled;
  } catch {
    return false;
  }
}

export function stopTexture(id?: string): void {
  if (supportsTextureHaptics()) void native.stop({ id }).catch(() => {});
}
