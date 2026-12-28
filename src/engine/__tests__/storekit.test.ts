import storeKitConfig from '../../../ios/App/OMUS.storekit?raw';
import { describe, expect, it, vi } from 'vitest';
import { createStoreKitBridge, webStoreKitBridge } from '../storekit/bridge';
import {
  OMUS_PRODUCT_IDS, annualSavings, billingFeedback, cacheableEntitlement, effectiveEntitlement,
  introTerms, periodLabel, readEntitlementCache, validEntitlement, writeEntitlementCache,
  type Entitlement, type StoreProduct,
} from '../storekit/model';

const now = 1_800_000_000_000;
const free: Entitlement = { status: 'free', checkedAt: now };
const active: Entitlement = { status: 'pro', productId: OMUS_PRODUCT_IDS.yearly, checkedAt: now, accessUntil: now + 86_400_000, revision: 3 };
const monthly: StoreProduct = {
  id: OMUS_PRODUCT_IDS.monthly, displayName: 'OMUS Pro', displayPrice: '9,99 €', price: '9.99',
  currencyCode: 'EUR', period: { unit: 'month', value: 1 },
};
const annual: StoreProduct = {
  ...monthly, id: OMUS_PRODUCT_IDS.yearly, displayPrice: '49,99 €', price: '49.99', period: { unit: 'year', value: 1 },
};
function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

describe('OMUS Pro entitlement state', () => {
  it('starts free and transitions to verified pro until the actual expiry', () => {
    expect(effectiveEntitlement(undefined, 'checking', now)).toBe('free');
    expect(effectiveEntitlement(free, 'live', now)).toBe('free');
    expect(effectiveEntitlement(active, 'live', now)).toBe('pro');
    expect(effectiveEntitlement(active, 'live', active.accessUntil!)).toBe('expired');
  });

  it('starts offline with the last verified finite entitlement without extending it', () => {
    const storage = memoryStorage();
    writeEntitlementCache(storage, active);
    const cached = readEntitlementCache(storage);
    expect(cached).toMatchObject({ status: 'pro', accessUntil: active.accessUntil });
    expect(cached?.revision).toBeUndefined();
    expect(effectiveEntitlement(cached, 'cache', now)).toBe('pro');
    expect(effectiveEntitlement(cached, 'cache', active.accessUntil!)).toBe('expired');
  });

  it('replaces previously active cache on restore, expiry and revocation', () => {
    const storage = memoryStorage();
    for (const status of ['free', 'expired', 'revoked'] as const) {
      writeEntitlementCache(storage, active);
      writeEntitlementCache(storage, { status, checkedAt: now + 1 });
      expect(effectiveEntitlement(readEntitlementCache(storage), 'cache', now + 1)).toBe(status);
    }
    writeEntitlementCache(storage, active);
    writeEntitlementCache(storage, { status: 'unverified', checkedAt: now + 2 });
    expect(readEntitlementCache(storage)).toBeUndefined();
  });

  it('never persists unbounded grace, but accepts a confirmed finite grace deadline', () => {
    const grace = { ...active, accessUntil: undefined, gracePeriod: true };
    expect(cacheableEntitlement(grace)).toBe(false);
    expect(effectiveEntitlement(grace, 'live', now)).toBe('pro');
    expect(effectiveEntitlement(grace, 'cache', now)).toBe('expired');
    expect(cacheableEntitlement({ ...active, gracePeriod: true })).toBe(true);
    expect(validEntitlement({ ...active, productId: 'other' })).toBe(false);
    expect(validEntitlement({ ...active, accessUntil: Infinity })).toBe(false);
    expect(readEntitlementCache({ getItem: () => 'invalid json' })).toBeUndefined();
  });
});

describe('StoreKit price and purchase presentation', () => {
  it('matches the German StoreKit launch prices and annual trial', () => {
    const config = JSON.parse(storeKitConfig);
    expect(config.settings._storefront).toBe('DEU');
    expect(config.subscriptionGroups[0].subscriptions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        productID: monthly.id, recurringSubscriptionPeriod: 'P1M', displayPrice: monthly.price, introductoryOffer: null,
      }),
      expect.objectContaining({
        productID: annual.id, recurringSubscriptionPeriod: 'P1Y', displayPrice: annual.price,
        introductoryOffer: expect.objectContaining({ paymentMode: 'free', numberOfPeriods: 1, subscriptionPeriod: 'P1W' }),
      }),
    ]));
  });

  it('uses the regular localized prices, with conservative comparable savings', () => {
    expect(annualSavings(monthly, annual)).toBe(58);
    expect(annualSavings(monthly, { ...annual, currencyCode: 'USD' })).toBeUndefined();
    expect(annualSavings(monthly, { ...annual, price: '119.88' })).toBeUndefined();
    expect(annualSavings(monthly, { ...annual, period: { unit: 'month', value: 6 } })).toBeUndefined();
    expect(annualSavings(undefined, annual)).toBeUndefined();
    expect(periodLabel(annual.period, 'de')).toBe('1 Jahr');
    expect(periodLabel(monthly.period, 'en')).toBe('1 month');
  });

  it('discloses eligible introduction duration and regular renewal price in both languages', () => {
    const trial: StoreProduct = { ...annual, introOffer: { mode: 'freeTrial', period: { unit: 'week', value: 1 }, periodCount: 1, displayPrice: '0,00 €' } };
    expect(introTerms(trial, 'de')).toBe('1 Woche kostenlos, danach 49,99 € / 1 Jahr');
    expect(introTerms(trial, 'en')).toBe('1 week free, then 49,99 € / 1 year');
    expect(introTerms({ ...trial, introOffer: { mode: 'payAsYouGo', period: monthly.period, periodCount: 3, displayPrice: '1,99 €' } }, 'de')).toContain('1,99 € / 1 Monat für 3 Monate');
    expect(introTerms(annual, 'en')).toBeUndefined();
  });

  it('distinguishes purchase cancellation, pending approval, errors and restore outcomes', () => {
    expect(billingFeedback({ status: 'userCancelled' }, now)).toBe('cancelled');
    expect(billingFeedback({ status: 'pending' }, now)).toBe('pending');
    expect(billingFeedback({ status: 'error' }, now)).toBe('error');
    expect(billingFeedback({ status: 'unavailable' }, now)).toBe('unavailable');
    expect(billingFeedback({ status: 'success', entitlement: active }, now)).toBe('success');
    expect(billingFeedback({ status: 'success', entitlement: free }, now)).toBe('noPurchase');
    expect(billingFeedback({ status: 'success', entitlement: active }, active.accessUntil!)).toBe('noPurchase');
  });
});

describe('non-native StoreKit bridge', () => {
  it('responds safely without invoking native plugins or granting purchases', async () => {
    const bridge = createStoreKitBridge();
    expect(bridge).toBe(webStoreKitBridge);
    expect(bridge.available).toBe(false);
    expect(await bridge.getProducts()).toEqual([]);
    expect(await bridge.getEntitlementStatus()).toMatchObject({ status: 'unavailable' });
    expect(await bridge.purchase(OMUS_PRODUCT_IDS.monthly)).toEqual({ status: 'unavailable' });
    expect(await bridge.restorePurchases()).toEqual({ status: 'unavailable' });
    expect(await bridge.openManageSubscriptions()).toBe(false);
    expect(await bridge.openLegalURL('file:///private')).toBe(false);
    const listener = vi.fn();
    const remove = await bridge.subscribe(listener);
    remove();
    expect(listener).not.toHaveBeenCalled();
  });
});
