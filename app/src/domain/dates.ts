/** Datas locais no formato `YYYY-MM-DD`. Nunca usar toISOString para "hoje": ele converte para UTC. */

export const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'] as const;

export const pad = (n: number): string => String(n).padStart(2, '0');

export const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Lê `YYYY-MM-DD` (ou o início de um ISO) como data local, sem deslocamento de fuso. */
export const parseDay = (s: string): Date => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (s: string, n: number): string => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

export const today = (now: Date = new Date()): string => ymd(now);

/** Semana ISO 8601 (segunda a domingo; semana 1 contém 4 de janeiro). */
export const isoWeek = (s: string): number => {
  const d = parseDay(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - w1.getTime()) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
};

/** Início da semana no domingo, como no mini-calendário. */
export const weekStart = (s: string): string => addDays(s, -parseDay(s).getDay());

export const monthRange = (s: string): [string, string] => {
  const d = parseDay(s);
  return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
};

/** Período carregado: o mês de `sel` estendido até as bordas da semana de `sel`. */
export const loadRange = (sel: string): [string, string] => {
  const [ma, mb] = monthRange(sel);
  const wa = weekStart(sel);
  const wb = addDays(wa, 6);
  return [wa < ma ? wa : ma, wb > mb ? wb : mb];
};

/** Fuso local no formato `-03:00`. */
export const tzOffset = (d: Date = new Date()): string => {
  const o = -d.getTimezoneOffset();
  return `${o >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`;
};

export const dayOf = (data: string): string => data.slice(0, 10);
export const timeOf = (data: string): string => (data.length > 10 ? data.slice(11, 16) : '');

export const longDate = (s: string): string => {
  const d = parseDay(s);
  const wd = WEEKDAYS[d.getDay()];
  return `${wd[0].toUpperCase()}${wd.slice(1)}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
};
