import type { SyncState } from '../data/sync';

const changes = (n: number) => `${n} ${n === 1 ? 'alteração' : 'alterações'}`;

export function syncLabel(s: Pick<SyncState, 'status' | 'pending'>): string {
  switch (s.status) {
    case 'off': return 'Conectado';
    case 'syncing': return 'Sincronizando…';
    case 'synced': return 'Sincronizado';
    case 'pending': return `${changes(s.pending)} para enviar`;
    case 'offline': return s.pending ? `Sem conexão · ${changes(s.pending)} para enviar` : 'Sem conexão';
    case 'error': return s.pending ? `Não sincronizou · ${changes(s.pending)} para enviar, tentando de novo` : 'Não sincronizou · tentando de novo';
  }
}
