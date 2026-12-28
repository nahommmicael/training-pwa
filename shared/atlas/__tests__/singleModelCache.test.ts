import { describe, expect, it, vi } from 'vitest';
import { SingleModelCache } from '../singleModelCache';
import { resolveAtlasBodyForm } from '../bodyModel';

describe('one-slot atlas preload', () => {
  it('preloads and reuses the same decoded female mesh across consumer lifetimes', async () => {
    const dispose = vi.fn();
    const load = vi.fn(async (key: string) => ({ key }));
    const cache = new SingleModelCache(load, dispose);
    const geometry = await cache.preload('female');
    const reveal = cache.acquire('female', vi.fn());
    expect(await reveal.promise).toBe(geometry);
    reveal.release();
    const progress = cache.acquire('female', vi.fn());
    expect(await progress.promise).toBe(geometry);
    progress.release();
    expect(load).toHaveBeenCalledTimes(1);
    expect(dispose).not.toHaveBeenCalled();
    cache.clear();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledWith(geometry);
  });

  it('aborts stale sex changes and disposes any late asset without replacing the selected slot', async () => {
    const pending = new Map<string, { resolve: (value: string) => void; signal: AbortSignal }>();
    const dispose = vi.fn();
    const cache = new SingleModelCache((key: string, signal) => new Promise<string>(resolve => pending.set(key, { resolve, signal })), dispose);
    const evicted = vi.fn();
    const male = cache.acquire('male', evicted);
    const stale = male.promise.catch(error => error);
    await Promise.resolve();
    const female = cache.preload('female');
    await Promise.resolve();
    expect(pending.get('male')!.signal.aborted).toBe(true);
    expect(evicted).toHaveBeenCalledOnce();
    pending.get('female')!.resolve('female-geometry');
    expect(await female).toBe('female-geometry');
    pending.get('male')!.resolve('late-male-geometry');
    expect((await stale).name).toBe('AbortError');
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledWith('late-male-geometry');
    expect(await cache.preload('female')).toBe('female-geometry');
  });

  it('detaches all current consumers before disposing and replacing the single cached asset', async () => {
    const order: string[] = [];
    const cache = new SingleModelCache(async (key: string) => key, value => order.push(`dispose:${value}`));
    const first = cache.acquire('male', () => order.push('detach:male'));
    await first.promise;
    expect(await cache.preload('female')).toBe('female');
    expect(order).toEqual(['detach:male', 'dispose:male']);
    expect(resolveAtlasBodyForm('female')).toBe('female');
    expect(resolveAtlasBodyForm('female', 'male', 'female')).toBe('male');
    expect(resolveAtlasBodyForm('neutral', undefined, 'female')).toBe('female');
  });
});
