import { describe, expect, it } from 'vitest';
import { classifyLocally, parseForSection } from './heuristic';

const ctx = { today: '2026-12-03', sel: '2026-12-03' };

describe('classifyLocally', () => {
  it('tarefa simples fica na data da página aberta', () => {
    expect(classifyLocally('Pagar conta de luz', ctx)).toEqual({
      texto: 'Pagar conta de luz', tipo: 'Tarefa', data: '2026-12-03', hora: '', prioridade: false,
    });
  });

  it('"urgente" e "!" marcam prioridade e saem do texto', () => {
    expect(classifyLocally('Renovar CNH urgente', ctx)).toMatchObject({ texto: 'Renovar CNH', prioridade: true });
    expect(classifyLocally('Ligar para o banco!', ctx)).toMatchObject({ texto: 'Ligar para o banco', prioridade: true });
  });

  it('hora vira evento e sai do texto', () => {
    expect(classifyLocally('Dentista 14h', ctx)).toMatchObject({ texto: 'Dentista', tipo: 'Evento', hora: '14:00' });
    expect(classifyLocally('Jantar às 20h', ctx)).toMatchObject({ texto: 'Jantar', tipo: 'Evento', hora: '20:00' });
    expect(classifyLocally('Reunião 9:30 com o time', ctx)).toMatchObject({ texto: 'Reunião com o time', hora: '09:30' });
  });

  it('"amanhã" usa o dia seguinte a hoje, mesmo com outra página aberta', () => {
    expect(classifyLocally('Comprar pão amanhã', { today: '2026-12-31', sel: '2026-12-10' }))
      .toMatchObject({ texto: 'Comprar pão', data: '2027-01-01' });
  });

  it('prefixos de nota viram nota', () => {
    expect(classifyLocally('Ideia: app de receitas', ctx).tipo).toBe('Nota');
    expect(classifyLocally('obs o síndico passou aqui', ctx).tipo).toBe('Nota');
  });

  it('palavras de compromisso viram evento mesmo sem hora', () => {
    expect(classifyLocally('Consulta com a nutricionista', ctx).tipo).toBe('Evento');
  });
});

describe('parseForSection', () => {
  it('usa o tipo da seção, mesmo quando a heurística diria outro', () => {
    expect(parseForSection('Dentista', 'Nota', ctx)).toMatchObject({ tipo: 'Nota', texto: 'Dentista' });
    expect(parseForSection('Ideia: app', 'Tarefa', ctx)).toMatchObject({ tipo: 'Tarefa', texto: 'Ideia: app' });
  });

  it('evento extrai a hora do texto', () => {
    expect(parseForSection('Reunião 9:30', 'Evento', ctx)).toMatchObject({ tipo: 'Evento', texto: 'Reunião', hora: '09:30' });
  });

  it('tarefa e nota mantêm a hora no texto e não viram horário', () => {
    expect(parseForSection('Ligar às 14h', 'Tarefa', ctx)).toMatchObject({ texto: 'Ligar às 14h', hora: '' });
  });

  it('data e prioridade continuam sendo lidas', () => {
    expect(parseForSection('Pagar luz amanhã urgente', 'Tarefa', ctx)).toMatchObject({ texto: 'Pagar luz', data: '2026-12-04', prioridade: true });
  });
});
