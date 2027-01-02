/**
 * Acceptance for Task 5 of docs/plans/2027-01-01-connected-accounts-plan.md, cases 1 to 12: runConnect, over fakes handed in.
 * The adapters, Auth, a service database that answers each function of Task 2 and writes down every call, a player's database
 * that answers whoami, and a virtual clock. Keys are SHA-256 hex digests, as the plan says of state, the hold and the claim.
 *
 * Not decided by the Spec, so not asserted: the body of a 404 and of a 401; `field` on a refusal of finish or claim; the order
 * of the handle's check and the count; whether `purpose` other than the two, or a sessionFor that throws, is answered; the count's key; the fingerprint's spelling beyond `connect:`; whether
 * an adapter is asked when a connect attempt's finish comes with another account; and what the log says.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inspect } from 'node:util';
import { runConnect } from './core.ts';
import { ANSWER_FLOOR_MS, runAccount } from '../account/core.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import type { Provider } from './provider.ts';

type Deps = Parameters<typeof runConnect>[0];
type Db = Deps['service'];
type Key = Deps['providers'][number];

const SUBJECT = '80351110224678912';
const ADDRESS = 'player@example.test';
const HANDLE = 'alice.bsky.social';
const CODE = 'a-code-from-the-provider';
const STATE = 'state-of-the-attempt-0123456789';
const LOGIN = '00000000-0000-4000-8000-00000000000a';
const OTHER = '00000000-0000-4000-8000-00000000000b';
const BEARER = 'bearer-of-the-player';
const OTHER_BEARER = 'bearer-of-another';
const NO_ACCOUNT_BEARER = 'bearer-of-no-account';
const DATA = { verifier: 'kept-for-finish' };
const SESSION = { access_token: 'session-access-token', refresh_token: 'session-refresh-token', expires_in: 3600, user: { id: LOGIN, user_metadata: {} } };

const HANDLE_NONE = 'Type your whole handle, such as name.bsky.social.';
const NOT_FOUND = 'That handle could not be found. Check the spelling.';
const NOT_SET_UP = 'Signing in with Discord is not working right now. Use your email.';
const TOO_MANY = 'Too many tries from here. Try again within the hour, or use your email.';
const HELD = 'That Discord account is already connected to another account here.';
const FULL = 'Your account already has a Discord account connected. Disconnect it first.';
const UNFINISHED = 'That did not finish. Start again.';
const FROM_SETTINGS = 'That did not finish. Connect it from Settings.';
const DATABASE = 'That could not be done right now. Try again.';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

type Began = Awaited<ReturnType<Provider['begin']>>;
type Finished = Awaited<ReturnType<Provider['finish']>>;

interface Options {
  lit?: boolean;
  providers?: Key[];
  /** Providers listed with no adapter. */
  missing?: Key[];
  began?: Began;
  finished?: Finished;
  /** What connection_counted answers. */
  counted?: boolean;
  /** What connection_login answers. */
  login?: { login: string; email: string } | null;
  /** What connect_account answers. */
  outcome?: 'connected' | 'same' | 'held' | 'full';
  /** What claim_connection answers. */
  claimed?: { provider: Key; outcome: 'connected' | 'same' | 'held' | 'full' } | null;
  removed?: boolean;
  session?: 'session' | 'barred';
  noteThrows?: boolean;
  /** The service function that throws a database error. */
  broken?: string;
}

/** Every line logged while runConnect ran, over the whole file. */
const logs: string[] = [];
const METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const;

