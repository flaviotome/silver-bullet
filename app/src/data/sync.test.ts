import 'fake-indexeddb/auto';
import type { PGlite } from '@electric-sql/pglite';
import Dexie from 'dexie';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '../domain/types';
import { DexieStore } from './dexie-store';
import { SyncEngine, defaultBackoff } from './sync';
import { PgRemote, startTestServer } from './test-pg';

let server: PGlite;
let A = '';
let B = '';
let users = 0;
let n = 0;
const engines: SyncEngine[] = [];

async function newUser(): Promise<string> {
  const id = `00000000-0000-4000-8000-${String(++users).padStart(12, '0')}`;
  await server.query('insert into auth.users (id) values ($1)', [id]);
  return id;
}

beforeAll(async () => { server = await startTestServer(); }, 60_000);
beforeEach(async () => { A = await newUser(); B = await newUser(); });
afterEach(() => { for (const e of engines.splice(0)) e.stop(); });

function clock(startMinAgo: number) {
  let t = Date.now() - startMinAgo * 60_000;
  return { now: () => new Date((t += 1000)).toISOString(), jump: (min: number) => { t += min * 60_000; } };
}

async function device(user: string, opts: { minAgo?: number; page?: number; batch?: number } = {}) {
  const c = clock(opts.minAgo ?? 60);
  const store = await DexieStore.open({ name: `sync-${++n}`, cache: null, now: c.now, newId: () => `e${n}-${Math.random().toString(36).slice(2, 8)}` });
  const remote = new PgRemote(server, user);
  const applied = vi.fn();
  const engine = new SyncEngine(store, remote, user, { onApplied: applied, localDelayMs: 60_000, remoteDelayMs: 60_000, page: opts.page, batch: opts.batch, slackMs: 1000 });
  engines.push(engine);
  return { store, remote, engine, applied, clock: c, user };
}

const base = { texto: 'Pagar luz', tipo: 'Tarefa' as const, status: 'Aberta' as const, data: '2026-12-14', dia: '', prio: false, criado: '2026-12-14T10:00:00.000Z' };
const all = (s: DexieStore) => s.allEntries();
const sync = async (...ds: { engine: SyncEngine }[]) => { for (const d of ds) { await d.engine.start(); await d.engine.syncNow(); } };

describe('DexieStore: rastreio para o sync', () => {
  it('cada escrita entra na fila uma vez por registro, com versão só nos campos mudados', async () => {
    const d = await device(A);
    const e = await d.store.create(base);
    await d.store.update(e.id, { status: 'Feita' });
    const [item] = await d.store.outboxBatch(10);
    expect(await d.store.pendingCount()).toBe(1);
    expect(item.cols).toMatchObject({ status: 'Feita', deleted: false });
    expect(item.versions.status > item.versions.texto).toBe(true);
    expect(item.versions.atualizado).toBe(item.versions.status);
  });

  it('salvar preferências iguais não gera envio; mudar um campo versiona só ele', async () => {
    const d = await device(A);
    const p = { skin: 'journal' as const, mode: '' as const, side: 'open' as const, tip: '' as const };
    await d.store.save(p);
    const [first] = await d.store.outboxBatch(10);
    await d.store.ack([first]);
    await d.store.save(p);
    expect(await d.store.pendingCount()).toBe(0);
    await d.store.save({ ...p, skin: 'neon' });
    const [item] = await d.store.outboxBatch(10);
    expect(item.versions.skin > item.versions.mode).toBe(true);
  });

  it('excluir guarda a linha marcada como excluída para enviar', async () => {
    const d = await device(A);
    const e = await d.store.create(base);
    await d.store.remove(e.id);
    const [item] = await d.store.outboxBatch(10);
    expect(item.cols).toMatchObject({ texto: 'Pagar luz', deleted: true });
    expect(await all(d.store)).toHaveLength(0);
  });

  it('confirmação só tira da fila se nada mudou desde a leitura', async () => {
    const d = await device(A);
    const e = await d.store.create(base);
    const batch = await d.store.outboxBatch(10);
    await d.store.update(e.id, { texto: 'Mudou' });
    await d.store.ack(batch);
    expect(await d.store.pendingCount()).toBe(1);
  });

  it('banco da versão 1 ganha versões e vai inteiro para a fila', async () => {
    const name = `v1-${++n}`;
    const old = new Dexie(name);
    old.version(1).stores({ entries: 'id, dia, [tipo+status+dia]', prefs: 'key', corrections: 'entryId, criado' });
    await old.open();
    await old.table('entries').add({ ...base, id: 'velha', dia: '2026-12-14' });
    await old.table('prefs').put({ key: 'ui', value: { skin: 'minimal', mode: '', side: 'open', tip: '' } });
    old.close();
    const s = await DexieStore.open({ name, cache: null });
    const items = await s.outboxBatch(10);
    expect(items.map((i) => i.t).sort()).toEqual(['entries', 'settings']);
    expect(items.find((i) => i.t === 'entries')?.versions.texto).toBe(base.criado);
  });
});

