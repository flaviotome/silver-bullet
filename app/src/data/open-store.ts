import { DexieStore } from './dexie-store';
import { LocalStore, type KeyValue } from './local-store';
import type { AppStore } from './repo';

export type StoreKind = 'indexeddb' | 'localstorage' | 'memory';

/** localStorage pode não existir ou lançar erro (modo privado, moldura restrita): cai para memória. */
export function safeKeyValue(): { kv: KeyValue; persistent: boolean } {
  try {
    const ls = window.localStorage;
    const probe = '__bujo_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { kv: ls, persistent: true };
  } catch {
    const data = new Map<string, string>();
    return { kv: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }, persistent: false };
  }
}

/**
 * Abre o melhor armazenamento disponível: IndexedDB; senão localStorage; senão só memória.
 * Na primeira abertura do IndexedDB, traz os dados que estavam no localStorage.
 */
export async function openStore(kv: KeyValue, persistent: boolean): Promise<{ store: AppStore; kind: StoreKind; migrated: number }> {
  try {
    const store = await DexieStore.open({ cache: kv });
    const migrated = persistent ? await store.migrateFromLocalStorage(kv) : 0;
    return { store, kind: 'indexeddb', migrated };
  } catch (err) {
    console.warn('IndexedDB indisponível; usando reserva.', err);
    return { store: new LocalStore(kv), kind: persistent ? 'localstorage' : 'memory', migrated: 0 };
  }
}
