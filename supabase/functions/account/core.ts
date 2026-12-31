/**
 * Signing in, passwordless, as a pure module (the owner's answer 13, on #4): a player asks for a
 * code, which Supabase Auth emails with a link beside it, and signs in with it. Neither step
 * answers differently for an address with an account than for one without ("A response never
 * varies with a private fact").
 *
 * Two things could tell an address apart, and each is closed here:
 *   - What is said. Asking for a code says the same for every address and asks Auth only after
 *     the answer (`later`), so nothing Auth says about the address can reach it. A code that
 *     does not match is one sentence whether the address has a login or not.
 *   - How long it takes. Every answer, refusals included, is held to a whole number of
 *     ANSWER_FLOOR_MS from when the request came in.
 * No path here takes a password, and no login holds one (supabase/migrations/0012_passwordless.sql).
 * This guards the client that uses it, not Supabase Auth's own endpoints, which answer the public
 * key directly: whether those can tell an address apart (its /otp asked to make no login, its
 * password sign-in's timing) is the owner's to measure on a test project, on #3.
 *
 * A code asked for with an invite may make a login; the invite is checked before the answer,
 * since whether a code opens anything is a fact about the code, not the address, and goes with
 * the login as its metadata. It is spent only when the login opens its account, at its first
 * sign-in (supabase/migrations/0009_registration.sql). Where that fails (the invite was spent
 * meanwhile), the sign-in still succeeds and says the way out: another invite, opened with the
 * act function's openAccount action (engine/rules/actions.ts). The email's link does not go to Auth: it opens the
 * instance's own page with the token's hash in the fragment, and that page calls verifyLink, which checks the hash
 * with Auth and then opens the account exactly as a code does, with the same answers held to the same floor.
 *
 * The page the link opens, and the `next` it carries back to the thread the player came from, are built
 * from the caller's `next` and the invite alone, never the address: `next` is kept only where the one rule
 * for it (engine/rules/next.ts) passes it for the instance's own site, and one that fails, or is the index,
 * is dropped without a word, so the answer, its status and its floor are the same for every address and
 * every `next`. It is never logged.
 *
 * With `applies` (docs/plans/2026-12-30-short-application-design.md), only an application may make a login: see `apply`
 * and `signIn` below for what differs from the steps here.
 *
 * The door (docs/plans/2026-12-18-one-account-design.md, sections 3, 8 and 9; plan Task 5). Asking for a code goes through
 * these steps in this order, each before the answer, and every answer, the refusals included, still waits for the floor:
 *   1. The address's shape (400): nothing else can be judged on what is no address.
 *   2. The honeypot (`website`, a field no person sees): filled, the answer is the ordinary 202 with no `later`, so a bot
 *      learns nothing and nothing is counted, sent or checked. After the shape, so a bad address still says so; before
 *      the throwaway check, so a bot is not told which of its addresses are refused.
 *   3. A throwaway address (400, when the instance refuses them): before anything is counted, so a refusal costs no one a
 *      try, and the same words for every such address.
 *   4. The count, `register_attempt(ip_key, address)`: the IP only as an HMAC (`ip:` and hex), never raw, and the address as
 *      given. The address is counted only for one IP (#2275): with no IP key nothing is counted and the edge logs the miss,
 *      naming neither. Before the invite and the time on the page, so every ask that gets this far is counted whatever else is
 *      wrong with it; false is 429. A 429 is the same for every address.
 *   5. The invite, as before, deciding whether a login may be made.
 *   6. The time on the page (`shownFor`), judged only where a login may be made: too little is the ordinary 202 with no
 *      `later`, so a script that submits at once is answered like anyone and sends nothing.
 *   7. The answer. Its `later` asks `door_check(address)`: a 'variant' (the address differs from an account's only by
 *      dots, capitals or a +tag) gets the variant email and no code, anything else asks Auth as before. That check runs
 *      after the answer, so what the database knows about the address never reaches the answer or its timing.
 * A sign-in that has a session notes the network it came from (`note_network(login, key)`, the same key the count used),
 * whether or not its account opened; that is best effort, so its failure is logged and the sign-in answers as it would.
 */
