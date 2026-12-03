// Roda depois do build: falha se a lista de precache do service worker tiver URLs repetidas.
// Uma URL repetida faz o Workbox recusar a lista inteira, e o app deixa de funcionar offline sem avisar.
import { readFileSync } from 'node:fs';

const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
const urls = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
const dupes = urls.filter((u, i) => urls.indexOf(u) !== i);
const required = ['index.html', 'manifest.webmanifest'];
const missing = required.filter((r) => !urls.includes(r));

if (!urls.length || dupes.length || missing.length) {
  console.error('✗ service worker inválido:', { total: urls.length, repetidas: dupes, faltando: missing });
  process.exit(1);
}
console.log(`✓ service worker: ${urls.length} arquivos em cache, sem repetições`);
