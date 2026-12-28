import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle as deployed } from './handler.ts';
import { MEETING_DEADLINE_MS } from './core.ts';
import { RECAP_DEADLINE_MS } from './recaps.ts';
import { DIGEST_PARTS } from '../../../engine/system/digest.ts';
import { instance as dividedWorld } from '../_shared/instance.ts';
import { KEY, SLOT, TIERS, VARS, fakeDeps, hangingProvider, heldByAnother, post, ran, refusals } from '../_shared/handler-test-kit.ts';

/** The handler with the run it leaves for after its answer (answers-first.test.ts holds the answer itself). */
const handle = ran(deployed);

test('meet: the refusals', () => refusals(handle, 'slot', 'the meeting is run by the service'));

test('meet: a good request runs the meeting on the database deps.db made, with models built with the tiers the database holds, and reads feeds through deps.fetch', async (t) => {
  const fetched: string[] = [];
  t.mock.method(Date, 'now', () => Date.parse(SLOT));
  const warned = t.mock.method(console, 'warn', () => {});
  const read = new Set<string>();
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'begin_meeting': return { status: 'begun', meeting: 7 };
      case 'fail_meeting': return { status: 'closed' };
      case 'meeting_context': return { season: { startsAt: Date.now() - 1e9, endsAt: Date.now() + 1e10 }, boss: dividedWorld.system.firstBoss, lastSlot: null, boards: [], successors: [] };
      case 'digest_characters': return [];
      case 'digest_boards': return { list: [], named: [], boardDays: 21 };
      case 'pool_context': return { offices: {} };
      case 'staff_memory_latest': return null;
      case 'staff_career': return { led: [], offices: [] };
      case 'staff_diary': return [];
      case 'staff_mood_latest': return null;
      case 'staff_loose_ends': return [];
      case 'pitches_left': return 0;
      case 'pitch_boards': return [];
      case 'bank_now': return 5;
      case 'meeting_cause_facts': return { lastOk: null, waiting: 0, defied: [] };
      case 'site_activity': return { posts: 0, medianDay: 0 };
      case 'staff_word_answers': return {};
      case 'boss_trophies': return [];
      default:
        if (DIGEST_PARTS.some((p) => p.fn === fn)) return { list: [], named: [] };
        throw new Error(`the fake database has no ${fn}`);
    }
  }, { workerAge: () => 3_000, env: (name) => { read.add(name); return VARS[name]; }, fetch: (async (url: unknown) => { fetched.push(String(url)); throw new Error('feed down'); }) as typeof fetch });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 200);
  // The fake models fail the chat: the meeting closes failed, answered 200 with the outcome, as the deployed function does.
  assert.equal(((await res.json()) as { status: string }).status, 'failed');
  assert.deepEqual(warned.mock.calls.filter((c) => c.arguments[0] === 'meeting closed without effect').map((c) => c.arguments.slice(1, 3)), [[SLOT, 'failed']], 'and is said in the log');
  assert.ok(read.has('KAYFABB_PROFILE'), 'the instance is the profile\'s');
  assert.equal(d.dbs.length, 2, "the run's client, then the heartbeat's");
  assert.equal(d.dbs[0]!.env.url, 'http://db.test');
  assert.equal(d.dbs[0]!.env.secret, KEY);
  assert.equal(d.dbs[0]!.safeToRepeat, undefined, 'the meeting asks for the default client');
  assert.deepEqual(d.built.map((b) => b.options.deadline), [MEETING_DEADLINE_MS, RECAP_DEADLINE_MS].map((ms) => Date.parse(SLOT) - 3_000 + ms), 'the meeting\'s models, then the recaps\', each with its own deadline, counted from the worker\'s start');
  assert.equal(d.built[0]!.read('SUPABASE_URL'), 'http://db.test', 'the models read their keys through deps.env');
  assert.deepEqual(d.built.map((b) => b.options.tiers), [TIERS, TIERS]);
  assert.equal(d.built[0]!.options.fetch, d.deps.fetch);
  assert.ok(d.calls.some((c) => c.fn === 'begin_meeting' && c.args.slot === SLOT));
  assert.ok(fetched.length > 0);
  assert.deepEqual(fetched, dividedWorld.system.feeds.map((f) => f.url), 'the feeds are read through deps.fetch');
});

test('meet: a throw is a 500 naming the slot and nothing else', async () => {
  const d = fakeDeps((fn) => { if (fn === 'begin_meeting') throw new Error('secret detail'); return null; });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'the meeting failed and was closed as failed', slot: SLOT });
});

