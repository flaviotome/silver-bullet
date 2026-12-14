import { describe, expect, it } from 'vitest';
import { keysetFilter, remoteErrorKind } from './supabase-sync';

describe('transporte Supabase', () => {
  it('classifica erros: login vencido, linha recusada, tentar de novo', () => {
    expect(remoteErrorKind(401, 'PGRST301')).toBe('auth');
    expect(remoteErrorKind(400, '23514')).toBe('reject');
    expect(remoteErrorKind(400, '22007')).toBe('reject');
    expect(remoteErrorKind(403, '42501')).toBe('reject');
    expect(remoteErrorKind(400, 'PGRST204')).toBe('reject');
    expect(remoteErrorKind(429, undefined)).toBe('retry');
    expect(remoteErrorKind(503, undefined)).toBe('retry');
    expect(remoteErrorKind(0, undefined)).toBe('retry');
  });

  it('paginação por (updated_at, chave) com valores entre aspas', () => {
    expect(keysetFilter('id', '2026-12-14T10:00:00.123456+00:00', 'a"b')).toBe(
      'updated_at.gt."2026-12-14T10:00:00.123456+00:00",and(updated_at.eq."2026-12-14T10:00:00.123456+00:00",id.gt."a\\"b")',
    );
  });
});
