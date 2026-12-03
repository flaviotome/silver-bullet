import type { Mark } from '../domain/entries';

const MARKS: Record<Mark, string> = {
  dot: '<circle cx="8" cy="8" r="3.5" fill="currentColor"/>',
  x: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  chev: '<path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  ring: '<circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" stroke-width="1.75"/>',
  dash: '<path d="M3.5 8h9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};

/** SVG de um símbolo do bullet journal. Conteúdo fixo, seguro para innerHTML. */
export const svgMark = (k: Mark, size = 16): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" aria-hidden="true">${MARKS[k]}</svg>`;

const icon = (size: number, body: string, extra = 'stroke-linejoin="round"') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ${extra} aria-hidden="true">${body}</svg>`;

export const ICONS = {
  prev: icon(20, '<path d="m15 18-6-6 6-6"/>'),
  next: icon(20, '<path d="m9 18 6-6-6-6"/>'),
  prevSm: icon(16, '<path d="m15 18-6-6 6-6"/>'),
  nextSm: icon(16, '<path d="m9 18 6-6-6-6"/>'),
  panelClose: icon(18, '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M16 15l-3-3 3-3"/>'),
  panelOpen: icon(20, '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M14 9l3 3-3 3"/>'),
  send: icon(20, '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>'),
  close: icon(18, '<path d="M18 6 6 18M6 6l12 12"/>', ''),
  plus: icon(18, '<path d="M12 5v14M5 12h14"/>'),
  download: icon(16, '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'),
  upload: icon(16, '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>'),
  gear: icon(20, '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  grip: '<svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor" aria-hidden="true"><circle cx="3" cy="4" r="1.5"/><circle cx="9" cy="4" r="1.5"/><circle cx="3" cy="10" r="1.5"/><circle cx="9" cy="10" r="1.5"/><circle cx="3" cy="16" r="1.5"/><circle cx="9" cy="16" r="1.5"/></svg>',
} as const;