import { DatabaseError, UnreadableAnswer, said, type Db } from '../_shared/rpc.ts';
import { REFUSAL_HINT } from '../act/core.ts';
import { Refused, characterClass, characterName, characterPronouns } from '../../../engine/rules/actions.ts';
import { sameSitePath } from '../../../engine/rules/next.ts';
import { DEFAULT_DOOR } from '../../../engine/rules/instance.ts';
import { isThrowaway } from '../../../engine/rules/throwaway.ts';
import { noAccountMail, renderDoorMail } from '../../../engine/mail/door.ts';
import { renderHtml, renderText } from '../../../engine/mail/render.ts';
import type { Mail, MailTheme } from '../../../engine/mail/types.ts';
import type { MailMessage } from '../../../engine/system/mail.ts';

/** Long enough to cover a code's check and its round trips, so the floor is what shows. */
export const ANSWER_FLOOR_MS = 1_000;

export interface Session {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly expires_in: number;
  readonly user: { readonly id: string; readonly user_metadata?: Record<string, unknown> };
}

/** The little of Supabase Auth this needs (supabase/functions/_shared/gotrue.ts). */
export interface Auth {
  /** Emails a code and a link; `create` lets it make a login for an address with none, carrying the invite. */
  requestCode(email: string, options: { create: boolean; invite: string | null; redirect: string; conduct?: number }): Promise<void>;
  verifyCode(email: string, code: string): Promise<{ session: Session } | { refused: 'code' | 'barred' }>;
  /** The same token as the code, by the hash the email's link carries. */
  verifyLink(tokenHash: string): Promise<{ session: Session } | { refused: 'link' | 'barred' }>;
}

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export interface AccountAnswer {
  readonly status: number;
  readonly body: unknown;
  /** Work for after the answer has gone: the door check, then Auth asked for a code or one of the door's own emails sent. */
  readonly later?: () => Promise<void>;
}

const SENT_CODE = 'If this address can sign in here, a code and a link to sign in are on their way to it. A new login needs an invite where this instance asks for one. If nothing comes in a few minutes, ask again.';
/** The same while anyone may register: nobody needs an invite then. */
const SENT_CODE_OPEN = 'If this address can sign in here, a code and a link to sign in are on their way to it. If nothing comes in a few minutes, ask again.';
/** The two answers where applications are taken: to a form, and to Sign in, which never makes a login. */
const RECEIVED = 'Your application has been received. A code is on its way to the address you gave. Enter it here to open your account.';
const SIGN_IN = 'If this address has an account, a code is on its way. If not, the email says how to apply.';
const NOT_AN_APPLICATION = 'is not an application';
const NOT_TAKING = 'applications are not taken here';
const NAME_TAKEN = 'that name is taken';
const APPLICATIONS_CLOSED = 'registration is closed, so no applications are taken';
const BAD_INVITE = 'that invite opens nothing';
const BARRED = 'this account is locked, so it cannot sign in; reach an admin through Contact to appeal';
const NO_MATCH = 'that code does not match, or it has expired: ask for a new one';
const NO_LINK = 'that link does not work, or it has expired: ask for a new code';

const refused = (field: string, error: string): AccountAnswer => ({ status: 400, body: { field, error } });

type Fields = Record<string, unknown>;
const email = (r: Fields): string | AccountAnswer => {
  const v = typeof r.email === 'string' ? r.email.trim() : '';
  return v.length >= 3 && v.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(v) ? v : refused('email', 'is not an email address');
};
/** Auth's codes are its digits only, six by default (supabase/config.toml's otp_length). */
const code = (r: Fields): string | AccountAnswer => {
  const v = typeof r.code === 'string' ? r.code.replace(/\s+/g, '') : '';
  return /^\d{6,10}$/.test(v) ? v : refused('code', 'is the digits from the email');
};

/** A token hash is URL-safe text; one that is not is refused as a spent one is, so the two read alike. */
const tokenHash = (r: Fields): string | AccountAnswer => {
  const v = typeof r.tokenHash === 'string' ? r.tokenHash.trim() : '';
  return /^[A-Za-z0-9_-]{16,256}$/.test(v) ? v : refused('link', NO_LINK);
};

