/**
 * The connect function's work, as a pure module (docs/plans/2027-01-01-connected-accounts-design.md, sections 2 to 5;
 * plan Task 5): begin a trip to a provider, finish it, claim a waiting connection, disconnect. Every answer is held to
 * the door's floor, as the account function's are.
 *
 * What a provider says is believed only through its adapter, and nothing here logs what was sent or answered: a
 * failure is named by what failed alone.
 *
 * `lit` false answers every action with a 404 and touches nothing. The edge always passes true; the dependency is here
 * because case 1 of core.acceptance.test.ts holds it.
 */
import { BARRED_ANSWER, floored, hex, hmacHex, ipKey, named, signedIn, type AccountAnswer, type Clock } from '../account/core.ts';
import { AuthFailure, type AuthSession } from '../_shared/gotrue.ts';
import { barredAnswer, sessionRefused, type Db } from '../_shared/rpc.ts';
import { PROVIDERS, handleOf, type ProviderKey } from '../../../engine/rules/providers.ts';
import type { Provider } from './provider.ts';

/** How long one step of an adapter may take in all: a server a player chose could otherwise use up several requests' limits in a row. */
export const CALL_MS = 15_000;

export interface ConnectDeps {
  readonly lit: boolean;
  /** The instance's providers, in its order. One with no adapter is not set up (a missing secret). */
  readonly providers: readonly ProviderKey[];
  readonly adapters: Partial<Record<ProviderKey, Provider>>;
  readonly auth: AuthSession;
  readonly service: Db;
  readonly player: (token: string) => Db;
  readonly clock: Clock;
  readonly ip?: string | null;
  readonly secret: string;
  readonly random: () => string;
}

type Fields = Record<string, unknown>;
type Purpose = 'sign-in' | 'connect';
type Outcome = 'connected' | 'same' | 'held' | 'full';
interface Attempt { provider: ProviderKey; purpose: Purpose; account: string | null; data: unknown }

const refused = (error: string, field?: string): AccountAnswer => ({ status: 400, body: field === undefined ? { error } : { field, error } });
const failed = (status: number, error: string): AccountAnswer => ({ status, body: { error } });

const HANDLE_NONE = 'Type your whole handle, such as name.bsky.social.';
const NOT_FOUND = 'That handle could not be found. Check the spelling.';
const UNFINISHED = 'That did not finish. Start again.';
const FROM_SETTINGS = 'That did not finish. Connect it from Settings.';
const DATABASE = 'That could not be done right now. Try again.';
const SIGN_IN_FIRST = failed(401, 'Sign in first.');

/* Someone connecting one from Settings is signed in already, so only a sign-in is sent to the emailed code. */
const silent = (provider: ProviderKey, purpose: Purpose) =>
  failed(503, `${PROVIDERS[provider].name} did not answer. ${purpose === 'connect' ? 'Try again.' : 'Try again, or use your email.'}`);
const notSetUp = (provider: ProviderKey, purpose: Purpose) =>
  failed(503, purpose === 'connect' ? `Connecting ${PROVIDERS[provider].name} is not working right now.` : `Signing in with ${PROVIDERS[provider].name} is not working right now. Use your email.`);
const tooMany = (purpose: Purpose) => failed(429, `Too many tries from here. Try again within the hour${purpose === 'connect' ? '.' : ', or use your email.'}`);

function connected(outcome: Outcome, provider: ProviderKey): AccountAnswer {
  const { name } = PROVIDERS[provider];
  if (outcome === 'held') return refused(`That ${name} account is already connected to another account here.`);
  if (outcome === 'full') return refused(`Your account already has a ${name} account connected. Disconnect it first.`);
  return { status: 200, body: { connected: provider } };
}

const digest = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const fingerprintOf = async (deps: ConnectDeps, provider: ProviderKey, subject: string) => `connect:${await hmacHex(deps.secret, `${provider}:${subject}`)}`;

/** The account that asks; null with no session, or one the database refuses. */
async function accountOf(deps: ConnectDeps, bearer: string | null): Promise<string | null> {
  if (bearer === null) return null;
  try {
    return await deps.player(bearer).rpc<string | null>('whoami', {});
  } catch (e) {
    if (sessionRefused(e)) return null;
    throw e;
  }
}

/** One step of an adapter, ended at CALL_MS: its signal is aborted, and an adapter that does not heed it is left behind. */
async function timed<T>(step: (signal: AbortSignal) => Promise<T>): Promise<T | { refused: 'noAnswer' }> {
  const limit = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const past = new Promise<{ refused: 'noAnswer' }>((resolve) => {
    timer = setTimeout(() => { resolve({ refused: 'noAnswer' }); limit.abort(); }, CALL_MS);
  });
  try {
    return await Promise.race([step(limit.signal), past]);
  } finally {
    clearTimeout(timer);
  }
}

async function begin(deps: ConnectDeps, r: Fields, bearer: string | null): Promise<AccountAnswer> {
  const provider = deps.providers.find((key) => key === r.provider);
  if (provider === undefined) return refused('That is not a way to sign in here.', 'provider');
  const { purpose } = r;
  if (purpose !== 'sign-in' && purpose !== 'connect') return refused('A purpose is sign-in or connect.', 'purpose');
  const adapter = deps.adapters[provider];
  if (!adapter) return notSetUp(provider, purpose);
  let input: string | null = null;
  if (provider === 'atproto' && r.handle !== undefined && r.handle !== null) {
    input = typeof r.handle === 'string' ? handleOf(r.handle) : null;
    if (input === null) return refused(HANDLE_NONE, 'handle');
  }
  let account: string | null = null;
  if (purpose === 'connect') {
    account = await accountOf(deps, bearer);
    if (account === null) return SIGN_IN_FIRST;
  }
  const ip_key = await ipKey(deps.ip, deps.secret);
  if (ip_key === null) console.warn('connect: no IP key: the address limit is not counted for this ask');
  const counted = await deps.service.rpc<boolean>('connection_counted', { ip_key });
  if (counted !== true) return tooMany(purpose);
  const out = await timed((signal) => adapter.begin({ input, signal }));
  if ('refused' in out) return out.refused === 'notFound' ? refused(NOT_FOUND, 'handle') : silent(provider, purpose);
  const hold = deps.random();
  await deps.service.rpc('begin_connection', { state_key: await digest(out.state), hold_key: await digest(hold), provider, purpose, account, data: out.data });
  return { status: 200, body: { url: out.url, hold } };
}

