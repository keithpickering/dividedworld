import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle as deployed } from './handler.ts';
import { instance as dividedWorld } from '../_shared/instance.ts';
import { KEY, fakeDeps, post, ran } from '../_shared/handler-test-kit.ts';
import type { JobDeps } from '../_shared/handler.ts';
import type { MailMessage } from '../../../engine/system/mail.ts';

/** The handler with the run it leaves for after its answer (answers-first.test.ts holds the answer itself). */
const handle = ran(deployed);

const outbox = { id: 5, account: 'acct-1', template: 'banned', facts: { post: '/p/1', thread: '/t/1', section: 'x', note: 'n', conduct: '/conduct' }, bar: { outcome: 'ban', until: null } };

/** The kit's database, answering the instance's settings with the given admin address. */
function world(adminAddress: string | null) {
  const sent: MailMessage[] = [];
  const bans: string[] = [];
  const built: { url: string; key: string }[] = [];
  const mailers: JobDeps['env'][] = [];
  const kit = fakeDeps((fn) => (fn === 'mail_due' ? [outbox] : null), {
    mailer: ((env: JobDeps['env']) => { mailers.push(env); return { send: async (m: MailMessage) => { sent.push(m); return { id: 'p1' }; } }; }) as JobDeps['mailer'],
    authAdmin: (o) => {
      built.push(o);
      return { setBan: async (a, until) => { bans.push(`ban ${a} ${until}`); }, clearBan: async (a) => { bans.push(`clear ${a}`); }, address: async (a) => `${a}@example.test` };
    },
  });
  const inner = kit.deps.db;
  const db: JobDeps['db'] = (env, o) => {
    const real = inner(env, o);
    return { rpc: async <T>(fn: string, args: Record<string, unknown>): Promise<T> => (fn === 'instance_settings' ? ({ economy: dividedWorld.settings.economy, conduct: { ...dividedWorld.settings.conduct, adminAddress } } as T) : real.rpc<T>(fn, args)) };
  };
  return { ...kit, deps: { ...kit.deps, db }, sent, bans, built, mailers };
}

test('mail: a caller that is not the service is refused and nothing is built', async () => {
  const w = world('admin@example.test');
  assert.equal((await handle(post({}, 'not-the-key'), w.deps)).status, 401);
  assert.equal((await handle(post({}, null), w.deps)).status, 401);
  assert.equal(w.built.length + w.mailers.length + w.calls.length, 0);
});

test('mail: a due row is sent through deps.mailer with the address from deps.authAdmin and the admin address as reply-to, then the 200 is recorded', async () => {
  const w = world('admin@example.test');
  const res = await handle(post({}), w.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(w.built, [{ url: 'http://db.test', key: KEY }]);
  assert.deepEqual(w.sent.map((m) => [m.to, m.replyTo, m.idempotencyKey]), [['acct-1@example.test', 'admin@example.test', 'kayfabb-mail-5']]);
  assert.deepEqual(w.bans, ['ban acct-1 null']);
  assert.equal(w.calls.filter((c) => c.fn === 'record_mail_attempt' && c.args.kind === 'sent').length, 1);
  assert.deepEqual(w.calls.at(-1), { fn: 'record_job_run', args: { job: 'kayfabb-mail' } });
});

test('mail: with no admin address the mail waits, no mailer is built, and the waiting run is still a heartbeat', async () => {
  const w = world(null);
  const res = await handle(post({}), w.deps);
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as { status: string }).status, 'waiting for the admin address');
  assert.equal(w.mailers.length, 0);
  assert.equal(w.calls.some((c) => c.fn === 'record_mail_attempt'), false);
  assert.deepEqual(w.calls.at(-1), { fn: 'record_job_run', args: { job: 'kayfabb-mail' } });
});

test('mail: a failure to build the mailer is a 500 that names no key, and is not recorded', async () => {
  const w = world('admin@example.test');
  w.deps.mailer = () => { throw new Error('RESEND_API_KEY is not set: mail cannot be sent'); };
  const original = console.error;
  console.error = () => {};
  try {
    const res = await handle(post({}), w.deps);
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'the mail run failed; due mail stays due for the next run' });
  } finally { console.error = original; }
  assert.equal(w.calls.some((c) => c.fn === 'record_job_run'), false);
});

test('mail: the run claims its job before it reads what is due and lets it go before the heartbeat; one that finds another run reads nothing, sends nothing and is no heartbeat (#2682)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const w = world('admin@example.test');
  await handle(post({}), w.deps);
  const order = w.calls.map((c) => c.fn);
  assert.equal(order[0], 'claim_job_run');
  assert.deepEqual(order.slice(-2), ['release_job_run', 'record_job_run']);
  assert.equal(w.calls[0]!.args.job, 'kayfabb-mail');

  const busy = world('admin@example.test');
  const inner = busy.deps.db;
  busy.deps.db = (env, o) => { const db = inner(env, o); return { rpc: async <T>(fn: string, args: Record<string, unknown>): Promise<T> => { const out = await db.rpc<T>(fn, args); return fn === 'claim_job_run' ? false as T : out; } }; };
  assert.equal((await handle(post({}), busy.deps)).status, 409);
  assert.deepEqual(busy.calls.map((c) => c.fn), ['claim_job_run']);
  assert.equal(busy.sent.length, 0);
});

test('mail: a run begins no mail once its time is up, so it has ended before its claim lapses; what it leaves is still due', async (t) => {
  let now = Date.parse('2026-11-01T09:00:00.000Z');
  t.mock.method(Date, 'now', () => now);
  const w = world('admin@example.test');
  const inner = w.deps.db;
  w.deps.db = (env, o) => { const db = inner(env, o); return { rpc: async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const out = await db.rpc<T>(fn, args);
    if (fn === 'mail_due') return [outbox, { ...outbox, id: 6 }, { ...outbox, id: 7 }] as T;
    // Each mail takes 30 seconds: the second begins inside the 45 and the third does not.
    if (fn === 'record_mail_attempt') now += 30_000;
    return out;
  } }; };
  assert.equal((await handle(post({}), w.deps)).status, 200);
  assert.deepEqual(w.sent.map((m) => m.idempotencyKey), ['kayfabb-mail-5', 'kayfabb-mail-6']);
  assert.equal(w.calls.filter((c) => c.fn === 'record_mail_attempt').length, 2, 'nothing is written of the mail left');
});
