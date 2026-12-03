import { describe, expect, it } from 'vitest';
import { buildPrompt, localClassifier, sanitizeResult } from './classifier';

const ctx = { today: '2026-12-03', sel: '2026-12-03', open: [{ tipo: 'Tarefa' as const, texto: 'Pagar luz', data: '2026-12-03' }], corrections: [] };

describe('classificador', () => {
  it('localClassifier devolve um item pela heurística', async () => {
    const r = await localClassifier.classify('Dentista 14h', ctx);
    expect(r.itens).toEqual([{ texto: 'Dentista', tipo: 'Evento', data: '2026-12-03', hora: '14:00', prioridade: false }]);
    expect(r.atualizacoes).toEqual([]);
  });

  it('buildPrompt inclui dia da semana, entradas abertas e correções', () => {
    const p = buildPrompt('feito luz', { ...ctx, corrections: [{ texto: 'Parar de tomar refrigerante', de: 'Tarefa', para: 'Nota', criado: '' }] });
    expect(p).toContain('Hoje é quinta, 2026-12-03');
    expect(p).toContain('[0] Tarefa: Pagar luz (2026-12-03)');
    expect(p).toContain('"Parar de tomar refrigerante" → Nota (não Tarefa)');
    expect(p).toContain('Entrada do usuário: "feito luz"');
  });

  it('sanitizeResult descarta lixo e corrige campos inválidos', () => {
    const r = sanitizeResult({
      itens: [
        { texto: '  Comprar pão ', tipo: 'Lembrete', data: 'amanhã', hora: '9h', prioridade: 'sim' },
        { texto: '' },
        null,
        { texto: 'Reunião', tipo: 'Evento', data: '2026-12-05', hora: '09:30', prioridade: true },
      ],
      atualizacoes: [{ id: 0, status: 'Feita' }, { id: 5, status: 'Feita' }, { id: 0, status: 'Apagar' }],
      resposta: 42,
    }, ctx);
    expect(r.itens).toEqual([
      { texto: 'Comprar pão', tipo: 'Tarefa', data: '2026-12-03', hora: '', prioridade: false },
      { texto: 'Reunião', tipo: 'Evento', data: '2026-12-05', hora: '09:30', prioridade: true },
    ]);
    expect(r.atualizacoes).toEqual([{ index: 0, status: 'Feita' }]);
    expect(r.resposta).toBe('');
  });

  it('sanitizeResult aceita respostas vazias ou malformadas', () => {
    expect(sanitizeResult(null, ctx)).toEqual({ itens: [], atualizacoes: [], resposta: '' });
    expect(sanitizeResult('texto solto', ctx)).toEqual({ itens: [], atualizacoes: [], resposta: '' });
  });
});
