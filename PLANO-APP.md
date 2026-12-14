# Plano — Bullet Journal: do artefato ao app comercial

> Documento vivo. Use-o para retomar o trabalho em qualquer sessão.
> **Como usar com o Claude:** "Leia `PLANO-APP.md` e continue a partir da próxima tarefa aberta."
> Ao terminar uma tarefa: marque `[x]`, registre no **Log de sessões** (fim do arquivo) e atualize "Próximo passo".

**App publicado (teste):** https://flaviotome.github.io/silver-bullet/ (instalável, offline; dados só no aparelho, sem IA ainda)

**Próximo passo:** **Fase 2.** 🤝 Testar login + sync de verdade (2.3 e 2.4): entrar por link no PC, criar algo, entrar em outro navegador e ver chegar. 👤 Variável `SUPABASE_PUBLISHABLE_KEY` no GitHub. Depois, 🤖 2.5 (indicador no topo, troca de conta). Sem servidor, a qualquer momento: I.1.

---

## 1. Visão

- **Produto:** bullet journal minimalista com entrada rápida por chat; a IA classifica cada frase em tarefa, evento ou nota.
- **Público:** pequeno (centenas a poucos milhares de usuários). Nada de arquitetura para milhões.
- **Plataformas:** celular (iOS/Android), desktop e web, **com um só código**.
- **Princípio de dados:** *local-first*. Banco no aparelho (rápido e offline) com sincronização na nuvem.
- **Princípio de UX:** todo estado que muda é animado (~200–350 ms, *ease-out*), respeitando "reduzir movimento"; nada anima no primeiro carregamento; foco de teclado coerente; nada de saltos de layout.

---

## 2. Estado atual (fase 0, concluída)

| Item | Onde | Observação |
|---|---|---|
| App funcional (protótipo) | Artefato Claude: https://claude.ai/artifact/RfbHkPodhoTiESeTomBWM3 (slug `c7beb8e8-a26b-4ac9-a3a4-402c30864eae`) | Uso pessoal, privado |
| Código-fonte | `bujo.html` (página única, HTML/CSS/JS sem framework) | Base para a migração |
| Dados | Banco do artefato (`db`): só o dono lê e escreve | Ver o esquema na seção 3 |
| Classificação por IA | Capacidade `sample` do artefato (Claude), com reserva heurística local | Aprende com as correções do usuário |
| Notion (opcional) | Base "Bullet Journal — Entradas", `collection://42bf1176-5be7-8133-ba43-000bda25c268` | Só para importar e exportar |
| Design | Figma `XUA0BPhUAHRJBz1ImgKVgY` ("Bullet Journal — Design"); IDs em `figma-state.json`; prévia em `figma-dia-desktop.png` | Plano Starter: limite baixo de chamadas MCP e 1 modo por coleção |

### Funcionalidades já prontas no protótipo
- Visões **Dia** (tarefas, eventos, notas e pendentes de dias anteriores) e **Mês**
- Chat de entrada rápida; a IA classifica, extrai data, hora e prioridade, e aceita várias entradas numa frase e comandos como "feito X"
- Ações: marcar como feita, migrar para amanhã ou hoje, descartar, reabrir
- **Reclassificar**: arrastar entre seções (mouse; toque longo no celular), menu "tipo", Desfazer; as correções alimentam a IA
- Barra lateral recolhível: mini-calendário e resumo da semana
- Configurações: 3 layouts (**Journal**, **Minimalista**, **Moderno/neon**) × claro/escuro, salvos na conta
- Animações em toda a interface, com respeito a "reduzir movimento"
- Responsivo; atalhos `←` `→` (dia), `/` (chat), `[` (painel)

---

## 3. Modelo de dados (manter na migração)

### `entries` (uma linha por entrada)
| Campo | Tipo | Valores / formato |
|---|---|---|
| `id` | string | gerado no cliente |
| `texto` | string | até 200 caracteres |
| `tipo` | enum | `Tarefa` · `Evento` · `Nota` |
| `status` | enum | `Aberta` · `Feita` · `Migrada` · `Agendada` · `Descartada` |
| `data` | string | `YYYY-MM-DD`, ou ISO com hora e fuso (`2026-12-04T14:00:00-03:00`) |
| `dia` | string | `YYYY-MM-DD` (para consultas por período) |
| `prio` | bool | prioridade (`*`) |
| `criado` / `atualizado` | ISO datetime | |
| `notionUrl` | string | vazio se não foi exportada |
| *(app novo)* `user_id`, `updated_at`, `deleted` | | necessários para o sync e para a RLS |

