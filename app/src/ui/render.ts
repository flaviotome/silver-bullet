import { MONTHS, WEEKDAYS, addDays, dayOf, isoWeek, longDate, monthRange, pad, parseDay, timeOf, weekStart, ymd } from '../domain/dates';
import { CLS, dayStats, isLive, markFor, monthDayEntries, sortSection, weekStats } from '../domain/entries';
import type { Entry, Tipo } from '../domain/types';
import { migrate, setStatus } from './actions';
import { addButton, adderRow, openAdder } from './adder';
import { $, el, reduced, since } from './dom';
import { bindDrag } from './drag';
import { ICONS, svgMark } from './icons';
import { closeMenu, menuButton, openMenu } from './menu';
import { openDay } from './nav';
import { fx, state } from './state';

const SECTIONS: [Tipo, string, 't' | 'e' | 'n', string][] = [
  ['Tarefa', 'Tarefas', 't', 'nada pendente por aqui'],
  ['Evento', 'Eventos', 'e', 'agenda livre'],
  ['Nota', 'Notas', 'n', 'sem notas ainda'],
];
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1);

function entryRow(r: Entry, isPend = false): HTMLElement {
  const st = ({ Feita: 'done', Descartada: 'gone', Migrada: 'mig' } as Record<string, string>)[r.status] ?? '';
  const row = el('div', `ln ${CLS[r.tipo]} ${st}`);
  const fe = since(fx.freshAt, r.id, 1100);
  if (fe >= 0) { row.classList.add('fresh'); row.style.animationDelay = `${-fe}ms`; }

  const gut = el('span', 'gut');
  if (r.prio) gut.append(el('span', 'star', '*'));
  const mk = el('button', 'mk');
  mk.innerHTML = svgMark(markFor(r));
  const pe = since(fx.popAt, r.id, 360);
  if (pe >= 0) { mk.classList.add('pop'); (mk.firstElementChild as HTMLElement).style.animationDelay = `${-pe}ms`; }
  const canToggle = r.tipo === 'Tarefa' || r.status !== 'Aberta';
  mk.setAttribute('aria-label', r.status === 'Aberta' ? (r.tipo === 'Tarefa' ? 'Marcar como feita' : r.tipo) : 'Reabrir');
  if (canToggle) mk.onclick = () => void setStatus(r, r.status === 'Aberta' ? 'Feita' : 'Aberta');
  else mk.tabIndex = -1;
  gut.append(mk);
  row.append(gut, el('span', 'tx', r.texto));

  const t = timeOf(r.data);
  if (r.tipo === 'Evento' && t) row.append(el('span', 'tm', t));
  if (isPend) { const d = parseDay(r.data); row.append(el('span', 'tm', `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`)); }

  const acts = el('span', 'acts');
  if (r.status === 'Aberta') {
    if (r.tipo === 'Tarefa') {
      const m = el('button', null, isPend ? '› hoje' : '› amanhã');
      m.onclick = () => void migrate(r, isPend ? state.today : addDays(state.sel, 1));
      acts.append(m);
    }
    const x = el('button', null, 'descartar');
    x.onclick = () => void setStatus(r, 'Descartada');
    acts.append(x);
  }
  if (!isPend) {
    const mv = el('button', 'mvb', 'tipo ▾');
    mv.setAttribute('aria-haspopup', 'menu');
    mv.setAttribute('aria-expanded', 'false');
    mv.title = 'Mudar para tarefa, evento ou nota';
    mv.onclick = (e) => { e.stopPropagation(); if (menuButton() === mv) closeMenu(true); else openMenu(mv, r, row); };
    acts.append(mv);
    row.dataset.zone = r.tipo;
    row.dataset.drag = '';
    row.title = 'Arraste para outra seção para reclassificar';
    const grip = el('span', 'grip');
    grip.innerHTML = ICONS.grip;
    row.prepend(grip);
    bindDrag(row, r);
  }
  if (acts.childNodes.length) { row.append(acts); row.tabIndex = 0; }
  return row;
}

function sectionRow(cls: string, title: string, count: number, empty: boolean, zone?: Tipo): HTMLElement {
  const row = el('div', `ln sec ${cls}${empty ? ' is-empty' : ''}`);
  row.append(el('h2', null, title));
  if (zone) { row.dataset.zone = zone; row.append(addButton(zone)); }
  row.append(el('span', 'cnt', count));
  return row;
}

function emptyRow(text: string, zone?: Tipo): HTMLElement {
  const row = el('div', 'ln empty');
  if (zone) {
    // Tocar no "nada por aqui" também abre o campo de adicionar daquela seção.
    row.dataset.zone = zone;
    row.classList.add('tap-add');
    row.onclick = () => openAdder(zone);
  }
  row.append(el('span', 'gut'), el('span', 'tx', text));
  return row;
}

