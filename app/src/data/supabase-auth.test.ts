import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError } from './auth';

type Listener = (event: string, session: { user: unknown } | null) => void;

const fake = vi.hoisted(() => {
  const state = { session: null as { user: unknown } | null, listeners: [] as Listener[] };
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: state.session }, error: null })),
    onAuthStateChange: vi.fn((fn: Listener) => { state.listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; }),
    signInWithOtp: vi.fn(async (_: unknown) => ({ data: {}, error: null as unknown })),
    verifyOtp: vi.fn(async (_: unknown) => ({ data: { user: { id: 'u1', email: 'a@x.com', app_metadata: { provider: 'email' } }, session: {} }, error: null as unknown })),
    signInWithOAuth: vi.fn(async (_: unknown) => ({ data: {}, error: null as unknown })),
    signOut: vi.fn(async (_: unknown) => ({ error: null })),
  };
  return { state, auth };
});

vi.mock('./supabase', () => ({ supabase: async () => ({ auth: fake.auth }) }));

const { createSupabaseAuth } = await import('./supabase-auth');

const cfg = { url: 'https://abc.supabase.co', key: 'k' };
const memKv = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('createSupabaseAuth', () => {
  beforeEach(() => {
    fake.state.session = null;
    fake.state.listeners = [];
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('começa com a sessão salva e avisa mudanças', async () => {
    fake.state.session = { user: { id: 'u9', email: 'z@x.com', app_metadata: { provider: 'google' } } };
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    const seen: unknown[] = [];
    auth.subscribe((u) => seen.push(u?.id ?? null));
    expect(await auth.ready()).toEqual({ id: 'u9', email: 'z@x.com', provider: 'google' });
    fake.state.listeners[0]('SIGNED_OUT', null);
    expect(auth.current()).toBeNull();
    expect(seen).toEqual(['u9', null]);
  });

  it('envia o código com o endereço de volta e e-mail normalizado', async () => {
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    await auth.sendCode(' Ana@X.com ');
    expect(fake.auth.signInWithOtp).toHaveBeenCalledWith({ email: 'ana@x.com', options: { emailRedirectTo: 'https://app/', shouldCreateUser: true } });
  });

  it('recusa e-mail inválido sem chamar o servidor', async () => {
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    await expect(auth.sendCode('ana')).rejects.toMatchObject({ kind: 'email' });
    expect(fake.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('traduz erro do servidor', async () => {
    fake.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: { code: 'over_email_send_rate_limit', status: 429 } });
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    const err = await auth.sendCode('a@x.com').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).kind).toBe('rate');
  });

  it('sem rede, nem tenta', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    await expect(auth.sendCode('a@x.com')).rejects.toMatchObject({ kind: 'offline' });
    expect(fake.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('confere o código e entra', async () => {
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    const seen: unknown[] = [];
    auth.subscribe((u) => seen.push(u?.email ?? null));
    expect(await auth.verifyCode('A@x.com', '123456')).toEqual({ id: 'u1', email: 'a@x.com', provider: 'email' });
    expect(fake.auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@x.com', token: '123456', type: 'email' });
    expect(seen).toEqual(['a@x.com']);
  });

  it('código errado vira erro de código', async () => {
    fake.auth.verifyOtp.mockResolvedValueOnce({ data: { user: null, session: null } as never, error: { code: 'otp_expired', status: 403 } });
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    await expect(auth.verifyCode('a@x.com', '000000')).rejects.toMatchObject({ kind: 'code' });
    expect(auth.current()).toBeNull();
  });

  it('Google e Apple voltam para o app', async () => {
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    await auth.signInWith('google');
    expect(fake.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: 'https://app/' } });
  });

  it('sair é só neste aparelho', async () => {
    fake.state.session = { user: { id: 'u1', email: 'a@x.com' } };
    const auth = createSupabaseAuth(cfg, 'https://app/', memKv());
    await auth.ready();
    await auth.signOut();
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(auth.current()).toBeNull();
  });

  it('provedores: lê do servidor, guarda e usa o guardado sem rede', async () => {
    const kv = memKv();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ external: { google: true, apple: false, email: true } })));
    vi.stubGlobal('fetch', fetchMock);
    const auth = createSupabaseAuth(cfg, 'https://app/', kv);
    expect(await auth.providers()).toEqual(['google']);
    expect(fetchMock).toHaveBeenCalledWith('https://abc.supabase.co/auth/v1/settings', { headers: { apikey: 'k' } });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await auth.providers()).toEqual(['google']);
  });
});
