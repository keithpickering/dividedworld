/**
 * Acceptance for Task 3 of docs/plans/2026-12-30-short-application-plan.md: the account function takes an application (cases 1 to 8).
 * Everything the function reaches is handed in, as core.one-account.acceptance.test.ts does it: a fake Auth, a fake service database that
 * answers register_attempt, invite_open, name_open, save_application, door_check and note_network and writes down every call, a virtual
 * clock, and senders that write down their address.
 *
 * Not decided by the Spec, so not asserted: the words of a refusal the Spec does not give, the answer's words to a form in invite mode, an
 * `application` of null, false or a list, pronouns that are a whole set but no good one, whether a refused form is counted, the order of the
 * checks among themselves, whether a form's ask for an address with no account or a `same` one sends `create` as true or false (case 1's
 * does), and a form with no conduct version.
 *
 * `applies` is removed at the plan's last task, so the deps are handed in as a value that is not a fresh object literal: these cases
 * typecheck with the field in DoorDeps and without it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_FLOOR_MS, runAccount } from './core.ts';

type Deps = Parameters<typeof runAccount>[0];
type Db = Deps['service'];
type Auth = Deps['auth'];
type AuthOptions = Parameters<Auth['requestCode']>[1];

const SITE = 'https://dw.test';
const ADDRESS = 'gloomba@test.invalid';
const INVITE = 'good-invite-code';
const TAKEN = 'Already Here';
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };
const RECEIVED = 'Your application has been received. A code is on its way to the address you gave. Enter it here to open your account.';
const SIGN_IN = 'If this address has an account, a code is on its way. If not, the email says how to apply.';

interface Options {
  mode?: 'open' | 'invite' | 'closed';
  door?: Deps['door'];
  attempt?: boolean;
  /** What door_check answers. */
  found?: 'none' | 'same' | 'variant';
  noAccountThrows?: boolean;
}

function world(o: Options = {}) {
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => { now += ms; } };
  const log: string[] = [];
  const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: { email: string; options: AuthOptions }[] = [];
  const variants: string[] = [];
  const noAccounts: string[] = [];
  const mode = o.mode ?? 'open';
  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      log.push(`rpc:${fn}`);
      rpcs.push({ fn, args });
      if (fn === 'register_attempt') return (o.attempt ?? true) as T;
      if (fn === 'invite_open') return (mode === 'closed' ? 'closed' : mode === 'open' || args.code === INVITE ? 'opens' : 'nothing') as T;
      if (fn === 'name_open') return (args.name !== TAKEN) as T;
      if (fn === 'door_check') return (o.found ?? 'none') as T;
      return null as T;
    },
  };
  const auth: Auth = {
    requestCode: async (email, options) => { log.push('auth:requestCode'); asked.push({ email, options }); },
    verifyCode: async () => ({ refused: 'code' }),
    verifyLink: async () => ({ refused: 'link' }),
  };
  const player = (): Db => ({ rpc: async <T>() => null as T });
  const wide = {
    auth, service, player, clock, site: SITE, mode,
    applies: true,
    classes: ['alpha', 'beta'],
    sendVariant: async (address: string) => { log.push('sendVariant'); variants.push(address); },
    sendNoAccount: async (address: string) => { log.push('sendNoAccount'); noAccounts.push(address); if (o.noAccountThrows) throw new Error('the mailer is down'); },
    ...(o.door !== undefined ? { door: o.door } : {}),
  };
  const deps: Deps = wide;
  const answer = async (request: unknown) => {
    const start = now;
    const out = await runAccount(deps, request);
    return { ...out, took: now - start };
  };
  const calls = (fn: string) => rpcs.filter((c) => c.fn === fn);
  const saved = () => calls('save_application').map((c) => c.args.payload as Record<string, unknown>);
  return { answer, log, rpcs, calls, saved, asked, variants, noAccounts };
}

const application = { name: 'Gloomba', class: 'alpha', pronouns: HE };
/** The Spec's "the form"; `more` changes the request. */
const form = (more: Record<string, unknown> = {}) => ({ action: 'requestCode', email: ADDRESS, conduct: 3, shownFor: 60_000, application, ...more });
const filled = (change: Record<string, unknown>) => form({ application: { ...application, ...change } });

test('1. Taken: an open instance saves the form before it answers, and asks Auth for a code after', async () => {
  const w = world();
  const out = await w.answer(form());
  assert.equal(out.status, 202);
  assert.deepEqual(out.body, { message: RECEIVED });
  assert.equal(out.took, ANSWER_FLOOR_MS);
  assert.deepEqual(w.saved(), [{ address: ADDRESS, name: 'Gloomba', class: 'alpha', pronouns: HE, invite: null, conduct: 3 }]);
  assert.equal(w.asked.length, 0, 'Auth was asked before the answer');
  assert.equal(w.calls('door_check').length, 0, 'door_check was asked before the answer');
  await out.later!();
  assert.deepEqual(w.calls('door_check').map((c) => c.args), [{ address: ADDRESS }]);
  assert.ok(w.log.indexOf('auth:requestCode') > w.log.indexOf('rpc:door_check'), w.log.join(', '));
  assert.equal(w.asked.length, 1);
  assert.equal(w.asked[0]!.email, ADDRESS);
  assert.deepEqual(w.asked[0]!.options, { create: true, invite: null, conduct: 3, redirect: `${SITE}/register` });
  assert.equal(w.noAccounts.length, 0);
  assert.equal(w.saved().length, 1);
});

