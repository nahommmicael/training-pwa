import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { decodeAtlasMesh } from '../maleAtlasMesh';
import { atlasCluster, atlasNeighbors, regionKeys } from '../data';

it.each(['male', 'female'])('%s atlas has a weighted zone for every list entry', model => {
  const mesh = decodeAtlasMesh(Uint8Array.from(readFileSync('shared/atlas/' + model + '-atlas.bin')).buffer, model === 'female');
  try {
    const ids = mesh.getAttribute('muscleIdx').array;
    const weights = mesh.getAttribute('muscleWt').array;
    const counts = regionKeys.map(() => 0);
    ids.forEach((id, i) => { if (id && weights[i] > 0.1) counts[id - 1]++; });
    expect(regionKeys.filter((_, i) => !counts[i])).toEqual([]);
  } finally { mesh.dispose(); }
});

it('offers shortcuts only to mapped targets outside the same focus group', () => {
  expect(atlasNeighbors.quads).toEqual(['adductors']);
  expect(atlasNeighbors.upper_back).toContain('traps');
  for (const [source, targets] of Object.entries(atlasNeighbors)) {
    for (const target of targets) {
      expect(regionKeys).toContain(target);
      expect(target).not.toBe(source);
    }
  }
});

it('keeps the same ordered pills for every member, and omits unconnected regions', () => {
  for (const cluster of [['quads', 'adductors', 'hamstrings'], ['chest', 'front_delts']] as const) {
    for (const id of cluster) expect(atlasCluster(id)).toEqual(cluster);
  }
  expect(atlasCluster('abs')).toEqual([]);
});
