import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBanEntries, runBanEntriesAfterFilings } from './banlist.ts';
import { OLD_VOICE_LINE_TOKENS, RUN_BUDGET_MS } from './core.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { instance as realInstance } from '../_shared/instance.ts';
import { placeholderWorld } from '../../../instances/divided-world/system/fixtures/index.ts';
import { placeholderMonitor } from '../../../instances/divided-world/system/fixtures/placeholder-monitor.ts';
import { AnswerRejected, CALL_ROOM_MS, LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';
import { tokenCounter } from '../../../engine/system/tokens.ts';
import { CHATTER_TOKENS } from '../../../engine/system/chatter.ts';
import { assertNeverAmplify, realStaff } from '../_shared/test-never-amplify.ts';
import type { ChatRequest, CompletionRequest, ModelResult, Models } from '../../../engine/system/model.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import { toldOf, withPictures } from '../_shared/pictured-test-kit.ts';

const base: Instance = placeholderWorld(realInstance);
const SLOT = '2026-11-07T10:00:00.000Z';
const MON = 'placeholder-monitor';
const GAMES = '11111111-1111-4111-8111-111111111111';
const B1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const B2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const P1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const P2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const T1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const WALUIGI = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };
const { perDay, perRun } = base.settings.owedLines;

const oldVoice: Instance = { ...base, system: { ...base.system, roster: base.system.roster.map((p) => (p.key === MON ? { ...placeholderMonitor, voice: 'oldVoice' as const } : p)) } };

const pend = (ban: string, post: string, staff = MON) => ({
  ban_act: ban, staff, banned_id: WALUIGI, banned: 'Waluigi', days: 3, rule: 'Rule 2: no double posting (moderate)', season: 4, post_act: post, thread: T1, board: GAMES, board_name: 'Games', board_premise: 'Talk about games, and only games.', owed_at: '2026-11-07T09:00:00.000Z',
});

interface World {
  enabled?: boolean; pending?: ReturnType<typeof pend>[]; today?: number; office?: string | null; body?: string;
  faces?: unknown; omitsJudged?: boolean; failRecord?: 'database' | 'transport'; posted?: Record<string, unknown>; failOn?: Record<string, 'always'>; failPostOn?: string;
}
function fakeDb(w: World = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const records: { cause_act: string; duty: string; staff: string; record: any }[] = [];
  const pending = w.pending ?? [pend(B1, P1)];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (w.failOn?.[fn]) throw new DatabaseError(`${fn}: the connection dropped`, '08006', 500);
      switch (fn) {
        case 'instance_settings': return { economy: base.settings.economy, systemEnabled: w.enabled ?? true } as T;
        case 'pending_ban_entries': return pending.slice(0, Number(args.most)) as T;
        case 'character_faces': return Object.fromEntries((args.ids as string[]).map((id) => [id, { name: 'Waluigi', pronouns: w.faces === undefined ? HE : w.faces }])) as T;
        case 'standing_order_line_calls_today': return (w.today ?? 0) as T;
        case 'mod_standing': return { office: w.office === undefined ? 'mod' : w.office, allowance: 1, order: null, beat: [{ id: GAMES, name: 'Games' }] } as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'staff_diary': case 'staff_loose_ends': return [] as T;
        case 'staff_memory_latest': case 'staff_day_last': case 'staff_memory_at': return null as T;
        case 'staff_notes_recent': case 'rules_in_force': return [] as T;
        case 'pool_read': {
          const v = pending.find((x) => x.post_act === (args.named as string[])[0])!;
          return { title: 'Best Mario game?', self: null, posts: [{ act: w.omitsJudged ? 'ffffffff-ffff-4fff-8fff-fffffffffff9' : v.post_act, seq: 1, at: '2026-11-04T09:00:00.000Z', author: 'bob', name: 'Bob', pronouns: null, body: w.body ?? 'Odyssey. Odyssey.', replyTo: null, quotes: [] }] } as T;
        }
        case 'post_ban_entry':
          if (w.failPostOn === args.ban) throw new DatabaseError('post_ban_entry failed', '08006', 500);
          return (w.posted ?? { posted: true, existing: false, post: 'p-' + args.ban }) as T;
        case 'record_staff_call':
          if (w.failRecord === 'transport') throw new TransportError('no answer');
          if (w.failRecord === 'database') throw new DatabaseError('record_staff_call failed', '08006', 500);
          records.push({ cause_act: String(args.cause_act), duty: String(args.duty), staff: String(args.staff), record: args.record }); return { recorded: true } as T;
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, calls, records, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args), count: (fn: string) => calls.filter((c) => c.fn === fn).length };
}
const result = <T,>(value: T): ModelResult<T> => ({ value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 });
function fakeModels(reply: (r: ChatRequest | CompletionRequest, n: number) => unknown = () => ({ line: 'Next time, {banned}, read the rules.' })) {
  const chats: ChatRequest[] = [];
  const completes: CompletionRequest[] = [];
  const models: Models = {
    async chat(r) { chats.push(r); const out = reply(r, chats.length); if (out instanceof Error) throw out; return result(out) as never; },
    async complete(r) { completes.push(r); const out = reply(r, completes.length); if (out instanceof Error) throw out; return result(out) as never; },
  };
  return { models, chats, completes };
}
const run = (d: ReturnType<typeof fakeDb>, m: { models: Models }, instance: Instance = base) => runBanEntries(d.db, m.models, instance, SLOT, () => Date.parse(SLOT));

