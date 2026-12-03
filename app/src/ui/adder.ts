import { CLS, markFor } from '../domain/entries';
import type { Tipo } from '../domain/types';
import { addToSection } from './actions';
import { el, isTouch, since } from './dom';
import { ICONS, svgMark } from './icons';
import { requestRender, state } from './state';

/** Adicionar direto numa seção: botão "+" no título abre uma linha de digitação logo abaixo. */

const LABEL: Record<Tipo, [aria: string, placeholder: string]> = {
  Tarefa: ['Adicionar tarefa', 'Nova tarefa…'],
  Evento: ['Adicionar evento', 'Novo evento (ex.: Dentista 14h)…'],
  Nota: ['Adicionar nota', 'Nova nota…'],
};
const opened = new Map<string, number>();

export function openAdder(tipo: Tipo): void {
  if (state.adding?.tipo !== tipo) {
    state.adding = { tipo, draft: '', openedAt: performance.now() };
    opened.set(tipo, performance.now());
  }
  requestRender();
  focusAdder();
}

export function closeAdder(focusPlus = false): void {
  const tipo = state.adding?.tipo;
  if (!tipo) return;
  state.adding = null;
  requestRender();
  if (focusPlus) document.querySelector<HTMLElement>(`.sec .add[data-tipo="${tipo}"]`)?.focus({ preventScroll: true });
}

export function focusAdder(): void {
  const input = document.querySelector<HTMLInputElement>('.adder-in');
  if (!input) return;
  input.focus({ preventScroll: true });
  input.setSelectionRange(input.value.length, input.value.length);
  input.closest('.ln')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** Botão "+" do título da seção. */
export function addButton(tipo: Tipo): HTMLButtonElement {
  const b = el('button', 'add');
  b.type = 'button';
  b.dataset.tipo = tipo;
  b.innerHTML = ICONS.plus;
  b.setAttribute('aria-label', LABEL[tipo][0]);
  b.title = LABEL[tipo][0];
  b.setAttribute('aria-expanded', String(state.adding?.tipo === tipo));
  b.onclick = () => openAdder(tipo);
  return b;
}

/** Linha de digitação. Enter salva e mantém aberta para a próxima; Esc ou sair vazio fecha. */
export function adderRow(tipo: Tipo): HTMLElement {
  const row = el('div', `ln adder ${CLS[tipo]}`);
  row.dataset.zone = tipo;
  const t = since(opened, tipo, 220);
  if (t >= 0) { row.classList.add('opening'); row.style.animationDelay = `${-t}ms`; }

  const gut = el('span', 'gut');
  const mk = el('span', 'mk');
  mk.innerHTML = svgMark(markFor({ tipo, status: 'Aberta' }));
  gut.append(mk);

  const input = el('input', 'adder-in');
  input.type = 'text';
  input.value = state.adding?.draft ?? '';
  input.placeholder = LABEL[tipo][1];
  input.setAttribute('aria-label', LABEL[tipo][0]);
  input.enterKeyHint = 'done';
  input.autocomplete = 'off';
  input.oninput = () => { if (state.adding) state.adding.draft = input.value; };
  input.onkeydown = async (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeAdder(true); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const text = input.value.trim();
    if (!text) { closeAdder(true); return; }
    input.value = '';
    if (state.adding) state.adding.draft = '';
    const ok = await addToSection(tipo, text);
    if (!ok && state.adding) { state.adding.draft = text; input.value = text; }
    focusAdder();
  };
  // Saiu da linha: salva o que estiver escrito e fecha.
  input.onblur = () => {
    setTimeout(() => {
      if (document.activeElement?.closest('.adder') || state.adding?.tipo !== tipo) return;
      const text = (state.adding?.draft ?? '').trim();
      state.adding = null;
      if (text) void addToSection(tipo, text);
      requestRender();
    }, 0);
  };

  const done = el('button', 'adder-x');
  done.type = 'button';
  done.innerHTML = ICONS.close;
  done.setAttribute('aria-label', 'Fechar');
  done.onpointerdown = (e) => e.preventDefault(); // não tira o foco do campo antes do clique
  done.onclick = () => closeAdder(true);

  row.append(gut, input);
  if (!isTouch()) row.append(el('span', 'tm adder-hint', 'Enter ↵'));
  row.append(done);
  return row;
}
