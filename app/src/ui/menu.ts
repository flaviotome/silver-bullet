import { CLS, PLURAL, markFor } from '../domain/entries';
import { TIPOS, type Entry } from '../domain/types';
import { reclassify } from './actions';
import { $, el, reduced } from './dom';
import { svgMark } from './icons';
import { flushRender, ui } from './state';

/** Menu "tipo": reclassificar por clique e teclado (alternativa ao arraste). */
let menu: { m: HTMLElement; btn: HTMLElement } | null = null;

export const menuButton = (): HTMLElement | null => menu?.btn ?? null;

export function openMenu(btn: HTMLElement, r: Entry, row: HTMLElement): void {
  closeMenu();
  const m = el('div', 'mv');
  m.setAttribute('role', 'menu');
  m.setAttribute('aria-label', 'Mover para');
  m.append(el('span', 'mvh cap', 'Mover para'));
  for (const t of TIPOS) {
    const it = el('button', `mvi ${CLS[t]}`);
    it.setAttribute('role', 'menuitemradio');
    it.setAttribute('aria-checked', String(t === r.tipo));
    it.innerHTML = svgMark(markFor({ ...r, tipo: t }), 14);
    it.append(el('span', null, PLURAL[t]));
    if (t === r.tipo) it.append(el('span', 'ck', 'atual'));
    else it.onclick = () => { closeMenu(); void reclassify(r, t); };
    m.append(it);
  }
  m.addEventListener('keydown', (e) => {
    const items = [...m.querySelectorAll<HTMLElement>('.mvi')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(true); }
  });
  row.append(m);
  menu = { m, btn };
  ui.menuOpen = true;
  btn.setAttribute('aria-expanded', 'true');
  const pr = $('#page').getBoundingClientRect();
  if (m.getBoundingClientRect().bottom > Math.min(pr.bottom, innerHeight - 100)) m.classList.add('up');
  (m.querySelector<HTMLElement>('.mvi[aria-checked=false]') ?? m.querySelector<HTMLElement>('.mvi'))?.focus({ preventScroll: true });
}

export function closeMenu(focusBack = false): void {
  if (!menu) return;
  const { m, btn } = menu;
  menu = null;
  btn.setAttribute('aria-expanded', 'false');
  m.classList.add('out');
  setTimeout(() => { m.remove(); ui.menuOpen = false; flushRender(); }, reduced() ? 0 : 120);
  if (focusBack) btn.focus({ preventScroll: true });
}

export function bindMenu(): void {
  document.addEventListener('pointerdown', (e) => {
    if (menu && !menu.m.contains(e.target as Node) && e.target !== menu.btn) closeMenu();
  }, true);
}
