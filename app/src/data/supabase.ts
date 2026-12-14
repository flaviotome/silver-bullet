import type { SupabaseClient } from '@supabase/supabase-js';

export interface CloudConfig {
  url: string;
  key: string;
}

export function cloudConfig(env: Record<string, unknown> = import.meta.env): CloudConfig | null {
  const url = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/u, '') : '';
  const key = typeof env.VITE_SUPABASE_KEY === 'string' ? env.VITE_SUPABASE_KEY.trim() : '';
  return /^https:\/\/[\w.-]+$/u.test(url) && key ? { url, key } : null;
}

let client: Promise<SupabaseClient> | null = null;

export function supabase(cfg: CloudConfig): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(cfg.url, cfg.key, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'bujo:auth' },
    }),
  );
  return client;
}