test('a ban\'s entry call reads the thread and the ban\'s facts, and the line goes through post_ban_entry as the model\'s', async () => {
  const d = fakeDb();
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(d.of('pending_ban_entries')[0]!.most, perRun);
  assert.equal(m.chats.length, 1);
  assert.deepEqual([m.chats[0]!.duty, m.chats[0]!.tier, m.chats[0]!.staff, m.chats[0]!.maxTokens], ['banEntry', 'light', MON, CHATTER_TOKENS]);
  const message = m.chats[0]!.messages[0]!.content;
  assert.match(message, /Best Mario game\?/);
  assert.match(message, /Odyssey\. Odyssey\./, 'the post that tipped the bar, as judged');
  assert.match(message, /Waluigi/);
  assert.match(message, /3 days/);
  assert.match(message, /Rule 2: no double posting/);
  assert.match(message, /Season 4/);
  assert.deepEqual(d.of('pool_read')[0]!.named, [P1]);
  assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: 'Next time, {banned}, read the rules.', source: 'model' }]);
  assert.deepEqual(d.records, [{ cause_act: B1, duty: 'banEntry', staff: MON, record: { source: 'model', trims: [], calls: 1 } }]);
  assert.deepEqual(out.status === 'ok' && out.entries.map((e) => [e.ban, e.status, e.source]), [[B1, 'posted', 'model']]);
  assert.ok(d.calls.findIndex((c) => c.fn === 'record_staff_call') < d.calls.findIndex((c) => c.fn === 'post_ban_entry'), 'the billed call is recorded before the post');
});

test('over owedLines.perDay, counting the owed lines\' calls, no call is made and the stock is posted; the day counts this run\'s calls', async () => {
  const d = fakeDb({ today: perDay });
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(d.count('standing_order_line_calls_today'), 1);
  assert.equal(m.chats.length + m.completes.length, 0);
  assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: null, source: 'stock' }]);
  assert.equal(d.records.length, 0);
  assert.match(out.status === 'ok' ? out.entries[0]!.why! : '', /perDay/);
  const e = fakeDb({ today: perDay - 1, pending: [pend(B1, P1), pend(B2, P2)] });
  const n = fakeModels();
  await run(e, n);
  assert.equal(n.chats.length, 1);
  assert.deepEqual(e.of('post_ban_entry').map((a) => a.source), ['model', 'stock']);
});

