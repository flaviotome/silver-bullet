-- Esquema inicial: entradas, preferências e correções, com RLS e mesclagem por campo.
-- Ver PLANO-APP.md, fase 2 ("Sync próprio"). Migrações só são acrescentadas, nunca editadas.
--
-- Como o sync funciona do lado do servidor:
-- * O aparelho envia linhas por upsert (insert ... on conflict do update).
-- * `versions` (jsonb) diz, para cada campo, quando ele mudou no aparelho (ISO 8601).
-- * O gatilho `merge_by_field` aplica só os campos cuja versão é mais nova que a guardada.
--   Campo sem versão no envio é ignorado. Empate: fica o que já estava.
-- * `updated_at` é sempre o horário do servidor; é o cursor do pull.
-- * Exclusão é lógica (`deleted`). A definitiva só acontece ao excluir a conta (cascata).

-- ---------------------------------------------------------------------------
-- Funções dos gatilhos
-- ---------------------------------------------------------------------------

-- Horário de uma versão, limitado a "agora + 5 min": um aparelho com o relógio
-- adiantado não pode vencer todas as mudanças futuras.
create function public.version_ts(v text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select least(v::timestamptz, now() + interval '5 minutes')
$$;

-- Na inserção: dono e cursor sempre definidos pelo servidor; versões normalizadas.
create function public.sync_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  k text;
  t text;
  nv jsonb := '{}'::jsonb;
begin
  new.user_id := coalesce(auth.uid(), new.user_id);
  new.updated_at := now();
  for k, t in select key, value #>> '{}' from jsonb_each(coalesce(new.versions, '{}'::jsonb)) loop
    nv := nv || jsonb_build_object(k, public.version_ts(t));
  end loop;
  new.versions := nv;
  return new;
end;
$$;

-- Na atualização (inclusive o "do update" do upsert): mescla campo a campo.
create function public.merge_by_field()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  protegidos constant text[] := array['user_id', 'id', 'entry_id', 'versions', 'updated_at'];
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
  merged jsonb := to_jsonb(old);
  mv jsonb := coalesce(old.versions, '{}'::jsonb);
  k text;
  t text;
  ts timestamptz;
begin
  for k, t in select key, value #>> '{}' from jsonb_each(coalesce(new.versions, '{}'::jsonb)) loop
    continue when k = any(protegidos) or not (o ? k);
    ts := public.version_ts(t);
    if mv ->> k is null or ts > (mv ->> k)::timestamptz then
      merged := jsonb_set(merged, array[k], n -> k);
      mv := jsonb_set(mv, array[k], to_jsonb(ts));
    end if;
  end loop;

  -- Nada mais novo: não grava, não move o cursor, não avisa os outros aparelhos.
  if mv = coalesce(old.versions, '{}'::jsonb) then
    return null;
  end if;

  new := jsonb_populate_record(new, merged || jsonb_build_object('versions', mv));
  new.user_id := old.user_id;
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table public.entries (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null check (char_length(id) between 1 and 64),
  texto      text not null default '' check (char_length(texto) <= 200),
  tipo       text not null check (tipo in ('Tarefa', 'Evento', 'Nota')),
  status     text not null default 'Aberta' check (status in ('Aberta', 'Feita', 'Migrada', 'Agendada', 'Descartada')),
  data       text not null check (data ~ '^\d{4}-\d{2}-\d{2}'),
  dia        date not null,
  prio       boolean not null default false,
  criado     timestamptz not null default now(),
  atualizado timestamptz,
  notion_url text,
  deleted    boolean not null default false,
  versions   jsonb not null default '{}'::jsonb check (jsonb_typeof(versions) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.entries is 'Entradas do bullet journal (tarefas, eventos, notas). Sync por campo via versions.';
create index entries_pull on public.entries (user_id, updated_at);

create table public.settings (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  skin       text not null default 'journal' check (skin in ('journal', 'minimal', 'neon')),
  mode       text not null default '' check (mode in ('', 'light', 'dark')),
  side       text not null default 'open' check (side in ('open', 'closed')),
  tip        text not null default '' check (tip in ('', 'seen')),
  versions   jsonb not null default '{}'::jsonb check (jsonb_typeof(versions) = 'object'),
  updated_at timestamptz not null default now()
);
comment on table public.settings is 'Preferências de interface, uma linha por usuário.';

create table public.corrections (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_id   text not null check (char_length(entry_id) between 1 and 64),
  texto      text not null default '' check (char_length(texto) <= 200),
  de         text not null check (de in ('Tarefa', 'Evento', 'Nota')),
  para       text not null check (para in ('Tarefa', 'Evento', 'Nota')),
  criado     timestamptz not null default now(),
  deleted    boolean not null default false,
  versions   jsonb not null default '{}'::jsonb check (jsonb_typeof(versions) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);
comment on table public.corrections is 'Correções de tipo feitas pelo usuário; exemplos para a IA.';
create index corrections_pull on public.corrections (user_id, updated_at);

-- ---------------------------------------------------------------------------
-- Gatilhos, permissões e RLS (iguais nas três tabelas)
-- ---------------------------------------------------------------------------

do $$
declare
  tabela text;
begin
  foreach tabela in array array['entries', 'settings', 'corrections'] loop
    execute format('create trigger sync_before_insert before insert on public.%I for each row execute function public.sync_before_insert()', tabela);
    execute format('create trigger merge_by_field before update on public.%I for each row execute function public.merge_by_field()', tabela);

    -- Visitante sem login não acessa nada. Com login: ler, inserir e atualizar.
    -- Sem DELETE nem TRUNCATE (TRUNCATE ignora a RLS): exclusão é lógica.
    execute format('revoke all on table public.%I from anon', tabela);
    execute format('revoke delete, truncate, references, trigger on table public.%I from authenticated', tabela);

    execute format('alter table public.%I enable row level security', tabela);
    execute format('create policy "ler as próprias" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', tabela);
    execute format('create policy "inserir as próprias" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', tabela);
    execute format('create policy "atualizar as próprias" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tabela);

    -- Realtime: só para avisar o aparelho que há novidade (o pull traz os dados).
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
      execute format('alter publication supabase_realtime add table public.%I', tabela);
    end if;
  end loop;
end;
$$;
