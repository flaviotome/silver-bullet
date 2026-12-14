import Dexie, { liveQuery, type EntityTable, type Transaction } from 'dexie';
import { dayOf } from '../domain/dates';
import type { Correction, Entry, Prefs } from '../domain/types';
import { normalizeEntry, type KeyValue } from './local-store';
import type { AppStore } from './repo';
import {
  type Cols, type SyncTable, type Versions, FIELDS, PREFS_ID, changedFields, colsToCorrection, colsToEntry, colsToPrefs,
  correctionToCols, entryToCols, mergeRemote, prefsToCols, serverRowId, stamp,
} from './sync-rows';

interface PrefsRow { key: 'ui'; value: Prefs }
interface CorrectionRow extends Correction { entryId: string }
interface VersionRow { t: SyncTable; id: string; v: Versions; deleted?: boolean; rec?: Cols }
interface OutboxRow { t: SyncTable; id: string; seq: number }
interface MetaRow { key: string; value: unknown }

export interface OutItem {
  t: SyncTable;
  id: string;
  seq: number;
  cols: Cols;
  versions: Versions;
}

export interface RemoteApplied {
  entries: number;
  corrections: number;
  prefs: Prefs | null;
}

export interface SyncLocal {
  outboxBatch(limit: number): Promise<OutItem[]>;
  ack(items: Pick<OutItem, 't' | 'id' | 'seq'>[]): Promise<void>;
  applyRemote(t: SyncTable, rows: Cols[]): Promise<RemoteApplied>;
  pendingCount(): Promise<number>;
  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
  onLocalChange(fn: () => void): () => void;
}

let seqBase = Date.now() * 1000;
const nextSeq = (): number => ++seqBase;

/** Banco local no IndexedDB. Versões do esquema só podem ser acrescentadas, nunca editadas. */
class BujoDB extends Dexie {
  entries!: EntityTable<Entry, 'id'>;
  prefs!: EntityTable<PrefsRow, 'key'>;
  corrections!: EntityTable<CorrectionRow, 'entryId'>;
  versions!: Dexie.Table<VersionRow, [SyncTable, string]>;
  outbox!: Dexie.Table<OutboxRow, [SyncTable, string]>;
  meta!: EntityTable<MetaRow, 'key'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      entries: 'id, dia, [tipo+status+dia]',
      prefs: 'key',
      corrections: 'entryId, criado',
    });
    this.version(2).stores({
      versions: '[t+id]',
      outbox: '[t+id], seq',
      meta: 'key',
    }).upgrade(trackExisting);
  }
}

async function trackExisting(tx: Transaction): Promise<void> {
  const now = new Date().toISOString();
  const versions = tx.table<VersionRow>('versions');
  const outbox = tx.table<OutboxRow>('outbox');
  const add = async (t: SyncTable, id: string, at: string) => {
    await versions.put({ t, id, v: stamp({}, FIELDS[t], at) });
    await outbox.put({ t, id, seq: nextSeq() });
  };
  for (const e of await tx.table<Entry>('entries').toArray()) await add('entries', e.id, e.atualizado ?? e.criado ?? now);
  if (await tx.table<PrefsRow>('prefs').get('ui')) await add('settings', PREFS_ID, now);
  for (const c of await tx.table<CorrectionRow>('corrections').toArray()) await add('corrections', c.entryId, c.criado ?? now);
}

const PREFS_CACHE = 'bujo:prefs-cache';
const LEGACY_KEYS = { entries: 'bujo:entries', prefs: 'bujo:prefs', corrections: 'bujo:corrections', done: 'bujo:migrated-to-idb' };

/**
 * Armazenamento principal: IndexedDB via Dexie, com assinaturas ao vivo (`liveQuery`),
 * inclusive entre abas abertas ao mesmo tempo.
 */
export class DexieStore implements AppStore, SyncLocal {
  private db: BujoDB;
  private cache: KeyValue | null;
  private newId: () => string;
  private now: () => string;
  private listeners = new Set<() => void>();

  private constructor(db: BujoDB, cache: KeyValue | null, newId: () => string, now: () => string) {
    this.db = db;
    this.cache = cache;
    this.newId = newId;
    this.now = now;
  }

  /** Abre o banco. Rejeita se o IndexedDB não estiver disponível (o app então usa `LocalStore`). */
  static async open(opts: { name?: string; cache?: KeyValue | null; newId?: () => string; now?: () => string } = {}): Promise<DexieStore> {
    const db = new BujoDB(opts.name ?? 'bullet-journal');
    await db.open();
    return new DexieStore(db, opts.cache ?? null, opts.newId ?? (() => crypto.randomUUID()), opts.now ?? (() => new Date().toISOString()));
  }

  private get syncTables() {
    return [this.db.versions, this.db.outbox];
  }

