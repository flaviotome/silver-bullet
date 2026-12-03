import type { Correction, Entry, Prefs } from '../domain/types';

/**
 * Contrato único de dados. A interface não sabe onde os dados moram:
 * IndexedDB (`DexieStore`) hoje; com sync (fase 2) amanhã. `LocalStore` (localStorage) é a reserva.
 * Toda implementação passa pela mesma bateria de testes (`store-contract.ts`).
 */
export interface EntriesRepo {
  /** Assina as entradas com `dia` no intervalo [from, to]. Chama `onChange` a cada mudança. Devolve a função para cancelar. */
  watchRange(from: string, to: string, onChange: (entries: Entry[]) => void): () => void;
  /** Assina as tarefas abertas com `dia` anterior a `before`. */
  watchPending(before: string, onChange: (entries: Entry[]) => void): () => void;
  create(entry: Omit<Entry, 'id'> & { id?: string }): Promise<Entry>;
  update(id: string, patch: Partial<Omit<Entry, 'id'>>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Importa entradas de fora (ex.: JSON do protótipo). Normaliza, ignora inválidas e ids repetidos. Devolve quantas entraram. */
  importMany(raw: unknown[]): Promise<number>;
  /** Todas as entradas, para o backup. */
  allEntries(): Promise<Entry[]>;
}

export interface PrefsRepo {
  load(): Promise<Prefs | null>;
  save(prefs: Prefs): Promise<void>;
  /** Leitura síncrona (cópia em cache) para aplicar o layout antes do primeiro desenho, sem "piscar". */
  peekPrefs(): Prefs | null;
}

export interface CorrectionsRepo {
  recent(limit: number): Promise<Correction[]>;
  record(entryId: string, c: Correction): Promise<void>;
  forget(entryId: string): Promise<void>;
  /** Todas as correções, por id da entrada, para o backup. */
  allCorrections(): Promise<Record<string, Correction>>;
}

export type AppStore = EntriesRepo & PrefsRepo & CorrectionsRepo;