async function finish(deps: ConnectDeps, r: Fields, bearer: string | null): Promise<AccountAnswer> {
  const { hold, params } = r;
  if (typeof hold !== 'string' || hold === '' || typeof params !== 'object' || params === null || Array.isArray(params)) return refused(UNFINISHED);
  const given = Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  if (!given.state) return refused(UNFINISHED);
  const attempt = await deps.service.rpc<Attempt | null>('take_connection', { state_key: await digest(given.state), hold_key: await digest(hold) });
  if (!attempt) return refused(UNFINISHED);
  const { provider, purpose, data } = attempt;
  // Before the provider is asked: only the account that began may finish connecting.
  if (purpose === 'connect') {
    const who = await accountOf(deps, bearer);
    if (who === null || who !== attempt.account) return refused(UNFINISHED);
  }
  const adapter = deps.adapters[provider];
  if (!adapter) return notSetUp(provider, purpose);
  const out = await timed((signal) => adapter.finish({ params: given, data, signal }));
  if ('refused' in out) {
    if (out.refused === 'noAnswer') return silent(provider, purpose);
    if (out.refused === 'failed') return refused(UNFINISHED);
    const { name } = PROVIDERS[provider];
    return refused(purpose === 'connect' ? `${name} was not connected, because it was canceled there.` : `Signing in with ${name} was canceled.`);
  }
  const { subject } = out;
  if (purpose === 'connect') {
    const fingerprint = await fingerprintOf(deps, provider, subject);
    return connected(await deps.service.rpc<Outcome>('connect_account', { account: attempt.account, provider, subject, fingerprint }), provider);
  }
  const found = await deps.service.rpc<{ login: string; email: string | null } | null>('connection_login', { provider, subject });
  if (!found) {
    const claim = deps.random();
    await deps.service.rpc('hold_claim', { claim_key: await digest(claim), provider, subject, fingerprint: await fingerprintOf(deps, provider, subject) });
    return { status: 200, body: { unknown: { provider, claim } } };
  }
  // Auth makes a login for an address with none, so it is asked only for an address the database named.
  if (typeof found.email !== 'string' || found.email === '') throw new Error('a connected login with no address');
  const session = await deps.auth.sessionFor(found.login, found.email);
  return 'refused' in session ? BARRED_ANSWER : signedIn(deps, session.session);
}

async function claim(deps: ConnectDeps, r: Fields, bearer: string | null): Promise<AccountAnswer> {
  const account = await accountOf(deps, bearer);
  if (account === null) return SIGN_IN_FIRST;
  // `account` names whom the claim is for, and the site always sends it: where the session is someone else's by the time
  // it is sent (another tab signed in), the claim is refused before it is spent. A request with none is taken as it is.
  if (r.account !== undefined && r.account !== account) return refused('Another account is signed in here now.', 'account');
  if (typeof r.claim !== 'string' || r.claim === '') return refused(FROM_SETTINGS);
  const claimed = await deps.service.rpc<{ provider: ProviderKey; outcome: Outcome } | null>('claim_connection', { account, claim_key: await digest(r.claim) });
  return claimed ? connected(claimed.outcome, claimed.provider) : refused(FROM_SETTINGS);
}

/** Works for a provider the instance no longer lists: a connection to it must still have its way out. */
async function disconnect(deps: ConnectDeps, r: Fields, bearer: string | null): Promise<AccountAnswer> {
  const { provider } = r;
  if (typeof provider !== 'string' || !Object.hasOwn(PROVIDERS, provider)) return refused('That is not a way to sign in here.', 'provider');
  const account = await accountOf(deps, bearer);
  if (account === null) return SIGN_IN_FIRST;
  await deps.service.rpc('disconnect_account', { account, provider });
  return { status: 200, body: { disconnected: provider } };
}

const ACTIONS = { begin, finish, claim, disconnect };

async function answer(deps: ConnectDeps, request: unknown, bearer: string | null): Promise<AccountAnswer> {
  const r = (typeof request === 'object' && request !== null ? request : {}) as Fields;
  const action = typeof r.action === 'string' && Object.hasOwn(ACTIONS, r.action) ? ACTIONS[r.action as keyof typeof ACTIONS] : null;
  return action ? action(deps, r, bearer) : refused('The actions are begin, finish, claim and disconnect.', 'action');
}

export function runConnect(deps: ConnectDeps, request: unknown, bearer: string | null): Promise<AccountAnswer> {
  return floored(deps.clock, async () => {
    // A body of our own, and nothing touched.
    if (!deps.lit) return failed(404, 'This is not open.');
    try {
      return await answer(deps, request, bearer);
    } catch (e) {
      const barred = barredAnswer(e);
      if (barred) return barred;
      console.error('connect failed', e instanceof AuthFailure ? e.message : named(e));
      return failed(503, DATABASE);
    }
  });
}
