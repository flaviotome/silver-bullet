import { describe, expect, it } from 'vitest';
import { dayStats, isLive, markFor, monthDayEntries, sortSection, weekStats } from './entries';
import type { Entry } from './types';

let n = 0;
const e = (p: Partial<Entry>): Entry => ({
  id: `e${++n}`, texto: 'x', tipo: 'Tarefa', status: 'Aberta', data: '2026-12-03', dia: '2026-12-03',
  prio: false, criado: `2026-12-03T10:00:${String(n).padStart(2, '0')}Z`, ...p,
});

describe('entradas', () => {
  it('markFor segue os símbolos do bullet journal', () => {
    expect(markFor({ tipo: 'Tarefa', status: 'Aberta' })).toBe('dot');
    expect(markFor({ tipo: 'Tarefa', status: 'Feita' })).toBe('x');
    expect(markFor({ tipo: 'Tarefa', status: 'Migrada' })).toBe('chev');
    expect(markFor({ tipo: 'Evento', status: 'Aberta' })).toBe('ring');
    expect(markFor({ tipo: 'Nota', status: 'Descartada' })).toBe('dash');
  });

  it('isLive exclui migradas e descartadas', () => {
    expect(isLive({ status: 'Aberta' })).toBe(true);
    expect(isLive({ status: 'Feita' })).toBe(true);
    expect(isLive({ status: 'Migrada' })).toBe(false);
    expect(isLive({ status: 'Descartada' })).toBe(false);
  });

  it('sortSection: eventos por hora; tarefas vivas e prioritárias primeiro', () => {
    const ev = [e({ tipo: 'Evento', data: '2026-12-03T20:00:00-03:00' }), e({ tipo: 'Evento', data: '2026-12-03T09:00:00-03:00' })];
    expect(sortSection('Evento', ev).map((x) => x.data.slice(11, 13))).toEqual(['09', '20']);
    const a = e({ texto: 'a' }), b = e({ texto: 'b', prio: true }), c = e({ texto: 'c', status: 'Descartada', prio: true });
    expect(sortSection('Tarefa', [c, a, b]).map((x) => x.texto)).toEqual(['b', 'a', 'c']);
  });

  it('dayStats conta tarefas do dia e soma as pendentes', () => {
    const list = [e({}), e({ status: 'Feita' }), e({ status: 'Migrada' }), e({ data: '2026-12-04', dia: '2026-12-04' }), e({ tipo: 'Nota' })];
    expect(dayStats(list, '2026-12-03', 2)).toEqual({ abertas: 3, feitas: 1, migradas: 1 });
  });

  it('weekStats usa a semana de domingo a sábado', () => {
    const list = [
      e({ data: '2026-11-29', dia: '2026-11-29' }), // domingo, dentro
      e({ data: '2026-12-05', dia: '2026-12-05', status: 'Feita' }), // sábado, dentro
      e({ data: '2026-12-06', dia: '2026-12-06' }), // domingo seguinte, fora
      e({ tipo: 'Evento' }), e({ tipo: 'Nota' }), e({ tipo: 'Nota', status: 'Descartada' }),
    ];
    expect(weekStats(list, '2026-12-03')).toEqual({ tarefasAbertas: 1, eventos: 1, notas: 1, feitas: 1, totalTarefas: 2 });
  });

  it('monthDayEntries põe eventos primeiro e ignora descartadas', () => {
    const list = [e({ texto: 't' }), e({ tipo: 'Evento', texto: 'ev', data: '2026-12-03T14:00:00-03:00' }), e({ texto: 'd', status: 'Descartada' })];
    expect(monthDayEntries(list, '2026-12-03').map((x) => x.texto)).toEqual(['ev', 't']);
  });
});
