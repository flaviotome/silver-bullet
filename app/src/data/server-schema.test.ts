/**
 * Testa as migrações do Supabase (`supabase/migrations`) num Postgres real (PGlite, WebAssembly),
 * sem conta nem Docker. Simula o que o Supabase oferece: `auth.users`, `auth.uid()`,
 * os papéis `anon`/`authenticated` e as permissões padrão (tudo liberado; a migração restringe).
 */
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

/** Migrações em ordem de nome (o prefixo é a data, como na CLI do Supabase). */
const MIGRATIONS = Object.entries(
  import.meta.glob<string>('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
).sort(([a], [b]) => a.localeCompare(b));

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const ENTRY_FIELDS = ['texto', 'tipo', 'status', 'data', 'dia', 'prio', 'deleted'];
const T0 = '2026-12-07T10:00:00.000Z';
const T1 = '2026-12-07T11:00:00.000Z';
const T2 = '2026-12-07T12:00:00.000Z';
const T3 = '2026-12-07T13:00:00.000Z';

type Row = Record<string, unknown>;
let db: PGlite;

/** Roda `fn` numa transação como o usuário `uid` (ou como visitante, se `null`). */
function as<T>(uid: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return fn(tx);
  });
}

/** Igual ao upsert do supabase-js (PostgREST): insert ... on conflict do update de todas as colunas enviadas. */
async function upsert(tx: Transaction, table: string, row: Row, key: string[]): Promise<void> {
  const cols = Object.keys(row);
  const set = cols.filter((c) => !key.includes(c)).map((c) => `${c} = excluded.${c}`);
  const params = cols.map((c) => (typeof row[c] === 'object' && row[c] !== null ? JSON.stringify(row[c]) : row[c]));
  await tx.query(
    `insert into public.${table} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})
     on conflict (${key.join(', ')}) do update set ${set.join(', ')}`,
    params,
  );
}

const versionsAt = (ts: string, fields = ENTRY_FIELDS) => Object.fromEntries(fields.map((f) => [f, ts]));

function entry(user: string, id: string, over: Row = {}): Row {
  return {
    user_id: user, id, texto: 'comprar pão', tipo: 'Tarefa', status: 'Aberta',
    data: '2026-12-07', dia: '2026-12-07', prio: false, deleted: false,
    versions: versionsAt(T1), ...over,
  };
}

const pushEntry = (user: string, row: Row) => as(user, (tx) => upsert(tx, 'entries', row, ['user_id', 'id']));

async function read(table: string, where: string, params: unknown[]): Promise<Row | undefined> {
  const r = await db.query<Row>(`select * from public.${table} where ${where}`, params);
  return r.rows[0];
}
const readEntry = (user: string, id: string) => read('entries', 'user_id = $1 and id = $2', [user, id]);

beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(SUPABASE_STUB);
  expect(MIGRATIONS.length).toBeGreaterThan(0);
  for (const [, sql] of MIGRATIONS) await db.exec(sql);
  await db.query('insert into auth.users (id) values ($1), ($2)', [A, B]);
}, 60_000);

