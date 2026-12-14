import { today } from '../domain/dates';
import type { Correction, Entry, Prefs, Tipo } from '../domain/types';
import type { Classifier } from '../ai/classifier';
import type { AppStore } from '../data/repo';
import type { AuthService } from '../data/auth';

export type View = 'dia' | 'mes';

/** Estado da tela. Fonte única; os módulos leem daqui e pedem um novo desenho com `requestRender`. */
export const state = {
  today: today(),
  sel: today(),
  view: (location.hash === '#mes' ? 'mes' : 'dia') as View,
  rows: [] as Entry[],
  pend: [] as Entry[],
  corrections: [] as Correction[],
  prefs: { skin: 'journal', mode: '', side: 'open', tip: '' } as Prefs,
  busy: false,
  /** Editor aberto dentro de uma seção (botão "+"). O rascunho sobrevive a redesenhos. */
  adding: null as null | { tipo: Tipo; draft: string; openedAt: number },
};

/** Marcas de tempo das animações (entrada nova, símbolo trocado, navegação). */
export const fx = {
  freshAt: new Map<string, number>(),
  popAt: new Map<string, number>(),
  nav: null as null | { dir: 'next' | 'prev' | 'view'; t: number },
};

/** Enquanto arrasta ou com menu aberto, redesenhar destruiria o que está na mão: adia. */
export const ui = { dragging: false, menuOpen: false, needRender: false };

export const services = {} as { store: AppStore; classifier: Classifier; auth?: AuthService };

let renderer: () => void = () => {};
export const setRenderer = (fn: () => void): void => { renderer = fn; };

export function requestRender(): void {
  if (ui.dragging || ui.menuOpen) { ui.needRender = true; return; }
  ui.needRender = false;
  renderer();
}

export function flushRender(): void {
  if (ui.needRender && !ui.dragging && !ui.menuOpen) { ui.needRender = false; renderer(); }
}
