import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle as deployed } from './handler.ts';
import { instance as dividedWorld } from '../_shared/instance.ts';
import { RUN_BUDGET_MS } from './core.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { CALL_ROOM_MS, NotSent } from '../_shared/models/index.ts';
import { DOOR_DEADLINE_MS } from './door.ts';
import { KEY, SLOT, TIERS, fakeDeps, hangingProvider, heldByAnother, post, ran, refusals } from '../_shared/handler-test-kit.ts';

/** The handler with the run it leaves for after its answer (answers-first.test.ts holds the answer itself). */
const handle = ran(deployed);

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
  const order = d.calls.map((c) => c.fn).filter((fn) => fn !== 'instance_settings');
  assert.deepEqual(order, ['claim_job_run', 'pending_quizzes', 'pending_concessions', 'refund_stale_reports', 'refund_stale_appeals', 'filings_due', 'pending_ban_entries', 'refund_stale_files', 'files_due', 'judgment_load_today', 'pending_apologies', 'owed_lines_due', 'release_job_run', 'record_job_run'], 'the job is claimed before anything is read, and let go before the heartbeat');
  assert.equal(d.dbs.length, 2, "the run's client, then the heartbeat's");
  assert.equal(d.dbs[0]!.env.secret, KEY);
  const safe = d.dbs[0]!.safeToRepeat!;
  for (const w of ['record_model_call', 'record_staff_call', 'record_patrol_call', 'claim_patrol', 'pay_owed_line', 'post_ban_entry']) assert.equal(safe(w), false, w);
  assert.equal(safe('file_visit'), true);
  // A second close_file answers `ruled` and a second refund_stale_files finds other files, so a lost answer to either is asked again.
  for (const w of ['close_file', 'refund_stale_files']) assert.equal(safe(w), true, w);
  assert.deepEqual(d.built.map((b) => b.options.tiers), [TIERS]);
  assert.equal(d.built[0]!.options.fetch, d.deps.fetch);
  assert.equal(d.built[0]!.options.oldVoice.window, dividedWorld.settings.oldVoiceWindow);
  assert.ok(d.built[0]!.options.oldVoice.count('a few words') > 0);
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

test('staff: a provider that takes the request and never answers is cut off inside the run, its row is written, and the jobs after it still run (#2602)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const h = hangingProvider(t);
  const at: Record<string, number> = {};
  const FILE = 'f0000000-0000-4000-8000-000000000001';
  const d = fakeDeps((fn) => {
    at[fn] ??= h.since();
    switch (fn) {
      case 'refund_stale_files': case 'adoption_calls_today': case 'judgment_load_today': case 'standing_order_line_calls_today': return 0;
      case 'files_due': return [{ file: FILE, character: 'c0000000-0000-4000-8000-000000000001', act: 'a0000000-0000-4000-8000-000000000001', closes_at: SLOT }];
      case 'adoption_judge': return dividedWorld.system.agency!.key;
      case 'file_letters': return [{ letter: 'e0000000-0000-4000-8000-000000000001', body: 'Please.' }];
      case 'adoption_character': return { name: 'Bob', pronouns: { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true }, tagline: '', signature: '', standing: 1234, revealed: [], posts: [] };
      case 'record_model_call': case 'record_staff_call': return null;
      case 'pending_apologies': return [{ apology: 7, apology_act: 'a-7', staff: MOD, line: 'Ann was made Pariah on Games.', body: 'I am sorry.' }];
      case 'owed_lines_due': return [{ id: 9, staff: MOD, line_key: 'moveMet', thread: 't-9', office: 'mod', cause_act: 'a-9', facts: {} }];
      default: return /^refund_/.test(fn) ? 0 : [];
    }
  });
  const res = await h.ends(handle(post({ slot: SLOT }), { ...d.deps, fetch: h.fetch, models: h.models }));
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  assert.deepEqual(body.adoptions.files.map((f: any) => [f.verdict, f.calls]), [['waits', 1]]);
  assert.equal(h.asked(), 2, 'the most attempts a run makes while the provider hangs');
  assert.deepEqual(d.calls.filter((c) => c.fn === 'record_model_call').map((c) => [c.args.payload.duty, c.args.payload.outcome, c.args.payload.predicate, c.args.payload.retries]), [['adoption', 'failed', 'noAnswer', 1]]);
  assert.equal(at.record_model_call, RUN_BUDGET_MS);
  // The later jobs still ran, and with no room for a call left their items due.
  assert.deepEqual(body.patrols, { status: 'ok', patrols: [] });
  assert.deepEqual(body.apologies.apologies.map((a: any) => a.status), ['waits']);
  assert.deepEqual(body.owed.lines.map((l: any) => l.status), ['waits']);
  assert.ok(!d.calls.some((c) => ['claim_patrol', 'rule_apology', 'pay_owed_line', 'close_file'].includes(c.fn)));
});

