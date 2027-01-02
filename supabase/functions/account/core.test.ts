import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_FLOOR_MS, ipFrom, ipKey, ipOf, ipSecretOf, runAccount, variantMail, type Auth, type Session } from './core.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { REFUSAL_HINT } from '../act/core.ts';

const KNOWN = 'known@test.invalid';
const UNKNOWN = 'nobody@test.invalid';
const INVITE = 'good-invite-code';
const CODE = '123456';
const SITE = 'https://dw.test';
const LINK = 'pkce_0123456789abcdef-GOOD_hash';
const LINK_NO_MATCH = { field: 'link', error: 'that link does not work, or it has expired: ask for a new code' };

const session: Session = { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'u1', user_metadata: { invite: INVITE } } };
const APPLICATION = { name: 'Gloomba', class: 'alpha', pronouns: { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false } };
const SIGN_IN = 'If this address has an account, a code is on its way. If not, the email says how to apply.';
/** A request that asks for a login: the form's, sent from a person's page. */
const form = (more: Record<string, unknown> = {}) => ({ action: 'requestCode', email: UNKNOWN, application: APPLICATION, ...more });
const noAuth: Auth = { requestCode: async () => {}, verifyCode: async () => ({ refused: 'code' }), verifyLink: async () => ({ refused: 'link' }) };

/**
 * A virtual clock, and a Supabase Auth whose work takes longer for an address it knows, as
 * finding a login and sending it a code takes longer than finding none: the answer must not show it.
 */
function world(options: { mode?: 'open' | 'invite' | 'closed' } = {}) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const calls: string[] = [];
  let override: Partial<Session['user']> = {};
  const work = (email: string) => { now += email === KNOWN ? 90 : 5; };
  const auth: Auth = {
    requestCode: async (email, o) => { work(email); calls.push(`requestCode:${email}:${JSON.stringify(o)}`); },
    verifyCode: async (email, code) => { work(email); calls.push(`verifyCode:${email}`); return email === KNOWN && code === CODE ? { session: { ...session, user: { ...session.user, ...override } } } : { refused: 'code' }; },
    verifyLink: async (hash) => { now += 90; calls.push('verifyLink'); return hash === LINK ? { session: { ...session, user: { ...session.user, ...override } } } : { refused: 'link' }; },
  };
  const mode = options.mode ?? 'invite';
  const service: Db = { rpc: async <T>(fn: string, args: Record<string, unknown>) => { calls.push(`service:${fn}:${JSON.stringify(args)}`); if (fn === 'register_attempt') return true as T; if (fn === 'door_check') return (args.address === KNOWN ? 'same' : 'none') as T; if (fn === 'name_open') return true as T; return (fn === 'invite_open' ? (mode === 'closed' ? 'closed' : mode === 'open' || args.code === INVITE ? 'opens' : 'nothing') : null) as T; } };
  const player = (token: string): Db => ({ rpc: async <T>(fn: string, args: Record<string, unknown>) => { calls.push(`player(${token}):${fn}:${JSON.stringify(args)}`); return { account: 'u1', opened: true } as T; } });
  const answer = async (request: unknown) => {
    const start = now;
    // A person has had the form open a while unless the case says otherwise (the door's time check, step 6).
    const asked = typeof request === 'object' && request !== null && (request as { action?: unknown }).action === 'requestCode' && !('shownFor' in request) ? { ...request, shownFor: 5_000 } : request;
    const out = await runAccount({ auth, service, player, clock, site: SITE, classes: ['alpha', 'beta'], sendNoAccount: async (a) => { calls.push(`noAccount:${a}`); } }, asked);
    return { ...out, took: now - start };
  };
  return { answer, calls, clock, answerWith: (user: Partial<Session['user']>) => { override = user; } };
}

test('asking for a code answers the same, in the same time, for an address with an account and one without, and asks Auth only after', async () => {
  const w = world();
  const known = await w.answer({ action: 'requestCode', email: KNOWN });
  const unknown = await w.answer({ action: 'requestCode', email: UNKNOWN });
  assert.equal(known.status, 202);
  assert.deepEqual([known.status, known.body, known.took], [unknown.status, unknown.body, unknown.took]);
  assert.equal(known.took, ANSWER_FLOOR_MS);
  assert.ok(!w.calls.some((c) => c.startsWith('requestCode') || c.startsWith('noAccount')), 'Auth was asked or an email sent before the answer');
  await known.later?.();
  await unknown.later?.();
  assert.deepEqual(w.calls.filter((c) => c.startsWith('requestCode') || c.startsWith('noAccount')), [
    `requestCode:${KNOWN}:${JSON.stringify({ create: false, invite: null, redirect: `${SITE}/sign-in` })}`,
    `noAccount:${UNKNOWN}`,
  ]);
});

