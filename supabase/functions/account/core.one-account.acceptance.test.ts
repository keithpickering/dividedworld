// The account function's door (docs/plans/2026-12-18-one-account-plan.md, Task 5; boundary supabase/functions/account/core.ts): requestCode's seven steps in their order, the
// IP key, the variant email, and the network noted at a sign-in. Everything the function reaches is handed in: a fake Auth, a fake service database that answers
// register_attempt, door_check, invite_open and note_network and writes down every call, a virtual clock, and a sendVariant that writes down its address.
//
// Not decided by the Spec, so not asserted: the body of the 429 beyond its `error`, whether a 429 has a `later` (only that nothing is sent after it), what a request
// with an ip and no secret does, what happens when door_check itself throws, a sign-in whose account was refused (that needs the repository's DatabaseError, which is
// not this task's boundary), whether note_network is awaited before the sign-in answer or after it (the cases read the calls after the answer and its `later`), the
// shownFor of a second ask, and the `door.ipHeader` (the edge reads it, not the core).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { ANSWER_FLOOR_MS, runAccount } from './core.ts';

type Deps = Parameters<typeof runAccount>[0];
type Db = Deps['service'];
type Auth = Deps['auth'];

const KNOWN = 'known@test.invalid';
const UNKNOWN = 'nobody@test.invalid';
const VARIANT = 'v.ariant+x@test.invalid';
const INVITE = 'good-invite-code';
const CODE = '123456';
const LINK = 'pkce_0123456789abcdef-GOOD_hash';
const SITE = 'https://dw.test';
const THROWAWAY = 'x@mailinator.com';
const IP = '203.0.113.7';
const SECRET = 'a-long-test-secret';
const RATE_LIMITED = 'too many requests from here or for this address; try again within the hour';
const NO_THROWAWAY = 'use an address you keep: this site does not take throwaway addresses';
const BEFORE_MIN = 5_000;

const hmac = (ip: string, secret = SECRET) => `ip:${createHmac('sha256', secret).update(ip).digest('hex')}`;
const session = { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'u1', user_metadata: { invite: INVITE } } };

interface Options {
  mode?: 'open' | 'invite' | 'closed';
  door?: Deps['door'];
  ip?: string | null;
  secret?: string;
  /** What register_attempt answers, given the keys; true where not given. */
  attempt?: (ipKey: string | null, address: string) => boolean;
  /** The addresses door_check answers 'variant' for; every other is 'none'. */
  variants?: readonly string[];
  /** A sendVariant that throws. */
  sendThrows?: boolean;
  /** A note_network that throws. */
  noteThrows?: boolean;
  /** A sendVariant to hand in; where false, none is. */
  withSend?: boolean;
}

function world(o: Options = {}) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  /** Every call, in order: `rpc:<fn>:<args>`, `auth:requestCode:<address>`, `sendVariant:<address>`. */
  const log: string[] = [];
  const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
  const mode = o.mode ?? 'invite';
  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      log.push(`rpc:${fn}`);
      rpcs.push({ fn, args });
      if (fn === 'register_attempt') return (o.attempt ? o.attempt(args.ip_key as string | null, args.address as string) : true) as T;
      if (fn === 'door_check') return ((o.variants ?? []).includes(String(args.address)) ? 'variant' : args.address === KNOWN ? 'same' : 'none') as T;
      if (fn === 'name_open') return true as T;
      if (fn === 'invite_open') return (mode === 'closed' ? 'closed' : mode === 'open' || args.code === INVITE ? 'opens' : 'nothing') as T;
      if (fn === 'note_network') { if (o.noteThrows) throw new Error('note_network is down'); return 0 as T; }
      return null as T;
    },
  };
  const auth: Auth = {
    requestCode: async (email) => { log.push(`auth:requestCode:${email}`); },
    verifyCode: async (email, code) => { log.push('auth:verifyCode'); return email === KNOWN && code === CODE ? { session } : { refused: 'code' }; },
    verifyLink: async (hash) => { log.push('auth:verifyLink'); return hash === LINK ? { session } : { refused: 'link' }; },
  };
  const player = (): Db => ({ rpc: async <T>(fn: string) => { log.push(`player:${fn}`); return { account: 'u1', opened: true } as T; } });
  const sent: string[] = [];
  const sendVariant = async (address: string) => { log.push(`sendVariant:${address}`); sent.push(address); if (o.sendThrows) throw new Error('the mailer is down'); };
  const deps: Deps = {
    auth, service, player, clock, site: SITE, classes: ['alpha', 'beta'],
    ...(o.door !== undefined ? { door: o.door } : {}),
    ...(o.ip !== undefined ? { ip: o.ip } : {}),
    ...(o.secret !== undefined ? { secret: o.secret } : {}),
    ...(o.withSend === false ? {} : { sendVariant }),
  };
  const answer = async (request: unknown) => {
    const start = now;
    const out = await runAccount(deps, request);
    return { ...out, took: now - start };
  };
  const calls = (fn: string) => rpcs.filter((c) => c.fn === fn);
  return { answer, log, rpcs, calls, sent };
}

