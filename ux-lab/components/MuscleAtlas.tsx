import type { ComponentProps } from 'react';
import { MuscleAtlas as Atlas } from '../../shared/atlas/MuscleAtlas';
import { AtlasContext } from '../../shared/atlas/ui';
import { SheetFrame, useLab } from './ui';
export { dayText, setText } from '../../shared/atlas/MuscleAtlas';
export function MuscleAtlas(props: ComponentProps<typeof Atlas>) {
  const { s, updateProgress } = useLab();
  return (
    <AtlasContext.Provider
      value={{
        flat: s.progress?.flat,
        female: s.progress?.female,
        updateProgress,
        Sheet: SheetFrame,
      }}
    >
      <Atlas {...props} />
    </AtlasContext.Provider>
  );
}
