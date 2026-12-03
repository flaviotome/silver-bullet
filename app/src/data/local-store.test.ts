import { describe, expect, it } from 'vitest';
import { LocalStore, normalizeEntry, type KeyValue } from './local-store';
import type { Entry } from '../domain/types';

const memory = (): KeyValue & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
let seq = 0;
const ids = () => `id${++seq}`;
const base = { texto: 'Pagar luz', tipo: 'Tarefa' as const, status: 'Aberta' as const, data: '2026-12-03', dia: '', prio: false, criado: '2026-12-03T10:00:00Z' };

describe('LocalStore', () => {
  it('create preenche id e dia, persiste e avisa quem assina o período', async () => {
    const kv = memory();
    const s = new LocalStore(kv, ids);
    const seen: Entry[][] = [];
    s.watchRange('2026-12-01', '2026-12-31', (e) => seen.push(e));
    const e = await s.create({ ...base, data: '2026-12-04T14:00:00-03:00' });
    expect(e.dia).toBe('2026-12-04');
    expect(seen.at(-1)?.map((x) => x.id)).toEqual([e.id]);
    expect(new LocalStore(kv, ids).peekPrefs()).toBeNull();
    expect(JSON.parse(kv.data.get('bujo:entries')!)).toHaveLength(1);
  });

  it('watchRange ignora entradas fora do período e para de avisar depois de cancelado', async () => {
    const s = new LocalStore(memory(), ids);
    let calls = 0, last: Entry[] = [];
    const stop = s.watchRange('2026-12-01', '2026-12-31', (e) => { calls++; last = e; });
    await s.create({ ...base, data: '2027-01-02' });
    expect(last).toEqual([]);
    stop();
    await s.create({ ...base });
    expect(calls).toBe(2);
  });

  it('watchPending traz só tarefas abertas de dias anteriores', async () => {
    const s = new LocalStore(memory(), ids);
    let pend: Entry[] = [];
    s.watchPending('2026-12-03', (e) => { pend = e; });
    await s.create({ ...base, data: '2026-12-01', texto: 'antiga' });
    await s.create({ ...base, data: '2026-12-01', status: 'Feita', texto: 'feita' });
    await s.create({ ...base, data: '2026-12-01', tipo: 'Nota', texto: 'nota' });
    await s.create({ ...base, data: '2026-12-03', texto: 'hoje' });
    expect(pend.map((x) => x.texto)).toEqual(['antiga']);
  });

  it('update recalcula o dia quando a data muda; erro se a entrada não existe', async () => {
    const s = new LocalStore(memory(), ids);
    const e = await s.create({ ...base });
    await s.update(e.id, { data: '2026-12-10', status: 'Feita' });
    let got: Entry[] = [];
    s.watchRange('2026-12-10', '2026-12-10', (x) => { got = x; });
    expect(got[0]).toMatchObject({ dia: '2026-12-10', status: 'Feita' });
    expect(got[0].atualizado).toBeTruthy();
    await expect(s.update('nao-existe', { status: 'Feita' })).rejects.toThrow();
  });

  it('assinantes recebem cópias, não os objetos internos', async () => {
    const s = new LocalStore(memory(), ids);
    await s.create({ ...base });
    let got: Entry[] = [];
    s.watchRange('2026-12-01', '2026-12-31', (x) => { got = x; });
    got[0].texto = 'alterado por fora';
    let again: Entry[] = [];
    s.watchRange('2026-12-01', '2026-12-31', (x) => { again = x; });
    expect(again[0].texto).toBe('Pagar luz');
  });

  it('correções: registra, lista da mais recente e esquece', async () => {
    const s = new LocalStore(memory(), ids);
    await s.record('a', { texto: 'Parar de tomar refrigerante', de: 'Tarefa', para: 'Nota', criado: '2026-12-03T10:00:00Z' });
    await s.record('b', { texto: 'Jantar', de: 'Tarefa', para: 'Evento', criado: '2026-12-03T11:00:00Z' });
    expect((await s.recent(5)).map((c) => c.texto)).toEqual(['Jantar', 'Parar de tomar refrigerante']);
    await s.forget('b');
    expect((await s.recent(5)).map((c) => c.texto)).toEqual(['Parar de tomar refrigerante']);
  });

  it('importMany normaliza, ignora inválidos e não duplica', () => {
    const s = new LocalStore(memory(), ids);
    const raw = [
      { id: 'n-1', texto: 'Do protótipo', tipo: 'Tarefa', status: 'Aberta', data: '2026-12-03', prio: false, criado: '2026-12-03T13:36:59Z' },
      { id: 'n-2', texto: '', data: '2026-12-03' },
      { texto: 'sem id', data: '2026-12-03' },
    ];
    expect(s.importMany(raw)).toBe(1);
    expect(s.importMany(raw)).toBe(0);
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
});
