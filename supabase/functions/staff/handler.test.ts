import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.ts';
import { instance as dividedWorld } from '../_shared/instance.ts';
import { KEY, SLOT, TIERS, fakeDeps, post, refusals } from '../_shared/handler-test-kit.ts';

test('staff: a request without the jobs key and without a session goes to the report door and is answered 401', async () => {
  const d = fakeDeps(() => null);
  const res = await handle(post({ slot: SLOT }, null), d.deps);
  assert.equal(res.status, 401);
  assert.equal(d.calls.length, 0, 'nothing is read as the service before the database has taken the report as the player');
});

test('staff: a body without a valid slot is a 400 and reads nothing', async () => {
  for (const bad of [{}, { slot: 5 }, { slot: 'not a time' }, 'not json']) {
    const d = fakeDeps(() => null);
    const res = await handle(post(bad), d.deps);
    assert.equal(res.status, 400);
    assert.match(((await res.json()) as { error: string }).error, /^slot: /);
    assert.equal(d.dbs.length + d.calls.length, 0);
  }
});

test('staff: a good request runs the quizzes, then the concessions, then the filings, then the ban entries, then the adoptions, then the patrols, then the apologies, then the owed lines, on deps.db with the WRITES set and models built with the database tiers', async () => {
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'refund_stale_reports': case 'refund_stale_appeals': return 0;
      case 'pending_quizzes': return [];
      case 'pending_concessions': return [];
      case 'filings_due': return [];
      case 'pending_ban_entries': return [];
      case 'refund_stale_files': return 0;
      case 'files_due': return [];
      case 'judgment_load_today': return 1_000_000; // the patrols' day is spent: they claim nothing
      case 'pending_apologies': return [];
      case 'owed_lines_due': return [];
      default: throw new Error(`the fake database has no ${fn}`);
    }
  });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  assert.equal(body.status, 'ok');
  assert.equal(body.quizzes.status, 'ok');
  assert.equal(body.concessions.status, 'ok');
  assert.equal(body.banEntries.status, 'ok');
  assert.deepEqual(body.adoptions, { status: 'ok', refunded: 0, files: [] });
  assert.equal(body.patrols.status, 'ok');
  assert.equal(body.apologies.status, 'ok');
  assert.equal(body.owed.status, 'ok');
  const order = d.calls.map((c) => c.fn).filter((fn) => fn !== 'instance_settings' && fn !== 'record_job_run');
  assert.deepEqual(order, ['pending_quizzes', 'pending_concessions', 'refund_stale_reports', 'refund_stale_appeals', 'filings_due', 'pending_ban_entries', 'refund_stale_files', 'files_due', 'judgment_load_today', 'pending_apologies', 'owed_lines_due']);
  assert.equal(d.dbs.length, 2, "the run's client, then the heartbeat's");
  assert.equal(d.dbs[0]!.env.secret, KEY);
  const safe = d.dbs[0]!.safeToRepeat!;
  for (const w of ['record_model_call', 'record_staff_call', 'record_patrol_call', 'claim_patrol', 'pay_owed_line', 'post_ban_entry']) assert.equal(safe(w), false, w);
  assert.equal(safe('file_visit'), true);
  // A second close_file answers `ruled` and a second refund_stale_files finds other files, so a lost answer to either is asked again.
  for (const w of ['close_file', 'refund_stale_files']) assert.equal(safe(w), true, w);
  assert.deepEqual(d.built.map((b) => b.options.tiers), [TIERS]);
  assert.equal(d.built[0]!.options.fetch, d.deps.fetch);
});

test('staff: the log names an adoption file that failed or waits, and says nothing where none did', async (t) => {
  const due = { file: 'f0000000-0000-4000-8000-000000000001', character: 'c0000000-0000-4000-8000-000000000001', act: 'a0000000-0000-4000-8000-000000000001', closes_at: SLOT };
  const warned = t.mock.method(console, 'warn', () => {});
  for (const [enabled, closed, verdict] of [[true, true, 'failed'], [true, false, 'waits'], [false, false, 'waits'], [false, true, 'off']] as const) {
    warned.mock.resetCalls();
    const d = fakeDeps((fn) => {
      switch (fn) {
        case 'refund_stale_files': case 'adoption_calls_today': return 0;
        case 'files_due': return [due];
        case 'adoption_judge': return dividedWorld.system.agency!.key;
        case 'file_letters': return [];
        case 'close_file': return closed ? { closed } : { closed, why: 'ruled' };
        case 'judgment_load_today': return 1_000_000;
        default: return /^refund_/.test(fn) ? 0 : [];
      }
    });
    const inner = d.deps.db;
    const deps = { ...d.deps, db: ((env, options) => {
      const db = inner(env, options);
      return { rpc: async (fn: string, args: Record<string, unknown>) => fn === 'instance_settings' ? { ...(await db.rpc<object>(fn, args)), systemEnabled: enabled } : db.rpc(fn, args) };
    }) as typeof d.deps.db };
    const res = await handle(post({ slot: SLOT }), deps);
    assert.equal(res.status, 200);
    const said = ((await res.json()) as any).adoptions;
    assert.equal(said.status, enabled ? 'ok' : 'off');
    assert.equal(said.files[0].verdict, verdict);
    const lines = warned.mock.calls.map((c) => c.arguments as unknown[]).filter((a) => String(a[0]).startsWith('adoption files'));
    assert.deepEqual(lines, verdict === 'off' ? [] : [['adoption files failed or left waiting', SLOT, JSON.stringify(said.files)]], verdict);
  }
});

