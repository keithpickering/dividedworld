import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { discordProvider } from './discord.ts';

const TOKEN_URL = 'https://discord.com/api/v10/oauth2/token';
const ME_URL = 'https://discord.com/api/v10/users/@me';
const FAILED = { refused: 'failed' };
const NO = { refused: 'noAnswer' };

type Answer = () => Response | Promise<Response>;
interface Hit { url: string; headers: Headers; body: string; redirect: string; signal: AbortSignal }

const token: Answer = () => Response.json({ access_token: 'the-token', token_type: 'Bearer' });
const me: Answer = () => Response.json({ id: '42' });
const hang: Answer = () => new Promise<Response>(() => {});

function world(o: { token?: Answer; me?: Answer; random?: () => string } = {}) {
  const hits: Hit[] = [];
  const fetch = (async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
    const request = new Request(input, init);
    hits.push({ url: request.url, headers: request.headers, body: await request.text(), redirect: String(init?.redirect), signal: init!.signal! });
    return ((request.url === TOKEN_URL ? o.token ?? token : o.me ?? me))();
  }) as typeof globalThis.fetch;
  const make = () => discordProvider({ site: 'https://board.test', clientId: 'app-id', clientSecret: 'app-secret', fetch, random: o.random });
  return { hits, make, adapter: make() };
}
type World = ReturnType<typeof world>;

const finish = (w: World, params: Record<string, string> = { code: 'the-code' }, data: unknown = 'the-verifier', signal?: AbortSignal) =>
  w.adapter.finish({ params, data, signal });

/** What the adapter says on any console method: its lines begin `connect:`, which leaves out the runtime's own warnings. */
function said(t: TestContext) {
  const lines: unknown[][] = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'] as const) t.mock.method(console, method, (...a: unknown[]) => { if (String(a[0]).startsWith('connect:')) lines.push(a); });
  return lines;
}

const turns = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const watch = <T>(work: Promise<T>) => {
  const seen: { out?: T } = {};
  void work.then((out) => { seen.out = out; });
  return seen;
};

test('random gives the state, then the verifier, which is data', async () => {
  const values = ['the-state', 'the-verifier'];
  const out = await world({ random: () => values.shift()! }).adapter.begin({ input: null });
  assert.ok('url' in out);
  assert.equal(out.state, 'the-state');
  assert.equal(out.data, 'the-verifier');
  assert.ok(!out.url.includes('the-verifier'));
});