  private async track(t: SyncTable, id: string, before: Cols | null, after: Cols | null): Promise<boolean> {
    const prev = await this.db.versions.get([t, id]);
    const at = this.now();
    if (after === null) {
      if (!before) return false;
      await this.db.versions.put({ t, id, v: stamp(prev?.v, ['deleted'], at), deleted: true, rec: { ...before, deleted: true } });
    } else {
      const fields = prev?.deleted ? [...FIELDS[t]] : changedFields(before, after, FIELDS[t]);
      if (!fields.length) return false;
      await this.db.versions.put({ t, id, v: stamp(prev?.v, fields, at) });
    }
    await this.db.outbox.put({ t, id, seq: nextSeq() });
    return true;
  }

  private changed(did: boolean): void {
    if (did) for (const fn of this.listeners) fn();
  }

  onLocalChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  close(): void { this.db.close(); }

  private watch(query: () => Promise<Entry[]>, onChange: (e: Entry[]) => void): () => void {
    const sub = liveQuery(query).subscribe({
      next: (rows) => onChange(rows.map((r) => ({ ...r }))),
      error: (err) => console.error('Falha ao ler o banco local', err),
    });
    return () => sub.unsubscribe();
  }

  watchRange(from: string, to: string, onChange: (entries: Entry[]) => void): () => void {
    return this.watch(() => this.db.entries.where('dia').between(from, to, true, true).toArray(), onChange);
  }

  watchPending(before: string, onChange: (entries: Entry[]) => void): () => void {
    return this.watch(
      () => this.db.entries.where('[tipo+status+dia]').between(['Tarefa', 'Aberta', Dexie.minKey], ['Tarefa', 'Aberta', before], true, false).toArray(),
      onChange,
    );
  }

  async create(entry: Omit<Entry, 'id'> & { id?: string }): Promise<Entry> {
    const full: Entry = { ...entry, id: entry.id ?? this.newId(), dia: entry.dia || dayOf(entry.data) };
    await this.db.transaction('rw', [this.db.entries, ...this.syncTables], async () => {
      await this.db.entries.add(full);
      await this.track('entries', full.id, null, entryToCols(full));
    });
    this.changed(true);
    return { ...full };
  }

  async update(id: string, patch: Partial<Omit<Entry, 'id'>>): Promise<void> {
    const changes: Partial<Entry> = { ...patch, atualizado: this.now() };
    if (patch.data) changes.dia = dayOf(patch.data);
    const did = await this.db.transaction('rw', [this.db.entries, ...this.syncTables], async () => {
      const cur = await this.db.entries.get(id);
      if (!cur) throw new Error(`Entrada ${id} não encontrada`);
      const next: Entry = { ...cur, ...changes };
      await this.db.entries.put(next);
      return this.track('entries', id, entryToCols(cur), entryToCols(next));
    });
    this.changed(did);
  }

  async remove(id: string): Promise<void> {
    const did = await this.db.transaction('rw', [this.db.entries, ...this.syncTables], async () => {
      const cur = await this.db.entries.get(id);
      if (!cur) return false;
      await this.db.entries.delete(id);
      return this.track('entries', id, entryToCols(cur), null);
    });
    this.changed(did);
  }

  async importMany(raw: unknown[]): Promise<number> {
    const fresh = raw.map(normalizeEntry).filter((e): e is Entry => e !== null);
    if (!fresh.length) return 0;
    const n = await this.db.transaction('rw', [this.db.entries, ...this.syncTables], async () => {
      const have = new Set((await this.db.entries.bulkGet(fresh.map((e) => e.id))).filter(Boolean).map((e) => e!.id));
      const add = fresh.filter((e, i, all) => !have.has(e.id) && all.findIndex((x) => x.id === e.id) === i);
      await this.db.entries.bulkAdd(add);
      for (const e of add) await this.track('entries', e.id, null, entryToCols(e));
      return add.length;
    });
    this.changed(n > 0);
    return n;
  }

  peekPrefs(): Prefs | null {
    try {
      const raw = this.cache?.getItem(PREFS_CACHE);
      return raw ? (JSON.parse(raw) as Prefs) : null;
    } catch {
      return null;
    }
  }

  async load(): Promise<Prefs | null> {
    return (await this.db.prefs.get('ui'))?.value ?? null;
  }

  async save(prefs: Prefs): Promise<void> {
    try { this.cache?.setItem(PREFS_CACHE, JSON.stringify(prefs)); } catch { /* cache é opcional */ }
    const did = await this.db.transaction('rw', [this.db.prefs, ...this.syncTables], async () => {
      const cur = await this.db.prefs.get('ui');
      await this.db.prefs.put({ key: 'ui', value: prefs });
      return this.track('settings', PREFS_ID, cur ? prefsToCols(cur.value) : null, prefsToCols(prefs));
    });
    this.changed(did);
  }

  async recent(limit: number): Promise<Correction[]> {
    const rows = await this.db.corrections.orderBy('criado').reverse().limit(limit).toArray();
    return rows.map(({ entryId: _id, ...c }) => c);
  }

  async record(entryId: string, c: Correction): Promise<void> {
    const did = await this.db.transaction('rw', [this.db.corrections, ...this.syncTables], async () => {
      const cur = await this.db.corrections.get(entryId);
      await this.db.corrections.put({ ...c, entryId });
      return this.track('corrections', entryId, cur ? correctionToCols(cur) : null, correctionToCols(c));
    });
    this.changed(did);
  }

