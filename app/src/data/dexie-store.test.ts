import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DexieStore } from './dexie-store';
import type { KeyValue } from './local-store';
import { storeContract } from './store-contract';
import type { Entry } from '../domain/types';

const memory = (): KeyValue & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
let n = 0;
/** Cada teste usa um banco novo, isolado. */
const fresh = (cache: KeyValue | null = memory()) => DexieStore.open({ name: `teste-${++n}`, cache, newId: () => `id-${n}-${Math.random().toString(36).slice(2)}` });

storeContract('DexieStore', () => fresh());

describe('DexieStore: específico', () => {
  it('migra uma única vez os dados do localStorage e preserva a cópia antiga', async () => {
    const kv = memory();
    kv.setItem('bujo:entries', JSON.stringify([
      { id: 'a', texto: 'Pagar luz', tipo: 'Tarefa', status: 'Aberta', data: '2026-12-03', dia: '2026-12-03', prio: true, criado: '2026-12-03T10:00:00Z' },
      { id: 'b', texto: 'Dentista', tipo: 'Evento', status: 'Aberta', data: '2026-12-03T14:00:00-03:00', dia: '2026-12-03', prio: false, criado: '2026-12-03T10:01:00Z' },
    ]));
    kv.setItem('bujo:prefs', JSON.stringify({ skin: 'minimal', mode: 'dark', side: 'open', tip: 'seen' }));
    kv.setItem('bujo:corrections', JSON.stringify({ a: { texto: 'Pagar luz', de: 'Nota', para: 'Tarefa', criado: '2026-12-03T11:00:00Z' } }));
    const s = await fresh(kv);
    expect(await s.migrateFromLocalStorage(kv)).toBe(2);
    expect(await s.migrateFromLocalStorage(kv)).toBe(0);
    expect(await s.load()).toMatchObject({ skin: 'minimal', mode: 'dark' });
    expect(s.peekPrefs()).toMatchObject({ skin: 'minimal' });
    expect(await s.recent(5)).toHaveLength(1);
    expect(kv.getItem('bujo:entries')).toBeTruthy();
    const rows = await new Promise<Entry[]>((res) => { const stop = s.watchRange('2026-12-03', '2026-12-03', (e) => { if (e.length) { stop(); res(e); } }); });
    expect(rows.map((e) => e.texto).sort()).toEqual(['Dentista', 'Pagar luz']);
  });

  it('dados sobrevivem a fechar e reabrir o banco', async () => {
    const name = `persistencia-${++n}`;
    const a = await DexieStore.open({ name, cache: null });
    await a.create({ texto: 'fica', tipo: 'Nota', status: 'Aberta', data: '2026-12-03', dia: '', prio: false, criado: '' });
    a.close();
    const b = await DexieStore.open({ name, cache: null });
    const rows = await new Promise<Entry[]>((res) => { const stop = b.watchRange('2026-12-03', '2026-12-03', (e) => { if (e.length) { stop(); res(e); } }); });
    expect(rows[0].texto).toBe('fica');
  });

  it('peekPrefs funciona sem cache (devolve null) e com cache corrompido', async () => {
    const s = await fresh(null);
    expect(s.peekPrefs()).toBeNull();
    const kv = memory();
    kv.setItem('bujo:prefs-cache', '{quebrado');
    expect((await fresh(kv)).peekPrefs()).toBeNull();
  });
});
