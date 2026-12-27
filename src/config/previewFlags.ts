/** Opt-in developer sandbox, excluded from release builds. */
export const PREVIEW_SANDBOX_ENABLED = import.meta.env.VITE_ENABLE_SANDBOX === 'true';

export type PreviewBodyModel = 'auto' | 'male' | 'female';
export type PreviewAtlasMode = 'auto' | 'volume' | 'recovery';
export type PreviewLoadPreset = 'auto' | 'empty' | 'focus' | 'even' | 'high';
export type PreviewHealthMode = 'off' | 'optimal' | 'deficit' | 'sleep_plateau' | 'sleep_only' | 'creatine' | 'none';