test('1. Taken: the form\'s next is kept on the redirect', async () => {
  const w = world();
  const out = await w.answer(form({ next: '/thread/7?page=2' }));
  assert.deepEqual(out.body, { message: RECEIVED });
  await out.later!();
  const redirect = new URL(w.asked[0]!.options.redirect);
  assert.equal(`${redirect.origin}${redirect.pathname}`, `${SITE}/register`);
  assert.equal(redirect.searchParams.get('next'), '/thread/7?page=2');
});

test('2. Alike for every address: the same answer, time and calls whatever door_check will say', async () => {
  const seen: unknown[] = [];
  for (const found of ['none', 'same', 'variant'] as const) {
    const w = world({ found });
    const out = await w.answer(form());
    assert.equal(w.saved().length, 1, found);
    seen.push({ status: out.status, body: out.body, took: out.took, log: [...w.log], rpcs: [...w.rpcs] });
    await out.later!();
    assert.equal(w.asked.length, found === 'variant' ? 0 : 1, `${found}: Auth`);
    assert.deepEqual(w.variants, found === 'variant' ? [ADDRESS] : [], `${found}: the variant email`);
    assert.equal(w.noAccounts.length, 0, `${found}: a form never sends the no-account email`);
  }
  assert.deepEqual(seen[1], seen[0]);
  assert.deepEqual(seen[2], seen[0]);
});

test('3. An invite that opens is saved with the form and given to Auth', async () => {
  const w = world({ mode: 'invite' });
  const out = await w.answer(form({ invite: INVITE }));
  assert.equal(out.status, 202);
  assert.deepEqual(w.saved(), [{ address: ADDRESS, name: 'Gloomba', class: 'alpha', pronouns: HE, invite: INVITE, conduct: 3 }]);
  await out.later!();
  assert.equal(w.asked.length, 1);
  assert.equal(w.asked[0]!.options.invite, INVITE);
  assert.equal(w.asked[0]!.options.create, true);
});

test('3. An invite that opens nothing, or none, is refused and nothing is saved', async () => {
  for (const more of [{ invite: 'no-such-invite' }, {}, { invite: '' }]) {
    const w = world({ mode: 'invite' });
    const out = await w.answer(form(more));
    assert.equal(out.status, 400, JSON.stringify(more));
    assert.deepEqual(out.body, { field: 'invite', error: 'that invite opens nothing' });
    assert.equal(out.later, undefined);
    assert.equal(out.took, ANSWER_FLOOR_MS);
    assert.deepEqual(w.saved(), []);
    assert.equal(w.asked.length, 0);
  }
});

test('4. Closed: no application is taken', async () => {
  for (const more of [{}, { invite: INVITE }]) {
    const w = world({ mode: 'closed' });
    const out = await w.answer(form(more));
    assert.equal(out.status, 400);
    assert.deepEqual(out.body, { field: 'registration', error: 'registration is closed, so no applications are taken' });
    assert.equal(out.took, ANSWER_FLOOR_MS);
    assert.equal(out.later, undefined);
    assert.deepEqual(w.saved(), []);
  }
});

test('5. What is refused: each is 400 with its field, nothing saved and no later', async () => {
  const { reflexive: _, ...missing } = HE;
  const cases: [string, unknown, string][] = [
    ['text for an application', form({ application: 'Gloomba' }), 'application'],
    ['a number for an application', form({ application: 5 }), 'application'],
    ['true for an application', form({ application: true }), 'application'],
    ['a name of only spaces', filled({ name: '   ' }), 'name'],
    ['a name of 41 characters', filled({ name: 'n'.repeat(41) }), 'name'],
    ['two spaces together', filled({ name: 'Gloo  mba' }), 'name'],
    ['a zero width space', filled({ name: 'Gloo\u200bmba' }), 'name'],
    ['a class the instance lacks', filled({ class: 'gamma' }), 'class'],
    ['pronouns with a word missing', filled({ pronouns: missing }), 'pronouns'],
    ['a taken name', filled({ name: TAKEN }), 'name'],
  ];
  for (const [what, request, field] of cases) {
    const w = world();
    const out = await w.answer(request);
    assert.equal(out.status, 400, what);
    const body = out.body as { field?: unknown; error?: unknown };
    assert.equal(body.field, field, what);
    assert.ok(typeof body.error === 'string' && body.error !== '', what);
    assert.equal(out.later, undefined, what);
    assert.equal(out.took, ANSWER_FLOOR_MS, what);
    assert.deepEqual(w.saved(), [], what);
  }
  const taken = await world().answer(filled({ name: TAKEN }));
  assert.deepEqual(taken.body, { field: 'name', error: 'that name is taken' });
});

