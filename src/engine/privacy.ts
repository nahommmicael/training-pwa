export const CONSENT_VERSION = 1;
export const CONSENT_KEY = 'omus.local-consent';
export type ConsentStatus = 'granted' | 'declined' | 'withdrawn';
export interface ConsentRecord {
  version: number;
  status: ConsentStatus;
  timestamp: number;
  grantedAt?: number;
  language: 'de' | 'en';
}

export function readConsent(storage: Pick<Storage, 'getItem'>): ConsentRecord | undefined {
  try {
    const row = JSON.parse(storage.getItem(CONSENT_KEY) ?? 'null');
    if (!row || row.version !== CONSENT_VERSION || !Number.isSafeInteger(row.timestamp) || row.timestamp <= 0 ||
        !['granted', 'declined', 'withdrawn'].includes(row.status) ||
        !['de', 'en'].includes(row.language) ||
        (row.status === 'granted' && row.grantedAt !== row.timestamp)) return;
    return row;
  } catch { return; }
}

export function saveConsent(storage: Pick<Storage, 'getItem' | 'setItem'>, status: ConsentStatus,
  language: ConsentRecord['language'], timestamp = Date.now()): ConsentRecord {
  const prior = readConsent(storage);
  const record = { version: CONSENT_VERSION, status, timestamp, language,
    grantedAt: status === 'granted' ? timestamp : prior?.grantedAt };
  storage.setItem(CONSENT_KEY, JSON.stringify(record));
  return record;
}

const HEALTH_KEY = 'health-weight-profile';
const PURGE_PENDING = 'omus.health-purge-pending';

// The native SQLite bridge serializes writes and deletion. Invalidate reads and
// authorizations synchronously so nothing can enqueue a new write after deletion.
export class HealthLink {
  private generation = 0;
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
    private clearCache: () => Promise<void>) {}
  get pending() { return this.storage.getItem(PURGE_PENDING) === '1'; }
  get profile() { return this.pending ? null : this.storage.getItem(HEALTH_KEY); }
  begin() {
    const generation = this.generation;
    return () => generation === this.generation && !this.pending;
  }
  async connect(profile: string, authorize: () => Promise<void>) {
    const valid = this.begin();
    await authorize();
    if (!valid()) return false;
    this.storage.setItem(HEALTH_KEY, profile);
    return true;
  }
  async disconnect() {
    this.generation++;
    this.storage.removeItem(HEALTH_KEY);
    this.storage.setItem(PURGE_PENDING, '1');
    await this.clearCache();
    this.storage.removeItem(PURGE_PENDING);
  }
}
