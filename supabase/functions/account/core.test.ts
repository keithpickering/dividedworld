import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_FLOOR_MS, runAccount, type Auth, type Session } from './core.ts';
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
const noAuth: Auth = { requestCode: async () => {}, verifyCode: async () => ({ refused: 'code' }), verifyLink: async () => ({ refused: 'link' }) };

const RULES = { classes: ['alpha', 'beta'], fields: [{ key: 'bio', max: 20 }] };
const KEY = 'service-key-for-tests';
const FORM = { name: 'Fighter One', class: 'alpha', pronouns: { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false }, fields: { bio: 'Raised by wolves.' }, trap: '', shownFor: 60_000 };
const apply = (email: string, application: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({ action: 'requestCode', email, invite: INVITE, application: { ...FORM, ...application }, ...more });
const TOO_MANY = 'too many applications from here; try again in an hour';

/**
 * A virtual clock, and a Supabase Auth whose work takes longer for an address it knows, as
 * finding a login and sending it a code takes longer than finding none: the answer must not show it.
 */
function world(options: { mode?: 'open' | 'invite' | 'closed'; taken?: string[]; ip?: string | null; secret?: string } = {}) {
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
  // The tables the submission path counts in and writes, as the database would: register_attempt's limits are its defaults (10 for an IP, 3 for an address) and it records nothing on a refusal.
  const attempts: string[] = [];
  const saved: Record<string, unknown>[] = [];
  const service: Db = { rpc: async <T>(fn: string, args: Record<string, unknown>) => {
    calls.push(`service:${fn}:${JSON.stringify(args)}`);
    if (fn === 'name_open') return !(options.taken ?? []).includes(String(args.name)) as T;
    if (fn === 'save_application') { saved.push(args.payload as Record<string, unknown>); return null as T; }
    if (fn === 'register_attempt') {
      const count = (k: unknown) => attempts.filter((a) => a === k).length;
      if ((args.ip_key !== null && count(args.ip_key) >= 10) || count(args.address_key) >= 3) return false as T;
      if (args.ip_key !== null) attempts.push(String(args.ip_key));
      attempts.push(String(args.address_key));
      return true as T;
    }
    return (fn === 'invite_open' ? (mode === 'closed' ? 'closed' : mode === 'open' || args.code === INVITE ? 'opens' : 'nothing') : null) as T;
  } };
  const player = (token: string): Db => ({ rpc: async <T>(fn: string, args: Record<string, unknown>) => { calls.push(`player(${token}):${fn}:${JSON.stringify(args)}`); return { account: 'u1', opened: true } as T; } });
  const answer = async (request: unknown) => {
    const start = now;
    const out = await runAccount({ auth, service, player, clock, site: SITE, rules: async () => { calls.push('rules'); return RULES; }, ip: options.ip === undefined ? '203.0.113.7' : options.ip, secret: options.secret ?? KEY }, request);
    return { ...out, took: now - start };
  };
  return { answer, calls, clock, saved, attempts, answerWith: (user: Partial<Session['user']>) => { override = user; } };
}

test('asking for a code answers the same, in the same time, for an address with an account and one without, and asks Auth only after', async () => {
  for (const invite of [INVITE, undefined]) {
    const w = world();
    const known = await w.answer({ action: 'requestCode', email: KNOWN, invite });
    const unknown = await w.answer({ action: 'requestCode', email: UNKNOWN, invite });
    assert.equal(known.status, 202);
    assert.deepEqual([known.status, known.body, known.took], [unknown.status, unknown.body, unknown.took]);
    assert.equal(known.took, ANSWER_FLOOR_MS);
    assert.ok(!w.calls.some((c) => c.startsWith('requestCode')), 'Auth was asked before the answer');
    await known.later?.();
    await unknown.later?.();
    assert.equal(w.calls.filter((c) => c.startsWith('requestCode')).length, 2);
  }
});

test('the answer to a code request says what a new player needs and what to do if nothing comes, the same for every address', async () => {
  const out = await world().answer({ action: 'requestCode', email: UNKNOWN });
  const message = (out.body as { message: string }).message;
  assert.match(message, /invite/);
  assert.match(message, /ask again/);
});

test('a code asked for with an invite that opens may make a login; one asked for without, where an invite is needed, only signs one in', async () => {
  const w = world();
  await (await w.answer({ action: 'requestCode', email: UNKNOWN, invite: INVITE })).later?.();
  await (await w.answer({ action: 'requestCode', email: UNKNOWN })).later?.();
  assert.deepEqual(w.calls.filter((c) => c.startsWith('requestCode')), [
    `requestCode:${UNKNOWN}:${JSON.stringify({ create: true, invite: INVITE, redirect: `${SITE}/register` })}`,
    `requestCode:${UNKNOWN}:${JSON.stringify({ create: false, invite: null, redirect: `${SITE}/sign-in` })}`,
  ]);
  // Where registration is open, anyone may make a login; where it is closed, nobody new.
  const open = world({ mode: 'open' });
  await (await open.answer({ action: 'requestCode', email: UNKNOWN })).later?.();
  assert.deepEqual(open.calls.filter((c) => c.startsWith('requestCode')), [`requestCode:${UNKNOWN}:${JSON.stringify({ create: true, invite: null, redirect: `${SITE}/register` })}`]);
  const closed = world({ mode: 'closed' });
  const out = await closed.answer({ action: 'requestCode', email: KNOWN });
  assert.equal(out.status, 202, 'a login made before registration closed still signs in');
  await out.later?.();
  assert.deepEqual(closed.calls.filter((c) => c.startsWith('requestCode')), [`requestCode:${KNOWN}:${JSON.stringify({ create: false, invite: null, redirect: `${SITE}/sign-in` })}`]);
});

test('an invite that opens nothing still sends a returning player their code, and says so the same for every address', async () => {
  for (const email of [KNOWN, UNKNOWN]) {
    const w = world();
    const bad = await w.answer({ action: 'requestCode', email, invite: 'not a code' });
    assert.equal(bad.status, 202);
    assert.equal((bad.body as { invite: string }).invite, 'that invite opens nothing, so no new login is made with it');
    await bad.later?.();
    assert.deepEqual(w.calls.filter((c) => c.startsWith('requestCode')), [`requestCode:${email}:${JSON.stringify({ create: false, invite: null, redirect: `${SITE}/sign-in` })}`]);
    const shut = world({ mode: 'closed' });
    const closed = await shut.answer({ action: 'requestCode', email, invite: INVITE });
    assert.equal(closed.status, 202);
    assert.equal((closed.body as { invite: string }).invite, 'registration is closed, so no new login is made');
    await closed.later?.();
    assert.deepEqual(shut.calls.filter((c) => c.startsWith('requestCode')), [`requestCode:${email}:${JSON.stringify({ create: false, invite: null, redirect: `${SITE}/sign-in` })}`]);
  }
  // An invite longer than any code, or not text at all, opens nothing, and is said so.
  for (const invite of ['x'.repeat(65), 42]) {
    const out = await world().answer({ action: 'requestCode', email: UNKNOWN, invite });
    assert.equal((out.body as { invite?: string }).invite, 'that invite opens nothing, so no new login is made with it', String(invite));
  }
});

test('an address and a code are read as a player types them: spaces at the ends of either, and inside a code, are not part of them', async () => {
  const w = world();
  const asked = await w.answer({ action: 'requestCode', email: `  ${KNOWN} `, invite: INVITE });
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
  await (await w.answer({ action: 'requestCode', email: UNKNOWN, conduct: 3 })).later?.();
  await (await w.answer({ action: 'requestCode', email: UNKNOWN })).later?.();
  for (const bad of [0, 1.5, '3', null, true, -1]) await (await w.answer({ action: 'requestCode', email: UNKNOWN, conduct: bad })).later?.();
  const asked = w.calls.filter((c) => c.startsWith('requestCode'));
  assert.equal(asked[0], `requestCode:${UNKNOWN}:${JSON.stringify({ create: true, invite: null, redirect: `${SITE}/register`, conduct: 3 })}`);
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
  const asked = await w.answer({ action: 'requestCode', email: KNOWN, invite: INVITE, password: 'sneaked in' });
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
    const service: Db = { rpc: async <T>() => 'opens' as T };
    const out = await runAccount({ auth, service, player: () => ({ rpc: async <T>() => null as T }), clock, site: SITE }, { action: 'requestCode', email });
    await out.later?.();
    return { status: out.status, body: out.body, took: now };
  };
  const banned = await run(KNOWN);
  const other = await run(UNKNOWN);
  assert.deepEqual(banned, other);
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

test('the link\'s page follows the invite and carries a next on this site, encoded once; a next that fails the rule is dropped without a word', async () => {
  const asked = async (request: Record<string, unknown>) => {
    const w = world();
    const out = await w.answer({ action: 'requestCode', email: UNKNOWN, ...request });
    await out.later?.();
    const call = w.calls.find((c) => c.startsWith('requestCode'))!;
    return { out, redirect: (JSON.parse(call.slice(call.indexOf('{'))) as { redirect: string }).redirect };
  };
  assert.equal((await asked({ next: '/board/general?page=2' })).redirect, `${SITE}/sign-in?next=%2Fboard%2Fgeneral%3Fpage%3D2`);
  assert.equal((await asked({ next: '/board/general?page=2', invite: INVITE })).redirect, `${SITE}/register?next=%2Fboard%2Fgeneral%3Fpage%3D2`);
  const none = await asked({});
  for (const next of ['/', '//evil.example', 'https://evil.example/', '/\\evil.example', '/.//evil.example', '/./\\evil.example', '/' + 'a'.repeat(512), 7, null, {}]) {
    const dropped = await asked({ next });
    assert.equal(dropped.redirect, `${SITE}/sign-in`, JSON.stringify(next).slice(0, 40));
    assert.deepEqual([dropped.out.status, dropped.out.body, dropped.out.took], [none.out.status, none.out.body, none.out.took]);
  }
  const kept = await asked({ next: '/standings' });
  assert.deepEqual([kept.out.status, kept.out.body, kept.out.took], [none.out.status, none.out.body, none.out.took], 'a kept next answers as none does');
});

test('next is never logged', async () => {
  const seen: unknown[][] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => { seen.push(a); };
  try {
    const w = world();
    await (await w.answer({ action: 'requestCode', email: UNKNOWN, next: '/secret-thread' })).later?.();
    await (await w.answer({ action: 'requestCode', email: UNKNOWN, next: '//evil.example/secret-thread' })).later?.();
  } finally { console.error = real; }
  assert.ok(!JSON.stringify(seen).includes('secret-thread'));
});

test('an application is answered the same, in the same time, for an address with a login and one without, saved for both, and Auth is asked only after', async () => {
  const w = world();
  const known = await w.answer(apply(KNOWN));
  const unknown = await w.answer(apply(UNKNOWN));
  assert.equal(known.status, 202);
  assert.deepEqual([known.status, known.body, known.took], [unknown.status, unknown.body, unknown.took]);
  assert.equal(known.took, ANSWER_FLOOR_MS);
  assert.deepEqual((await w.answer({ action: 'requestCode', email: UNKNOWN, invite: INVITE })).body, unknown.body, 'a sign-in answers the same words');
  assert.deepEqual(w.saved.map((p) => p.address), [KNOWN, UNKNOWN]);
  assert.ok(!w.calls.some((c) => c.startsWith('requestCode')), 'Auth was asked before the answer');
  await known.later?.();
  await unknown.later?.();
  assert.deepEqual(w.calls.filter((c) => c.startsWith('requestCode')), [KNOWN, UNKNOWN].map((e) => `requestCode:${e}:${JSON.stringify({ create: true, invite: INVITE, redirect: `${SITE}/register` })}`));
  assert.deepEqual(w.saved[0], { address: KNOWN, name: 'Fighter One', class: 'alpha', pronouns: FORM.pronouns, fields: FORM.fields, invite: INVITE, conduct: null, theme: null });
});

test('the trap filled, a submit under five seconds after the page was shown, and a missing or unreal time each get the rate limit\'s words, and save nothing', async () => {
  for (const bad of [{ trap: 'http://spam' }, { shownFor: 4_999 }, { shownFor: -1 }, { shownFor: undefined }, { shownFor: 'now' }, { shownFor: Infinity }, { shownFor: null }]) {
    const w = world();
    const out = await w.answer(apply(UNKNOWN, bad));
    assert.deepEqual([out.status, out.body], [429, { error: TOO_MANY }], JSON.stringify(bad));
    assert.equal(out.took, ANSWER_FLOOR_MS);
    assert.deepEqual(w.saved, []);
    assert.deepEqual(w.attempts, []);
    assert.ok(!w.calls.includes('rules'), 'the settings were read for a refused bot');
  }
  const edge = await world().answer(apply(UNKNOWN, { shownFor: 5_000 }));
  assert.equal(edge.status, 202);
});

test('the fourth submission for one address in an hour is refused, alike for an address with a login, and nothing is saved by it', async () => {
  for (const email of [KNOWN, UNKNOWN]) {
    const w = world();
    for (let i = 0; i < 3; i++) assert.equal((await w.answer(apply(email))).status, 202);
    const fourth = await w.answer(apply(email));
    assert.deepEqual([fourth.status, fourth.body, fourth.took], [429, { error: TOO_MANY }, ANSWER_FLOOR_MS]);
    assert.equal(w.saved.length, 3);
    assert.ok(!fourth.later);
  }
});

test('the eleventh submission from one IP address in an hour is refused, whatever the addresses; another IP is not', async () => {
  const w = world();
  for (let i = 0; i < 10; i++) assert.equal((await w.answer(apply(`p${i}@test.invalid`))).status, 202, String(i));
  assert.deepEqual((await w.answer(apply('p11@test.invalid'))).body, { error: TOO_MANY });
  assert.equal((await world({ ip: '203.0.113.8' }).answer(apply('p11@test.invalid'))).status, 202);
});

test('the counts are kept by a hash of the IP address and of the address submitted, never either as written', async () => {
  const w = world();
  await w.answer(apply('Casey@Test.Invalid'));
  assert.equal(w.attempts.length, 2);
  for (const key of w.attempts) {
    assert.match(key, /^(ip|address):[0-9a-f]{64}$/);
    assert.ok(!key.includes('203.0.113.7') && !/casey/i.test(key));
  }
  await w.answer(apply('casey@test.invalid'));
  assert.equal(w.attempts[1], w.attempts[3], 'the address is counted in one case');
  // The same address in another case and with spaces around it is the one key; a different secret makes different keys (an HMAC, so a dump cannot be brute-forced without the key).
  const spaced = world();
  await spaced.answer(apply('  CASEY@test.invalid '));
  assert.equal(spaced.attempts[1], w.attempts[1]);
  const other = world({ secret: 'another-key' });
  await other.answer(apply('casey@test.invalid'));
  assert.notEqual(other.attempts[1], w.attempts[1]);
  assert.notEqual(other.attempts[0], w.attempts[0]);
});

test('with no IP address at all the IP limit is skipped and the address limit still holds', async () => {
  const w = world({ ip: null });
  for (let i = 0; i < 12; i++) assert.equal((await w.answer(apply(`n${i}@test.invalid`))).status, 202, String(i));
  assert.ok(w.attempts.every((k) => k.startsWith('address:')));
  for (let i = 0; i < 3; i++) await w.answer(apply('same@test.invalid'));
  assert.deepEqual((await w.answer(apply('same@test.invalid'))).body, { error: TOO_MANY });
});

test('a refusal after the count still spends a place, and the settings are read only after the count', async () => {
  const w = world();
  for (let i = 0; i < 3; i++) assert.equal((await w.answer(apply(UNKNOWN, { class: 'gamma' }))).status, 400);
  assert.equal(w.attempts.length, 6);
  assert.deepEqual((await w.answer(apply(UNKNOWN))).body, { error: TOO_MANY });
});

test('settings that cannot be read are a plain retry-later in the floor, never a thrown error', async () => {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const service: Db = { rpc: async <T>(fn: string) => (fn === 'register_attempt' ? true : fn === 'name_open' ? true : 'opens') as T };
  const out = await runAccount({ auth: noAuth, service, player: () => service, clock, site: SITE, secret: KEY, ip: '1.1.1.1', rules: async () => { throw new Error('settings down'); } }, apply(UNKNOWN));
  assert.equal(out.status, 503);
  assert.equal(now, ANSWER_FLOOR_MS);
});

test('a taken name is refused before anything is saved', async () => {
  const w = world({ taken: ['Fighter One'] });
  const out = await w.answer(apply(UNKNOWN));
  assert.deepEqual([out.status, out.body], [400, { field: 'name', error: 'that name is taken' }]);
  assert.deepEqual(w.saved, []);
  const bare = await world().answer(apply(UNKNOWN, { name: '  ' }));
  assert.equal((bare.body as { field: string }).field, 'name');
});

test('a class that is not the instance\'s, pronouns that are not a set, and a field the instance does not hold are each refused with the predicate named', async () => {
  const w = world();
  const cls = await w.answer(apply(`c1@test.invalid`, { class: 'gamma' }));
  assert.deepEqual([cls.status, cls.body], [400, { field: 'class', error: 'is not a class here' }]);
  const pro = await w.answer(apply(`c2@test.invalid`, { pronouns: { subject: 'xe' } }));
  assert.equal((pro.body as { field: string }).field, 'pronouns');
  assert.match((pro.body as { error: string }).error, /the pronouns have no object/);
  const undeclared = await w.answer(apply(`c3@test.invalid`, { fields: { pets: 'dog' } }));
  assert.deepEqual(undeclared.body, { field: 'fields', error: 'has "pets", which this instance has no field for' });
  const long = await w.answer(apply(`c4@test.invalid`, { fields: { bio: 'x'.repeat(21) } }));
  assert.deepEqual(long.body, { field: 'fields', error: 'has a bio of 21 characters; at most 20' });
  const notText = await w.answer(apply(`c5@test.invalid`, { fields: { bio: 7 } }));
  assert.equal((notText.body as { field: string }).field, 'fields');
  assert.deepEqual(w.saved, []);
});

test('closed registration refuses an application plainly, before anything is counted or saved', async () => {
  const w = world({ mode: 'closed' });
  const out = await w.answer(apply(UNKNOWN));
  assert.deepEqual([out.status, out.body], [400, { field: 'registration', error: 'registration is closed, so no applications are taken' }]);
  assert.deepEqual([w.saved, w.attempts], [[], []]);
});

test('the theme the form chose is saved with the row; a theme that is not a key is refused', async () => {
  const w = world();
  assert.equal((await w.answer(apply(UNKNOWN, { theme: 'fan-site' }))).status, 202);
  assert.equal(w.saved[0]!.theme, 'fan-site');
  for (const theme of ['Fan Site', '1x', '', 'x'.repeat(41), 7]) {
    const bad = await world().answer(apply(UNKNOWN, { theme }));
    assert.deepEqual([bad.status, bad.body], [400, { field: 'theme', error: 'is a lowercase key of letters, digits and hyphens' }], String(theme));
  }
});

test('the conduct version the form agreed to is saved with the row, and Auth is still given the invite and conduct as before', async () => {
  const w = world();
  const out = await w.answer(apply(UNKNOWN, {}, { conduct: 2 }));
  await out.later?.();
  assert.equal(w.saved[0]!.conduct, 2);
  assert.deepEqual(w.calls.filter((c) => c.startsWith('requestCode')), [`requestCode:${UNKNOWN}:${JSON.stringify({ create: true, invite: INVITE, redirect: `${SITE}/register`, conduct: 2 })}`]);
});

test('a request with no application is a sign-in: nothing is counted or saved', async () => {
  const w = world();
  for (let i = 0; i < 5; i++) assert.equal((await w.answer({ action: 'requestCode', email: KNOWN, invite: INVITE })).status, 202);
  assert.deepEqual([w.saved, w.attempts], [[], []]);
});
