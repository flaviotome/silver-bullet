import { $, isTouch, reduced } from './dom';
import { savePrefs } from './settings';
import { state } from './state';

/** Dica de arrastar: aparece até ser dispensada ou até a primeira reclassificação. */
export function showTip(): void {
  if (state.prefs.tip === 'seen') return;
  $('#tipT').textContent = isTouch()
    ? 'Dica: toque e segure um item, depois arraste para outra seção para reclassificá-lo.'
    : 'Dica: arraste um item para outra seção para reclassificá-lo. Também dá pelo botão "tipo" na linha.';
  $('#tip').hidden = false;
}

export function hideTip(): void {
  const t = $('#tip');
  if (t.hidden) return;
  t.classList.add('bye');
  setTimeout(() => { t.hidden = true; }, reduced() ? 0 : 320);
}

export function markTipSeen(): void {
  if (state.prefs.tip === 'seen') return;
  state.prefs.tip = 'seen';
  hideTip();
  savePrefs();
}

export function bindTip(): void {
  $('#tipX').onclick = () => { markTipSeen(); $('#in').focus({ preventScroll: true }); };
}
