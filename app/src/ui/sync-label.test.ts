import { describe, expect, it } from 'vitest';
import { syncLabel } from './sync-label';

describe('syncLabel', () => {
  it('texto curto para cada estado', () => {
    expect(syncLabel({ status: 'synced', pending: 0 })).toBe('Sincronizado');
    expect(syncLabel({ status: 'syncing', pending: 3 })).toBe('Sincronizando…');
    expect(syncLabel({ status: 'pending', pending: 1 })).toBe('1 alteração para enviar');
    expect(syncLabel({ status: 'offline', pending: 2 })).toBe('Sem conexão · 2 alterações para enviar');
    expect(syncLabel({ status: 'offline', pending: 0 })).toBe('Sem conexão');
    expect(syncLabel({ status: 'error', pending: 0 })).toBe('Não sincronizou · tentando de novo');
    expect(syncLabel({ status: 'off', pending: 0 })).toBe('Conectado');
  });
});