### `settings/ui` (preferências por usuário)
`skin` (`journal`·`minimal`·`neon`) · `mode` (`light`·`dark`·vazio = sistema) · `side` (`open`·`closed`) · `tip` (`seen`·vazio)

### `corrections/{entryId}` (aprendizado da IA)
`texto` · `de` · `para` · `criado`. As 12 mais recentes vão como exemplos no prompt.

### Como exportar os dados do protótipo
Numa sessão do Claude com as ferramentas de artefato: `db_list` no slug acima, coleções `entries`, `corrections` e o documento `settings/ui`. Salvar em `migracao/export-AAAA-MM-DD.json`.

---

## 4. Arquitetura alvo

```
            Um só código (Vite + TypeScript)
   ┌──────────────┬──────────────────┬──────────────┐
   │ Celular      │ Desktop          │ Web          │
   │ Capacitor    │ PWA (ou Tauri)   │ PWA          │
   └──────┬───────┴────────┬─────────┴──────┬───────┘
          └─── IndexedDB local (Dexie) ─────┘
                           │ sync próprio (push/pull)
                ┌──────────▼──────────┐
                │ Supabase            │ Postgres + Auth + RLS + backups
                │ Edge Function ──────┼──► API do Claude (modelo pequeno, ex. Haiku)
                └─────────────────────┘
```

| Peça | Escolha | Alternativa |
|---|---|---|
| Interface | Vite + TypeScript, reaproveitando o CSS e a lógica do `bujo.html` | — |
| Celular | Capacitor | — |
| Desktop | PWA instalável | Tauri, se precisar de instalador ou loja |
| Banco local | Dexie.js (IndexedDB) | — |
| Sync | Próprio: fila local + upsert/pull no Supabase, mesclagem por campo no servidor | PowerSync, se o sync próprio ficar complexo |
| Nuvem | Supabase | — |
| IA | Edge Function `classificar`, com limite diário por usuário | — |
| Build do iOS (sem Mac) | GitHub Actions com runner macOS, ou Codemagic | — |
| Erros e métricas | Sentry · PostHog ou Plausible | — |
| Cobrança | RevenueCat (lojas + web) · Stripe (web) | — |

---

## 5. Fases e tarefas

Legenda de responsável: 🤖 Claude · 👤 você · 🤝 juntos (o Claude prepara, você confirma ou autentica)

### Fase 1 — Projeto e banco local (sem contas pagas)
- [x] 1.1 🤝 Criar repositório no GitHub e o projeto Vite + TS
  - [x] git local (`main`), `.gitignore`, projeto Vite + TS em `app/`, scripts `dev/build/test/typecheck`, prévia `app-dev`
  - [x] repositório https://github.com/flaviotome/silver-bullet (público, por decisão do dono); identidade local com e-mail *noreply*; envio via Git Credential Manager (sem GitHub CLI)
  - [x] primeiro commit `d8443cb`
- [x] 1.2 🤖 Migrar o `bujo.html` em módulos: `ui/`, `data/`, `ai/`, `styles/` (tokens dos 3 layouts)
  - [x] estrutura de pastas; tipos do domínio (`domain/types.ts`); datas (`domain/dates.ts`); classificação local (`ai/heuristic.ts`); CSS portado inteiro (`styles/app.css`)
  - [x] CSS dividido em 8 arquivos (`styles/index.css` define a ordem): tokens, base, layout, skins, settings, responsive, motion, reclassify
  - [x] interface portada para `ui/` (TypeScript estrito): dia, mês, painel, chat, configurações, dica, menu "tipo", arrastar, desfazer, animações e atalhos
  - [x] lógica pura de entradas (`domain/entries.ts`) e classificador com validação da resposta da IA (`ai/classifier.ts`, pronto para a fase 3)
  - Fora do app novo, de propósito: importar/exportar do Notion (específico do artefato) e a IA (volta na fase 3, pelo servidor)
