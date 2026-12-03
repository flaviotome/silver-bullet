import { parseForSection } from '../ai/heuristic';
import { parseDay, tzOffset } from '../domain/dates';
import { KIND, PLURAL } from '../domain/entries';
import type { Entry, ParsedItem, Status, Tipo } from '../domain/types';
import { $ } from './dom';
import { load } from './loader';
import { fx, requestRender, services, state, ui } from './state';
import { markTipSeen } from './tip';
import { say } from './toast';

const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

async function createFrom(it: ParsedItem): Promise<void> {
  const data = it.hora ? `${it.data}T${it.hora}:00${tzOffset()}` : it.data;
  const id = crypto.randomUUID();
  fx.freshAt.set(id, performance.now());
  await services.store.create({
    id, texto: it.texto, tipo: it.tipo, status: 'Aberta', data, dia: data.slice(0, 10),
    prio: it.prioridade, criado: new Date().toISOString(),
  });
}

export async function setStatus(r: Entry, s: Status): Promise<void> {
  const old = r.status;
  r.status = s;
  fx.popAt.set(r.id, performance.now());
  requestRender();
  try {
    await services.store.update(r.id, { status: s });
    say(s === 'Feita' ? 'Feita.' : s === 'Descartada' ? 'Descartada. Toque no símbolo para reabrir.' : 'Reaberta.', 'note');
  } catch {
    r.status = old;
    requestRender();
    say('Não deu para salvar. Tente de novo.', 'err');
  }
}

export async function migrate(r: Entry, alvo: string): Promise<void> {
  const old = r.status;
  r.status = 'Migrada';
  fx.popAt.set(r.id, performance.now());
  requestRender();
  try {
    await services.store.update(r.id, { status: 'Migrada' });
    await createFrom({ texto: r.texto, tipo: r.tipo, data: alvo, hora: '', prioridade: r.prio });
    const d = parseDay(alvo);
    say(`Migrada para ${alvo === state.today ? 'hoje' : `${d.getDate()}/${d.getMonth() + 1}`}.`, 'task');
  } catch {
    r.status = old;
    requestRender();
    say('Não deu para migrar. Tente de novo.', 'err');
  }
}

export async function reclassify(r: Entry, tipo: Tipo, undo = false): Promise<void> {
  if (tipo === r.tipo) return;
  const old = r.tipo;
  r.tipo = tipo;
  fx.freshAt.set(r.id, performance.now());
  ui.needRender = false;
  requestRender();
  try {
    await services.store.update(r.id, { tipo });
    if (undo) {
      await services.store.forget(r.id);
      say(`De volta em ${PLURAL[tipo]}.`, KIND[tipo]);
    } else {
      const c = { texto: r.texto.slice(0, 120), de: old, para: tipo, criado: new Date().toISOString() };
      state.corrections = [c, ...state.corrections.filter((x) => x.texto !== c.texto)].slice(0, 15);
      await services.store.record(r.id, c);
      say(`Movida para ${PLURAL[tipo]}.`, KIND[tipo], { label: 'Desfazer', fn: () => void reclassify(r, old, true) });
    }
    markTipSeen();
  } catch {
    r.tipo = old;
    requestRender();
    say('Não deu para reclassificar. Tente de novo.', 'err');
  }
}

/** Entrada digitada direto numa seção: o tipo é o da seção. Avisa se a data caiu em outro dia. */
export async function addToSection(tipo: Tipo, text: string): Promise<boolean> {
  const it = parseForSection(text, tipo, { today: state.today, sel: state.sel });
  if (!it.texto) return false;
  try {
    await createFrom(it);
    if (it.data !== state.sel) {
      const d = parseDay(it.data);
      say(`Anotado para ${it.data === state.today ? 'hoje' : `${d.getDate()}/${d.getMonth() + 1}`}.`, KIND[tipo]);
    }
    return true;
  } catch {
    say('Não deu para salvar. Tente de novo.', 'err');
    return false;
  }
}

/** Entrada rápida: classifica, aplica comandos ("feito X") e cria as entradas. */
export async function submit(ev: SubmitEvent): Promise<void> {
  ev.preventDefault();
  const inp = $<HTMLInputElement>('#in');
  const text = inp.value.trim();
  if (!text) { say('Escreva algo para anotar.', 'err'); inp.focus(); return; }
  if (state.busy) return;
  state.busy = true;
  const go = $('#go');
  go.setAttribute('aria-busy', 'true');
  say('Anotando…', 'muted');
  try {
    const open = [...state.rows, ...state.pend].filter((r) => r.status === 'Aberta').slice(0, 60);
    const out = await services.classifier.classify(text, { today: state.today, sel: state.sel, open, corrections: state.corrections });
    const feitos: string[] = [];
    for (const u of out.atualizacoes) {
      const r = open[u.index];
      await services.store.update(r.id, { status: u.status });
      feitos.push(r.texto);
    }
    let ult = state.sel;
    let lastTipo: Tipo = 'Tarefa';
    for (const it of out.itens) {
      await createFrom(it);
      ult = it.data;
      lastTipo = it.tipo;
    }
    inp.value = '';
    const n = out.itens.length;
    say(
      out.resposta || (feitos.length ? `Atualizado: ${feitos.join(', ')}` : n ? `Anotado como ${lastTipo.toLowerCase()}.` : 'Nada para anotar.'),
      KIND[lastTipo],
    );
    if (state.view === 'dia' && n === 1 && ult !== state.sel) state.sel = ult;
    load();
  } catch (e) {
    say(`Não deu para anotar agora. ${errMsg(e, 'Tente de novo.')}`, 'err');
  } finally {
    state.busy = false;
    go.removeAttribute('aria-busy');
  }
}
