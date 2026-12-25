/**
 * Zentrales Feature-Flag für die Vorschau-/Test-Sandbox in den Einstellungen.
 *
 * Vor dem finalen App-Store-Release einfach auf `false` setzen (oder `import.meta.env.DEV`),
 * damit die gesamte Sandbox sauber deaktiviert wird.
 */
export const PREVIEW_SANDBOX_ENABLED = true;

export type PreviewBodyModel = 'auto' | 'male' | 'female';
export type PreviewAtlasMode = 'auto' | 'volume' | 'recovery';
export type PreviewLoadPreset = 'auto' | 'empty' | 'focus' | 'even' | 'high';