- [x] 1.3 🤖 Camada de dados com interface única (`AppStore`) e implementação local em IndexedDB
  - [x] contratos `EntriesRepo`, `PrefsRepo`, `CorrectionsRepo` (`data/repo.ts`)
  - [x] implementação provisória `LocalStore` (localStorage, assinaturas ao vivo, importação normalizada)
  - [x] `DexieStore` (IndexedDB via Dexie 4): assinaturas ao vivo, inclusive entre abas; índice composto para pendentes
  - [x] migração automática, uma única vez, do localStorage para o IndexedDB (a cópia antiga fica como backup)
  - [x] reserva automática: IndexedDB → localStorage → só memória (com aviso na tela)
  - [x] a mesma bateria de testes de contrato (`store-contract.ts`) roda contra as duas implementações
- [x] 1.4 🤖 Importar o JSON exportado do protótipo
  - [x] export do protótipo em `migracao/export-2026-12-03.json` (fora do Git): 3 entradas, 0 correções, preferências
  - [x] seção **Dados** nas configurações: *Baixar backup* e *Importar backup* (JSON). Importar só acrescenta, nunca apaga nem duplica; erros explicados na tela
  - [x] formato de backup versionado (`data/backup.ts`) que aceita o backup do app, o do protótipo e uma lista solta de entradas
  - Para migrar de vez: no app novo, Configurações → Dados → Importar backup → escolher o arquivo de `migracao/`
- [x] 1.5 🤖 Testes (Vitest) da classificação heurística, das datas e do repositório
  - [x] datas e classificação local: 12 testes passando
  - [x] repositórios (contrato rodando em IndexedDB e localStorage), entradas, classificador e backup: 57 testes no total
- [x] 1.6 🤖 PWA: manifest, ícones, service worker e uso offline
  - [x] `vite-plugin-pwa` 2 (Workbox): 12 arquivos em cache, fontes do Google em cache de execução, navegação cai no `index.html` offline
  - [x] ícones gerados de `public/logo.svg` (favicon, 64/192/512, *maskable* do Android, apple-touch-icon)
  - [x] versão nova não entra sozinha: aviso fixo "Nova versão disponível · Atualizar"
  - [x] cor da barra do sistema acompanha o layout e o modo
  - [x] **offline comprovado** em Chrome real (headless): servidor derrubado, página abriu do cache
  - [x] `npm run build` falha se o precache tiver URL repetida (`scripts/check-sw.mjs`); isso já quebrou o offline uma vez
  - Não testado: o fluxo "Atualizar" com duas versões publicadas; instalação no celular (fica para a fase 4)
- **Pronto quando:** o app roda localmente, offline, com os dados atuais importados. ✅

### Fase 2 — Nuvem: login, sync e segurança
Sync próprio (decisão de 2026-12-07). Como funciona:
- Cada linha guarda `versions` (jsonb): para cada campo, o horário da última mudança feita no aparelho.
- **Envio (push):** o aparelho grava as mudanças numa fila local e faz *upsert* no Supabase. Um gatilho no servidor mescla **campo a campo**: vence o horário mais recente (empate: fica o que já estava).
- **Recebimento (pull):** o aparelho pede as linhas com `updated_at` (horário do servidor) maior que o último visto, com uma folga de segurança; aplicar duas vezes não muda nada.
- **Exclusão:** só lógica (`deleted = true`, também mesclada por campo). Exclusão definitiva só ao excluir a conta (cascata a partir de `auth.users`).
- Supabase Realtime só avisa que há novidade; quem traz os dados é sempre o pull.

- [x] 2.1 👤 Criar conta e projeto no Supabase; 🤝 CLI (`npx.cmd supabase`), `supabase login` e `supabase link`
  - projeto `kwjhcysyukczkfjmhxsf` (região us-east-2, Ohio); configuração em `supabase/config.jsonc`. Comandos no projeto real precisam de `--remote`
