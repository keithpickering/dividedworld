import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle as deployed } from './handler.ts';
import { POOL_DEADLINE_MS } from './core.ts';
import { KEY, SLOT, TIERS, VARS, fakeDeps, hangingProvider, heldByAnother, post, ran, refusals } from '../_shared/handler-test-kit.ts';
import { fakeDb, dividedWorld, SIGH, T1, R1, SIGH_NOW, reply, turnModels, fakeModels, SLOT as POOL_SLOT } from '../_shared/pool-test-kit.ts';
import type { Db } from '../_shared/rpc.ts';

/** The handler with the run it leaves for after its answer (answers-first.test.ts holds the answer itself). */
const handle = ran(deployed);
const oneWaiting = () => fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
/** Deps whose database is the pool's fake, with the job's claim and heartbeat answered. */
const onPool = (w: ReturnType<typeof fakeDb>, extra: Parameters<typeof fakeDeps>[1] = {}) => fakeDeps(() => null, { db: () => ({ rpc: async (fn: string, args: Record<string, unknown>) => (fn === 'record_job_run' || fn === 'release_job_run' || fn === 'record_model_call' ? null : fn === 'claim_job_run' ? true : w.db.rpc(fn, args)) }) as unknown as Db, ...extra });

test('summons: the refusals', () => refusals(handle, 'slot', 'summonses are answered by the service'));

test('summons: a good request runs on deps.db with the WRITES set, and models built with the tiers the database holds, and is a heartbeat', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse(SLOT));
  const d = fakeDeps((fn) => { if (fn === 'sessions_awake') return []; throw new Error(`the fake database has no ${fn}`); }, { workerAge: () => 3_000 });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok', turns: [] });
  assert.equal(d.dbs[0]!.env.secret, KEY);
  const safe = d.dbs[0]!.safeToRepeat!;
  for (const w of ['write_staff_turn', 'record_turn_attempt', 'write_staff_note', 'record_staff_call', 'record_model_call', 'pass_summons']) assert.equal(safe(w), false, w);
  for (const r of ['sessions_awake', 'turn_chars_since', 'pool_waiting', 'pool_context', 'pool_read']) assert.equal(safe(r), true, r);
  assert.deepEqual(d.built.map((b) => b.options.tiers), [TIERS]);
  assert.equal(d.built[0]!.options.deadline, Date.parse(SLOT) - 3_000 + POOL_DEADLINE_MS, 'counted from the worker\'s start');
  assert.deepEqual(d.calls.filter((c) => c.fn === 'record_job_run').map((c) => c.args), [{ job: 'kayfabb-summons' }]);
});

test('summons: a throw is a 500 naming the slot and nothing else', async () => {
  const d = fakeDeps((fn) => { if (fn === 'sessions_awake') throw new Error('secret detail'); return null; });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'the summons run failed', slot: SLOT });
});

test('summons: of two runs at once the second finds the claim, and reads nothing', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const d = fakeDeps(() => { throw new Error('nothing is read'); });
  assert.equal((await handle(post({ slot: SLOT }), heldByAnother(d.deps))).status, 409);
  assert.deepEqual(d.calls.map((c) => (c.fn === 'claim_job_run' ? c.args.job : c.fn)), ['kayfabb-summons']);
});

test('summons: a provider that never answers is cut off inside the run, and the log names the turn that wrote nothing', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const h = hangingProvider(t);
  const w = fakeDb({ sessions: [{ staff: SIGH, start: 9 * 60, end: 10 * 60 }], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '00:00')].map((r) => ({ ...r, at: '2026-11-01T09:00:00.000Z' })) }] });
  w.state.sessions.forEach((s) => { s.startsAt = Date.parse('2026-11-01T09:00:00Z'); s.endsAt = Date.parse('2099-01-01T00:00:00Z'); });
  const d = onPool(w, { env: (name) => VARS[name], fetch: h.fetch, models: h.models });
  const res = await h.ends(handle(post({ slot: SLOT }), d.deps, () => dividedWorld));
  assert.equal(res.status, 200);
  assert.deepEqual(((await res.json()) as any).turns.map((x: any) => x.status), ['failed']);
  const line = warned.mock.calls.find((c) => c.arguments[0] === 'summons turns that wrote nothing');
  assert.equal(line?.arguments[1], SLOT);
  const [named, ...more] = JSON.parse(String(line?.arguments[2]));
  assert.deepEqual([named.staff, named.thread, named.status, typeof named.why, more.length], [SIGH, T1, 'failed', 'string', 0]);
});

test('summons: with The System off the handler answers that it is, and calls no model', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse(POOL_SLOT));
  const m = turnModels();
  const d = onPool(fakeDb({ enabled: false }), { models: () => m.models });
  const res = await handle(post({ slot: POOL_SLOT }), d.deps, () => dividedWorld);
  assert.deepEqual([res.status, ((await res.json()) as any).status, m.chats.length], [200, 'off', 0]);
});

test('summons: the handler\'s log names no turn of a run in which each did its work', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  t.mock.method(Date, 'now', () => Date.parse(POOL_SLOT));
  const d = onPool(oneWaiting(), { models: () => turnModels().models });
  const out = await (await handle(post({ slot: POOL_SLOT }), d.deps, () => dividedWorld)).json() as any;
  assert.deepEqual(out.turns.map((x: any) => x.status), ['taken']);
  assert.deepEqual(warned.mock.calls.map((c) => c.arguments[0]).filter((m) => String(m).startsWith('summons ')), []);
});

test('summons: the handler\'s log names no pass among the turns that wrote nothing', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  t.mock.method(Date, 'now', () => Date.parse(POOL_SLOT));
  const world = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => ({ ...p, ignores: 'Everybody.' })) } };
  const d = onPool(oneWaiting(), { models: () => fakeModels(() => ({ choice: 'pass', words: '' })).models });
  const out = await (await handle(post({ slot: POOL_SLOT }), d.deps, () => world)).json() as any;
  assert.deepEqual(out.turns.map((x: any) => x.status), ['passed']);
  assert.deepEqual(warned.mock.calls.filter((c) => c.arguments[0] === 'summons turns that wrote nothing'), []);
});

test('summons: a worker that has served its time begins no turn, which waits for the next run', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(Date, 'now', () => Date.parse(POOL_SLOT));
  const m = turnModels();
  const d = onPool(oneWaiting(), { models: () => m.models, workerAge: () => POOL_DEADLINE_MS - 1_000 });
  const out = await (await handle(post({ slot: POOL_SLOT }), d.deps, () => dividedWorld)).json() as any;
  assert.deepEqual(out.turns.map((x: any) => x.status), ['skipped']);
  assert.equal(m.chats.length, 0);
});