function world(o: Options = {}) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  /** Every call to anything, in order. */
  const log: string[] = [];
  const begins: { provider: Key; input: string | null }[] = [];
  const finishes: { provider: Key; params: Readonly<Record<string, string>>; data: unknown }[] = [];
  const sessions: { login: string; email: string }[] = [];
  const attempts = new Map<string, { hold: string; kept: Record<string, unknown> }>();
  let randoms = 0;
  const made: string[] = [];

  const adapter = (key: Key): Provider => ({
    begin: async ({ input }) => {
      log.push(`begin:${key}`);
      begins.push({ provider: key, input });
      return o.began ?? { url: `https://${key}.test/authorize?state=${STATE}`, state: STATE, data: DATA };
    },
    finish: async ({ params, data }) => {
      log.push(`finish:${key}`);
      finishes.push({ provider: key, params, data });
      return o.finished ?? { subject: SUBJECT };
    },
  });
  const providers: Key[] = o.providers ?? ['atproto', 'discord'];
  const adapters: Deps['adapters'] = {};
  for (const key of providers) if (!o.missing?.includes(key)) adapters[key] = adapter(key);

  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      log.push(`rpc:${fn}`);
      calls.push({ fn, args });
      if (o.broken === fn) {
        throw new DatabaseError(`${fn}: duplicate key value (Key (subject)=(${SUBJECT}) of ${ADDRESS})`, '23505', 409, 'duplicate key value');
      }
      if (fn === 'connection_counted') return (o.counted ?? true) as T;
      if (fn === 'begin_connection') {
        attempts.set(String(args.state_key), { hold: String(args.hold_key), kept: { provider: args.provider, purpose: args.purpose, account: args.account, data: JSON.parse(JSON.stringify(args.data)) } });
        return null as T;
      }
      if (fn === 'take_connection') {
        const found = attempts.get(String(args.state_key));
        if (!found || found.hold !== args.hold_key) return null as T;
        attempts.delete(String(args.state_key));
        return found.kept as T;
      }
      if (fn === 'connection_login') return (o.login === undefined ? { login: LOGIN, email: ADDRESS } : o.login) as T;
      if (fn === 'connect_account') return (o.outcome ?? 'connected') as T;
      if (fn === 'claim_connection') return (o.claimed === undefined ? { provider: 'discord', outcome: 'connected' } : o.claimed) as T;
      if (fn === 'disconnect_account') return (o.removed ?? true) as T;
      if (fn === 'note_network') {
        if (o.noteThrows) throw new Error(`no network for ${ADDRESS}`);
        return 0 as T;
      }
      return null as T;
    },
  };
  const accounts: Record<string, string> = { [BEARER]: LOGIN, [OTHER_BEARER]: OTHER, [SESSION.access_token]: LOGIN };
  const player = (token: string): Db => ({
    rpc: async <T>(fn: string) => {
      log.push(`player:${fn}`);
      return (fn === 'whoami' ? accounts[token] ?? null : {}) as T;
    },
  });
  const auth: Deps['auth'] = {
    sessionFor: async (login, email) => {
      log.push('auth:sessionFor');
      sessions.push({ login, email });
      return o.session === 'barred' ? { refused: 'barred' } : { session: SESSION };
    },
  };
  const deps: Deps = {
    lit: o.lit ?? true,
    providers,
    adapters,
    auth,
    service,
    player,
    clock,
    ip: '203.0.113.7',
    secret: 'a-long-test-secret',
    random: () => {
      const value = `random-${++randoms}-${'Zq'.repeat(20)}`;
      made.push(value);
      return value;
    },
  };

  /** One request, with what it logs written down, held to the floor. */
  const ask = async (request: unknown, bearer: string | null = null) => {
    const real = METHODS.map((m) => console[m]);
    for (const m of METHODS) console[m] = (...said: unknown[]) => { logs.push(said.map((s) => (typeof s === 'string' ? s : inspect(s, { depth: 6 }))).join(' ')); };
    const start = now;
    try {
      const out = await runConnect(deps, request, bearer);
      assert.equal(now - start, ANSWER_FLOOR_MS, `held to the floor: ${JSON.stringify(request)}`);
      return { status: out.status, body: out.body as Record<string, any> };
    } finally {
      METHODS.forEach((m, i) => { console[m] = real[i]!; });
    }
  };

  /** Begins an attempt and gives the finish request for it. */
  const begin = async (purpose: 'sign-in' | 'connect' = 'sign-in', provider: Key = 'discord', bearer: string | null = purpose === 'connect' ? BEARER : null) => {
    const out = await ask({ action: 'begin', provider, purpose }, bearer);
    assert.equal(out.status, 200, JSON.stringify(out.body));
    return { action: 'finish', hold: out.body.hold as string, params: { state: STATE, code: CODE } };
  };
  const named = (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);
  return { ask, begin, calls, log, begins, finishes, sessions, attempts, made, named };
}

const said = (out: { status: number; body: Record<string, any> }) => ({ status: out.status, error: out.body.error });
const onField = (out: { status: number; body: Record<string, any> }) => ({ status: out.status, field: out.body.field, error: out.body.error });

