import './styles/index.css';
import { localClassifier } from './ai/classifier';
import { appUrl } from './data/auth';
import { openStore, safeKeyValue, type StoreKind } from './data/open-store';
import { cloudConfig } from './data/supabase';
import { createSupabaseAuth } from './data/supabase-auth';
import { DexieStore } from './data/dexie-store';
import { bindAccount } from './ui/account';
import { bindSync } from './ui/sync';
import { submit } from './ui/actions';
import { bindBackup } from './ui/backup';
import { $ } from './ui/dom';
import { bindDragGlobal } from './ui/drag';
import { load, loadCorrections, watchPending } from './ui/loader';
import { bindMenu } from './ui/menu';
import { bindNav } from './ui/nav';
import { registerPWA } from './ui/pwa';
import { render } from './ui/render';
import { applyPrefs, bindSettings, normalizePrefs, quiet } from './ui/settings';
import { shellHTML } from './ui/shell';
import { requestRender, services, setRenderer, state } from './ui/state';
import { bindTip, showTip } from './ui/tip';
import { say } from './ui/toast';

const STORAGE_LABEL: Record<StoreKind, [pill: string, note: string]> = {
  indexeddb: ['Salvo neste aparelho', 'Suas escolhas ficam salvas neste aparelho.'],
  localstorage: ['Salvo neste navegador', 'Suas escolhas ficam salvas neste navegador.'],
  memory: ['Não está sendo salvo', 'Este navegador bloqueia o armazenamento: nada fica salvo ao fechar.'],
};

/** Preferências do cache (síncrono) para desenhar já no layout certo, sem "piscar". */
function cachedPrefs(kv: { getItem(k: string): string | null }) {
  for (const key of ['bujo:prefs-cache', 'bujo:prefs']) {
    try { const raw = kv.getItem(key); if (raw) return JSON.parse(raw); } catch { /* tenta o próximo */ }
  }
  return null;
}

async function start(): Promise<void> {
  const { kv, persistent } = safeKeyValue();
  state.prefs = normalizePrefs(cachedPrefs(kv));
  services.classifier = localClassifier;

  // 1. Desenha a tela vazia imediatamente, no layout certo.
  $('#app').innerHTML = shellHTML;
  quiet(applyPrefs);
  setRenderer(render);
  bindSettings();
  bindBackup();
  bindTip();
  bindMenu();
  bindDragGlobal();
  bindNav();
  $<HTMLFormElement>('#f').addEventListener('submit', (e) => void submit(e));
  $('#in').addEventListener('input', () => { if ($('#msg').classList.contains('err')) say(''); });
  requestRender();

  const cloud = cloudConfig();
  if (cloud) {
    services.auth = createSupabaseAuth(cloud, appUrl(location.origin, import.meta.env.BASE_URL), kv);
    bindAccount(services.auth, kv, { codeEntry: import.meta.env.VITE_AUTH_CODE === '1' });
  }

  // 2. Abre o banco e passa a ouvir os dados.
  const { store, kind, migrated } = await openStore(kv, persistent);
  services.store = store;
  if (cloud && services.auth && store instanceof DexieStore) bindSync(services.auth, store, cloud);
  const [pill, note] = STORAGE_LABEL[kind];
  $('#pill').className = `pill${kind === 'indexeddb' ? ' on' : ''}`;
  $('#pill').lastElementChild!.textContent = pill;
  $('#setNote').textContent = note;
  if (kind === 'memory') say(note, 'err');
  else if (migrated) say(`${migrated} entrada(s) trazidas da versão anterior.`, 'note');

  watchPending();
  load();
  await loadCorrections();
  const saved = await store.load();
  if (saved) { state.prefs = normalizePrefs(saved); quiet(applyPrefs); requestRender(); }
  showTip();
  registerPWA();
}

void start();