- [x] 2.2 🤖 Migrações SQL (`entries`, `settings`, `corrections`) + **RLS** + mesclagem por campo no servidor, testadas localmente com PGlite
  - [x] `supabase/migrations/20261207120000_esquema_inicial.sql`: 3 tabelas, chave `(user_id, id)`, validações (tipo, status, data, até 200 caracteres), gatilhos de inserção e mesclagem, RLS, sem DELETE/TRUNCATE pela API, cascata ao excluir a conta, Realtime
  - [x] relógio adiantado limitado a "agora + 5 min"; envio sem nada novo não grava nem move o cursor
  - [x] 20 testes em `app/src/data/server-schema.test.ts` (PGlite simulando `auth.uid()` e os papéis do Supabase); conferido que falham se a RLS, a mesclagem ou o bloqueio de DELETE forem removidos. O CI roda também quando `supabase/` muda
  - [x] aplicada no projeto real (`supabase db push --remote`); conferido: visitante sem login recebe "permission denied" nas 3 tabelas; `db lint` sem problemas
- [ ] 2.3 🤖 Login: link mágico por e-mail + Google + Apple (o login da Apple é obrigatório no iOS se houver outro login social)
  - [x] código: seção **Conta** nas configurações. E-mail → código de 6 dígitos **ou** link (o código resolve o iPhone, onde o link abre no Safari e não no app instalado); reenviar após 60 s; o pedido pendente sobrevive a recarregar a página por 1 h; sair só neste aparelho, sem apagar dados; volta do link com erro explicado; sem internet, avisa
  - [x] Google e Apple: botões prontos, aparecem sozinhos quando o provedor for ligado no Supabase (lidos de `/auth/v1/settings`)
  - [x] login é opcional: sem conta o app funciona igual. Sem `VITE_SUPABASE_KEY` no build, a seção nem aparece
  - [x] `data/auth.ts` (regras puras), `data/supabase-auth.ts` (implementação), `ui/account.ts`; cliente do Supabase carregado sob demanda; 29 testes novos (110 no total)
  - [x] `supabase/config.jsonc` enviado ao projeto real (`config push`): endereço do app, URLs de retorno (Pages, 5173, 4173), código de 6 dígitos; chave publicável no `app/.env.local`
  - [x] **Só link por enquanto** (escolha do dono): o plano grátis recusa modelo de e-mail próprio sem SMTP, e o modelo padrão não traz o código. O campo de código fica escondido; volta com `VITE_AUTH_CODE=1` quando houver SMTP. Modelos prontos em `supabase/templates/` (fora do `config.jsonc` até lá)
  - Limite do link: precisa abrir no **mesmo navegador** em que foi pedido (PKCE); no iPhone com o app instalado, não funciona até ter o código
  - [ ] 👤 GitHub → Settings → Secrets and variables → Actions → **Variables**: `SUPABASE_PUBLISHABLE_KEY` (a chave publicável não é segredo, mas fica fora do código)
  - [ ] 🤝 testar o login de verdade no PC: http://localhost:5173 no navegador de sempre → Conta → Receber link → clicar no e-mail no mesmo navegador
  - [ ] 👤 SMTP próprio (ex.: Resend) → 🤖 reativar modelos e código. Obrigatório antes de abrir o app para outras pessoas
  - [ ] 👤 Google: cliente OAuth no Google Cloud, colado no Supabase (Authentication → Providers). Apple: depende da conta de desenvolvedor (5.1)
  - Limite: o e-mail embutido do Supabase manda ~2 e-mails por hora, em inglês, e só para membros da organização
- [x] 2.4 🤖 Motor de sync no app: nova versão do esquema Dexie (`versions`, fila de envio, cursor), push, pull, Realtime; o contrato de testes continua valendo
  - [x] Dexie **versão 2**: tabelas `versions` (horário por campo, e a linha marcada como excluída), `outbox` (fila, um item por registro) e `meta` (cursor, usuário). Toda escrita do `DexieStore` versiona só os campos que mudaram, na mesma transação. Ao atualizar da versão 1, tudo que já existe entra na fila
  - [x] `data/sync.ts` (`SyncEngine`): envia a fila em lotes de 200 por upsert, depois puxa por tabela com cursor `updated_at` menos 1 min de folga e paginação por (`updated_at`, chave). Mescla por campo no aparelho igual ao servidor (empate fica com o servidor). Linha recusada pelo servidor sai da fila e é contada, sem travar as outras. Falha → tenta de novo em 5 s, 10 s… até 5 min
  - [x] quando sincroniza: ao entrar, 1,5 s depois de cada mudança local, aviso do Realtime, voltar a ficar online, voltar para a aba e a cada 5 min com a aba visível
  - [x] primeiro login com dados no aparelho: sobe tudo e junta com o que já está na conta, sem apagar (adianta parte da 2.5)
  - [x] preferências vindas de outro aparelho mudam o layout na hora (com transição); correções recarregam
  - [x] estado na seção Conta: "Sincronizado", "N alterações para enviar", "Sem conexão", "Não sincronizou · tentando de novo"
  - [x] testes contra o servidor de verdade: `data/test-pg.ts` sobe o PGlite com a migração e simula o PostgREST; dois aparelhos convergem (campos diferentes, mesmo campo, exclusão, preferências, correções, RLS entre usuários, linha recusada, paginação, offline). 141 testes
  - [x] formato das consultas conferido na API real (sem login: "permission denied", não erro de sintaxe)
  - Não testado com login real (depende do teste da 2.3). Troca de conta no mesmo aparelho: os dados locais vão para a conta nova; decidir na 2.5
