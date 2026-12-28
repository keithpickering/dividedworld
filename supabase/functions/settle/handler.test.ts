import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle as deployed } from './handler.ts';
import { ROSTER_DEADLINE_MS } from './core.ts';
import { DEFAULT_ROSTER_COPY } from '../../../engine/system/roster.ts';
import { instance as dividedWorld } from '../_shared/instance.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { KEY, SLOT, TIERS, fakeDeps, hangingProvider, heldByAnother, post, ran, refusals } from '../_shared/handler-test-kit.ts';

/** The handler with the run it leaves for after its answer (answers-first.test.ts holds the answer itself). */
const handle = ran(deployed);

test('settle: the refusals', () => refusals(handle, 'until', 'the settlement is run by the service'));

test('settle: a good request settles on deps.db and sends no outbox', async () => {
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'next_settlement_window': return null;
      case 'roster_due': return [];
      default: throw new Error(`the fake database has no ${fn}`);
    }
  });
  const res = await handle(post({ until: SLOT }), d.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'nothing to settle', until: SLOT });
  assert.equal(d.dbs.length, 2, "the run's client, then the heartbeat's");
  assert.equal(d.dbs[0]!.env.secret, KEY);
  assert.ok(!d.calls.some((c) => c.fn === 'due_broadcasts'), 'the outbox is the outbox function\'s');
  assert.ok(d.calls.some((c) => c.fn === 'next_settlement_window' && c.args.until === SLOT));
});

test('settle: a throw is a 500 naming the window and nothing else', async () => {
  const d = fakeDeps((fn) => { if (fn === 'next_settlement_window') throw new Error('secret detail'); return null; });
  const res = await handle(post({ until: SLOT }), d.deps);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'the settlement failed; the window stays unsettled for the next run', until: SLOT });
});

test('settle: the Roster Report\'s models are built from the tiers the database holds, through deps.models, only when an entry has something to report; a failing roster is no 500', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse(SLOT));
  const end = '2026-11-02T08:17:00.000Z';
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'next_settlement_window': return null;
      case 'roster_due': return [end];
      case 'roster_facts': return { window: { start: '2026-11-01T08:17:00.000Z', end }, season: 1, newcomers: [{ character: 'c1', name: 'Fresh', act: 'a1', thread: 't1', seq: 1 }], announced: [], landed: [], reveals: [] };
      case 'current_boss': return dividedWorld.system.firstBoss;
      case 'write_roster_entry': return { written: true, posts: 1 };
      default: throw new Error(`the fake database has no ${fn}`);
    }
  }, { workerAge: () => 3_000 });
  const res = await handle(post({ until: SLOT }), d.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'nothing to settle', until: SLOT }, 'the answer says nothing of the roster');
  // The model is asked (the fake models refuse a chat, which is a failed commentary and the stock heading): built once, with the database's tiers.
  assert.equal(d.built.length, 1);
  assert.deepEqual(d.built[0]!.options.tiers, TIERS);
  assert.equal(d.built[0]!.options.fetch, d.deps.fetch);
  assert.equal(d.built[0]!.options.deadline, Date.parse(SLOT) - 3_000 + ROSTER_DEADLINE_MS, 'counted from the worker\'s start');
  const written = d.calls.find((c) => c.fn === 'write_roster_entry')!;
  assert.equal(written.args.window_end, end);
  assert.match((written.args.record as { commentaryFailed: string }).commentaryFailed, /fake models/);
});

test('settle: the instance\'s roster headings reach the run (rosterCopyOf(instance.system) is roster.copy)', async () => {
  const end = '2026-11-02T08:17:00.000Z';
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'next_settlement_window': return null;
      case 'roster_due': return [end];
      case 'roster_facts': return { window: { start: '2026-11-01T08:17:00.000Z', end }, season: 1, newcomers: [{ character: 'c1', name: 'Fresh', act: 'a1', thread: 't1', seq: 1 }], announced: [], landed: [], reveals: [] };
      case 'current_boss': return dividedWorld.system.firstBoss;
      case 'write_roster_entry': return { written: true, posts: 1 };
      default: throw new Error(`the fake database has no ${fn}`);
    }
  });
  // Divided World's headings equal the engine's defaults, so the handler is handed an instance whose words differ: the report's bodies carry them only if the handler passes rosterCopyOf(instance.system).
  const words = { ...dividedWorld.system, rosterStockHeading: 'THIS INSTANCE STOCK', rosterHeadings: { ...dividedWorld.system.rosterHeadings, newcomers: 'THIS INSTANCE NEWCOMERS' } };
  const instance = { ...dividedWorld, system: words } as typeof dividedWorld;
  assert.equal((await handle(post({ until: SLOT }), d.deps, () => instance)).status, 200);
  const bodies = (d.calls.find((c) => c.fn === 'write_roster_entry')!.args.bodies as string[]).join('\n');
  assert.ok(bodies.includes(words.rosterStockHeading), `the instance's stock heading is the report's: ${bodies}`);
  assert.ok(bodies.includes(words.rosterHeadings.newcomers), `the instance's newcomers heading is the report's: ${bodies}`);
  assert.ok(!bodies.includes(DEFAULT_ROSTER_COPY.stockHeading) || words.rosterStockHeading === DEFAULT_ROSTER_COPY.stockHeading, `the engine's default stock heading is not: ${bodies}`);
});

