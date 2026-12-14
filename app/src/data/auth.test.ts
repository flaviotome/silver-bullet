import { describe, expect, it } from 'vitest';
import {
  AuthError, appUrl, authErrorKind, cleanCode, initial, isCodeComplete, normalizeEmail, parseProviders,
  PENDING_TTL, readAuthReturn, resendIn, restorePending, userFromSession,
} from './auth';
import { cloudConfig } from './supabase';

describe('normalizeEmail', () => {
  it('apara, põe em minúsculas e aceita endereços comuns', () => {
    expect(normalizeEmail('  Ana.Souza+bujo@Exemplo.com.BR ')).toBe('ana.souza+bujo@exemplo.com.br');
  });
  it('recusa o que não é e-mail', () => {
    for (const bad of ['', 'ana', 'ana@', '@x.com', 'ana@x', 'ana @x.com', 'a@b.c']) expect(normalizeEmail(bad)).toBeNull();
  });
});

describe('código do e-mail', () => {
  it('fica só com dígitos, até 10', () => {
    expect(cleanCode(' 123 456 ')).toBe('123456');
    expect(cleanCode('12-34-56-78-90-12')).toBe('1234567890');
  });
  it('completo entre 6 e 10 dígitos', () => {
    expect(isCodeComplete('12345')).toBe(false);
    expect(isCodeComplete('123456')).toBe(true);
    expect(isCodeComplete('12345678')).toBe(true);
  });
});

describe('authErrorKind', () => {
  it('traduz os códigos do Supabase', () => {
    expect(authErrorKind({ code: 'over_email_send_rate_limit', status: 429 })).toBe('rate');
    expect(authErrorKind({ status: 429 })).toBe('rate');
    expect(authErrorKind({ code: 'otp_expired', status: 403 })).toBe('code');
    expect(authErrorKind({ code: 'email_address_invalid' })).toBe('email');
    expect(authErrorKind({ code: 'provider_disabled' })).toBe('disabled');
    expect(authErrorKind({ name: 'AuthRetryableFetchError', status: 0 })).toBe('offline');
    expect(authErrorKind(new TypeError('Failed to fetch'))).toBe('offline');
    expect(authErrorKind({ status: 403, message: 'Token has expired or is invalid' })).toBe('code');
    expect(authErrorKind({ code: 'algo_novo' })).toBe('unknown');
    expect(authErrorKind(null)).toBe('unknown');
  });
  it('mantém o tipo de um AuthError e dá mensagem em português', () => {
    const e = new AuthError('rate');
    expect(authErrorKind(e)).toBe('rate');
    expect(e.message).toMatch(/tentativas/);
  });
});

describe('appUrl', () => {
  it('junta origem e subpasta com barra no fim', () => {
    expect(appUrl('https://flaviotome.github.io', '/silver-bullet/')).toBe('https://flaviotome.github.io/silver-bullet/');
    expect(appUrl('http://localhost:5173/', '/')).toBe('http://localhost:5173/');
    expect(appUrl('https://x.dev', 'app')).toBe('https://x.dev/app/');
  });
});

describe('readAuthReturn', () => {
  it('ignora endereços sem nada de login', () => {
    expect(readAuthReturn('https://a.dev/app/#mes')).toEqual({ hasCode: false, error: null, cleanUrl: null });
  });
  it('acha o código do PKCE e limpa o endereço', () => {
    expect(readAuthReturn('https://a.dev/app/?code=abc&x=1#mes')).toEqual({ hasCode: true, error: null, cleanUrl: '/app/?x=1#mes' });
  });
  it('lê o erro da volta (link vencido), na busca ou no hash', () => {
    expect(readAuthReturn('https://a.dev/?error=access_denied&error_code=otp_expired&error_description=x')).toEqual({ hasCode: false, error: 'code', cleanUrl: '/' });
    expect(readAuthReturn('https://a.dev/#error=server_error&error_description=x')).toEqual({ hasCode: false, error: 'unknown', cleanUrl: '/' });
  });
  it('fluxo implícito: token no hash', () => {
    const r = readAuthReturn('https://a.dev/#access_token=t&refresh_token=r&type=magiclink');
    expect(r.hasCode).toBe(true);
    expect(r.cleanUrl).toBe('/');
  });
});

describe('parseProviders', () => {
  it('lista só Google e Apple ligados', () => {
    expect(parseProviders({ external: { google: true, apple: false, email: true, github: true } })).toEqual(['google']);
    expect(parseProviders({ external: { google: true, apple: true } })).toEqual(['google', 'apple']);
  });
  it('tolera resposta estranha', () => {
    expect(parseProviders(null)).toEqual([]);
    expect(parseProviders({ external: 'x' })).toEqual([]);
    expect(parseProviders({ external: { google: 'true' } })).toEqual([]);
  });
});

describe('código pendente', () => {
  const now = 1_800_000_000_000;
  it('restaura o e-mail enquanto o código vale', () => {
    expect(restorePending(JSON.stringify({ email: 'A@x.com', sentAt: now - 1000 }), now)).toEqual({ email: 'a@x.com', sentAt: now - 1000 });
  });
  it('descarta vencido, do futuro, inválido ou corrompido', () => {
    expect(restorePending(JSON.stringify({ email: 'a@x.com', sentAt: now - PENDING_TTL - 1 }), now)).toBeNull();
    expect(restorePending(JSON.stringify({ email: 'a@x.com', sentAt: now + 1 }), now)).toBeNull();
    expect(restorePending(JSON.stringify({ email: 'a', sentAt: now }), now)).toBeNull();
    expect(restorePending('{', now)).toBeNull();
    expect(restorePending(null, now)).toBeNull();
  });
  it('reenviar só depois de 60 s', () => {
    expect(resendIn(now, now)).toBe(60);
    expect(resendIn(now, now + 59_001)).toBe(1);
    expect(resendIn(now, now + 60_000)).toBe(0);
    expect(resendIn(now, now + 999_999)).toBe(0);
  });
});

describe('usuário', () => {
  it('vem da sessão do Supabase', () => {
    expect(userFromSession({ id: 'u1', email: 'a@x.com', app_metadata: { provider: 'google' } })).toEqual({ id: 'u1', email: 'a@x.com', provider: 'google' });
    expect(userFromSession({ id: 'u2' })).toEqual({ id: 'u2', email: null, provider: 'email' });
    expect(userFromSession(null)).toBeNull();
  });
  it('inicial para o avatar', () => {
    expect(initial({ id: '1', email: 'flavio@x.com', provider: 'email' })).toBe('F');
    expect(initial({ id: '1', email: null, provider: 'apple' })).toBe('?');
  });
});

describe('cloudConfig', () => {
  it('liga só com URL https e chave', () => {
    expect(cloudConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co/', VITE_SUPABASE_KEY: ' sb_publishable_x ' })).toEqual({ url: 'https://abc.supabase.co', key: 'sb_publishable_x' });
    expect(cloudConfig({})).toBeNull();
    expect(cloudConfig({ VITE_SUPABASE_URL: 'http://abc.supabase.co', VITE_SUPABASE_KEY: 'k' })).toBeNull();
    expect(cloudConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_KEY: '' })).toBeNull();
  });
});
