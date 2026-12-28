export const OMUS_PRODUCT_IDS = {
  monthly: 'com.nahommmicael.training.pro.monthly',
  yearly: 'com.nahommmicael.training.pro.yearly',
} as const;
export type ProductId = typeof OMUS_PRODUCT_IDS[keyof typeof OMUS_PRODUCT_IDS];
export const isProductId = (id: unknown): id is ProductId => id === OMUS_PRODUCT_IDS.monthly || id === OMUS_PRODUCT_IDS.yearly;
export type SubscriptionPeriod = { unit: 'day' | 'week' | 'month' | 'year'; value: number };
export type IntroOffer = { mode: 'freeTrial' | 'payAsYouGo' | 'payUpFront'; period: SubscriptionPeriod; periodCount: number; displayPrice: string };
export type StoreProduct = {
  id: ProductId; displayName: string; displayPrice: string; price: string; currencyCode: string;
  period: SubscriptionPeriod; introOffer?: IntroOffer;
};
export type EntitlementStatus = 'free' | 'pro' | 'expired' | 'revoked' | 'unverified' | 'unavailable';
export type Entitlement = {
  status: EntitlementStatus; checkedAt: number; productId?: ProductId; expiresAt?: number;
  accessUntil?: number; gracePeriod?: boolean; revision?: number;
};
export type AccessSource = 'checking' | 'live' | 'cache' | 'unavailable';
export type StoreResult = { status: 'success'; entitlement: Entitlement } |
  { status: 'userCancelled' | 'pending' | 'unavailable' | 'error' };
export type ProFeature = 'recovery' | 'symmetry' | 'share';
export type ProOverride = 'auto' | 'free' | 'pro';
export type BillingFeedback = 'idle' | 'working' | 'success' | 'pending' | 'cancelled' | 'noPurchase' | 'unavailable' | 'error';

const CACHE_KEY = 'omus-storekit-entitlement-v1';
const statuses: EntitlementStatus[] = ['free', 'pro', 'expired', 'revoked', 'unverified', 'unavailable'];
const finiteDate = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function validEntitlement(value: unknown): value is Entitlement {
  if (!value || typeof value !== 'object') return false;
  const item = value as Entitlement;
  if (!statuses.includes(item.status) || !finiteDate(item.checkedAt)) return false;
  if (item.productId !== undefined && !isProductId(item.productId)) return false;
  if (item.expiresAt !== undefined && !finiteDate(item.expiresAt)) return false;
  if (item.accessUntil !== undefined && !finiteDate(item.accessUntil)) return false;
  if (item.gracePeriod !== undefined && typeof item.gracePeriod !== 'boolean') return false;
  if (item.revision !== undefined && (!Number.isSafeInteger(item.revision) || item.revision < 0)) return false;
  if (item.status === 'pro' && (!isProductId(item.productId) || (!item.accessUntil && !item.gracePeriod))) return false;
  return true;
}

/** An unbounded billing-grace status is trusted only while confirmed live by StoreKit, never from cache. */
export function effectiveEntitlement(snapshot: Entitlement | undefined, source: AccessSource, now: number): EntitlementStatus {
  if (!snapshot) return source === 'unavailable' ? 'unavailable' : 'free';
  if (snapshot.status !== 'pro') return snapshot.status;
  if (snapshot.accessUntil !== undefined) return snapshot.accessUntil > now ? 'pro' : 'expired';
  return source === 'live' && snapshot.gracePeriod ? 'pro' : 'expired';
}

export function cacheableEntitlement(snapshot: Entitlement): boolean {
  return validEntitlement(snapshot) && ['free', 'pro', 'expired', 'revoked'].includes(snapshot.status) &&
    (snapshot.status !== 'pro' || snapshot.accessUntil !== undefined);
}

export function readEntitlementCache(storage: Pick<Storage, 'getItem'>): Entitlement | undefined {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(CACHE_KEY) ?? 'null');
    return validEntitlement(parsed) && cacheableEntitlement(parsed) ? parsed : undefined;
  } catch { return undefined; }
}