describe('SyncEngine com o servidor de verdade (PGlite + migração)', () => {
  it('o que um aparelho cria chega no outro', async () => {
    const a = await device(A);
    const b = await device(A);
    const e = await a.store.create(base);
    await sync(a, b);
    expect((await all(b.store)).map((x) => x.id)).toEqual([e.id]);
    expect(a.engine.current).toMatchObject({ status: 'synced', pending: 0 });
    expect(b.applied).toHaveBeenCalledWith('entries', expect.objectContaining({ entries: 1 }));
  });

  it('dados de antes do login sobem no primeiro sync (juntar, sem apagar)', async () => {
    const a = await device(A);
    await a.store.create({ ...base, texto: 'Antes do login' });
    const b = await device(A);
    await b.store.create({ ...base, texto: 'Do outro aparelho' });
    await sync(a, b, a);
    const textos = (s: DexieStore) => all(s).then((x) => x.map((y) => y.texto).sort());
    expect(await textos(a.store)).toEqual(['Antes do login', 'Do outro aparelho']);
    expect(await textos(b.store)).toEqual(['Antes do login', 'Do outro aparelho']);
  });

  it('offline nos dois, campos diferentes: as duas mudanças ficam', async () => {
    const a = await device(A);
    const b = await device(A);
    const e = await a.store.create(base);
    await sync(a, b);
    await a.store.update(e.id, { texto: 'Pagar luz e água' });
    await b.store.update(e.id, { prio: true });
    await sync(b, a, b);
    for (const d of [a, b]) expect((await all(d.store))[0]).toMatchObject({ texto: 'Pagar luz e água', prio: true });
  });

  it('mesmo campo: vence a mudança mais recente, não a que chegou por último', async () => {
    const a = await device(A);
    const b = await device(A, { minAgo: 120 });
    const e = await a.store.create(base);
    await sync(a, b);
    await a.store.update(e.id, { texto: 'Do A (mais novo)' });
    await b.store.update(e.id, { texto: 'Do B (mais velho)' });
    await sync(a, b, a);
    for (const d of [a, b]) expect((await all(d.store))[0].texto).toBe('Do A (mais novo)');
  });

  it('exclusão chega no outro aparelho', async () => {
    const a = await device(A);
    const b = await device(A);
    const e = await a.store.create(base);
    await sync(a, b);
    await a.store.remove(e.id);
    await sync(a, b);
    expect(await all(b.store)).toEqual([]);
  });

  it('preferências e correções também sincronizam', async () => {
    const a = await device(A);
    const b = await device(A);
    await a.store.save({ skin: 'neon', mode: 'dark', side: 'open', tip: 'seen' });
    await a.store.record('x1', { texto: 'reunião', de: 'Nota', para: 'Evento', criado: '2026-12-14T10:00:00.000Z' });
    await sync(a, b);
    expect(await b.store.load()).toEqual({ skin: 'neon', mode: 'dark', side: 'open', tip: 'seen' });
    expect(await b.store.recent(5)).toEqual([{ texto: 'reunião', de: 'Nota', para: 'Evento', criado: '2026-12-14T10:00:00.000Z' }]);
    expect(b.applied).toHaveBeenCalledWith('settings', expect.objectContaining({ prefs: expect.objectContaining({ skin: 'neon' }) }));
  });

  it('usuário B não vê nada do A', async () => {
    const a = await device(A);
    const b = await device(B);
    await a.store.create({ ...base, texto: 'Segredo do A' });
    await sync(a, b);
    expect((await all(b.store)).map((x) => x.texto)).not.toContain('Segredo do A');
  });

  it('linha recusada pelo servidor sai da fila sem travar as outras', async () => {
    const a = await device(B);
    await a.store.create({ ...base, texto: 'x'.repeat(250) });
    await a.store.create({ ...base, texto: 'Normal' });
    await sync(a);
    expect(a.engine.current).toMatchObject({ status: 'synced', pending: 0, rejected: 1 });
    const c = await device(B);
    await sync(c);
    expect((await all(c.store)).map((x) => x.texto)).toContain('Normal');
  });

  it('muitas linhas com o mesmo horário do servidor: a paginação não perde nem repete', async () => {
    const a = await device(A, { batch: 50 });
    for (let i = 0; i < 7; i++) await a.store.create({ ...base, texto: `Lote ${i}` });
    await sync(a);
    const b = await device(A, { page: 2 });
    await sync(b);
    const lote = (await all(b.store)).filter((x) => x.texto.startsWith('Lote '));
    expect(lote).toHaveLength(7);
  });

  it('sem rede: fica pendente, tenta de novo depois e não perde nada', async () => {
    const a = await device(A);
    a.remote.offline = true;
    const e = await a.store.create({ ...base, texto: 'Offline' });
    await sync(a);
    expect(a.engine.current.status).toBe('error');
    expect(a.engine.current.pending).toBe(1);
    a.remote.offline = false;
    await a.engine.syncNow();
    expect(a.engine.current).toMatchObject({ status: 'synced', pending: 0 });
    const b = await device(A);
    await sync(b);
    expect((await all(b.store)).some((x: Entry) => x.id === e.id)).toBe(true);
  });

  it('sincronizar de novo sem mudanças não altera nada local', async () => {
    const a = await device(A);
    await a.store.create(base);
    await sync(a);
    a.applied.mockClear();
    await a.engine.syncNow();
    expect(a.applied).not.toHaveBeenCalled();
  });

  it('o aviso do servidor (Realtime) agenda um sync', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const a = await device(A);
      const spy = vi.spyOn(a.engine, 'syncNow').mockResolvedValue();
      await a.engine.start();
      vi.advanceTimersByTime(0);
      spy.mockClear();
      await a.remote.upsert('settings', [{ user_id: A, skin: 'journal', mode: '', side: 'open', tip: '', versions: {} }]);
      vi.advanceTimersByTime(59_999);
      expect(spy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('espera cresce a cada falha, até 5 min', () => {
    expect([1, 2, 3, 10].map(defaultBackoff)).toEqual([5_000, 10_000, 20_000, 300_000]);
  });
});
