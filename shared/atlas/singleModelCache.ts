/** A single decoded asset and at most one fetch/decode in flight. The cache owns disposal. */
export class SingleModelCache<Key, Asset> {
  private entry?: {
    key: Key;
    controller: AbortController;
    promise: Promise<Asset>;
    asset?: Asset;
    listeners: Set<() => void>;
  };

  constructor(
    private readonly load: (key: Key, signal: AbortSignal) => Promise<Asset>,
    private readonly disposeAsset: (asset: Asset) => void,
  ) {}

  private getEntry(key: Key) {
    if (this.entry?.key === key) return this.entry;
    this.clear();
    const controller = new AbortController();
    const entry = {
      key,
      controller,
      listeners: new Set<() => void>(),
      promise: Promise.resolve().then(() => this.load(key, controller.signal)).then(asset => {
        if (this.entry !== entry || controller.signal.aborted) {
          this.disposeAsset(asset);
          throw new DOMException('Stale atlas request', 'AbortError');
        }
        entry.asset = asset;
        return asset;
      }).catch(error => {
        if (this.entry === entry) this.entry = undefined;
        throw error;
      }),
      asset: undefined as Asset | undefined,
    };
    this.entry = entry;
    return entry;
  }

  preload(key: Key): Promise<Asset> {
    return this.getEntry(key).promise;
  }

  acquire(key: Key, onEvicted: () => void) {
    const entry = this.getEntry(key);
    entry.listeners.add(onEvicted);
    return { promise: entry.promise, release: () => { entry.listeners.delete(onEvicted); } };
  }

  clear(): void {
    const entry = this.entry;
    if (!entry) return;
    this.entry = undefined;
    entry.controller.abort();
    for (const listener of entry.listeners) {
      try { listener(); } catch { /* An abandoned renderer must not prevent asset disposal. */ }
    }
    entry.listeners.clear();
    if (entry.asset !== undefined) this.disposeAsset(entry.asset);
    entry.asset = undefined;
  }
}
