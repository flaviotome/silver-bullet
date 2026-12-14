import type { SupabaseClient } from '@supabase/supabase-js';
import { type AuthService, type AuthUser, type SocialProvider, AuthError, normalizeEmail, parseProviders, toAuthError, userFromSession } from './auth';
import { type CloudConfig, supabase } from './supabase';

const PROVIDERS_CACHE = 'bujo:auth-providers';

export function createSupabaseAuth(cfg: CloudConfig, redirectTo: string, kv: Pick<Storage, 'getItem' | 'setItem'>): AuthService {
  let user: AuthUser | null = null;
  const subs = new Set<(u: AuthUser | null) => void>();
  const set = (u: AuthUser | null) => {
    if (u?.id === user?.id && u?.email === user?.email) return;
    user = u;
    for (const fn of subs) fn(u);
  };

  let booted: Promise<SupabaseClient> | null = null;
  const boot = (): Promise<SupabaseClient> => {
    booted ??= supabase(cfg).then(async (sb) => {
      const { data } = await sb.auth.getSession();
      set(userFromSession(data.session?.user));
      sb.auth.onAuthStateChange((_event, session) => set(userFromSession(session?.user)));
      return sb;
    });
    return booted;
  };

  const run = async <T>(fn: (sb: SupabaseClient) => Promise<{ error: unknown } & T>): Promise<T> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new AuthError('offline');
    let res: { error: unknown } & T;
    try { res = await fn(await boot()); } catch (e) { throw toAuthError(e); }
    if (res.error) throw toAuthError(res.error);
    return res;
  };

  const email = (raw: string): string => {
    const e = normalizeEmail(raw);
    if (!e) throw new AuthError('email');
    return e;
  };

  return {
    async ready() { await boot(); return user; },
    current: () => user,
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },

    async providers() {
      const cached = (): SocialProvider[] => {
        try { return parseProviders(JSON.parse(kv.getItem(PROVIDERS_CACHE) ?? 'null')); } catch { return []; }
      };
      try {
        const res = await fetch(`${cfg.url}/auth/v1/settings`, { headers: { apikey: cfg.key } });
        if (!res.ok) return cached();
        const list = parseProviders(await res.json());
        try { kv.setItem(PROVIDERS_CACHE, JSON.stringify({ external: Object.fromEntries(list.map((p) => [p, true])) })); } catch { return list; }
        return list;
      } catch {
        return cached();
      }
    },

    async sendCode(raw) {
      const e = email(raw);
      await run((sb) => sb.auth.signInWithOtp({ email: e, options: { emailRedirectTo: redirectTo, shouldCreateUser: true } }));
    },

    async verifyCode(raw, code) {
      const e = email(raw);
      const { data } = await run((sb) => sb.auth.verifyOtp({ email: e, token: code, type: 'email' }));
      const u = userFromSession(data.user);
      if (!u) throw new AuthError('unknown');
      set(u);
      return u;
    },

    async signInWith(provider) {
      await run((sb) => sb.auth.signInWithOAuth({ provider, options: { redirectTo } }));
    },

    async signOut() {
      const sb = await boot();
      await sb.auth.signOut({ scope: 'local' });
      set(null);
    },
  };
}