test('1. Dark: every action is 404 and nothing is called', async () => {
  for (const request of [
    { action: 'begin', provider: 'discord', purpose: 'sign-in' },
    { action: 'finish', hold: 'a-hold', params: { state: STATE, code: CODE } },
    { action: 'claim', claim: 'a-claim' },
    { action: 'disconnect', provider: 'discord' },
  ]) {
    const w = world({ lit: false });
    assert.equal((await w.ask(request, BEARER)).status, 404, request.action);
    assert.deepEqual(w.log, [], request.action);
  }
});

test('2. Begin: the url and a hold, counted first, and an attempt kept under digests', async () => {
  const w = world();
  const out = await w.ask({ action: 'begin', provider: 'discord', purpose: 'sign-in' });
  assert.equal(out.status, 200);
  assert.deepEqual(Object.keys(out.body).sort(), ['hold', 'url']);
  assert.equal(out.body.url, `https://discord.test/authorize?state=${STATE}`);
  const hold = out.body.hold as string;
  assert.ok(typeof hold === 'string' && hold.length > 0);
  assert.equal(w.calls[0]?.fn, 'connection_counted');
  assert.ok(w.log.indexOf('rpc:connection_counted') < w.log.indexOf('begin:discord'), w.log.join(', '));
  const [kept] = w.named('begin_connection');
  assert.equal(w.named('begin_connection').length, 1);
  assert.equal(kept!.provider, 'discord');
  assert.equal(kept!.purpose, 'sign-in');
  assert.equal(kept!.account, null);
  assert.deepEqual(kept!.data, DATA);
  assert.equal(kept!.state_key, sha(STATE));
  assert.equal(kept!.hold_key, sha(hold));
  assert.ok(!JSON.stringify(w.calls).includes(hold), 'the database saw the hold as it is');
});

test('2. Begin: an atproto handle goes through handleOf, and none is null', async () => {
  for (const [request, input] of [
    [{ handle: '  @Alice.Bsky.Social ' }, HANDLE],
    [{ handle: `https://bsky.app/profile/${HANDLE}` }, HANDLE],
    [{}, null],
    [{ handle: null }, null],
  ] as const) {
    const w = world();
    const out = await w.ask({ action: 'begin', provider: 'atproto', purpose: 'sign-in', ...request });
    assert.equal(out.status, 200, JSON.stringify(request));
    assert.deepEqual(w.begins, [{ provider: 'atproto', input }], JSON.stringify(request));
  }
});

test('3. Refused: a provider the instance does not list', async () => {
  const w = world({ providers: ['discord'] });
  const out = await w.ask({ action: 'begin', provider: 'atproto', purpose: 'sign-in' });
  assert.equal(out.status, 400);
  assert.equal(out.body.field, 'provider');
  assert.equal(w.named('begin_connection').length, 0);
});

test('3. Refused: a handle that is none, one not found, and no answer', async () => {
  const none = world();
  assert.deepEqual(onField(await none.ask({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: 'name' })), { status: 400, field: 'handle', error: HANDLE_NONE });
  assert.equal(none.named('begin_connection').length, 0);

  const lost = world({ began: { refused: 'notFound' } });
  assert.deepEqual(onField(await lost.ask({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: HANDLE })), { status: 400, field: 'handle', error: NOT_FOUND });
  assert.equal(lost.named('begin_connection').length, 0);

  const silent = world({ began: { refused: 'noAnswer' } });
  assert.deepEqual(said(await silent.ask({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: HANDLE })), { status: 503, error: 'Bluesky did not answer. Try again, or use your email.' });
  assert.equal(silent.named('begin_connection').length, 0);
});

test('3. Refused: a provider with no adapter, and too many tries', async () => {
  const unset = world({ missing: ['discord'] });
  assert.deepEqual(said(await unset.ask({ action: 'begin', provider: 'discord', purpose: 'sign-in' })), { status: 503, error: NOT_SET_UP });
  assert.equal(unset.named('begin_connection').length, 0);

  const over = world({ counted: false });
  assert.deepEqual(said(await over.ask({ action: 'begin', provider: 'discord', purpose: 'sign-in' })), { status: 429, error: TOO_MANY });
  assert.deepEqual(over.begins, []);
  assert.equal(over.named('begin_connection').length, 0);
});

