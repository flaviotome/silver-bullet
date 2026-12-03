import { CLS, markFor } from '../domain/entries';
import { isTipo, type Entry, type Tipo } from '../domain/types';
import { reclassify } from './actions';
import { reduced } from './dom';
import { svgMark } from './icons';
import { closeMenu } from './menu';
import { flushRender, ui } from './state';

/** Arrastar entre seções: mouse começa após 6 px; toque após segurar 0,38 s. */
interface Press {
  r: Entry; row: HTMLElement; id: number; touch: boolean;
  x0: number; y0: number; x: number; y: number;
  active: boolean; timer: number; raf: number;
  zone: Tipo | null | undefined; ghost?: HTMLElement; rect?: DOMRect; dx: number; dy: number;
}
let p: Press | null = null;

export const pressing = (): boolean => p !== null;

export function bindDrag(row: HTMLElement, r: Entry): void {
  row.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || p || (e.target as Element).closest('button,.mv')) return;
    p = { r, row, id: e.pointerId, touch: e.pointerType !== 'mouse', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      active: false, timer: 0, raf: 0, zone: null, dx: 0, dy: 0 };
    if (p.touch) {
      row.classList.add('pressing');
      p.timer = window.setTimeout(() => { if (p && p.row === row) start(); }, 380);
    }
  });
}

function start(): void {
  if (!p) return;
  clearTimeout(p.timer);
  p.active = true;
  ui.dragging = true;
  closeMenu();
  p.row.classList.remove('pressing');
  try {
    if (p.touch && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(12);
  } catch { /* vibração indisponível */ }
  const rc = p.row.getBoundingClientRect();
  p.rect = rc;
  p.dx = p.x0 - rc.left;
  p.dy = p.y0 - rc.top;
  const g = p.row.cloneNode(true) as HTMLElement;
  g.className = `${p.row.className.replace(/\b(fresh|pressing|dragging)\b/g, '')} ghost`;
  g.removeAttribute('tabindex');
  g.removeAttribute('title');
  g.style.animationDelay = '';
  g.querySelector('.acts')?.remove();
  g.querySelector('.grip')?.remove();
  Object.assign(g.style, { width: `${rc.width}px`, left: `${rc.left}px`, top: `${rc.top}px` });
  document.body.append(g);
  p.ghost = g;
  p.row.classList.add('dragging');
  document.body.classList.add('is-dragging');
  getSelection()?.removeAllRanges();
  move();
  autoScroll();
}

function move(): void {
  if (!p?.ghost) return;
  p.ghost.style.left = `${p.x - p.dx}px`;
  p.ghost.style.top = `${p.y - p.dy}px`;
  const hit = document.elementFromPoint(p.x, p.y)?.closest<HTMLElement>('#page [data-zone]');
  const zone = hit && isTipo(hit.dataset.zone) ? hit.dataset.zone : null;
  if (zone === p.zone) return;
  p.zone = zone;
  document.querySelectorAll('.zone-hot').forEach((n) => n.classList.remove('zone-hot'));
  const target = zone && zone !== p.r.tipo ? zone : p.r.tipo;
  if (zone && zone !== p.r.tipo) document.querySelectorAll(`#page [data-zone="${zone}"]`).forEach((n) => n.classList.add('zone-hot'));
  p.ghost.classList.remove('t', 'e', 'n');
  p.ghost.classList.add(CLS[target]);
  const mk = p.ghost.querySelector('.mk');
  if (mk) mk.innerHTML = svgMark(markFor({ ...p.r, tipo: target }));
}

/** Rola a página perto das bordas enquanto arrasta. */
function autoScroll(): void {
  if (!p?.active) return;
  const top = 90;
  const bottom = innerHeight - 160;
  const v = p.y < top ? -Math.ceil((top - p.y) / 5) : p.y > bottom ? Math.ceil((p.y - bottom) / 5) : 0;
  if (v) { scrollBy(0, v); p.zone = undefined; move(); }
  p.raf = requestAnimationFrame(autoScroll);
}

function end(drop: boolean): void {
  const cur = p;
  if (!cur) return;
  p = null;
  clearTimeout(cur.timer);
  cancelAnimationFrame(cur.raf);
  cur.row.classList.remove('pressing');
  if (!cur.active || !cur.ghost) return;
  document.body.classList.remove('is-dragging');
  document.querySelectorAll('.zone-hot').forEach((n) => n.classList.remove('zone-hot'));
  const g = cur.ghost;
  const to = drop && cur.zone && cur.zone !== cur.r.tipo ? cur.zone : null;
  if (to) {
    g.classList.add('drop');
    setTimeout(() => g.remove(), 170);
    ui.dragging = false;
    void reclassify(cur.r, to);
    return;
  }
  const rc = cur.row.isConnected ? cur.row.getBoundingClientRect() : cur.rect!;
  g.classList.add('back');
  g.style.left = `${rc.left}px`;
  g.style.top = `${rc.top}px`;
  setTimeout(() => { g.remove(); cur.row.classList.remove('dragging'); ui.dragging = false; flushRender(); }, reduced() ? 0 : 230);
}

export function bindDragGlobal(): void {
  document.addEventListener('pointermove', (e) => {
    if (!p || e.pointerId !== p.id) return;
    p.x = e.clientX;
    p.y = e.clientY;
    const dist = Math.hypot(p.x - p.x0, p.y - p.y0);
    if (!p.active) {
      if (p.touch) { if (dist > 10) end(false); } else if (dist > 6) start();
      return;
    }
    move();
  });
  document.addEventListener('pointerup', (e) => { if (p && e.pointerId === p.id) end(true); });
  document.addEventListener('pointercancel', (e) => { if (p && e.pointerId === p.id) end(false); });
  document.addEventListener('touchmove', (e) => { if (p?.active) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (p) e.preventDefault(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && p?.active) { e.preventDefault(); end(false); } });
}
