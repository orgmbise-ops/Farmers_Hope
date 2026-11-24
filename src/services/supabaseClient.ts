import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedConfigured: boolean | null = null;
let cachedUrl = '';
let cachedAnonKey = '';
let initPromise: Promise<SupabaseClient | null> | null = null;

export interface SupabaseAuthConfig {
  supabaseConfigured: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export async function getSupabaseBrowserClient(): Promise<{
  client: SupabaseClient | null;
  configured: boolean;
}> {
  if (cachedConfigured !== null) {
    return { client: cachedClient, configured: cachedConfigured };
  }

  if (!initPromise) {
    initPromise = (async () => {
      let url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
      let anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

      if (!url || !anonKey) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 3500);
        try {
          const res = await fetch('/api/auth/config', { signal: controller.signal });
          if (res.ok) {
            const cfg = (await res.json()) as SupabaseAuthConfig;
            if (cfg.supabaseConfigured && cfg.supabaseUrl && cfg.supabaseAnonKey) {
              url = cfg.supabaseUrl;
              anonKey = cfg.supabaseAnonKey;
            }
          }
        } catch {
          // Offline, timeout, or unreachable config endpoint; fall back cleanly
        } finally {
          window.clearTimeout(timeoutId);
        }
      }

      if (url && anonKey) {
        cachedUrl = url;
        cachedAnonKey = anonKey;
        cachedClient = createClient(url, anonKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });
        cachedConfigured = true;
      } else {
        cachedClient = null;
        cachedConfigured = false;
      }
      return cachedClient;
    })();
  }

  const client = await initPromise;
  return { client, configured: Boolean(client) };
}

export async function getAuthenticatedSupabaseClient(
  accessToken: string
): Promise<SupabaseClient | null> {
  await getSupabaseBrowserClient();
  const cleanToken = accessToken.trim();
  if (!cachedUrl || !cachedAnonKey || !cleanToken) return null;
  return createClient(cachedUrl, cachedAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${cleanToken}`,
      },
    },
  });
}
