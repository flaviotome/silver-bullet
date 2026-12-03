import { describe, expect, it } from 'vitest';
import { LocalStore, normalizeEntry, type KeyValue } from './local-store';
import { storeContract } from './store-contract';
import type { Entry } from '../domain/types';

const memory = (): KeyValue & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
let seq = 0;
const ids = () => `id${++seq}`;

storeContract('LocalStore', async () => new LocalStore(memory(), ids));

describe('LocalStore: específico', () => {
  it('persiste no armazenamento e recarrega', async () => {
    const kv = memory();
    await new LocalStore(kv, ids).create({ texto: 'a', tipo: 'Nota', status: 'Aberta', data: '2026-12-03', dia: '', prio: false, criado: '' });
    let got: Entry[] = [];
    new LocalStore(kv, ids).watchRange('2026-12-03', '2026-12-03', (e) => { got = e; });
    expect(got).toHaveLength(1);
  });

  it('assinantes recebem cópias, não os objetos internos', async () => {
    const s = new LocalStore(memory(), ids);
    await s.create({ texto: 'original', tipo: 'Nota', status: 'Aberta', data: '2026-12-03', dia: '', prio: false, criado: '' });
    let got: Entry[] = [];
    s.watchRange('2026-12-01', '2026-12-31', (x) => { got = x; });
    got[0].texto = 'alterado por fora';
    let again: Entry[] = [];
    s.watchRange('2026-12-01', '2026-12-31', (x) => { again = x; });
    expect(again[0].texto).toBe('original');
  });

  it('armazenamento corrompido não derruba o app', () => {
    const kv = memory();
    kv.setItem('bujo:entries', '{isso não é json');
    expect(() => new LocalStore(kv, ids)).not.toThrow();
  });
});

describe('normalizeEntry', () => {
  it('corrige tipo e status desconhecidos e corta textos longos', () => {
    const e = normalizeEntry({ id: 'x', texto: 'a'.repeat(300), tipo: 'Lembrete', status: '??', data: '2026-12-03T09:00:00-03:00' });
    expect(e).toMatchObject({ tipo: 'Nota', status: 'Aberta', dia: '2026-12-03' });
    expect(e?.texto).toHaveLength(200);
  });

  it('rejeita entradas sem id, sem texto ou com data inválida', () => {
    expect(normalizeEntry({ texto: 'a', data: '2026-12-03' })).toBeNull();
    expect(normalizeEntry({ id: 'a', data: '2026-12-03' })).toBeNull();
    expect(normalizeEntry({ id: 'a', texto: 'a', data: 'ontem' })).toBeNull();
    expect(normalizeEntry(null)).toBeNull();
  });
});