test('staff: every job counts the run\'s time from the handler\'s start, so none begins an item with no room for a call (#2602)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let now = Date.parse(SLOT);
  t.mock.method(Date, 'now', () => now);
  const d = fakeDeps((fn) => {
    const visit = { visit_act: 'v-1', visit: 'v-1', post: 'p-1', post_act: 'p-1', thread: 't-1', staff: MOD, ends_at: SLOT, board: { id: BOARD, name: 'B', premise: '' }, charges: [] };
    switch (fn) {
      case 'pending_quizzes': case 'pending_concessions': case 'filings_due': return [visit];
      case 'pending_ban_entries': return [{ ban_act: 'b-1', staff: MOD }];
      case 'files_due': return [];
      case 'pending_apologies': return [{ apology: 7, apology_act: 'a-7', staff: MOD, line: '', body: '' }];
      case 'owed_lines_due': return [{ id: 9, staff: MOD, line_key: 'moveMet', facts: {} }];
      // Enough for a job that wrongly began its item to finish it, so that its status is what fails (#2617).
      case 'file_visit': return { filed: true };
      case 'post_ban_entry': return { posted: true };
      case 'rule_apology': return { ruled: true };
      default: return /^refund_|_today$/.test(fn) ? 0 : doorDb(fn);
    }
  });
  // The handler's own read of the settings spends the run's time, before any job has begun.
  const inner = d.deps.db;
  const slow = ((env, options) => { const db = inner(env, options); return { rpc: async (fn: string, args: Record<string, unknown>) => { if (fn === 'instance_settings' && now === Date.parse(SLOT)) now += RUN_BUDGET_MS - CALL_ROOM_MS + 1; return db.rpc(fn, args); } }; }) as JobDeps['db'];
  const res = await handle(post({ slot: SLOT }), { ...d.deps, db: slow });
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  assert.deepEqual([body.quizzes.quizzes, body.concessions.concessions, body.filings, body.banEntries.entries, body.apologies.apologies, body.owed.lines].map((l: any[]) => l.map((x) => x.status)), [['left'], ['left'], ['late'], ['waits'], ['waits'], ['waits']]);
  assert.ok(!d.calls.some((c) => ['mod_standing', 'claim_patrol', 'bank_quiz_for', 'post_ban_entry', 'rule_apology', 'pay_owed_line', 'file_visit'].includes(c.fn)), 'nothing is asked, paid, ruled or claimed');
  assert.equal(d.built[0]!.options.deadline, Date.parse(SLOT) + RUN_BUDGET_MS);
});