- [ ] 2.5 🤖 Indicador de sync ("sincronizado", "pendente", "offline") e primeiro login num aparelho que já tem dados (juntar, sem apagar nada)
  - já feito na 2.4: juntar no primeiro login; texto do estado na seção Conta. Falta: indicador no topo (no lugar de "Salvo neste aparelho"), aviso de login vencido, e o que fazer ao trocar de conta no mesmo aparelho
- **Pronto quando:** dois aparelhos com a mesma conta veem as mesmas entradas, inclusive depois de ficar offline.

### Fase 3 — IA no servidor
- [ ] 3.1 👤 Conta no Anthropic Console, chave da API e limite de gasto mensal
- [ ] 3.2 👤 `supabase secrets set ANTHROPIC_API_KEY=...` (você digita a chave)
- [ ] 3.3 🤖 Edge Function `classificar`: prompt atual + correções do usuário + limite diário + registro de uso
- [ ] 3.4 🤖 Reserva: sem rede ou sem cota, usa a heurística local e reclassifica depois
- **Pronto quando:** classificação igual ou melhor que a do protótipo, com custo por usuário medido.

### Fase 4 — PWA no ar (uso real)
- [x] 4.1 👤 Hospedagem: **GitHub Pages** (grátis, sem conta nova), ativado pelo dono no branch `gh-pages`. Domínio próprio: opcional, depois
- [x] 4.2 🤖 Deploy automático a cada `main` (workflow `.github/workflows/deploy.yml`: testes → build com `BASE_PATH` → `gh-pages`). Só publica se os testes passarem
  - [x] verificado em Chrome real: abre, instalável (0 erros de instalabilidade), 12 arquivos em cache, funciona offline, 0 erros no console
- [ ] 4.3 🤖 Sentry e métricas básicas
- [ ] 4.4 🤖 Exportar dados (JSON) e **excluir conta** dentro do app (exportar já existe desde a 1.4)
- [ ] 4.5 👤 Usar no dia a dia por 1–2 semanas; 🤖 corrigir o que aparecer
- **Pronto quando:** você usa só o app novo e o protótipo é aposentado.

### Fase 5 — Lojas (iOS e Android)
- [ ] 5.1 👤 Apple Developer (~US$ 99/ano) e Google Play Console (~US$ 25 uma vez), com verificação de identidade
- [ ] 5.2 🤖 Capacitor: projetos iOS e Android, ícones, splash, deep links do login
- [ ] 5.3 🤝 Pipeline de build e assinatura na nuvem (GitHub Actions macOS ou Codemagic + fastlane); 👤 autorizar a conta Apple e guardar a chave de assinatura do Android
- [ ] 5.4 🤖 Screenshots automáticos e textos da ficha (PT-BR, depois EN)
- [ ] 5.5 🤝 Questionários de privacidade (App Store "Privacy" e Google "Data Safety"): o Claude rascunha, 👤 você revisa e confirma
- [ ] 5.6 👤 Testar no aparelho (TestFlight e teste interno do Google Play)
- [ ] 5.7 👤 Enviar para revisão; 🤖 corrigir pedidos dos revisores
- **Pronto quando:** o app está publicado nas duas lojas.