test('settle: with no entry due, no model is built', async () => {
  const d = fakeDeps((fn) => (fn === 'next_settlement_window' ? null : fn === 'roster_due' ? [] : (() => { throw new Error(`the fake database has no ${fn}`); })()));
  const res = await handle(post({ until: SLOT }), d.deps);
  assert.equal(res.status, 200);
  assert.equal(d.built.length, 0);
});

test('settle: a provider that never answers costs the first due entry its commentary and no more: its row and the entry are written, and the next entry stays due (#2610)', async (t) => {
  const h = hangingProvider(t);
  const ends = ['2026-11-01T08:17:00.000Z', '2026-11-02T08:17:00.000Z'];
  const at: Record<string, number> = {};
  const d = fakeDeps((fn, args) => {
    at[fn] ??= h.since();
    switch (fn) {
      case 'next_settlement_window': return null;
      case 'roster_due': return ends;
      case 'roster_facts': return { window: { start: '2026-10-31T08:17:00.000Z', end: args.window_end }, season: 1, newcomers: [{ character: 'c1', name: 'Fresh', act: 'a1', thread: 't1', seq: 1 }], announced: [], landed: [], reveals: [] };
      case 'current_boss': return dividedWorld.system.firstBoss;
      case 'record_model_call': return null;
      case 'write_roster_entry': return { written: true, posts: 1 };
      default: throw new Error(`the fake database has no ${fn}`);
    }
  });
  const res = await h.ends(handle(post({ until: SLOT }), { ...d.deps, fetch: h.fetch, models: h.models }));
  assert.equal(res.status, 200);
  assert.equal(h.asked(), 2, 'the most attempts a run makes while the provider hangs');
  assert.equal(at.record_model_call, ROSTER_DEADLINE_MS);
  assert.deepEqual(d.calls.filter((c) => c.fn === 'write_roster_entry').map((c) => c.args.window_end), [ends[0]]);
  assert.ok((d.calls.find((c) => c.fn === 'write_roster_entry')!.args.record as { commentaryFailed?: string }).commentaryFailed);
});

test('settle: a run beside another still settles, and leaves the Roster Report\'s paid call to the other (#2682)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const d = fakeDeps((fn) => { if (fn === 'next_settlement_window') return null; throw new Error(`the fake database has no ${fn}`); });
  assert.equal((await handle(post({ until: SLOT }), heldByAnother(d.deps))).status, 200);
  assert.deepEqual(d.calls.map((c) => c.fn), ['claim_job_run', 'next_settlement_window', 'record_job_run']);
  assert.equal(d.calls[0]!.args.job, 'kayfabb-settle');
});

test('settle: a run the database refuses (the old function\'s call, 0705) ends failed: a 500, no heartbeat, and the refusal\'s words in the function\'s log', async (t) => {
  const why = 'apply_settlement: this window counts at 2 and the call sends no multiplier: the settle function is older than the database, and the next run of the new one settles it';
  const logged = t.mock.method(console, 'error', () => {});
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'next_settlement_window': return { start: '2026-11-01T08:17:00.000Z', end: '2026-11-02T08:17:00.000Z' };
      case 'claim_settlement_window': return null;
      case 'instance_settings': return {};
      case 'settlement_input': return { window: { id: 'w', from: Date.parse('2026-11-01T08:17:00Z'), to: Date.parse('2026-11-02T08:17:00Z') }, characters: [], acts: [], reactions: [] };
      case 'claim_job_run': return true;
      case 'release_job_run': return null;
      case 'apply_settlement': throw new DatabaseError(why, '22023', 400);
      default: throw new Error(`the fake database has no ${fn}`);
    }
  });
  const res = await handle(post({ until: SLOT }), d.deps);
  assert.equal(res.status, 500);
  assert.ok(!d.calls.some((c) => c.fn === 'record_job_run'), 'no heartbeat, so the Jobs page reads the job as not run since its last good run');
  assert.ok(logged.mock.calls.some((c) => c.arguments.some((a) => a instanceof Error && a.message === why)), 'the words are logged');
});