const ask = (email: string, extra: Record<string, unknown> = {}) => ({ action: 'requestCode', email, shownFor: BEFORE_MIN, ...extra });
/** The form of an application, the one ask that may make a login. */
const FORM = { name: 'Gloomba', class: 'alpha', pronouns: { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false } };
/** An ask that is allowed to count and to send: an application with a valid invite, so a login may be made, and a long enough time on the page. */
const asked = (email: string, extra: Record<string, unknown> = {}) => ask(email, { invite: INVITE, application: FORM, ...extra });
const kinds = (log: readonly string[]) => log.map((l) => l.split(':').slice(0, 2).join(':'));

// ---- The seven steps ----

test('[holds] step 1: an address that is no address is refused 400 on the email, and nothing is counted', async () => {
  const w = world({ ip: IP, secret: SECRET });
  const out = await w.answer({ action: 'requestCode', email: 'not an email', shownFor: BEFORE_MIN });
  assert.equal(out.status, 400);
  assert.deepEqual(out.body, { field: 'email', error: 'is not an email address' });
  assert.equal(w.calls('register_attempt').length, 0);
});

test('step 2: a request with the honeypot filled answers exactly as an ordinary request does, sends nothing, counts nothing and has no later', async () => {
  const ordinary = await world().answer(ask(UNKNOWN));
  for (const website of ['http://spam.example', ' ', 'x']) {
    const w = world({ ip: IP, secret: SECRET, variants: [UNKNOWN] });
    const out = await w.answer(ask(UNKNOWN, { website }));
    assert.equal(out.status, 202, `website ${JSON.stringify(website)}`);
    assert.deepEqual(out.body, ordinary.body);
    assert.equal(out.later, undefined, 'a honeypot answer has no later');
    assert.equal(w.calls('register_attempt').length, 0, 'a honeypot ask was counted');
    assert.equal(w.log.some((l) => l.startsWith('auth:') || l.startsWith('sendVariant:') || l === 'rpc:door_check'), false, `something was sent or checked: ${w.log.join(', ')}`);
    assert.equal(out.took, ANSWER_FLOOR_MS);
  }
});

test('step 2: the honeypot comes after the address check and before the throwaway check', async () => {
  const bad = await world().answer(ask('not an email', { website: 'x' }));
  assert.equal(bad.status, 400);
  const throwaway = await world().answer(ask(THROWAWAY, { website: 'x' }));
  assert.equal(throwaway.status, 202, 'a honeypot on a throwaway address answers the ordinary 202, not the refusal');
  assert.equal(throwaway.later, undefined);
});

test('step 2: an empty honeypot is no honeypot, and the request goes on to be counted and sent', async () => {
  const w = world({ ip: IP, secret: SECRET });
  const out = await w.answer(asked(UNKNOWN, { website: '' }));
  assert.equal(out.status, 202);
  assert.equal(w.calls('register_attempt').length, 1);
  assert.equal(typeof out.later, 'function');
});

test('step 3: a throwaway address is refused 400 on the email in the Spec\'s words, counted nowhere, and held to the floor', async () => {
  for (const door of [undefined, { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true }]) {
    const w = world({ door, ip: IP, secret: SECRET });
    const out = await w.answer(asked(THROWAWAY));
    assert.equal(out.status, 400);
    assert.deepEqual(out.body, { field: 'email', error: NO_THROWAWAY });
    assert.equal(w.calls('register_attempt').length, 0, 'a throwaway ask was counted');
    assert.equal(out.later, undefined);
    assert.equal(out.took, ANSWER_FLOOR_MS);
  }
});

test('step 3: with door.throwaway off, a throwaway address goes on to be counted and sent like any other', async () => {
  const w = world({ door: { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 2, throwaway: false }, ip: IP, secret: SECRET });
  const out = await w.answer(asked(THROWAWAY));
  assert.equal(out.status, 202);
  assert.equal(w.calls('register_attempt').length, 1);
  assert.equal(typeof out.later, 'function');
  // And an address that is no throwaway is never refused by the check, whatever the setting.
  const fine = await world().answer(asked(UNKNOWN));
  assert.equal(fine.status, 202);
});

