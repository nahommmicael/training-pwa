import { expect, it } from 'vitest';
import { sculpt } from '../components/atlasSculpt';
import { classifyAtlasPoint, decodeAtlasMesh } from '../../shared/atlas/maleAtlasMesh';
import { regionKeys, type Region } from '../state/progress';

it.each([false, true])(
  'enthält 18 getrennte Muskelgruppen und eine neutrale Basis (weiblich %s)',
  (female) => {
    const mesh = sculpt(female);
    const zones = mesh.getAttribute('zone');
    expect(new Set(zones.array)).toEqual(new Set([0, ...regionKeys.map((_, i) => i + 1)]));
    expect(mesh.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    expect(mesh.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
    const index = mesh.getIndex()!;
    for (let i = 0; i < index.count; i += 3) {
      const zone = zones.getX(index.getX(i));
      if (zone !== zones.getX(index.getX(i + 1)) || zone !== zones.getX(index.getX(i + 2)))
        throw Error('Uneindeutige Dreieckszuordnung');
    }
    mesh.dispose();
  },
);

it.each([
  { label: 'Männermodell', asset: '../../shared/atlas/male-atlas.bin', female: false },
  { label: 'Frauenmodell', asset: '../../shared/atlas/female-atlas.bin', female: true },
])(
  'dekodiert das nahtlose CC0-$label sauber und deckt alle 18 Muskelgruppen ab',
  async ({ asset, female }) => {
    const fsId: string = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsId)) as {
      readFileSync(path: URL): Uint8Array;
    };
    const file = readFileSync(new URL(asset, import.meta.url));
    const ab = Uint8Array.from(file).buffer;
    const geo = decodeAtlasMesh(ab, female);

    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const idx = geo.getAttribute('muscleIdx');
    const wt = geo.getAttribute('muscleWt');

    expect(pos.count).toBeGreaterThan(8000);
    expect(pos.array.every(Number.isFinite)).toBe(true);
    expect(norm.array.every(Number.isFinite)).toBe(true);
    expect(wt.array.every((w) => Number.isFinite(w) && w >= 0 && w <= 1.001)).toBe(true);

    const seen = new Set<Region>();
    let neutralCount = 0;
    for (let i = 0; i < pos.count; i++) {
      const region = classifyAtlasPoint(
        pos.getX(i),
        pos.getY(i),
        pos.getZ(i),
        norm.getX(i),
        norm.getY(i),
        norm.getZ(i),
        female,
      );
      if (region) seen.add(region);
      else neutralCount++;
    }

    expect(seen).toEqual(new Set(regionKeys));
    expect(neutralCount).toBeGreaterThan(500);
    expect(idx.count).toBe(pos.count);
    geo.dispose();
  },
);
