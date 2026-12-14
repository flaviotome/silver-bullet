# Bullet Journal (silver bullet)

- O plano do projeto e o estado atual estão em `PLANO-APP.md`. Leia antes de começar e continue a partir de "Próximo passo".
- Ao terminar uma tarefa: marque `[x]` no plano, atualize "Próximo passo" e acrescente uma linha ao "Log de sessões".
- Protótipo em produção: artefato `c7beb8e8-a26b-4ac9-a3a4-402c30864eae`, código em `bujo.html`. Para republicar, use `publish_files` com o slug e a versão atual (veja com `get_artifact`).
- App novo em `app/` (Vite + TypeScript). Comandos: `npm --prefix app test`, `npm --prefix app run build`. Prévias em `.claude/launch.json`: `app-dev` (porta 5173, sem service worker) e `app-preview` (build de produção, porta 4173, com PWA).
- Estrutura: `src/domain` (tipos e datas, sem DOM), `src/ai` (classificação), `src/data` (armazenamento), `src/ui` (interface), `src/styles`. Lógica pura sempre com teste ao lado (`*.test.ts`).
- Dados: tudo passa pela interface `AppStore` (`data/repo.ts`). Implementações: `DexieStore` (IndexedDB, principal) e `LocalStore` (reserva). Toda implementação nova precisa passar `storeContract` (`data/store-contract.ts`). Esquema do Dexie: só acrescente versões, nunca edite as existentes.
- Supabase no app: `app/.env.local` (fora do Git, modelo em `app/.env.example`) com `VITE_SUPABASE_URL` e `VITE_SUPABASE_KEY` (chave publicável). No CI vem da variável `SUPABASE_PUBLISHABLE_KEY` do GitHub. Sem a chave, o login fica escondido e o app funciona só local. `VITE_AUTH_CODE=1` mostra o campo de código (só com SMTP próprio no Supabase). Config do Supabase: edite `supabase/config.jsonc`, confira com `npx supabase config diff` e envie com `config push` (pede confirmação do dono).
- PWA: o service worker só existe no build de produção. `npm run build` roda `scripts/check-sw.mjs`, que falha se o precache tiver URL repetida. Para depurar o SW: `PWA_DEBUG=1 npm run build`.
- Supabase (fase 2): migrações em `supabase/migrations/` (só acrescente arquivos novos, nunca edite os já aplicados). Toda tabela sincronizada tem `user_id`, `versions` (jsonb, horário por campo), `updated_at` (cursor do servidor) e `deleted`, com os gatilhos `sync_before_insert` e `merge_by_field` e RLS. `app/src/data/server-schema.test.ts` roda as migrações no PGlite e testa RLS e mesclagem: mudou o SQL, rode `npm --prefix app test`.
- Regex com palavras em português: não use `\b` perto de letras acentuadas; use `(?<!\p{L})…(?!\p{L})` com a flag `u`.
- UX por padrão: anime toda mudança de estado (~200–350 ms, ease-out), respeite `prefers-reduced-motion`, não anime no primeiro carregamento e mantenha o foco de teclado coerente.
- Interface em português do Brasil.
