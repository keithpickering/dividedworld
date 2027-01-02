/**
 * The connect function's core over the real migrations (docs/plans/2027-01-01-connected-accounts-plan.md, Task 5), with
 * stand-ins for the providers and for Auth: from a sign-in nobody holds, through its claim by a signed-in account, to a
 * sign-in with it; then connecting from Settings and disconnecting. Its acceptance test answers the database with fakes,
 * which cannot show that the two agree.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { psqlDb, sql } from './psql-db.ts';
import { runConnect, type ConnectDeps } from '../../functions/connect/core.ts';
import type { Provider } from '../../functions/connect/provider.ts';

const made = (name: string) => sql(`select tests.account('${name}')`);
const emailOf = (account: string) => sql(`select email from auth.users where id = '${account}'`);

let trips = 0;
/** A provider that signs in whoever the `code` says. */
const adapter: Provider = {
  begin: async () => { const state = `state-${++trips}`; return { url: `https://provider.test/?state=${state}`, state, data: { state } }; },
  finish: async ({ params, data }) => ((data as { state: string }).state === params.state ? { subject: params.code! } : { refused: 'failed' }),
};

const asked: { login: string; email: string }[] = [];
let randoms = 0;
const deps: ConnectDeps = {
  lit: true,
  providers: ['atproto', 'discord'],
  adapters: { atproto: adapter, discord: adapter },
  // A session's token names its login, so that a player's calls go as that player.
  auth: { sessionFor: async (login, email) => { asked.push({ login, email }); return { session: { access_token: login, refresh_token: 'r', expires_in: 3600, user: { id: login } } }; } },
  service: psqlDb(),
  player: (token) => psqlDb(token),
  clock: { now: () => 0, sleep: async () => {} },
  ip: '203.0.113.71',
  secret: 'e2e-secret',
  random: () => `random-${++randoms}`,
};

const ask = async (request: Record<string, unknown>, bearer: string | null = null) => {
  const out = await runConnect(deps, request, bearer);
  return { status: out.status, body: out.body as Record<string, any> };
};

/** Begins a trip and gives the request that finishes it for the provider's account `code`. */
async function begin(provider: 'atproto' | 'discord', purpose: 'sign-in' | 'connect' = 'sign-in', bearer: string | null = null) {
  const out = await ask({ action: 'begin', provider, purpose }, bearer);
  assert.equal(out.status, 200, JSON.stringify(out.body));
  const state = new URL(out.body.url).searchParams.get('state')!;
  return (code: string) => ({ action: 'finish', hold: out.body.hold, params: { state, code } });
}

const connections = (account: string) => sql(`select coalesce(string_agg(provider || ' ' || subject, ', ' order by provider), '') from connections where account = '${account}'`);

test('a sign-in nobody holds is claimed by a signed-in account, and then signs in with that login and its address', async () => {
  const account = made('e2e-connect-claimer');
  const unknown = await ask((await begin('discord'))('4242'));
  assert.equal(unknown.status, 200, JSON.stringify(unknown.body));
  const { claim, provider } = unknown.body.unknown;
  assert.equal(provider, 'discord');
  assert.deepEqual(asked, []);

  assert.deepEqual(await ask({ action: 'claim', claim }, account), { status: 200, body: { connected: 'discord' } });
  assert.equal(connections(account), 'discord 4242');
  assert.equal((await ask({ action: 'claim', claim }, account)).status, 400, 'a claim is spent once');

  const back = await ask((await begin('discord'))('4242'));
  assert.deepEqual([back.status, back.body.account, back.body.session?.user.id], [200, true, account], JSON.stringify(back.body));
  assert.deepEqual(asked, [{ login: account, email: emailOf(account) }]);
});

test("a claim named for one account, sent with another's session, connects nobody and is still there for the one it names", async () => {
  const named = made('e2e-connect-named');
  const other = made('e2e-connect-bystander');
  const { claim } = (await ask((await begin('discord'))('5151'))).body.unknown;
  assert.deepEqual(await ask({ action: 'claim', claim, account: named }, other), { status: 400, body: { field: 'account', error: 'Another account is signed in here now.' } });
  assert.equal(connections(other) + connections(named), '');
  assert.deepEqual(await ask({ action: 'claim', claim, account: named }, named), { status: 200, body: { connected: 'discord' } });
  assert.equal(connections(named), 'discord 5151');
});

test('connecting from Settings, and disconnecting, each mail the account; another may not take what is held', async () => {
  const account = made('e2e-connect-settings');
  const other = made('e2e-connect-other');
  const did = 'did:plc:' + 'b'.repeat(24);
  assert.deepEqual(await ask((await begin('atproto', 'connect', account))(did), account), { status: 200, body: { connected: 'atproto' } });
  assert.deepEqual(await ask((await begin('atproto', 'connect', account))(did), account), { status: 200, body: { connected: 'atproto' } });
  assert.deepEqual(await ask((await begin('atproto', 'connect', other))(did), other), { status: 400, body: { error: 'That Bluesky account is already connected to another account here.' } });
  assert.equal(connections(account), `atproto ${did}`);
  assert.deepEqual(await ask({ action: 'disconnect', provider: 'atproto' }, account), { status: 200, body: { disconnected: 'atproto' } });
  assert.equal(connections(account), '');
  assert.equal(sql(`select string_agg(template, ',' order by template) from mail_outbox where account = '${account}'`), 'signInConnected,signInDisconnected');
});

test("another browser's hold finishes nothing and leaves the attempt for the one that began it", async () => {
  const finish = await begin('discord');
  assert.deepEqual(await ask({ ...finish('77'), hold: 'another-browser' }), { status: 400, body: { error: 'That did not finish. Start again.' } });
  assert.ok((await ask(finish('77'))).body.unknown);
  assert.equal((await ask(finish('77'))).status, 400, 'an attempt is used once');
});
