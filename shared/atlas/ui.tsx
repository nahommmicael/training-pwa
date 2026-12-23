import { createContext, useContext, type ReactNode, type ComponentType } from 'react';
type SheetProps = { title: string; onClose: () => void; children: ReactNode };
export type AtlasOptions = { flat?: boolean; female?: boolean };
export const AtlasContext = createContext<
  | (AtlasOptions & {
      updateProgress: (patch: AtlasOptions) => void;
      Sheet: ComponentType<SheetProps>;
    })
  | null
>(null);
export function useAtlas() {
  const context = useContext(AtlasContext);
  if (!context) throw new Error('Missing AtlasContext');
  return context;
}
export function SheetFrame(props: SheetProps) {
  const { Sheet } = useAtlas();
  return <Sheet {...props} />;
}
