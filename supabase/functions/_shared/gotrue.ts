/**
 * Supabase Auth, as the account function uses it (supabase/functions/account/core.ts): its own
 * passwordless endpoints. Auth emails the code and its link itself (supabase/templates/).
 *
 * A code request alone carries the secret key: Auth's CAPTCHA refuses one without a solved token, for every
 * address alike, unless it carries that key, so the CAPTCHA can close Auth's own endpoints to a browser and
 * leave this function able to ask (#3, #2303). The check of a code or a link carries the publishable key, as a
 * browser would: Auth asks no CAPTCHA of it, so it is given no more than it needs. The secret key is never in a
 * log line, an error or an answer: a code request answers nothing, and drops whatever Auth or fetch says of it.
 *
 * A code request runs after the account function has answered, so nothing it meets can reach
 * that answer: a transport failure (no answer, a 5xx) is retried once, and any refusal, an
 * address with no login asked for without making one or a 429 from Auth's hourly email limit
 * among them, is logged by its status alone and dropped. A code check runs before the answer and
 * is retried once on a transport failure too; a wrong or expired code is the one refusal told
 * apart, and anything else is thrown, for the account function's plain retry-later. The email's
 * link is checked the same way, by its token hash, and the hash is never logged. A code request names
 * the page the link opens as Auth's `redirect_to`, which carries the caller's `next`; its log lines name
 * the endpoint alone, so neither reaches a log.
 *
 * The connect function has no code to check, only a login the database named for a provider's account. `sessionFor`
 * asks Auth's admin generate_link, with the secret key, for a one-time link to that login's address, which sends
 * nothing, and checks its hash as the emailed link's is checked. Three things hold it: generate_link makes a login
 * for an address with none, so the answer's id is compared before the link is used, and the session's after; a
 * second link ends the first, so of two presses at once one is refused and asks again; and what it throws names the
 * endpoint, the status and Auth's code alone, never the words of a fetch or of Auth, which can quote what was sent.
 */
import type { Auth, Session } from '../account/core.ts';

/** A session for a login the database named, as the connect function asks for one. */
export interface AuthSession {
  sessionFor(login: string, email: string): Promise<{ session: Session } | { refused: 'barred' }>;
}

/** What of Auth's went wrong, in words that hold nothing that was sent. */
export class AuthFailure extends Error {
  constructor(endpoint: 'admin/generate_link' | 'verify', status: number | null, code?: unknown) {
    const said = typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? ` ${code}` : '';
    super(`auth ${endpoint} ${status === null ? 'did not answer' : `answered ${status}${said}`}`);
  }
}

export function gotrue(options: { url: string; publishable: string; secret: string; fetch?: typeof globalThis.fetch; sleep?: (ms: number) => Promise<void> }): Auth & AuthSession {
  const send = options.fetch ?? globalThis.fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const call = (key: string, path: string, body: unknown, query = '') => send(`${options.url}/auth/v1/${path}${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  /** A request nothing waits on, made with the secret key: an error it meets is dropped unread, since fetch's can repeat a header it was given. */
  const afterward = async (path: string, body: unknown, query = '') => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (attempt > 1) await sleep(500);
      try {
        const response = await call(options.secret, path, body, query);
        await response.body?.cancel();
        if (response.ok) return;
        if (response.status < 500) { console.error(`auth ${path} refused`, response.status); return; }
      } catch { /* no answer: once more */ }
    }
    console.error(`auth ${path} did not answer`);
  };
  /** A check of a code or a link: one retry on a transport failure, one refusal told apart, the rest thrown. */
  async function check<R extends 'code' | 'link'>(body: Record<string, string>, refusal: R): Promise<{ session: Session } | { refused: R | 'barred' }> {
    let response: Response | undefined;
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (attempt > 1) await sleep(250);
      try {
        response = await call(options.publishable, 'verify', body);
        if (response.status < 500) break;
        await response.body?.cancel();
      } catch (e) {
        if (attempt === 2) throw e;
      }
    }
    if (!response || response.status >= 500) throw new AuthFailure('verify', response?.status ?? null);
    const answer = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (response.ok) return { session: answer as never };
    // Older Auth answers a ban in the OAuth style (invalid_grant, described as banned): it is the ban, so it is checked before invalid_grant is taken for a wrong code.
    if ((response.status === 400 || response.status === 403) && answer.error === 'invalid_grant' && /banned/i.test(String(answer.error_description ?? answer.msg ?? ''))) return { refused: 'barred' };
    // A suspended or banned login carries Auth's ban (mail/core.ts); Auth refuses it after a correct code, which proves nothing to anyone who does not hold the address.
    if ((response.status === 400 || response.status === 403) && answer.error_code === 'user_banned') return { refused: 'barred' };
    // A wrong token and one for an address with no login are one refusal to Auth too.
    if ((response.status === 400 || response.status === 403)
        && (answer.error_code === 'otp_expired' || answer.error_code === 'otp_invalid' || answer.error === 'invalid_grant')) return { refused: refusal };
    throw new AuthFailure('verify', response.status, answer.error_code ?? answer.error);
  }
  /** The hash of a one-time link for the login's address, retried once on a transport failure. */
  async function linkFor(login: string, email: string): Promise<string> {
    let response: Response | undefined;
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (attempt > 1) await sleep(250);
      try {
        response = await call(options.secret, 'admin/generate_link', { type: 'magiclink', email });
        if (response.status < 500) break;
        await response.body?.cancel();
      } catch { /* dropped unread: it can repeat the secret key */ }
    }
    if (!response || response.status >= 500) throw new AuthFailure('admin/generate_link', response?.status ?? null);
    const answer = (await response.json().catch(() => null) ?? {}) as Record<string, unknown>;
    if (!response.ok || answer.id !== login || answer.verification_type !== 'magiclink' || typeof answer.hashed_token !== 'string') {
      throw new AuthFailure('admin/generate_link', response.status, answer.error_code);
    }
    return answer.hashed_token;
  }
  return {
    requestCode: (email, o) => afterward('otp', { email, create_user: o.create, data: { invite: o.invite, ...(o.conduct === undefined ? {} : { conduct: o.conduct }) } }, `?redirect_to=${encodeURIComponent(o.redirect)}`),
    verifyCode: (email, code) => check({ type: 'email', email, token: code }, 'code'),
    verifyLink: (tokenHash) => check({ type: 'email', token_hash: tokenHash }, 'link'),
    async sessionFor(login, email) {
      for (let attempt = 1; ; attempt++) {
        const hash = await linkFor(login, email);
        const out = await check({ type: 'email', token_hash: hash }, 'link').catch((e: unknown) => {
          throw e instanceof AuthFailure ? e : new AuthFailure('verify', null);
        });
        if ('session' in out) {
          if (out.session.user?.id !== login) throw new AuthFailure('verify', 200);
          return out;
        }
        if (out.refused === 'barred') return { refused: 'barred' };
        if (attempt === 2) throw new AuthFailure('verify', 403, 'otp_expired');
      }
    },
  };
}
