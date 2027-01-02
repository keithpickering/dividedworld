import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthFailure, gotrue } from './gotrue.ts';

const recorder = (respond: (url: string, body: unknown) => Response) => {
  const calls: { url: string; body: unknown; apikey: string | null; authorization: string | null }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body, apikey: new Headers(init.headers).get('apikey'), authorization: new Headers(init.headers).get('Authorization') });
    return respond(url, body);
  }) as unknown as typeof globalThis.fetch;
  return { calls, fetch };
};
const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, user: { id: 'u' } };
const opts = { url: 'https://p.example', publishable: 'sb_publishable_p', secret: 'sb_secret_s', sleep: async () => {} };

test('a code is asked for with the secret key and checked with the publishable one, at Supabase Auth\'s own endpoints, and no password goes anywhere', async () => {
  const { calls, fetch } = recorder((url) => new Response(JSON.stringify(url.includes('verify') ? session : {}), { status: 200 }));
  const auth = gotrue({ ...opts, fetch });
  await auth.requestCode('a@b.c', { create: true, invite: 'code', redirect: 'https://dw.test/register' });
  await auth.requestCode('a@b.c', { create: false, invite: null, redirect: 'https://dw.test/sign-in?next=%2Fa%3Fb%3D1' });
  await auth.requestCode('a@b.c', { create: true, invite: null, redirect: 'https://dw.test/register', conduct: 2 });
  assert.deepEqual(await auth.verifyCode('a@b.c', '123456'), { session });
  assert.deepEqual(calls.map((c) => [c.url, c.body]), [
    ['https://p.example/auth/v1/otp?redirect_to=https%3A%2F%2Fdw.test%2Fregister', { email: 'a@b.c', create_user: true, data: { invite: 'code' } }],
    ['https://p.example/auth/v1/otp?redirect_to=https%3A%2F%2Fdw.test%2Fsign-in%3Fnext%3D%252Fa%253Fb%253D1', { email: 'a@b.c', create_user: false, data: { invite: null } }],
    ['https://p.example/auth/v1/otp?redirect_to=https%3A%2F%2Fdw.test%2Fregister', { email: 'a@b.c', create_user: true, data: { invite: null, conduct: 2 } }],
    ['https://p.example/auth/v1/verify', { type: 'email', email: 'a@b.c', token: '123456' }],
  ]);
  // Auth's CAPTCHA skips the secret key and refuses the publishable one on a code request; a check needs no more than the publishable key.
  assert.deepEqual(calls.map((c) => c.apikey), ['sb_secret_s', 'sb_secret_s', 'sb_secret_s', 'sb_publishable_p']);
  assert.ok(calls.every((c) => c.authorization === null), 'the key in apikey alone');
  assert.ok(!JSON.stringify(calls).includes('password'));
});