test('Sign in answers one sentence in every registration mode, whatever the request carries, with no word of an invite', async () => {
  for (const mode of ['open', 'invite', 'closed'] as const) {
    for (const extra of [{}, { website: 'http://spam.example' }, { shownFor: 0 }, { invite: INVITE }, { invite: 'not a code' }, { invite: 'x'.repeat(65) }]) {
      const out = await world({ mode }).answer({ action: 'requestCode', email: UNKNOWN, ...extra });
      assert.deepEqual([out.status, out.body], [202, { message: SIGN_IN }], `${mode} ${JSON.stringify(extra)}`);
    }
  }
});

test('only an application makes a login: Sign in never does, in any mode, with an invite or without, and never looks at the invite', async () => {
  for (const mode of ['open', 'invite', 'closed'] as const) {
    const w = world({ mode });
    await (await w.answer({ action: 'requestCode', email: KNOWN, invite: INVITE, shownFor: 0, conduct: 3 })).later?.();
    assert.ok(!w.calls.some((c) => c.startsWith('service:invite_open')), mode);
    assert.deepEqual(w.calls.filter((c) => c.startsWith('requestCode')), [`requestCode:${KNOWN}:${JSON.stringify({ create: false, invite: null, redirect: `${SITE}/sign-in` })}`], mode);
  }
  const w = world();
  await (await w.answer(form({ invite: INVITE }))).later?.();
  assert.deepEqual(w.calls.filter((c) => c.startsWith('requestCode')), [`requestCode:${UNKNOWN}:${JSON.stringify({ create: true, invite: INVITE, redirect: `${SITE}/register` })}`]);
});

test('an address and a code are read as a player types them: spaces at the ends of either, and inside a code, are not part of them', async () => {
  const w = world();
  const asked = await w.answer({ action: 'requestCode', email: `  ${KNOWN} ` });
  await asked.later?.();
  assert.ok(w.calls.some((c) => c.startsWith(`requestCode:${KNOWN}:`)));
  const signed = await w.answer({ action: 'verifyCode', email: ` ${KNOWN}`, code: ' 123 456 ' });
  assert.equal(signed.status, 200);
});

test('a wrong code answers the same, in the same time, as a code for an address with no account', async () => {
  const w = world();
  const known = await w.answer({ action: 'verifyCode', email: KNOWN, code: '000000' });
  const unknown = await w.answer({ action: 'verifyCode', email: UNKNOWN, code: CODE });
  assert.equal(known.status, 400);
  assert.deepEqual([known.status, known.body, known.took], [unknown.status, unknown.body, unknown.took]);
  assert.deepEqual(known.body, { field: 'code', error: 'that code does not match, or it has expired: ask for a new one' });
  assert.equal(known.later, undefined);
});

test('the right code signs in, opens the login\'s account with the invite it asked with, and answers with the session', async () => {
  const w = world();
  const out = await w.answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { session, account: true });
  assert.ok(w.calls.includes(`player(tok):open_account:${JSON.stringify({ code: INVITE })}`));
  assert.equal(out.took % ANSWER_FLOOR_MS, 0);
});

test('the version of the code the register form agreed to rides with the login, and open_account is given it; a request without one is given none', async () => {
  const w = world({ mode: 'open' });
  await (await w.answer(form({ conduct: 3 }))).later?.();
  await (await w.answer(form())).later?.();
  for (const bad of [0, 1.5, '3', null, true, -1]) await (await w.answer(form({ conduct: bad }))).later?.();
  const asked = w.calls.filter((c) => c.startsWith('requestCode'));
  assert.equal(asked[0], `requestCode:${UNKNOWN}:${JSON.stringify({ create: true, invite: null, redirect: `${SITE}/register`, conduct: 3 })}`);
  assert.equal(asked.length, 8);
  assert.ok(asked.slice(1).every((c) => c === `requestCode:${UNKNOWN}:${JSON.stringify({ create: true, invite: null, redirect: `${SITE}/register` })}`), 'only a positive whole number is carried');
  // And at verification: the metadata's version goes to open_account as conduct_version, and nothing is passed where there is none.
  const withVersion = world();
  withVersion.answerWith({ user_metadata: { invite: INVITE, conduct: 3 } });
  await withVersion.answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  assert.ok(withVersion.calls.includes(`player(tok):open_account:${JSON.stringify({ code: INVITE, conduct_version: 3 })}`));
  const viaLink = world();
  viaLink.answerWith({ user_metadata: { invite: INVITE, conduct: 3 } });
  await viaLink.answer({ action: 'verifyLink', tokenHash: LINK });
  assert.ok(viaLink.calls.includes(`player(tok):open_account:${JSON.stringify({ code: INVITE, conduct_version: 3 })}`), 'the link opens the account with the version too');
  const without = world();
  await without.answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  assert.ok(without.calls.includes(`player(tok):open_account:${JSON.stringify({ code: INVITE })}`), 'no version, none passed');
});

