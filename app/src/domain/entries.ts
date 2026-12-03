import { addDays, dayOf, timeOf, weekStart } from './dates';
import type { Entry, Tipo } from './types';

/** Símbolo do bullet journal para cada entrada. */
export type Mark = 'dot' | 'x' | 'chev' | 'ring' | 'dash';

export const CLS: Record<Tipo, 't' | 'e' | 'n'> = { Tarefa: 't', Evento: 'e', Nota: 'n' };
export const PLURAL: Record<Tipo, string> = { Tarefa: 'Tarefas', Evento: 'Eventos', Nota: 'Notas' };
export const KIND: Record<Tipo, 'task' | 'event' | 'note'> = { Tarefa: 'task', Evento: 'event', Nota: 'note' };

/** Entradas "vivas" contam nos totais; migradas e descartadas, não. */
export const isLive = (e: Pick<Entry, 'status'>): boolean => e.status !== 'Descartada' && e.status !== 'Migrada';

export function markFor(e: Pick<Entry, 'tipo' | 'status'>): Mark {
  if (e.tipo === 'Tarefa') return e.status === 'Feita' ? 'x' : e.status === 'Migrada' ? 'chev' : 'dot';
  return e.tipo === 'Evento' ? 'ring' : 'dash';
}

/** Ordem dentro de uma seção do dia: eventos por hora; o resto vivas primeiro, prioridade, depois criação. */
export function sortSection(tipo: Tipo, items: Entry[]): Entry[] {
  const list = [...items];
  if (tipo === 'Evento') return list.sort((a, b) => timeOf(a.data).localeCompare(timeOf(b.data)));
  return list.sort(
    (a, b) => Number(isLive(b)) - Number(isLive(a)) || Number(b.prio) - Number(a.prio) || a.criado.localeCompare(b.criado),
  );
}

export interface DayStats { abertas: number; feitas: number; migradas: number }

export function dayStats(entries: Entry[], day: string, pendingCount = 0): DayStats {
  const tasks = entries.filter((e) => dayOf(e.data) === day && e.tipo === 'Tarefa');
  return {
    abertas: tasks.filter((e) => e.status === 'Aberta').length + pendingCount,
    feitas: tasks.filter((e) => e.status === 'Feita').length,
    migradas: tasks.filter((e) => e.status === 'Migrada').length,
  };
}

export interface WeekStats { tarefasAbertas: number; eventos: number; notas: number; feitas: number; totalTarefas: number }

export function weekStats(entries: Entry[], sel: string): WeekStats {
  const a = weekStart(sel);
  const b = addDays(a, 6);
  const wk = entries.filter((e) => dayOf(e.data) >= a && dayOf(e.data) <= b);
  const tk = wk.filter((e) => e.tipo === 'Tarefa' && (e.status === 'Aberta' || e.status === 'Feita'));
  const feitas = tk.filter((e) => e.status === 'Feita').length;
  return {
    tarefasAbertas: tk.length - feitas,
    eventos: wk.filter((e) => e.tipo === 'Evento' && isLive(e)).length,
    notas: wk.filter((e) => e.tipo === 'Nota' && isLive(e)).length,
    feitas,
    totalTarefas: tk.length,
  };
}

/** Entradas vivas de um dia para a visão Mês: eventos primeiro, por hora. */
export function monthDayEntries(entries: Entry[], day: string): Entry[] {
  return entries
    .filter((e) => dayOf(e.data) === day && isLive(e))
    .sort((x, y) => (x.tipo === 'Evento' ? 0 : 1) - (y.tipo === 'Evento' ? 0 : 1) || timeOf(x.data).localeCompare(timeOf(y.data)));
}
