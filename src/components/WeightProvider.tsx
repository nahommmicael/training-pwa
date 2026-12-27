import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { HealthLink } from '../engine/privacy';
import { clearLocalHealthCache, writeLocalHealthCache, readLocalHealthCache } from '../db/sqliteStorage';
import { dailyWeights, type HealthWeight } from '../engine/bodyWeight';
import { disconnectedHealthProvider, type HealthDataProvider } from '../engine/healthFusion';
import { toLocalDateKey } from '../engine/schedule';
import type { BodyMetric } from '../types/training';
import { useI18n } from '../i18n';

const native = registerPlugin<{
  available(): Promise<{ available: boolean }>;
  authorize(): Promise<void>;
  read(): Promise<{ samples: HealthWeight[] }>;
  write(options: { weightKg: number; timestamp: number; key: string }): Promise<void>;
}>('HealthWeight');

let link: HealthLink | undefined;
export const healthLink = () => link ??= new HealthLink(localStorage, clearLocalHealthCache);

const WeightContext = createContext<{
  samples: HealthWeight[];
  provider: HealthDataProvider;
  connected: boolean;
  disconnect: () => Promise<void>;
  write: (row: BodyMetric) => void;
}>({ connected: false, disconnect: async () => {}, samples: [], provider: disconnectedHealthProvider, write: () => {} });

export function WeightProvider({ profile, children }: { profile?: string; children: ReactNode }) {
  const [state, setState] = useState<{ profile: string; connected: boolean; samples: HealthWeight[] }>();
  const current = state?.profile === profile ? state : undefined;
  const refresh = useCallback(async (id: string, signal?: AbortSignal) => {
    const valid = healthLink().begin();
    const { samples } = await native.read();
    if (signal?.aborted || !valid() || healthLink().profile !== id) return;
    setState({ profile: id, samples, connected: true });
    await writeLocalHealthCache('weight:' + id, samples).catch(() => {});
  }, []);
  useEffect(() => {
    if (!profile || Capacitor.getPlatform() !== 'ios') return;
    let request = new AbortController();
    const load = async () => {
      if (document.hidden) return;
      request.abort();
      request = new AbortController();
      const { signal } = request;
      const valid = healthLink().begin();
      if (!(await native.available()).available || signal.aborted) return;
      const connected = healthLink().profile === profile;
      const cache = connected ? await readLocalHealthCache().catch(() => null) : null;
      if (signal.aborted || !valid()) return;
      const saved = cache?.entries.find(row => row.metricKey === 'weight:' + profile);
      let samples: HealthWeight[] = [];
      if (saved && cache?.excludedFromBackup) {
        try {
          const rows = JSON.parse(saved.payload);
          if (Array.isArray(rows)) samples = rows.filter(row => row?.source === 'apple_health');
        } catch { /* Rebuild from HealthKit. */ }
      }
      setState({ profile, connected, samples });
      if (connected) await refresh(profile, signal);
    };
    const resume = () => { void load().catch(() => {}); };
    resume();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      request.abort();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [profile, refresh]);
  const value = useMemo(() => {
    const provider: HealthDataProvider = !current ? disconnectedHealthProvider : {
      async requestReadAccess() {
        if (!await healthLink().connect(current.profile, () => native.authorize())) return;
        try {
          await refresh(current.profile);
        } catch (error) {
          if (healthLink().profile === current.profile) await healthLink().disconnect();
          throw error;
        }
      },
      async readSnapshot({ from, through }) {
        if (!current.connected) return { state: 'disconnected', samples: [] };
        const samples = dailyWeights([], current.samples).filter(w => w.date >= from && w.date <= through)
          .map(w => ({ date: w.date, bodyweightKg: w.weightKg }));
        return { state: samples.length ? 'partial' : 'no_samples', samples };
      },
    };
    return { provider, connected: !!current?.connected,
      async disconnect() {
        setState(prev => prev && { ...prev, samples: [], connected: false });
        await healthLink().disconnect();
      },
      samples: current?.samples ?? [], write(row: BodyMetric) {
      if (!current?.connected || healthLink().profile !== current.profile || row.source !== 'manual' || !row.weightKg || !row.weightMeasuredAt ||
          (row.profileId && row.profileId !== current.profile)) return;
      void native.write({ weightKg: row.weightKg, timestamp: row.weightMeasuredAt,
        key: 'omus.weight.' + current.profile + '.' + row.date }).catch(() => {});
    } };
  }, [current, refresh]);
  return <WeightContext.Provider value={value}>{children}</WeightContext.Provider>;
}

export function useWeightData(metrics: BodyMetric[], demo = false) {
  const { samples, write } = useContext(WeightContext);
  const { language, weightText, massUnit, locale } = useI18n();
  const days = useMemo(() => dailyWeights(metrics, demo ? [] : samples), [metrics, demo, samples]);
  const latest = days.at(-1);
  const en = language === 'en';
  const date = latest && (latest.date === toLocalDateKey(new Date()) ? (en ? 'Today' : 'Heute')
    : new Date(latest.date + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' }));
  const label = latest && [weightText(latest.weightKg) + ' ' + massUnit,
    latest.source === 'apple_health' ? 'Apple Health' : en ? 'Manual' : 'Manuell', date].join(' · ');
  return { latest, label, chart: days, write: demo ? () => {} : write };
}

export const useHealthControls = () => useContext(WeightContext);
export const useWeightProvider = () => useContext(WeightContext).provider;