test('step 4: register_attempt is called with the address as given and the HMAC of the IP, "ip:" and hex, never the IP', async () => {
  const w = world({ ip: IP, secret: SECRET });
  await w.answer(asked('Mixed.Case+tag@Test.Invalid'));
  assert.deepEqual(w.calls('register_attempt'), [{ fn: 'register_attempt', args: { ip_key: hmac(IP), address: 'Mixed.Case+tag@Test.Invalid' } }]);
  assert.match(hmac(IP), /^ip:[0-9a-f]{64}$/u);
});

test('step 4: with no IP the key is null, whether the IP is absent or null', async () => {
  for (const ip of [undefined, null]) {
    const w = world(ip === undefined ? {} : { ip });
    await w.answer(asked(UNKNOWN));
    assert.deepEqual(w.calls('register_attempt').map((c) => c.args), [{ ip_key: null, address: UNKNOWN }]);
  }
});

test('step 4: the same IP and secret give the same key, another IP another, another secret another, and the raw IP is never sent anywhere', async () => {
  const keys: (string | null)[] = [];
  const everything: string[] = [];
  for (const [ip, secret] of [[IP, SECRET], [IP, SECRET], ['198.51.100.9', SECRET], [IP, 'another-secret']] as const) {
    const w = world({ ip, secret });
    const out = await w.answer(asked(UNKNOWN));
    await out.later?.();
    keys.push(w.calls('register_attempt')[0]!.args.ip_key as string | null);
    everything.push(JSON.stringify(w.rpcs), JSON.stringify(out.body), w.log.join(' '));
  }
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[0], keys[2]);
  assert.notEqual(keys[0], keys[3]);
  assert.deepEqual(keys, [hmac(IP), hmac(IP), hmac('198.51.100.9'), hmac(IP, 'another-secret')]);
  for (const text of everything) assert.equal(text.includes(IP) || text.includes('198.51.100.9'), false, 'a raw IP reached a call or an answer');
});

test('step 4: a refused count is 429 in the Spec\'s words, held to the floor, sends nothing, and checks no invite', async () => {
  const w = world({ ip: IP, secret: SECRET, attempt: () => false });
  const out = await w.answer(asked(UNKNOWN));
  assert.equal(out.status, 429);
  assert.equal((out.body as { error?: string }).error, RATE_LIMITED);
  assert.equal(out.took, ANSWER_FLOOR_MS);
  await out.later?.();
  assert.equal(w.calls('invite_open').length, 0, 'the invite was read after a refused count');
  assert.equal(w.calls('door_check').length, 0);
  assert.equal(w.log.some((l) => l.startsWith('auth:') || l.startsWith('sendVariant:')), false, `something was sent after a 429: ${w.log.join(', ')}`);
});

test('step 4 comes before step 5: the count is asked before the invite is read, and an ask that would be refused later is still counted', async () => {
  const w = world({ ip: IP, secret: SECRET });
  await w.answer(asked(UNKNOWN, { shownFor: 0 }));
  const order = kinds(w.log);
  assert.ok(order.indexOf('rpc:register_attempt') >= 0 && order.indexOf('rpc:invite_open') > order.indexOf('rpc:register_attempt'), order.join(', '));
});

test('a 429 is the same for an address with a login and one without: status, body, floor', async () => {
  const known = await world({ ip: IP, secret: SECRET, attempt: () => false }).answer(asked(KNOWN));
  const unknown = await world({ ip: IP, secret: SECRET, attempt: () => false }).answer(asked(UNKNOWN));
  assert.equal(known.status, 429);
  assert.deepEqual([known.status, known.body, known.took], [unknown.status, unknown.body, unknown.took]);
});

test('step 6: where an invite opens a login, no time on the page, or too little, or none a number can name, answers the ordinary 202 with no later', async () => {
  const ordinary = await world().answer(asked(UNKNOWN));
  assert.equal(ordinary.status, 202);
  for (const shownFor of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, '5000', 1999, 0, -1]) {
    const w = world({ ip: IP, secret: SECRET });
    const request = asked(UNKNOWN, shownFor === undefined ? { shownFor: undefined } : { shownFor });
    const out = await w.answer(request);
    assert.equal(out.status, 202, `shownFor ${String(shownFor)}`);
    assert.deepEqual(out.body, ordinary.body, `shownFor ${String(shownFor)}`);
    assert.equal(out.later, undefined, `shownFor ${String(shownFor)} has a later`);
    assert.equal(out.took, ANSWER_FLOOR_MS);
    assert.equal(w.calls('register_attempt').length, 1, 'the ask is counted before the time is judged');
  }
});

