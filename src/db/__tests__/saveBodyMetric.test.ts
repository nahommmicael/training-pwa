import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { db } from '../database';
import { saveBodyMetric } from '../saveBodyMetric';

it('updates one manual row per profile and only writes back weight edits', async () => {
  await db.delete();
  await db.open();
  const write = vi.fn();
  await saveBodyMetric('a', 'weight', 80, write);
  await saveBodyMetric('a', 'waist', 77, write);
  await saveBodyMetric('a', 'weight', 81, write);
  await saveBodyMetric('b', 'weight', 90, write);
  expect(write).toHaveBeenCalledTimes(3);
  expect(write.mock.calls[1][0].weightMeasuredAt).toBeGreaterThan(write.mock.calls[0][0].weightMeasuredAt);
  expect(await db.bodyMetrics.count()).toBe(2);
  expect(await db.bodyMetrics.where('profileId').equals('a').first()).toMatchObject({
    source: 'manual', weightKg: 81, waistCm: 77,
  });
});

it('rejects imported Health rows and Health updates in the backup table', async () => {
  await db.delete();
  await db.open();
  const manual = { id: 'm', date: '2026-03-29', createdAt: 1, weightKg: 80 };
  const imported = JSON.parse(JSON.stringify({ ...manual, source: 'apple_health' }));
  await expect(db.bodyMetrics.put(imported)).rejects.toThrow(/health cache/);
  await db.bodyMetrics.put(manual);
  await expect(db.bodyMetrics.put(imported)).rejects.toThrow(/health cache/);
  expect(await db.bodyMetrics.get('m')).toEqual(manual);
});
