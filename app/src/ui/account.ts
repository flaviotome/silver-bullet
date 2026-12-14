import {
  type AuthService, type AuthUser, type SocialProvider, AuthError, authMessage, cleanCode, initial, isCodeComplete,
  normalizeEmail, readAuthReturn, resendIn, restorePending, toAuthError,
} from '../data/auth';
import type { KeyValue } from '../data/local-store';
import { $, reduced } from './dom';
import { say } from './toast';

type View =
  | { kind: 'loading' }
  | { kind: 'out'; email: string; error: string }
  | { kind: 'sent'; email: string; sentAt: number; error: string }
  | { kind: 'in'; user: AuthUser };

const PENDING = 'bujo:auth-pending';

const PROVIDER_LABEL: Record<SocialProvider, string> = { google: 'Continuar com Google', apple: 'Continuar com Apple' };

const GOOGLE_ICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';

let auth: AuthService;
let kv: KeyValue;
let view: View = { kind: 'loading' };
let providers: SocialProvider[] = [];
let busy = false;
let timer = 0;
let codeEntry = false;
let syncLine = 'Conectado';

const what = () => (codeEntry ? 'código' : 'link');

const body = () => $('#acctBody');
const online = () => navigator.onLine !== false;

function savePending(p: { email: string; sentAt: number } | null): void {
  try { kv.setItem(PENDING, p ? JSON.stringify(p) : ''); } catch { return; }
}

function html(markup: string): DocumentFragment {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content;
}

function draw(): DocumentFragment {
  switch (view.kind) {
    case 'loading':
      return html('<p class="cap acct-load">Verificando sua conta…</p>');
    case 'out': {
      const f = html(`
        <p class="cap">Entre com seu e-mail para sincronizar suas entradas entre aparelhos. Nada do que está aqui é apagado: vai junto para a sua conta.</p>
        <form class="acct-form" id="acctEmailF" novalidate>
          <input class="acct-in" id="acctEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="seu@email.com" aria-label="E-mail" aria-describedby="acctMsg" enterkeyhint="send" required>
          <button class="tb pri" type="submit" data-busy-label="Enviando…">Receber ${what()}</button>
        </form>
        ${providers.length ? `<div class="acct-or" aria-hidden="true"><span>ou</span></div><div class="acct-soc">${providers.map((p) => `<button class="tb" type="button" data-act="oauth" data-provider="${p}">${p === 'google' ? GOOGLE_ICON : ''}<span>${PROVIDER_LABEL[p]}</span></button>`).join('')}</div>` : ''}
        <p class="cap acct-msg" id="acctMsg" role="status"></p>`);
      $<HTMLInputElement>('#acctEmail', f).value = view.email;
      return f;
    }
    case 'sent': {
      const f = html(`
        ${codeEntry
          ? `<p class="cap acct-lead">Mandamos um e-mail para <b class="acct-addr"></b>. Digite o código que chegou ou toque no link do e-mail neste aparelho.</p>
        <form class="acct-form" id="acctCodeF" novalidate>
          <input class="acct-in acct-code" id="acctCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Código" aria-label="Código do e-mail" aria-describedby="acctMsg" enterkeyhint="go">
          <button class="tb pri" type="submit" data-busy-label="Entrando…">Entrar</button>
        </form>`
          : '<p class="cap acct-lead">Mandamos um link para <b class="acct-addr"></b>. Abra o e-mail neste aparelho e toque no link para entrar.</p>'}
        <div class="acct-links">
          <button class="lk" type="button" data-act="back">Usar outro e-mail</button>
          <button class="lk" type="button" data-act="resend" id="acctResend">Reenviar ${what()}</button>
        </div>
        <p class="cap acct-msg" id="acctMsg" role="status"></p>`);
      $('.acct-addr', f).textContent = view.email;
      return f;
    }
    case 'in': {
      const f = html(`
        <div class="acct-user">
          <span class="av" aria-hidden="true"></span>
          <div><b class="acct-addr"></b><small class="cap acct-sync" aria-live="polite"></small></div>
          <button class="tb" type="button" data-act="out" data-busy-label="Saindo…">Sair</button>
        </div>
        <p class="cap acct-msg" id="acctMsg" role="status"></p>`);
      $('.av', f).textContent = initial(view.user);
      $('.acct-sync', f).textContent = syncLine;
      $('.acct-addr', f).textContent = view.user.email ?? (view.user.provider === 'apple' ? 'Conta Apple' : 'Conta conectada');
      return f;
    }
  }
}