test('a refused code is a wrong or expired one; anything else is thrown', async () => {
  const refuse = (body: unknown, status: number) => recorder(() => new Response(JSON.stringify(body), { status })).fetch;
  for (const [body, status] of [[{ error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403], [{ error_code: 'otp_invalid' }, 400], [{ error: 'invalid_grant' }, 400]] as const) {
    assert.deepEqual(await gotrue({ ...opts, fetch: refuse(body, status) }).verifyCode('a@b.c', '1'), { refused: 'code' }, JSON.stringify(body));
  }
  await assert.rejects(gotrue({ ...opts, fetch: refuse({}, 429) }).verifyCode('a@b.c', '1'));
  await assert.rejects(gotrue({ ...opts, fetch: refuse({ error_code: 'captcha_failed' }, 400) }).verifyCode('a@b.c', '1'));
  await assert.rejects(gotrue({ ...opts, fetch: refuse({}, 500) }).verifyCode('a@b.c', '1'));
});

test('a login Auth has banned is told apart from a wrong code: the verify is refused as barred, for a 400 or a 403', async () => {
  const refuse = (body: unknown, status: number) => recorder(() => new Response(JSON.stringify(body), { status })).fetch;
  for (const status of [400, 403]) {
    assert.deepEqual(await gotrue({ ...opts, fetch: refuse({ error_code: 'user_banned', msg: 'User is banned' }, status) }).verifyCode('a@b.c', '1'), { refused: 'barred' }, String(status));
  }
});

test('a ban answered in the OAuth style (invalid_grant described as banned) is barred too, while a bare invalid_grant stays a wrong code', async () => {
  const refuse = (body: unknown, status: number) => recorder(() => new Response(JSON.stringify(body), { status })).fetch;
  for (const status of [400, 403]) {
    assert.deepEqual(await gotrue({ ...opts, fetch: refuse({ error: 'invalid_grant', error_description: 'User is banned' }, status) }).verifyCode('a@b.c', '1'), { refused: 'barred' }, String(status));
  }
  assert.deepEqual(await gotrue({ ...opts, fetch: refuse({ error: 'invalid_grant', error_description: 'Token has expired or is invalid' }, 400) }).verifyCode('a@b.c', '1'), { refused: 'code' });
});

test('a banned login following the emailed link is barred as it is by a code, in either style of answer; a spent link stays a refused link', async () => {
  const refuse = (body: unknown, status: number) => recorder(() => new Response(JSON.stringify(body), { status })).fetch;
  const hash = 'pkce_0123456789abcdef-hash';
  for (const status of [400, 403]) {
    assert.deepEqual(await gotrue({ ...opts, fetch: refuse({ error_code: 'user_banned', msg: 'User is banned' }, status) }).verifyLink(hash), { refused: 'barred' }, String(status));
    assert.deepEqual(await gotrue({ ...opts, fetch: refuse({ error: 'invalid_grant', error_description: 'User is banned' }, status) }).verifyLink(hash), { refused: 'barred' }, String(status));
  }
  assert.deepEqual(await gotrue({ ...opts, fetch: refuse({ error_code: 'otp_expired' }, 403) }).verifyLink(hash), { refused: 'link' });
});

test('a code request, after the answer, is retried once on a transport failure, and its refusals are logged, never thrown', async () => {
  let n = 0;
  const flaky = (async () => (++n === 1 ? new Response('', { status: 503 }) : new Response('{}', { status: 200 }))) as unknown as typeof globalThis.fetch;
  await gotrue({ ...opts, fetch: flaky }).requestCode('a@b.c', { create: false, invite: null, redirect: 'https://dw.test/sign-in' });
  assert.equal(n, 2);
  // An address with no login, asked for without making one, is Auth's refusal: logged, never told.
  let m = 0;
  const none = (async () => { m++; return new Response(JSON.stringify({ error_code: 'otp_disabled' }), { status: 422 }); }) as unknown as typeof globalThis.fetch;
  await gotrue({ ...opts, fetch: none }).requestCode('a@b.c', { create: false, invite: null, redirect: 'https://dw.test/sign-in' });
  assert.equal(m, 1);
  let k = 0;
  const limited = (async () => { k++; return new Response('', { status: 429 }); }) as unknown as typeof globalThis.fetch;
  await gotrue({ ...opts, fetch: limited }).requestCode('a@b.c', { create: true, invite: null, redirect: 'https://dw.test/register' });
  assert.equal(k, 1);
});

test('a code check is retried once when Auth does not answer or answers a 5xx, never on a refusal or a 429', async () => {
  let n = 0;
  const blip = (async () => (++n === 1 ? new Response('', { status: 502 }) : new Response(JSON.stringify(session), { status: 200 }))) as unknown as typeof globalThis.fetch;
  assert.deepEqual(await gotrue({ ...opts, fetch: blip }).verifyCode('a@b.c', '1'), { session });
  assert.equal(n, 2);
  let m = 0;
  const gone = (async () => { m++; throw new TypeError('reset'); }) as unknown as typeof globalThis.fetch;
  await assert.rejects(gotrue({ ...opts, fetch: gone }).verifyCode('a@b.c', '1'));
  assert.equal(m, 2);
  for (const [status, body] of [[429, {}], [403, { error_code: 'otp_expired' }]] as const) {
    let k = 0;
    const once = (async () => { k++; return new Response(JSON.stringify(body), { status }); }) as unknown as typeof globalThis.fetch;
    await gotrue({ ...opts, fetch: once }).verifyCode('a@b.c', '1').catch(() => {});
    assert.equal(k, 1, String(status));
  }
});

test('a link\'s hash is checked at /verify with the publishable key; a spent one is the link\'s refusal, a blip is retried, and two blips throw', async () => {
  const hash = 'pkce_0123456789abcdef-GOOD_hash';
  const { calls, fetch } = recorder(() => new Response(JSON.stringify(session), { status: 200 }));
  assert.deepEqual(await gotrue({ ...opts, fetch }).verifyLink(hash), { session });
  assert.deepEqual(calls.map((c) => [c.url, c.body, c.apikey, c.authorization]), [['https://p.example/auth/v1/verify', { type: 'email', token_hash: hash }, 'sb_publishable_p', null]]);
  const expired = recorder(() => new Response(JSON.stringify({ error_code: 'otp_expired' }), { status: 403 })).fetch;
  assert.deepEqual(await gotrue({ ...opts, fetch: expired }).verifyLink(hash), { refused: 'link' });
  let n = 0;
  const blip = (async () => (++n === 1 ? new Response('', { status: 500 }) : new Response(JSON.stringify(session), { status: 200 }))) as unknown as typeof globalThis.fetch;
  assert.deepEqual(await gotrue({ ...opts, fetch: blip }).verifyLink(hash), { session });
  assert.equal(n, 2);
  let m = 0;
  const down = (async () => { m++; return new Response('', { status: 500 }); }) as unknown as typeof globalThis.fetch;
  await assert.rejects(gotrue({ ...opts, fetch: down }).verifyLink(hash));
  assert.equal(m, 2);
  await assert.rejects(gotrue({ ...opts, fetch: recorder(() => new Response('{}', { status: 429 })).fetch }).verifyLink(hash));
});

test('a refused or unanswered code request is logged by `otp` alone, never the redirect', async () => {
  const seen: unknown[][] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => { seen.push(a); };
  try {
    const redirect = 'https://dw.test/sign-in?next=%2Fsecret-thread';
    await gotrue({ ...opts, fetch: recorder(() => new Response('{}', { status: 429 })).fetch }).requestCode('a@b.c', { create: false, invite: null, redirect });
    await gotrue({ ...opts, fetch: recorder(() => new Response('{}', { status: 503 })).fetch }).requestCode('a@b.c', { create: false, invite: null, redirect });
  } finally { console.error = real; }
  assert.deepEqual(seen, [['auth otp refused', 429], ['auth otp did not answer']]);
});

test('a retry sends the key the first attempt sent: the secret one for a code request, the publishable one for a check', async () => {
  const { calls, fetch } = recorder(() => new Response('{}', { status: 503 }));
  const auth = gotrue({ ...opts, fetch });
  const real = console.error;
  console.error = () => {};
  try { await auth.requestCode('a@b.c', { create: true, invite: null, redirect: 'https://dw.test/register' }); } finally { console.error = real; }
  await assert.rejects(auth.verifyCode('a@b.c', '1'));
  await assert.rejects(auth.verifyLink('hash'));
  assert.deepEqual(calls.map((c) => c.apikey), ['sb_secret_s', 'sb_secret_s', 'sb_publishable_p', 'sb_publishable_p', 'sb_publishable_p', 'sb_publishable_p']);
});

test('the secret key reaches no log, no error and no answer, whatever Auth or the transport says, even where they repeat the key they were sent', async () => {
  const secret = 'sb_secret_s';
  const seen: unknown[] = [];
  const names = ['error', 'warn', 'log', 'info', 'debug'] as const;
  const real = names.map((n) => console[n]);
  // An Error's own message and stack are not enumerable, so each is read out before the search.
  const text = (v: unknown) => (v instanceof Error ? `${v.stack} ${v.message} ${String(v.cause)}` : JSON.stringify(v));
  for (const n of names) console[n] = (...a: unknown[]) => { seen.push(...a.map(text)); };
  try {
    // Each repeats the key it was sent, as a gateway's error page or a refused header value can.
    const echo = (status: number) => (async (_: string, init: RequestInit) => {
      const sent = new Headers(init.headers).get('apikey');
      return new Response(JSON.stringify({ error_code: `bad key ${sent}`, error: sent, msg: sent }), { status, statusText: String(sent) });
    }) as unknown as typeof globalThis.fetch;
    const thrower = (async (_: string, init: RequestInit) => { throw new TypeError(`invalid header value ${new Headers(init.headers).get('apikey')}`); }) as unknown as typeof globalThis.fetch;
    for (const fetch of [echo(200), echo(400), echo(401), echo(403), echo(422), echo(429), echo(500), echo(503), thrower]) {
      const auth = gotrue({ ...opts, secret, fetch });
      assert.equal(await auth.requestCode('a@b.c', { create: true, invite: 'i', redirect: 'https://dw.test/register' }), undefined, 'a code request answers nothing');
      for (const check of [() => auth.verifyCode('a@b.c', '1'), () => auth.verifyLink('hash')]) seen.push(text(await check().catch((e: unknown) => e)));
    }
    // A key no header can hold is refused by fetch itself, whose error repeats it.
    await gotrue({ ...opts, secret: `${secret}\nx` }).requestCode('a@b.c', { create: true, invite: null, redirect: 'https://dw.test/register' });
  } finally { names.forEach((n, i) => { console[n] = real[i]!; }); }
  assert.ok(seen.includes(JSON.stringify('auth otp refused')) && seen.includes(JSON.stringify('auth otp did not answer')), 'the refusals were logged');
  assert.ok(seen.some((s) => String(s).includes('sb_publishable_p')), 'the search does find a key that is repeated');
  assert.deepEqual(seen.filter((s) => String(s).includes(secret)), []);
});

const linked = (more: Record<string, unknown> = {}) => new Response(JSON.stringify({ id: 'u', verification_type: 'magiclink', hashed_token: 'pkce_hash', ...more }));
const answering = (link: () => Response, verify: () => Response) => recorder((url) => (url.endsWith('generate_link') ? link() : verify()));
const sessionOf = () => new Response(JSON.stringify(session));

test('a session is had only for the login asked for, whatever the verify answers', async () => {
  for (const user of [{ id: 'other' }, undefined]) {
    const { fetch } = answering(linked, () => new Response(JSON.stringify({ ...session, user })));
    await assert.rejects(gotrue({ ...opts, fetch }).sessionFor('u', 'a@b.c'), { message: 'auth verify answered 200' });
  }
});

test('a link that does not answer is asked once more, and then throws', async () => {
  for (const first of [() => new Response('', { status: 502 }), () => { throw new TypeError('reset'); }]) {
    let n = 0;
    const { calls, fetch } = answering(() => (++n === 1 ? first() : linked()), sessionOf);
    assert.deepEqual(await gotrue({ ...opts, fetch }).sessionFor('u', 'a@b.c'), { session });
    assert.equal(calls.length, 3);
  }
  const down = answering(() => new Response('', { status: 503 }), sessionOf);
  await assert.rejects(gotrue({ ...opts, fetch: down.fetch }).sessionFor('u', 'a@b.c'), { message: 'auth admin/generate_link answered 503' });
  assert.equal(down.calls.length, 2);
  const limited = answering(() => new Response('{"error_code":"over_request_rate_limit"}', { status: 429 }), sessionOf);
  await assert.rejects(gotrue({ ...opts, fetch: limited.fetch }).sessionFor('u', 'a@b.c'), { message: 'auth admin/generate_link answered 429 over_request_rate_limit' });
  assert.equal(limited.calls.length, 1);
  const bare = answering(() => linked({ hashed_token: 5 }), sessionOf);
  await assert.rejects(gotrue({ ...opts, fetch: bare.fetch }).sessionFor('u', 'a@b.c'), AuthFailure);
  assert.equal(bare.calls.length, 1);
});

test("what fetch throws never leaves sessionFor, not even as a cause, and a code that is no code is left out", async () => {
  const thrower = (async () => { throw new TypeError('invalid header value sb_secret_s'); }) as unknown as typeof globalThis.fetch;
  const verifyThrows = (async (url: string) => (url.endsWith('generate_link') ? linked() : thrower(url))) as unknown as typeof globalThis.fetch;
  for (const [fetch, message] of [[thrower, 'auth admin/generate_link did not answer'], [verifyThrows, 'auth verify did not answer']] as const) {
    await assert.rejects(gotrue({ ...opts, fetch }).sessionFor('u', 'a@b.c'), (e: Error) => e instanceof AuthFailure && e.message === message && e.cause === undefined);
  }
  const odd = answering(linked, () => new Response('{"error_code":"a@b.c said no"}', { status: 422 }));
  await assert.rejects(gotrue({ ...opts, fetch: odd.fetch }).sessionFor('u', 'a@b.c'), { message: 'auth verify answered 422' });
});
