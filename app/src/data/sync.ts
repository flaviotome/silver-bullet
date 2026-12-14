import type { RemoteApplied, SyncLocal } from './dexie-store';
import { type Cols, type SyncTable, KEY, SYNC_TABLES, toServerRow } from './sync-rows';

export type RemoteErrorKind = 'reject' | 'retry' | 'auth';

export class RemoteError extends Error {
  readonly kind: RemoteErrorKind;
  constructor(kind: RemoteErrorKind, message: string) {
    super(message);
    this.name = 'RemoteError';
    this.kind = kind;
  }
}

export interface PullAfter {
  at: string;
  key: string;
}

export interface SyncRemote {
  upsert(t: SyncTable, rows: Cols[]): Promise<void>;
  pull(t: SyncTable, opts: { since: string | null; after: PullAfter | null; limit: number }): Promise<Cols[]>;
  listen?(onChange: () => void): () => void;
}

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'pending' | 'offline' | 'error';

export interface SyncState {
  status: SyncStatus;
  pending: number;
  lastSync: string | null;
  rejected: number;
}

export interface SyncOptions {
  onApplied?: (t: SyncTable, r: RemoteApplied) => void;
  isOnline?: () => boolean;
  slackMs?: number;
  batch?: number;
  page?: number;
  localDelayMs?: number;
  remoteDelayMs?: number;
  backoffMs?: (failures: number) => number;
}

const cursorKey = (t: SyncTable) => `sync:cursor:${t}`;
const USER_KEY = 'sync:user';

export const defaultBackoff = (n: number): number => Math.min(5 * 60_000, 5_000 * 2 ** Math.max(0, n - 1));

const later = (a: string | null, b: string): string => (a && Date.parse(a) >= Date.parse(b) ? a : b);

export class SyncEngine {
  private local: SyncLocal;
  private remote: SyncRemote;
  private userId: string;
  private opts: Required<Omit<SyncOptions, 'onApplied'>> & Pick<SyncOptions, 'onApplied'>;
  private state: SyncState = { status: 'off', pending: 0, lastSync: null, rejected: 0 };
  private subs = new Set<(s: SyncState) => void>();
  private stops: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dueAt = Infinity;
  private running: Promise<void> | null = null;
  private again = false;
  private failures = 0;
  private stopped = true;

  constructor(local: SyncLocal, remote: SyncRemote, userId: string, opts: SyncOptions = {}) {
    this.local = local;
    this.remote = remote;
    this.userId = userId;
    this.opts = {
      onApplied: opts.onApplied,
      isOnline: opts.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false),
      slackMs: opts.slackMs ?? 60_000,
      batch: opts.batch ?? 200,
      page: opts.page ?? 500,
      localDelayMs: opts.localDelayMs ?? 1_500,
      remoteDelayMs: opts.remoteDelayMs ?? 500,
      backoffMs: opts.backoffMs ?? defaultBackoff,
    };
  }

  get current(): SyncState {
    return { ...this.state };
  }

  subscribe(fn: (s: SyncState) => void): () => void {
    this.subs.add(fn);
    fn(this.current);
    return () => { this.subs.delete(fn); };
  }

  private set(patch: Partial<SyncState>): void {
    const next = { ...this.state, ...patch };
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    this.state = next;
    for (const fn of this.subs) fn(this.current);
  }

  async start(): Promise<void> {
    if (!this.stopped) return;
    this.stopped = false;
    const bound = await this.local.getMeta<string>(USER_KEY);
    if (bound !== this.userId) {
      for (const t of SYNC_TABLES) await this.local.setMeta(cursorKey(t), null);
      await this.local.setMeta(USER_KEY, this.userId);
    }
    this.set({ pending: await this.local.pendingCount() });
    this.stops.push(this.local.onLocalChange(() => {
      void this.local.pendingCount().then((pending) => this.set({ pending, status: this.state.status === 'synced' ? 'pending' : this.state.status }));
      this.schedule(this.opts.localDelayMs);
    }));
    if (this.remote.listen) this.stops.push(this.remote.listen(() => this.schedule(this.opts.remoteDelayMs)));
    this.schedule(0);
  }

  stop(): void {
    this.stopped = true;
    for (const s of this.stops.splice(0)) s();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.dueAt = Infinity;
    this.set({ status: 'off' });
  }

  schedule(ms: number): void {
    if (this.stopped) return;
    const due = Date.now() + ms;
    if (this.timer && due >= this.dueAt) return;
    if (this.timer) clearTimeout(this.timer);
    this.dueAt = due;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.dueAt = Infinity;
      void this.syncNow();
    }, ms);
  }

  syncNow(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again && !this.stopped) {
        this.again = false;
        this.schedule(0);
      }
    });
    return this.running;
  }

  private async run(): Promise<void> {
    if (this.stopped) return;
    if (!this.opts.isOnline()) {
      this.set({ status: 'offline', pending: await this.local.pendingCount() });
      return;
    }
    this.set({ status: 'syncing' });
    try {
      await this.push();
      for (const t of SYNC_TABLES) await this.pull(t);
      this.failures = 0;
      const pending = await this.local.pendingCount();
      this.set({ status: pending ? 'pending' : 'synced', pending, lastSync: new Date().toISOString() });
    } catch (e) {
      this.failures++;
      const offline = !this.opts.isOnline();
      this.set({ status: offline ? 'offline' : 'error', pending: await this.local.pendingCount() });
      if (!offline && !(e instanceof RemoteError && e.kind === 'auth')) console.warn('Sync falhou', e);
      this.schedule(this.opts.backoffMs(this.failures));
    }
  }

  private async push(): Promise<void> {
    for (let round = 0; round < 50; round++) {
      const batch = await this.local.outboxBatch(this.opts.batch);
      if (!batch.length) return;
      for (const t of SYNC_TABLES) {
        const items = batch.filter((i) => i.t === t);
        if (!items.length) continue;
        const rows = items.map((i) => toServerRow(t, i.id, i.cols, i.versions, this.userId));
        try {
          await this.remote.upsert(t, rows);
          await this.local.ack(items);
        } catch (e) {
          if (!(e instanceof RemoteError) || e.kind !== 'reject') throw e;
          for (let k = 0; k < items.length; k++) {
            try {
              await this.remote.upsert(t, [rows[k]]);
            } catch (err) {
              if (!(err instanceof RemoteError) || err.kind !== 'reject') throw err;
              console.warn('Linha recusada pelo servidor', t, items[k].id, err.message);
              this.set({ rejected: this.state.rejected + 1 });
            }
            await this.local.ack([items[k]]);
          }
        }
      }
    }
  }

  private async pull(t: SyncTable): Promise<void> {
    const cursor = (await this.local.getMeta<string | null>(cursorKey(t))) ?? null;
    const since = cursor ? new Date(Date.parse(cursor) - this.opts.slackMs).toISOString() : null;
    let after: PullAfter | null = null;
    let max = cursor;
    for (let page = 0; page < 1000; page++) {
      const rows = await this.remote.pull(t, { since, after, limit: this.opts.page });
      if (rows.length) {
        const applied = await this.local.applyRemote(t, rows);
        if (applied.entries || applied.corrections || applied.prefs) this.opts.onApplied?.(t, applied);
        const last = rows[rows.length - 1];
        const at = String(last.updated_at);
        after = { at, key: String(last[KEY[t]]) };
        max = later(max, at);
      }
      if (rows.length < this.opts.page) break;
    }
    if (max !== cursor) await this.local.setMeta(cursorKey(t), max);
  }
}
