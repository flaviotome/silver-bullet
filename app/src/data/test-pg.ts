import { PGlite, type Transaction } from '@electric-sql/pglite';
import { type Cols, type SyncTable, KEY } from './sync-rows';
import { type PullAfter, type SyncRemote, RemoteError } from './sync';

export const MIGRATIONS = Object.entries(
  import.meta.glob<string>('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
).sort(([a], [b]) => a.localeCompare(b));

export const SUPABASE_STUB = `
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

export async function startTestServer(users: string[] = []): Promise<PGlite> {
  const db = await PGlite.create();
  await db.exec(SUPABASE_STUB);
  for (const [, sql] of MIGRATIONS) await db.exec(sql);
  for (const u of users) await db.query('insert into auth.users (id) values ($1)', [u]);
  return db;
}

export function asUser<T>(db: PGlite, uid: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return fn(tx);
  });
}

const CONFLICT_COLS: Record<SyncTable, string> = { entries: 'user_id, id', settings: 'user_id', corrections: 'user_id, entry_id' };

export class PgRemote implements SyncRemote {
  calls = { upsert: 0, pull: 0 };
  offline = false;
  private db: PGlite;
  private uid: string;
  private listeners = new Set<() => void>();

  constructor(db: PGlite, uid: string) {
    this.db = db;
    this.uid = uid;
  }

  async upsert(t: SyncTable, rows: Cols[]): Promise<void> {
    if (this.offline) throw new TypeError('Failed to fetch');
    this.calls.upsert++;
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const key = CONFLICT_COLS[t].split(', ');
    const set = cols.filter((c) => !key.includes(c)).map((c) => `${c} = excluded.${c}`).join(', ');
    try {
      await asUser(this.db, this.uid, (tx) => tx.query(
        `insert into public.${t} (${cols.join(', ')})
         select ${cols.join(', ')} from jsonb_populate_recordset(null::public.${t}, $1::jsonb)
         on conflict (${CONFLICT_COLS[t]}) do update set ${set}`,
        [JSON.stringify(rows)],
      ));
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      throw new RemoteError(/^2[23]/u.test(code) ? 'reject' : 'retry', (e as Error).message);
    }
    for (const fn of this.listeners) fn();
  }

  async pull(t: SyncTable, opts: { since: string | null; after: PullAfter | null; limit: number }): Promise<Cols[]> {
    if (this.offline) throw new TypeError('Failed to fetch');
    this.calls.pull++;
    const k = KEY[t];
    const res = await asUser(this.db, this.uid, (tx) => tx.query<{ r: Cols }>(
      `select to_jsonb(x) as r from public.${t} x
       where ($1::timestamptz is null or updated_at >= $1::timestamptz)
         and ($2::timestamptz is null or (updated_at, ${k}::text) > ($2::timestamptz, $3::text))
       order by updated_at, ${k}::text limit $4`,
      [opts.since, opts.after?.at ?? null, opts.after?.key ?? null, opts.limit],
    ));
    return res.rows.map((x) => x.r);
  }

  listen(onChange: () => void): () => void {
    this.listeners.add(onChange);
    return () => { this.listeners.delete(onChange); };
  }
}