function focusTarget(): HTMLElement | null {
  const b = body();
  if (view.kind === 'out') return b.querySelector('#acctEmail');
  if (view.kind === 'sent') return b.querySelector('#acctCode') ?? b.querySelector('[data-act=back]');
  if (view.kind === 'in') return b.querySelector('[data-act=out]');
  return null;
}

function setView(next: View, opts: { focus?: boolean } = {}): void {
  const b = body();
  const hadFocus = b.contains(document.activeElement);
  const visible = !$('#ov').hidden;
  const animate = visible && !reduced() && view.kind !== next.kind;
  const from = b.offsetHeight;
  view = next;
  b.replaceChildren(draw());
  showError();
  refresh();
  if (animate) {
    const to = b.offsetHeight;
    b.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    [...b.children].forEach((c, i) => {
      c.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: 40 + i * 30, easing: 'ease-out', fill: 'backwards' });
    });
  }
  if (visible && (opts.focus || hadFocus)) focusTarget()?.focus({ preventScroll: true });
}

function defaultMsg(): string {
  if (view.kind === 'in') return 'Sair não apaga nada deste aparelho.';
  if (!online() && view.kind !== 'loading') return authMessage('offline');
  return view.kind === 'sent' ? 'Não chegou? Veja também o spam.' : '';
}

function showError(): void {
  const error = 'error' in view ? view.error : '';
  if (error) message(error, true);
  else message(defaultMsg());
}

function message(text: string, err = false): void {
  const msg = body().querySelector<HTMLElement>('#acctMsg');
  if (!msg) return;
  msg.textContent = text;
  msg.classList.toggle('err', err);
}

function refresh(): void {
  const b = body();
  const off = !online();
  b.querySelectorAll<HTMLButtonElement>('.acct-form .tb, [data-act=oauth], [data-act=resend]').forEach((btn) => { btn.disabled = off || busy; });
  if (view.kind === 'sent') {
    const btn = b.querySelector<HTMLButtonElement>('#acctResend');
    const wait = resendIn(view.sentAt, Date.now());
    if (btn) {
      btn.disabled = off || busy || wait > 0;
      btn.textContent = wait > 0 ? `Reenviar ${what()} (${wait} s)` : `Reenviar ${what()}`;
    }
    clearTimeout(timer);
    if (wait > 0) timer = window.setTimeout(refresh, 1000);
  }
}

async function withBusy(btn: HTMLButtonElement | null, fn: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  const label = btn?.textContent ?? '';
  if (btn) { btn.setAttribute('aria-busy', 'true'); btn.textContent = btn.dataset.busyLabel ?? label; }
  refresh();
  try { await fn(); } finally {
    busy = false;
    if (btn?.isConnected) { btn.removeAttribute('aria-busy'); btn.textContent = label; }
    refresh();
  }
}

async function sendCode(email: string, btn: HTMLButtonElement | null, resend = false): Promise<void> {
  await withBusy(btn, async () => {
    try {
      await auth.sendCode(email);
      const p = { email: normalizeEmail(email) ?? email, sentAt: Date.now() };
      savePending(p);
      if (resend && view.kind === 'sent') { view = { ...view, sentAt: p.sentAt, error: '' }; message(`${codeEntry ? 'Código reenviado' : 'Link reenviado'}. Use o mais recente.`); refresh(); }
      else setView({ kind: 'sent', ...p, error: '' }, { focus: true });
    } catch (e) {
      message(toAuthError(e).message, true);
    }
  });
}

async function verify(code: string, btn: HTMLButtonElement | null): Promise<void> {
  if (view.kind !== 'sent') return;
  const { email } = view;
  await withBusy(btn, async () => {
    try {
      await auth.verifyCode(email, code);
    } catch (e) {
      message(toAuthError(e).message, true);
      const input = body().querySelector<HTMLInputElement>('#acctCode');
      input?.select();
    }
  });
}