/** What follows a successful check, of a code or a link alike: the login's account opens, or its way out is said. */
async function opened(deps: { player: (token: string) => Db }, session: Session): Promise<AccountAnswer> {
  const invite = session.user.user_metadata?.invite;
  try {
    const agreed = session.user.user_metadata?.conduct;
    // open_account records the acceptance only when this is the current version.
    await deps.player(session.access_token).rpc('open_account', { code: typeof invite === 'string' ? invite : null, ...(typeof agreed === 'number' && Number.isSafeInteger(agreed) ? { conduct_version: agreed } : {}) });
    return { status: 200, body: { session, account: true } };
  } catch (e) {
    if (e instanceof DatabaseError && e.hint === REFUSAL_HINT) {
      // The way out, said plainly: another invite, or, while registration is closed, an
      // admin opening it, after which the next sign-in opens the account.
      const way = /closed/.test(e.reason) ? 'when an admin opens it again, your next sign-in opens your account' : 'open the account with another invite';
      return { status: 200, body: { session, account: false, why: `${e.reason}; ${way}` } };
    }
    throw e;
  }
}

/** The page the email's link opens: sign-in, or register where a login may be made, with `next` kept where it is a path on the site. */
function redirect(site: string, create: boolean, next: unknown): string {
  const url = new URL(create ? '/register' : '/sign-in', site);
  const kept = sameSitePath(next, url.origin);
  if (kept !== null && kept !== '/') url.searchParams.set('next', kept);
  return url.toString();
}

type Deps = { auth: Auth; service: Db; player: (token: string) => Db; site: string } & DoorDeps;

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** `ip:` and the hex of HMAC-SHA-256(secret, ip), or null where there is no ip (or no key to make it with): the raw ip never leaves this function. */
export async function ipKey(ip: string | null | undefined, secret: string | undefined): Promise<string | null> {
  if (typeof ip !== 'string' || ip === '' || secret === undefined || secret === '') return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `ip:${hex(await crypto.subtle.sign('HMAC', key, enc.encode(ip)))}`;
}

/** After a session is had: note the network it signed in from. Best effort; a failure is logged and changes nothing. */
async function noteNetwork(deps: Deps, session: Session): Promise<void> {
  try {
    const key = await ipKey(deps.ip, deps.secret);
    if (key !== null) await deps.service.rpc('note_network', { login: session.user.id, key });
  } catch (e) {
    console.error('note_network failed', e instanceof Error ? e.message : 'unknown');
  }
}

/** The honeypot and the throwaway check: the answer where one stops the ask, null where it goes on. */
function stopped(deps: Deps, r: Fields, address: string, trapped: string): AccountAnswer | null {
  // The honeypot: exactly the ordinary answer, and nothing else happens.
  if (typeof r.website === 'string' && r.website !== '') return { status: 202, body: { message: trapped } };
  if ((deps.door ?? DEFAULT_DOOR).throwaway && isThrowaway(address)) return refused('email', NO_THROWAWAY);
  return null;
}

/** Counts the ask: the 429 where the count refuses it, null where it goes on. */
async function overLimit(deps: Deps, address: string): Promise<AccountAnswer | null> {
  const ip_key = await ipKey(deps.ip, deps.secret);
  if (ip_key === null) console.warn('no IP key: the address limit is not counted for this ask');
  const counted = await deps.service.rpc<boolean>('register_attempt', { ip_key, address });
  return counted === true ? null : { status: 429, body: { error: RATE_LIMITED } };
}

/** The request's invite, and what the database says it opens: a fact about the code and never the address. One longer than any code, or not text, is asked as the empty one. */
async function inviteOf(deps: Deps, r: Fields) {
  const given = r.invite !== undefined && r.invite !== null && r.invite !== '';
  const asked = typeof r.invite === 'string' && r.invite.trim().length > 0 && r.invite.length <= 64 ? r.invite.trim() : null;
  const opens = await deps.service.rpc<'opens' | 'closed' | 'nothing'>('invite_open', { code: given && asked === null ? '' : asked });
  return { given, asked, opens };
}

/**
 * The version of the code the form's checkbox agreed to, which rides with the login (Auth keeps it in the user's metadata)
 * until the account opens; anything but a positive whole number that Postgres' integer holds is no version, and nothing is
 * then recorded as accepted.
 */
const agreedConduct = (r: Fields): number | undefined =>
  typeof r.conduct === 'number' && Number.isInteger(r.conduct) && r.conduct >= 1 && r.conduct <= 2_147_483_647 ? r.conduct : undefined;