test('staff: the log names the apologies and the owed lines the run left, and not the ones it answered (#2602)', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  let now = Date.parse(SLOT);
  t.mock.method(Date, 'now', () => now);
  for (const spends of [0, RUN_BUDGET_MS]) {
    warned.mock.resetCalls();
    const d = fakeDeps((fn) => {
      switch (fn) {
        case 'pending_apologies': return [7, 8].map((n) => ({ apology: n, apology_act: `a-${n}`, staff: MOD, line: 'Ann was made Pariah on Games.', body: 'I am sorry.' }));
        case 'owed_lines_due': return [{ id: 9, staff: MOD, line_key: 'moveMet', thread: 't-9', office: 'mod', cause_act: 'a-9', facts: {} }];
        case 'mod_standing': return { office: 'mod', allowance: 0, order: null, beat: [] };
        case 'judgment_load_today': return 1_000_000;
        default: return /^refund_|_today$/.test(fn) ? 0 : [];
      }
    });
    // The first apology's call spends the run's time, or none of it.
    const answers = { chat: async (r: { duty: string }) => { if (r.duty === 'apologyJudge') now += spends; return { value: r.duty === 'apologyJudge' ? { verdict: 'accepted', ruling: 'Fine.' } : { line: 'Done.' }, trims: [] }; } };
    const res = await handle(post({ slot: SLOT }), { ...d.deps, models: (() => answers) as unknown as typeof d.deps.models });
    const said = (await res.json()) as any;
    assert.deepEqual(said.apologies.apologies.map((a: any) => a.status), spends ? ['accepted', 'waits'] : ['accepted', 'accepted']);
    assert.deepEqual(warned.mock.calls.map((c) => c.arguments), spends ? [
      ['apologies returned, left or trimmed', SLOT, JSON.stringify([said.apologies.apologies[1]])],
      ['owed lines paid from stock, left, failed or trimmed', SLOT, JSON.stringify(said.owed.lines)],
    ] : []);
  }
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
    // The deployed handler, whose `after` throws here: a player is answered with the judgment, and nothing is left for later.
    const res = await deployed(new Request(`http://fn.test${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer the-session' }, body: JSON.stringify(body) }), d.deps);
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

test('staff: a report or an appeal whose provider never answers is refunded while the player waits, and its row is written (#2610)', async (t) => {
  t.mock.method(console, 'error', () => {});
  const h = hangingProvider(t);
  for (const [path, body, refund, said] of [
    ['/staff', { through: THROUGH, post: POST, reason: 'rude' }, 'refund_report', 'The Mod could not hear this report. Your Aura has been refunded, and you can make it again.'],
    ['/staff/appeal', { through: THROUGH, punishment: POST, plea: 'sorry' }, 'refund_appeal', 'No one could hear this appeal. Your Aura has been refunded, and you can appeal again.'],
  ] as const) {
    const asked = h.asked();
    const begun = h.since();
    const d = fakeDeps(doorDb);
    const out = await h.ends(atTheDoor(path, body, { ...d, deps: { ...d.deps, fetch: h.fetch, models: h.models } }));
    assert.ok(out, `${path}: the player was still waiting when the function was stopped`);
    assert.equal(h.since() - begun, DOOR_DEADLINE_MS, path);
    assert.equal(h.asked() - asked, 1, 'one attempt while the provider hangs');
    assert.equal(out.res.status, 502);
    assert.equal(((await out.res.json()) as { error: string }).error, said);
    const after = d.calls.map((c) => c.fn).slice(d.calls.findIndex((c) => c.fn === 'record_model_call'));
    assert.deepEqual(after, ['record_model_call', 'record_staff_call', refund], 'the row, the call\'s record, then the refund');
    const row = d.calls.find((c) => c.fn === 'record_model_call')!.args.payload;
    assert.deepEqual([row.outcome, row.predicate], ['failed', 'noAnswer']);
  }
});

test('staff: a judgment there was no time to ask for is refunded with no call recorded (#2610)', async (t) => {
  t.mock.method(console, 'error', () => {});
  const unsent = (() => ({ chat: async () => { throw new NotSent(); } })) as unknown as JobDeps['models'];
  for (const [path, body, refund] of [['/staff', { through: THROUGH, post: POST, reason: 'rude' }, 'refund_report'], ['/staff/appeal', { through: THROUGH, punishment: POST, plea: 'sorry' }, 'refund_appeal']] as const) {
    const d = fakeDeps(doorDb, { models: unsent });
    const { res } = await atTheDoor(path, body, d);
    assert.equal(res.status, 502, path);
    assert.ok(d.calls.some((c) => c.fn === refund), path);
    assert.ok(!d.calls.some((c) => c.fn === 'record_staff_call'), path);
  }
});

test('staff: a run that finds another has the job reads nothing, asks no model and is no heartbeat (#2682)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const d = fakeDeps(() => { throw new Error('nothing is read'); });
  assert.equal((await handle(post({ slot: SLOT }), heldByAnother(d.deps))).status, 409);
  assert.deepEqual(d.calls.map((c) => c.fn), ['claim_job_run']);
  assert.equal(d.built.length, 0);
});

test('staff: a run in a worker that has served others counts its time from the worker\'s start, so its calls end before the worker does (#2610, #2682)', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse(SLOT));
  const d = fakeDeps((fn) => (/^refund_|_today$/.test(fn) ? 0 : []), { workerAge: () => 40_000 });
  await handle(post({ slot: SLOT }), d.deps);
  assert.equal(d.built[0]!.options.deadline, Date.parse(SLOT) - 40_000 + RUN_BUDGET_MS);
});

test('staff: the log names a ban entry posted from stock', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'pending_ban_entries': return [{ ban_act: 'b-1', staff: 'nobody-on-the-roster' }];
      case 'post_ban_entry': return { posted: true };
      case 'judgment_load_today': return 1_000_000;
      default: return /^refund_|_today$/.test(fn) ? 0 : [];
    }
  });
  const said = (await (await handle(post({ slot: SLOT }), d.deps)).json()) as any;
  assert.deepEqual(said.banEntries.entries.map((b: any) => [b.source, b.status, b.trims]), [['stock', 'posted', []]]);
  assert.deepEqual(warned.mock.calls.map((c) => c.arguments), [['ban entries from stock, left, or trimmed', SLOT, JSON.stringify(said.banEntries.entries)]]);
});

test('staff: the log names a filing whose line was cut to fit, though it was filed', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const d = fakeDeps((fn) => {
    switch (fn) {
      case 'filings_due': return [{ visit: 'v-1', post: POST, thread: 't-1', staff: MOD, ends_at: SLOT, board: { id: BOARD, name: 'B', premise: '' }, charges: [] }];
      case 'file_visit': return { filed: true };
      case 'judgment_load_today': return 1_000_000;
      case 'record_staff_call': return null;
      default: return /^refund_|_today$/.test(fn) ? 0 : /^(pending_|files_due|owed_lines_due)/.test(fn) ? [] : doorDb(fn);
    }
  });
  const long = { chat: async () => ({ value: { words: 'This post broke a rule. '.repeat(400) }, trims: [] }) };
  const said = (await (await handle(post({ slot: SLOT }), { ...d.deps, models: (() => long) as unknown as JobDeps['models'] })).json()) as any;
  const [filing] = said.filings;
  assert.deepEqual([filing.status, filing.why, filing.dropped, filing.trims.map((x: any) => x.path)], ['filed', undefined, [], ['words']], JSON.stringify(said));
  const line = warned.mock.calls.map((c) => c.arguments as string[]).find((a) => a[0]!.startsWith('filings with a trim'))!;
  assert.deepEqual(JSON.parse(line[2]!).map((f: any) => f.visit), ['v-1']);
});
