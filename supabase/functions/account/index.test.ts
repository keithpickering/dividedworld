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
/** The settings rows as a seeded instance has them: the economy row, the code's settings for the rest. */
const rows = { economy: chooseInstance(undefined).settings.economy };

const session = { access_token: 'player', refresh_token: 'r', expires_in: 3600, user: { id: 'u' } };
const post = (body: unknown) => serve(new Request('https://p.example/functions/v1/account', { method: 'POST', body: JSON.stringify(body) }));

/** One request with Auth's /otp answering as told; the calls it made, each with its key and bearer, once the work after the answer is done. */
async function run(body: unknown, otp: () => Response = () => new Response('{}')) {
  Object.assign(env, keys);
  const calls: [string, string | null, string | null][] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const { pathname } = new URL(url);
    const headers = new Headers(init.headers);
    calls.push([pathname, headers.get('apikey'), headers.get('Authorization')]);
    if (pathname === '/auth/v1/otp') return otp();
    const rpc = pathname.split('/').pop() ?? '';
    const answers: Record<string, unknown> = { verify: session, instance_settings: rows, invite_open: 'opens', register_attempt: true, door_check: 'none' };
    return new Response(JSON.stringify(rpc in answers ? answers[rpc] : {}));
  }) as unknown as typeof globalThis.fetch;
  try {
    const response = await post(body);
    const text = await response.text();
    await Promise.all(after.splice(0));
    return { calls, status: response.status, text };
  } finally { globalThis.fetch = real; }
}

test('Auth is asked for a code with the secret key, and checks a code or a link with the publishable one', async () => {
  const [asked, code, link] = [
    await run({ action: 'requestCode', email: 'a@b.c', shownFor: 60_000 }),
    await run({ action: 'verifyCode', email: 'a@b.c', code: '123456' }),
    await run({ action: 'verifyLink', tokenHash: 'pkce_0123456789abcdef' }),
  ];
  const settings = ['/rest/v1/rpc/instance_settings', 'sb_secret_s', null];
  assert.deepEqual(asked.calls, [settings, ['/rest/v1/rpc/register_attempt', 'sb_secret_s', null], ['/rest/v1/rpc/invite_open', 'sb_secret_s', null], ['/rest/v1/rpc/door_check', 'sb_secret_s', null], ['/auth/v1/otp', 'sb_secret_s', null]]);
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
    const sent = await run({ action: 'requestCode', email: 'a@b.c', shownFor: 60_000 });
    const refused = await run({ action: 'requestCode', email: 'a@b.c', shownFor: 60_000 }, () => new Response('{"error_code":"otp_disabled"}', { status: 422 }));
    assert.equal(sent.status, 202);
    assert.deepEqual([refused.status, refused.text], [sent.status, sent.text]);
  } finally { console.error = real; }
  assert.deepEqual(seen, [['auth otp refused', 422]]);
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
