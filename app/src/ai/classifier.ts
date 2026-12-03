import { WEEKDAYS, parseDay } from '../domain/dates';
import { isTipo, type Correction, type Entry, type ParsedItem } from '../domain/types';
import { classifyLocally } from './heuristic';

export interface ClassifyContext {
  today: string;
  sel: string;
  /** Entradas abertas, para comandos como "feito luz". A IA responde pelo índice nesta lista. */
  open: Pick<Entry, 'tipo' | 'texto' | 'data'>[];
  corrections: Correction[];
}

export interface ClassifyResult {
  itens: ParsedItem[];
  atualizacoes: { index: number; status: 'Feita' | 'Descartada' }[];
  resposta: string;
}

export interface Classifier {
  classify(text: string, ctx: ClassifyContext): Promise<ClassifyResult>;
}

/** Classificador sem IA. A IA entra na fase 3, pelo servidor, e cai neste quando falhar. */
export const localClassifier: Classifier = {
  async classify(text, ctx) {
    return { itens: [classifyLocally(text, ctx)], atualizacoes: [], resposta: '' };
  },
};

/** Prompt usado pela IA (o mesmo do protótipo). Fica aqui para o servidor reaproveitar na fase 3. */
export function buildPrompt(text: string, ctx: ClassifyContext): string {
  const lista = ctx.open.map((r, i) => `[${i}] ${r.tipo}: ${r.texto} (${r.data.slice(0, 10)})`).join('\n') || '(nenhuma)';
  const corr = ctx.corrections.length
    ? '- O usuário já corrigiu estas classificações; siga o mesmo critério:\n' +
      ctx.corrections.slice(0, 12).map((c) => `  ${JSON.stringify(c.texto)} → ${c.para} (não ${c.de})`).join('\n') + '\n'
    : '';
  return `Você organiza um bullet journal pessoal em português do Brasil.
Hoje é ${WEEKDAYS[parseDay(ctx.today).getDay()]}, ${ctx.today}. A página aberta é ${ctx.sel}.
Interprete a entrada do usuário e responda APENAS com JSON neste formato:
{"itens":[{"texto":"frase curta, sem palavras de data, hora ou prioridade","tipo":"Tarefa|Evento|Nota","data":"YYYY-MM-DD","hora":"HH:MM ou vazio","prioridade":true|false}],
 "atualizacoes":[{"id":0,"status":"Feita|Descartada"}],
 "resposta":"confirmação curta e amigável do que foi anotado"}
Regras:
- Tarefa: ação concreta a fazer (pagar, comprar, ligar, enviar). Evento: compromisso com dia ou hora (consulta, reunião, aniversário). Nota: ideia, observação, fato, sentimento, reflexão ou intenção sem uma ação concreta.
${corr}- Uma entrada pode conter vários itens ("comprar pão e ligar pro João" = 2 tarefas).
- Data padrão: ${ctx.sel}. Datas relativas (amanhã, sexta, dia 10) contam a partir de hoje.
- prioridade = true se disser urgente, importante, prioridade ou terminar com "!".
- Se a entrada diz que algo já existente foi feito ou cancelado ("feito luz", "cancelar dentista"), não crie item: use "atualizacoes" com o id da lista abaixo.
Entradas abertas:
${lista}
Entrada do usuário: ${JSON.stringify(text)}`;
}

/** Valida a resposta da IA: nada fora do formato chega ao banco. */
export function sanitizeResult(raw: unknown, ctx: Pick<ClassifyContext, 'sel' | 'open'>): ClassifyResult {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const itens = (Array.isArray(o.itens) ? o.itens : [])
    .map((x): ParsedItem | null => {
      const it = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
      const texto = typeof it.texto === 'string' ? it.texto.trim().slice(0, 200) : '';
      if (!texto) return null;
      return {
        texto,
        tipo: isTipo(it.tipo) ? it.tipo : 'Tarefa',
        data: typeof it.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.data) ? it.data : ctx.sel,
        hora: typeof it.hora === 'string' && /^\d{2}:\d{2}$/.test(it.hora) ? it.hora : '',
        prioridade: it.prioridade === true,
      };
    })
    .filter((x): x is ParsedItem => x !== null);
  const atualizacoes = (Array.isArray(o.atualizacoes) ? o.atualizacoes : [])
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .filter((u) => Number.isInteger(u.id) && (u.id as number) >= 0 && (u.id as number) < ctx.open.length && (u.status === 'Feita' || u.status === 'Descartada'))
    .map((u) => ({ index: u.id as number, status: u.status as 'Feita' | 'Descartada' }));
  return { itens, atualizacoes, resposta: typeof o.resposta === 'string' ? o.resposta.slice(0, 200) : '' };
}
