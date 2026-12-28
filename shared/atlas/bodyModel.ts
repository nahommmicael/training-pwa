export type AtlasBodyForm = 'male' | 'female' | 'neutral';

/** The application and its progress view must resolve the same model before the atlas mounts. */
export function resolveAtlasBodyForm(
  profileForm: AtlasBodyForm,
  forced?: 'male' | 'female',
  demo?: 'male' | 'female' | 'real',
): AtlasBodyForm {
  return forced ?? (demo === 'male' || demo === 'female' ? demo : profileForm);
}
