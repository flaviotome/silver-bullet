import type { AuthService, AuthUser } from '../data/auth';
import type { DexieStore } from '../data/dexie-store';
import { type CloudConfig, supabase } from '../data/supabase';
import { createSupabaseRemote } from '../data/supabase-sync';
import { type SyncState, SyncEngine } from '../data/sync';
import { setSyncLine } from './account';
import { loadCorrections } from './loader';
import { applyRemotePrefs } from './settings';
import { syncLabel } from './sync-label';

const SYNCING_DELAY = 400;
const HEARTBEAT = 5 * 60_000;

let engine: SyncEngine | null = null;
let userId: string | null = null;
let unsub: (() => void) | null = null;
let syncingTimer = 0;

function show(s: SyncState): void {
  clearTimeout(syncingTimer);
  if (s.status === 'syncing') syncingTimer = window.setTimeout(() => setSyncLine(syncLabel(s)), SYNCING_DELAY);
  else setSyncLine(syncLabel(s));
}

async function startFor(user: AuthUser, store: DexieStore, cfg: CloudConfig): Promise<void> {
  if (userId === user.id) return;
  stopSync();
  userId = user.id;
  const sb = await supabase(cfg);
  if (userId !== user.id) return;
  engine = new SyncEngine(store, createSupabaseRemote(sb, user.id), user.id, {
    onApplied: (t, r) => {
      if (t === 'settings' && r.prefs) applyRemotePrefs(r.prefs);
      if (t === 'corrections') void loadCorrections();
    },
  });
  unsub = engine.subscribe(show);
  await engine.start();
}

function stopSync(): void {
  unsub?.();
  unsub = null;
  engine?.stop();
  engine = null;
  userId = null;
  clearTimeout(syncingTimer);
}

const kick = () => engine?.schedule(0);

export function bindSync(auth: AuthService, store: DexieStore, cfg: CloudConfig): void {
  const follow = (u: AuthUser | null) => { if (u) void startFor(u, store, cfg); else stopSync(); };
  auth.subscribe(follow);
  void auth.ready().then(follow, () => undefined);
  window.addEventListener('online', kick);
  window.addEventListener('offline', () => void engine?.syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); });
  window.setInterval(() => { if (document.visibilityState === 'visible') kick(); }, HEARTBEAT);
}
