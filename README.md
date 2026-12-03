# Bullet Journal

**Versão de teste:** https://flaviotome.github.io/silver-bullet/ (publicada automaticamente a cada atualização do app na `main`)

Bullet journal minimalista com entrada rápida por chat: a IA classifica cada frase em tarefa, evento ou nota.

| Pasta / arquivo | O que é |
|---|---|
| `app/` | App novo (Vite + TypeScript), em construção. Ver `PLANO-APP.md` |
| `bujo.html` | Protótipo em uso, publicado como artefato do Claude |
| `PLANO-APP.md` | Plano, estado atual, decisões e log de sessões |
| `figma-state.json`, `figma-dia-desktop.png` | Referências do design no Figma |

## Rodar o app

No PowerShell do Windows, use `npm.cmd` no lugar de `npm` se a política de scripts bloquear o `npm.ps1`.

```bash
cd app
npm install
npm run dev        # http://localhost:5173
npm test           # testes (Vitest)
npm run build      # checagem de tipos + build de produção
```
