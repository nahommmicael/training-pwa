import { CLOUD_ACCOUNT_UI_ENABLED } from '../config/releaseFlags';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  '';

export const isCloudConfigured = CLOUD_ACCOUNT_UI_ENABLED && Boolean(supabaseUrl && supabaseKey);

let cachedClient: SupabaseClient | null = null;

/**
 * Lazily initializes a singleton Supabase client when env vars are present.
 * Returns null cleanly when running in pure offline/local PWA mode.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isCloudConfigured) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
