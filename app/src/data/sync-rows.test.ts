import { describe, expect, it } from 'vitest';
import type { Entry } from '../domain/types';
import {
  changedFields, colsToCorrection, colsToEntry, colsToPrefs, entryToCols, FIELDS, mergeRemote, normalizeVersions,
  serverRowId, stamp, toServerRow,
} from './sync-rows';

const T1 = '2026-12-14T10:00:00.000Z';
const T2 = '2026-12-14T11:00:00.000Z';
const e: Entry = { id: 'a', texto: 'Pagar luz', tipo: 'Tarefa', status: 'Aberta', data: '2026-12-14T14:00:00-03:00', dia: '2026-12-14', prio: true, criado: T1, notionUrl: 'https://n' };

describe('linhas do sync', () => {
  it('entrada ida e volta pelas colunas do servidor', () => {
    const cols = entryToCols(e);
    expect(cols).toMatchObject({ notion_url: 'https://n', deleted: false, atualizado: null });
    expect(colsToEntry('a', cols)).toEqual(e);
  });

  it('colunas do servidor viram entrada limpa (datas em ISO, dia sem hora)', () => {
    const got = colsToEntry('x', { texto: 'Oi', tipo: 'Nota', status: '???', data: '2026-12-14', dia: '2026-12-14', prio: null, criado: '2026-12-14 10:00:00+00', atualizado: null, notion_url: null });
    expect(got).toEqual({ id: 'x', texto: 'Oi', tipo: 'Nota', status: 'Aberta', data: '2026-12-14', dia: '2026-12-14', prio: false, criado: '2026-12-14T10:00:00.000Z' });
    expect(colsToEntry('x', { tipo: 'Outro', data: '2026-12-14' })).toBeNull();
  });

  it('preferências e correções', () => {
    expect(colsToPrefs({ skin: 'neon', mode: 'dark', side: 'closed', tip: 'x' })).toEqual({ skin: 'neon', mode: 'dark', side: 'closed', tip: '' });
    expect(colsToCorrection({ texto: 't', de: 'Nota', para: 'Tarefa', criado: T1 })).toEqual({ texto: 't', de: 'Nota', para: 'Tarefa', criado: T1 });
    expect(colsToCorrection({ de: 'Nota', para: 'x' })).toBeNull();
  });

  it('só os campos que mudaram ganham versão nova', () => {
    const before = entryToCols(e);
    expect(changedFields(before, { ...before, status: 'Feita', atualizado: T2 }, FIELDS.entries)).toEqual(['status', 'atualizado']);
    expect(changedFields(null, before, ['texto', 'tipo'])).toEqual(['texto', 'tipo']);
    expect(stamp({ texto: T1 }, ['status'], T2)).toEqual({ texto: T1, status: T2 });
  });

  it('linha para o servidor: chave, dono, só versões conhecidas', () => {
    const row = toServerRow('entries', 'a', { ...entryToCols(e), notion_url: '' }, { texto: T1, bogus: T1 }, 'u1');
    expect(row).toMatchObject({ user_id: 'u1', id: 'a', dia: '2026-12-14', notion_url: null, versions: { texto: T1 } });
    expect(toServerRow('settings', 'ui', { skin: 'neon', mode: '', side: 'open', tip: '' }, {}, 'u1')).toEqual({ user_id: 'u1', skin: 'neon', mode: '', side: 'open', tip: '', versions: {} });
    expect(toServerRow('corrections', 'a', { texto: 't', de: 'Nota', para: 'Tarefa', criado: T1, deleted: false }, {}, 'u1')).toMatchObject({ entry_id: 'a' });
    expect(serverRowId('settings', { user_id: 'u1' })).toBe('ui');
    expect(serverRowId('corrections', { entry_id: 'z' })).toBe('z');
  });

  it('versões do servidor viram ISO; lixo é descartado', () => {
    expect(normalizeVersions({ texto: '2026-12-14T10:00:00+00:00', status: 'x', outro: T1 }, ['texto', 'status'])).toEqual({ texto: T1 });
    expect(normalizeVersions(null, ['texto'])).toEqual({});
  });
});

describe('mergeRemote', () => {
  const local = entryToCols(e);

  it('linha nova: aceita tudo', () => {
    const m = mergeRemote('entries', null, {}, { ...local, criado: '2026-12-14T10:00:00+00:00' }, { texto: T1 });
    expect(m.changed).toBe(true);
    expect(m.cols.criado).toBe(T1);
  });

  it('campo do servidor mais novo vence; o mais velho não', () => {
    const m = mergeRemote('entries', local, { texto: T1, status: T2 }, { ...local, texto: 'Novo', status: 'Feita' }, { texto: T2, status: T1 });
    expect(m.cols).toMatchObject({ texto: 'Novo', status: 'Aberta' });
    expect(m.versions).toMatchObject({ texto: T2, status: T2 });
    expect(m.changed).toBe(true);
  });

  it('empate fica com o servidor (ele mantém o que tinha), sem mudança se igual', () => {
    expect(mergeRemote('entries', local, { texto: T1 }, { ...local, texto: 'Servidor' }, { texto: T1 }).cols.texto).toBe('Servidor');
    expect(mergeRemote('entries', local, { texto: T1 }, local, { texto: '2026-12-14T10:00:00+00:00' }).changed).toBe(false);
  });

  it('campo sem versão no servidor não muda nada', () => {
    expect(mergeRemote('entries', local, {}, { ...local, texto: 'X' }, {}).changed).toBe(false);
  });
});
