/**
 * Acceptance for Task 4 of docs/plans/2027-01-01-connected-accounts-plan.md, cases 1 to 3: Discord's adapter, over a fetch
 * handed in, for the site https://board.test, the id app-id and the secret app-secret.
 *
 * Not decided by the Spec, so not asserted: what `random` is (none is handed in), whether another `error` than access_denied
 * or a missing code may fetch, an `id` that is a number, an answer from Discord that is not a 400, a 429, a 5xx or a 200, and
 * the 10 second limit.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { discordProvider } from './discord.ts';
import type { Provider } from './provider.ts';

const SITE = 'https://board.test';
const REDIRECT = 'https://board.test/connect';
const ID = '80351110224678912';
const TOKEN = 'an-access-token';
const TOKEN_URL = 'https://discord.com/api/v10/oauth2/token';
const ME_URL = 'https://discord.com/api/v10/users/@me';

interface Hit { method: string; url: string; headers: Headers; body: string }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function world(o: { token?: () => Response | 'reject'; me?: () => Response | 'reject' } = {}) {
  const hits: Hit[] = [];
  const fetch = (async (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]) => {
    const request = new Request(input, init);
    hits.push({ method: request.method, url: request.url, headers: request.headers, body: await request.text() });
    const answer = request.url === TOKEN_URL ? (o.token ?? (() => json({ access_token: TOKEN, token_type: 'Bearer', expires_in: 604800, scope: 'identify' })))()
      : request.url === ME_URL ? (o.me ?? (() => json({ id: ID, username: 'nelly', discriminator: '0', avatar: null })))()
      : json({}, 404);
    if (answer === 'reject') throw new TypeError('the connection was refused');
    return answer;
  }) as typeof globalThis.fetch;
  const adapter: Provider = discordProvider({ site: SITE, clientId: 'app-id', clientSecret: 'app-secret', fetch });
  return { hits, adapter };
}

async function began(adapter: Provider, input: string | null = null) {
  const out = await adapter.begin({ input });
  assert.ok('url' in out, JSON.stringify(out));
  return out;
}
const stored = (data: unknown): unknown => JSON.parse(JSON.stringify(data));

test("1. Begin: Discord's authorize page, with nothing fetched and no secret in what it hands out", async () => {
  const w = world();
  const out = await began(w.adapter, 'someone.bsky.social');
  const url = new URL(out.url);
  assert.equal(`${url.origin}${url.pathname}`, 'https://discord.com/oauth2/authorize');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), 'app-id');
  assert.equal(url.searchParams.get('scope'), 'identify');
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT);
  assert.equal(url.searchParams.get('prompt'), 'none');
  assert.equal(url.searchParams.get('state'), out.state);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.match(url.searchParams.get('code_challenge') ?? '', /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!out.url.includes('someone.bsky.social'), 'input is ignored');
  assert.ok(!out.url.includes('app-secret'), 'the secret is in the url');
  assert.ok(!JSON.stringify(out.data).includes('app-secret'), 'the secret is in data');
  assert.equal(w.hits.length, 0);
});

test('1. Begin: two share no state and no challenge, and a state is at least 22 characters', async () => {
  const w = world();
  const one = await began(w.adapter);
  const two = await began(w.adapter);
  assert.ok(one.state.length >= 22 && two.state.length >= 22, `${one.state} ${two.state}`);
  assert.notEqual(one.state, two.state);
  const challenge = (u: string) => new URL(u).searchParams.get('code_challenge');
  assert.notEqual(challenge(one.url), challenge(two.url));
});

test('2. Finish: the code for a token, the token for the id, and the challenge was the verifier\'s digest', async () => {
  const w = world();
  const out = await began(w.adapter);
  assert.deepEqual(await w.adapter.finish({ params: { state: out.state, code: 'a-code' }, data: stored(out.data) }), { subject: ID });
  assert.deepEqual(w.hits.map((h) => `${h.method} ${h.url}`), [`POST ${TOKEN_URL}`, `GET ${ME_URL}`]);
  const [token, me] = w.hits as [Hit, Hit];
  assert.match(token.headers.get('content-type') ?? '', /^application\/x-www-form-urlencoded/);
  const form = new URLSearchParams(token.body);
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('code'), 'a-code');
  assert.equal(form.get('redirect_uri'), REDIRECT);
  assert.equal(form.get('client_id'), 'app-id');
  assert.equal(form.get('client_secret'), 'app-secret');
  const verifier = form.get('code_verifier') ?? '';
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), new URL(out.url).searchParams.get('code_challenge'));
  assert.equal(me.headers.get('authorization'), `Bearer ${TOKEN}`);
});

/** Begins, then finishes with `params` over the state and a code. */
async function finished(o: Parameters<typeof world>[0], params?: Record<string, string>, data?: { value: unknown }) {
  const w = world(o);
  const out = await began(w.adapter);
  const result = await w.adapter.finish({ params: { state: out.state, ...(params ?? { code: 'a-code' }) }, data: data ? data.value : stored(out.data) });
  return { result, hits: w.hits };
}

test('3. access_denied is canceled, and fetches nothing', async () => {
  const { result, hits } = await finished({}, { error: 'access_denied' });
  assert.deepEqual(result, { refused: 'canceled' });
  assert.equal(hits.length, 0);
});

test('3. Another error, no code, a 400 from the token endpoint, and an id that is not 1 to 20 digits are failed', async () => {
  assert.deepEqual((await finished({}, { error: 'invalid_scope' })).result, { refused: 'failed' }, 'another error');
  assert.deepEqual((await finished({}, {})).result, { refused: 'failed' }, 'no code');
  assert.deepEqual((await finished({ token: () => json({ error: 'invalid_grant' }, 400) })).result, { refused: 'failed' }, 'a 400');
  for (const id of ['', '123456789012345678901', 'nelly', '12a4', '-5', undefined]) {
    assert.deepEqual((await finished({ me: () => json({ id }) })).result, { refused: 'failed' }, `the id ${String(id)}`);
  }
  for (const id of ['1', '12345678901234567890']) {
    assert.deepEqual((await finished({ me: () => json({ id }) })).result, { subject: id }, `the id ${id}`);
  }
});

test('3. A 5xx, a 429 or a rejected fetch is noAnswer', async () => {
  const broken: [string, () => Response | 'reject'][] = [
    ['500', () => json({}, 500)],
    ['503', () => json({}, 503)],
    ['429', () => json({ message: 'slow down' }, 429)],
    ['a rejected fetch', () => 'reject'],
  ];
  for (const [what, answer] of broken) {
    assert.deepEqual((await finished({ token: answer })).result, { refused: 'noAnswer' }, `${what} from the token endpoint`);
    assert.deepEqual((await finished({ me: answer })).result, { refused: 'noAnswer' }, `${what} from users/@me`);
  }
});

test('3. data that is not ours is failed', async () => {
  for (const value of [null, {}, 42, true, []]) {
    assert.deepEqual((await finished({}, undefined, { value })).result, { refused: 'failed' }, JSON.stringify(value));
  }
});
