import type { Mode, Prefs, Skin } from '../domain/types';
import { $, reduced } from './dom';
import { requestRender, services, state } from './state';

const SKINS: Skin[] = ['journal', 'minimal', 'neon'];

export function normalizePrefs(x: Partial<Record<keyof Prefs, unknown>> | null | undefined): Prefs {
  const o = x ?? {};
  return {
    skin: SKINS.includes(o.skin as Skin) ? (o.skin as Skin) : 'journal',
    mode: o.mode === 'light' || o.mode === 'dark' ? (o.mode as Mode) : '',
    side: o.side === 'closed' ? 'closed' : 'open',
    tip: o.tip === 'seen' ? 'seen' : '',
  };
}

const sysDark = (): boolean => {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
};

export function applyPrefs(): void {
  const r = document.documentElement;
  const p = state.prefs;
  r.dataset.skin = p.skin;
  if (p.mode) r.dataset.mode = p.mode; else delete r.dataset.mode;
  r.dataset.side = p.side;
  document.querySelectorAll<HTMLElement>('.sk').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === p.skin)));
  $('#tg').setAttribute('aria-checked', String(p.mode ? p.mode === 'dark' : sysDark()));
  syncThemeColor();
}

/** Barra de status do celular e barra de título do app instalado acompanham o fundo do layout atual. */
function syncThemeColor(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  requestAnimationFrame(() => {
    const bg = getComputedStyle(document.body).backgroundColor;
    if (bg) meta.content = bg;
  });
}

/** Aplica sem animar (primeiro carregamento, preferências vindas do armazenamento). */
export function quiet(fn: () => void): void {
  const r = document.documentElement;
  r.classList.add('no-anim');
  fn();
  requestAnimationFrame(() => requestAnimationFrame(() => r.classList.remove('no-anim')));
}

/** Troca de tema com transição suave (View Transitions; reserva com transição de cores). */
function smooth(fn: () => void): void {
  if (reduced()) return fn();
  if (document.startViewTransition) {
    try {
      const vt = document.startViewTransition(fn);
      // Uma troca nova interrompe a anterior: isso é esperado, não é erro.
      for (const p of [vt.ready, vt.finished, vt.updateCallbackDone]) p.catch(() => {});
      return;
    } catch { /* segue para a reserva */ }
  }
  const r = document.documentElement;
  r.classList.add('theming');
  fn();
  setTimeout(() => r.classList.remove('theming'), 420);
}

export function applyRemotePrefs(p: Prefs): void {
  state.prefs = normalizePrefs(p);
  smooth(() => { applyPrefs(); requestRender(); });
}

let saveTimer = 0;
export function savePrefs(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void services.store.save(state.prefs), 300);
}

let lastFocus: HTMLElement | null = null;
let ovTimer = 0;

function openSettings(): void {
  clearTimeout(ovTimer);
  lastFocus = document.activeElement as HTMLElement | null;
  const ov = $('#ov');
  ov.hidden = false;
  applyPrefs();
  void ov.offsetWidth;
  ov.classList.add('show');
  (document.querySelector<HTMLElement>('.sk[aria-pressed=true]') ?? $('#dlgX')).focus({ preventScroll: true });
}

export function closeSettings(): void {
  const ov = $('#ov');
  ov.classList.remove('show');
  clearTimeout(ovTimer);
  ovTimer = window.setTimeout(() => { ov.hidden = true; }, reduced() ? 0 : 230);
  (lastFocus ?? $('#gear')).focus();
}

export const settingsOpen = (): boolean => !$('#ov').hidden;

export function setSide(open: boolean): void {
  state.prefs.side = open ? 'open' : 'closed';
  applyPrefs();
  savePrefs();
  $(open ? '#sideClose' : '#sideOpen').focus();
}

export function bindSettings(): void {
  $('#gear').onclick = openSettings;
  $('#dlgX').onclick = closeSettings;
  $('#sideClose').onclick = () => setSide(false);
  $('#sideOpen').onclick = () => setSide(true);
  const ov = $('#ov');
  ov.addEventListener('click', (e) => { if (e.target === ov) closeSettings(); });
  ov.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeSettings(); return; }
    if (e.key === 'Tab') {
      const f = [...ov.querySelectorAll<HTMLElement>('button:not(:disabled), input:not([type=file]):not(:disabled)')].filter((n) => n.getClientRects().length > 0);
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  document.querySelectorAll<HTMLElement>('.sk').forEach((b) => {
    b.onclick = () => {
      const pick = b.dataset.pick as Skin;
      if (state.prefs.skin === pick) return;
      state.prefs.skin = pick;
      smooth(() => { applyPrefs(); requestRender(); });
      savePrefs();
    };
  });
  const tg = $('#tg');
  tg.onclick = () => {
    const dark = tg.getAttribute('aria-checked') !== 'true';
    state.prefs.mode = dark ? 'dark' : 'light';
    tg.setAttribute('aria-checked', String(dark));
    smooth(applyPrefs);
    savePrefs();
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!state.prefs.mode) applyPrefs(); });
}
