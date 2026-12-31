/** The account function's edge, index.ts itself, run under Node with Deno's two calls stood in: which key goes to which call, and what a missing key does. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const env: Record<string, string> = {};
const keys = { SUPABASE_URL: 'https://p.example', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_s"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_p"}' };
let serve!: (request: Request) => Promise<Response>;
const after: Promise<unknown>[] = [];
Object.assign(globalThis, {
  Deno: { serve: (handler: typeof serve) => { serve = handler; }, env: { get: (name: string) => env[name] } },
  EdgeRuntime: { waitUntil: (work: Promise<unknown>) => { after.push(work); } },
});
await import('./index.ts');
const { chooseInstance } = await import('../_shared/instance.ts');
const { ipKey } = await import('./core.ts');
/** The settings rows as a seeded instance has them: the economy row, the code's settings for the rest. */
const rows = { economy: chooseInstance(undefined).settings.economy };

const session = { access_token: 'player', refresh_token: 'r', expires_in: 3600, user: { id: 'u' } };
const post = (body: unknown) => serve(new Request('https://p.example/functions/v1/account', { method: 'POST', body: JSON.stringify(body) }));

/** One request with Auth's /otp answering as told; the calls it made, each with its key and bearer, once the work after the answer is done. */
async function run(body: unknown, otp: () => Response = () => new Response('{}'), { answer = {}, headers: asked = {} }: { answer?: Record<string, unknown>; headers?: Record<string, string> } = {}) {
  Object.assign(env, keys);
  const calls: [string, string | null, string | null][] = [];
  const sent: { host: string; pathname: string; body: unknown; headers: Headers }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const { host, pathname } = new URL(url);
    const headers = new Headers(init.headers);
    sent.push({ host, pathname, body: typeof init.body === 'string' ? JSON.parse(init.body) : null, headers });
    if (host !== 'p.example') return new Response('{"id":"m"}');
    calls.push([pathname, headers.get('apikey'), headers.get('Authorization')]);
    if (pathname === '/auth/v1/otp') return otp();
    const rpc = pathname.split('/').pop() ?? '';
    const answers: Record<string, unknown> = { verify: session, instance_settings: rows, invite_open: 'opens', register_attempt: true, door_check: 'none', ...answer };
    return new Response(JSON.stringify(rpc in answers ? answers[rpc] : {}));
  }) as unknown as typeof globalThis.fetch;
  try {
    const response = await serve(new Request('https://p.example/functions/v1/account', { method: 'POST', body: JSON.stringify(body), headers: asked }));
    const text = await response.text();
    await Promise.all(after.splice(0));
    return { calls, sent, status: response.status, text };
  } finally { globalThis.fetch = real; }
}

test('Auth is asked for a code with the secret key, and checks a code or a link with the publishable one', async () => {
  const [asked, code, link] = [
    await run({ action: 'requestCode', email: 'a@b.c' }, undefined, { answer: { door_check: 'same' } }),
    await run({ action: 'verifyCode', email: 'a@b.c', code: '123456' }),
    await run({ action: 'verifyLink', tokenHash: 'pkce_0123456789abcdef' }),
  ];
  const settings = ['/rest/v1/rpc/instance_settings', 'sb_secret_s', null];
  assert.deepEqual(asked.calls, [settings, ['/rest/v1/rpc/register_attempt', 'sb_secret_s', null], ['/rest/v1/rpc/door_check', 'sb_secret_s', null], ['/auth/v1/otp', 'sb_secret_s', null]]);
  for (const { calls, status } of [code, link]) {
    assert.equal(status, 200);
    assert.deepEqual(calls, [settings, ['/auth/v1/verify', 'sb_publishable_p', null], ['/rest/v1/rpc/open_account', 'sb_publishable_p', 'Bearer player']]);
  }
  for (const { text } of [asked, code, link]) assert.ok(!text.includes('sb_secret_s'), 'the answer holds no secret key');
});

test('a code request is answered in the same words whatever Auth then says to the secret key', async () => {
  const seen: unknown[][] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => { seen.push(a); };
  try {
    const ask = { action: 'requestCode', email: 'a@b.c' };
    const sent = await run(ask, undefined, { answer: { door_check: 'same' } });
    const refused = await run(ask, () => new Response('{"error_code":"otp_disabled"}', { status: 422 }), { answer: { door_check: 'same' } });
    assert.equal(sent.status, 202);
    assert.deepEqual([refused.status, refused.text], [sent.status, sent.text]);
  } finally { console.error = real; }
  assert.deepEqual(seen, [['auth otp refused', 422]]);
});

