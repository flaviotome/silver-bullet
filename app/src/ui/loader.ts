import { loadRange } from '../domain/dates';
import { requestRender, services, state } from './state';

let stopRange: (() => void) | null = null;
let rangeKey = '';

/** Assina o período visível (mês + semana de `sel`). Só troca a assinatura quando o período muda. */
export function load(): void {
  const [a, b] = loadRange(state.sel);
  const key = `${a}_${b}`;
  if (key === rangeKey) { requestRender(); return; }
  rangeKey = key;
  stopRange?.();
  stopRange = services.store.watchRange(a, b, (rows) => { state.rows = rows; requestRender(); });
}

export function watchPending(): void {
  services.store.watchPending(state.today, (rows) => { state.pend = rows; requestRender(); });
}

export async function loadCorrections(): Promise<void> {
  state.corrections = await services.store.recent(15);
}
