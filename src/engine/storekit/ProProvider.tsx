import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PREVIEW_SANDBOX_ENABLED } from '../../config/previewFlags';
import { LEGAL_RELEASE_READY } from '../../config/legal';
import { observeAppForeground } from '../notificationAccess';
import { createStoreKitBridge, type StoreKitBridge } from './bridge';
import {
  cacheableEntitlement, effectiveEntitlement, readEntitlementCache, validEntitlement, writeEntitlementCache,
  type Entitlement, type EntitlementStatus, type AccessSource, type ProductId, type ProFeature, type ProOverride, type StoreProduct, type StoreResult,
} from './model';

export const PRO_DEBUG_ENABLED = import.meta.env.DEV || PREVIEW_SANDBOX_ENABLED;
export const PRO_OVERRIDE_KEY = 'omus-dev-pro-override-v1';

export function resolveOverride(enabled: boolean, requested: ProOverride): ProOverride {
  return enabled ? requested : 'auto';
}

export function readStoredOverride(enabled: boolean, storage: Pick<Storage, 'getItem'>): ProOverride {
  if (!enabled) return 'auto';
  try {
    const raw = storage.getItem(PRO_OVERRIDE_KEY);
    return raw === 'pro' || raw === 'free' ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export function writeStoredOverride(enabled: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'>, next: ProOverride): void {
  if (!enabled) return;
  try {
    if (next === 'auto') storage.removeItem(PRO_OVERRIDE_KEY);
    else storage.setItem(PRO_OVERRIDE_KEY, next);
  } catch { /* No persistent storage in some web previews. */ }
}

type Destination = ProFeature | 'overview';
interface ProState { snapshot?: Entitlement; source: AccessSource; now: number }
export interface ProAccess {
  isPro: boolean;
  status: EntitlementStatus;
  snapshot?: Entitlement;
  source: AccessSource;
  available: boolean;
  canPurchase: boolean;
  busy: boolean;
  override: ProOverride;
  setOverride: (override: ProOverride) => void;
  destination: Destination | null;
  openPaywall: (feature?: Destination) => void;
  closePaywall: () => void;
  getProducts: () => Promise<StoreProduct[]>;
  purchase: (id: ProductId) => Promise<StoreResult>;
  restore: () => Promise<StoreResult>;
  manage: () => Promise<boolean>;
  openLegalURL: (url: string) => Promise<boolean>;
}

const unavailableAction = async (): Promise<StoreResult> => ({ status: 'unavailable' });
const fallback: ProAccess = {
  isPro: false, status: 'unavailable', source: 'unavailable', available: false, canPurchase: false, busy: false,
  override: 'auto', setOverride() {}, destination: null, openPaywall() {}, closePaywall() {},
  getProducts: async () => [], purchase: unavailableAction, restore: unavailableAction,
  manage: async () => false, openLegalURL: async () => false,
};
const ProContext = createContext<ProAccess>(fallback);
export const usePro = () => useContext(ProContext);

function localCache(): Entitlement | undefined {
  try { return readEntitlementCache(localStorage); } catch { return undefined; }
}

export function ProProvider({ children, bridge: providedBridge }: { children: ReactNode; bridge?: StoreKitBridge }) {
  const bridge = useMemo(() => providedBridge ?? createStoreKitBridge(), [providedBridge]);
  const [state, setState] = useState<ProState>(() => {
    const snapshot = bridge.available ? localCache() : undefined;
    return { snapshot, source: snapshot ? 'cache' : bridge.available ? 'checking' : 'unavailable', now: Date.now() };
  });
  const [destination, setDestination] = useState<Destination | null>(null);
  const [override, setOverrideState] = useState<ProOverride>(() => {
    if (!PRO_DEBUG_ENABLED) return 'auto';
    try { return readStoredOverride(PRO_DEBUG_ENABLED, localStorage); } catch { return 'auto'; }
  });
  const [busy, setBusy] = useState(false);
  const latestRevision = useRef(-1);
  const refreshing = useRef<Promise<void>>();
  const actionActive = useRef(false);
  const mounted = useRef(true);
  const canPurchase = bridge.available && (PRO_DEBUG_ENABLED || LEGAL_RELEASE_READY);

  const apply = useCallback((snapshot: Entitlement) => {
    if (!mounted.current || !validEntitlement(snapshot)) return;
    if (snapshot.revision !== undefined) {
      if (snapshot.revision < latestRevision.current) return;
      latestRevision.current = snapshot.revision;
    }
    if (snapshot.status === 'unavailable') {
      setState(prev => ({ ...prev, source: prev.snapshot && cacheableEntitlement(prev.snapshot) ? 'cache' : 'unavailable', now: Date.now() }));
      return;
    }
    try { writeEntitlementCache(localStorage, snapshot); } catch { /* No persistent storage in some web previews. */ }
    setState({ snapshot, source: 'live', now: Date.now() });
  }, []);

  const refresh = useCallback(() => {
    if (!bridge.available || refreshing.current) return refreshing.current ?? Promise.resolve();
    const revision = latestRevision.current;
    const pending = bridge.getEntitlementStatus().then(apply).catch(() => {
      if (!mounted.current || latestRevision.current !== revision) return;
      setState(prev => ({ ...prev, source: prev.snapshot && cacheableEntitlement(prev.snapshot) ? 'cache' : 'unavailable', now: Date.now() }));
    }).finally(() => { if (refreshing.current === pending) refreshing.current = undefined; });
    refreshing.current = pending;
    return pending;
  }, [bridge, apply]);

  useEffect(() => {
    mounted.current = true;
    if (!bridge.available) return () => { mounted.current = false; };
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void bridge.subscribe(status => { if (!cancelled) apply(status); }).then(remove => {
      if (cancelled) remove(); else unsubscribe = remove;
    }).catch(() => {});
    let lastActivation = -1;
    const stop = observeAppForeground(next => {
      if (next.isActive && next.activeSince !== lastActivation) {
        lastActivation = next.activeSince;
        setState(prev => ({ ...prev, now: Date.now() }));
        void refresh();
      }
    });
    void refresh();
    return () => { cancelled = true; mounted.current = false; unsubscribe?.(); stop(); };
  }, [bridge, apply, refresh]);

  const deadline = state.snapshot?.accessUntil;
  useEffect(() => {
    if (!bridge.available) return;
    // Revalidate at the actual entitlement expiry, and periodically for billing-grace status without a known end.
    const remaining = deadline !== undefined ? deadline - Date.now() : 60_000;
    const delay = remaining > 0 ? Math.min(remaining + 25, 2_147_000_000) : 60_000;
    const id = window.setTimeout(() => {
      setState(prev => ({ ...prev, now: Date.now() }));
      void refresh();
    }, delay);
    return () => window.clearTimeout(id);
  }, [bridge.available, deadline, state.now, refresh]);

  const run = useCallback(async (action: () => Promise<StoreResult>): Promise<StoreResult> => {
    if (actionActive.current) return { status: 'error' };
    actionActive.current = true;
    setBusy(true);
    try {
      const result = await action();
      if (result.status === 'success') apply(result.entitlement);
      return result;
    } catch { return { status: 'error' }; }
    finally { actionActive.current = false; if (mounted.current) setBusy(false); }
  }, [apply]);
  const purchase = useCallback((id: ProductId) => canPurchase ? run(() => bridge.purchase(id)) : unavailableAction(), [bridge, run, canPurchase]);
  const restore = useCallback(() => run(() => bridge.restorePurchases()), [bridge, run]);
  const manage = useCallback(async () => { const opened = await bridge.openManageSubscriptions(); if (opened) await refresh(); return opened; }, [bridge, refresh]);
  const openPaywall = useCallback((feature: Destination = 'overview') => setDestination(feature), []);
  const closePaywall = useCallback(() => setDestination(null), []);
  const setOverride = useCallback((next: ProOverride) => {
    if (!PRO_DEBUG_ENABLED) return;
    setOverrideState(next);
    try { writeStoredOverride(PRO_DEBUG_ENABLED, localStorage, next); } catch { /* No persistent storage in some web previews. */ }
  }, []);
  const status = effectiveEntitlement(state.snapshot, state.source, state.now);
  const activeOverride = resolveOverride(PRO_DEBUG_ENABLED, override);
  const isPro = activeOverride === 'pro' || (activeOverride === 'auto' && status === 'pro');
  const value = useMemo<ProAccess>(() => ({
    isPro, status, snapshot: state.snapshot, source: state.source, available: bridge.available, canPurchase, busy,
    override: activeOverride, setOverride, destination, openPaywall, closePaywall, getProducts: bridge.getProducts,
    purchase, restore, manage, openLegalURL: bridge.openLegalURL,
  }), [isPro, status, state.snapshot, state.source, bridge, canPurchase, busy, activeOverride, setOverride, destination, openPaywall, closePaywall, purchase, restore, manage]);
  return <ProContext.Provider value={value}>{children}</ProContext.Provider>;
}
