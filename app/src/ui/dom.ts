/** Atalhos de DOM. Todo texto vindo de dados entra por textContent, nunca por innerHTML. */

export function $<T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T {
  const n = root.querySelector<T>(sel);
  if (!n) throw new Error(`Elemento não encontrado: ${sel}`);
  return n;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, text?: string | number | null): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = String(text);
  return e;
}

export const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isTouch = (): boolean => matchMedia('(hover: none)').matches;

/**
 * Tempo desde que `id` foi marcado em `map`, se ainda estiver dentro de `ms`.
 * Permite continuar uma animação de onde parou quando a lista é redesenhada.
 */
export function since(map: Map<string, number>, id: string, ms: number): number {
  const t = map.get(id);
  if (t == null) return -1;
  const e = performance.now() - t;
  if (e > ms) {
    map.delete(id);
    return -1;
  }
  return e;
}
