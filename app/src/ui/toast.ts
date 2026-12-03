import { $, el } from './dom';

export type ToastKind = 'task' | 'event' | 'note' | 'muted' | 'err';
let timer = 0;

/**
 * Mensagem curta abaixo do chat. Com ação (ex.: Desfazer), some em 6 s; no Minimalista, tudo some em 2,5 s.
 * `sticky` mantém a mensagem até a próxima (ex.: "Nova versão disponível").
 */
export function say(text: string, kind?: ToastKind, action?: { label: string; fn: () => void }, opts: { sticky?: boolean } = {}): void {
  clearTimeout(timer);
  const m = $('#msg');
  m.replaceChildren();
  if (text) {
    const dot = el('i');
    if (kind && kind !== 'err') dot.style.background = `var(--${kind})`;
    m.append(dot, el('span', null, text));
    if (action) {
      const b = el('button', 'undo', action.label);
      b.onclick = () => { say(''); action.fn(); };
      m.append(b);
    }
    const quiet = document.documentElement.dataset.skin === 'minimal';
    if (!opts.sticky && kind !== 'err' && (action || quiet)) timer = window.setTimeout(() => say(''), action ? 6000 : 2500);
  }
  m.className = 'fb cap' + (kind === 'err' ? ' err' : '');
}