test('a rejected, blank, failed or model-layer-rejected answer pays the stock and records the predicate', async () => {
  for (const reply of [() => ({ line: '   ' }), () => ({}), () => ({ line: 5 }), () => new AnswerRejected('not json', 'validJson'), () => new Error('provider said no')]) {
    const d = fakeDb();
    const m = fakeModels(reply);
    const out = await run(d, m);
    assert.equal(m.chats.length, 1);
    assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: null, source: 'stock' }]);
    assert.equal(d.records.length, 1);
    assert.deepEqual([d.records[0]!.record.source, d.records[0]!.record.calls], ['stock', 1]);
    assert.ok(d.records[0]!.record.why);
    assert.equal(out.status === 'ok' && out.entries[0]!.source, 'stock');
  }
  const d = fakeDb();
  await run(d, fakeModels(() => new AnswerRejected('not json', 'validJson')));
  assert.match(d.records[0]!.record.why, /^the answer was rejected: /);
});

test('a repaired line records its trims, beside the line that is posted', async () => {
  const d = fakeDb();
  await run(d, fakeModels(() => ({ line: 'Gone for {days}, {banned}.' })));
  assert.equal(d.of('post_ban_entry')[0]!.line, 'Gone for days, {banned}.');
  assert.deepEqual(d.records[0]!.record.trims.map((t: any) => t.predicate), ['tokens(banEntry)']);
});

test('a Mod not on the roster or no longer a Mod: the stock at once, no call', async () => {
  for (const w of [{ pending: [pend(B1, P1, 'nobody-at-all')] }, { office: null }] as World[]) {
    const d = fakeDb(w);
    const m = fakeModels();
    await run(d, m);
    assert.equal(m.chats.length, 0, JSON.stringify(w));
    assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: null, source: 'stock' }]);
    assert.equal(d.records.length, 0);
  }
});

test('with the System off nothing is done: no read, no call, no post', async () => {
  const d = fakeDb({ enabled: false });
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(out.status, 'off');
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('post_ban_entry'), 0);
  assert.equal(d.count('pending_ban_entries'), 0);
});

test('an old-voice Mod writes by completion, at the old voice\'s line bounds', async () => {
  const d = fakeDb();
  const m = fakeModels(() => ' Rules are rules, {banned}.');
  await run(d, m, oldVoice);
  assert.equal(m.chats.length, 0);
  assert.equal(m.completes.length, 1);
  const c = m.completes[0]!;
  assert.deepEqual([c.duty, c.staff, c.maxChars], ['banEntry', MON, 280]);
  assert.ok(c.maxTokens! <= OLD_VOICE_LINE_TOKENS && c.maxTokens! > 0);
  assert.match(c.prompt, /Odyssey\. Odyssey\./);
  assert.match(c.prompt, /Waluigi banned for 3 days/);
  assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: 'Rules are rules, {banned}.', source: 'model' }]);
});

test('a failed read pays the stock with the reason; a post the read does not hold too', async () => {
  const d = fakeDb({ failOn: { pool_read: 'always' } });
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(m.chats.length, 0);
  assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: null, source: 'stock' }]);
  assert.match(out.status === 'ok' ? out.entries[0]!.why! : '', /^the read failed: /);
  assert.deepEqual(out.status === 'ok' && out.entries[0]!.trims, []);
  // The read answers, but without the post that tipped the bar: the stock too, and no call is billed for a post the model did not see.
  const e = fakeDb({ omitsJudged: true });
  const n = fakeModels();
  const held = await run(e, n);
  assert.equal(n.chats.length, 0);
  assert.deepEqual(e.of('post_ban_entry'), [{ ban: B1, line: null, source: 'stock' }]);
  assert.equal(e.records.length, 0);
  assert.match(held.status === 'ok' ? held.entries[0]!.why! : '', /cannot be read/);
});

test('a ledger failure stops the run; a database error on one entry is recorded and the run goes on', async () => {
  await assert.rejects(run(fakeDb(), fakeModels(() => new LedgerWriteFailed('no ledger'))), LedgerWriteFailed);
  const d = fakeDb({ pending: [pend(B1, P1), pend(B2, P2)], failPostOn: B1 });
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(m.chats.length, 2);
  assert.deepEqual(out.status === 'ok' && out.entries.map((e) => e.status), ['failed', 'posted']);
});

