/** The builder's own tests of the application door (docs/plans/2026-12-30-short-application-plan.md, Task 3): what its acceptance tests leave out. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noAccountSender, runAccount, type Auth, type DoorDeps } from './core.ts';
import { DatabaseError, UnreadableAnswer, type Db } from '../_shared/rpc.ts';
import type { MailMessage } from '../../../engine/system/mail.ts';
import type { MailTheme } from '../../../engine/mail/types.ts';

const SITE = 'https://dw.test';
const ADDRESS = 'gloomba@test.invalid';
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };
const application = { name: 'Gloomba', class: 'alpha', pronouns: HE };
const form = (more: Record<string, unknown> = {}) => ({ action: 'requestCode', email: ADDRESS, conduct: 3, shownFor: 60_000, application, ...more });
const signIn = (more: Record<string, unknown> = {}) => ({ action: 'requestCode', email: ADDRESS, ...more });

function world(o: { applies?: boolean; mode?: 'open' | 'invite' | 'closed'; found?: string; attempt?: boolean; fails?: { fn: string; error: Error }; mail?: (address: string) => Promise<void> } = {}) {
  let now = 0;
  const log: string[] = [];
  const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: Parameters<Auth['requestCode']>[1][] = [];
  const noAccounts: string[] = [];
  const mode = o.mode ?? 'open';
  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      log.push(fn);
      rpcs.push({ fn, args });
      if (o.fails?.fn === fn) throw o.fails.error;
      const answers: Record<string, unknown> = { register_attempt: o.attempt ?? true, invite_open: mode === 'open' ? 'opens' : mode === 'closed' ? 'closed' : 'nothing', name_open: args.name !== 'Already Here', door_check: o.found ?? 'none' };
      return (answers[fn] ?? null) as T;
    },
  };
  const auth: Auth = { requestCode: async (_email, options) => { asked.push(options); }, verifyCode: async () => ({ refused: 'code' }), verifyLink: async () => ({ refused: 'link' }) };
  const applies = 'applies' in o ? o.applies : true;
  const deps = {
    auth, service, site: SITE, mode, player: (): Db => ({ rpc: async <T>() => null as T }),
    clock: { now: () => now, sleep: async (ms: number) => { now += ms; } },
    ...(applies === undefined ? {} : { applies }),
    classes: ['alpha', 'beta'],
    sendNoAccount: o.mail ?? (async (a: string) => { noAccounts.push(a); }),
  };
  return { answer: (request: unknown) => runAccount(deps, request), log, rpcs, asked, noAccounts, saved: () => rpcs.filter((r) => r.fn === 'save_application').map((r) => r.args.payload as Record<string, unknown>) };
}

test('where no application is taken, a form is refused with nothing saved, asked or sent', async () => {
  for (const applies of [false, undefined]) {
    for (const sent of [application, null, 'text']) {
      const w = world({ applies });
      const out = await w.answer(form({ application: sent }));
      assert.deepEqual([out.status, out.body], [400, { field: 'application', error: 'applications are not taken here' }]);
      assert.equal(out.later, undefined);
      assert.deepEqual(w.log, []);
    }
  }
});

test('where no application is taken, a request without one asks Auth as before', async () => {
  for (const applies of [false, undefined]) {
    const w = world({ applies, found: 'none' });
    const out = await w.answer(signIn({ shownFor: 60_000, next: '/thread/7' }));
    assert.match((out.body as { message: string }).message, /^If this address can sign in here/);
    await out.later!();
    assert.deepEqual(w.log, ['register_attempt', 'invite_open', 'door_check']);
    assert.deepEqual(w.asked, [{ create: true, invite: null, redirect: `${SITE}/register?next=%2Fthread%2F7` }]);
    assert.deepEqual(w.noAccounts, []);
  }
});

test('where no application is taken, an empty invite field is no invite: the answer says nothing of one', async () => {
  const w = world({ applies: false, mode: 'invite' });
  const out = await w.answer(signIn({ invite: '' }));
  assert.deepEqual(Object.keys(out.body as object), ['message']);
  assert.deepEqual(w.rpcs.find((c) => c.fn === 'invite_open')!.args, { code: null });
});

test('an application that is null or a list is refused on application', async () => {
  for (const sent of [null, [], [application], false]) {
    const w = world();
    const out = await w.answer(form({ application: sent }));
    assert.equal(out.status, 400, JSON.stringify(sent));
    assert.equal((out.body as { field: string }).field, 'application', JSON.stringify(sent));
    assert.deepEqual(w.log, []);
  }
});

test('a form or a name refused costs no ask, and an invite refused does', async () => {
  for (const change of [{ name: '' }, { class: 'gamma' }, { pronouns: null }, { pronouns: undefined }, { name: 'a\u0000b' }]) {
    const w = world();
    assert.equal((await w.answer(form({ application: { ...application, ...change } }))).status, 400);
    assert.deepEqual(w.log, [], JSON.stringify(change));
  }
  const taken = world();
  await taken.answer(form({ application: { ...application, name: 'Already Here' } }));
  assert.deepEqual(taken.log, ['name_open']);
  const shut = world({ mode: 'invite' });
  await shut.answer(form({ invite: 'no' }));
  assert.deepEqual(shut.log, ['name_open', 'register_attempt', 'invite_open']);
});

test('a form is checked, counted and saved in that order, all before the answer', async () => {
  const w = world();
  await w.answer(form());
  assert.deepEqual(w.log, ['name_open', 'register_attempt', 'invite_open', 'save_application']);
  const limited = world({ attempt: false });
  assert.equal((await limited.answer(form())).status, 429);
  assert.deepEqual(limited.log, ['name_open', 'register_attempt']);
});

test('a conduct version that is none, or too large for the database, is saved as null and not given to Auth', async () => {
  for (const conduct of [undefined, 0, 1.5, '3', 2_147_483_648]) {
    const w = world();
    const out = await w.answer(form({ conduct }));
    await out.later!();
    assert.equal(w.saved()[0]!.conduct, null, String(conduct));
    assert.equal('conduct' in w.asked[0]!, false, String(conduct));
  }
  const w = world();
  await w.answer(form({ conduct: 2_147_483_647 }));
  assert.equal(w.saved()[0]!.conduct, 2_147_483_647);
});

test('Sign in asks no invite_open and makes the same calls before the answer whatever door_check will say, keeping next', async () => {
  for (const found of ['none', 'same', 'variant']) {
    const w = world({ found, mode: 'invite' });
    const out = await w.answer(signIn({ invite: 'x', next: '/thread/7' }));
    assert.deepEqual(w.log, ['register_attempt'], found);
    await out.later!();
    assert.deepEqual(w.asked, found === 'same' ? [{ create: false, invite: null, redirect: `${SITE}/sign-in?next=%2Fthread%2F7` }] : [], found);
  }
});

test('Sign in is held by the honeypot, the throwaway check and the count', async () => {
  const bot = world();
  const trapped = await bot.answer(signIn({ website: 'x' }));
  assert.deepEqual([trapped.status, (trapped.body as { message: string }).message.slice(0, 20), trapped.later, bot.log], [202, 'If this address has ', undefined, []]);
  assert.equal((await world().answer(signIn({ email: 'x@mailinator.com' }))).status, 400);
  assert.equal((await world({ attempt: false }).answer(signIn())).status, 429);
});

test('a failed save is logged by the function and its words, never the row, the address, the name or the class', async () => {
  const row = `Failing row contains (${ADDRESS}, Gloomba, alpha).`;
  const errors = [
    new DatabaseError(`save_application: new row violates a check (${row})`, '23514', 400, 'new row violates a check'),
    new UnreadableAnswer(`save_application: HTTP 500 <p>${row}</p>`, '', 500),
  ];
  for (const error of errors) {
    const seen: unknown[][] = [];
    const real = console.error;
    console.error = (...a: unknown[]) => { seen.push(a); };
    let out;
    try { out = await world({ fails: { fn: 'save_application', error } }).answer(form()); } finally { console.error = real; }
    assert.equal(out.status, 503);
    assert.equal(out.later, undefined);
    const { inspect } = await import('node:util');
    const printed = inspect(seen);
    assert.match(printed, /save_application/);
    for (const secret of [ADDRESS, 'Gloomba', 'alpha', 'Failing row']) assert.ok(!printed.includes(secret), `${secret} was logged: ${printed}`);
    assert.ok(!JSON.stringify(out.body).includes('Failing'));
  }
});

test('an email the provider refuses is logged in its words, without the address', async () => {
  const seen: unknown[][] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => { seen.push(a); };
  try {
    const out = await world({ found: 'none', mail: async (to) => { throw new Error(`HTTP 422 the recipient ${to.toLowerCase()} is not valid`); } }).answer(signIn({ email: 'Gloomba@Test.invalid' }));
    await out.later!();
  } finally { console.error = real; }
  assert.deepEqual(seen, [['the no-account email failed', 'HTTP 422 the recipient (the address) is not valid']]);
});

const theme: MailTheme = {
  name: 'Test Board', site: 'https://test.example', fonts: [], stacks: { display: 'Impact', body: 'Arial' },
  assets: { smoke: 'https://test.example/s.jpg', cutPanel: 'https://test.example/p.png', cutButton: 'https://test.example/b.png', coin: 'https://test.example/c.png' },
  colors: { ground: '#000010', field: '#101020', text: '#e0e0e0', text2: '#c0c0c0', hi: '#ffffff', pale: '#ddddff', neon: '#00ff88', neonText: '#00ee77', violet: '#9966ff', ink: '#001008' },
};

const sentBy = async (replyTo: string | null | undefined, mode: DoorDeps['mode']) => {
  const sent: MailMessage[] = [];
  await noAccountSender(replyTo, mode, async (m) => { sent.push(m); }, () => 'uuid-1', theme)(ADDRESS);
  return sent;
};

test('the no-account email goes to the address with the admins as reply-to, saying whether registration is closed', async () => {
  for (const mode of ['open', 'invite'] as const) {
    const [m, ...more] = await sentBy('admins@example.test', mode);
    assert.equal(more.length, 0);
    assert.deepEqual([m!.to, m!.replyTo, m!.subject, m!.idempotencyKey], [ADDRESS, 'admins@example.test', 'Signing in to Test Board', 'kayfabb-door-uuid-1']);
    assert.match(m!.text, /complete an application/);
    assert.match(m!.html, /https:\/\/test\.example\/register/);
    assert.ok(!m!.text.includes(ADDRESS) && !m!.html.includes(ADDRESS));
  }
  assert.match((await sentBy('admins@example.test', 'closed'))[0]!.text, /Registration is closed right now/);
});

test('with no admin address it has no reply-to; with the settings unread nothing is sent', async () => {
  assert.equal((await sentBy(null, 'open'))[0]!.replyTo, null);
  assert.deepEqual(await sentBy(undefined, undefined), []);
});