  async forget(entryId: string): Promise<void> {
    const did = await this.db.transaction('rw', [this.db.corrections, ...this.syncTables], async () => {
      const cur = await this.db.corrections.get(entryId);
      if (!cur) return false;
      await this.db.corrections.delete(entryId);
      return this.track('corrections', entryId, correctionToCols(cur), null);
    });
    this.changed(did);
  }

  async allEntries(): Promise<Entry[]> {
    return this.db.entries.orderBy('dia').toArray();
  }

  async allCorrections(): Promise<Record<string, Correction>> {
    const rows = await this.db.corrections.toArray();
    return Object.fromEntries(rows.map(({ entryId, ...c }) => [entryId, c]));
  }

  private async localCols(t: SyncTable, id: string, vr: VersionRow | undefined): Promise<Cols | null> {
    if (t === 'entries') {
      const e = await this.db.entries.get(id);
      return e ? entryToCols(e) : (vr?.rec ?? null);
    }
    if (t === 'corrections') {
      const c = await this.db.corrections.get(id);
      return c ? correctionToCols(c) : (vr?.rec ?? null);
    }
    const p = await this.db.prefs.get('ui');
    return p ? prefsToCols(p.value) : null;
  }

  async outboxBatch(limit: number): Promise<OutItem[]> {
    return this.db.transaction('rw', [this.db.entries, this.db.corrections, this.db.prefs, ...this.syncTables], async () => {
      const rows = await this.db.outbox.orderBy('seq').limit(limit).toArray();
      const out: OutItem[] = [];
      for (const r of rows) {
        const vr = await this.db.versions.get([r.t, r.id]);
        const cols = await this.localCols(r.t, r.id, vr);
        if (cols && vr) out.push({ t: r.t, id: r.id, seq: r.seq, cols, versions: vr.v });
        else await this.db.outbox.delete([r.t, r.id]);
      }
      return out;
    });
  }

  async ack(items: Pick<OutItem, 't' | 'id' | 'seq'>[]): Promise<void> {
    await this.db.transaction('rw', this.db.outbox, async () => {
      for (const it of items) {
        const cur = await this.db.outbox.get([it.t, it.id]);
        if (cur?.seq === it.seq) await this.db.outbox.delete([it.t, it.id]);
      }
    });
  }

  async applyRemote(t: SyncTable, rows: Cols[]): Promise<RemoteApplied> {
    const res: RemoteApplied = { entries: 0, corrections: 0, prefs: null };
    await this.db.transaction('rw', [this.db.entries, this.db.corrections, this.db.prefs, this.db.versions], async () => {
      for (const row of rows) {
        const id = serverRowId(t, row);
        if (!id) continue;
        const vr = await this.db.versions.get([t, id]);
        const merged = mergeRemote(t, await this.localCols(t, id, vr), vr?.v ?? {}, row, row.versions);
        if (!merged.changed) continue;
        const deleted = merged.cols.deleted === true;
        if (t === 'entries') {
          const e = colsToEntry(id, merged.cols);
          if (!e) continue;
          if (deleted) await this.db.entries.delete(id); else await this.db.entries.put(e);
          res.entries++;
        } else if (t === 'corrections') {
          const c = colsToCorrection(merged.cols);
          if (!c) continue;
          if (deleted) await this.db.corrections.delete(id); else await this.db.corrections.put({ ...c, entryId: id });
          res.corrections++;
        } else {
          res.prefs = colsToPrefs(merged.cols);
          await this.db.prefs.put({ key: 'ui', value: res.prefs });
        }
        await this.db.versions.put(deleted ? { t, id, v: merged.versions, deleted, rec: merged.cols } : { t, id, v: merged.versions });
      }
    });
    if (res.prefs) {
      try { this.cache?.setItem(PREFS_CACHE, JSON.stringify(res.prefs)); } catch { return res; }
    }
    return res;
  }

  pendingCount(): Promise<number> {
    return this.db.outbox.count();
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    return (await this.db.meta.get(key))?.value as T | undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.db.meta.put({ key, value });
  }

  /**
   * Traz, uma única vez, os dados que estavam no localStorage (versão anterior do app).
   * Os dados antigos ficam onde estavam, como cópia de segurança.
   */
  async migrateFromLocalStorage(kv: KeyValue): Promise<number> {
    if (kv.getItem(LEGACY_KEYS.done)) return 0;
    const parse = <T>(k: string, fb: T): T => { try { const r = kv.getItem(k); return r ? (JSON.parse(r) as T) : fb; } catch { return fb; } };
    const n = await this.importMany(parse<unknown[]>(LEGACY_KEYS.entries, []));
    const prefs = parse<Prefs | null>(LEGACY_KEYS.prefs, null);
    if (prefs && !(await this.load())) await this.save(prefs);
    for (const [id, c] of Object.entries(parse<Record<string, Correction>>(LEGACY_KEYS.corrections, {}))) await this.record(id, c);
    kv.setItem(LEGACY_KEYS.done, new Date().toISOString());
    return n;
  }
}