test('by default state and verifier are 43 base64url characters, and differ', async () => {
  const out = await world().adapter.begin({ input: null });
  assert.ok('url' in out);
  assert.match(out.state, /^[A-Za-z0-9_-]{43}$/);
  assert.match(out.data as string, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(out.state, out.data);
});

test('an adapter that never saw begin finishes it', async () => {
  const w = world();
  const out = await w.adapter.begin({ input: null });
  assert.ok('url' in out);
  assert.deepEqual(await w.make().finish({ params: { code: 'the-code' }, data: out.data }), { subject: '42' });
});

test('neither request follows a redirect, and each secret goes only where it must', async () => {
  const w = world();
  await finish(w);
  assert.deepEqual(w.hits.map((h) => h.redirect), ['error', 'error']);
  const [, second] = w.hits as [Hit, Hit];
  assert.equal(second.headers.get('accept'), 'application/json');
  const sent = JSON.stringify([second.url, [...second.headers], second.body]);
  for (const kept of ['app-secret', 'the-code', 'the-verifier']) assert.ok(!sent.includes(kept), kept);
});

test('both requests name the app as Discord asks', async () => {
  const w = world();
  await finish(w);
  assert.deepEqual(w.hits.map((h) => h.headers.get('user-agent')), Array(2).fill('DiscordBot (https://board.test, 1.0)'));
});

test('bad data, a bad error and no code fetch nothing and log nothing', async (t) => {
  const lines = said(t);
  const w = world();
  for (const data of ['', null, 7, { verifier: 'x' }, ['x']]) {
    assert.deepEqual(await finish(w, { code: 'the-code' }, data), FAILED, JSON.stringify(data));
    assert.deepEqual(await finish(w, { error: 'access_denied' }, data), FAILED, 'data is judged first');
  }
  for (const params of [{}, { code: '' }, { error: '', code: 'the-code' }, { error: 'server_error', code: 'the-code' }] as Record<string, string>[]) {
    assert.deepEqual(await finish(w, params), FAILED, JSON.stringify(params));
  }
  for (const code of [7, ['x']]) assert.deepEqual(await finish(w, { code } as never), FAILED);
  assert.deepEqual(await finish(w, { error: 'access_denied', code: 'the-code' }), { refused: 'canceled' });
  assert.equal(w.hits.length, 0);
  assert.deepEqual(lines, []);
});

const POISON = 'poisoned-words';
const poison = { error: POISON, error_description: POISON, message: POISON };
const REFUSALS: [string, Answer][] = [
  ['401', () => Response.json(poison, { status: 401 })],
  ['403', () => Response.json(poison, { status: 403 })],
  ['404', () => new Response(POISON, { status: 404 })],
  ['a 401 that holds what was asked for', () => Response.json({ access_token: POISON, id: '42' }, { status: 401 })],
  ['not JSON', () => new Response(POISON)],
  ['JSON null', () => Response.json(null)],
  ['a JSON string', () => Response.json(POISON)],
  ['nothing in it', () => Response.json(poison)],
];

test('a refusal at either step is failed, and only the step is logged', async (t) => {
  const lines = said(t);
  for (const [what, answer] of REFUSALS) {
    for (const step of ['token', 'me'] as const) {
      lines.length = 0;
      const w = world({ [step]: answer });
      assert.deepEqual(await finish(w), FAILED, `${what} at ${step}`);
      assert.equal(w.hits.length, step === 'token' ? 1 : 2, `${what} at ${step}`);
      assert.deepEqual(lines, [['connect: discord', step]], `${what} at ${step}`);
    }
  }
});

test('an access_token that is not visible ASCII is failed before users/@me', async (t) => {
  said(t);
  for (const access_token of [undefined, '', 7, ['x'], 'has space', 'line\nbreak', 'nul\0', 'tail\n', 'é']) {
    const w = world({ token: () => Response.json({ access_token }) });
    assert.deepEqual(await finish(w), FAILED, JSON.stringify(access_token));
    assert.equal(w.hits.length, 1, JSON.stringify(access_token));
  }
});

test('an id that is a number, or has a newline, is failed', async (t) => {
  said(t);
  for (const body of ['{"id":80351110224678912}', '{"id":42}', '{"id":"42\\n"}', '{"id":["42"]}']) {
    assert.deepEqual(await finish(world({ me: () => new Response(body) })), FAILED, body);
  }
});

test('noAnswer logs nothing', async (t) => {
  const lines = said(t);
  for (const answer of [() => new Response(POISON, { status: 429 }), () => new Response(POISON, { status: 502 }), () => Promise.reject(new TypeError(POISON))]) {
    assert.deepEqual(await finish(world({ token: answer })), NO);
    assert.deepEqual(await finish(world({ me: answer })), NO);
  }
  assert.deepEqual(lines, []);
});

for (const step of ['token', 'me'] as const) {
  test(`the ${step} request has 10 seconds of its own`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const lines = said(t);
    let first: (response: Response) => void = () => {};
    // For `me`, the token takes 9 seconds, which must not be taken out of the second request's time.
    const w = world(step === 'token' ? { token: hang } : { token: () => new Promise((r) => { first = r; }), me: hang });
    const seen = watch(finish(w));
    await turns();
    if (step === 'me') {
      t.mock.timers.tick(9_000);
      first(await token());
      await turns();
    }
    assert.equal(w.hits.length, step === 'token' ? 1 : 2);
    t.mock.timers.tick(9_999);
    await turns();
    assert.equal(seen.out, undefined);
    t.mock.timers.tick(1);
    await turns();
    assert.deepEqual(seen.out, NO);
    assert.deepEqual(lines, []);
  });

  test(`a caller who aborts during the ${step} request gets noAnswer`, async () => {
    const stop = new AbortController();
    const w = world({ [step]: hang });
    const seen = watch(finish(w, undefined, undefined, stop.signal));
    await turns();
    stop.abort();
    await turns();
    assert.deepEqual(seen.out, NO);
    assert.equal(w.hits.at(-1)!.signal.aborted, true);
  });
}

test('a signal already aborted is noAnswer and fetches nothing', async () => {
  const w = world();
  assert.deepEqual(await finish(w, undefined, undefined, AbortSignal.abort()), NO);
  assert.equal(w.hits.length, 0);
});

test('the plain fetch of the runtime is never used', async (t) => {
  const used = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('no'); });
  assert.deepEqual(await finish(world()), { subject: '42' });
  assert.equal(used.mock.callCount(), 0);
});
