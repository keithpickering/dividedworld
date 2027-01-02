/**
 * Acceptance for Task 5 of docs/plans/2027-01-01-connected-accounts-plan.md, case 13: a session for a login, through gotrue with a
 * fetch handed in.
 *
 * The link's hash is read from `hashed_token`, the name Auth's admin/generate_link answers it under.
 *
 * Not decided by the Spec, so not asserted: any other header (an Authorization among them), a query on either address, what an
 * answer of generate_link that is not a 200 leads to beyond what a thrown message holds, and how long it waits.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gotrue } from './gotrue.ts';

const URL_ = 'https://project.test';
const SECRET = 'sb_secret_0123456789abcdef';
const PUBLISHABLE = 'sb_publishable_0123456789';
const ADDRESS = 'p@example.test';
const HASH = 'pkce_0123456789abcdef0123456789';
const SESSION = { access_token: 'an-access-token', refresh_token: 'a-refresh-token', expires_in: 3600, user: { id: 'L' } };

interface Hit { method: string; path: string; apikey: string | null; body: unknown }
type Answer = () => Response;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const link = (more: Record<string, unknown> = {}): Answer => () => json({ id: 'L', email: ADDRESS, hashed_token: HASH, verification_type: 'magiclink', ...more });
const verified: Answer = () => json(SESSION);
const expired: Answer = () => json({ code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' }, 403);
const banned: Answer = () => json({ code: 403, error_code: 'user_banned', msg: 'User is banned' }, 403);

/** Auth answering each address with its answers in turn, the last one again once they run out. */
function auth(answers: { link?: Answer[]; verify?: Answer[]; rejects?: boolean }) {
  const hits: Hit[] = [];
  const turn = { link: 0, verify: 0 };
  const fetch = (async (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    hits.push({ method: request.method, path, apikey: request.headers.get('apikey'), body: JSON.parse((await request.text()) || 'null') });
    if (answers.rejects) throw new TypeError(`refused: apikey ${SECRET} for ${ADDRESS}`);
    const which = path === '/auth/v1/admin/generate_link' ? 'link' : 'verify';
    const list = answers[which] ?? [which === 'link' ? link() : verified];
    return list[Math.min(turn[which]++, list.length - 1)]!();
  }) as typeof globalThis.fetch;
  const api = gotrue({ url: URL_, publishable: PUBLISHABLE, secret: SECRET, fetch, sleep: async () => {} });
  return { hits, ask: () => api.sessionFor('L', ADDRESS) };
}

const LINK = { method: 'POST', path: '/auth/v1/admin/generate_link', apikey: SECRET, body: { type: 'magiclink', email: ADDRESS } };
const VERIFY = { method: 'POST', path: '/auth/v1/verify', apikey: PUBLISHABLE, body: { type: 'email', token_hash: HASH } };

/** The call's rejection, which is not the stub's, and whose message holds no key, hash or address. */
async function thrown(ask: () => Promise<unknown>) {
  await assert.rejects(ask, (e: Error) => {
    assert.notEqual(e.message, 'not built');
    for (let at: unknown = e; at instanceof Error; at = at.cause) {
      for (const secret of [SECRET, HASH, ADDRESS]) assert.ok(!at.message.includes(secret), `the message holds ${secret}: ${at.message}`);
    }
    return true;
  });
}

test('13. The session: a link made with the secret key, then checked by its hash with the publishable key', async () => {
  const w = auth({});
  assert.deepEqual(await w.ask(), { session: SESSION });
  assert.deepEqual(w.hits, [LINK, VERIFY]);
});

test("13. A link for another login, or that is no magiclink, throws and nothing is verified", async () => {
  for (const more of [{ id: 'M' }, { verification_type: 'signup' }]) {
    const w = auth({ link: [link(more)] });
    await thrown(w.ask);
    assert.deepEqual(w.hits, [LINK], JSON.stringify(more));
  }
});

test('13. otp_expired begins once more from the first call', async () => {
  const w = auth({ verify: [expired, verified] });
  assert.deepEqual(await w.ask(), { session: SESSION });
  assert.deepEqual(w.hits, [LINK, VERIFY, LINK, VERIFY]);
});

test('13. A second otp_expired throws', async () => {
  const w = auth({ verify: [expired] });
  await thrown(w.ask);
  assert.deepEqual(w.hits, [LINK, VERIFY, LINK, VERIFY]);
});

test('13. user_banned is barred', async () => {
  const w = auth({ verify: [banned] });
  assert.deepEqual(await w.ask(), { refused: 'barred' });
});

test('13. No thrown message holds the key, the hash or the address, whatever Auth or fetch says', async () => {
  const echo: Answer = () => json({ error_code: 'unexpected_failure', msg: `${ADDRESS} ${HASH} ${SECRET}` }, 500);
  await thrown(auth({ verify: [echo] }).ask);
  await thrown(auth({ link: [echo] }).ask);
  await thrown(auth({ rejects: true }).ask);
});