test('4. Begin to connect: the attempt is bound to the account that asks', async () => {
  const w = world();
  const out = await w.ask({ action: 'begin', provider: 'discord', purpose: 'connect' }, BEARER);
  assert.equal(out.status, 200);
  const [kept] = w.named('begin_connection');
  assert.equal(kept!.purpose, 'connect');
  assert.equal(kept!.account, LOGIN);
});

test('4. Begin to connect: with no account it is 401 and nothing is begun', async () => {
  for (const bearer of [null, NO_ACCOUNT_BEARER]) {
    const w = world();
    assert.equal((await w.ask({ action: 'begin', provider: 'discord', purpose: 'connect' }, bearer)).status, 401, String(bearer));
    assert.equal(w.named('begin_connection').length, 0, String(bearer));
  }
});

test('5. Finish signs in a connected subject, and notes the network', async () => {
  const w = world();
  const request = await w.begin();
  const out = await w.ask(request);
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { session: SESSION, account: true });
  assert.deepEqual(w.named('take_connection'), [{ state_key: sha(STATE), hold_key: sha(request.hold) }]);
  assert.deepEqual(w.finishes, [{ provider: 'discord', params: { state: STATE, code: CODE }, data: DATA }]);
  assert.deepEqual(w.named('connection_login'), [{ provider: 'discord', subject: SUBJECT }]);
  assert.deepEqual(w.sessions, [{ login: LOGIN, email: ADDRESS }]);
  assert.deepEqual(w.named('note_network').map((a) => a.login), [LOGIN]);
});

test('5. Finish signs in all the same where note_network throws', async () => {
  const w = world({ noteThrows: true });
  const out = await w.ask(await w.begin());
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { session: SESSION, account: true });
  assert.equal(w.named('note_network').length, 1);
});

test("6. Finish, barred: 403 with the body a barred code gives", async () => {
  let now = 0;
  const code = await runAccount({
    auth: { requestCode: async () => {}, verifyCode: async () => ({ refused: 'barred' }), verifyLink: async () => ({ refused: 'barred' }) },
    service: { rpc: async <T>() => null as T },
    player: () => ({ rpc: async <T>() => null as T }),
    clock: { now: () => now, sleep: async (ms: number) => { now += ms; } },
    site: 'https://board.test',
  }, { action: 'verifyCode', email: ADDRESS, code: '123456' });
  assert.equal(code.status, 403);

  const w = world({ session: 'barred' });
  const out = await w.ask(await w.begin());
  assert.equal(out.status, 403);
  assert.deepEqual(out.body, code.body);
});

test("7. Finish, nobody's: a claim, and only its digest is kept", async () => {
  const w = world({ login: null });
  const out = await w.ask(await w.begin());
  assert.equal(out.status, 200);
  assert.deepEqual(Object.keys(out.body), ['unknown']);
  assert.deepEqual(Object.keys(out.body.unknown).sort(), ['claim', 'provider']);
  assert.equal(out.body.unknown.provider, 'discord');
  const claim = out.body.unknown.claim as string;
  assert.ok(typeof claim === 'string' && claim.length > 0);
  const [held] = w.named('hold_claim');
  assert.equal(w.named('hold_claim').length, 1);
  assert.equal(held!.claim_key, sha(claim));
  assert.equal(held!.provider, 'discord');
  assert.equal(held!.subject, SUBJECT);
  assert.ok(String(held!.fingerprint).startsWith('connect:'), String(held!.fingerprint));
  assert.ok(!JSON.stringify(w.calls).includes(claim), 'the database saw the claim as it is');
  assert.deepEqual(w.sessions, []);
});

test('8. Finish, connects: with the same account, connected and same', async () => {
  for (const outcome of ['connected', 'same'] as const) {
    const w = world({ outcome });
    const out = await w.ask(await w.begin('connect'), BEARER);
    assert.equal(out.status, 200, outcome);
    assert.deepEqual(out.body, { connected: 'discord' }, outcome);
    const [row] = w.named('connect_account');
    assert.equal(row!.account, LOGIN);
    assert.equal(row!.provider, 'discord');
    assert.equal(row!.subject, SUBJECT);
    assert.ok(String(row!.fingerprint).startsWith('connect:'), String(row!.fingerprint));
    assert.deepEqual(w.sessions, [], outcome);
  }
});

