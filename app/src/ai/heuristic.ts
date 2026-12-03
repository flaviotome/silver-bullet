import { addDays, pad } from '../domain/dates';
import type { ParsedItem, Tipo } from '../domain/types';

/**
 * Classificação local, sem IA. Usada quando a IA não está disponível (offline, sem cota).
 * Portada do protótipo, com duas correções: "amanhã" (com til) agora é reconhecido, e
 * "Jantar às 20h" vira "Jantar" (antes sobrava "às"). Motivo: o limite de palavra do JS
 * não trata letras acentuadas como letra, então usamos limites Unicode (\p{L}) nas palavras em português.
 */
export function classifyLocally(text: string, ctx: { today: string; sel: string }): ParsedItem {
  const s = text.toLowerCase();
  let data = ctx.sel;
  let hora = '';
  if (/(?<!\p{L})amanh[ãa](?!\p{L})/u.test(s)) data = addDays(ctx.today, 1);
  const h = s.match(/\b(\d{1,2})(?:h|:)(\d{2})?\b/);
  if (h) hora = `${pad(Number(h[1]))}:${h[2] ?? '00'}`;
  const prioridade = /\b(urgente|importante)\b|!$/.test(s);
  const tipo: Tipo = /^(ideia|nota|obs)\b/.test(s)
    ? 'Nota'
    : h || /reuni|consulta|dentista|anivers|jantar|almoço/.test(s)
      ? 'Evento'
      : 'Tarefa';
  const texto = text
    .replace(/(?<!\p{L})(amanh[ãa]|urgente|importante)(?!\p{L})/giu, '')
    .replace(/(^|\s)(?:[àa]s\s+)?\d{1,2}(?:h|:)(?:\d{2})?(?=$|\s|[.,;!?])/gi, '$1')
    .replace(/!$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { texto, tipo, data, hora, prioridade };
}
