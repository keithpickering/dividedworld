/** What core.acceptance.test.ts does not hold of runConnect: the order of the checks, requests out of shape, the time limit on a provider, the fingerprint and the log. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { CALL_MS, runConnect, type ConnectDeps } from './core.ts';
import { AuthFailure } from '../_shared/gotrue.ts';
import { DatabaseError, TransportError } from '../_shared/rpc.ts';
import { network } from './test-network.ts';
import type { Provider } from './provider.ts';

const SESSION = { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'L' } };
const DATABASE = { status: 503, body: { error: 'That could not be done right now. Try again.' } };
const UNFINISHED = { status: 400, body: { error: 'That did not finish. Start again.' } };
const SIGN_IN = { status: 401, body: { error: 'Sign in first.' } };
const BEGIN = { action: 'begin', provider: 'discord', purpose: 'sign-in' };
const FINISH = { action: 'finish', hold: 'a-hold', params: { state: 's' } };

interface Options {
  /** What each service function answers, or throws where it is an Error. */
  answers?: Record<string, unknown>;
  adapter?: Partial<Provider>;
  adapters?: ConnectDeps['adapters'];
  /** What whoami answers, or throws. */
  who?: unknown;
  sessionFor?: ConnectDeps['auth']['sessionFor'];
}

function world(o: Options = {}) {
  let now = 0;
  const calls: [string, Record<string, unknown>][] = [];
  const answers: Record<string, unknown> = { connection_counted: true, take_connection: { provider: 'discord', purpose: 'sign-in', account: null, data: 'd' }, connection_login: null, ...o.answers };
  const answered = <T>(value: unknown) => { if (value instanceof Error) throw value; return value as T; };
  const adapter: Provider = { begin: async () => ({ url: 'https://p.test/', state: 's', data: 'd' }), finish: async () => ({ subject: '42' }), ...o.adapter };
  const deps: ConnectDeps = {
    lit: true,
    providers: ['atproto', 'discord'],
    adapters: o.adapters ?? { atproto: adapter, discord: adapter },
    auth: { sessionFor: o.sessionFor ?? (async () => ({ session: SESSION })) },
    service: { rpc: async <T>(fn: string, args: Record<string, unknown>) => { calls.push([fn, args]); return answered<T>(answers[fn] ?? null); } },
    player: () => ({ rpc: async <T>(fn: string) => { calls.push([fn, {}]); return answered<T>(fn === 'whoami' ? ('who' in o ? o.who : 'A') : {}); } }),
    clock: { now: () => now, sleep: async (ms) => { now += ms; } },
    secret: 'a-secret',
    random: () => 'random',
  };
  const logs: unknown[][] = [];
  const ask = async (request: unknown, bearer: string | null = null) => {
    const real = console.error;
    console.error = (...a: unknown[]) => { logs.push(a); };
    try { return await runConnect(deps, request, bearer); } finally { console.error = real; }
  };
  return { ask, calls, logs, deps, names: () => calls.map(([fn]) => fn) };
}

test('begin checks the provider, the purpose, the adapter, the handle, the account and then the count', async () => {
  const onField = async (request: Record<string, unknown>, field: string, o: Options = {}) => {
    const w = world(o);
    const out = await w.ask({ action: 'begin', ...request });
    assert.deepEqual([out.status, (out.body as { field?: string }).field], [400, field], JSON.stringify(request));
    assert.deepEqual(w.calls, []);
  };
  for (const provider of [undefined, 5, 'google', 'toString']) await onField({ provider, purpose: 'nothing' }, 'provider');
  await onField({ provider: 'discord', purpose: 'nothing' }, 'purpose', { adapters: {} });
  const bad = { provider: 'atproto', purpose: 'connect', handle: 'name' };
  assert.equal((await world({ adapters: {} }).ask({ action: 'begin', ...bad })).status, 503);
  await onField(bad, 'handle');
  await onField({ ...bad, handle: 5 }, 'handle');
  await onField({ ...bad, handle: '' }, 'handle');
  const w = world();
  assert.deepEqual(await w.ask({ ...BEGIN, purpose: 'connect' }), SIGN_IN);
  assert.deepEqual(w.calls, []);
});

test('a request out of shape is refused before the database is asked', async () => {
  for (const request of [null, 'begin', {}, { action: 'toString' }]) {
    const w = world();
    assert.deepEqual(await w.ask(request, 'b'), { status: 400, body: { field: 'action', error: 'The actions are begin, finish, claim and disconnect.' } }, JSON.stringify(request));
    assert.deepEqual(w.calls, []);
  }
  for (const more of [{ hold: 5 }, { hold: '' }, { params: null }, { params: 'state=s' }, { params: ['s'] }, { params: {} }, { params: { state: 5 } }, { params: { state: '' } }]) {
    const w = world();
    assert.deepEqual(await w.ask({ ...FINISH, ...more }), UNFINISHED, JSON.stringify(more));
    assert.deepEqual(w.calls, []);
  }
  for (const claim of [undefined, '', 5]) {
    const w = world();
    assert.deepEqual(await w.ask({ action: 'claim', claim }, 'b'), { status: 400, body: { error: 'That did not finish. Connect it from Settings.' } });
    assert.deepEqual(w.names(), ['whoami']);
    assert.deepEqual(await world().ask({ action: 'claim', claim }), SIGN_IN);
  }
  for (const provider of [undefined, 5, 'google', 'toString', '__proto__']) {
    const w = world();
    const out = await w.ask({ action: 'disconnect', provider }, 'b');
    assert.deepEqual([out.status, (out.body as { field?: string }).field], [400, 'provider'], String(provider));
    assert.deepEqual(w.calls, []);
  }
});