/** Too little time on the page for a person. */
const tooQuick = (deps: Deps, r: Fields): boolean =>
  !(typeof r.shownFor === 'number' && Number.isFinite(r.shownFor) && r.shownFor >= (deps.door ?? DEFAULT_DOOR).minSeconds * 1000);

/** The work after the answer: a variant address gets the variant email and no code, and anything else goes on with what the database found. */
const afterDoorCheck = (deps: Deps, address: string, then: (found: string) => Promise<void>) => async (): Promise<void> => {
  const found = await deps.service.rpc<string>('door_check', { address });
  if (found === 'variant') return mailed('variant', address, deps.sendVariant);
  await then(found);
};

/** Sends one of the door's own emails; a failure is logged, without the address a provider's words may quote, and goes no further. */
async function mailed(which: string, address: string, send: ((address: string) => Promise<void>) | undefined): Promise<void> {
  try { await send?.(address); } catch (e) {
    console.error(`the ${which} email failed`, e instanceof Error ? e.message.replace(new RegExp(address.replace(/[^\w@]/g, '\\$&'), 'gi'), '(the address)') : 'unknown');
  }
}

/** A code asked for where no application is taken: the steps at the head of this file. */
async function askForCode(deps: Deps, r: Fields, address: string): Promise<AccountAnswer> {
  // The words go by the instance's registration mode alone, never the address or what is sent; with the mode unread, those true in any mode.
  const message = deps.mode === 'open' ? SENT_CODE_OPEN : SENT_CODE;
  const stop = stopped(deps, r, address, message) ?? await overLimit(deps, address);
  if (stop) return stop;
  // An invite that opens may make a login; one that does not makes none, but the code is still sent, so a returning player
  // whose form kept an old invite signs in, and the answer says what became of the invite, alike for every address.
  const { given, asked, opens } = await inviteOf(deps, r);
  const create = opens === 'opens';
  const invite = create ? asked : null;
  const note = !given || create ? {} : { invite: opens === 'closed' ? 'registration is closed, so no new login is made' : 'that invite opens nothing, so no new login is made with it' };
  const conduct = agreedConduct(r);
  const ordinary = { status: 202, body: { message, ...note } };
  // Too quick for a person: the ordinary answer, and nothing is sent.
  if (create && tooQuick(deps, r)) return ordinary;
  return {
    ...ordinary,
    later: afterDoorCheck(deps, address, () => deps.auth.requestCode(address, { create, invite, redirect: redirect(deps.site, create, r.next), ...(conduct === undefined ? {} : { conduct }) })),
  };
}

/** What a form says of the character it asks for; throws Refused. */
function applicant(deps: Deps, application: unknown) {
  if (typeof application !== 'object' || application === null || Array.isArray(application)) throw new Refused('application', NOT_AN_APPLICATION);
  const a = application as Fields;
  return { name: characterName(a.name), class: characterClass(a.class, deps.classes ?? []), pronouns: characterPronouns(a.pronouns) };
}

/**
 * An application: held by `save_application` before the answer, and the one thing that may make a login. The form and the
 * name are judged before the count, so choosing between taken names does not use up an hour's asks; a character's name is
 * public. Every call before the answer is the same for every address.
 */
async function apply(deps: Deps, r: Fields, address: string): Promise<AccountAnswer> {
  const stop = stopped(deps, r, address, RECEIVED);
  if (stop) return stop;
  let character: ReturnType<typeof applicant>;
  try {
    character = applicant(deps, r.application);
  } catch (e) {
    if (e instanceof Refused) return refused(e.field, e.message);
    throw e;
  }
  if (await deps.service.rpc<boolean>('name_open', { name: character.name }) !== true) return refused('name', NAME_TAKEN);
  const over = await overLimit(deps, address);
  if (over) return over;
  const { asked: invite, opens } = await inviteOf(deps, r);
  if (opens === 'closed') return refused('registration', APPLICATIONS_CLOSED);
  if (opens !== 'opens') return refused('invite', BAD_INVITE);
  const ordinary = { status: 202, body: { message: RECEIVED } };
  if (tooQuick(deps, r)) return ordinary;
  const conduct = agreedConduct(r);
  await deps.service.rpc('save_application', { payload: { address, ...character, invite, conduct: conduct ?? null } });
  return {
    ...ordinary,
    later: afterDoorCheck(deps, address, () => deps.auth.requestCode(address, { create: true, invite, redirect: redirect(deps.site, true, r.next), ...(conduct === undefined ? {} : { conduct }) })),
  };
}