test('8. Finish, connects: held and full are said', async () => {
  for (const [outcome, error] of [['held', HELD], ['full', FULL]] as const) {
    const w = world({ outcome });
    assert.deepEqual(said(await w.ask(await w.begin('connect'), BEARER)), { status: 400, error }, outcome);
    assert.equal(w.named('connect_account').length, 1, outcome);
  }
});

test("8. Finish, connects: with another account's bearer, or none, nothing is connected", async () => {
  for (const bearer of [OTHER_BEARER, NO_ACCOUNT_BEARER, null]) {
    const w = world();
    assert.deepEqual(said(await w.ask(await w.begin('connect'), bearer)), { status: 400, error: UNFINISHED }, String(bearer));
    assert.equal(w.named('connect_account').length, 0, String(bearer));
    assert.deepEqual(w.sessions, [], String(bearer));
    assert.equal(w.named('hold_claim').length, 0, String(bearer));
  }
});

test('9. Finish, refused: an attempt that is not this browser\'s, used, or lapsed asks no adapter', async () => {
  const other = world();
  const request = await other.begin();
  assert.deepEqual(said(await other.ask({ ...request, hold: 'another-browser-hold' })), { status: 400, error: UNFINISHED });
  assert.deepEqual(other.finishes, []);
  assert.deepEqual(other.sessions, []);
  assert.equal(other.named('hold_claim').length, 0);

  const used = world();
  const again = await used.begin();
  assert.equal((await used.ask(again)).status, 200);
  assert.deepEqual(said(await used.ask(again)), { status: 400, error: UNFINISHED });
  assert.equal(used.finishes.length, 1);
  assert.equal(used.sessions.length, 1);
});

/** Finishes an attempt whose adapter refuses, and holds that nothing came of it. */
async function refusedBy(refusal: 'canceled' | 'failed' | 'noAnswer', purpose: 'sign-in' | 'connect') {
  const w = world({ finished: { refused: refusal } });
  const out = await w.ask(await w.begin(purpose), purpose === 'connect' ? BEARER : null);
  assert.deepEqual(w.sessions, [], `${refusal} ${purpose}: a session`);
  assert.equal(w.named('hold_claim').length, 0, `${refusal} ${purpose}: a claim`);
  assert.equal(w.named('connect_account').length, 0, `${refusal} ${purpose}: a connection`);
  return said(out);
}

test('9. Finish, refused: canceled says which was meant', async () => {
  assert.deepEqual(await refusedBy('canceled', 'connect'), { status: 400, error: 'Discord was not connected, because it was canceled there.' });
  assert.deepEqual(await refusedBy('canceled', 'sign-in'), { status: 400, error: 'Signing in with Discord was canceled.' });
});

test('9. Finish, refused: failed and no answer', async () => {
  for (const purpose of ['sign-in', 'connect'] as const) {
    assert.deepEqual(await refusedBy('failed', purpose), { status: 400, error: UNFINISHED });
    assert.deepEqual(await refusedBy('noAnswer', purpose), { status: 503, error: purpose === 'connect' ? 'Discord did not answer. Try again.' : 'Discord did not answer. Try again, or use your email.' });
  }
});

test('10. Claim: connected and same, by the claim\'s digest', async () => {
  for (const outcome of ['connected', 'same'] as const) {
    const w = world({ claimed: { provider: 'discord', outcome } });
    const out = await w.ask({ action: 'claim', claim: 'the-claim-as-it-was-given' }, BEARER);
    assert.equal(out.status, 200, outcome);
    assert.deepEqual(out.body, { connected: 'discord' }, outcome);
    assert.deepEqual(w.named('claim_connection'), [{ account: LOGIN, claim_key: sha('the-claim-as-it-was-given') }]);
  }
});

test('10. Claim: held, full, and a claim that is gone', async () => {
  for (const [claimed, error] of [
    [{ provider: 'discord', outcome: 'held' }, HELD],
    [{ provider: 'discord', outcome: 'full' }, FULL],
    [null, FROM_SETTINGS],
  ] as const) {
    const w = world({ claimed });
    assert.deepEqual(said(await w.ask({ action: 'claim', claim: 'a-claim' }, BEARER)), { status: 400, error }, error);
  }
});

test('10. Claim: with no account it is 401 and the claim is not spent', async () => {
  for (const bearer of [null, NO_ACCOUNT_BEARER]) {
    const w = world();
    assert.equal((await w.ask({ action: 'claim', claim: 'a-claim' }, bearer)).status, 401, String(bearer));
    assert.equal(w.named('claim_connection').length, 0, String(bearer));
  }
});