test('staff: the adoptions count the run\'s time from its start, so filings that spent it leave the files waiting', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let now = Date.parse(SLOT);
  t.mock.method(Date, 'now', () => now);
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'filings_due': now += 200_000; return [];
      case 'refund_stale_files': case 'adoption_calls_today': return 0;
      case 'files_due': return [{ file: 'f0000000-0000-4000-8000-000000000001', character: 'c0000000-0000-4000-8000-000000000001', act: 'a0000000-0000-4000-8000-000000000001', closes_at: SLOT }];
      case 'adoption_judge': return dividedWorld.system.agency!.key;
      case 'judgment_load_today': return 1_000_000;
      default: return /^refund_/.test(fn) ? 0 : [];
    }
  });
  const said = ((await (await handle(post({ slot: SLOT }), d.deps)).json()) as any).adoptions;
  assert.deepEqual(said.files, [{ file: 'f0000000-0000-4000-8000-000000000001', verdict: 'waits', calls: 0, why: 'the run\'s time was spent' }]);
  assert.ok(!d.calls.some((c) => c.fn === 'file_letters' || c.fn === 'close_file'));
});

test('staff: a throw is a 500 naming the slot and nothing else', async () => {
  const d = fakeDeps((fn) => { if (fn === 'refund_stale_reports') throw new Error('secret detail'); return null; });
  const res = await handle(post({ slot: SLOT }), d.deps);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'the filing run failed', slot: SLOT });
});

// The player's doors: a request with no jobs key and the player's session. The player's own client is built inside the handler
// (key: the publishable key, bearer: the session) and sends through globalThis.fetch, which these tests stand in for.
const THROUGH = '11111111-1111-4111-8111-111111111111';
const POST = '22222222-2222-4222-8222-222222222222';
const BOARD = '33333333-3333-4333-8333-333333333333';
const MOD = dividedWorld.system.roster.find((p) => p.key !== dividedWorld.system.firstBoss)!.key;

async function atTheDoor(path: string, body: unknown, d: ReturnType<typeof fakeDeps>) {
  const asked: { url: string; key: string | null; bearer: string | null }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    asked.push({ url: String(url), key: h.get('apikey'), bearer: h.get('Authorization') });
    const opened = { report: POST, appeal: POST, post: POST, thread: POST, staff: MOD, reason: 'r', plea: 'p', details: { band: 'warning', points: 1, rule: 'r', filed_by: MOD }, board: { id: BOARD, name: 'B', premise: 'P' }, reporter: { id: THROUGH, name: 'Rep' }, appellant: { id: THROUGH, name: 'App' } };
    return new Response(JSON.stringify(opened), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  try {
    const res = await handle(new Request(`http://fn.test${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer the-session' }, body: JSON.stringify(body) }), d.deps);
    return { res, asked };
  } finally { globalThis.fetch = real; }
}

function doorDb(fn: string) {
  switch (fn) {
    case 'mod_standing': return { office: 'mod', allowance: 1, order: null, beat: [{ id: BOARD, name: 'B' }] };
    case 'staff_career': return { led: [], offices: [] };
    case 'staff_diary': case 'staff_loose_ends': return [];
    case 'staff_memory_latest': case 'staff_day_last': case 'staff_memory_at': return null;
    case 'staff_notes_recent': case 'rules_in_force': return [];
    case 'pool_read': return { title: 'T', self: null, posts: [{ act: POST, seq: 1, at: '2026-11-04T09:00:00.000Z', author: 'a', name: 'A', pronouns: null, body: 'x', replyTo: null, quotes: [] }] };
    case 'character_faces': return {};
    case 'mod_group_context': return { conferred: [], characters: [] };
    case 'refund_report': case 'refund_appeal': return { refunded: true };
    default: return null;
  }
}

test('staff: /staff/appeal goes to the appeal door and any other path to the report door, each opening as the player with the publishable key', async () => {
  const appeal = fakeDeps(doorDb);
  const a = await atTheDoor('/staff/appeal', { through: THROUGH, punishment: POST, plea: 'sorry' }, appeal);
  assert.deepEqual(a.asked.map((x) => x.url), ['http://db.test/rest/v1/rpc/open_appeal']);
  assert.equal(a.asked[0]!.key, 'sb_publishable_test');
  assert.equal(a.asked[0]!.bearer, 'Bearer the-session');
  const report = fakeDeps(doorDb);
  const r = await atTheDoor('/staff', { through: THROUGH, post: POST, reason: 'rude' }, report);
  assert.deepEqual(r.asked.map((x) => x.url), ['http://db.test/rest/v1/rpc/open_report']);
});

test('staff: the door\'s service client never repeats a write, and its models get deps.fetch and the database tiers', async () => {
  for (const [path, body] of [['/staff', { through: THROUGH, post: POST, reason: 'rude' }], ['/staff/appeal', { through: THROUGH, punishment: POST, plea: 'sorry' }]] as const) {
    const d = fakeDeps(doorDb);
    await atTheDoor(path, body, d);
    assert.equal(d.dbs.length, 1, path);
    assert.equal(d.dbs[0]!.env.secret, KEY);
    for (const w of ['record_model_call', 'record_staff_call', 'record_patrol_call', 'claim_patrol']) assert.equal(d.dbs[0]!.safeToRepeat!(w), false, w);
    assert.equal(d.dbs[0]!.safeToRepeat!('refund_report'), true);
    assert.deepEqual(d.built.map((b) => b.options.tiers), [TIERS], path);
    assert.equal(d.built[0]!.options.fetch, d.deps.fetch, path);
  }
});
