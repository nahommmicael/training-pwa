import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Entitlement, ProductId, StoreProduct, StoreResult } from './model';

interface NativeStoreKit {
  getProducts(): Promise<{ products: StoreProduct[] }>;
  purchase(options: { productId: ProductId }): Promise<StoreResult>;
  restorePurchases(): Promise<StoreResult>;
  getEntitlementStatus(): Promise<Entitlement>;
  openManageSubscriptions(): Promise<void>;
  openLegalURL(options: { url: string }): Promise<void>;
  addListener(event: 'entitlementsChanged', listener: (status: Entitlement) => void): Promise<PluginListenerHandle>;
}
const plugin = registerPlugin<NativeStoreKit>('OMUSStoreKit');

export interface StoreKitBridge {
  available: boolean;
  getProducts(): Promise<StoreProduct[]>;
  purchase(id: ProductId): Promise<StoreResult>;
  restorePurchases(): Promise<StoreResult>;
  getEntitlementStatus(): Promise<Entitlement>;
  openManageSubscriptions(): Promise<boolean>;
  openLegalURL(url: string): Promise<boolean>;
  subscribe(listener: (status: Entitlement) => void): Promise<() => void>;
}

export function isStoreKitAvailable(): boolean {
  try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('OMUSStoreKit'); }
  catch { return false; }
}

export const webStoreKitBridge: StoreKitBridge = {
  available: false,
  async getProducts() { return []; },
  async purchase() { return { status: 'unavailable' }; },
  async restorePurchases() { return { status: 'unavailable' }; },
  async getEntitlementStatus() { return { status: 'unavailable', checkedAt: Date.now() }; },
  async openManageSubscriptions() { return false; },
  async openLegalURL(url) {
    try {
      if (new URL(url).protocol !== 'https:' || typeof window === 'undefined') return false;
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    } catch { return false; }
  },
  async subscribe() { return () => {}; },
};

export function createStoreKitBridge(): StoreKitBridge {
  if (!isStoreKitAvailable()) return webStoreKitBridge;
  return {
    available: true,
    async getProducts() { return (await plugin.getProducts()).products; },
    purchase: productId => plugin.purchase({ productId }),
    restorePurchases: () => plugin.restorePurchases(),
    getEntitlementStatus: () => plugin.getEntitlementStatus(),
    async openManageSubscriptions() { try { await plugin.openManageSubscriptions(); return true; } catch { return false; } },
    async openLegalURL(url) { try { await plugin.openLegalURL({ url }); return true; } catch { return false; } },
    async subscribe(listener) { const handle = await plugin.addListener('entitlementsChanged', listener); return () => { void handle.remove(); }; },
  };
}