/** Sign in where applications are taken: it makes no login, and an address with no account is told by email how to apply. */
async function signIn(deps: Deps, r: Fields, address: string): Promise<AccountAnswer> {
  const stop = stopped(deps, r, address, SIGN_IN) ?? await overLimit(deps, address);
  if (stop) return stop;
  return {
    status: 202,
    body: { message: SIGN_IN },
    later: afterDoorCheck(deps, address, (found) => found === 'none'
      ? mailed('no-account', address, deps.sendNoAccount)
      : deps.auth.requestCode(address, { create: false, invite: null, redirect: redirect(deps.site, false, r.next) })),
  };
}

async function answer(deps: Deps, request: unknown): Promise<AccountAnswer> {
  if (typeof request !== 'object' || request === null) return refused('action', 'a request is an object naming its action');
  const r = request as Fields;
  switch (r.action) {
    case 'requestCode': {
      const address = email(r);
      if (typeof address !== 'string') return address;
      if (!deps.applies) return r.application === undefined ? askForCode(deps, r, address) : refused('application', NOT_TAKING);
      return r.application === undefined ? signIn(deps, r, address) : apply(deps, r, address);
    }
    case 'verifyCode': {
      const address = email(r);
      if (typeof address !== 'string') return address;
      const digits = code(r);
      if (typeof digits !== 'string') return digits;
      const out = await deps.auth.verifyCode(address, digits);
      /* Said only after a correct code, so it proves nothing to anyone who does not hold the address; plain, never "try again". The hint is the one the screens read as a bar. */
      if ('refused' in out && out.refused === 'barred') return { status: 403, body: { error: BARRED, hint: 'kayfabb.barred' } };
      if ('refused' in out) return refused('code', NO_MATCH);
      // After the account opens: note_network records nothing for a login with no account, and this sign-in is the one that makes it.
      const done = await opened(deps, out.session).catch((e: unknown) => ({ failed: e }));
      await noteNetwork(deps, out.session);
      if ('failed' in done) throw done.failed;
      return done;
    }
    case 'verifyLink': {
      const hash = tokenHash(r);
      if (typeof hash !== 'string') return hash;
      const out = await deps.auth.verifyLink(hash);
      /* The same plain answer as a code's: a banned login following its emailed link lands on the bar, never "try again". */
      if ('refused' in out && out.refused === 'barred') return { status: 403, body: { error: BARRED, hint: 'kayfabb.barred' } };
      if ('refused' in out) return refused('link', NO_LINK);
      // After the account opens: note_network records nothing for a login with no account, and this sign-in is the one that makes it.
      const done = await opened(deps, out.session).catch((e: unknown) => ({ failed: e }));
      await noteNetwork(deps, out.session);
      if ('failed' in done) throw done.failed;
      return done;
    }
    default:
      return refused('action', 'the actions are requestCode, verifyCode and verifyLink');
  }
}

const NO_THROWAWAY = 'use an address you keep: this site does not take throwaway addresses';
const RATE_LIMITED = 'too many requests from here or for this address; try again within the hour';

/** What the door reads and sends with, handed in by the edge. */
export interface DoorDeps {
  /** Where absent, DEFAULT_DOOR. */
  readonly door?: { readonly ipHeader: string | null; readonly perIp: number; readonly perAddress: number; readonly minSeconds: number; readonly throwaway: boolean };
  /** The registration mode in force; absent where the settings could not be read. Only the answer's words go by it: whether a login may be made is invite_open's. */
  readonly mode?: 'open' | 'invite' | 'closed';
  /** The trusted header's value; null or absent: none. */
  readonly ip?: string | null;
  /** The HMAC key for the IP; with none, the IP is treated as absent. */
  readonly secret?: string;
  /** Sends renderDoorMail('variantAddress') to the address. */
  readonly sendVariant?: (address: string) => Promise<void>;
  /** True where an application is taken. */
  readonly applies?: boolean;
  /** The instance's class keys. */
  readonly classes?: readonly string[];
  /** Sends noAccountMail to the address. */
  readonly sendNoAccount?: (address: string) => Promise<void>;
}