test('step 6: the least time is door.minSeconds, by default two seconds, and meeting it is enough', async () => {
  const early = await world().answer(asked(UNKNOWN, { shownFor: 1999 }));
  assert.equal(early.later, undefined);
  const exact = await world().answer(asked(UNKNOWN, { shownFor: 2000 }));
  assert.equal(typeof exact.later, 'function');
  const slow = { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 10, throwaway: true };
  const shortOfTen = await world({ door: slow }).answer(asked(UNKNOWN, { shownFor: 9999 }));
  assert.equal(shortOfTen.later, undefined);
  const tenOk = await world({ door: slow }).answer(asked(UNKNOWN, { shownFor: 10_000 }));
  assert.equal(typeof tenOk.later, 'function');
  const none = { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 0, throwaway: true };
  const zero = await world({ door: none }).answer(asked(UNKNOWN, { shownFor: 0 }));
  assert.equal(typeof zero.later, 'function', 'minSeconds 0 asks for no time');
  const missingEvenWithNone = await world({ door: none }).answer(asked(UNKNOWN, { shownFor: undefined }));
  assert.equal(missingEvenWithNone.later, undefined, 'a missing shownFor is no time even where none is asked for');
});

test('[holds] step 6 judges only an ask that may make a login: for one that cannot, the time is not looked at', async () => {
  const w = world();
  const out = await w.answer({ action: 'requestCode', email: KNOWN });
  assert.equal(out.status, 202);
  assert.equal(typeof out.later, 'function', 'a returning player\'s ask, with no shownFor, still sends their code');
  await out.later?.();
  assert.ok(w.log.some((l) => l === `auth:requestCode:${KNOWN}`));
});

test('step 7: later asks door_check first; "none" asks Auth as before and sends no variant email', async () => {
  const w = world({ ip: IP, secret: SECRET });
  const out = await w.answer(asked(UNKNOWN));
  assert.equal(w.calls('door_check').length, 0, 'door_check was asked before the answer');
  await out.later!();
  assert.deepEqual(w.calls('door_check').map((c) => c.args), [{ address: UNKNOWN }]);
  const order = kinds(w.log);
  assert.ok(order.indexOf('rpc:door_check') >= 0 && order.indexOf('auth:requestCode') > order.indexOf('rpc:door_check'), order.join(', '));
  assert.deepEqual(w.log.filter((l) => l.startsWith('auth:requestCode')), [`auth:requestCode:${UNKNOWN}`]);
  assert.deepEqual(w.sent, []);
});

test('step 7: a "variant" sends the variant email to the address and does not ask Auth', async () => {
  const w = world({ ip: IP, secret: SECRET, variants: [VARIANT] });
  const out = await w.answer(asked(VARIANT));
  await out.later!();
  assert.deepEqual(w.sent, [VARIANT]);
  assert.equal(w.log.some((l) => l.startsWith('auth:requestCode')), false, 'Auth was asked for a code for a variant');
});

test('step 7: door_check is asked for a returning player\'s ask too, and a variant there sends the email as well', async () => {
  const w = world({ ip: IP, secret: SECRET, variants: [VARIANT] });
  const out = await w.answer({ action: 'requestCode', email: VARIANT, shownFor: BEFORE_MIN });
  await out.later!();
  assert.deepEqual(w.calls('door_check').map((c) => c.args), [{ address: VARIANT }]);
  assert.deepEqual(w.sent, [VARIANT]);
});

test('step 7: a sendVariant that throws does not throw past later', async () => {
  const w = world({ ip: IP, secret: SECRET, variants: [VARIANT], sendThrows: true });
  const out = await w.answer(asked(VARIANT));
  await assert.doesNotReject(() => out.later!());
  assert.deepEqual(w.sent, [VARIANT]);
});