test('meet: a run with no cause for a meeting closes none and is answered 200 with that outcome', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'begin_meeting': return { status: 'begun', meeting: 7 };
      case 'close_unheld': return { status: 'closed', meeting: 7 };
      case 'meeting_context': return { season: { startsAt: Date.now() - 1e9, endsAt: Date.now() + 1e10 }, boss: dividedWorld.system.firstBoss, lastSlot: new Date(Date.parse(SLOT) - 3_600_000).toISOString(), boards: [], successors: [] };
      case 'pool_context': return { offices: {} };
      case 'meeting_cause_facts': return { lastOk: new Date(Date.parse(SLOT) - 3_600_000).toISOString(), waiting: 0, defied: [] };
      case 'site_activity': return { posts: 0, medianDay: 0 };
      default: throw new Error(`the fake database has no ${fn}`);
    }
  });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'none', meeting: 7 });
  assert.equal(warned.mock.callCount(), 0, 'nothing went wrong, so the log says nothing');
  assert.ok(d.calls.some((c) => c.fn === 'close_unheld'));
});

test('meet: a provider that never answers is cut off inside the run: the recaps leave the meeting its time, every row is written, and the meeting closes failed (#2610)', async (t) => {
  const h = hangingProvider(t);
  const boss = dividedWorld.system.firstBoss;
  const mod = dividedWorld.system.firstStaff[0]!;
  const counts = { excitedPositive: 2, excitedNegative: 0, calmPositive: 0, boredNegative: 0 };
  const at: Record<string, number> = {};
  const rows: [string, string, string, number][] = [];
  const d = fakeDeps((fn, args) => {
    at[fn] ??= h.since();
    switch (fn) {
      case 'begin_meeting': return { status: 'begun', meeting: 7 };
      case 'fail_meeting': return { status: 'closed' };
      case 'meeting_context': return { season: { startsAt: Date.parse(SLOT) - 1e9, endsAt: Date.parse(SLOT) + 1e10 }, boss, lastSlot: null, boards: [], successors: [] };
      case 'digest_characters': return [];
      case 'digest_boards': return { list: [], named: [], boardDays: 21 };
      case 'pool_context': return { offices: { [boss]: 'boss', [mod]: 'mod' } };
      case 'staff_memory_latest': case 'staff_mood_latest': case 'staff_day_last': case 'boss_dealings': return null;
      case 'staff_day_done': return false;
      case 'staff_day_record': return { acts: [], threads: [], crowd: { counts, top: [] }, wrote: 1, notes: 0, answered: 1 };
      case 'staff_career': return { led: [], offices: [] };
      case 'mod_standing': return { office: 'mod', allowance: 0, order: null, beat: [] };
      case 'staff_diary': case 'staff_loose_ends': case 'staff_days_recent': case 'staff_notes_recent': case 'pitch_boards': case 'boss_trophies': return [];
      case 'pitches_left': return 0;
      case 'bank_now': return 5;
      case 'meeting_cause_facts': return { lastOk: null, waiting: 0, defied: [] };
      case 'site_activity': return { posts: 0, medianDay: 0 };
      case 'staff_word_answers': case 'character_faces': return {};
      case 'record_model_call': rows.push([args.payload.duty, args.payload.outcome, args.payload.predicate, h.since()]); return null;
      case 'apply_recap': return true;
      default:
        if (DIGEST_PARTS.some((p) => p.fn === fn)) return { list: [], named: [] };
        throw new Error(`the fake database has no ${fn}`);
    }
  });
  const provider = ((url: unknown, init: RequestInit) => /anthropic/.test(String(url)) ? h.fetch(url as string, init) : Promise.reject(new Error('feed down'))) as typeof fetch;
  const res = await h.ends(handle(post({ slot: SLOT }), { ...d.deps, fetch: provider, models: h.models }));
  assert.equal(((await res.json()) as { status: string }).status, 'failed');
  // The first persona's recap ends after its first minute, with no time for another attempt inside the recaps' share; the second waits for the next day. The meeting then has its own minute, and its later parts are not sent.
  assert.deepEqual(rows, [['recap', 'failed', 'noAnswer', 60_000], ['meeting', 'failed', 'noAnswer', 120_000]]);
  assert.equal(h.asked(), 2, 'the most attempts a run makes while the provider hangs');
  assert.ok(at.fail_meeting! <= MEETING_DEADLINE_MS);
  const record = d.calls.find((c) => c.fn === 'fail_meeting')!.args.record;
  assert.deepEqual(record.recaps.map((r: { outcome: string }) => r.outcome), ['failed', 'deferred']);
  assert.ok(!('talk' in record), 'a deployed meeting has no talk, though a Mod is here to talk to');
  assert.ok(record.parts.every((p: { outcome: string }) => p.outcome === 'failed' || p.outcome === 'skipped'), JSON.stringify(record.parts));
});

test('meet: a run that finds another has the job reads nothing and is no heartbeat, so the meeting it would have closed is left alone (#2682)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const d = fakeDeps(() => { throw new Error('nothing is read'); });
  assert.equal((await handle(post({ slot: SLOT }), heldByAnother(d.deps))).status, 409);
  assert.deepEqual(d.calls.map((c) => c.fn === 'claim_job_run' ? c.args.job : c.fn), ['kayfabb-meet']);
});
