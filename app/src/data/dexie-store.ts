import Dexie, { liveQuery, type EntityTable } from 'dexie';
import { dayOf } from '../domain/dates';
import type { Correction, Entry, Prefs } from '../domain/types';
import { normalizeEntry, type KeyValue } from './local-store';
import type { AppStore } from './repo';

interface PrefsRow { key: 'ui'; value: Prefs }
interface CorrectionRow extends Correction { entryId: string }

/** Banco local no IndexedDB. Versões do esquema só podem ser acrescentadas, nunca editadas. */
class BujoDB extends Dexie {
  entries!: EntityTable<Entry, 'id'>;
  prefs!: EntityTable<PrefsRow, 'key'>;
  corrections!: EntityTable<CorrectionRow, 'entryId'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      entries: 'id, dia, [tipo+status+dia]',
      prefs: 'key',
      corrections: 'entryId, criado',
    });
  }
}

const PREFS_CACHE = 'bujo:prefs-cache';
const LEGACY_KEYS = { entries: 'bujo:entries', prefs: 'bujo:prefs', corrections: 'bujo:corrections', done: 'bujo:migrated-to-idb' };

/**
 * Armazenamento principal: IndexedDB via Dexie, com assinaturas ao vivo (`liveQuery`),
 * inclusive entre abas abertas ao mesmo tempo.
 */
export class DexieStore implements AppStore {
  private db: BujoDB;
  private cache: KeyValue | null;
  private newId: () => string;

  private constructor(db: BujoDB, cache: KeyValue | null, newId: () => string) {
    this.db = db;
    this.cache = cache;
    this.newId = newId;
  }

  /** Abre o banco. Rejeita se o IndexedDB não estiver disponível (o app então usa `LocalStore`). */
  static async open(opts: { name?: string; cache?: KeyValue | null; newId?: () => string } = {}): Promise<DexieStore> {
    const db = new BujoDB(opts.name ?? 'bullet-journal');
    await db.open();
    return new DexieStore(db, opts.cache ?? null, opts.newId ?? (() => crypto.randomUUID()));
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
    await this.db.entries.add(full);
    return { ...full };
  }

  async update(id: string, patch: Partial<Omit<Entry, 'id'>>): Promise<void> {
    const changes: Partial<Entry> = { ...patch, atualizado: new Date().toISOString() };
    if (patch.data) changes.dia = dayOf(patch.data);
    const n = await this.db.entries.update(id, changes);
    if (!n) throw new Error(`Entrada ${id} não encontrada`);
  }

  async remove(id: string): Promise<void> {
    await this.db.entries.delete(id);
  }

  async importMany(raw: unknown[]): Promise<number> {
    const fresh = raw.map(normalizeEntry).filter((e): e is Entry => e !== null);
    if (!fresh.length) return 0;
    return this.db.transaction('rw', this.db.entries, async () => {
      const have = new Set((await this.db.entries.bulkGet(fresh.map((e) => e.id))).filter(Boolean).map((e) => e!.id));
      const add = fresh.filter((e, i, all) => !have.has(e.id) && all.findIndex((x) => x.id === e.id) === i);
      await this.db.entries.bulkAdd(add);
      return add.length;
    });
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
    await this.db.prefs.put({ key: 'ui', value: prefs });
  }

  async recent(limit: number): Promise<Correction[]> {
    const rows = await this.db.corrections.orderBy('criado').reverse().limit(limit).toArray();
    return rows.map(({ entryId: _id, ...c }) => c);
  }

  async record(entryId: string, c: Correction): Promise<void> {
    await this.db.corrections.put({ ...c, entryId });
  }

  async forget(entryId: string): Promise<void> {
    await this.db.corrections.delete(entryId);
  }

  async allEntries(): Promise<Entry[]> {
    return this.db.entries.orderBy('dia').toArray();
  }

  async allCorrections(): Promise<Record<string, Correction>> {
    const rows = await this.db.corrections.toArray();
    return Object.fromEntries(rows.map(({ entryId, ...c }) => [entryId, c]));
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
