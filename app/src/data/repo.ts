import type { Correction, Entry, Prefs } from '../domain/types';

/**
 * Contrato único de dados. A interface não sabe onde os dados moram:
 * implementação local (SQLite/IndexedDB) na fase 1, com sync (PowerSync + Supabase) na fase 2.
 */
export interface EntriesRepo {
  /** Assina as entradas com `dia` no intervalo [from, to]. Chama `onChange` a cada mudança. Devolve a função para cancelar. */
  watchRange(from: string, to: string, onChange: (entries: Entry[]) => void): () => void;
  /** Assina as tarefas abertas com `dia` anterior a `before`. */
  watchPending(before: string, onChange: (entries: Entry[]) => void): () => void;
  create(entry: Omit<Entry, 'id'> & { id?: string }): Promise<Entry>;
  update(id: string, patch: Partial<Omit<Entry, 'id'>>): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface PrefsRepo {
  load(): Promise<Prefs | null>;
  save(prefs: Prefs): Promise<void>;
}

export interface CorrectionsRepo {
  recent(limit: number): Promise<Correction[]>;
  record(entryId: string, c: Correction): Promise<void>;
  forget(entryId: string): Promise<void>;
}