test('no path takes a password', async () => {
  const w = world();
  for (const action of ['signUp', 'signIn', 'reset', 'resend']) {
    const out = await w.answer({ action, email: KNOWN, password: 'right password', invite: INVITE });
    assert.deepEqual(out.body, { field: 'action', error: 'the actions are requestCode, verifyCode and verifyLink' }, action);
  }
  assert.ok(!w.calls.some((c) => !c.startsWith('service')), 'a password request reached Auth');
  // Nor does a code request carry one on to Auth.
  const asked = await w.answer({ action: 'requestCode', email: KNOWN, password: 'sneaked in' });
  await asked.later?.();
  assert.ok(!w.calls.some((c) => c.includes('sneaked in')));
});

test('a login whose invite was spent signs in with no account, and is told the way out', async () => {
  const w = world();
  const spent = new DatabaseError('open_account: that invite opens nothing', 'P0001', 400, 'that invite opens nothing', REFUSAL_HINT);
  const out = await runAccount({
    auth: { ...noAuth, verifyCode: async () => ({ session: { access_token: 't', refresh_token: 'r', expires_in: 1, user: { id: 'u', user_metadata: {} } } }) },
    service: { rpc: async () => { throw new Error('unused'); } },
    player: () => ({ rpc: async () => { throw spent; } }),
    clock: w.clock,
    site: SITE,
  }, { action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(out.status, 200);
  const body = out.body as { account: boolean; why: string };
  assert.equal(body.account, false);
  assert.match(body.why, /that invite opens nothing.*another invite/);
});

test('a login with no invite in its metadata opens its account with none; a database failure is a retry-later', async () => {
  const w = world();
  const calls: string[] = [];
  const plain = { access_token: 't', refresh_token: 'r', expires_in: 1, user: { id: 'u' } };
  const base: Auth = { ...noAuth, verifyCode: async () => ({ session: plain }) };
  const out = await runAccount({ auth: base, service: { rpc: async () => null as never }, player: () => ({ rpc: async <T>(fn: string, args: Record<string, unknown>) => { calls.push(`${fn}:${JSON.stringify(args)}`); return { opened: true } as T; } }), clock: w.clock, site: SITE },
    { action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(out.status, 200);
  assert.deepEqual(calls, ['open_account:{"code":null}']);
  const broken = await runAccount({ auth: base, service: { rpc: async () => null as never }, player: () => ({ rpc: async () => { throw new DatabaseError('open_account: boom', '42P01', 500); } }), clock: w.clock, site: SITE },
    { action: 'verifyCode', email: KNOWN, code: CODE });
  assert.deepEqual([broken.status, broken.body], [503, { error: 'signing in is not working right now; try again' }]);
});

test('a login signing in while registration is closed is told its way out is an admin\'s, not another invite', async () => {
  const w = world();
  const closed = new DatabaseError('open_account: registration is closed', 'P0001', 400, 'registration is closed', REFUSAL_HINT);
  const out = await runAccount({
    auth: { ...noAuth, verifyCode: async () => ({ session: { access_token: 't', refresh_token: 'r', expires_in: 1, user: { id: 'u', user_metadata: {} } } }) },
    service: { rpc: async () => { throw new Error('unused'); } },
    player: () => ({ rpc: async () => { throw closed; } }),
    clock: w.clock,
    site: SITE,
  }, { action: 'verifyCode', email: KNOWN, code: CODE });
  const body = out.body as { account: boolean; why: string };
  assert.equal(body.account, false);
  assert.match(body.why, /registration is closed; when an admin opens it again, your next sign-in opens your account/);
  assert.doesNotMatch(body.why, /another invite/);
});

test('a malformed request is refused by its field, in the same time as any answer', async () => {
  const w = world();
  for (const [request, field] of [
    [{ action: 'requestCode', email: 'no-at-sign', invite: INVITE }, 'email'],
    [{ action: 'requestCode' }, 'email'],
    [{ action: 'verifyCode', email: UNKNOWN }, 'code'],
    [{ action: 'verifyCode', email: UNKNOWN, code: 'abc' }, 'code'],
    [{ action: 'verifyCode', email: UNKNOWN, code: '1'.repeat(11) }, 'code'],
    [{ action: 'delete' }, 'action'],
  ] as const) {
    const out = await w.answer(request);
    assert.equal(out.status, 400, JSON.stringify(request));
    assert.equal((out.body as { field: string }).field, field, JSON.stringify(request));
    assert.equal(out.took, ANSWER_FLOOR_MS);
  }
});

test('work that runs past the floor is rounded up to the next whole floor, so its length still shows nothing', async () => {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const slow: Auth = { ...noAuth, verifyCode: async () => { now += ANSWER_FLOOR_MS + 7; return { refused: 'code' }; } };
  const out = await runAccount({ auth: slow, service: { rpc: async () => null as never }, player: () => ({ rpc: async () => null as never }), clock, site: SITE }, { action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(out.status, 400);
  assert.equal(now, 2 * ANSWER_FLOOR_MS);
});

test('Auth failing to answer a code is a plain retry-later, in the same time', async () => {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const down: Auth = { ...noAuth, verifyCode: async () => { throw new Error('upstream 503'); } };
  const out = await runAccount({ auth: down, service: { rpc: async () => null as never }, player: () => ({ rpc: async () => null as never }), clock, site: SITE }, { action: 'verifyCode', email: KNOWN, code: CODE });
  assert.deepEqual([out.status, out.body, now], [503, { error: 'signing in is not working right now; try again' }, ANSWER_FLOOR_MS]);
});

test('a banned login that gives the right code is told plainly it is barred (403 with the barred hint), never "try again"; asking for its code answers like any other', async () => {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const banned: Auth = { requestCode: async () => {}, verifyCode: async () => ({ refused: 'barred' }), verifyLink: async () => ({ refused: 'barred' }) };
  const service: Db = { rpc: async <T>() => null as T };
  const player = (): Db => ({ rpc: async <T>() => null as T });
  const out = await runAccount({ auth: banned, service, player, clock, site: SITE }, { action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(out.status, 403);
  assert.equal((out.body as { hint?: string }).hint, 'kayfabb.barred');
  assert.match((out.body as { error: string }).error, /locked/);
  assert.doesNotMatch((out.body as { error: string }).error, /try again/);
  // The emailed link of a banned login lands on the same bar, never on "that link does not work".
  const viaLink = await runAccount({ auth: banned, service, player, clock, site: SITE }, { action: 'verifyLink', tokenHash: LINK });
  assert.equal(viaLink.status, 403);
  assert.equal((viaLink.body as { hint?: string }).hint, 'kayfabb.barred');
  assert.doesNotMatch((viaLink.body as { error: string }).error, /try again|link does not work/);
  // Asking for a code is answered the same for the banned address as for one with no login.
  const a = await runAccount({ auth: banned, service, player, clock, site: SITE }, { action: 'requestCode', email: KNOWN });
  const b = await runAccount({ auth: banned, service, player, clock, site: SITE }, { action: 'requestCode', email: UNKNOWN });
  assert.deepEqual([a.status, a.body], [b.status, b.body]);
});

test('asking for a code for a banned account\'s address answers as for any other address: same status, body, time and request to Auth (the owner: a refusal that proves nothing about who has an account)', async () => {
  const seen: { email: string; options: unknown }[] = [];
  const run = async (email: string) => {
    let now = 0;
    const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
    // Auth bans the known address's login: it says so only to a correct code, never to a request for one.
    const auth: Auth = { requestCode: async (e, options) => { seen.push({ email: e, options }); }, verifyCode: async (e) => (e === KNOWN ? { refused: 'barred' } : { refused: 'code' }), verifyLink: async () => ({ refused: 'link' }) };
    const service: Db = { rpc: async <T>(fn: string) => (fn === 'register_attempt' ? true : fn === 'door_check' ? 'same' : 'opens') as T };
    const out = await runAccount({ auth, service, player: () => ({ rpc: async <T>() => null as T }), clock, site: SITE }, { action: 'requestCode', email, shownFor: 5_000 });
    await out.later?.();
    return { status: out.status, body: out.body, took: now };
  };
  const banned = await run(KNOWN);
  const other = await run(UNKNOWN);
  assert.deepEqual(banned, other);
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0]?.options, seen[1]?.options);
  assert.equal(banned.status, 202);
});

test('a link\'s hash Auth accepts signs in, opens the login\'s account with the invite it asked with, and answers with the session', async () => {
  const w = world();
  const out = await w.answer({ action: 'verifyLink', tokenHash: LINK });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { session, account: true });
  assert.ok(w.calls.includes(`player(tok):open_account:${JSON.stringify({ code: INVITE })}`));
  assert.equal(out.took % ANSWER_FLOOR_MS, 0);
  assert.equal(out.later, undefined);
});

test('a link for a login whose invite was spent signs in with no account, and says what a code says for it', async () => {
  const w = world();
  const spent = new DatabaseError('open_account: that invite opens nothing', 'P0001', 400, 'that invite opens nothing', REFUSAL_HINT);
  const base = { service: { rpc: async () => { throw new Error('unused'); } } as Db, player: () => ({ rpc: async () => { throw spent; } }) as Db, clock: w.clock, site: SITE };
  const bare = { access_token: 't', refresh_token: 'r', expires_in: 1, user: { id: 'u', user_metadata: {} } };
  const viaLink = await runAccount({ ...base, auth: { ...noAuth, verifyLink: async () => ({ session: bare }) } }, { action: 'verifyLink', tokenHash: LINK });
  const viaCode = await runAccount({ ...base, auth: { ...noAuth, verifyCode: async () => ({ session: bare }) } }, { action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(viaLink.status, 200);
  assert.equal((viaLink.body as { account: boolean }).account, false);
  assert.match((viaLink.body as { why: string }).why, /that invite opens nothing.*another invite/);
  assert.deepEqual(viaLink.body, viaCode.body);
});

test('a hash Auth refuses is one sentence, in a whole number of floors; a malformed one reads alike and never reaches Auth', async () => {
  const w = world();
  const refusedByAuth = await w.answer({ action: 'verifyLink', tokenHash: 'pkce_0123456789abcdef-SPENT_hash' });
  assert.equal(refusedByAuth.status, 400);
  assert.deepEqual(refusedByAuth.body, LINK_NO_MATCH);
  assert.equal(refusedByAuth.took % ANSWER_FLOOR_MS, 0);
  assert.equal(refusedByAuth.later, undefined);
  assert.equal(w.calls.filter((c) => c === 'verifyLink').length, 1);
  const m = world();
  for (const tokenHash of ['', 42, 'a'.repeat(300), 'has a space in it 0123456789', 'short', undefined, ' ' + 'a'.repeat(15) + ' ']) {
    const out = await m.answer({ action: 'verifyLink', tokenHash });
    assert.equal(out.status, 400, String(tokenHash));
    assert.deepEqual(out.body, LINK_NO_MATCH, String(tokenHash));
    assert.equal(out.took % ANSWER_FLOOR_MS, 0);
  }
  assert.ok(!m.calls.includes('verifyLink'), 'a malformed hash reached Auth');
  // Spaces at the ends are not part of a hash, as for an address.
  assert.equal((await m.answer({ action: 'verifyLink', tokenHash: ` ${LINK} ` })).status, 200);
});

test('Auth failing to answer a link is a plain retry-later, in the same time', async () => {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const down: Auth = { ...noAuth, verifyLink: async () => { throw new Error('upstream 503'); } };
  const out = await runAccount({ auth: down, service: { rpc: async () => null as never }, player: () => ({ rpc: async () => null as never }), clock, site: SITE }, { action: 'verifyLink', tokenHash: LINK });
  assert.deepEqual([out.status, out.body, now], [503, { error: 'signing in is not working right now; try again' }, ANSWER_FLOOR_MS]);
});

test('the link\'s page is Register for an application and Sign in otherwise, and carries a next on this site, encoded once; a next that fails the rule is dropped without a word', async () => {
  for (const [base, page] of [[{ action: 'requestCode', email: KNOWN }, 'sign-in'], [form(), 'register']] as const) {
    const asked = async (request: Record<string, unknown>) => {
      const w = world({ mode: 'open' });
      const out = await w.answer({ ...base, ...request });
      await out.later?.();
      const call = w.calls.find((c) => c.startsWith('requestCode'))!;
      return { out, redirect: (JSON.parse(call.slice(call.indexOf('{'))) as { redirect: string }).redirect };
    };
    assert.equal((await asked({ next: '/board/general?page=2' })).redirect, `${SITE}/${page}?next=%2Fboard%2Fgeneral%3Fpage%3D2`);
    const none = await asked({});
    for (const next of ['/', '//evil.example', 'https://evil.example/', '/\\evil.example', '/.//evil.example', '/./\\evil.example', '/' + 'a'.repeat(512), 7, null, {}]) {
      const dropped = await asked({ next });
      assert.equal(dropped.redirect, `${SITE}/${page}`, JSON.stringify(next).slice(0, 40));
      assert.deepEqual([dropped.out.status, dropped.out.body, dropped.out.took], [none.out.status, none.out.body, none.out.took]);
    }
    const kept = await asked({ next: '/standings' });
    assert.deepEqual([kept.out.status, kept.out.body, kept.out.took], [none.out.status, none.out.body, none.out.took], 'a kept next answers as none does');
  }
});

test('next is never logged', async () => {
  const seen: unknown[][] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => { seen.push(a); };
  try {
    const w = world();
    await (await w.answer({ action: 'requestCode', email: KNOWN, next: '/secret-thread' })).later?.();
    await (await w.answer({ action: 'requestCode', email: KNOWN, next: '//evil.example/secret-thread' })).later?.();
  } finally { console.error = real; }
  assert.ok(!JSON.stringify(seen).includes('secret-thread'));
});

// ---- The door (Task 5): the builder's own cases; the acceptance pack holds the Spec's ----

/** A world with the door's pieces: it writes down every service call, and answers as the cases ask. */
function door(o: { attempt?: unknown; variants?: string[]; noteThrows?: boolean; ip?: string | null; secret?: string; sendThrows?: boolean } = {}) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
  const sent: string[] = [];
  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      if (fn === 'register_attempt') return ('attempt' in o ? o.attempt : true) as T;
      if (fn === 'door_check') return ((o.variants ?? []).includes(String(args.address)) ? 'variant' : 'none') as T;
      if (fn === 'note_network' && o.noteThrows) throw new Error('note_network is down');
      return (fn === 'invite_open' ? 'opens' : null) as T;
    },
  };
  const auth: Auth = { requestCode: async () => {}, verifyCode: async (e, c) => (e === KNOWN && c === CODE ? { session } : { refused: 'code' }), verifyLink: async () => ({ refused: 'link' }) };
  const answer = async (request: unknown) => {
    const start = now;
    const out = await runAccount({
      auth, service, player: () => ({ rpc: async <T>(fn: string, args: Record<string, unknown>) => { rpcs.push({ fn, args }); return ({ account: 'u1' }) as T; } }), clock, site: SITE,
      ...(o.ip === undefined ? {} : { ip: o.ip }), ...(o.secret === undefined ? {} : { secret: o.secret }),
      sendVariant: async (a) => { sent.push(a); if (o.sendThrows) throw new Error('mailer down'); },
    }, request);
    return { ...out, took: now - start };
  };
  return { answer, rpcs, sent };
}

test('the IP key is "ip:" and the hex of HMAC-SHA-256(secret, ip): a known vector, stable, and different for another IP or secret', async () => {
  // RFC 4231 test case 2: key "Jefe", data "what do ya want for nothing?".
  assert.equal(await ipKey('what do ya want for nothing?', 'Jefe'), 'ip:5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  assert.equal(await ipKey('1.2.3.4', 's'), await ipKey('1.2.3.4', 's'));
  assert.notEqual(await ipKey('1.2.3.4', 's'), await ipKey('1.2.3.5', 's'));
  assert.notEqual(await ipKey('1.2.3.4', 's'), await ipKey('1.2.3.4', 't'));
  for (const none of [null, undefined, '']) assert.equal(await ipKey(none, 's'), null);
  assert.equal(await ipKey('1.2.3.4', undefined), null, 'no key to make it with: no ip key, never the raw ip');
});

test('an ip with no secret is no ip: the count is asked with a null key and the raw ip goes nowhere', async () => {
  const w = door({ ip: '9.9.9.9' });
  await w.answer({ action: 'requestCode', email: UNKNOWN, shownFor: 5_000 });
  assert.deepEqual(w.rpcs.find((c) => c.fn === 'register_attempt')?.args, { ip_key: null, address: UNKNOWN });
  assert.ok(!JSON.stringify(w.rpcs).includes('9.9.9.9'));
});

test('an ask with no IP key is logged, naming neither the address nor the IP; one with a key is not (#2275)', async () => {
  const seen: unknown[][] = [];
  const real = console.warn;
  console.warn = (...a: unknown[]) => { seen.push(a); };
  try {
    await door({ ip: '9.9.9.9', secret: 's' }).answer({ action: 'requestCode', email: UNKNOWN, shownFor: 5_000 });
    assert.deepEqual(seen, []);
    await door({ ip: '9.9.9.9' }).answer({ action: 'requestCode', email: UNKNOWN, shownFor: 5_000 });
  } finally { console.warn = real; }
  assert.deepEqual(seen, [['no IP key: the address limit is not counted for this ask']]);
  assert.ok(!JSON.stringify(seen).includes(UNKNOWN) && !JSON.stringify(seen).includes('9.9.9.9'));
});

test('a count that does not say true is a 429, the same for every address, held to the floor', async () => {
  for (const attempt of [false, null]) {
    const a = await door({ attempt }).answer({ action: 'requestCode', email: KNOWN, shownFor: 5_000 });
    const b = await door({ attempt }).answer({ action: 'requestCode', email: UNKNOWN, shownFor: 5_000 });
    assert.equal(a.status, 429);
    assert.deepEqual([a.status, a.body, a.took], [b.status, b.body, b.took]);
    assert.equal(a.took, ANSWER_FLOOR_MS);
    assert.equal(a.later, undefined);
  }
});

test('a throwaway address with its root dot is refused too (the shape check lets it through, then the throwaway check holds it)', async () => {
  const w = door();
  const out = await w.answer({ action: 'requestCode', email: 'x@mailinator.com.', shownFor: 5_000 });
  assert.equal(out.status, 400);
  assert.deepEqual(out.body, { field: 'email', error: 'use an address you keep: this site does not take throwaway addresses' });
  assert.equal(w.rpcs.length, 0, 'nothing is counted');
});

test('a variant and a stranger answer alike (status, body, floor); only the later differs; a sendVariant that throws is caught in later', async () => {
  const w = door({ variants: [UNKNOWN], sendThrows: true });
  const variant = await w.answer({ action: 'requestCode', email: UNKNOWN, shownFor: 5_000 });
  const none = await door().answer({ action: 'requestCode', email: 'stranger@test.invalid', shownFor: 5_000 });
  assert.deepEqual([variant.status, variant.body, variant.took], [none.status, none.body, none.took]);
  const errors: unknown[][] = [];
  const log = console.error;
  console.error = (...a: unknown[]) => { errors.push(a); };
  try { await assert.doesNotReject(() => variant.later!()); } finally { console.error = log; }
  assert.deepEqual(w.sent, [UNKNOWN]);
  assert.equal(errors.length, 1, 'the failed send is logged');
});

/** A world for the door's own emails: `counted` is what `door_email_counted` answers (an Error is thrown instead), and `found` what `door_check` says. */
function doorEmails(found: 'none' | 'variant', counted: unknown, senders = true) {
  const sent: string[] = [];
  const service: Db = {
    rpc: async <T>(fn: string) => {
      if (fn === 'register_attempt') return true as T;
      if (fn === 'door_check') return found as T;
      if (fn === 'door_email_counted') {
        if (counted instanceof Error) throw counted;
        return counted as T;
      }
      return null as T;
    },
  };
  const send = async (a: string) => { sent.push(a); };
  const later = async () => {
    const out = await runAccount({ auth: noAuth, service, player: () => service, clock: { now: () => 0, sleep: async () => {} }, site: SITE, ...(senders ? { sendVariant: send, sendNoAccount: send } : {}) }, { action: 'requestCode', email: UNKNOWN, shownFor: 5_000 });
    const written: string[] = [];
    const real = { log: console.log, warn: console.warn, error: console.error };
    for (const method of ['log', 'warn', 'error'] as const) console[method] = (...a: unknown[]) => { written.push(a.join(' ')); };
    try { await out.later!(); } finally { Object.assign(console, real); }
    return written;
  };
  return { later, sent };
}

const DOOR_EMAILS = [['none', 'no-account'], ['variant', 'variant']] as const;

test('a count that says false sends neither of the door\'s emails, and logs which one was not sent, without the address', async () => {
  for (const [found, which] of DOOR_EMAILS) {
    const w = doorEmails(found, false);
    const written = await w.later();
    assert.deepEqual(w.sent, [], which);
    assert.equal(written.length, 1, which);
    assert.ok(written[0]!.includes(`the ${which} email was not sent`), written[0]);
    assert.ok(!written[0]!.includes(UNKNOWN), written[0]);
  }
});

test('a count that answers neither true nor false sends', async () => {
  for (const [found, which] of DOOR_EMAILS) {
    const w = doorEmails(found, null);
    await w.later();
    assert.deepEqual(w.sent, [UNKNOWN], which);
  }
});

test('with no sender handed in, nothing is sent and nothing is logged as a failure', async () => {
  for (const [found, which] of DOOR_EMAILS) assert.deepEqual(await doorEmails(found, true, false).later(), [], which);
});

test('a count that throws sends nothing, and is logged with the address it quotes replaced', async () => {
  for (const [found, which] of DOOR_EMAILS) {
    const w = doorEmails(found, new Error(`no count for ${UNKNOWN.toUpperCase()}`));
    const written = await w.later();
    assert.deepEqual(w.sent, [], which);
    assert.deepEqual(written, [`the ${which} email failed no count for (the address)`]);
  }
});

test('a sign-in notes the network after its session is had, even where the account does not open; a throw is logged and the answer is unchanged', async () => {
  const w = door({ ip: '9.9.9.9', secret: 's', noteThrows: true });
  const errors: unknown[][] = [];
  const log = console.error;
  console.error = (...a: unknown[]) => { errors.push(a); };
  let out;
  try { out = await w.answer({ action: 'verifyCode', email: KNOWN, code: CODE }); } finally { console.error = log; }
  assert.equal(out.status, 200);
  assert.deepEqual(w.rpcs.filter((c) => c.fn === 'note_network').map((c) => c.args), [{ login: 'u1', key: await ipKey('9.9.9.9', 's') }]);
  assert.equal(errors.length, 1);
  assert.ok(!JSON.stringify(errors).includes('9.9.9.9'));
});

test('the sign-in that registers an account notes its network after the account is opened, so the note finds the account', async () => {
  const w = door({ ip: '9.9.9.9', secret: 's' });
  const out = await w.answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(out.status, 200);
  const order = w.rpcs.map((c) => c.fn).filter((fn) => fn === 'open_account' || fn === 'note_network');
  assert.deepEqual(order, ['open_account', 'note_network']);
});

test('ipFrom: no header named reads no header; a named one is its value through ipOf; a named one that is absent is none', () => {
  const read: string[] = [];
  const headers = { get: (name: string) => { read.push(name); return name === 'x-real-ip' ? '6.6.6.6, 203.0.113.7' : null; } };
  assert.equal(ipFrom(null, headers), null);
  assert.deepEqual(read, [], 'no header is read where none is named');
  assert.equal(ipFrom('x-real-ip', headers), '203.0.113.7');
  assert.deepEqual(read, ['x-real-ip']);
  assert.equal(ipFrom('x-other', headers), null);
});

test('ipOf: the last entry of a comma list, trimmed; none for an absent, empty or over-long value', () => {
  assert.equal(ipOf('203.0.113.7'), '203.0.113.7');
  assert.equal(ipOf('6.6.6.6, 10.0.0.1 ,  203.0.113.7 '), '203.0.113.7');
  assert.equal(ipOf(null), null);
  assert.equal(ipOf(undefined), null);
  assert.equal(ipOf(''), null);
  assert.equal(ipOf('  '), null);
  assert.equal(ipOf('1.2.3.4,'), null);
  assert.equal(ipOf('a'.repeat(64)), 'a'.repeat(64));
  assert.equal(ipOf('a'.repeat(65)), null);
});

test('ipSecretOf: the set variable as it is, else a labeled derivation of the service key; never empty', () => {
  assert.equal(ipSecretOf('own', 'svc'), 'own');
  assert.equal(ipSecretOf('', 'svc'), 'door-ip:svc');
  assert.equal(ipSecretOf(undefined, 'svc'), 'door-ip:svc');
});

const THEME = {
  name: 'Fixture Forum',
  site: 'https://example.test',
  assets: { smoke: 'https://example.test/s.jpg', cutPanel: 'https://example.test/p.png', cutButton: 'https://example.test/b.png', coin: 'https://example.test/c.png' },
  fonts: [],
  stacks: { display: 'Impact, sans-serif', body: 'Arial, sans-serif' },
  colors: { ground: '#000010', field: '#101020', text: '#e0e0e0', text2: '#c0c0c0', hi: '#ffffff', pale: '#ddddff', neon: '#00ff88', neonText: '#00ee77', violet: '#9966ff', ink: '#001008' },
};

test('the variant email with no reply-to address is still sent: the no-reply wording, and no reply-to (replyTo null, which the mailer sends as no header)', async () => {
  const sent: import('../../../engine/system/mail.ts').MailMessage[] = [];
  await variantMail(null, async (m) => { sent.push(m); }, () => 'k', THEME)('a@example.test');
  assert.equal(sent.length, 1);
  const m = sent[0]!;
  assert.equal(m.to, 'a@example.test');
  assert.equal(m.replyTo, null);
  assert.equal(m.subject, 'About signing in here');
  assert.match(m.text, /this email has no reply address yet/);
  assert.doesNotMatch(m.text, /reply to this email/i);
  assert.match(m.html, /this email has no reply address yet/);
  assert.equal(m.idempotencyKey, 'kayfabb-door-k');
});

test('where the settings could not be read (replyTo undefined) the variant email is not sent: neither wording is known to be true then', async () => {
  const sent: import('../../../engine/system/mail.ts').MailMessage[] = [];
  await variantMail(undefined, async (m) => { sent.push(m); }, () => 'k', THEME)('a@example.test');
  assert.deepEqual(sent, []);
});

test('the variant email goes to the address with the admins as reply-to, the variant subject, a text body, an html body and a door idempotency key', async () => {
  const sent: import('../../../engine/system/mail.ts').MailMessage[] = [];
  await variantMail('admins@example.test', async (m) => { sent.push(m); }, () => 'uuid-1', THEME)('a@example.test');
  assert.equal(sent.length, 1);
  const m = sent[0]!;
  assert.equal(m.to, 'a@example.test');
  assert.equal(m.replyTo, 'admins@example.test');
  assert.equal(m.subject, 'About signing in here');
  assert.match(m.text, /already has an account/i);
  assert.match(m.html, /<html/i);
  assert.match(m.html, /already has an account/);
  assert.match(m.text, /reply to this email from this address/);
  assert.equal(m.idempotencyKey, 'kayfabb-door-uuid-1');
});

test('the variant email is rendered for a provider, not for Go templates: words holding "{{" are escaped text, not a refusal', async () => {
  const sent: import('../../../engine/system/mail.ts').MailMessage[] = [];
  const mail = { subject: 'S', preheader: 'P', blocks: [{ type: 'paragraph' as const, text: 'braces {{ here }}' }] };
  await variantMail('admins@example.test', async (m) => { sent.push(m); }, () => 'k', THEME, mail)('a@example.test');
  assert.match(sent[0]!.html, /braces \{\{ here \}\}/);
});

test('a failed note_network is logged by the function and SQLSTATE, or by the class alone: its words can hold an address', async () => {
  const w = world();
  for (const [thrown, line] of [
    [new DatabaseError(`note_network: duplicate key (${KNOWN})`, '23505', 409), 'note_network [23505]'],
    [new TypeError(`no route for ${KNOWN}`), 'TypeError'],
  ] as const) {
    const seen: unknown[][] = [];
    const real = console.error;
    console.error = (...a: unknown[]) => { seen.push(a); };
    const service: Db = { rpc: async () => { throw thrown; } };
    const auth: Auth = { ...noAuth, verifyCode: async () => ({ session }) };
    const player = (): Db => ({ rpc: async <T>() => ({}) as T });
    try {
      const out = await runAccount({ auth, service, player, clock: w.clock, site: SITE, ip: '203.0.113.7', secret: 's' }, { action: 'verifyCode', email: KNOWN, code: CODE });
      assert.equal(out.status, 200);
    } finally { console.error = real; }
    assert.deepEqual(seen, [['note_network failed', line]]);
  }
});