test("only a param that is text reaches the adapter", async () => {
  let given: unknown;
  const w = world({ adapter: { finish: async ({ params }) => { given = params; return { refused: 'failed' }; } } });
  await w.ask({ ...FINISH, params: { state: 's', code: 'c', n: 5, o: {}, a: ['x'] } });
  assert.deepEqual(given, { state: 's', code: 'c' });
});

test('a provider that has lost its adapter since the attempt began says it is not working', async () => {
  const w = world({ adapters: {} });
  assert.deepEqual(await w.ask(FINISH), { status: 503, body: { error: 'Signing in with Discord is not working right now. Use your email.' } });
});

test('a claim named for an account is taken only under that account, and refused before it is spent', async () => {
  const claimed = { claim_connection: { provider: 'discord', outcome: 'connected' } };
  const elsewhere = { status: 400, body: { field: 'account', error: 'Another account is signed in here now.' } };
  for (const account of ['B', '', 'a', 5, null, false, ['A'], { id: 'A' }]) {
    const w = world({ answers: claimed });
    assert.deepEqual(await w.ask({ action: 'claim', claim: 'c', account }, 'b'), elsewhere, JSON.stringify(account));
    assert.deepEqual(w.names(), ['whoami']);
  }
  const w = world({ answers: claimed });
  assert.deepEqual(await w.ask({ action: 'claim', claim: 'c', account: 'A' }, 'b'), { status: 200, body: { connected: 'discord' } });
  assert.deepEqual(w.names(), ['whoami', 'claim_connection']);
  assert.deepEqual(await world().ask({ action: 'claim', claim: 'c', account: 'A' }), SIGN_IN);
});

test('a begin with no network address is not limited, is warned of in words that name nothing, and goes on', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const w = world();
  assert.equal((await w.ask(BEGIN)).status, 200);
  assert.deepEqual(w.calls[0], ['connection_counted', { ip_key: null }]);
  assert.deepEqual(warned.mock.calls.map((c) => c.arguments), [['connect: no IP key: the address limit is not counted for this ask']]);
});

test('a barred account is refused a connection as a barred code is', async () => {
  const barred = new DatabaseError('connect_account: barred', 'P0001', 400, 'this account is barred', 'kayfabb.barred');
  const answer = { status: 403, body: { error: 'this account is barred', hint: 'kayfabb.barred' } };
  const connect = world({ answers: { take_connection: { provider: 'discord', purpose: 'connect', account: 'A', data: 'd' }, connect_account: barred } });
  assert.deepEqual(await connect.ask(FINISH, 'b'), answer);
  assert.deepEqual(await world({ answers: { claim_connection: barred } }).ask({ action: 'claim', claim: 'c' }, 'b'), answer);
});

test('a session the database refuses is no account; any other failure of whoami is not', async () => {
  const refused = new DatabaseError('whoami: JWT expired', 'PGRST301', 401);
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.deepEqual(await world({ who: refused }).ask({ action: 'claim', claim: 'c' }, 'b'), SIGN_IN);
  } finally { console.warn = warn; }
  assert.deepEqual(await world({ who: new DatabaseError('whoami: down', 'XX000', 500) }).ask({ action: 'claim', claim: 'c' }, 'b'), DATABASE);
});

test('a connect attempt with no account of its own connects nothing', async () => {
  const w = world({ who: null, answers: { take_connection: { provider: 'discord', purpose: 'connect', account: null, data: 'd' } } });
  assert.deepEqual(await w.ask(FINISH, 'b'), UNFINISHED);
  assert.ok(!w.names().includes('connect_account'));
});

test('a login with no address is never asked of Auth, which would make one', async () => {
  for (const email of [null, '', undefined]) {
    let asked = 0;
    const w = world({ answers: { connection_login: { login: 'L', email } }, sessionFor: async () => { asked++; return { session: SESSION }; } });
    assert.deepEqual(await w.ask(FINISH), DATABASE);
    assert.equal(asked, 0);
  }
});

