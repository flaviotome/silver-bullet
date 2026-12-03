import { BackupError, backupFileName, buildBackup, parseBackup } from '../data/backup';
import { $ } from './dom';
import { loadCorrections } from './loader';
import { services, state } from './state';

const DEFAULT_NOTE = 'Um arquivo JSON com todas as entradas e correções. Importar não apaga nada: só acrescenta o que falta.';

function note(text: string, kind: '' | 'ok' | 'err' = ''): void {
  const n = $('#bkNote');
  n.textContent = text;
  n.className = `cap bk-note${kind ? ` ${kind}` : ''}`;
}

async function busy<T>(btn: HTMLElement, fn: () => Promise<T>): Promise<T | undefined> {
  if (btn.getAttribute('aria-busy') === 'true') return undefined;
  btn.setAttribute('aria-busy', 'true');
  try { return await fn(); } finally { btn.removeAttribute('aria-busy'); }
}

async function exportBackup(): Promise<void> {
  const btn = $('#bkExport');
  await busy(btn, async () => {
    try {
      const [entries, corrections] = await Promise.all([services.store.allEntries(), services.store.allCorrections()]);
      const blob = new Blob([JSON.stringify(buildBackup(entries, corrections, state.prefs), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: backupFileName() });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      note(`Backup baixado: ${entries.length} ${entries.length === 1 ? 'entrada' : 'entradas'}.`, 'ok');
    } catch {
      note('Não deu para gerar o backup. Tente de novo.', 'err');
    }
  });
}

async function importBackup(file: File): Promise<void> {
  const btn = $('#bkImportBtn');
  await busy(btn, async () => {
    try {
      note('Importando…');
      const parsed = parseBackup(await file.text());
      const added = await services.store.importMany(parsed.entries);
      for (const [id, c] of Object.entries(parsed.corrections)) await services.store.record(id, c);
      await loadCorrections();
      const skipped = parsed.entries.length - added;
      const parts = [`${added} ${added === 1 ? 'entrada importada' : 'entradas importadas'}`];
      if (skipped) parts.push(`${skipped} já ${skipped === 1 ? 'existia ou era inválida' : 'existiam ou eram inválidas'}`);
      note(`${parts.join(' · ')}.`, 'ok');
    } catch (e) {
      note(e instanceof BackupError ? e.message : 'Não deu para ler o arquivo. Tente de novo.', 'err');
    }
  });
}

export function bindBackup(): void {
  const input = $<HTMLInputElement>('#bkImport');
  $('#bkExport').onclick = () => void exportBackup();
  $('#bkImportBtn').onclick = () => { note(DEFAULT_NOTE); input.click(); };
  input.onchange = () => {
    const f = input.files?.[0];
    input.value = '';
    if (f) void importBackup(f);
  };
}