test('11. Disconnect: 200 whether or not there was one', async () => {
  for (const removed of [true, false]) {
    const w = world({ removed });
    const out = await w.ask({ action: 'disconnect', provider: 'discord' }, BEARER);
    assert.equal(out.status, 200, String(removed));
    assert.deepEqual(out.body, { disconnected: 'discord' });
    assert.deepEqual(w.named('disconnect_account'), [{ account: LOGIN, provider: 'discord' }]);
  }
});

test('11. Disconnect: a provider the instance no longer lists', async () => {
  const w = world({ providers: ['atproto'] });
  const out = await w.ask({ action: 'disconnect', provider: 'discord' }, BEARER);
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(out.body, { disconnected: 'discord' });
  assert.deepEqual(w.named('disconnect_account'), [{ account: LOGIN, provider: 'discord' }]);
});

test('11. Disconnect: with no bearer it is 401', async () => {
  const w = world();
  assert.equal((await w.ask({ action: 'disconnect', provider: 'discord' }, null)).status, 401);
  assert.equal(w.named('disconnect_account').length, 0);
});

test('12. A database error is 503, said plainly', async () => {
  for (const [broken, purpose, login] of [
    ['connection_counted', null, undefined], ['begin_connection', null, undefined], ['take_connection', 'sign-in', undefined],
    ['connection_login', 'sign-in', undefined], ['hold_claim', 'sign-in', null], ['connect_account', 'connect', undefined],
    ['claim_connection', null, undefined], ['disconnect_account', null, undefined],
  ] as const) {
    const w = world({ broken, ...(login === null ? { login } : {}) });
    const request = broken === 'claim_connection' ? { action: 'claim', claim: 'a-claim' }
      : broken === 'disconnect_account' ? { action: 'disconnect', provider: 'discord' }
      : purpose === null ? { action: 'begin', provider: 'discord', purpose: 'sign-in' }
      : await w.begin(purpose);
    assert.deepEqual(said(await w.ask(request, BEARER)), { status: 503, error: DATABASE }, broken);
  }
});

test('12. Nothing logged holds a subject, handle, hold, claim, code, session or address', async () => {
  logs.length = 0;
  const secrets = [SUBJECT, HANDLE, CODE, ADDRESS, SESSION.access_token, SESSION.refresh_token, BEARER];
  const run = async (o: Options, go: (w: ReturnType<typeof world>) => Promise<unknown>) => {
    const w = world(o);
    await go(w);
    secrets.push(...w.made);
  };
  const signIn = async (w: ReturnType<typeof world>) => {
    const request = await w.begin();
    secrets.push(request.hold);
    const out = await w.ask(request);
    if (out.body.unknown) secrets.push(out.body.unknown.claim as string);
  };
  const connect = async (w: ReturnType<typeof world>) => w.ask(await w.begin('connect'), BEARER);

  await run({}, signIn);
  await run({ noteThrows: true }, signIn);
  await run({ session: 'barred' }, signIn);
  await run({ login: null }, signIn);
  for (const outcome of ['connected', 'same', 'held', 'full'] as const) await run({ outcome }, connect);
  for (const refused of ['canceled', 'failed', 'noAnswer'] as const) await run({ finished: { refused } }, signIn);
  for (const refused of ['notFound', 'noAnswer'] as const) await run({ began: { refused } }, (w) => w.ask({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: HANDLE }));
  await run({}, (w) => w.ask({ action: 'claim', claim: 'a-claim-nobody-may-read' }, BEARER));
  await run({}, (w) => w.ask({ action: 'disconnect', provider: 'discord' }, BEARER));
  secrets.push('a-claim-nobody-may-read');
  for (const broken of ['take_connection', 'connection_login', 'connect_account', 'hold_claim']) {
    await run({ broken, ...(broken === 'hold_claim' ? { login: null } : {}) }, broken === 'connect_account' ? connect : signIn);
  }
  await run({ broken: 'claim_connection' }, (w) => w.ask({ action: 'claim', claim: 'a-claim-nobody-may-read' }, BEARER));

  for (const line of logs) for (const secret of secrets) assert.ok(!line.includes(secret), `logged ${secret}: ${line}`);
});