test("the fingerprint is the HMAC of the provider and the subject under the function's secret", async () => {
  const of = async (provider: string) => {
    const w = world({ answers: { take_connection: { provider, purpose: 'sign-in', account: null, data: 'd' } } });
    await w.ask(FINISH);
    return w.calls.find(([fn]) => fn === 'hold_claim')![1].fingerprint;
  };
  const expected = (provider: string) => `connect:${createHmac('sha256', 'a-secret').update(`${provider}:42`).digest('hex')}`;
  assert.equal(await of('discord'), expected('discord'));
  assert.equal(await of('atproto'), expected('atproto'));
});

test('a failure is logged by what failed alone, never its words', async () => {
  const cases: [Options, string][] = [
    [{ answers: { connection_login: new DatabaseError('connection_login: duplicate (a@b.c)', '23505', 409) } }, 'connection_login [23505]'],
    [{ answers: { connection_login: new TransportError('connection_login: no answer after 4 attempt(s): a@b.c') } }, 'connection_login'],
    [{ adapter: { finish: async () => { throw new RangeError('a@b.c'); } } }, 'RangeError'],
    [{ answers: { connection_login: { login: 'L', email: 'a@b.c' } }, sessionFor: async () => { throw new AuthFailure('verify', 500); } }, 'auth verify answered 500'],
  ];
  for (const [options, line] of cases) {
    const w = world(options);
    assert.deepEqual(await w.ask(FINISH), DATABASE, line);
    assert.deepEqual(w.logs, [['connect failed', line]]);
  }
});

/** Asks with the clock of setTimeout held, and gives the answer once `reached` says the provider was asked and the limit has passed. */
async function pastTheLimit(t: TestContext, ask: () => Promise<unknown>, reached: () => boolean) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let out: unknown;
  const done = ask().then((a) => { out = a; });
  while (!reached()) await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(CALL_MS - 1);
  await new Promise((r) => setImmediate(r));
  assert.equal(out, undefined, 'answered before the limit');
  t.mock.timers.tick(1);
  await done;
  return out;
}

test('someone signed in who is connecting one is not told to use their email', async () => {
  const connecting = { ...BEGIN, purpose: 'connect' };
  const down = { begin: async () => ({ refused: 'noAnswer' as const }), finish: async () => ({ refused: 'noAnswer' as const }) };
  const attempt = { take_connection: { provider: 'discord', purpose: 'connect', account: 'A', data: 'd' } };
  const says = async (o: Parameters<typeof world>[0], body: unknown, status: number, error: string) => assert.deepEqual(await world(o).ask(body, 'b'), { status, body: { error } });
  await says({ adapter: down }, connecting, 503, 'Discord did not answer. Try again.');
  await says({ adapter: down, answers: attempt }, FINISH, 503, 'Discord did not answer. Try again.');
  await says({ adapters: {} }, connecting, 503, 'Connecting Discord is not working right now.');
  await says({ adapters: {}, answers: attempt }, FINISH, 503, 'Connecting Discord is not working right now.');
  await says({ answers: { connection_counted: false } }, connecting, 429, 'Too many tries from here. Try again within the hour.');
});

const silent = { status: 503, body: { error: 'Discord did not answer. Try again, or use your email.' } };
for (const step of ['begin', 'finish'] as const) {
  for (const heeds of [true, false]) {
    test(`${step} ends at ${CALL_MS} ms where the adapter ${heeds ? 'heeds' : 'ignores'} the signal`, async (t) => {
      let signal: AbortSignal | undefined;
      const hang = (o: { signal?: AbortSignal }) => new Promise<never>((_, reject) => {
        signal = o.signal;
        if (heeds) o.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
      const w = world({ adapter: { [step]: hang } });
      assert.deepEqual(await pastTheLimit(t, () => w.ask(step === 'begin' ? BEGIN : FINISH), () => signal !== undefined), silent);
      assert.equal(signal?.aborted, true);
      assert.ok(!w.names().some((fn) => fn === 'begin_connection' || fn === 'hold_claim'));
    });
  }
}

test('a step that answers leaves no limit running behind it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal: AbortSignal | undefined;
  const w = world({ adapter: { begin: async (o) => { signal = o.signal; return { url: 'https://p.test/', state: 's', data: 'd' }; } } });
  assert.equal(((await w.ask(BEGIN)) as { status: number }).status, 200);
  t.mock.timers.tick(CALL_MS);
  assert.equal(signal?.aborted, false);
});

test('a server that is slow at every request cannot keep a begin past the limit', async (t) => {
  const slow = network();
  let asked = false;
  // Each answer comes after four seconds: inside the five a request is given, so only the limit on the whole ends it.
  slow.state.override = () => new Promise((resolve) => { asked = true; setTimeout(() => resolve(undefined as never), 4_000); }) as never;
  const w = world({ adapters: { atproto: slow.adapter() } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let out: unknown;
  const done = w.ask({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: 'alice.test' }).then((a) => { out = a; });
  let ticked = 0;
  while (out === undefined && ticked < CALL_MS) {
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(500);
    ticked += 500;
  }
  await done;
  assert.ok(asked);
  assert.deepEqual(out, { status: 503, body: { error: 'Bluesky did not answer. Try again, or use your email.' } });
});
