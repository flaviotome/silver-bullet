import { describe, expect, it } from 'vitest';
import type { Entry } from '../domain/types';
import type { AppStore } from './repo';

/**
 * Bateria de testes que TODA implementação de armazenamento precisa passar.
 * As assinaturas podem avisar de forma síncrona (localStorage) ou assíncrona (IndexedDB),
 * por isso os testes esperam o valor com `until`.
 */
export function storeContract(name: string, make: () => Promise<AppStore>): void {
  const base = { texto: 'Pagar luz', tipo: 'Tarefa' as const, status: 'Aberta' as const, data: '2026-12-03', dia: '', prio: false, criado: '2026-12-03T10:00:00Z' };

  /** Assina e devolve uma função que espera o último valor satisfazer `ok` (até 2 s). */
  function watcher(sub: (cb: (e: Entry[]) => void) => () => void) {
    let last: Entry[] | null = null;
    let calls = 0;
    const stop = sub((e) => { last = e; calls++; });
    const until = async (ok: (e: Entry[]) => boolean): Promise<Entry[]> => {
      const t0 = Date.now();
      while (Date.now() - t0 < 2000) {
        if (last && ok(last)) return last;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`Tempo esgotado. Último valor: ${JSON.stringify(last)}`);
    };
    return { until, stop, calls: () => calls };
  }

  describe(`${name}: contrato de armazenamento`, () => {
    it('create preenche id e dia e avisa quem assina o período', async () => {
      const s = await make();
      const w = watcher((cb) => s.watchRange('2026-12-01', '2026-12-31', cb));
      const e = await s.create({ ...base, data: '2026-12-04T14:00:00-03:00' });
      expect(e.id).toBeTruthy();
      expect(e.dia).toBe('2026-12-04');
      const got = await w.until((x) => x.length === 1);
      expect(got[0]).toMatchObject({ id: e.id, texto: 'Pagar luz', dia: '2026-12-04' });
      w.stop();
    });

    it('respeita o id informado', async () => {
      const s = await make();
      const e = await s.create({ ...base, id: 'fixo-1' });
      expect(e.id).toBe('fixo-1');
    });

    it('watchRange inclui as bordas e ignora o que está fora', async () => {
      const s = await make();
      for (const d of ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01']) await s.create({ ...base, data: d, texto: d });
      const w = watcher((cb) => s.watchRange('2026-12-01', '2026-12-31', cb));
      const got = await w.until((x) => x.length > 0);
      expect(got.map((x) => x.texto).sort()).toEqual(['2026-12-01', '2026-12-31']);
      w.stop();
    });

    it('watchPending traz só tarefas abertas de dias anteriores', async () => {
      const s = await make();
      await s.create({ ...base, data: '2026-12-01', texto: 'antiga' });
      await s.create({ ...base, data: '2026-12-01', status: 'Feita', texto: 'feita' });
      await s.create({ ...base, data: '2026-12-01', tipo: 'Nota', texto: 'nota' });
      await s.create({ ...base, data: '2026-12-03', texto: 'hoje' });
      const w = watcher((cb) => s.watchPending('2026-12-03', cb));
      const got = await w.until((x) => x.length > 0);
      expect(got.map((x) => x.texto)).toEqual(['antiga']);
      w.stop();
    });

    it('update muda campos, recalcula o dia e avisa; erro se não existe', async () => {
      const s = await make();
      const e = await s.create({ ...base });
      const w = watcher((cb) => s.watchRange('2026-12-10', '2026-12-10', cb));
      await s.update(e.id, { data: '2026-12-10', status: 'Feita', tipo: 'Nota' });
      const got = await w.until((x) => x.length === 1);
      expect(got[0]).toMatchObject({ dia: '2026-12-10', status: 'Feita', tipo: 'Nota' });
      expect(got[0].atualizado).toBeTruthy();
      await expect(s.update('nao-existe', { status: 'Feita' })).rejects.toThrow();
      w.stop();
    });

    it('remove apaga e avisa', async () => {
      const s = await make();
      const e = await s.create({ ...base });
      const w = watcher((cb) => s.watchRange('2026-12-01', '2026-12-31', cb));
      await w.until((x) => x.length === 1);
      await s.remove(e.id);
      await w.until((x) => x.length === 0);
      w.stop();
    });

    it('depois de cancelar, a assinatura não recebe mais nada', async () => {
      const s = await make();
      const w = watcher((cb) => s.watchRange('2026-12-01', '2026-12-31', cb));
      await w.until(() => true);
      w.stop();
      const before = w.calls();
      await s.create({ ...base });
      await new Promise((r) => setTimeout(r, 80));
      expect(w.calls()).toBe(before);
    });

    it('preferências: salva, lê e oferece leitura síncrona', async () => {
      const s = await make();
      expect(await s.load()).toBeNull();
      const p = { skin: 'neon' as const, mode: 'dark' as const, side: 'closed' as const, tip: 'seen' as const };
      await s.save(p);
      expect(await s.load()).toEqual(p);
      expect(s.peekPrefs()).toEqual(p);
    });

    it('correções: registra, lista da mais recente e esquece', async () => {
      const s = await make();
      await s.record('a', { texto: 'Parar de tomar refrigerante', de: 'Tarefa', para: 'Nota', criado: '2026-12-03T10:00:00Z' });
      await s.record('b', { texto: 'Jantar', de: 'Tarefa', para: 'Evento', criado: '2026-12-03T11:00:00Z' });
      expect((await s.recent(5)).map((c) => c.texto)).toEqual(['Jantar', 'Parar de tomar refrigerante']);
      expect((await s.recent(1)).map((c) => c.texto)).toEqual(['Jantar']);
      await s.forget('b');
      expect((await s.recent(5)).map((c) => c.texto)).toEqual(['Parar de tomar refrigerante']);
    });

    it('allEntries e allCorrections devolvem tudo, para o backup', async () => {
      const s = await make();
      await s.create({ ...base, data: '2026-12-01', texto: 'a' });
      await s.create({ ...base, data: '2027-03-01', texto: 'b' });
      await s.record('x', { texto: 'a', de: 'Tarefa', para: 'Nota', criado: '2026-12-03T10:00:00Z' });
      expect((await s.allEntries()).map((e) => e.texto).sort()).toEqual(['a', 'b']);
      expect(await s.allCorrections()).toEqual({ x: { texto: 'a', de: 'Tarefa', para: 'Nota', criado: '2026-12-03T10:00:00Z' } });
    });

    it('importMany normaliza, ignora inválidos e não duplica', async () => {
      const s = await make();
      const raw = [
        { id: 'n-1', texto: 'Do protótipo', tipo: 'Tarefa', status: 'Aberta', data: '2026-12-03', prio: false, criado: '2026-12-03T13:36:59Z' },
        { id: 'n-2', texto: '', data: '2026-12-03' },
        { texto: 'sem id', data: '2026-12-03' },
      ];
      expect(await s.importMany(raw)).toBe(1);
      expect(await s.importMany(raw)).toBe(0);
      const w = watcher((cb) => s.watchRange('2026-12-03', '2026-12-03', cb));
      const got = await w.until((x) => x.length === 1);
      expect(got[0]).toMatchObject({ id: 'n-1', dia: '2026-12-03' });
      w.stop();
    });
  });
}