test('a post_ban_entry that posts nothing is not a post: already there, or the instance gave no words', async () => {
  const there = await run(fakeDb({ posted: { posted: false, existing: true, post: 'p' } }), fakeModels());
  assert.equal(there.status === 'ok' && there.entries[0]!.status, 'existing');
  const noWords = await run(fakeDb({ posted: { posted: false, existing: false, error: 'no words' } }), fakeModels());
  assert.deepEqual(noWords.status === 'ok' && [noWords.entries[0]!.status, noWords.entries[0]!.why], ['none', 'no words']);
});

test('nothing pending reads nothing else', async () => {
  const d = fakeDb({ pending: [] });
  const out = await run(d, fakeModels());
  assert.equal(out.status === 'ok' && out.due, 0);
  assert.deepEqual(d.calls.map((c) => c.fn).filter((f) => f !== 'instance_settings'), ['pending_ban_entries']);
  assert.equal(d.count('standing_order_line_calls_today'), 0);
});

test('the prompt carries the board\'s premise and the banned character\'s own pronouns, read from character_faces', async () => {
  const d = fakeDb();
  const m = fakeModels();
  await run(d, m);
  const message = m.chats[0]!.messages[0]!.content;
  assert.match(message, /Talk about games, and only games\./);
  assert.match(message, /Waluigi \(he\/him\)/);
  assert.deepEqual(d.of('character_faces'), [{ ids: [WALUIGI] }]);
  const n = fakeModels();
  await run(fakeDb({ faces: null }), n);
  assert.match(n.chats[0]!.messages[0]!.content, /Waluigi \(it\/its\)/);
});

test('the run beside the filings: its own failure is answered as failed, but an error that stops the run is rethrown', async () => {
  const quiet = console.error;
  console.error = () => {};
  const after = (d: ReturnType<typeof fakeDb>, m: Models) => runBanEntriesAfterFilings(d.db, m, base, SLOT, () => Date.parse(SLOT));
  try {
    const soft = fakeDb({ failOn: { pending_ban_entries: 'always' } });
    assert.deepEqual(await after(soft, fakeModels().models), { status: 'failed' });
    await assert.rejects(after(fakeDb(), fakeModels(() => new LedgerWriteFailed('the ledger is down')).models), LedgerWriteFailed);
    const wire: Db = { async rpc<T>(fn: string): Promise<T> { if (fn === 'instance_settings') throw new TransportError('no answer'); throw new Error('x'); } };
    await assert.rejects(runBanEntriesAfterFilings(wire, fakeModels().models, base, SLOT, () => Date.parse(SLOT)), TransportError);
    assert.equal((await after(fakeDb(), fakeModels().models)).status, 'ok');
  } finally { console.error = quiet; }
});

test('a record_staff_call that fails with a database error leaves the entry owed and the run going; a transport failure stops the run', async () => {
  const d = fakeDb({ pending: [pend(B1, P1), pend(B2, P2)], failRecord: 'database' });
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(m.chats.length, 2, 'the run went on to the next entry');
  assert.deepEqual(out.status === 'ok' && out.entries.map((e) => [e.status, e.calls]), [['failed', 1], ['failed', 1]]);
  assert.equal(d.count('post_ban_entry'), 0, 'nothing is posted for a call that has no record: the entry stays owed');
  await assert.rejects(run(fakeDb({ failRecord: 'transport' }), fakeModels()), TransportError);
});

test('a post that fails after the recorded call still counts the call made', async () => {
  const d = fakeDb({ failPostOn: B1 });
  const out = await run(d, fakeModels());
  assert.deepEqual(out.status === 'ok' && out.entries.map((e) => [e.status, e.calls]), [['failed', 1]]);
  assert.equal(d.records.length, 1);
});

// ---- A play's ban: no post to read, and its poster may be the Boss ----

