import { describe, expect, it } from 'vitest';
import { BackupError, backupFileName, buildBackup, parseBackup } from './backup';
import type { Entry } from '../domain/types';

const entry: Entry = { id: 'a', texto: 'Pagar luz', tipo: 'Tarefa', status: 'Aberta', data: '2026-12-03', dia: '2026-12-03', prio: false, criado: '2026-12-03T10:00:00Z' };

describe('backup', () => {
  it('buildBackup + parseBackup fazem ida e volta', () => {
    const b = buildBackup([entry], { a: { texto: 'Pagar luz', de: 'Nota', para: 'Tarefa', criado: 'x' } }, { skin: 'neon', mode: 'dark', side: 'open', tip: 'seen' }, new Date('2026-12-03T12:00:00Z'));
    expect(b).toMatchObject({ app: 'bullet-journal', formato: 1, origem: 'app', exportadoEm: '2026-12-03T12:00:00.000Z' });
    const p = parseBackup(JSON.stringify(b));
    expect(p.entries).toEqual([entry]);
    expect(p.corrections.a.para).toBe('Tarefa');
    expect(p.prefs).toEqual({ skin: 'neon', mode: 'dark', side: 'open', tip: 'seen' });
  });

  it('aceita o export do protótipo e uma lista solta de entradas', () => {
    const proto = { app: 'bullet-journal', formato: 1, origem: 'prototipo', entries: [entry], corrections: {}, prefs: { skin: 'journal', mode: 'light', side: 'open' } };
    expect(parseBackup(JSON.stringify(proto)).entries).toHaveLength(1);
    expect(parseBackup(JSON.stringify([entry, entry])).entries).toHaveLength(2);
  });

  it('limpa correções e preferências inválidas', () => {
    const p = parseBackup(JSON.stringify({ entries: [], corrections: { a: { texto: '', de: 'Tarefa', para: 'Nota' }, b: { texto: 'ok', de: 'X', para: 'Nota' }, c: { texto: 'Jantar', de: 'Tarefa', para: 'Evento' } }, prefs: { skin: 'tron', mode: 'azul' } }));
    expect(Object.keys(p.corrections)).toEqual(['c']);
    expect(p.prefs).toEqual({ skin: 'journal', mode: '', side: 'open', tip: '' });
  });

  it('explica o erro quando o arquivo não serve', () => {
    expect(() => parseBackup('{quebrado')).toThrow(new BackupError('Esse arquivo não é um JSON válido.'));
    expect(() => parseBackup('{"nome":"outra coisa"}')).toThrow(/não parece um backup/);
    expect(() => parseBackup('42')).toThrow(/não parece um backup/);
    expect(() => parseBackup(JSON.stringify({ formato: 2, entries: [] }))).toThrow(/versão mais nova/);
  });

  it('nome do arquivo leva a data local', () => {
    expect(backupFileName(new Date(2026, 11, 3, 23, 50))).toBe('bullet-journal-backup-2026-12-03.json');
  });
});
