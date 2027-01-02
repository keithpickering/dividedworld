/**
 * Acceptance for Task 2 of docs/plans/2027-01-02-door-trap-and-email-limit-plan.md: the account function counts its own emails (cases 8 to 15).
 * Everything the function reaches is handed in: a fake service database whose `door_email_counted` is "the count" (true unless a case says
 * otherwise), a fake Auth, a virtual clock and two senders. Each writes what it is given to one list, in order.
 *
 * Not decided by the Spec, so not asserted: the words logged when the count refuses or throws, whether anything is logged then, an answer of
 * the count that is neither true nor false, the address the count is given where the request's address has spaces or capitals, and whether
 * `later` still asks anything after an email is not sent.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { runAccount } from './core.ts';

type Deps = Parameters<typeof runAccount>[0];
type Db = Deps['service'];
type Auth = Deps['auth'];
type Found = 'none' | 'same' | 'variant';

const SITE = 'https://dw.test';
const ADDRESS = 'gloomba@test.invalid';
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };
const SIGN_IN = { action: 'requestCode', email: ADDRESS, shownFor: 60_000 };
const APPLICATION = { ...SIGN_IN, conduct: 3, application: { name: 'Gloomba', class: 'alpha', pronouns: HE } };

/** The three ways the door sends an email of its own. */
const WAYS = [
  { way: 'a sign-in with no account', request: SIGN_IN, found: 'none', email: 'noAccount' },
  { way: 'a sign-in with a variant', request: SIGN_IN, found: 'variant', email: 'variant' },
  { way: 'an application with a variant', request: APPLICATION, found: 'variant', email: 'variant' },
] as const;

interface Options {
  found?: Found;
  /** What the count answers; an Error is thrown instead. */
  counted?: boolean | Error;
  sendThrows?: boolean;
  /** Whether the request comes with an IP and the key to hash it. */
  ip?: boolean;
}

function world(o: Options = {}) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const calls: unknown[][] = [];
  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      calls.push(['rpc', fn, structuredClone(args)]);
      if (fn === 'register_attempt') return true as T;
      if (fn === 'invite_open') return 'opens' as T;
      if (fn === 'name_open') return true as T;
      if (fn === 'door_check') return (o.found ?? 'none') as T;
      if (fn === 'door_email_counted') {
        if (o.counted instanceof Error) throw o.counted;
        return (o.counted ?? true) as T;
      }
      return null as T;
    },
  };
  const auth: Auth = {
    requestCode: async (email, options) => { calls.push(['auth', email, structuredClone(options)]); },
    verifyCode: async () => ({ refused: 'code' }),
    verifyLink: async () => ({ refused: 'link' }),
  };
  const player = (): Db => ({ rpc: async <T>() => null as T });
  const send = (which: 'variant' | 'noAccount') => async (address: string) => {
    calls.push([which, address]);
    if (o.sendThrows) throw new Error('the mailer is down');
  };
  const deps: Deps = {
    auth, service, player, clock, site: SITE, mode: 'open',
    classes: ['alpha', 'beta'],
    ...(o.ip === false ? {} : { ip: '192.0.2.7', secret: 'test-secret' }),
    sendVariant: send('variant'),
    sendNoAccount: send('noAccount'),
  };
  const answer = async (request: unknown) => {
    const start = now;
    const out = await runAccount(deps, request);
    return { ...out, took: now - start };
  };
  const counts = () => calls.filter((c) => c[0] === 'rpc' && c[1] === 'door_email_counted');
  const emails = () => calls.filter((c) => c[0] === 'variant' || c[0] === 'noAccount');
  const asked = () => calls.filter((c) => c[0] === 'auth');
  return { answer, calls, counts, emails, asked };
}

/** Takes everything written to the console for the rest of the case. */
function console_(t: TestContext): string[] {
  const written: string[] = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    t.mock.method(console, method, (...args: unknown[]) => { written.push(inspect(args, { depth: 8, breakLength: Infinity })); });
  }
  return written;
}