test('a variant and an ordinary address answer the same, in the same time, and differ only in their later', async () => {
  const variant = world({ ip: IP, secret: SECRET, variants: [VARIANT] });
  const plain = world({ ip: IP, secret: SECRET, variants: [VARIANT] });
  const a = await variant.answer(asked(VARIANT));
  const b = await plain.answer(asked(UNKNOWN));
  assert.equal(a.status, 202);
  assert.deepEqual([a.status, a.body, a.took], [b.status, b.body, b.took]);
  assert.equal(a.took, ANSWER_FLOOR_MS);
  // What each has done by the time it answers is alike, and so is the shape of what they are.
  assert.deepEqual(kinds(variant.log), kinds(plain.log));
  assert.equal(typeof a.later, 'function');
  assert.equal(typeof b.later, 'function');
  // The later is where they part: the variant's sends its email and asks Auth for nothing, the other's asks Auth.
  await a.later!();
  await b.later!();
  assert.deepEqual(variant.sent, [VARIANT]);
  assert.deepEqual(plain.sent, []);
  assert.equal(variant.log.some((l) => l.startsWith('auth:requestCode')), false);
  assert.equal(plain.log.some((l) => l === `auth:requestCode:${UNKNOWN}`), true);
});

test('the throwaway refusal, the honeypot, the time check and the limit hold the floor and say the same for an address with a login and one without', async () => {
  const cases: [string, Options, Record<string, unknown>, number, boolean][] = [
    ['honeypot', {}, { website: 'x' }, 202, true],
    ['limit', { attempt: () => false }, {}, 429, false],
    ['too soon', {}, { shownFor: 100 }, 202, true],
  ];
  for (const [name, options, extra, status, noLater] of cases) {
    const first = await world({ ip: IP, secret: SECRET, ...options }).answer(asked(KNOWN, extra));
    const second = await world({ ip: IP, secret: SECRET, ...options }).answer(asked(UNKNOWN, extra));
    assert.equal(first.status, status, name);
    if (noLater) assert.equal(first.later, undefined, `${name} has a later`);
    assert.deepEqual([first.status, first.body, first.took], [second.status, second.body, second.took], name);
    assert.equal(first.took, ANSWER_FLOOR_MS, name);
  }
  const t1 = await world({ ip: IP, secret: SECRET }).answer(asked('known@mailinator.com'));
  const t2 = await world({ ip: IP, secret: SECRET }).answer(asked('stranger@mailinator.com'));
  assert.deepEqual([t1.status, t1.body, t1.took], [t2.status, t2.body, t2.took]);
  assert.equal(t1.status, 400);
});

// ---- The network at a sign-in ----

test('verifyCode with an IP notes the network: the login and the same IP key the count used', async () => {
  const w = world({ ip: IP, secret: SECRET });
  const out = await w.answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(out.status, 200);
  await out.later?.();
  assert.deepEqual(w.calls('note_network').map((c) => c.args), [{ login: 'u1', key: hmac(IP) }]);
  // The same key as the one an ask with this IP and secret was counted under.
  const counted = world({ ip: IP, secret: SECRET });
  await counted.answer(asked(UNKNOWN));
  assert.equal(counted.calls('register_attempt')[0]!.args.ip_key, w.calls('note_network')[0]!.args.key);
});

test('verifyLink with an IP notes the network the same way', async () => {
  const w = world({ ip: IP, secret: SECRET });
  const out = await w.answer({ action: 'verifyLink', tokenHash: LINK });
  assert.equal(out.status, 200);
  await out.later?.();
  assert.deepEqual(w.calls('note_network').map((c) => c.args), [{ login: 'u1', key: hmac(IP) }]);
});

test('[holds] with no IP, no sign-in notes a network; nor does a sign-in that had no session', async () => {
  const none = world({ secret: SECRET });
  await none.answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  await none.answer({ action: 'verifyLink', tokenHash: LINK });
  assert.equal(none.calls('note_network').length, 0);
  const wrong = world({ ip: IP, secret: SECRET });
  const out = await wrong.answer({ action: 'verifyCode', email: KNOWN, code: '000000' });
  assert.equal(out.status, 400);
  await wrong.answer({ action: 'verifyLink', tokenHash: 'pkce_0123456789abcdef-WRONG_hash' });
  assert.equal(wrong.calls('note_network').length, 0);
});

test('a note_network that throws leaves the sign-in answer as it was', async () => {
  const fine = await world({ ip: IP, secret: SECRET }).answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  const w = world({ ip: IP, secret: SECRET, noteThrows: true });
  const out = await w.answer({ action: 'verifyCode', email: KNOWN, code: CODE });
  assert.equal(w.calls('note_network').length, 1, 'note_network was never asked');
  assert.equal(out.status, 200);
  assert.deepEqual([out.status, out.body, out.took], [fine.status, fine.body, fine.took]);
  const link = await world({ ip: IP, secret: SECRET, noteThrows: true }).answer({ action: 'verifyLink', tokenHash: LINK });
  assert.equal(link.status, 200);
});