test('5. What is refused: a name is sent on trimmed, and 40 characters are not too many', async () => {
  for (const [given, sent] of [['  Gloomba  ', 'Gloomba'], [`  ${'n'.repeat(40)}  `, 'n'.repeat(40)]] as const) {
    const w = world();
    const out = await w.answer(filled({ name: given }));
    assert.equal(out.status, 202, given);
    assert.deepEqual(w.saved().map((p) => p.name), [sent]);
    assert.deepEqual(w.calls('name_open').map((c) => c.args), [{ name: sent }]);
  }
  const padded = await world().answer(filled({ name: ` ${TAKEN} ` }));
  assert.deepEqual(padded.body, { field: 'name', error: 'that name is taken' });
});

test('6. The door still stands', async () => {
  const good = world();
  const ordinary = await good.answer(form());
  assert.deepEqual(ordinary.body, { message: RECEIVED });
  assert.equal(good.saved().length, 1);

  const bot = world();
  const trapped = await bot.answer(form({ website: 'http://spam.example' }));
  assert.deepEqual([trapped.status, trapped.body, trapped.took], [ordinary.status, ordinary.body, ordinary.took]);
  assert.equal(trapped.later, undefined);
  assert.equal(bot.calls('register_attempt').length, 0, 'the honeypot ask was counted');
  assert.deepEqual(bot.saved(), []);

  const slow = { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 10, throwaway: true };
  for (const [door, shownFor] of [[undefined, 1999], [undefined, undefined], [slow, 9999]] as const) {
    const w = world({ door });
    const out = await w.answer(form({ shownFor }));
    assert.deepEqual([out.status, out.body, out.took], [ordinary.status, ordinary.body, ordinary.took], `shownFor ${String(shownFor)}`);
    assert.equal(out.later, undefined);
    assert.deepEqual(w.saved(), []);
    assert.deepEqual([w.asked, w.variants, w.noAccounts], [[], [], []]);
  }

  const limited = world({ attempt: false });
  const refused = await limited.answer(form());
  assert.equal(refused.status, 429);
  assert.deepEqual(limited.saved(), []);
  assert.equal(refused.later, undefined);

  const away = world();
  const throwaway = await away.answer(form({ email: 'x@mailinator.com' }));
  assert.equal(throwaway.status, 400);
  assert.equal((throwaway.body as { field?: unknown }).field, 'email');
  assert.deepEqual(away.saved(), []);
});

test('7. Sign in never makes a login', async () => {
  for (const mode of ['open', 'invite', 'closed'] as const) {
    for (const more of [{}, { invite: INVITE }, { invite: 'no-such-invite' }, { shownFor: 0 }]) {
      const what = `${mode} ${JSON.stringify(more)}`;
      const w = world({ mode, found: 'same' });
      const out = await w.answer({ action: 'requestCode', email: ADDRESS, ...more });
      assert.equal(out.status, 202, what);
      assert.deepEqual(out.body, { message: SIGN_IN }, what);
      assert.equal(out.took, ANSWER_FLOOR_MS, what);
      assert.equal(w.asked.length, 0, what);
      await out.later!();
      assert.equal(w.asked.length, 1, what);
      const { create, invite, redirect } = w.asked[0]!.options;
      assert.deepEqual({ create, invite, redirect }, { create: false, invite: null, redirect: `${SITE}/sign-in` }, what);
      assert.deepEqual(w.saved(), [], what);
      assert.equal(w.noAccounts.length, 0, what);
    }
  }
});

test('8. No account there: the no-account email goes, and Auth is not asked', async () => {
  for (const mode of ['open', 'closed'] as const) {
    const w = world({ mode, found: 'none' });
    const out = await w.answer({ action: 'requestCode', email: ADDRESS });
    assert.deepEqual(out.body, { message: SIGN_IN });
    assert.equal(w.noAccounts.length, 0, 'sent before the answer');
    await out.later!();
    assert.deepEqual(w.noAccounts, [ADDRESS], mode);
    assert.equal(w.asked.length, 0, mode);
    assert.equal(w.variants.length, 0, mode);
  }
});

test('8. No account there: a sendNoAccount that throws does not throw past later', async () => {
  const w = world({ found: 'none', noAccountThrows: true });
  const out = await w.answer({ action: 'requestCode', email: ADDRESS });
  await assert.doesNotReject(() => out.later!());
  assert.deepEqual(w.noAccounts, [ADDRESS]);
});

test('8. No account there: a variant gets the variant email, not the no-account one', async () => {
  const w = world({ found: 'variant' });
  const out = await w.answer({ action: 'requestCode', email: ADDRESS });
  assert.deepEqual(out.body, { message: SIGN_IN });
  await out.later!();
  assert.deepEqual(w.variants, [ADDRESS]);
  assert.equal(w.noAccounts.length, 0);
  assert.equal(w.asked.length, 0);
});