### Fase 6 — Jurídico (LGPD)
- [ ] 6.1 🤖 Rascunho da política de privacidade e dos termos de uso (inclui o envio do texto à IA, com opção de desligar)
- [ ] 6.2 👤 Revisão, de preferência com um advogado; definir pessoa física ou CNPJ
- [ ] 6.3 🤖 Publicar as páginas e linkar no app e nas lojas
- [ ] 6.4 👤 Canal de contato para pedidos de titulares (e-mail)

### Fase 7 — Cobrança (opcional)
- [ ] 7.1 👤 Definir planos e preços (ex.: grátis com limite de IA; pago ilimitado)
- [ ] 7.2 👤 Contratos de pagamento das lojas, dados bancários e fiscais; Programa para Pequenas Empresas da Apple e do Google (taxa de 15%)
- [ ] 7.3 🤖 Integração com RevenueCat (+ Stripe na web), paywall e restauração de compras
- [ ] 7.4 🤖 Limites por plano na Edge Function

### Fase 8 — Operação contínua
- [ ] 🤖 Monitorar erros e custos de IA; corrigir e lançar versões
- [ ] 👤 Aprovar cada publicação nas lojas
- [ ] Backups: Supabase Pro (~US$ 25/mês) quando houver usuários reais

### Integrações (avaliadas em 2026-12-04; entram conforme as fases que as liberam)
Quase todas precisam de servidor: funções, agendamento (cron) e segredos. Por isso dependem da Fase 2 com Supabase.

| Integração | Sem servidor | Com Supabase (Fase 2/3) | App nativo (Fase 5) |
|---|---|---|---|
| Google Agenda | link "Adicionar ao Google Agenda" / `.ics` | login Google + API (ler e escrever) | — |
| Telegram | — | bot: capturar entradas e enviar resumo/lembretes | — |
| Notificações | só com o app aberto | Web Push enviado pelo servidor | notificações locais, offline |
| Alarme de verdade | — | — | Android: alarme exato ou app Relógio · iOS 26: AlarmKit |

- [ ] I.1 🤖 **Agora (sem servidor):** botão "Adicionar ao Google Agenda" em cada Evento (link pré-preenchido; `.ics` como alternativa). O lembrete do próprio Google já toca no celular
- [ ] I.2 🤖 Campo de lembrete na entrada (ex.: minutos antes), em **nova versão** do esquema Dexie e em **nova migração SQL** (a da 2.2 já está aplicada no projeto real; nunca editar migração aplicada). Pré-requisito de I.3–I.6
- [ ] I.3 🤝 **Bot do Telegram** (depois da 2.x; IA da Fase 3 opcional)
  - 👤 criar o bot no @BotFather e guardar o token com `supabase secrets set` · 🤖 Edge Function de webhook
  - vincular conta por link `t.me/<bot>?start=<código de uso único>`; desvincular nas configurações
  - mensagem vira entrada (classificador local, depois a IA); resumo diário e lembretes por cron
  - LGPD: conversas com bots não têm criptografia de ponta a ponta; declarar na política (6.1)
- [ ] I.4 🤖 **Web Push** (depois da 2.x): chaves VAPID, inscrição no app, cron que envia os lembretes. iPhone: só com o app na tela inicial (iOS 16.4+)
- [ ] I.5 🤝 **Google Agenda via API** (depois da 2.3)
  - nível 1: mostrar eventos do Google no dia (somente leitura) · nível 2: mandar Eventos para uma agenda "Bullet Journal" · nível 3: sincronizar nos dois sentidos (conflitos, exclusões, avisos de mudança do Google). Começar pelo 1 e pelo 2
  - 👤 projeto no Google Cloud e tela de consentimento; a permissão de agenda é "sensível": **verificação do app pelo Google** exige política de privacidade e domínio próprio (até lá, no máximo 100 usuários de teste)
- [ ] I.6 🤖 **Notificações locais e alarmes** (depois da 5.2): `@capacitor/local-notifications` (iOS: máx. 64 pendentes); alarme exato no Android 14+ pede permissão especial; AlarmKit no iOS 26 (plugin nativo)

---