function onSubmit(e: SubmitEvent): void {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const btn = form.querySelector<HTMLButtonElement>('button[type=submit]');
  if (form.id === 'acctEmailF') {
    const raw = $<HTMLInputElement>('#acctEmail').value;
    if (!normalizeEmail(raw)) { message(authMessage('email'), true); $('#acctEmail').focus(); return; }
    void sendCode(raw, btn);
  } else if (form.id === 'acctCodeF') {
    const code = cleanCode($<HTMLInputElement>('#acctCode').value);
    if (!isCodeComplete(code)) { message('Digite o código de 6 dígitos do e-mail.', true); $('#acctCode').focus(); return; }
    void verify(code, btn);
  }
}

function onClick(e: MouseEvent): void {
  const btn = (e.target as Element).closest<HTMLButtonElement>('[data-act]');
  if (!btn || btn.disabled) return;
  switch (btn.dataset.act) {
    case 'back':
      savePending(null);
      setView({ kind: 'out', email: view.kind === 'sent' ? view.email : '', error: '' }, { focus: true });
      break;
    case 'resend':
      if (view.kind === 'sent') void sendCode(view.email, btn, true);
      break;
    case 'oauth':
      void withBusy(btn, async () => {
        try { await auth.signInWith(btn.dataset.provider as SocialProvider); } catch (err) { message(toAuthError(err).message, true); }
      });
      break;
    case 'out':
      void withBusy(btn, async () => {
        try {
          await auth.signOut();
          say('Você saiu. Seus dados continuam neste aparelho.', 'muted');
        } catch {
          message(authMessage('unknown'), true);
        }
      });
      break;
  }
}

function onInput(e: Event): void {
  const input = e.target as HTMLInputElement;
  if (input.id === 'acctCode') {
    const clean = cleanCode(input.value);
    if (clean !== input.value) input.value = clean;
    const filled = (e as InputEvent).inputType === 'insertFromPaste' || (e as InputEvent).inputType === undefined || (e as InputEvent).inputType === 'insertReplacementText';
    if (filled && isCodeComplete(clean)) void verify(clean, body().querySelector('#acctCodeF button[type=submit]'));
  }
  if (body().querySelector('#acctMsg.err')) message(defaultMsg());
}

function signedIn(user: AuthUser | null): void {
  if (user) {
    const wasWaiting = view.kind === 'sent';
    savePending(null);
    if (view.kind !== 'in' || view.user.id !== user.id || view.user.email !== user.email) setView({ kind: 'in', user });
    if (wasWaiting) say(`Você entrou como ${user.email ?? 'sua conta'}.`, 'note');
    return;
  }
  const pending = restorePending(kv.getItem(PENDING), Date.now());
  if (pending) setView({ kind: 'sent', ...pending, error: '' });
  else setView({ kind: 'out', email: view.kind === 'out' ? view.email : '', error: '' });
}

async function boot(): Promise<void> {
  const back = readAuthReturn(location.href);
  let user: AuthUser | null = null;
  try {
    user = await auth.ready();
  } catch (e) {
    console.warn('Login indisponível', e);
  }
  if (back.cleanUrl != null) {
    history.replaceState(history.state, '', back.cleanUrl);
    if (back.error) say(authMessage(back.error), 'err');
    else if (back.hasCode && user) say(`Você entrou como ${user.email ?? 'sua conta'}.`, 'note');
    else if (back.hasCode) say(new AuthError('code').message, 'err');
  }
  signedIn(user);
  auth.subscribe(signedIn);
  providers = await auth.providers();
  if (view.kind === 'out' && providers.length) {
    const typed = body().querySelector<HTMLInputElement>('#acctEmail')?.value ?? view.email;
    setView({ ...view, email: typed });
  }
}

export function setSyncLine(text: string): void {
  syncLine = text;
  const n = document.querySelector('#acctBody .acct-sync');
  if (n && n.textContent !== text) n.textContent = text;
}

export function bindAccount(service: AuthService, store: KeyValue, opts: { codeEntry?: boolean } = {}): void {
  auth = service;
  codeEntry = opts.codeEntry ?? false;
  kv = store;
  $('#acct').hidden = false;
  const b = body();
  b.replaceChildren(draw());
  b.addEventListener('submit', onSubmit);
  b.addEventListener('click', onClick);
  b.addEventListener('input', onInput);
  const net = () => { if (!body().querySelector('#acctMsg.err')) message(defaultMsg()); refresh(); };
  window.addEventListener('online', net);
  window.addEventListener('offline', net);
  void boot();
}