const DUEL = { card: 'Face Off', against: 'Birch', amount: -40, against_amount: 120, tied: false };
const played = (over: Record<string, unknown> = {}, staff = MON) => ({ ...pend(B1, P1, staff), rule: null, duel: { ...DUEL, ...over } }) as unknown as ReturnType<typeof pend>;

for (const office of ['boss', 'mod']) {
  test(`a play's ban whose poster is the ${office} is written from the match alone: no read, no rules, the sums on the banned character's side`, async () => {
    const d = fakeDb({ office, pending: [played()] });
    const m = fakeModels();
    const out = await run(d, m);
    assert.equal(m.chats.length, 1);
    assert.equal(d.count('pool_read'), 0);
    assert.equal(d.count('rules_in_force'), 0);
    const { system, messages } = m.chats[0]!;
    assert.ok(system.startsWith(base.system.offices[office as 'boss' | 'mod'].premise), system.slice(0, 80));
    assert.match(messages[0]!.content, /Waluigi settled at -0\.40 Aura against Birch's 1\.20, and so lost/);
    assert.match(messages[0]!.content, /3 days by the card "Face Off"/);
    assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: 'Next time, {banned}, read the rules.', source: 'model' }]);
    assert.equal(out.status === 'ok' && out.entries[0]!.status, 'posted');
  });
}

test('a tie is told as a tie', async () => {
  const d = fakeDb({ pending: [played({ amount: 100, against_amount: 100, tied: true })] });
  const m = fakeModels();
  await run(d, m);
  assert.match(m.chats[0]!.messages[0]!.content, /Waluigi tied Birch: both settled at 1\.00 Aura\. Both are banned\./);
});

test('an old-voice Boss writes a play\'s ban by completion, from the note and no thread', async () => {
  const d = fakeDb({ office: 'boss', pending: [played()] });
  const m = fakeModels(() => ' Gone.');
  await run(d, m, oldVoice);
  assert.equal(d.count('pool_read'), 0);
  assert.match(m.completes[0]!.prompt, /\[Moderator action: Waluigi banned for 3 days by the card "Face Off", against Birch\]\n[^\n]+:$/);
  assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: 'Gone.', source: 'model' }]);
});

test('a play\'s ban whose poster is off staff or off the roster, over the day\'s budget, failed or blank is posted from stock', async () => {
  const cases: [World, ((r: ChatRequest | CompletionRequest) => unknown)?][] = [
    [{ office: null, pending: [played()] }], [{ pending: [played({}, 'nobody-at-all')] }], [{ today: perDay, pending: [played()] }],
    [{ pending: [played()] }, () => new Error('no')], [{ pending: [played()] }, () => ({ line: ' ' })],
  ];
  for (const [w, reply] of cases) {
    const d = fakeDb(w);
    await run(d, fakeModels(reply));
    assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: null, source: 'stock' }], JSON.stringify(w));
    assert.equal(d.count('pool_read'), 0);
  }
});

test('a ladder ban whose Mod is now the Boss still gets stock', async () => {
  const d = fakeDb({ office: 'boss', pending: [{ ...pend(B1, P1), duel: null } as ReturnType<typeof pend>] });
  const m = fakeModels();
  await run(d, m);
  assert.equal(m.chats.length, 0);
  assert.deepEqual(d.of('post_ban_entry'), [{ ban: B1, line: null, source: 'stock' }]);
});

/** The fake database with some functions answered otherwise. */
const answering = (d: ReturnType<typeof fakeDb>, by: Record<string, () => unknown>): ReturnType<typeof fakeDb> => ({
  ...d, db: { rpc: async <T>(fn: string, args: Record<string, unknown>) => (by[fn] ? by[fn]!() as T : d.db.rpc<T>(fn, args)) },
});

test('a read that fails in transport stops the run, and is not paid from stock', async () => {
  const d = answering(fakeDb(), { pool_read: () => { throw new TransportError('no answer'); } });
  await assert.rejects(run(d, fakeModels()), TransportError);
  assert.equal(d.count('post_ban_entry'), 0);
});

