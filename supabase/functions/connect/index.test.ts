/** The connect function's edge where its flag is lit: which adapters it makes, and what it says without Discord's secrets. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_FLOOR_MS } from '../account/core.ts';
import { edge } from './index-test-kit.ts';

const env: Record<string, string> = { KAYFABB_WHERE: 'dev' };
const post = await edge(env);
const BEGIN = { action: 'begin', provider: 'discord', purpose: 'sign-in' };

test('without both of Discord\'s secrets it is not working, in plain words, and atproto still is there', async () => {
  for (const some of [{}, { DISCORD_CLIENT_ID: 'an-id' }, { DISCORD_CLIENT_SECRET: 'a-secret' }, { DISCORD_CLIENT_ID: 'an-id', DISCORD_CLIENT_SECRET: '' }]) {
    delete env.DISCORD_CLIENT_ID;
    delete env.DISCORD_CLIENT_SECRET;
    Object.assign(env, some);
    const { status, text } = await post(BEGIN);
    assert.deepEqual([status, JSON.parse(text)], [503, { error: 'Signing in with Discord is not working right now. Use your email.' }], JSON.stringify(some));
  }
  // The adapter is looked for before the handle is read, so 400 and not 503 says atproto has one.
  const atproto = await post({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: 'name' });
  assert.equal(atproto.status, 400);
});

test("with them, a trip to Discord that names the id and never the secret, counted under the account function's key", async () => {
  Object.assign(env, { DISCORD_CLIENT_ID: 'an-id', DISCORD_CLIENT_SECRET: 'a-client-secret' });
  const { status, text, calls } = await post(BEGIN, { headers: { 'cf-connecting-ip': '203.0.113.7' } });
  assert.equal(status, 200, text);
  const url = new URL(JSON.parse(text).url);
  assert.deepEqual([url.host, url.searchParams.get('client_id')], ['discord.com', 'an-id']);
  assert.ok(!text.includes('a-client-secret'));
  assert.match(JSON.parse(text).hold, /^[A-Za-z0-9_-]{43}$/);
  const { ipKey } = await import('../account/core.ts');
  const counted = calls.find((c) => c.url.pathname.endsWith('connection_counted'))!;
  assert.deepEqual(JSON.parse(counted.body), { ip_key: await ipKey('203.0.113.7', 'door-ip:sb_secret_s') });
  assert.equal(counted.headers.get('apikey'), 'sb_secret_s');
});

test("the session is the Authorization header's, asked of the database with the publishable key", async () => {
  const { status, calls } = await post({ ...BEGIN, purpose: 'connect' }, { headers: { Authorization: 'Bearer a-session' } });
  assert.equal(status, 401);
  const whoami = calls.find((c) => c.url.pathname.endsWith('whoami'))!;
  assert.deepEqual([whoami.headers.get('apikey'), whoami.headers.get('Authorization')], ['sb_publishable_p', 'Bearer a-session']);
});

test('only a POST of at most 16 KB is taken', async () => {
  assert.equal((await post(null, { method: 'OPTIONS' })).status, 204);
  const got = await post(null, { method: 'GET' });
  assert.deepEqual([got.status, got.text], [405, '{"error":"these are posted"}']);
  const long = await post({ action: 'finish', hold: 'h'.repeat(16 * 1024) });
  assert.deepEqual([long.status, long.text, long.calls], [413, '{"error":"that request is too long"}', []]);
});

test('a write that could not tell its own earlier effect is never sent again after a lost answer, and one that can is', async () => {
  Object.assign(env, { DISCORD_CLIENT_ID: 'an-id', DISCORD_CLIENT_SECRET: 'a-client-secret' });
  const finish = { action: 'finish', hold: 'a-hold', params: { state: 'a-state', code: 'a-code' } };
  const answers = {
    whoami: 'an-account', take_connection: { provider: 'discord', purpose: 'sign-in', account: null, data: 'a-verifier' },
    token: { access_token: 'a-token' }, '@me': { id: '1' }, disconnect_account: true,
  };
  for (const [lost, body, status, sent] of [
    ['connection_counted', BEGIN, 503, 1],
    ['begin_connection', BEGIN, 503, 1],
    ['take_connection', finish, 503, 1],
    ['hold_claim', finish, 503, 1],
    ['claim_connection', { action: 'claim', claim: 'a-claim' }, 503, 1],
    ['disconnect_account', { action: 'disconnect', provider: 'discord' }, 200, 2],
  ] as const) {
    const out = await post(body, { headers: { Authorization: 'Bearer a-session' }, answers, lost });
    assert.deepEqual([out.status, out.calls.filter((c) => c.url.pathname.endsWith(`/${lost}`)).length], [status, sent], lost);
  }
});

test('an answer is JSON a browser on the site may read, and waits for the floor by the real clock', async () => {
  const start = performance.now();
  const { headers } = await post({ action: 'nothing' });
  assert.ok(performance.now() - start >= ANSWER_FLOOR_MS - 5);
  assert.deepEqual([headers.get('Content-Type'), headers.get('Access-Control-Allow-Origin')], ['application/json', '*']);
});

test('the instance is the one KAYFABB_PROFILE names: for one there is not, no settings are read and the default answers', async (t) => {
  const said = t.mock.method(console, 'error', () => {});
  env.KAYFABB_PROFILE = 'no-such-profile';
  try {
    const { status, calls } = await post({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: 'name' });
    assert.deepEqual([status, calls, said.mock.callCount()], [400, [], 1]);
  } finally { delete env.KAYFABB_PROFILE; }
});
