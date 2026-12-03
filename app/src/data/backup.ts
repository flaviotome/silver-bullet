import { ymd } from '../domain/dates';
import { isTipo, type Correction, type Entry, type Prefs } from '../domain/types';

/** Arquivo de backup. `formato` muda só se a estrutura mudar de forma incompatível. */
export interface Backup {
  app: 'bullet-journal';
  formato: 1;
  origem: 'app' | 'prototipo';
  exportadoEm: string;
  entries: Entry[];
  corrections: Record<string, Correction>;
  prefs: Prefs | null;
}

export interface ParsedBackup {
  /** Ainda não validadas: o armazenamento normaliza e descarta as inválidas ao importar. */
  entries: unknown[];
  corrections: Record<string, Correction>;
  prefs: Prefs | null;
}

export class BackupError extends Error {}

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_ENTRIES = 25_000;

export function buildBackup(entries: Entry[], corrections: Record<string, Correction>, prefs: Prefs | null, now = new Date()): Backup {
  return { app: 'bullet-journal', formato: 1, origem: 'app', exportadoEm: now.toISOString(), entries, corrections, prefs };
}

export const backupFileName = (now = new Date()): string => `bullet-journal-backup-${ymd(now)}.json`;

/** Lê um backup do app, do protótipo ou uma lista solta de entradas. Mensagens de erro prontas para a tela. */
export function parseBackup(text: string): ParsedBackup {
  if (text.length > MAX_BYTES) throw new BackupError('Arquivo grande demais para ser um backup (limite de 20 MB).');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('Esse arquivo não é um JSON válido.');
  }
  if (Array.isArray(data)) return { entries: limit(data), corrections: {}, prefs: null };
  if (!data || typeof data !== 'object') throw new BackupError('Esse arquivo não parece um backup do Bullet Journal.');
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.entries)) throw new BackupError('Esse arquivo não parece um backup do Bullet Journal.');
  if (typeof o.formato === 'number' && o.formato > 1) throw new BackupError('Backup de uma versão mais nova do app. Atualize o app e tente de novo.');
  return { entries: limit(o.entries), corrections: cleanCorrections(o.corrections), prefs: cleanPrefs(o.prefs) };
}

function limit(list: unknown[]): unknown[] {
  if (list.length > MAX_ENTRIES) throw new BackupError(`Backup com mais de ${MAX_ENTRIES.toLocaleString('pt-BR')} entradas.`);
  return list;
}

function cleanCorrections(x: unknown): Record<string, Correction> {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return {};
  const out: Record<string, Correction> = {};
  for (const [id, v] of Object.entries(x as Record<string, unknown>)) {
    const c = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
    if (typeof c.texto === 'string' && c.texto && isTipo(c.de) && isTipo(c.para)) {
      out[id] = { texto: c.texto.slice(0, 120), de: c.de, para: c.para, criado: typeof c.criado === 'string' ? c.criado : '' };
    }
  }
  return out;
}

function cleanPrefs(x: unknown): Prefs | null {
  if (!x || typeof x !== 'object') return null;
  const p = x as Record<string, unknown>;
  return {
    skin: p.skin === 'minimal' || p.skin === 'neon' ? p.skin : 'journal',
    mode: p.mode === 'light' || p.mode === 'dark' ? p.mode : '',
    side: p.side === 'closed' ? 'closed' : 'open',
    tip: p.tip === 'seen' ? 'seen' : '',
  };
}
