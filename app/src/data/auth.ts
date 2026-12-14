export type SocialProvider = 'google' | 'apple';

export interface AuthUser {
  id: string;
  email: string | null;
  provider: string;
}

export interface AuthService {
  ready(): Promise<AuthUser | null>;
  current(): AuthUser | null;
  subscribe(fn: (user: AuthUser | null) => void): () => void;
  providers(): Promise<SocialProvider[]>;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<AuthUser>;
  signInWith(provider: SocialProvider): Promise<void>;
  signOut(): Promise<void>;
}

export type AuthErrorKind = 'offline' | 'rate' | 'code' | 'email' | 'disabled' | 'unknown';

const MESSAGES: Record<AuthErrorKind, string> = {
  offline: 'Sem conexão. Para entrar, conecte-se à internet.',
  rate: 'Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo.',
  code: 'Código errado ou vencido. Confira o e-mail ou peça outro.',
  email: 'Esse e-mail não parece válido.',
  disabled: 'Esse jeito de entrar não está ligado.',
  unknown: 'Não deu para entrar agora. Tente de novo.',
};

export class AuthError extends Error {
  readonly kind: AuthErrorKind;
  constructor(kind: AuthErrorKind) {
    super(MESSAGES[kind]);
    this.name = 'AuthError';
    this.kind = kind;
  }
}

const RATE_CODES = new Set(['over_email_send_rate_limit', 'over_request_rate_limit', 'over_sms_send_rate_limit']);
const CODE_CODES = new Set(['otp_expired', 'otp_disabled', 'flow_state_expired', 'flow_state_not_found', 'bad_code_verifier']);
const EMAIL_CODES = new Set(['email_address_invalid', 'validation_failed', 'email_address_not_authorized']);
const DISABLED_CODES = new Set(['provider_disabled', 'signup_disabled', 'email_provider_disabled']);

export function authErrorKind(err: unknown): AuthErrorKind {
  if (err instanceof AuthError) return err.kind;
  const e = (err ?? {}) as { code?: unknown; status?: unknown; name?: unknown; message?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  if (RATE_CODES.has(code) || e.status === 429) return 'rate';
  if (CODE_CODES.has(code)) return 'code';
  if (EMAIL_CODES.has(code)) return 'email';
  if (DISABLED_CODES.has(code)) return 'disabled';
  if (e.name === 'AuthRetryableFetchError' || e.status === 0 || err instanceof TypeError) return 'offline';
  if (typeof e.message === 'string' && /expired|invalid/i.test(e.message) && e.status === 403) return 'code';
  return 'unknown';
}

export const toAuthError = (err: unknown): AuthError => (err instanceof AuthError ? err : new AuthError(authErrorKind(err)));

export const authMessage = (kind: AuthErrorKind): string => MESSAGES[kind];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;

export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

export const OTP_MIN = 6;
export const OTP_MAX = 10;

export const cleanCode = (raw: string): string => raw.replace(/\D/gu, '').slice(0, OTP_MAX);

export const isCodeComplete = (code: string): boolean => code.length >= OTP_MIN && code.length <= OTP_MAX;

export function appUrl(origin: string, base: string): string {
  const b = base.startsWith('/') ? base : `/${base}`;
  return origin.replace(/\/+$/u, '') + (b.endsWith('/') ? b : `${b}/`);
}

export interface AuthReturn {
  hasCode: boolean;
  error: AuthErrorKind | null;
  cleanUrl: string | null;
}

const AUTH_PARAMS = ['code', 'error', 'error_code', 'error_description', 'access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'type', 'provider_token', 'provider_refresh_token', 'sb'];

export function readAuthReturn(href: string): AuthReturn {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.replace(/^#/u, ''));
  const get = (k: string) => url.searchParams.get(k) ?? hash.get(k);
  const touched = AUTH_PARAMS.some((k) => url.searchParams.has(k) || hash.has(k));
  if (!touched) return { hasCode: false, error: null, cleanUrl: null };
  const errCode = get('error_code') ?? get('error');
  const error = errCode ? authErrorKind({ code: errCode }) : null;
  const hasCode = Boolean(get('code') || get('access_token'));
  for (const k of AUTH_PARAMS) url.searchParams.delete(k);
  const keepHash = [...hash.keys()].every((k) => !AUTH_PARAMS.includes(k)) ? url.hash : '';
  return {
    hasCode,
    error,
    cleanUrl: url.pathname + (url.searchParams.size ? `?${url.searchParams}` : '') + keepHash,
  };
}

export function parseProviders(settings: unknown): SocialProvider[] {
  const ext = (settings as { external?: Record<string, unknown> } | null)?.external;
  if (!ext || typeof ext !== 'object') return [];
  return (['google', 'apple'] as const).filter((p) => ext[p] === true);
}

export interface PendingCode {
  email: string;
  sentAt: number;
}

export const PENDING_TTL = 60 * 60 * 1000;
export const RESEND_AFTER = 60 * 1000;

export function restorePending(raw: string | null, now: number): PendingCode | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PendingCode>;
    const email = typeof p.email === 'string' ? normalizeEmail(p.email) : null;
    if (!email || typeof p.sentAt !== 'number' || p.sentAt > now || now - p.sentAt > PENDING_TTL) return null;
    return { email, sentAt: p.sentAt };
  } catch {
    return null;
  }
}

export const resendIn = (sentAt: number, now: number): number => Math.max(0, Math.ceil((sentAt + RESEND_AFTER - now) / 1000));

export function userFromSession(user: { id: string; email?: string | null; app_metadata?: { provider?: unknown } } | null | undefined): AuthUser | null {
  if (!user?.id) return null;
  const provider = typeof user.app_metadata?.provider === 'string' ? user.app_metadata.provider : 'email';
  return { id: user.id, email: user.email ?? null, provider };
}

export const initial = (u: AuthUser): string => (u.email?.trim()[0] ?? '?').toUpperCase();