test('two bans on one board look its rules up once', async () => {
  const d = fakeDb({ pending: [pend(B1, P1), pend(B2, P2)] });
  const m = fakeModels();
  await run(d, m);
  assert.equal(m.chats.length, 2);
  assert.equal(d.count('rules_in_force'), 1);
});

test('a board with no premise is named alone', async () => {
  const d = fakeDb({ pending: [{ ...pend(B1, P1), board_premise: null } as unknown as ReturnType<typeof pend>] });
  const m = fakeModels();
  await run(d, m);
  assert.match(m.chats[0]!.messages[0]!.content, /^The board: Games\. ?\n/);
});

test('a character the Mod remembers and no face is found for is "a character"', async () => {
  const d = answering(fakeDb(), {
    staff_memory_latest: () => ({ hobby: { name: 'Chess', since: '2026-10-01T00:00:00Z', from: 'a book' }, opinions: [{ character: WALUIGI, score: -3, note: 'Loud.' }], grudges: [], realWorld: [], marks: [] }),
    character_faces: () => ({}),
  });
  const m = fakeModels();
  await run(d, m);
  assert.match(m.chats[0]!.system, /a character[^\n]*Loud\./);
});

test('an old voice\'s document leaves room in the window for its line', async () => {
  const world: Instance = { ...oldVoice, settings: { ...oldVoice.settings, oldVoiceWindow: 400, oldVoicePromptFloor: 100 } };
  const m = fakeModels(() => ' Gone.');
  const post = (seq: number, act: string) => ({ act, seq, at: '2026-11-04T09:00:00.000Z', author: `bob-${seq}`, name: `Bob ${seq}`, pronouns: null, body: 'Odyssey is the best one there is. '.repeat(4), replyTo: null, quotes: [] });
  const posts = [...Array.from({ length: 12 }, (_, n) => post(n + 1, `ffffffff-ffff-4fff-8fff-ffffffffff${String(n + 10)}`)), post(13, P1)];
  await run(answering(fakeDb(), { pool_read: () => ({ title: 'Best Mario game?', self: null, posts }) }), m, world);
  const req = m.completes[0]!;
  assert.ok(tokenCounter(world.settings.oldVoiceTokenizer)(req.prompt) + req.maxTokens! <= 400, req.prompt);
});

test('a ban the run has no room to ask for stays owed, with no call and no stock posted (#2602)', async () => {
  const d = fakeDb({ pending: [pend(B1, P1), pend(B2, P2)] });
  let now = RUN_BUDGET_MS - CALL_ROOM_MS;
  const m = fakeModels(() => { now++; return { line: 'Read the rules.' }; });
  const out = await runBanEntriesAfterFilings(d.db, m.models, base, SLOT, () => now, 0);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.entries.map((b) => [b.ban, b.status, b.why, b.calls]), [[B1, 'posted', undefined, 1], [B2, 'waits', 'the run\'s time was spent', 0]]);
  assert.equal(m.chats.length, 1);
  assert.equal(d.count('post_ban_entry'), 1);
});

test('a call the model layer did not send leaves the ban owed: no stock posted, no record (#2602)', async () => {
  const d = fakeDb();
  const out = await run(d, fakeModels(() => new NotSent()));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.entries, [{ ban: B1, staff: MON, status: 'waits', why: 'the run\'s time was spent', trims: [], calls: 0 }]);
  assert.deepEqual([d.count('post_ban_entry'), d.records.length], [0, 0]);
});

test('never-amplify, the ban entry: the persona asked is told the never-amplify list', async () => {
  const d = fakeDb();
  const m = fakeModels();
  await run(d, m, realStaff());
  assertNeverAmplify(m.chats);
});

test('a ban entry\'s read and its Mod\'s diary tell descriptions', async () => {
  const d = fakeDb();
  const m = fakeModels();
  await run({ ...d, db: withPictures(d.db) }, m);
  const said = JSON.stringify(m.chats);
  assert.ok(said.includes(toldOf('pool_read')), said);
  assert.ok(said.includes(toldOf('staff_diary')), said);
});