## 6. O que é sempre seu (o Claude não pode fazer)
- Pagamentos, dados bancários e fiscais
- Senhas, 2FA e **digitar chaves de API ou tokens**
- Criar contas e verificar identidade nas plataformas
- Aceitar contratos e termos
- Confirmar ações finais: publicar, enviar para revisão, cobrar usuários
- Testar em aparelho físico

**Esforço estimado:** ~75–80% Claude · ~8–12 h suas ao longo do projeto.

## 7. Custos estimados (até alguns milhares de usuários)
| Item | Mensal |
|---|---|
| Supabase | US$ 0 → US$ 25 (Pro, com backups) |
| Hospedagem da PWA | US$ 0 |
| API do Claude | variável; definir teto no Console e medir na fase 3 |
| Apple + Google | ~US$ 8/mês diluído + US$ 25 uma vez |
| **Total típico** | **US$ 0–60/mês** |

> Preços aproximados; confirmar nas páginas oficiais antes de assinar.

## 8. Decisões tomadas
| Data | Decisão | Motivo |
|---|---|---|
| 2026-12-03 | Protótipo como artefato Claude, uso pessoal primeiro | Validar o uso antes de investir |
| 2026-12-03 | Banco do artefato no lugar do Notion como principal | Velocidade, atualização ao vivo, sem pedir permissão |
| 2026-12-03 | Layout néon chamado "Moderno" (não "Tron") | Tron é marca registrada |
| 2026-12-03 | Arquitetura local-first: SQLite + PowerSync + Supabase | Offline, barato, escala suficiente |
| 2026-12-03 | Banco local: IndexedDB via Dexie (não SQLite) | Leve, estável no navegador e no WebView do Capacitor, assinaturas ao vivo prontas. Na fase 2, o sync troca só a implementação de `AppStore` (Dexie Cloud usa o mesmo banco; PowerSync exigiria uma migração única, que o contrato de testes cobre) |
| 2026-12-03 | Manter 4 vulnerabilidades moderadas do `npm audit` (glob/minimatch dentro do `workbox-build`) | Só existem no build, não no app entregue; a correção automática rebaixaria o plugin para versão incompatível. Rever quando sair `vite-plugin-pwa` novo |
| 2026-12-03 | Repositório público no GitHub | Escolha do dono. Nunca commitar chaves ou `.env`; segredos ficam no Supabase/CI |
| 2026-12-03 | Um só código: Capacitor (celular) + PWA (desktop/web) | Menos manutenção |
| 2026-12-07 | Sync da fase 2: **Supabase + sync próprio** sobre o Dexie (não Dexie Cloud, não PowerSync) | O Supabase já entra para login, RLS e a IA; um só fornecedor; mantém o `DexieStore` e o contrato de testes; facilita criptografia de ponta a ponta depois. PowerSync fica como plano B |
| 2026-12-14 | Login por **código de 6 dígitos no e-mail**, com o link como atalho (código adiado até haver SMTP próprio; por ora, só link) | No iPhone, o app instalado e o Safari não dividem a sessão: o link abriria no lugar errado. O código funciona em qualquer aparelho. O plano grátis do Supabase só aceita modelo de e-mail com SMTP próprio |
| 2026-12-14 | Chave publicável do Supabase como variável do GitHub e `.env.local`, não no código | Não é segredo (vai no app publicado e a RLS protege os dados), mas fica fácil de trocar e segue a regra de não commitar chaves |

## 9. Questões em aberto
- [ ] Pessoa física ou CNPJ para publicar?
- [ ] Nome comercial do app e domínio
- [ ] Vai cobrar? Se sim, modelo (assinatura ou compra única) e preço
- [x] Sync da fase 2: Supabase + sync próprio (ver Decisões, 2026-12-07)
- [ ] Ordem das integrações depois da Fase 2: Telegram primeiro (maior ganho, funciona igual em iOS e Android)?
- [ ] Tauri no desktop ou só PWA?
- [ ] Criptografia de ponta a ponta das entradas (diário é sensível): agora ou depois?

---

