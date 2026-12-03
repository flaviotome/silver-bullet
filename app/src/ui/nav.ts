import { addDays, parseDay, ymd } from '../domain/dates';
import { $ } from './dom';
import { load } from './loader';
import { menuButton } from './menu';
import { pressing } from './drag';
import { setSide, settingsOpen } from './settings';
import { fx, requestRender, state, type View } from './state';

export function setView(v: View): void {
  if (v !== state.view || v === 'dia') fx.nav = { dir: 'view', t: performance.now() };
  state.view = v;
  try { history.replaceState(null, '', `#${v}`); } catch { /* moldura sem histórico */ }
  requestRender();
  load();
}

export function openDay(day: string): void {
  state.sel = day;
  setView('dia');
}

function step(k: number): void {
  fx.nav = { dir: k > 0 ? 'next' : 'prev', t: performance.now() };
  if (state.view === 'dia') state.sel = addDays(state.sel, k);
  else { const d = parseDay(state.sel); state.sel = ymd(new Date(d.getFullYear(), d.getMonth() + k, 1)); }
  requestRender();
  load();
}

function stepMonth(k: number): void {
  if (state.view === 'mes') fx.nav = { dir: k > 0 ? 'next' : 'prev', t: performance.now() };
  const d = parseDay(state.sel);
  state.sel = ymd(new Date(d.getFullYear(), d.getMonth() + k, 1));
  requestRender();
  load();
}

function goToday(): void {
  if (state.sel !== state.today) fx.nav = { dir: state.sel > state.today ? 'prev' : 'next', t: performance.now() };
  state.sel = state.today;
  requestRender();
  load();
}

export function bindNav(): void {
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  $('#calPrev').onclick = () => stepMonth(-1);
  $('#calNext').onclick = () => stepMonth(1);
  $('#hoje').onclick = goToday;
  $('#vDia').onclick = () => setView('dia');
  $('#vMes').onclick = () => setView('mes');
  document.addEventListener('keydown', (e) => {
    const t = e.target as Element | null;
    if (t?.closest?.('input,textarea') || settingsOpen() || menuButton() || pressing() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === '/') { e.preventDefault(); $('#in').focus(); }
    else if (e.key === '[' && innerWidth > 1100) { e.preventDefault(); setSide(state.prefs.side === 'closed'); }
  });
  window.addEventListener('hashchange', () => {
    const v: View = location.hash === '#mes' ? 'mes' : 'dia';
    if (v !== state.view) { state.view = v; requestRender(); load(); }
  });
}
