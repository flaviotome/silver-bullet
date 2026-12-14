import type { SupabaseClient } from '@supabase/supabase-js';
import { type Cols, CONFLICT, KEY, SYNC_TABLES } from './sync-rows';
import { type RemoteErrorKind, type SyncRemote, RemoteError } from './sync';

export function remoteErrorKind(status: number, code: string | undefined): RemoteErrorKind {
  if (status === 401 || code === 'PGRST301' || code === 'PGRST303') return 'auth';
  if (code && /^(22|23|42501)/u.test(code)) return 'reject';
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return 'reject';
  return 'retry';
}

const fail = (status: number, error: { code?: string; message?: string }) =>
  new RemoteError(remoteErrorKind(status, error.code), error.message ?? `HTTP ${status}`);

const quote = (v: string) => `"${v.replace(/["\\]/gu, '\\$&')}"`;

export function keysetFilter(key: string, at: string, id: string): string {
  return `updated_at.gt.${quote(at)},and(updated_at.eq.${quote(at)},${key}.gt.${quote(id)})`;
}

export function createSupabaseRemote(sb: SupabaseClient, userId: string): SyncRemote {
  return {
    async upsert(t, rows) {
      if (!rows.length) return;
      const { error, status } = await sb.from(t).upsert(rows, { onConflict: CONFLICT[t] });
      if (error) throw fail(status, error);
    },

    async pull(t, { since, after, limit }) {
      const k = KEY[t];
      let q = sb.from(t).select('*').order('updated_at', { ascending: true }).order(k, { ascending: true }).limit(limit);
      if (since) q = q.gte('updated_at', since);
      if (after) q = q.or(keysetFilter(k, after.at, after.key));
      const { data, error, status } = await q;
      if (error) throw fail(status, error);
      return (data ?? []) as Cols[];
    },

    listen(onChange) {
      const ch = sb.channel(`bujo-sync-${userId}`);
      for (const table of SYNC_TABLES) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` }, () => onChange());
      }
      ch.subscribe((status) => { if (status === 'SUBSCRIBED') onChange(); });
      return () => { void sb.removeChannel(ch); };
    },
  };
}