## Log de sessões
| Data | O que foi feito | Próximo passo |
|---|---|---|
| 2026-12-03 | Fase 0: protótipo completo (artefato, banco, IA, 3 layouts, animações, reclassificação por arraste), design no Figma, plano criado | Fase 1, tarefa 1.1 |
| 2026-12-03 | Fase 1 iniciada: git local, Vite + TS em `app/`, domínio (tipos, datas), classificação local, contratos de dados, CSS portado, 12 testes, build OK. Os testes acharam um defeito: "amanhã" com til não era reconhecido offline (corrigido também no protótipo e republicado) | 1.1 concluída: commit `d8443cb` no GitHub |
| 2026-12-03 | Repositório publicado em github.com/flaviotome/silver-bullet; tarefa 1.1 concluída | 1.2: portar a interface |
| 2026-12-03 | Tarefa 1.2 concluída: interface inteira portada para TypeScript estrito, CSS modular, `LocalStore` provisório, 31 testes. Corrigido aviso de transição de tema (também no protótipo, republicado) | 1.3: SQLite/IndexedDB |
| 2026-12-03 | Tarefa 1.3 concluída: `DexieStore` (IndexedDB), migração automática do localStorage, reserva em 3 níveis, contrato de testes nas 2 implementações; 50 testes | 1.4: importar o backup do protótipo |
| 2026-12-03 | Tarefas 1.4 e 1.5 concluídas: backup do protótipo exportado; Baixar/Importar backup nas configurações; formato versionado; 57 testes | 1.6: PWA |
| 2026-12-03 | Tarefa 1.6 concluída e **Fase 1 completa**: PWA instalável e offline, ícones, aviso de nova versão. Achado e corrigido defeito que desligava o offline (manifest duplicado no precache), com checagem no build | 👤 decidir o sync da fase 2 |
| 2026-12-03 | Publicação no GitHub Pages: workflow de testes + deploy; site verificado (instalável, offline, sem erros). Adianta 4.1 e 4.2 | 👤 decidir o sync da fase 2 |
| 2026-12-03 | Pedido do dono (usando o app no celular): botão "+" no título de cada seção abre uma linha de digitação no fim da seção; o tipo é o da seção; Enter salva e continua, Esc/× fecha, sair do campo salva. Tocar em "nada por aqui" também abre. No Minimalista, seções vazias aparecem discretas. 61 testes | 👤 decidir o sync da fase 2 |
| 2026-12-04 | Avaliação de integrações (Google Agenda, Telegram, notificações/alarmes) registrada na seção "Integrações" (I.1–I.6). Só I.1 dispensa servidor | 👤 decidir o sync da fase 2; I.1 pode ser feito já |
| 2026-12-07 | Código clonado numa máquina nova (Windows). 👤 Sync decidido: Supabase + sync próprio; fase 2 reescrita. Tarefa 2.2: migração com RLS e mesclagem por campo, testada no PGlite; 81 testes. 2.1: Supabase ligado e migração aplicada no projeto real | 🤖 2.3 / 2.4 |
| 2026-12-14 | Juntados os históricos das duas máquinas: a seção "Integrações" (feita em 04/12 e não enviada) entrou sobre a Fase 2. I.2 passa a pedir migração SQL nova, porque a 2.2 já está aplicada | 🤖 2.3 / 2.4; I.1 a qualquer momento |
| 2026-12-14 | Tarefa 2.3 (código): seção Conta com login por código/link no e-mail, Google e Apple prontos para ligar, sair, volta do link, offline; configuração e modelos de e-mail do Supabase no repositório; 110 testes. Falta o dono logar a CLI e pôr a chave no GitHub para o login funcionar de verdade | 👤 `supabase login` + variável no GitHub; 🤖 `config push`; 🤝 testar |
| 2026-12-14 | CLI do Supabase ligada nesta máquina; config de login enviada (URLs, código de 6 dígitos). Modelos de e-mail recusados no plano grátis sem SMTP → dono escolheu só link por enquanto; código atrás de `VITE_AUTH_CODE`. Teste real adiado | 🤝 testar o link; 👤 variável no GitHub; 🤖 2.4 |
| 2026-12-14 | Tarefa 2.4: Dexie v2 com versões por campo, fila e cursor; `SyncEngine` (push em lotes, pull com folga e paginação por chave, mescla por campo, recusa sem travar, espera crescente); Realtime e gatilhos; estado na seção Conta. Testado com dois aparelhos contra o PGlite com a migração real; 141 testes. Falta o teste com login real | 🤝 testar login + sync; 👤 variável no GitHub; 🤖 2.5 |
