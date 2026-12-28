import { describe, expect, it } from 'vitest';
import { getCurrentIcon, iconNames, setIcon } from '../appIcon';
import { hasAccess, keepPrivacyVisible, launchOnce } from '../releaseAccess';
import { defaultProduct, OMUS_PRODUCT_IDS, paywallPage, sevenDayTrial, type StoreProduct } from '../storekit/model';

describe('OMUS launch and access', () => {
  it('reveals only once per cold launch', () => {
    const start = launchOnce();
    expect([start(), start(), start()]).toEqual([true, false, false]);
    expect(launchOnce()()).toBe(true);
  });
  it('keeps consent in front until the next screen is ready', () => {
    expect(keepPrivacyVisible(false, false, false)).toBe(true);
    expect(keepPrivacyVisible(true, true, false)).toBe(true);
    expect(keepPrivacyVisible(true, true, true)).toBe(false);
    expect(keepPrivacyVisible(true, false, false)).toBe(false);
  });
  it('uses Graphit as default and safely ignores icon changes on web', async () => {
    expect(iconNames).toEqual({ graphit: null, blue: 'AppIconBlau', rose: 'AppIconRose', beige: 'AppIconBeige' });
    expect(await getCurrentIcon()).toEqual({ name: 'graphit', supported: false });
    expect(await setIcon('blue')).toBe(false);
    expect(await setIcon('default')).toBe(false);
  });
  it('preserves read, export and deletion when access lapses', () => {
    for (const area of ['history','export','settings','delete'] as const) expect(hasAccess(false, area)).toBe(true);
    for (const area of ['training','analysis','plans','icons','import'] as const) {
      expect(hasAccess(false, area)).toBe(false);
      expect(hasAccess(true, area)).toBe(true);
    }
  });
  it('offers the trial only via the eligible yearly card', () => {
    const monthly: StoreProduct = { id: OMUS_PRODUCT_IDS.monthly, displayName: 'Pro', currencyCode: 'EUR',
      displayPrice: '9,99 €', price: '9.99', period: { unit: 'month', value: 1 } };
    const yearly: StoreProduct = { ...monthly, id: OMUS_PRODUCT_IDS.yearly, period: { unit: 'year', value: 1 },
      introOffer: { mode: 'freeTrial', periodCount: 1, period: { unit: 'week', value: 1 }, displayPrice: '0 €' } };
    expect(paywallPage(false, false)).toBe('benefits');
    expect(paywallPage(false, true)).toBe('plans');
    expect(paywallPage(true, true)).toBe('active');
    expect(defaultProduct([monthly, yearly])).toBe(yearly);
    expect(defaultProduct([monthly])).toBe(monthly);
    expect(sevenDayTrial(yearly)).toBe(true);
    expect(sevenDayTrial({ ...yearly, introOffer: undefined })).toBe(false);
    expect(sevenDayTrial(monthly)).toBe(false);
  });
});