describe('RLS: cada usuário só vê o que é seu', () => {
  it('o dono lê; outro usuário não vê nem altera', async () => {
    await pushEntry(A, entry(A, 'rls-1'));

    const own = await as(A, (tx) => tx.query<Row>(`select id from public.entries where id = 'rls-1'`));
    expect(own.rows).toHaveLength(1);

    const other = await as(B, (tx) => tx.query<Row>(`select id from public.entries where id = 'rls-1'`));
    expect(other.rows).toHaveLength(0);

    const upd = await as(B, (tx) => tx.query(`update public.entries set texto = 'invadido' where id = 'rls-1'`));
    expect(upd.affectedRows).toBe(0);
    expect((await readEntry(A, 'rls-1'))?.texto).toBe('comprar pão');
  });

  it('inserir em nome de outro usuário grava como seu (o servidor define o dono)', async () => {
    await pushEntry(B, entry(A, 'rls-2', { texto: 'tentativa' }));
    expect(await readEntry(A, 'rls-2')).toBeUndefined();
    expect((await readEntry(B, 'rls-2'))?.texto).toBe('tentativa');
  });

  it('não dá para passar a linha para outro dono', async () => {
    await pushEntry(A, entry(A, 'rls-3'));
    await as(A, (tx) => tx.query(`update public.entries set user_id = $1, versions = $2 where id = 'rls-3'`, [B, JSON.stringify({ user_id: T3 })]));
    expect(await readEntry(A, 'rls-3')).toBeDefined();
    expect(await readEntry(B, 'rls-3')).toBeUndefined();
  });

  it('visitante sem login não acessa nada', async () => {
    for (const table of ['entries', 'settings', 'corrections']) {
      await expect(as(null, (tx) => tx.query(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
    }
  });

  it('sem DELETE nem TRUNCATE pela API: exclusão é lógica', async () => {
    await pushEntry(A, entry(A, 'rls-4'));
    await expect(as(A, (tx) => tx.query(`delete from public.entries where id = 'rls-4'`))).rejects.toThrow(/permission denied/);
    await expect(as(A, (tx) => tx.exec('truncate public.entries'))).rejects.toThrow(/permission denied/);
    expect(await readEntry(A, 'rls-4')).toBeDefined();
  });

  it('excluir a conta apaga tudo do usuário (cascata)', async () => {
    const C = '00000000-0000-4000-8000-00000000000c';
    await db.query('insert into auth.users (id) values ($1)', [C]);
    await pushEntry(C, entry(C, 'conta-1'));
    await as(C, (tx) => upsert(tx, 'settings', { user_id: C, skin: 'neon', versions: { skin: T1 } }, ['user_id']));
    await db.query('delete from auth.users where id = $1', [C]);
    const left = await db.query<Row>(`select (select count(*) from public.entries where user_id = $1) + (select count(*) from public.settings where user_id = $1) as n`, [C]);
    expect(Number(left.rows[0].n)).toBe(0);
  });
});

describe('mesclagem por campo (última escrita vence)', () => {
  it('aplica só os campos com versão mais nova', async () => {
    await pushEntry(A, entry(A, 'm-1'));
    await pushEntry(A, entry(A, 'm-1', { texto: 'comprar pão e leite', status: 'Feita', versions: { texto: T2, status: T0 } }));
    const row = await readEntry(A, 'm-1');
    expect(row?.texto).toBe('comprar pão e leite');
    expect(row?.status).toBe('Aberta');
  });

  it('dois aparelhos offline mexem em campos diferentes: as duas mudanças ficam, em qualquer ordem', async () => {
    for (const [id, order] of [['m-2a', [0, 1]], ['m-2b', [1, 0]]] as const) {
      await pushEntry(A, entry(A, id));
      const pushes = [
        entry(A, id, { status: 'Feita', versions: { status: T3 } }), // celular marcou como feita
        entry(A, id, { texto: 'ligar para o banco', versions: { texto: T2 } }), // computador editou o texto
      ];
      for (const i of order) await pushEntry(A, pushes[i]);
      const row = await readEntry(A, id);
      expect(row?.status).toBe('Feita');
      expect(row?.texto).toBe('ligar para o banco');
    }
  });

  it('mesmo campo nos dois aparelhos: vence o horário mais recente, não a ordem de chegada', async () => {
    await pushEntry(A, entry(A, 'm-3'));
    await pushEntry(A, entry(A, 'm-3', { texto: 'versão nova', versions: { texto: T3 } }));
    await pushEntry(A, entry(A, 'm-3', { texto: 'versão velha', versions: { texto: T2 } }));
    expect((await readEntry(A, 'm-3'))?.texto).toBe('versão nova');
  });

  it('campo sem versão no envio é ignorado; empate mantém o valor guardado', async () => {
    await pushEntry(A, entry(A, 'm-4'));
    await pushEntry(A, entry(A, 'm-4', { texto: 'sem versão', prio: true, versions: { prio: T1 } }));
    const row = await readEntry(A, 'm-4');
    expect(row?.texto).toBe('comprar pão');
    expect(row?.prio).toBe(false);
  });

  it('envio sem nada novo não grava nem move o cursor', async () => {
    await pushEntry(A, entry(A, 'm-5'));
    const before = (await readEntry(A, 'm-5'))?.updated_at as Date;
    await pushEntry(A, entry(A, 'm-5', { texto: 'velho', versions: { texto: T0 } }));
    const after = await readEntry(A, 'm-5');
    expect(after?.texto).toBe('comprar pão');
    expect((after?.updated_at as Date).getTime()).toBe(before.getTime());
  });

  it('mudança aplicada move o cursor (updated_at, horário do servidor)', async () => {
    await pushEntry(A, entry(A, 'm-6', { updated_at: '2000-01-01T00:00:00Z' }));
    const first = (await readEntry(A, 'm-6'))?.updated_at as Date;
    expect(first.getFullYear()).toBeGreaterThan(2000);
    await new Promise((r) => setTimeout(r, 5));
    await pushEntry(A, entry(A, 'm-6', { texto: 'novo', versions: { texto: T2 } }));
    expect(((await readEntry(A, 'm-6'))?.updated_at as Date).getTime()).toBeGreaterThan(first.getTime());
  });

  it('exclusão lógica é mesclada como os outros campos', async () => {
    await pushEntry(A, entry(A, 'm-7'));
    await pushEntry(A, entry(A, 'm-7', { deleted: true, versions: { deleted: T2 } }));
    await pushEntry(A, entry(A, 'm-7', { texto: 'editado depois', versions: { texto: T3 } }));
    const row = await readEntry(A, 'm-7');
    expect(row?.deleted).toBe(true);
    expect(row?.texto).toBe('editado depois');
  });

  it('relógio adiantado não vence para sempre (limite de agora + 5 min)', async () => {
    await pushEntry(A, entry(A, 'm-8'));
    await pushEntry(A, entry(A, 'm-8', { texto: 'do futuro', versions: { texto: '2099-01-01T00:00:00Z' } }));
    const row = await readEntry(A, 'm-8');
    expect(row?.texto).toBe('do futuro');
    const saved = new Date((row?.versions as Record<string, string>).texto);
    expect(saved.getTime()).toBeLessThan(Date.now() + 6 * 60_000);
  });

  it('preferências e correções usam a mesma mesclagem', async () => {
    await as(A, (tx) => upsert(tx, 'settings', { user_id: A, skin: 'journal', mode: 'dark', versions: { skin: T1, mode: T1 } }, ['user_id']));
    await as(A, (tx) => upsert(tx, 'settings', { user_id: A, skin: 'neon', mode: 'light', versions: { skin: T2, mode: T0 } }, ['user_id']));
    const s = await read('settings', 'user_id = $1', [A]);
    expect([s?.skin, s?.mode]).toEqual(['neon', 'dark']);

    const corr = (over: Row) => ({ user_id: A, entry_id: 'm-1', texto: 'reunião', de: 'Tarefa', para: 'Evento', ...over });
    await as(A, (tx) => upsert(tx, 'corrections', corr({ versions: { texto: T1, de: T1, para: T1 } }), ['user_id', 'entry_id']));
    await as(A, (tx) => upsert(tx, 'corrections', corr({ deleted: true, versions: { deleted: T2 } }), ['user_id', 'entry_id']));
    expect((await read('corrections', 'user_id = $1 and entry_id = $2', [A, 'm-1']))?.deleted).toBe(true);
  });
});

describe('validação no servidor', () => {
  it.each([
    ['tipo inválido', { tipo: 'Lembrete' }],
    ['status inválido', { status: 'Pronta' }],
    ['texto acima de 200 caracteres', { texto: 'x'.repeat(201) }],
    ['data fora do formato', { data: '07/12/2026' }],
    ['versions que não é objeto', { versions: [T1] }],
  ])('recusa %s', async (_label, over) => {
    await expect(pushEntry(A, entry(A, 'v-1', over))).rejects.toThrow();
  });
});
