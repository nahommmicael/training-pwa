import { describe, expect, it, vi } from 'vitest';
import { CONSENT_KEY, CONSENT_VERSION, HealthLink, readConsent, saveConsent } from '../privacy';
import { LEGAL_URLS, legalDocuments, operator } from '../../config/legal';
import { getStrengthTierFact } from '../../../shared/atlas/strengthFacts';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

describe('Local processing consent', () => {
  it('fails closed for missing, corrupt and superseded decisions', () => {
    const store = memoryStorage();
    expect(readConsent(store)).toBeUndefined();
    for (const raw of ['{', '{"status":"granted"}', JSON.stringify({
      version: CONSENT_VERSION - 1, language: 'de', status: 'granted', timestamp: 100, grantedAt: 100,
    })]) {
      store.setItem(CONSENT_KEY, raw);
      expect(readConsent(store)).toBeUndefined();
    }
  });

  it('records an explicit decision, withdrawal and fresh opt-in with version and time', () => {
    const store = memoryStorage();
    saveConsent(store, 'declined', 'de', 100);
    expect(readConsent(store)?.status).toBe('declined');
    saveConsent(store, 'granted', 'de', 200);
    expect(readConsent(store)?.grantedAt).toBe(200);
    saveConsent(store, 'withdrawn', 'en', 300);
    expect(readConsent(store)).toEqual({ version: CONSENT_VERSION, language: 'en', status: 'withdrawn', timestamp: 300, grantedAt: 200 });
    saveConsent(store, 'granted', 'en', 400);
    expect(readConsent(store)).toMatchObject({ status: 'granted', grantedAt: 400 });
  });

  it('uses the same version and consent text in both localized notices and exposes all legal pages & URL placeholders', () => {
    expect(LEGAL_URLS.privacy).toContain('http');
    expect(LEGAL_URLS.terms).toContain('http');
    expect(LEGAL_URLS.imprint).toContain('http');
    expect(LEGAL_URLS.support).toContain('http');
    expect(operator.email).toBeTruthy();

    const forbiddenPercent = /Besser als|Stärker als|Better than|Stronger than|Top (5|15|35|60) %/i;

    for (const language of ['de', 'en'] as const) {
      const doc = legalDocuments(language);
      expect(doc.version).toBe(CONSENT_VERSION);
      expect(Object.keys(doc.pages)).toEqual(['method', 'privacy', 'terms', 'imprint']);
      expect(doc.pages.privacy.sections.flat()).toContain(doc.scope);
      expect(doc.pages.method.sections[0][0]).toBe(language === 'de' ? 'Kein medizinischer Rat' : 'Not medical advice');
      expect(doc.pages.imprint.sections[0][0]).toContain('§ 5 DDG');
      expect(JSON.stringify(doc)).not.toMatch(forbiddenPercent);

      for (let tier = 0; tier <= 4; tier++) {
        const fact = getStrengthTierFact(tier, language);
        expect(fact.headline).not.toMatch(forbiddenPercent);
        expect(fact.badge).not.toMatch(forbiddenPercent);
      }
    }
  });
});

describe('Apple Health disconnect', () => {
  it('clears only the Health cache and rejects late reads and permission results', async () => {
    const store = memoryStorage();
    const clear = vi.fn(async () => {});
    const link = new HealthLink(store, clear);
    saveConsent(store, 'granted', 'de', 100);
    await link.connect('a', async () => {});
    const valid = link.begin();
    const late = link.connect('b', async () => {});
    await link.disconnect();
    expect(await late).toBe(false);
    expect(link.profile).toBeNull();
    expect(clear).toHaveBeenCalledOnce();
    await link.connect('a', async () => {});
    expect(valid()).toBe(false);
    expect(link.begin()()).toBe(true);
    expect(readConsent(store)?.status).toBe('granted');
  });

  it('keeps sync disabled across a failed purge until a successful retry', async () => {
    const store = memoryStorage();
    const link = new HealthLink(store, async () => { throw Error('busy'); });
    await link.connect('a', async () => {});
    await expect(link.disconnect()).rejects.toThrow('busy');
    const restarted = new HealthLink(store, async () => {});
    expect(restarted.pending).toBe(true);
    expect(await restarted.connect('a', async () => {})).toBe(false);
    await restarted.disconnect();
    expect(restarted.pending).toBe(false);
    expect(restarted.profile).toBeNull();
  });
});
