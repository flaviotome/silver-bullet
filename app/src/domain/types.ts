/** Tipos do domínio. Espelham o modelo de dados de PLANO-APP.md (seção 3). */

export const TIPOS = ['Tarefa', 'Evento', 'Nota'] as const;
export type Tipo = (typeof TIPOS)[number];

export const STATUS = ['Aberta', 'Feita', 'Migrada', 'Agendada', 'Descartada'] as const;
export type Status = (typeof STATUS)[number];

export interface Entry {
  id: string;
  texto: string;
  tipo: Tipo;
  status: Status;
  /** `YYYY-MM-DD`, ou ISO com hora e fuso (`2026-12-04T14:00:00-03:00`). */
  data: string;
  /** `YYYY-MM-DD`, usado nas consultas por período. */
  dia: string;
  prio: boolean;
  criado: string;
  atualizado?: string;
  notionUrl?: string;
}

/** Uma entrada interpretada a partir do chat, antes de virar `Entry`. */
export interface ParsedItem {
  texto: string;
  tipo: Tipo;
  data: string;
  hora: string;
  prioridade: boolean;
}

export interface Correction {
  texto: string;
  de: Tipo;
  para: Tipo;
  criado: string;
}

export type Skin = 'journal' | 'minimal' | 'neon';
export type Mode = '' | 'light' | 'dark';

export interface Prefs {
  skin: Skin;
  mode: Mode;
  side: 'open' | 'closed';
  tip: '' | 'seen';
}

export const isTipo = (v: unknown): v is Tipo => TIPOS.includes(v as Tipo);
export const isStatus = (v: unknown): v is Status => STATUS.includes(v as Status);
