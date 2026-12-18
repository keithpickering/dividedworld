import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.ts';
import { DIGEST_PARTS } from '../../../engine/system/digest.ts';
import { instance as dividedWorld } from '../_shared/instance.ts';
import { KEY, SLOT, TIERS, fakeDeps, post, refusals } from '../_shared/handler-test-kit.ts';

test('meet: the refusals', () => refusals(handle, 'slot', 'the meeting is run by the service'));

test('meet: a good request runs the meeting on the database deps.db made, with models built with the tiers the database holds, and reads feeds through deps.fetch', async () => {
  const fetched: string[] = [];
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
  }, { fetch: (async (url: unknown) => { fetched.push(String(url)); throw new Error('feed down'); }) as typeof fetch });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 200);
  // The fake models fail the chat: the meeting closes failed, answered 200 with the outcome, as the deployed function does.
  assert.equal(((await res.json()) as { status: string }).status, 'failed');
  assert.equal(d.dbs.length, 2, "the run's client, then the heartbeat's");
  assert.equal(d.dbs[0]!.env.url, 'http://db.test');
  assert.equal(d.dbs[0]!.env.secret, KEY);
  assert.equal(d.dbs[0]!.safeToRepeat, undefined, 'the meeting asks for the default client');
  assert.equal(d.built.length, 1);
  assert.equal(d.built[0]!.read('SUPABASE_URL'), 'http://db.test', 'the models read their keys through deps.env');
  assert.deepEqual(d.built[0]!.options.tiers, TIERS);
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

test('meet: a run with no cause for a meeting closes none and is answered 200 with that outcome', async () => {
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
  assert.ok(d.calls.some((c) => c.fn === 'close_unheld'));
});