export function writeEntitlementCache(storage: Pick<Storage, 'setItem' | 'removeItem'>, snapshot: Entitlement): void {
  try {
    if (!cacheableEntitlement(snapshot)) { storage.removeItem(CACHE_KEY); return; }
    const { revision: _, ...persisted } = snapshot;
    storage.setItem(CACHE_KEY, JSON.stringify(persisted));
  } catch { /* StoreKit remains authoritative if local storage is unavailable. */ }
}

export function annualSavings(monthly: StoreProduct | undefined, annual: StoreProduct | undefined): number | undefined {
  if (!monthly || !annual || monthly.currencyCode !== annual.currencyCode || !monthly.currencyCode ||
    monthly.period.unit !== 'month' || monthly.period.value !== 1 || annual.period.unit !== 'year' || annual.period.value !== 1) return;
  const monthlyPrice = Number(monthly.price);
  const annualPrice = Number(annual.price);
  if (!Number.isFinite(monthlyPrice) || !Number.isFinite(annualPrice) || monthlyPrice <= 0 || annualPrice <= 0) return;
  // Round down so the displayed savings never exceed the amount based on the recurring StoreKit prices.
  const savings = Math.floor((1 - annualPrice / (12 * monthlyPrice)) * 100 + 1e-10);
  return savings > 0 && savings < 100 ? savings : undefined;
}

export function periodLabel(period: SubscriptionPeriod, lang: 'de' | 'en', count = 1): string {
  const value = period.value * count;
  const names = lang === 'de' ? { day: ['Tag', 'Tage'], week: ['Woche', 'Wochen'], month: ['Monat', 'Monate'], year: ['Jahr', 'Jahre'] }
    : { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'], year: ['year', 'years'] };
  return `${value} ${names[period.unit][value === 1 ? 0 : 1]}`;
}

export function introTerms(product: StoreProduct, lang: 'de' | 'en'): string | undefined {
  const offer = product.introOffer;
  if (!offer) return;
  const en = lang === 'en';
  const duration = periodLabel(offer.period, lang, offer.periodCount);
  const regular = `${product.displayPrice} / ${periodLabel(product.period, lang)}`;
  switch (offer.mode) {
    case 'freeTrial': return en ? `${duration} free, then ${regular}` : `${duration} kostenlos, danach ${regular}`;
    case 'payUpFront': return en ? `${offer.displayPrice} for ${duration}, then ${regular}` : `${offer.displayPrice} für ${duration}, danach ${regular}`;
    case 'payAsYouGo': return en ? `${offer.displayPrice} / ${periodLabel(offer.period, lang)} for ${duration}, then ${regular}` : `${offer.displayPrice} / ${periodLabel(offer.period, lang)} für ${duration}, danach ${regular}`;
  }
}

export function billingFeedback(result: StoreResult, now: number): BillingFeedback {
  switch (result.status) {
    case 'success': return effectiveEntitlement(result.entitlement, 'live', now) === 'pro' ? 'success' : 'noPurchase';
    case 'userCancelled': return 'cancelled';
    case 'pending': return 'pending';
    case 'unavailable': return 'unavailable';
    case 'error': return 'error';
  }
}

export function sevenDayTrial(product?: StoreProduct) {
  const offer = product?.introOffer;
  if (product?.id !== OMUS_PRODUCT_IDS.yearly || offer?.mode !== 'freeTrial') return false;
  const days = offer.period.unit === 'week' ? 7 : offer.period.unit === 'day' ? 1 : 0;
  return days * offer.period.value * offer.periodCount === 7;
}

export function defaultProduct(products: StoreProduct[]) {
  return products.find(item => item.id === OMUS_PRODUCT_IDS.yearly) ?? products[0];
}

export function paywallPage(active: boolean, continued: boolean) {
  if (active) return 'active';
  return continued ? 'plans' : 'benefits';
}