/** The count, then the email: what `later` does, in order, for one of the three ways. */
async function countedThenSent(at: (typeof WAYS)[number]) {
  const w = world({ found: at.found });
  const out = await w.answer(at.request);
  assert.equal(w.counts().length, 0, 'the count was asked before the answer');
  assert.equal(w.emails().length, 0, 'an email went before the answer');
  const before = w.calls.length;
  await out.later!();
  assert.deepEqual(w.calls.slice(before), [
    ['rpc', 'door_check', { address: ADDRESS }],
    ['rpc', 'door_email_counted', { address: ADDRESS }],
    [at.email, ADDRESS],
  ]);
}

test('8. The count is asked once, after the answer and before the no-account email', async () => {
  await countedThenSent(WAYS[0]);
});

test('9. A variant from a sign-in is counted before the variant email', async () => {
  await countedThenSent(WAYS[1]);
});

test('9. A variant from an application is counted before the variant email', async () => {
  await countedThenSent(WAYS[2]);
});

for (const at of WAYS) {
  test(`10. A false count sends nothing: ${at.way}`, async (t) => {
    console_(t);
    const w = world({ found: at.found, counted: false });
    const out = await w.answer(at.request);
    await assert.doesNotReject(() => out.later!());
    assert.deepEqual(w.emails(), []);
    assert.deepEqual(w.asked(), []);
  });

  test(`11. The answer never shows the count: ${at.way}`, async (t) => {
    console_(t);
    const seen: unknown[] = [];
    for (const counted of [true, false]) {
      const w = world({ found: at.found, counted });
      const out = await w.answer(at.request);
      seen.push({ status: out.status, body: out.body, took: out.took, before: [...w.calls] });
      await out.later!();
      assert.equal(w.counts().length, 1, `counted ${counted}: the count was not asked`);
    }
    assert.deepEqual(seen[1], seen[0]);
  });

  test(`12. The count is asked alike with an IP key and without: ${at.way}`, async (t) => {
    console_(t);
    for (const ip of [true, false]) {
      const w = world({ found: at.found, ip });
      const out = await w.answer(at.request);
      await out.later!();
      assert.deepEqual(w.counts(), [['rpc', 'door_email_counted', { address: ADDRESS }]], `ip ${ip}`);
    }
  });

  test(`13. A count that throws sends nothing and logs no address: ${at.way}`, async (t) => {
    const written = console_(t);
    const w = world({ found: at.found, counted: new Error(`no count for ${ADDRESS} (${ADDRESS.toUpperCase()})`) });
    const out = await w.answer(at.request);
    await assert.doesNotReject(() => out.later!());
    assert.equal(w.counts().length, 1, 'the count was not asked');
    assert.deepEqual(w.emails(), []);
    assert.deepEqual(w.asked(), []);
    assert.ok(!written.join('\n').toLowerCase().includes(ADDRESS), written.join('\n'));
  });

  test(`15. A sender that throws is not tried again, and the count is asked once: ${at.way}`, async (t) => {
    console_(t);
    const w = world({ found: at.found, sendThrows: true });
    const out = await w.answer(at.request);
    await assert.doesNotReject(() => out.later!());
    assert.equal(w.emails().length, 1);
    assert.equal(w.counts().length, 1);
  });
}

for (const [what, request, found] of [
  ['a sign-in for an account\'s address', SIGN_IN, 'same'],
  ['an application for an address with no account', APPLICATION, 'none'],
  ['an application for an account\'s address', APPLICATION, 'same'],
] as const) {
  test(`[holds] 14. Codes are never counted: ${what}`, async () => {
    const w = world({ found });
    const out = await w.answer(request);
    await out.later!();
    assert.equal(w.asked().length, 1);
    assert.equal(w.counts().length, 0);
    assert.equal(w.emails().length, 0);
  });
}