function renderDay(pg: HTMLElement): void {
  const { sel, today, rows, pend } = state;
  const d = parseDay(sel);
  const list = rows.filter((r) => dayOf(r.data) === sel);
  const stats = dayStats(rows, sel, sel === today ? pend.length : 0);

  const hd = el('div', 'hd');
  const tt = el('div', 'tt');
  tt.append(el('div', 'cap', `${MONTHS[d.getMonth()]} · semana ${isoWeek(sel)}`));
  const h1 = el('h1');
  h1.append(el('span', 'ttl', longDate(sel)));
  if (sel === today) h1.append(el('span', 'badge', 'hoje'));
  tt.append(h1);
  const sx = el('div', 'stats');
  sx.append(el('b', null, `${stats.abertas} ${stats.abertas === 1 ? 'aberta' : 'abertas'}`),
    el('span', 'cap', `${stats.feitas} feita(s) · ${stats.migradas} migrada(s)`));
  hd.append(tt, sx);
  pg.append(hd);

  let n = 0;
  for (const [tipo, nome, cls, vazio] of SECTIONS) {
    const items = sortSection(tipo, list.filter((r) => r.tipo === tipo));
    const adding = state.adding?.tipo === tipo;
    pg.append(sectionRow(cls, nome, items.filter(isLive).length, !items.length && !adding, tipo)); n++;
    if (!items.length && !adding) { pg.append(emptyRow(vazio, tipo)); n++; }
    for (const r of items) { pg.append(entryRow(r)); n++; }
    if (adding) { pg.append(adderRow(tipo)); n++; }
  }
  if (sel === today && pend.length) {
    pg.append(sectionRow('m', 'Pendentes', pend.length, false)); n++;
    for (const r of pend) { pg.append(entryRow(r, true)); n++; }
  }
  for (; n < 15; n++) pg.append(emptyRow(''));
}

function renderMonth(pg: HTMLElement): void {
  const { sel, today, rows } = state;
  const d = parseDay(sel);
  const [a, b] = monthRange(sel);
  const inMonth = rows.filter((r) => dayOf(r.data) >= a && dayOf(r.data) <= b && isLive(r));
  const hd = el('div', 'hd');
  const tt = el('div', 'tt');
  tt.append(el('div', 'cap', `${inMonth.length} entradas no mês`), el('h1', null, `${cap1(MONTHS[d.getMonth()])} ${d.getFullYear()}`));
  hd.append(tt);
  pg.append(hd);
  const last = parseDay(b).getDate();
  for (let i = 1; i <= last; i++) {
    const ds = ymd(new Date(d.getFullYear(), d.getMonth(), i));
    const row = el('div', `ln mr${ds === today ? ' now' : ''}`);
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.setAttribute('aria-label', `Abrir ${i} de ${MONTHS[d.getMonth()]}`);
    row.onclick = () => openDay(ds);
    row.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDay(ds); } };
    const gut = el('span', 'gut');
    gut.append(el('span', 'dn', pad(i)));
    row.append(gut, el('span', 'cap wd', WEEKDAYS[parseDay(ds).getDay()].slice(0, 3)));
    const ents = el('span', 'ents');
    const its = monthDayEntries(rows, ds);
    for (const r of its.slice(0, 2)) {
      const e = el('span', `ent ${r.status === 'Feita' ? 'm' : CLS[r.tipo]}`);
      const mark = el('span');
      mark.style.display = 'inline-grid';
      mark.innerHTML = svgMark(markFor(r), 12);
      const t = timeOf(r.data);
      e.append(mark, el('span', null, `${t ? `${t} ` : ''}${r.texto}`));
      ents.append(e);
    }
    row.append(ents);
    if (its.length > 2) row.append(el('span', 'cnt', `+${its.length - 2}`));
    pg.append(row);
  }
}

function renderSide(): void {
  const { sel, today, rows, view } = state;
  const d = parseDay(sel);
  const [a, b] = monthRange(sel);
  $('#calTitle').textContent = `${cap1(MONTHS[d.getMonth()])} ${d.getFullYear()}`;
  $('#brandSub').textContent = `Seu caderno de ${MONTHS[parseDay(today).getMonth()]}`;
  const cal = $('#cal');
  cal.replaceChildren();
  for (const w of ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']) cal.append(el('span', 'wd', w));
  const has = new Set(rows.filter(isLive).map((r) => dayOf(r.data)));
  for (let cur = weekStart(a), end = addDays(weekStart(b), 6); cur <= end; cur = addDays(cur, 1)) {
    const ds = cur;
    const out = ds < a || ds > b;
    const cls = ['dc', out && 'out', ds === today && 'today', ds === sel && view === 'dia' && 'sel', has.has(ds) && 'has'].filter(Boolean).join(' ');
    const btn = el('button', cls);
    const dd = parseDay(ds);
    btn.append(el('span', null, dd.getDate()), el('i'));
    btn.setAttribute('aria-label', `${dd.getDate()} de ${MONTHS[dd.getMonth()]}`);
    btn.onclick = () => openDay(ds);
    cal.append(btn);
  }
  const w = weekStats(rows, sel);
  $('#sT').textContent = String(w.tarefasAbertas);
  $('#sE').textContent = String(w.eventos);
  $('#sN').textContent = String(w.notas);
  $('#sBar').style.width = `${w.totalTarefas ? Math.round((w.feitas / w.totalTarefas) * 100) : 0}%`;
  $('#sDone').textContent = w.totalTarefas ? `${w.feitas} de ${w.totalTarefas} tarefas feitas` : 'Nenhuma tarefa nesta semana';
}

export function render(): void {
  $('#vDia').setAttribute('aria-pressed', String(state.view === 'dia'));
  $('#vMes').setAttribute('aria-pressed', String(state.view === 'mes'));
  const pg = $('#page');
  const adderFocused = !!document.activeElement?.classList.contains('adder-in');
  pg.replaceChildren();
  const nav = fx.nav;
  if (nav && !reduced() && performance.now() - nav.t < 260) {
    pg.dataset.nav = nav.dir;
    pg.style.setProperty('--nd', `${-(performance.now() - nav.t)}ms`);
  } else {
    delete pg.dataset.nav;
    fx.nav = null;
  }
  if (state.view === 'dia') renderDay(pg); else renderMonth(pg);
  renderSide();
  if (adderFocused) {
    const input = pg.querySelector<HTMLInputElement>('.adder-in');
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(input.value.length, input.value.length);
  }
}