/**
 * What the log says of a failure. A database error's details can carry a row's values (an application's address, name and
 * class among them), and an answer nobody could read may quote what was sent, so neither is logged.
 */
export function logged(e: unknown): unknown {
  if (e instanceof UnreadableAnswer) return `${e.message.split(':')[0]}: HTTP ${e.status}, an answer that could not be read`;
  return e instanceof DatabaseError ? `${said(e)} [${e.code}]` : e;
}

export async function runAccount(deps: Deps & { clock: Clock }, request: unknown): Promise<AccountAnswer> {
  const start = deps.clock.now();
  let out: AccountAnswer;
  try {
    out = await answer(deps, request);
  } catch (e) {
    console.error('account failed', logged(e));
    out = { status: 503, body: { error: ['verifyCode', 'verifyLink'].includes((request as Fields | null)?.action as string) ? 'signing in is not working right now; try again' : 'that could not be done right now; try again' } };
  }
  const took = deps.clock.now() - start;
  await deps.clock.sleep(Math.max(1, Math.ceil(took / ANSWER_FLOOR_MS)) * ANSWER_FLOOR_MS - took);
  return out;
}

/** The one address a trusted header carries: the last of a comma list (the one the nearest proxy wrote, not one the caller could have sent), trimmed; none where it is absent, empty or over 64 characters. */
export function ipOf(header: string | null | undefined): string | null {
  const value = header?.split(',').pop()?.trim() ?? '';
  return value === '' || value.length > 64 ? null : value;
}

/** The caller's address from the request's headers: none where the door names no header, otherwise `ipOf` of that header's value. */
export function ipFrom(header: string | null, headers: { get(name: string): string | null }): string | null {
  return header === null ? null : ipOf(headers.get(header));
}

/** The key the IP is hashed with: DOOR_IP_SECRET where it is set, otherwise the service's secret key under a label, so the door works with no new setting. */
export function ipSecretOf(own: string | undefined, secret: string): string {
  return own !== undefined && own !== '' ? own : `door-ip:${secret}`;
}

/** One of the door's emails, sent straight to the provider, so rendered with goTemplate false (an author's words may hold `{{`). A null `replyTo` is sent as no reply-to header. */
function doorSender(
  replyTo: string | null,
  send: (message: MailMessage) => Promise<unknown>,
  key: () => string,
  theme: MailTheme,
  mail: Mail,
): (address: string) => Promise<void> {
  return async (address) => {
    await send({ to: address, replyTo, subject: mail.subject, text: renderText(mail), html: renderHtml(theme, mail, { goTemplate: false }), idempotencyKey: `kayfabb-door-${key()}` });
  };
}

/**
 * The variant email's composition. `replyTo` is the instance's admin address. Where it is not set the mail is still sent, in the wording with no reply line
 * ('variantAddressNoReply') and with `replyTo: null`, which the mailer sends as no reply-to header at all (the interface's way to say none): the form promised nothing about whether a code was coming, so the
 * address's owner must always get an email, and "reply to this email" would reach no one.
 * `replyTo` undefined means the settings could not be read, so whether an address is set is unknown and neither wording is
 * known to be true: nothing is sent (the asker sees the same answer either way, and asks again).
 * The mailer, the key and the theme come from the edge; `mail` is the door's variant mail unless a test gives another.
 */
export function variantMail(
  replyTo: string | null | undefined,
  send: (message: MailMessage) => Promise<unknown>,
  key: () => string,
  theme: MailTheme,
  mail: Mail = renderDoorMail(replyTo == null ? 'variantAddressNoReply' : 'variantAddress'),
): (address: string) => Promise<void> {
  return replyTo === undefined ? async () => {} : doorSender(replyTo, send, key, theme, mail);
}

/**
 * The no-account email's composition. Nothing is sent while the settings could not be read (`mode` undefined): whether
 * registration is closed, which its words say, is then unknown.
 */
export function noAccountSender(
  replyTo: string | null | undefined,
  mode: DoorDeps['mode'],
  send: (message: MailMessage) => Promise<unknown>,
  key: () => string,
  theme: MailTheme,
): (address: string) => Promise<void> {
  return mode === undefined ? async () => {} : doorSender(replyTo ?? null, send, key, theme, noAccountMail(theme, mode === 'closed'));
}
