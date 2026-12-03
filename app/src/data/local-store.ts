import { dayOf } from '../domain/dates';
import { isStatus, isTipo, type Correction, type Entry, type Prefs } from '../domain/types';
import type { AppStore } from './repo';

/** Subconjunto de `Storage` usado aqui; facilita testar com um armazenamento falso. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEYS = { entries: 'bujo:entries', prefs: 'bujo:prefs', corrections: 'bujo:corrections' } as const;

/**
 * Armazenamento em localStorage, com assinaturas ao vivo.
 * Reserva para quando o IndexedDB não está disponível (ver `DexieStore`).
 */
export class LocalStore implements AppStore {
  private entries: Entry[];
  private listeners = new Set<() => void>();
  private kv: KeyValue;
  private newId: () => string;

  constructor(kv: KeyValue, newId: () => string = () => crypto.randomUUID()) {
    this.kv = kv;
    this.newId = newId;
    this.entries = this.read<unknown[]>(KEYS.entries, []).map(normalizeEntry).filter((x): x is Entry => x !== null);
  }

  private read<T>(key: string, fallback: T): T {
    try {
      const raw = this.kv.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private write(key: string, value: unknown): void {
    try { this.kv.setItem(key, JSON.stringify(value)); } catch { /* cheio ou bloqueado: segue só em memória */ }
  }

  private commit(): void {
    this.write(KEYS.entries, this.entries);
    for (const fn of [...this.listeners]) fn();
  }

  private watch(select: () => Entry[], onChange: (e: Entry[]) => void): () => void {
    const fn = () => onChange(select().map((x) => ({ ...x })));
    this.listeners.add(fn);
    fn();
    return () => this.listeners.delete(fn);
  }

  watchRange(from: string, to: string, onChange: (entries: Entry[]) => void): () => void {
    return this.watch(() => this.entries.filter((e) => e.dia >= from && e.dia <= to), onChange);
  }

  watchPending(before: string, onChange: (entries: Entry[]) => void): () => void {
    return this.watch(() => this.entries.filter((e) => e.tipo === 'Tarefa' && e.status === 'Aberta' && e.dia < before), onChange);
  }

  async create(entry: Omit<Entry, 'id'> & { id?: string }): Promise<Entry> {
    const full: Entry = { ...entry, id: entry.id ?? this.newId(), dia: entry.dia || dayOf(entry.data) };
    this.entries.push(full);
    this.commit();
    return { ...full };
  }

  async update(id: string, patch: Partial<Omit<Entry, 'id'>>): Promise<void> {
    const e = this.entries.find((x) => x.id === id);
    if (!e) throw new Error(`Entrada ${id} não encontrada`);
    Object.assign(e, patch, { atualizado: new Date().toISOString() });
    if (patch.data) e.dia = dayOf(patch.data);
    this.commit();
  }

  async remove(id: string): Promise<void> {
    this.entries = this.entries.filter((x) => x.id !== id);
    this.commit();
  }

  /** Leitura síncrona para aplicar o layout antes do primeiro desenho (sem "piscar"). */
  peekPrefs(): Prefs | null {
    return this.read<Prefs | null>(KEYS.prefs, null);
  }

  async load(): Promise<Prefs | null> { return this.peekPrefs(); }
  async save(prefs: Prefs): Promise<void> { this.write(KEYS.prefs, prefs); }

  private corrections(): Record<string, Correction> { return this.read(KEYS.corrections, {}); }

  async recent(limit: number): Promise<Correction[]> {
    return Object.values(this.corrections()).sort((a, b) => b.criado.localeCompare(a.criado)).slice(0, limit);
  }

  async record(entryId: string, c: Correction): Promise<void> {
    this.write(KEYS.corrections, { ...this.corrections(), [entryId]: c });
  }

  async allEntries(): Promise<Entry[]> { return this.entries.map((e) => ({ ...e })); }
  async allCorrections(): Promise<Record<string, Correction>> { return this.corrections(); }

  async forget(entryId: string): Promise<void> {
    const all = this.corrections();
    delete all[entryId];
    this.write(KEYS.corrections, all);
  }

  /** Importa entradas (ex.: JSON exportado do protótipo). Ignora ids repetidos. Devolve quantas entraram. */
  async importMany(raw: unknown[]): Promise<number> {
    const have = new Set(this.entries.map((e) => e.id));
    const fresh = raw.map(normalizeEntry).filter((e): e is Entry => e !== null && !have.has(e.id));
    this.entries.push(...fresh);
    if (fresh.length) this.commit();
    return fresh.length;
  }
}

/** Valida e completa uma entrada vinda de fora (armazenamento antigo, importação). */
export function normalizeEntry(x: unknown): Entry | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id ? o.id : null;
  const texto = typeof o.texto === 'string' ? o.texto.slice(0, 200) : '';
  const data = typeof o.data === 'string' && o.data ? o.data : typeof o.dia === 'string' ? o.dia : '';
  if (!id || !texto || !/^\d{4}-\d{2}-\d{2}/.test(data)) return null;
  return {
    id,
    texto,
    tipo: isTipo(o.tipo) ? o.tipo : 'Nota',
    status: isStatus(o.status) ? o.status : 'Aberta',
    data,
    dia: dayOf(data),
    prio: o.prio === true,
    criado: typeof o.criado === 'string' ? o.criado : new Date().toISOString(),
    ...(typeof o.atualizado === 'string' ? { atualizado: o.atualizado } : {}),
    ...(typeof o.notionUrl === 'string' && o.notionUrl ? { notionUrl: o.notionUrl } : {}),
  };
}
