/**
 * Acceptance for Task 1 of docs/plans/2027-01-02-door-trap-and-email-limit-plan.md: the account function reads no `website` (cases 1 to 5).
 * Everything the function reaches is handed in: a fake service database, a fake Auth, a virtual clock and two senders. Each writes what it
 * is given to one list, in order. A "filled" request is the same request with `website` added. Each case runs for a sign-in and for an
 * application.
 *
 * Not decided by the Spec, so not asserted: which database calls an ordinary request makes and in what order (only that a filled one makes
 * the same), the words of any refusal or of the 429, what `door_check` is asked after, and a `website` inside the `application` itself.
 * Case 4 looks for the field's name in everything handed on, and for its value only where the value is the address of a site: a value such
 * as `true`, `7` or `x` can be part of an ordinary argument, so case 1's comparison is what holds those.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAccount } from './core.ts';

type Deps = Parameters<typeof runAccount>[0];
type Db = Deps['service'];
type Auth = Deps['auth'];
type Found = 'none' | 'same' | 'variant';
type Kind = 'sign-in' | 'application';

const SITE = 'https://dw.test';
const ADDRESS = 'gloomba@test.invalid';
/* A throwaway check needs a domain on the instance's list, so this one is a subdomain of a listed domain. Nothing is sent. */
const THROWAWAY = 'gloomba@example.mailinator.com';
const TAKEN = 'Already Here';
const SPAM = 'http://spam.example';
const VALUES: readonly unknown[] = [SPAM, ' ', 'x', '', 7, true, null, {}, ['x']];
const KINDS: readonly Kind[] = ['sign-in', 'application'];
const FOUND: readonly Found[] = ['none', 'same', 'variant'];
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };
const application = { name: 'Gloomba', class: 'alpha', pronouns: HE };

function world(o: { found?: Found; attempt?: boolean } = {}) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const calls: unknown[][] = [];
  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      calls.push(['rpc', fn, structuredClone(args)]);
      if (fn === 'register_attempt') return (o.attempt ?? true) as T;
      if (fn === 'invite_open') return 'opens' as T;
      if (fn === 'name_open') return (args.name !== TAKEN) as T;
      if (fn === 'door_check') return (o.found ?? 'same') as T;
      return null as T;
    },
  };
  const auth: Auth = {
    requestCode: async (email, options) => { calls.push(['auth', email, structuredClone(options)]); },
    verifyCode: async () => ({ refused: 'code' }),
    verifyLink: async () => ({ refused: 'link' }),
  };
  const player = (): Db => ({ rpc: async <T>() => null as T });
  const deps: Deps = {
    auth, service, player, clock, site: SITE, mode: 'open',
    classes: ['alpha', 'beta'],
    ip: '192.0.2.7', secret: 'test-secret',
    sendVariant: async (address: string) => { calls.push(['variant', address]); },
    sendNoAccount: async (address: string) => { calls.push(['noAccount', address]); },
  };
  const answer = async (request: unknown) => {
    const start = now;
    const out = await runAccount(deps, request);
    return { ...out, took: now - start };
  };
  const of = (fn: string) => calls.filter((c) => c[0] === 'rpc' && c[1] === fn);
  return { answer, calls, of };
}

const request = (kind: Kind, more: Record<string, unknown> = {}) => ({
  action: 'requestCode', email: ADDRESS, shownFor: 60_000,
  ...(kind === 'application' ? { conduct: 3, application } : {}),
  ...more,
});

/** One request, answered and then followed through its `later`. */
async function run(found: Found, req: unknown) {
  const w = world({ found });
  const out = await w.answer(req);
  const before = [...w.calls];
  await out.later?.();
  return { seen: { status: out.status, body: out.body, took: out.took, later: out.later !== undefined, before, all: [...w.calls] }, w };
}

for (const kind of KINDS) {
  test(`1. A filled ${kind} is an ordinary one: the same answer, time, calls, code and emails`, async () => {
    for (const found of FOUND) {
      const plain = await run(found, request(kind));
      assert.equal(plain.seen.later, true, `${found}: the request without the field has no later`);
      assert.equal(plain.w.of('save_application').length, kind === 'application' ? 1 : 0);
      for (const website of VALUES) {
        const filled = await run(found, request(kind, { website }));
        const what = `${found}, website ${JSON.stringify(website)}`;
        assert.deepEqual(filled.seen, plain.seen, what);
        assert.equal(filled.w.of('save_application').length, kind === 'application' ? 1 : 0, what);
      }
    }
  });

  test(`2. A filled ${kind} is counted, and over the limit it is the 429`, async () => {
    const limited = await world({ attempt: false }).answer(request(kind));
    assert.equal(limited.status, 429);
    for (const website of VALUES) {
      const what = `website ${JSON.stringify(website)}`;
      const w = world();
      await w.answer(request(kind, { website }));
      assert.equal(w.of('register_attempt').length, 1, what);
      const over = world({ attempt: false });
      const out = await over.answer(request(kind, { website }));
      assert.equal(over.of('register_attempt').length, 1, what);
      assert.equal(out.status, 429, what);
      assert.deepEqual(out.body, limited.body, what);
      assert.equal(out.later, undefined, what);
    }
  });

  test(`3. A filled ${kind} is checked like any other`, async () => {
    const refusals: [string, Record<string, unknown>][] = [['email', { email: THROWAWAY }]];
    if (kind === 'application') refusals.push(['name', { application: { ...application, name: TAKEN } }]);
    for (const [field, change] of refusals) {
      const plain = await world().answer(request(kind, change));
      assert.equal(plain.status, 400, field);
      for (const website of VALUES) {
        const what = `${field}, website ${JSON.stringify(website)}`;
        const out = await world().answer(request(kind, { ...change, website }));
        assert.equal(out.status, 400, what);
        assert.equal((out.body as { field?: unknown }).field, field, what);
        assert.deepEqual(out.body, plain.body, what);
        assert.equal(out.later, undefined, what);
      }
    }
  });

  test(`4. A filled ${kind} hands the field to nothing, and the code is still asked for`, async () => {
    for (const website of VALUES) {
      const what = `website ${JSON.stringify(website)}`;
      const { seen } = await run('same', request(kind, { website }));
      assert.equal(seen.all.filter((c) => c[0] === 'auth').length, 1, `${what}: no code was asked for`);
      const handed = JSON.stringify(seen.all);
      assert.ok(!handed.includes('website'), `${what}: ${handed}`);
      assert.ok(!handed.includes('spam.example'), `${what}: ${handed}`);
    }
  });
}

test('[holds] 5. Without the field, an application under two seconds on the page is answered 202 with nothing saved and no later', async () => {
  const ordinary = await world().answer(request('application'));
  for (const shownFor of [0, 1999, undefined]) {
    const w = world();
    const out = await w.answer(request('application', { shownFor }));
    assert.equal(out.status, 202, String(shownFor));
    assert.deepEqual(out.body, ordinary.body);
    assert.equal(out.later, undefined);
    assert.equal(w.of('save_application').length, 0);
  }
});

test('[holds] 5. Without the field, a sign-in with no shownFor still has its later', async () => {
  const w = world({ found: 'same' });
  const out = await w.answer({ action: 'requestCode', email: ADDRESS });
  assert.equal(out.status, 202);
  await out.later!();
  assert.equal(w.calls.filter((c) => c[0] === 'auth').length, 1);
});