test('the answer is the same in every registration mode; the no-account email goes by the mode in force', async () => {
  const realWarn = console.warn;
  console.warn = () => {};
  try {
    Object.assign(env, { RESEND_API_KEY: 're_test', MAIL_FROM: 'door@p.example' });
    const answers = new Set<string>();
    for (const [mode, says] of [['open', false], ['invite', false], ['closed', true]] as const) {
      const { text, sent } = await run({ action: 'requestCode', email: 'a@b.c' }, undefined, { answer: { instance_settings: { ...rows, registrationMode: mode } } });
      answers.add(text);
      const mail = sent.filter((c) => c.host !== 'p.example');
      assert.equal(mail.length, 1, mode);
      assert.equal((mail[0]!.body as { text: string }).text.includes('Registration is closed right now'), says, mode);
    }
    assert.equal(answers.size, 1);
  } finally { console.warn = realWarn; delete env.RESEND_API_KEY; delete env.MAIL_FROM; }
});

test('with the secret key missing, every request fails before anything is sent, whatever its action, and says which key', async () => {
  const real = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = (async () => { sent++; return new Response('{}'); }) as unknown as typeof globalThis.fetch;
  try {
    Object.assign(env, keys, { SUPABASE_SECRET_KEYS: '{}' });
    for (const action of ['requestCode', 'verifyCode', 'verifyLink']) await assert.rejects(post({ action, email: 'a@b.c' }), /no secret key/);
  } finally { globalThis.fetch = real; }
  assert.equal(sent, 0);
});

test('the door hashes the IP with DOOR_IP_SECRET where it is set, and with a label on the secret key where it is not', async () => {
  const ask = { action: 'requestCode', email: 'a@b.c', shownFor: 60_000 };
  const keyed = async () => (await run(ask, undefined, { headers: { 'cf-connecting-ip': '203.0.113.7' } })).sent.find((c) => c.pathname.endsWith('register_attempt'))?.body;
  try {
    env.DOOR_IP_SECRET = 'its-own';
    assert.deepEqual(await keyed(), { ip_key: await ipKey('203.0.113.7', 'its-own'), address: 'a@b.c' });
  } finally { delete env.DOOR_IP_SECRET; }
  assert.deepEqual(await keyed(), { ip_key: await ipKey('203.0.113.7', 'door-ip:sb_secret_s'), address: 'a@b.c' });
});

test('each variant email goes out under its own idempotency key', async () => {
  const realWarn = console.warn;
  console.warn = () => {};
  try {
    Object.assign(env, { RESEND_API_KEY: 're_test', MAIL_FROM: 'door@p.example' });
    const ask = { action: 'requestCode', email: 'a.b@gmail.com', shownFor: 60_000 };
    const ids: (string | null)[] = [];
    for (let i = 0; i < 2; i++) {
      const { sent } = await run(ask, undefined, { answer: { door_check: 'variant' } });
      const mails = sent.filter((c) => c.host !== 'p.example');
      assert.equal(mails.length, 1, 'one variant email, and no code asked for');
      ids.push(mails[0]!.headers.get('Idempotency-Key'));
    }
    assert.match(ids[0] ?? '', /^kayfabb-door-[0-9a-f-]{36}$/);
    assert.notEqual(ids[0], ids[1]);
  } finally { console.warn = realWarn; delete env.RESEND_API_KEY; delete env.MAIL_FROM; }
});

test('a profile the settings cannot be chosen by leaves the door on its defaults, and the log says so with the reason', async () => {
  const seen: unknown[][] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => { seen.push(a); };
  try {
    env.KAYFABB_PROFILE = 'nonesuch';
    const { status, calls } = await run({ action: 'requestCode', email: 'a@b.c', shownFor: 60_000 });
    assert.equal(status, 202);
    assert.ok(!calls.some(([path]) => path.endsWith('instance_settings')), 'the rows are not read for a profile that is refused');
  } finally { console.error = real; delete env.KAYFABB_PROFILE; }
  assert.deepEqual(seen, [['account: the settings could not be read, so the door uses its defaults', 'KAYFABB_PROFILE is "nonesuch"; the profiles are "playtest" and none']]);
});
