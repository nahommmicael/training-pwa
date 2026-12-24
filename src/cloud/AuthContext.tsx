import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient, isCloudConfigured } from './supabaseClient';
import {
  getLastSyncedAt,
  syncWithCloud,
  type SyncResult,
  type SyncStatus,
} from './syncEngine';

interface AuthContextValue {
  isConfigured: boolean;
  user: User | null;
  loading: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  syncError: string | null;
  signInWithEmail: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithEmail: (
    email: string,
    password: string,
  ) => Promise<{ error?: string; needsEmailConfirm?: boolean }>;
  sendMagicLink: (email: string) => Promise<{ error?: string }>;
  signInWithGoogle: () => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<SyncResult | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isCloudConfigured);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => getLastSyncedAt());
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncingRef = useRef(false);
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const syncNow = useCallback(async (): Promise<SyncResult | null> => {
    const client = getSupabaseClient();
    const currentUser = userRef.current;
    if (!client || !currentUser || syncingRef.current) return null;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncStatus('offline');
      return null;
    }

    syncingRef.current = true;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const result = await syncWithCloud(client, currentUser.id);
      if (result.ok) {
        setLastSyncedAt(result.syncedAt);
        setSyncStatus('synced');
      } else if (result.error === 'offline') {
        setSyncStatus('offline');
      } else {
        setSyncStatus('error');
        setSyncError(result.error ?? 'Sync failed');
      }
      return result;
    } finally {
      syncingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }

    let active = true;
    client.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUser(data.session?.user ?? null);
      setLoading(false);
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Auto-sync when user becomes authenticated
  useEffect(() => {
    if (!user) {
      setSyncStatus('idle');
      setSyncError(null);
      return;
    }
    void syncNow();
  }, [user, syncNow]);

  // Auto-sync on network recovery
  useEffect(() => {
    const handleOnline = () => {
      if (userRef.current) void syncNow();
      else setSyncStatus('idle');
    };
    const handleOffline = () => setSyncStatus('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) return { error: 'Cloud sync not configured' };
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
    return error ? { error: error.message } : {};
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) return { error: 'Cloud sync not configured' };
    const { data, error } = await client.auth.signUp({ email: email.trim(), password });
    if (error) return { error: error.message };
    return { needsEmailConfirm: !data.session };
  }, []);

  const sendMagicLink = useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) return { error: 'Cloud sync not configured' };
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.signInWithOtp({
      email: email.trim(),
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });
    return error ? { error: error.message } : {};
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return { error: 'Cloud sync not configured' };
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: redirectTo ? { redirectTo } : undefined,
    });
    return error ? { error: error.message } : {};
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setUser(null);
    setSyncStatus('idle');
    setSyncError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isConfigured: isCloudConfigured,
        user,
        loading,
        syncStatus,
        lastSyncedAt,
        syncError,
        signInWithEmail,
        signUpWithEmail,
        sendMagicLink,
        signInWithGoogle,
        signOut,
        syncNow,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
