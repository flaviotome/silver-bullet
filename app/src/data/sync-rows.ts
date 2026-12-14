import { dayOf } from '../domain/dates';
import { type Correction, type Entry, type Prefs, isStatus, isTipo } from '../domain/types';

export type SyncTable = 'entries' | 'settings' | 'corrections';
export const SYNC_TABLES: readonly SyncTable[] = ['entries', 'settings', 'corrections'];

export type Versions = Record<string, string>;
export type Cols = Record<string, unknown>;

export const FIELDS: Record<SyncTable, readonly string[]> = {
  entries: ['texto', 'tipo', 'status', 'data', 'dia', 'prio', 'criado', 'atualizado', 'notion_url', 'deleted'],
  settings: ['skin', 'mode', 'side', 'tip'],
  corrections: ['texto', 'de', 'para', 'criado', 'deleted'],
};

export const KEY: Record<SyncTable, string> = { entries: 'id', settings: 'user_id', corrections: 'entry_id' };

export const CONFLICT: Record<SyncTable, string> = { entries: 'user_id,id', settings: 'user_id', corrections: 'user_id,entry_id' };

export const PREFS_ID = 'ui';

const iso = (v: unknown): string | undefined => {
  if (typeof v !== 'string' || !v) return undefined;
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
};

export function entryToCols(e: Entry): Cols {
  return {
    texto: e.texto, tipo: e.tipo, status: e.status, data: e.data, dia: e.dia || dayOf(e.data), prio: e.prio,
    criado: e.criado, atualizado: e.atualizado ?? null, notion_url: e.notionUrl ?? null, deleted: false,
  };
}

export function colsToEntry(id: string, c: Cols): Entry | null {
  if (!isTipo(c.tipo) || typeof c.data !== 'string') return null;
  const e: Entry = {
    id,
    texto: typeof c.texto === 'string' ? c.texto : '',
    tipo: c.tipo,
    status: isStatus(c.status) ? c.status : 'Aberta',
    data: c.data,
    dia: typeof c.dia === 'string' && c.dia ? c.dia.slice(0, 10) : dayOf(c.data),
    prio: c.prio === true,
    criado: iso(c.criado) ?? new Date(0).toISOString(),
  };
  const at = iso(c.atualizado);
  if (at) e.atualizado = at;
  if (typeof c.notion_url === 'string' && c.notion_url) e.notionUrl = c.notion_url;
  return e;
}

export const prefsToCols = (p: Prefs): Cols => ({ skin: p.skin, mode: p.mode, side: p.side, tip: p.tip });

export const correctionToCols = (c: Correction): Cols => ({ texto: c.texto, de: c.de, para: c.para, criado: c.criado, deleted: false });

export function colsToCorrection(c: Cols): Correction | null {
  if (!isTipo(c.de) || !isTipo(c.para)) return null;
  return { texto: typeof c.texto === 'string' ? c.texto : '', de: c.de, para: c.para, criado: iso(c.criado) ?? new Date(0).toISOString() };
}

export function changedFields(before: Cols | null, after: Cols, fields: readonly string[]): string[] {
  if (!before) return [...fields];
  return fields.filter((f) => !Object.is(before[f] ?? null, after[f] ?? null));
}

export function stamp(prev: Versions | undefined, fields: readonly string[], at: string): Versions {
  const v: Versions = { ...prev };
  for (const f of fields) v[f] = at;
  return v;
}

const time = (v: string | undefined): number => {
  if (!v) return Number.NEGATIVE_INFINITY;
  const t = Date.parse(v);
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
};

export function normalizeVersions(raw: unknown, fields: readonly string[]): Versions {
  const out: Versions = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const f of fields) {
    const v = iso((raw as Record<string, unknown>)[f]);
    if (v) out[f] = v;
  }
  return out;
}

export interface Merged {
  cols: Cols;
  versions: Versions;
  changed: boolean;
}

function cleanRemote(raw: Cols): Cols {
  const c: Cols = { ...raw };
  for (const k of ['criado', 'atualizado']) if (k in c) c[k] = iso(c[k]) ?? null;
  if (typeof c.dia === 'string') c.dia = c.dia.slice(0, 10);
  return c;
}

export function mergeRemote(table: SyncTable, local: Cols | null, localV: Versions, rawRemote: Cols, remoteRawV: unknown): Merged {
  const fields = FIELDS[table];
  const remote = cleanRemote(rawRemote);
  const remoteV = normalizeVersions(remoteRawV, fields);
  if (!local) {
    const cols: Cols = {};
    for (const f of fields) cols[f] = remote[f] ?? null;
    return { cols, versions: { ...localV, ...remoteV }, changed: true };
  }
  const cols: Cols = { ...local };
  const versions: Versions = { ...localV };
  let changed = false;
  for (const f of fields) {
    const rv = remoteV[f];
    if (!rv || time(rv) < time(localV[f])) continue;
    if (!Object.is(cols[f] ?? null, remote[f] ?? null)) { cols[f] = remote[f] ?? null; changed = true; }
    if (versions[f] !== rv) { versions[f] = rv; changed = true; }
  }
  return { cols, versions, changed };
}

export function toServerRow(table: SyncTable, id: string, cols: Cols, versions: Versions, userId: string): Cols {
  const row: Cols = { user_id: userId, versions: {} };
  if (table !== 'settings') row[KEY[table]] = id;
  const v: Versions = {};
  for (const f of FIELDS[table]) {
    row[f] = cols[f] ?? null;
    if (versions[f]) v[f] = versions[f];
  }
  row.versions = v;
  if (table === 'entries') {
    row.dia = typeof cols.dia === 'string' && cols.dia ? cols.dia : dayOf(String(cols.data ?? ''));
    row.notion_url = cols.notion_url || null;
  }
  return row;
}

export function serverRowId(table: SyncTable, row: Cols): string {
  return table === 'settings' ? PREFS_ID : String(row[KEY[table]] ?? '');
}

export function colsToPrefs(c: Cols): Prefs {
  return {
    skin: c.skin === 'minimal' || c.skin === 'neon' ? c.skin : 'journal',
    mode: c.mode === 'light' || c.mode === 'dark' ? c.mode : '',
    side: c.side === 'closed' ? 'closed' : 'open',
    tip: c.tip === 'seen' ? 'seen' : '',
  };
}
