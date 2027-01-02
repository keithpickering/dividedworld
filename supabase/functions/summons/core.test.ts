import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POOL_DEADLINE_MS, runSummons } from './core.ts';
import { handle as deployed } from './handler.ts';
import { DatabaseError, TransportError } from '../_shared/rpc.ts';
import { AnswerRejected, CALL_ROOM_MS, LedgerWriteFailed, NotSent, OUT_OF_TIME, PromptTooLong, SchemaRefused } from '../_shared/models/index.ts';
import { VARS, fakeDeps, post, ran } from '../_shared/handler-test-kit.ts';
import { assertNeverAmplify, realStaff } from '../_shared/test-never-amplify.ts';
import type { CompletionRequest, Models } from '../../../engine/system/model.ts';
import { instance as shipped } from '../../../instances/divided-world/index.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import { dividedWorld, SLOT, CLERK, HYPE, BOSS_NAME, SIGH, GENERAL, T1, T2, T3, fakeDb, result, fakeModels, normal, min, at, R1, reply, turnModels, SIGH_NOW, SIGH_LATER, sizeOf, POLL, PLAY, ORIGIN, CLERK_NOW, ruling, SIZE, clerkSized, LONG, U_REPLY, U_OPENING, longWords, mineOf, WROTE, quoting, PICK_QUOTE, dropped, GONE, refusing, deadlock, SPRINGS, heard, type World } from '../_shared/pool-test-kit.ts';
import { toldOf, withPictures } from '../_shared/pictured-test-kit.ts';

const handle = ran(deployed);

// The clock is the slot's unless a test gives one: the fake's visits are on its day, and a turn past its visit's end is not asked.
const run = (d: ReturnType<typeof fakeDb>, m: { models: Models }, instance: Instance = dividedWorld, slot = SLOT, clock: () => number = () => Date.parse(slot)) => { d.state.now = Date.parse(slot); return runSummons(d.db, m.models, instance, slot, clock); };
const runSending = async (d: ReturnType<typeof fakeDb>, m: { models: Models }, send: (messages: readonly unknown[]) => Promise<unknown>, instance: Instance = dividedWorld) => runSummons(d.db, m.models, instance, SLOT, () => Date.parse(SLOT), Date.parse(SLOT), send);
const R2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const R3 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
const R4 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4';
const refusedAnswer = () => new AnswerRejected('the model refused', 'refusal');
/* ------------------------------------------------------------------------------------ a staff turn's ruling (staff requests, Task 4) ---- */
const OTHER = '22222222-2222-4222-8222-222222222222';
const BEAT = [{ id: GENERAL, name: 'general' }, { id: OTHER, name: 'other' }];
const HYPE_NOW = { staff: HYPE, start: min('17:30'), end: min('18:15') };
const moveThread = { kind: 'moveThread', params: { thread: T1, board: OTHER }, expires_in_hours: 0, why: 'They asked, and it fits.' };
const sizedTurn = () => fakeDb({ sessions: [CLERK_NOW], waiting: [{ staff: CLERK, thread: T1, replies: [reply(R1)] }] });
/** The instance with one persona's announcing voice set to a test one, or taken away. */
const announcingWorld = (key: string, announcing?: string): Instance => ({
  ...dividedWorld,
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => { const { announcing: _own, ...rest } = p; return p.key !== key ? p : announcing === undefined ? rest : { ...rest, announcing }; }) },
});
/* ---------------------------------------------------------------------------------------- staff quote (the staff quotes plan, Task 6) ---- */
const SAID = 'Pineapple on pizza is correct.';
const quoteTurn = (w: World = {}) => fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], bodies: { [R1]: SAID }, ...w });
const TURN_QUOTE = '[quote #3]pineapple on pizza is correct[/quote] It is not.';
const CLOSER = 'Never type [noparse][/quote][/noparse] in a secret plan.';
const threeSay = (bodies: [string, string, string], w: World = {}) => quoteTurn({ waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1), reply(R2), reply(R3)] }], bodies: { [R1]: bodies[0], [R2]: bodies[1], [R3]: bodies[2] }, reread: { [R3]: null }, ...w });
const oneTurnWaiting = () => fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T2, replies: [reply(R1)] }] });

test('a waiting reply is answered in the persona\'s next session and not out of session', async () => {
  const d = fakeDb({ sessions: [SIGH_LATER], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0, 'out of session it does not answer');
  assert.equal(d.count('write_staff_turn'), 0);
  assert.deepEqual(out.turns, []);
  const next = await run(d, m, dividedWorld, at('19:07'));
  assert.ok(next.status === 'ok');
  assert.deepEqual(next.turns.map((t) => [t.staff, t.status]), [[SIGH, 'taken']]);
  const wrote = d.of('write_staff_turn')[0]!;
  assert.equal(wrote.staff_key, SIGH);
  assert.equal(wrote.in_session, 1);
  assert.equal(wrote.in_thread, T1);
  assert.deepEqual(wrote.answers, [R1]);
  assert.equal(wrote.quoting, R1);
  assert.equal(wrote.body, `A turn from ${SIGH}.`);
  const call = m.chats[0]!;
  assert.equal(call.duty, 'conversation', 'a duty of its own, so the ledger prices the turns apart');
  assert.equal(call.tier, 'light');
  assert.equal(call.staff, SIGH);
  assert.ok(call.rules);
  assert.deepEqual(d.state.notes.map((n) => n.staff), [SIGH], 'the note, as a pick\'s');
  assert.equal(d.state.notes[0]!.post, d.state.turns[0]!.post);
  assert.equal(d.state.spends.length, 0, 'a turn is no pick: the pool\'s spends are unchanged');
  // The read asks only for the sessions open now, since the wait.
  assert.deepEqual(d.of('pool_waiting')[0]!.staff_keys, [SIGH]);
  assert.equal(d.of('pool_waiting')[0]!.since, new Date(Date.parse(at('19:07')) - 48 * 3_600_000).toISOString());
});

test('two waiting replies in a thread make one turn that answers both and quotes the newest', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '15:00'), reply(R2, '16:30')] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 1, 'one call');
  assert.equal(d.count('write_staff_turn'), 1);
  const wrote = d.of('write_staff_turn')[0]!;
  assert.deepEqual(wrote.answers, [R1, R2]);
  assert.equal(wrote.quoting, R2);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes('Reply bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2 says hello.') && message.includes('Reply bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1 says hello.'), 'the persona is shown both');
  assert.equal(message.split('\n').filter((l) => l.includes('(answering)')).length, 2, 'both are marked as the replies it answers');
  assert.ok(!message.includes('…'), 'no post is cut');
  // The next round finds both answered: no second turn.
  const again = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(again.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1);
});

test('a reply by a staff character makes no turn', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [{ ...reply(R1), staff: true }] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('write_staff_turn'), 0);
});

test('a turn is capped per thread, per session and by the last 24 hours\' characters', async () => {
  const threeThreads = [T1, T2, T3].map((thread, i) => ({ staff: SIGH, thread, heat: 3 - i, replies: [reply([R1, R2, R3][i]!)] }));
  // The hottest thread goes first, and each thread has one turn in a run.
  const all = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads });
  const out = await run(all, turnModels(), dividedWorld, at('17:37'));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.thread), [T1, T2, T3], 'by the crowd\'s reactions');
  // Per session: two turns left of the session's two.
  const session = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads, pool: { turns: { waitHours: 48, perThread: 2, perSession: 2 } } });
  const s = await run(session, turnModels());
  assert.ok(s.status === 'ok');
  assert.equal(s.turns.length, 2, 'the session\'s own cap');
  // Per thread: the thread already has its one turn in this session.
  const thread = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads, spentTurns: [{ staff: SIGH, session: 0, thread: T1 }], pool: { turns: { waitHours: 48, perThread: 1, perSession: 4 } } });
  const t = await run(thread, turnModels());
  assert.ok(t.status === 'ok');
  assert.deepEqual(t.turns.map((x) => x.thread), [T2, T3], 'the full thread waits');
  // The 24 hours: one character of the budget is left; a turn starts on it, overdraws, and no second turn starts.
  const perDay = dividedWorld.settings.pool.charsPerDay;
  const day = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads, charsToday: perDay - 1 });
  const dd = await run(day, turnModels());
  assert.ok(dd.status === 'ok');
  assert.equal(dd.turns.length, 1);
  assert.ok(dd.turns[0]!.chars! > 1, 'the turn is charged its prompt\'s size, which overdraws what was left');
  const spent = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads, charsToday: perDay });
  const none = turnModels();
  await run(spent, none);
  assert.equal(none.chats.length, 0, 'the ceiling is never passed');
});

test('a failed call leaves the replies waiting for a later run, and a rejected answer is the same', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const down = fakeModels(() => new Error('provider down'));
  const first = await run(d, down);
  assert.ok(first.status === 'ok');
  assert.deepEqual(first.turns.map((t) => t.status), ['failed']);
  assert.match(first.turns[0]!.why!, /provider down/);
  assert.equal(d.count('write_staff_turn'), 0);
  assert.equal(d.state.answered.size, 0);
  const rejected = fakeModels(() => ({ words: '   ' }));
  const second = await run(d, rejected, dividedWorld, at('17:52'));
  assert.ok(second.status === 'ok');
  assert.deepEqual(second.turns.map((t) => t.status), ['rejected']);
  assert.match(second.turns[0]!.why!, /nonEmpty/);
  assert.equal(d.state.answered.size, 0, 'still waiting');
  const ok = await run(d, turnModels(), dividedWorld, at('18:07'));
  assert.ok(ok.status === 'ok');
  assert.deepEqual(ok.turns.map((t) => t.status), ['taken']);
  assert.deepEqual(d.state.turns.map((t) => t.answers), [[R1]]);
});

test('a refusal of write_staff_turn skips the turn and says why, and nothing is spent', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], turnRefusal: 'that session is not open now' });
  const out = await run(d, turnModels());
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => [t.status, t.why]), [['skipped', 'that session is not open now']]);
  assert.equal(d.state.notes.length, 0, 'no note without a post');
});

test('a refused answer writes a paid attempt, and its reply is never called for again', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const refusing = fakeModels(() => refusedAnswer());
  const first = await run(d, refusing);
  assert.ok(first.status === 'ok');
  assert.deepEqual(first.turns.map((t) => t.status), ['rejected']);
  const sent = refusing.chats[0]!.system.length + refusing.chats[0]!.messages[0]!.content.length;
  assert.deepEqual(d.state.attempts, [{ staff: SIGH, session: 1, thread: T1, answers: [R1], outcome: 'refused', paid: true, chars: sent }], 'a paid attempt is charged the prompt it sent');
  const next = turnModels();
  const second = await run(d, next, dividedWorld, at('17:52'));
  assert.ok(second.status === 'ok');
  assert.equal(next.chats.length, 0, 'the refused reply is not offered again');
  assert.equal(d.count('write_staff_turn'), 0);
});

test('a reply whose answer is rejected twice is called for twice and no more', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const bad = fakeModels(() => ({ words: '   ' }));
  await run(d, bad);
  await run(d, bad, dividedWorld, at('17:52'));
  assert.equal(bad.chats.length, 2);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid]), [['rejected', true], ['rejected', true]]);
  await run(d, bad, dividedWorld, at('18:07'));
  assert.equal(bad.chats.length, 2, 'no third call');
  // A schema the provider refuses, and a prompt too long, are rejected and not paid.
  const e = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  await run(e, fakeModels(() => new SchemaRefused([{ path: '', predicate: 'keyword(maxItems)' }])));
  await run(e, fakeModels(() => new PromptTooLong(9, 3)), dividedWorld, at('17:52'));
  assert.deepEqual(e.state.attempts.map((a) => [a.outcome, a.paid]), [['rejected', false], ['rejected', false]]);
  // A request the provider turned away before answering (a 400 about the request itself) is rejected and was never answered: not paid.
  const f = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  await run(f, fakeModels(() => new AnswerRejected('the request is malformed', 'refused:400')));
  assert.deepEqual(f.state.attempts.map((a) => [a.outcome, a.paid]), [['rejected', false]]);
});

test('a transport failure writes an unpaid failed attempt and the reply is called for again', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const down = fakeModels(() => new Error('provider down'));
  await run(d, down);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid, a.answers]), [['failed', false, [R1]]]);
  const again = turnModels();
  const out = await run(d, again, dividedWorld, at('17:52'));
  assert.ok(out.status === 'ok');
  assert.equal(again.chats.length, 1, 'still waiting');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  // A write_staff_turn that fails with a database error after an answer is failed and paid; the reply still waits.
  const w = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], failOn: { write_staff_turn: 1 } });
  await run(w, turnModels());
  assert.deepEqual(w.state.attempts.map((a) => [a.outcome, a.paid]), [['failed', true]]);
});

test('a kayfabb.refusal from write_staff_turn writes no attempt', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], turnRefusal: 'that session is not open now' });
  // The visit closes while the call is out.
  let now = Date.parse(SLOT);
  const m = turnModels();
  const out = await run(d, { models: after(m, () => { now = d.state.sessions[0]!.endsAt; }) }, dividedWorld, SLOT, () => now);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['skipped']);
  assert.equal(d.count('record_turn_attempt'), 0);
});

test('a paid attempt is spent against the day\'s characters, so the next run has less left', async () => {
  const three = [T1, T2, T3].map((thread, i) => ({ staff: SIGH, thread, heat: 3 - i, replies: [reply([R1, R2, R3][i]!)] }));
  const spendOne = (paid: boolean) => ({ staff: SIGH, session: 1, thread: T1, answers: [R1], outcome: 'failed', paid, chars: 1000 });
  // 1,000 characters of the 24 hours left: a paid attempt of 1,000 takes them; an unpaid one takes none, and its turn starts (and overdraws).
  const lastRound = { sessions: [{ staff: SIGH, start: min('23:30'), end: min('23:59') }], waiting: three, charsToday: dividedWorld.settings.pool.charsPerDay - 1000 };
  const paidDb = fakeDb(lastRound);
  paidDb.state.attempts.push(spendOne(true));
  const unpaidDb = fakeDb(lastRound);
  unpaidDb.state.attempts.push(spendOne(false));
  const calledPaid = turnModels();
  const calledUnpaid = turnModels();
  await run(paidDb, calledPaid, dividedWorld, at('23:52'));
  await run(unpaidDb, calledUnpaid, dividedWorld, at('23:52'));
  assert.equal(calledPaid.chats.length, 0, 'a paid attempt of 1,000 spends the last 1,000');
  assert.equal(calledUnpaid.chats.length, 1, 'an unpaid attempt spends nothing: a turn starts, overdraws, and the run stops');
});

test('a refused answer whose attempt cannot be written still returns the turn\'s record', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], failOn: { record_turn_attempt: 'always' } });
  const out = await run(d, fakeModels(() => refusedAnswer()));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['rejected']);
  assert.match(out.turns[0]!.why!, /attempt not recorded/);
});

test('a crash between the call and write_staff_turn spends nothing and loses nothing; a lost answer finds the replies answered and writes no second turn', async () => {
  // The write is never repeated on a guess: a database error there is the turn's failure, and the replies wait.
  const crash = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], failOn: { write_staff_turn: 1 } });
  const out = await run(crash, turnModels());
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['failed']);
  assert.equal(crash.state.answered.size, 0);
  const later = await run(crash, turnModels(), dividedWorld, at('17:52'));
  assert.ok(later.status === 'ok');
  assert.equal(crash.state.turns.length, 1, 'answered in the next run');
  // The answer is lost after the commit: the run stops (a transport error stops a run), and the next one finds the reply answered.
  const lost = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], lostTurnAnswer: true });
  await assert.rejects(run(lost, turnModels()), /the answer was lost/);
  assert.equal(lost.state.turns.length, 1);
  const models = turnModels();
  const next = await run(lost, models, dividedWorld, at('17:52'));
  assert.ok(next.status === 'ok');
  assert.equal(lost.state.turns.length, 1, 'no second turn');
  assert.equal(models.chats.length, 0, 'and no call is paid for it');
});

test('a turn\'s prompt carries the talking points, the public record and the conversation view, and offers no card', async () => {
  const record = { moves: [{ act: 'm1', kind: 'rename', params: { name: 'Pineapple Court' }, state: 'landed', at: at('09:00'), why: null }], rules: [{ board: GENERAL, number: 1, predicate: 'noCaps', param: null, band: 'minor' }], order: 'Keep the peace.' };
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '15:00'), reply(R2, '16:30')] }], points: { [SIGH]: 'Needle the Clerk about the forms.' }, record });
  const m = turnModels();
  await run(d, m);
  const call = m.chats[0]!;
  assert.ok(call.system.includes(`It is ${BOSS_NAME}'s, not yours.`) && /The Boss's word to you, from the staff meeting of \d{1,2} \w{3} \(today\)\./.test(call.system), 'a turn names the Boss over its word');
  assert.ok(call.system.includes('Needle the Clerk about the forms.'));
  assert.ok(call.system.includes('Pineapple Court') && call.system.includes('noCaps') && call.system.includes('Keep the peace.'), 'the public record');
  assert.ok(call.system.includes('You are back in a thread because people have answered you or called for you there.'), 'a tag brings a persona back too');
  assert.ok(call.system.includes('people have answered you or called for you in this thread'));
  assert.ok(/no card is on offer/i.test(call.system));
  assert.ok(!('card' in (call.schema as any).properties), 'a turn offers no card');
  const message = call.messages[0]!.content;
  assert.ok(message.includes('My earlier words.'), 'the conversation view');
  assert.ok(message.includes('Thread: "Thread 0"') && message.includes('(you)'), 'the thread, with the persona\'s own post marked');
  assert.equal(message.split('\n').filter((l) => l.includes('(answering)')).length, 2, 'the two replies it answers are marked');
  assert.deepEqual(d.of('pool_record')[0], { in_thread: T1, staff_key: SIGH });
  assert.equal(d.of('staff_points_latest')[0]!.staff_key, SIGH);
  assert.equal(typeof d.of('staff_points_latest')[0]!.at, 'string', 'and with the run\'s own clock');
  const read = d.of('pool_read')[0]!;
  assert.equal(read.staff_key, SIGH);
  assert.equal(read.in_thread, T1);
  assert.deepEqual(read.named, [R1, R2], 'the replies it answers are named');
  assert.equal(d.count('pool_thread') + d.count('pool_conversation'), 0, 'and nothing else reads the thread');
});

test('an old-voice persona\'s turn is a raw completion over the conversation view, a ledger row of its own duty', async () => {
  const old = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } } as Instance;
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels(normal, 'I disagree entirely');
  const out = await run(d, m, old);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0);
  assert.equal(m.completions.length, 1);
  assert.equal(m.completions[0]!.duty, 'conversation');
  assert.ok(m.completions[0]!.prompt.includes('My earlier words.') && m.completions[0]!.prompt.includes('Reply bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'));
  assert.equal(d.of('write_staff_turn')[0]!.body, 'I disagree entirely');
});

test('a turn answers every waiting reply, including one to an older post of its own that the conversation view does not hold, and quotes the newest', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [{ ...reply(R1, '15:00'), old: true }, reply(R2, '16:00'), { ...reply(R3, '16:30'), old: true }] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  const wrote = d.of('write_staff_turn')[0]!;
  assert.deepEqual(wrote.answers, [R1, R2, R3]);
  assert.equal(wrote.quoting, R3, 'the newest, though the view does not hold it');
  const message = m.chats[0]!.messages[0]!.content;
  for (const r of [R1, R2, R3]) assert.ok(message.includes(`Reply ${r} says hello.`), `${r} is shown`);
  assert.equal(message.split('\n').filter((l) => l.includes('(answering)')).length, 3, 'each marked');
  // Nothing is skipped run after run: the next run finds all three answered.
  await run(d, m, dividedWorld, at('17:52'));
  assert.equal(d.count('write_staff_turn'), 1);
});

test('a turn reads the thread, its own posts and every reply it answers in one pool_read call', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [{ ...reply(R1, '15:00'), old: true }, reply(R2, '16:00'), { ...reply(R3, '16:30'), old: true }, { ...reply(R4, '16:40'), old: true }] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.equal(d.count('pool_read'), 1, 'one call for the whole read');
  assert.deepEqual([...d.of('pool_read')[0]!.named].sort(), [R1, R2, R3, R4].sort());
  assert.equal(d.of('pool_read')[0]!.window, 60);
  assert.deepEqual(d.of('write_staff_turn')[0]!.answers, [R1, R2, R3, R4]);
});

test('a turn whose waiting reply is 20,000 characters reads it whole and is charged its prompt\'s size', async () => {
  const long = `${'The pineapple question deserves a long answer. '.repeat(500)}END`.slice(0, 20_000);
  assert.equal(long.length, 20_000);
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], bodies: { [R1]: long } });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes(long), 'the reply is in the prompt, whole');
  assert.ok(!message.includes('…'), 'no post is cut');
  const wrote = d.of('write_staff_turn')[0]!;
  assert.equal(wrote.in_chars, sizeOf(m.chats[0]!), 'the turn is charged the prompt it sent');
  assert.ok((wrote.in_chars as number) > 20_000);
  assert.equal(out.turns[0]!.chars, wrote.in_chars);
  assert.equal(await d.db.rpc('turn_chars_since', { since: at('00:00') }), wrote.in_chars, 'and the day carries it');
});

test('two waiting replies over readMost: the turn names only the newest, and the older stays waiting for a later turn', async () => {
  const d = fakeDb({ pool: { readMost: 1_000 }, sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '15:00'), reply(R2, '16:30')] }], bodies: { [R1]: 'a'.repeat(700), [R2]: 'b'.repeat(700) } });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.of('write_staff_turn')[0]!.answers, [R2], 'only the newest is answered');
  assert.equal(d.of('write_staff_turn')[0]!.quoting, R2);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes('b'.repeat(700)) && !message.includes('a'.repeat(700)), 'the older is not shown, and not cut to fit');
  assert.deepEqual([...d.state.answered], [R2], 'the older reply is not marked answered');
  const next = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(next.status === 'ok');
  assert.deepEqual(d.of('write_staff_turn')[1]!.answers, [R1], 'a later turn answers it');
});

test('a run with 5,000 characters left takes one 12,000-character turn and no more', async () => {
  const three = [T1, T2, T3].map((thread, i) => ({ staff: SIGH, thread, heat: 3 - i, replies: [reply([R1, R2, R3][i]!)] }));
  const bodies = { [R1]: 'x'.repeat(12_000), [R2]: 'y'.repeat(12_000), [R3]: 'z'.repeat(12_000) };
  const d = fakeDb({ sessions: [{ staff: SIGH, start: min('23:30'), end: min('23:59') }], waiting: three, bodies, charsToday: dividedWorld.settings.pool.charsPerDay - 5_000 });
  const m = turnModels();
  const out = await run(d, m, dividedWorld, at('23:52'));
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 1, 'one turn starts on 5,000 characters, though it overdraws them');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.ok(out.turns[0]!.chars! > 12_000, 'the turn is charged the whole 12,000-character reply it read');
  assert.equal(d.count('write_staff_turn'), 1, 'and no second turn starts');
});

test('an old-voice turn whose scrub paid one ask and then failed on transport is charged the paid ask, not 0', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, scrubWords: ['badword'], roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels(normal);
  m.models.complete = async (r) => { m.completions.push(r); if (m.completions.length === 2) throw new Error('transport down'); return result('you absolute badword'); };
  const out = await run(d, m, old);
  assert.ok(out.status === 'ok');
  assert.equal(m.completions.length, 2);
  assert.deepEqual(out.turns.map((t) => t.status), ['failed']);
  assert.equal(d.state.attempts[0]!.chars, m.completions[0]!.prompt.length, 'the ask that was answered is charged; the one that never was is not');
  assert.equal(d.state.attempts[0]!.paid, true, 'and the attempt is paid');
});

test('an old-voice turn whose scrub paid one ask and then had a second never answered is paid and charged the first ask', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, scrubWords: ['badword'], roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels(normal);
  m.models.complete = async (r) => { m.completions.push(r); if (m.completions.length === 2) throw new AnswerRejected('the server refused', 'refused:400'); return result('you absolute badword'); };
  const out = await run(d, m, old);
  assert.ok(out.status === 'ok');
  assert.equal(m.completions.length, 2);
  assert.deepEqual(out.turns.map((t) => t.status), ['rejected']);
  assert.equal(d.state.attempts[0]!.chars, m.completions[0]!.prompt.length);
  assert.equal(d.state.attempts[0]!.paid, true, 'the first ask was answered, so the attempt is paid');
});

test('a write_staff_turn refusal after a paid call charges the pacer its characters, though nothing is written', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], turnRefusal: 'that session is not open now' });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['skipped']);
  assert.equal(out.turns[0]!.chars, m.chats[0]!.system.length + m.chats[0]!.messages[0]!.content.length);
});

test('a call that was not paid is recorded as spending no characters', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  await run(d, fakeModels(() => new Error('provider down')));
  await run(d, fakeModels(() => new PromptTooLong(9, 3)), dividedWorld, at('17:52'));
  assert.deepEqual(d.state.attempts.map((a) => [a.paid, a.chars]), [[false, 0], [false, 0]]);
  assert.equal(await d.db.rpc('turn_chars_since', { since: at('00:00') }), 0);
});

test('a turn reading a post with a poll, two plays, reactions and an origin is sent each rendered line, and is charged their size', async () => {
  const reactions = { [dividedWorld.reactions[0]!.key]: 3 };
  const extras = { post: { poll: POLL, plays: [PLAY('play-1'), PLAY('play-2')], reactions }, origin: ORIGIN };
  const waiting = [{ staff: SIGH, thread: T1, replies: [reply(R1)] }];
  const bare = turnModels();
  const bareOut = await run(fakeDb({ sessions: [SIGH_NOW], waiting }), bare);
  assert.ok(bareOut.status === 'ok');
  const d = fakeDb({ sessions: [SIGH_NOW], waiting, extras });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes('[poll on this post] "Best kart?" (pick one)'), 'the poll');
  assert.equal(message.split('was played on this post').length - 1, 2, 'both plays');
  assert.ok(message.includes(`[Reactions: ${dividedWorld.reactions[0]!.emoji} 3]`), 'the reactions');
  assert.ok(message.includes('(This thread was spun '), 'the origin line');
  assert.ok(message.includes('The origin words.'), 'the origin block');
  const wrote = d.of('write_staff_turn')[0]!;
  assert.equal(wrote.in_chars, sizeOf(m.chats[0]!), 'charged the prompt it sent');
  assert.ok((wrote.in_chars as number) > sizeOf(bare.chats[0]!) + 200, 'the extras\' rendered size is in the charge');
});

test('a Mod\'s turn that grants a thread move hands the ruling to write_staff_turn, which writes it with the post', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 2, beat: BEAT } });
  const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1);
  assert.equal(d.count('rule_request'), 0, 'no separate write of the ruling: it travels with the post');
  const asked = d.of('write_staff_turn')[0]!.in_ruling;
  assert.deepEqual([asked.reply, asked.ruling], [R1, 'fulfill']);
  assert.equal((asked.move as any).kind, 'moveThread');
  assert.equal('place' in (asked.move as object), false, 'a move that lands on the staff board sends no place key');
  assert.ok(!('weekly_moves' in asked), 'a Mod passes no phase numbers');
  assert.equal(d.state.requests[0]!.turn, d.state.turns[0]!.post, 'the ruling is tied to the turn\'s post');
  assert.deepEqual(d.state.requests.map((x) => [x.ruling, x.move]), [['fulfill', { queued: true, structural: false }]]);
  assert.ok(m.chats[0]!.system.includes('rule on it in "request"') && (m.chats[0]!.schema as any).properties.request, 'the prompt and the schema offer the ruling');
  const t = out.turns[0]!;
  assert.equal(t.status, 'taken');
  assert.deepEqual([t.ruling?.reply, t.ruling?.ruling, t.ruling?.written?.move, t.ruling?.recorded], [R1, 'fulfill', { queued: true, structural: false }, true]);
  assert.equal(d.state.callRecords.length, 1);
  assert.deepEqual([d.state.callRecords[0]!.duty, d.state.callRecords[0]!.cause_act, d.state.callRecords[0]!.record.ruling], ['ruling', t.post, 'fulfill']);
});

test('a turn that grants a thread move names no thread, in either office: the prompt asks for none, and the thread it answers in is the one queued', async () => {
  const unnamed = { ...moveThread, params: { board: OTHER } };
  for (const [staff, w] of [[SIGH, { sessions: [SIGH_NOW], standing: { allowance: 2, beat: BEAT } }], [HYPE, { sessions: [HYPE_NOW], bank: 2, boards: { [OTHER]: 'other', [GENERAL]: 'general' } }]] as const) {
    const d = fakeDb({ ...w, sessions: [...w.sessions], waiting: [{ staff, thread: T1, replies: [reply(R1)] }] } as World);
    const m = ruling({ reply: R1, ruling: 'fulfill', move: unnamed });
    const out = await run(d, m);
    assert.ok(out.status === 'ok');
    const asked = d.of('write_staff_turn')[0]!.in_ruling;
    assert.deepEqual([asked.ruling, (asked.move as any)?.params], ['fulfill', { thread: T1, board: OTHER }], staff);
    assert.deepEqual(d.state.requests.map((x) => [x.ruling, x.move]), [['fulfill', { queued: true, structural: false }]], staff);
    assert.deepEqual(d.state.callRecords[0]!.record.trims, [], staff);
    const { system, schema } = m.chats[0]!;
    assert.equal('thread' in (schema as any).properties.request.properties.move.properties.params.properties, false, staff);
    assert.ok(!system.includes('this thread\'s id'), staff);
    assert.ok(system.includes(`other (${OTHER})`), `${staff} is shown the id of the board it moves the thread to`);
  }
});

test('a Mod\'s turn grants a group move of a group the instance confers, and keeps it as the ruling', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [{ ...reply(R1), author: R4 }] }], standing: { allowance: 2, beat: BEAT }, conferred: [{ key: 'trial', name: 'On Trial', tone: 'punishment' }] });
  const conferral = { kind: 'conferGroup', params: { character: `Player ${R4}`, group: 'trial', board: GENERAL }, expires_in_hours: 48, why: 'Needs a cooling off.' };
  const out = await run(d, ruling({ reply: R1, ruling: 'fulfill', move: conferral }));
  assert.ok(out.status === 'ok');
  const asked = d.of('write_staff_turn')[0]!.in_ruling;
  assert.deepEqual([asked.ruling, (asked.move as any)?.kind, (asked.move as any)?.params.group], ['fulfill', 'conferGroup', 'trial']);
});

test('a Boss\'s turn that grants renameBoard queues it structural, with the phase\'s numbers for its bank', async () => {
  const d = fakeDb({ sessions: [HYPE_NOW], waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }], bank: 2 });
  const rename = { kind: 'renameBoard', params: { board: GENERAL, name: 'The Lounge', premise: 'Where people lounge.', description: 'Sit down.' }, expires_in_hours: 0, why: 'A fair ask.' };
  const m = ruling({ reply: R1, ruling: 'fulfill', move: rename });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('rule_request'), 0);
  const asked = d.of('write_staff_turn')[0]!.in_ruling;
  assert.equal(typeof asked.weekly_moves, 'number');
  assert.equal(typeof asked.bank_cap, 'number');
  assert.equal((asked.move as any).kind, 'renameBoard');
  assert.deepEqual(d.state.requests.map((x) => x.move), [{ queued: true, structural: true }]);
  assert.ok(m.chats[0]!.system.includes('Your bank holds 2 moves now'), 'the prompt says the bank');
  assert.equal(d.of('bank_now')[0]!.staff, HYPE);
});

/** The instance with a Boss whose arc holds kinds back, as the first Boss of an instance may. */
const { arc, miniArcs, aftermath, holdsBack } = shipped.system.roster.find((p) => p.key === shipped.system.firstBoss)!;
const holding: Instance = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === HYPE ? { ...p, arc, miniArcs, aftermath, holdsBack } : p)) } };
const askedBoss = { sessions: [HYPE_NOW], waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }], bank: 2, boards: { [GENERAL]: 'general', [OTHER]: 'other' } };
const offeredKinds = (m: { chats: readonly any[] }): string[] => m.chats[0]!.schema.properties.request.properties.move.properties.kind.enum;

test('a Boss that holds a kind back is offered every other in its turn, and is not told that one is held; a yes to it all the same moves nothing', async () => {
  const d = fakeDb({ ...askedBoss, heldBack: ['moveThread', 'awardTrophy'] });
  const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
  const out = await run(d, m, holding);
  assert.ok(out.status === 'ok');
  assert.deepEqual([...offeredKinds(m)].sort(), ['createBoard', 'mergeBoard', 'renameBoard']);
  const { system } = m.chats[0]!;
  assert.ok(!system.includes('moveThread') && !/held back|holds? back|picking-apart/.test(system), system);
  assert.ok(system.includes('- reject: refuse it. Give no move. A request that would need any other kind of move is refused, and not passed on: say no in your own words, and promise nothing for later.'), system);
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling.move, null);
  assert.ok(d.state.callRecords[0]!.record.trims.some((t: any) => t.path === 'request.move.kind' && t.predicate === 'heldBack'), JSON.stringify(d.state.callRecords[0]!.record.trims));
});

test('once nothing is held the same turn may grant the kind, and what is held is read once for the run', async () => {
  const d = fakeDb({ ...askedBoss, waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }, { staff: HYPE, thread: T2, replies: [reply(R2)] }], heldBack: [] });
  const m = ruling({ reply: R1, ruling: 'reject' });
  assert.equal((await run(d, m, holding)).status, 'ok');
  assert.ok(offeredKinds(m).includes('moveThread') && m.chats[0]!.system.includes('- reject: refuse it. Give no move.\n'));
  assert.equal(d.count('write_staff_turn'), 2);
  assert.deepEqual(d.of('held_back_kinds'), [{ in_staff: HYPE, in_season: 7 }], 'once, for the Boss, in the season that is open');
});

test('a grant that spends the bank has the bank read again and not what is held: a request unlocks no kind', async () => {
  const d = fakeDb({ ...askedBoss, waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }, { staff: HYPE, thread: T2, replies: [reply(R2)] }], heldBack: ['mergeBoard'] });
  const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
  assert.equal((await run(d, m, holding)).status, 'ok');
  assert.deepEqual([d.count('write_staff_turn'), d.count('bank_now'), d.count('held_back_kinds')], [2, 2, 1]);
  assert.ok(m.chats.every((c: any) => !c.system.includes('mergeBoard')), 'the second turn is held to what the first read');
});

test('a turn that cannot be told what the Boss holds back is offered no ruling and posts all the same', async () => {
  for (const heldBack of [undefined, null]) {
    const d = fakeDb({ ...askedBoss, heldBack });
    const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
    const out = await run(d, m, holding);
    assert.ok(out.status === 'ok');
    assert.equal(d.count('write_staff_turn'), 1);
    assert.ok(!('request' in (m.chats[0]!.schema as any).properties), String(heldBack));
    assert.match(out.turns[0]!.rulingUnoffered!, heldBack === null ? /^the run has no season$/ : /held_back_kinds/);
  }
});

test('only a Boss whose persona holds a kind back has what is held read: not a Mod, nor a Boss that holds none', async () => {
  const mod = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT } });
  const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
  await run(mod, m, holding);
  assert.deepEqual([mod.count('held_back_kinds'), mod.state.requests.map((x) => x.ruling), offeredKinds(m).includes('moveThread')], [0, ['fulfill'], true], 'a Mod moves threads as before');
  const boss = fakeDb(askedBoss);
  const b = ruling({ reply: R1, ruling: 'reject' });
  await run(boss, b);
  assert.deepEqual([boss.count('held_back_kinds'), offeredKinds(b).includes('moveThread')], [0, true]);
});

test('a member\'s turn given a request block writes none, and the trim says it was not asked', async () => {
  const d = fakeDb({ sessions: [CLERK_NOW], waiting: [{ staff: CLERK, thread: T1, replies: [reply(R1)] }] });
  const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1, 'the post is written');
  assert.equal(d.count('rule_request'), 0);
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling, undefined, 'no ruling travels with a member\'s post');
  assert.equal(d.count('record_staff_call'), 0);
  assert.ok(!('request' in (m.chats[0]!.schema as any).properties) && !m.chats[0]!.system.includes('rule on it'), 'a member is offered no ruling');
  assert.ok(out.turns[0]!.trims.some((t) => t.path === 'request' && t.predicate === 'notAsked'));
  assert.equal(out.turns[0]!.ruling, undefined);
});

test('a fulfill the guard refuses is written as a confer, and the record names why', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, moveRefused: 'the thread is already there' });
  const out = await run(d, ruling({ reply: R1, ruling: 'fulfill', move: moveThread }));
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.state.requests.map((x) => x.ruling), ['confer']);
  const t = out.turns[0]!;
  assert.equal(t.status, 'taken');
  assert.deepEqual([t.ruling?.written?.asked, t.ruling?.written?.reason], ['fulfill', 'the thread is already there']);
  assert.deepEqual([d.state.callRecords[0]!.record.written.asked, d.state.callRecords[0]!.record.written.reason], ['fulfill', 'the thread is already there']);
});

test('a ruling the repair cannot keep passes up as a confer and names every trim on the record', async () => {
  // No allowance: the fulfill cannot be made, so the request is passed on (fulfillToConfer), and the post is still written.
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 0, beat: BEAT } });
  const out = await run(d, ruling({ reply: R1, ruling: 'fulfill', move: moveThread }));
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.state.requests.map((x) => x.ruling), ['confer']);
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling.move, null);
  const trims = d.state.callRecords[0]!.record.trims as { path: string; predicate: string }[];
  assert.ok(trims.some((t) => t.predicate === 'fulfillToConfer') && trims.some((t) => t.predicate === 'allowance'), JSON.stringify(trims));
});

test('a ruling names its post and its character as the prompt shows them, and the ids are what is written', async () => {
  const replies = [{ ...reply(R1), author: R4 }, reply(R2, '16:30')];
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies }], standing: { allowance: 2, beat: BEAT }, conferred: [{ key: 'trial', name: 'On Trial', tone: 'punishment' }] });
  const m = fakeModels(({ system, messages: [{ content }] }: any) => {
    const [, name, number] = /^(Player [0-9a-f-]+)[^\n]* \[post #(\d+)\][^\n]*\(answering\)/m.exec(content)!;
    const [, board] = /general \(([0-9a-f-]{36})\)/.exec(system)!;
    return { words: 'Decided.', request: { reply: `#${number}`, ruling: 'fulfill', move: { kind: 'conferGroup', params: { character: name, group: 'trial', board }, expires_in_hours: 48, why: 'Needs a cooling off.' } } };
  });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual((m.chats[0]!.schema as any).properties.request.properties.move.properties.params.properties.group, { type: 'string', enum: ['trial'] }, 'the group can be answered');
  const asked = d.of('write_staff_turn')[0]!.in_ruling;
  assert.deepEqual([asked?.reply, asked?.ruling, (asked?.move as any)?.params], [R1, 'fulfill', { character: R4, group: 'trial', board: GENERAL }], JSON.stringify(out.turns[0]!.trims));
});

test('either office\'s turn may rule only on the numbers it answers, and may give a board by the name it is listed by', async () => {
  for (const [staff, w] of [[SIGH, { sessions: [SIGH_NOW], standing: { allowance: 2, beat: BEAT } }], [HYPE, { sessions: [HYPE_NOW], bank: 2, boards: { [OTHER]: 'other', [GENERAL]: 'general' } }]] as const) {
    const d = fakeDb({ ...w, sessions: [...w.sessions], waiting: [{ staff, thread: T1, replies: [reply(R1), reply(R2, '16:30')] }] } as World);
    const m = fakeModels(({ schema }: any) => ({ words: 'Moved.', request: { reply: schema.properties.request.properties.reply.enum?.[0], ruling: 'fulfill', move: { ...moveThread, params: { board: 'other' } } } }));
    assert.equal((await run(d, m)).status, 'ok');
    const marked = [...m.chats[0]!.messages[0]!.content.matchAll(/\[post #(\d+)\][^\n]*\(answering\)/g)].map((x) => x[1]);
    assert.deepEqual((m.chats[0]!.schema as any).properties.request.properties.reply.enum, marked, staff);
    assert.equal((m.chats[0]!.schema as any).properties.request.properties.move.properties.kind.enum.includes('createBoard'), staff === HYPE, `${staff}: only the Boss may answer with a new board`);
    const asked = d.of('write_staff_turn')[0]!.in_ruling;
    assert.deepEqual([asked?.reply, asked?.ruling, (asked?.move as any)?.params], [R1, 'fulfill', { thread: T1, board: OTHER }], staff);
  }
});

test('a Mod who speaks in the old voice is offered no ruling, and its standing is not read for one', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 2, beat: BEAT } });
  const out = await run(d, fakeModels(normal, 'I disagree entirely'), old);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('mod_standing'), 0);
  assert.equal(out.turns[0]!.ruling, undefined);
});

test('a ruling on a reply the turn did not answer is dropped, writes no request and the record says so', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1), reply(R2, '16:30')] }] });
  const out = await run(d, ruling({ reply: R4, ruling: 'reject' }));
  assert.ok(out.status === 'ok');
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling, undefined, 'a dropped ruling travels with nothing');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.equal(d.state.callRecords.length, 1);
  assert.equal(d.state.callRecords[0]!.record.dropped, 'the ruling could not be repaired');
  assert.ok((d.state.callRecords[0]!.record.trims as { predicate: string }[]).some((t) => t.predicate === 'answering'));
});

test('a turn that is retried writes one post and one request', async () => {
  // The first write fails (a database error, nothing written, the ruling with it): the reply waits, the next run writes the turn and its one request.
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, failOn: { write_staff_turn: 1 } });
  const m = ruling({ reply: R1, ruling: 'reject' });
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  assert.equal(first.turns[0]!.status, 'failed');
  assert.equal(d.state.requests.length, 0, 'no post, so no ruling');
  const again = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(again.status === 'ok');
  assert.equal(again.turns[0]!.status, 'taken');
  assert.equal(d.count('rule_request'), 0);
  assert.equal(d.state.requests.length, 1);
  // The same turn written again (the replies are answered) is refused whole, and writes neither a second post nor a second request.
  await assert.rejects(() => d.db.rpc('write_staff_turn', { staff_key: SIGH, in_session: 1, in_thread: T1, quoting: R1, answers: [R1], body: 'Again.', in_chars: 0, in_ruling: { reply: R1, ruling: 'confer', move: null } }), DatabaseError);
  assert.equal(d.state.requests.length, 1);
  assert.equal(d.state.turns.length, 1);
});

test('a turn whose answer is lost after the post and its ruling were written keeps the ruling, and the next run writes neither again (Review focus 3)', async () => {
  // The ruling is in the post's transaction, so there is no window between the two: the run dies on the lost answer with both written, and the next run finds the reply answered.
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, lostTurnAnswer: true });
  const m = ruling({ reply: R1, ruling: 'reject' });
  await assert.rejects(() => run(d, m), TransportError);
  assert.equal(d.state.turns.length, 1, 'the post was written');
  assert.deepEqual(d.state.requests.map((x) => [x.request, x.ruling, x.turn]), [[R1, 'reject', d.state.turns[0]!.post]], 'and its ruling with it');
  const again = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(again.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1, 'the reply is answered, so no second turn is written');
  assert.equal(d.state.requests.length, 1);
});

test('a database refusal of the ruling never takes the post back: the reason is on the turn\'s record and the run goes on', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, ruleRefusal: '22023' });
  const out = await run(d, ruling({ reply: R1, ruling: 'fulfill', move: moveThread }));
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.equal(d.state.turns.length, 1, 'the post stands');
  assert.equal(d.state.requests.length, 0);
  assert.equal(d.count('record_turn_attempt'), 0, 'the turn is not failed');
  assert.equal(d.count('rule_request'), 0);
  assert.ok(out.turns[0]!.ruling?.refused?.startsWith('22023: '), 'the turn says why, with the refusal\'s code');
  assert.ok(String(d.state.callRecords[0]!.record.refused).startsWith('22023: '), 'the call record says why');
  assert.equal(d.state.callRecords[0]!.record.ruling, 'fulfill');
});

test('a transport failure of the turn that carries a ruling stops the run as any other does, and commits nothing', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], ruleTransport: true });
  await assert.rejects(() => run(d, ruling({ reply: R1, ruling: 'reject' })), TransportError);
  assert.equal(d.state.turns.length, 0, 'the post and its ruling are one transaction');
  assert.equal(d.state.requests.length, 0);
});

test('a Boss\'s turn whose season is not a number is offered no ruling, and the post is written; the turn says why', async () => {
  // phaseAt throws a plain Error for a season that is not finite: that costs the turn its ruling only, never the run.
  const d = fakeDb({ sessions: [HYPE_NOW], waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }], bank: 2, season: { startsAt: Number.NaN, endsAt: Date.parse('2026-12-30T00:00:00Z') } });
  const m = ruling({ reply: R1, ruling: 'reject' });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.equal(d.state.turns.length, 1, 'the post stands');
  assert.ok(!('request' in (m.chats[0]!.schema as any).properties) && !m.chats[0]!.system.includes('rule on it'), 'no ruling is offered');
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling, undefined);
  assert.ok(out.turns[0]!.rulingUnoffered?.includes('finite'), String(out.turns[0]!.rulingUnoffered));
});

test('a persona\'s standing, groups and bank are read once per run; a turn that spent a move makes the next one read again', async () => {
  const waiting = (staff: string) => [{ staff, thread: T1, replies: [reply(R1)] }, { staff, thread: T2, replies: [reply(R2)] }];
  // A ruling that queues nothing leaves what was read standing: two turns, one read of each.
  const quiet = fakeDb({ sessions: [SIGH_NOW], waiting: waiting(SIGH), standing: { allowance: 2, beat: BEAT } });
  await run(quiet, ruling({ reply: R1, ruling: 'reject' }));
  assert.equal(quiet.count('write_staff_turn'), 2, 'two turns of one persona');
  assert.deepEqual([quiet.count('mod_standing'), quiet.count('mod_group_context'), quiet.count('thread_place')], [1, 1, 2], 'the persona is read once, the thread each turn');
  // A turn that queued a move spent allowance: the next turn's offer is read again and says one is left.
  const spent = fakeDb({ sessions: [SIGH_NOW], waiting: waiting(SIGH), standing: { allowance: 2, beat: BEAT } });
  let n = 0;
  const m = fakeModels((r) => ({ words: `Decided, said ${r.staff}.`, request: n++ === 0 ? { reply: R1, ruling: 'fulfill', move: moveThread } : { reply: R2, ruling: 'reject' } }));
  await run(spent, m);
  assert.deepEqual([spent.count('mod_standing'), spent.count('mod_group_context')], [2, 2], 'read again after a spent move');
  const offers = m.chats.map((c) => c.system);
  assert.notEqual(offers[0], offers[1], 'the second offer is not the first');
  // The Boss's bank likewise.
  const boss = fakeDb({ sessions: [HYPE_NOW], waiting: waiting(HYPE), bank: 2 });
  await run(boss, ruling({ reply: R1, ruling: 'reject' }));
  assert.equal(boss.count('bank_now'), 1, 'the bank is read once');
  const bossSpent = fakeDb({ sessions: [HYPE_NOW], waiting: waiting(HYPE), bank: 2 });
  let k = 0;
  await run(bossSpent, fakeModels(() => ({ words: 'Ok.', request: k++ === 0 ? { reply: R1, ruling: 'fulfill', move: moveThread } : { reply: R2, ruling: 'reject' } })));
  assert.equal(bossSpent.count('bank_now'), 2, 'the bank is read again after a spent move');
});

test('a Mod who no longer holds the office is offered no ruling, and the turn says why', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 2, beat: BEAT } });
  const orig = d.db.rpc.bind(d.db);
  (d.db as any).rpc = async (name: string, args: any) => (name === 'mod_standing' ? { office: 'member' } : orig(name, args));
  const out = await run(d, ruling({ reply: R1, ruling: 'reject' }));
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.ok(out.turns[0]!.rulingUnoffered?.includes('Mod office'), 'the record says why');
});

test('a ruling whose call record could not be written is warned about, and the post and ruling stand', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 2, beat: BEAT }, recordRefusal: true });
  const warned: string[] = [];
  const was = console.warn;
  console.warn = (...a: unknown[]) => { warned.push(a.join(' ')); };
  let out;
  try { out = await run(d, ruling({ reply: R1, ruling: 'reject' })); } finally { console.warn = was; }
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.ruling?.recorded, false);
  assert.ok(warned.some((w) => w.includes('call record') && w.includes(SIGH)), warned.join('|'));
});

test('a Boss\'s turn in a run with no season is offered no ruling', async () => {
  const d = fakeDb({ sessions: [HYPE_NOW], waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }], bank: 2, season: null });
  const m = ruling({ reply: R1, ruling: 'reject' });
  const out = await run(d, m);
  assert.equal(out.status, 'no season');
  assert.equal(m.chats.length, 0, 'nothing is offered, nothing is asked');
  assert.equal(d.count('write_staff_turn'), 0);
});

test('a turn\'s prompt carries the persona\'s size and the room\'s line for the reply', async () => {
  const m = longWords();
  await run(sizedTurn(), m, clerkSized(SIZE));
  const system = mineOf(m)[0]!.system;
  assert.ok(system.includes(U_REPLY), system);
  assert.ok(system.includes('A short post gets a short answer.'));
  assert.ok(!system.includes(U_OPENING));
});

test('a turn\'s long answer is cut at a sentence to the persona\'s most', async () => {
  const d = sizedTurn();
  await run(d, longWords(), clerkSized(SIZE));
  const body = String(d.of('write_staff_turn')[0]!.body);
  assert.ok(body.length <= 300 && body.length >= 60, String(body.length));
  assert.ok(body.endsWith('.'));
  assert.ok(LONG.startsWith(body));
});

test('a turn whose answer is within the persona\'s most is written whole', async () => {
  const d = sizedTurn();
  await run(d, longWords(), clerkSized({ usual: 'a line or two', most: 2_000 }));
  assert.equal(d.of('write_staff_turn')[0]!.body, LONG);
});

for (const [office, staff, session] of [['Mod', SIGH, SIGH_NOW], ['Boss', HYPE, HYPE_NOW]] as const) {
  test(`a ${office}'s turn that may rule sends its persona's announcing voice, and none for a persona with none`, async () => {
    for (const [world, holds] of [[announcingWorld(staff, 'Shout it from the roof.'), true], [announcingWorld(staff), false]] as const) {
      const d = fakeDb({ sessions: [session], waiting: [{ staff, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, bank: 2 });
      const m = ruling({ reply: R1, ruling: 'reject' });
      const out = await run(d, m, world);
      assert.ok(out.status === 'ok');
      assert.ok(m.chats[0]!.system.includes('rule on it in "request"'), 'the turn may rule');
      assert.equal(m.chats[0]!.system.includes('Announcing your own acts. Shout it from the roof. This is only'), holds);
      assert.equal(m.chats[0]!.system.includes('Announcing your own acts.'), holds);
    }
  });
}

test('an old voice\'s turn whose first answer was scrubbed and whose second was not sent is still charged the first (#2610)', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const world: Instance = { ...dividedWorld, system: { ...dividedWorld.system, scrubWords: ['badword'], roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  let asked = 0;
  let size = 0;
  const models = { chat: async () => { throw new Error('no chat'); }, complete: async (r: CompletionRequest) => { if (++asked > 1) throw new NotSent(); size = r.prompt.length; return { value: 'a badword', usage: {}, provider: 'p', model: 'm', trims: [], retries: 0, costMicrodollars: 0 }; } } as unknown as Models;
  const out = await runSummons(d.db, models, world, SLOT, () => Date.parse(SLOT)) as any;
  assert.deepEqual(out.turns.map((x: any) => [x.status, x.chars]), [['failed', size]]);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid, a.chars]), [['failed', true, size]]);
});

test('never-amplify, chatter turn: the persona asked is told the never-amplify list', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = turnModels();
  await run(d, m, realStaff());
  assertNeverAmplify(m.chats.filter((c) => c.duty === 'conversation'));
});

test('a turn\'s marker is written as a real quote, after one more read of the thread that names the quoted post', async () => {
  const d = quoteTurn();
  const out = await run(d, quoting(TURN_QUOTE));
  assert.ok(out.status === 'ok');
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`);
  assert.equal(d.count('pool_read'), 2);
  assert.deepEqual(d.of('pool_read')[1], { in_thread: T1, staff_key: SIGH, named: [R1], window: 60 });
  assert.deepEqual(out.turns[0]!.trims, []);
});

test('a dropped quote goes whole where its words show a closer, tags and all', async () => {
  const marker = '[quote #3]Never type quote in a secret plan[/quote] My answer.';
  const kept = quoteTurn({ bodies: { [R1]: CLOSER } });
  await run(kept, quoting(marker));
  assert.match(kept.state.turns[0]!.body, /^\[quote=.*\[noparse\].*\[\/quote\]\nMy answer\.$/, 'the quote holds a closer shown as text');
  for (const w of [{ reread: { [R1]: null } }, { rereadFails: 'database' as const }]) {
    const d = quoteTurn({ bodies: { [R1]: CLOSER }, ...w });
    await run(d, quoting(marker));
    assert.equal(d.state.turns[0]!.body, 'My answer.');
  }
  const r = refusing(quoteTurn({ bodies: { [R1]: CLOSER } }), 'write_staff_turn', deadlock);
  await run(r.d, quoting(marker));
  assert.equal(r.tried[1], 'My answer.');
});

test('a passage two posts hold is given to neither when another quote goes stale', async () => {
  const d = threeSay(['I like ham. Cheese is fine.', 'Cheese is fine.', 'Gone soon words.']);
  await run(d, quoting('[quote #3]I like ham[/quote]\nOk.\n[quote #9]Cheese is fine[/quote]\nNo.\n[quote #5]Gone soon words[/quote]\nBye.'));
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]I like ham[/quote]\nOk.\n\nNo.\n\nBye.`);
});

test('words left inside a marker are kept where the quoted post goes stale', async () => {
  const d = quoteTurn({ reread: { [R1]: { body: 'I take it all back.' } } });
  const out = await run(d, quoting(`Right.\n[quote #3]${SAID}\nMy point.[/quote]`));
  assert.equal(d.state.turns[0]!.body, 'Right.\n\nMy point.');
  assert.ok(out.status === 'ok');
  assert.ok(dropped(out.turns[0]!.trims).includes('quoteStale'));
});

test('the second read has no ceiling: a quoted post edited to be very long keeps its quote', async () => {
  const d = quoteTurn({ reread: { [R1]: { body: `${SAID} ${'And ham. '.repeat(20_000)}` } } });
  await run(d, quoting(TURN_QUOTE));
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`);
});

test('a stale quote is never moved to a post that was not read again', async () => {
  const d = threeSay(['Nothing here.', 'Gone soon words, I say too.', 'Gone soon words.']);
  await run(d, quoting('[quote #5]Gone soon words[/quote]\nBye.'));
  assert.equal(d.state.turns[0]!.body, 'Bye.');
});

test('an answer whose closer stands after it keeps its words when the quoted post is gone', async () => {
  const d = quoteTurn({ reread: { [R1]: null } });
  const out = await run(d, quoting(`[quote #3]${SAID}\nIt is not.[/quote]`));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.equal(d.state.turns[0]!.body, 'It is not.');
});

test('a quoted post edited with its words still there keeps its quote', async () => {
  const d = quoteTurn({ reread: { [R1]: { body: `${SAID} Edited: and ham.` } } });
  await run(d, quoting(TURN_QUOTE));
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`);
});

test('an answer with no marker reads the thread once', async () => {
  const d = quoteTurn();
  await run(d, turnModels());
  assert.equal(d.count('pool_read'), 1);
});

test('a turn that sprang nothing sends nothing', async () => {
  const sent: unknown[] = [];
  await runSending(quoteTurn(), turnModels(), async (messages) => { sent.push(messages); });
  assert.deepEqual(sent, []);
});

test('a broadcast that fails loses nothing, and one that hangs holds up no write but is waited for before the run ends', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const d = quoteTurn({ springs: SPRINGS });
  const out = await runSending(d, turnModels(), async () => { throw new Error('realtime is down'); });
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.equal(d.count('write_staff_turn'), 1);
  assert.deepEqual(warned.mock.calls.map((c) => c.arguments), [['summons broadcast threw', 'realtime is down']]);
  const e = quoteTurn({ springs: SPRINGS });
  let release!: () => void;
  let ended = false;
  const running = runSending(e, turnModels(), () => new Promise<void>((resolve) => { release = resolve; })).then(() => { ended = true; });
  for (let i = 0; i < 200 && e.state.notes.length === 0; i++) await new Promise((r) => setImmediate(r));
  assert.equal(e.state.notes.length, 1, 'the note is written while the broadcast still waits');
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  assert.equal(ended, false, 'the run waits for it');
  release();
  await running;
});

test('the handler sends what sprang through the broadcaster, with the secret key', async () => {
  const d = quoteTurn({ springs: SPRINGS });
  // The handler's clock is the real one, so the visit is one that is still open by it.
  d.state.sessions[0]!.endsAt = Date.parse('2099-01-01T00:00:00Z');
  const built: unknown[] = [];
  const sent: unknown[] = [];
  const f = fakeDeps((fn, args) => d.db.rpc(fn, args), {
    models: (() => turnModels().models) as never,
    broadcaster: ((o: unknown) => { built.push(o); return { send: async (m: unknown) => { sent.push(m); return true; }, deliver: async () => 'sent' }; }) as never,
  });
  const res = await handle(post({ slot: SLOT }), f.deps, () => dividedWorld);
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  assert.equal((built[0] as { url: string }).url, VARS['SUPABASE_URL']);
  assert.equal((built[0] as { key: string }).key, VARS['SUPABASE_SECRET_KEY']);
});

for (const [what, turn, , instance] of GONE) {
  test(`a turn quoting a post ${what} is written with its words and no quote`, async (t) => {
    const warned = t.mock.method(console, 'warn', () => {});
    const d = quoteTurn(turn);
    const out = await run(d, quoting(TURN_QUOTE), instance);
    assert.ok(out.status === 'ok');
    assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
    assert.equal(d.state.turns[0]!.body, 'It is not.');
    assert.deepEqual(dropped(out.turns[0]!.trims), [turn.rereadFails ? 'quoteRead' : 'quoteFound']);
    assert.equal(warned.mock.calls.filter((c) => String(c.arguments[0]).startsWith(`the quoted posts of ${T1} could not be read again: `)).length, turn.rereadFails ? 1 : 0);
  });
}

for (const [what, make, marker, write, act] of [['turn', quoteTurn, TURN_QUOTE, 'write_staff_turn', `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`]] as const) {
  const statusOf = (out: Awaited<ReturnType<typeof run>>) => { assert.ok(out.status === 'ok'); return out.turns[0]!; };
  test(`a ${what} whose quote's locks deadlock is written again with its words and no quote`, async () => {
    const r = refusing(make(), write, deadlock);
    const record = statusOf(await run(r.d, quoting(marker)));
    assert.deepEqual(r.tried, [act, 'It is not.']);
    assert.equal(record.status, 'taken');
    assert.deepEqual(record.trims, [{ path: 'words', predicate: 'quoteDeadlock', before: 1, after: 0 }]);
  });
  test(`a ${what}'s write is not made twice for any other error, for one that holds no quote, or where an earlier try may have been written`, async () => {
    const other = refusing(make(), write, () => new DatabaseError('no such column', '42703', 400));
    assert.equal(statusOf(await run(other.d, quoting(marker))).status, 'failed');
    assert.equal(other.tried.length, 1);
    const bare = refusing(make(), write, deadlock, true);
    assert.equal(statusOf(await run(bare.d, quoting('It is not.'))).status, 'failed');
    assert.equal(bare.tried.length, 1);
    const maybe = refusing(make(), write, () => Object.assign(deadlock(), { mayHaveRunBefore: true }));
    assert.equal(statusOf(await run(maybe.d, quoting(marker))).status, 'failed');
    assert.equal(maybe.tried.length, 1);
  });
}

test('a turn that sprang cards is heard live: its post, then each spring and what it struck (#2759)', async () => {
  for (const make of [quoteTurn]) {
    const d = make({ springs: SPRINGS });
    const sent: unknown[] = [];
    const out = await runSending(d, turnModels(), async (messages) => { sent.push(messages); });
    assert.ok(out.status === 'ok');
    assert.deepEqual(sent, [heard(d.state.acts[0]!.id)]);
  }
});

test('a misquoted passage is written as its words and no quote, with no second read', async () => {
  const d = quoteTurn();
  await run(d, quoting('[quote #3]nobody ever said this[/quote] It is not.'));
  assert.equal(d.state.turns[0]!.body, 'It is not.');
  assert.equal(d.count('pool_read'), 1);
});

test('no quote is written where none is offered: the old voice', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => ({ ...p, voice: 'oldVoice' as const })) } };
  const d = quoteTurn();
  await run(d, fakeModels(normal, PICK_QUOTE.replace('#1', '#3')), old);
  assert.equal(d.state.turns[0]!.body, 'It is not.');
  assert.equal(d.count('pool_read'), 1);
});

test('a persona with no length keeps the engine\'s line and writes a long reply whole, in a turn', async () => {
  const t = sizedTurn();
  const mt = longWords();
  await run(t, mt, clerkSized(undefined));
  assert.ok(mineOf(mt)[0]!.system.includes('at most'), 'the engine\'s own line');
  assert.ok(!mineOf(mt)[0]!.system.includes('You usually write'));
  assert.equal(t.of('write_staff_turn')[0]!.body, LONG);
});

test('an old voice\'s turn is charged the prompt actually sent', async () => {
  const withWords = (scrubWords: string[]): Instance => ({ ...dividedWorld, system: { ...dividedWorld.system, scrubWords, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } });
  // A turn on the old voice is charged its prompt too.
  const turn = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m3 = fakeModels(normal, 'I disagree entirely');
  await run(turn, m3, withWords([]));
  assert.equal(turn.of('write_staff_turn')[0]!.in_chars, m3.completions[0]!.prompt.length);
});

test('a run begins no turn without room for a call, and reads nothing for it (#2610)', async () => {
  const limit = POOL_DEADLINE_MS - CALL_ROOM_MS;
  for (const [spent, begins] of [[limit, true], [limit + 1, false]] as const) {
    const d = oneTurnWaiting();
    d.state.now = Date.parse(SLOT);
    const m = turnModels();
    const out = (await runSummons(d.db, m.models, dividedWorld, SLOT, () => 1_000 + spent, 1_000)) as any;
    if (begins) { assert.equal(m.chats.length, 1); continue; }
    assert.equal(m.chats.length, 0);
    assert.deepEqual(out.turns.map((x: any) => [x.status, x.why]), [['skipped', OUT_OF_TIME]]);
    assert.ok(!d.calls.some((c) => [...WROTE, 'pool_read'].includes(c.fn)));
  }
});

test('a call the model layer would not send leaves its turn as it was, and counts no attempt (#2610)', async () => {
  const d = oneTurnWaiting();
  const out = await run(d, fakeModels(() => { throw new NotSent(); })) as any;
  assert.deepEqual(out.turns.map((x: any) => [x.status, x.why]), [['skipped', OUT_OF_TIME]]);
  assert.ok(!d.calls.some((c) => WROTE.includes(c.fn)));
});

/* ---------------------------------------------------------------------------------------- the minute's run (the summoned staff plan, Task 2) ---- */

const waitingAt = (when: string, staff = SIGH) => ({ staff, thread: T1, replies: [reply(R1, when)] });
const clockAt = (hhmm: string) => () => Date.parse(at(hhmm));
const paced = (pace: { least: number; most: number }): Instance => ({ ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, pace } : p)) } });

test('a summons not yet due asks no model, and is answered once its pace has passed', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('17:37')] });
  const m = turnModels();
  const early = await run(d, m);
  assert.deepEqual(early, { status: 'ok', turns: [] });
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('pool_read'), 0);
  await run(d, m, dividedWorld, at('17:41'));
  assert.equal(m.chats.length, 1);
});

test('a persona\'s own pace is used, and one with none takes one to four minutes', async () => {
  const slow = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('17:31')] });
  const m = turnModels();
  await run(slow, m, paced({ least: 10, most: 10 }));
  assert.equal(m.chats.length, 0, 'six minutes on, its ten have not passed');
  await run(slow, m, paced({ least: 10, most: 10 }), at('17:41'));
  assert.equal(m.chats.length, 1);
  // The default: four minutes at most, so five minutes on it is due, and before its first it is not.
  const plain = turnModels();
  await run(fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('17:32')] }), plain);
  assert.equal(plain.chats.length, 1);
  const soon = turnModels();
  await run(fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('17:37')] }), soon);
  assert.equal(soon.chats.length, 0);
});

test('a transport failure\'s thread waits five minutes', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')] });
  await run(d, fakeModels(() => new Error('provider down')));
  const m = turnModels();
  await run(d, m, dividedWorld, at('17:41'));
  assert.equal(m.chats.length, 0, 'four minutes on it still waits');
  await run(d, m, dividedWorld, at('17:42'));
  assert.equal(m.chats.length, 1);
});

test('a run whose worker died wrote nothing, and the next run answers once', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')] });
  const rpc = d.db.rpc.bind(d.db);
  const dies = { ...d, db: { ...d.db, rpc: async (fn: string, args: Record<string, unknown>) => { if (fn === 'write_staff_turn' || fn === 'record_turn_attempt') throw new TransportError('the worker was ended'); return rpc(fn, args); } } } as typeof d;
  await assert.rejects(run(dies, turnModels()), TransportError);
  assert.deepEqual(d.state.attempts, []);
  const m = turnModels();
  await run(d, m, dividedWorld, at('17:38'));
  await run(d, m, dividedWorld, at('17:39'));
  assert.equal(m.chats.length, 1);
  assert.equal(d.state.turns.length, 1);
});

test('a post the database could not be reached for stops the run, having recorded the paid call as failed, so the next minute does not pay again', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')] });
  const rpc = d.db.rpc.bind(d.db);
  const lost = { ...d, db: { ...d.db, rpc: async (fn: string, args: Record<string, unknown>) => { if (fn === 'write_staff_turn') throw new TransportError('no answer'); return rpc(fn, args); } } } as typeof d;
  await assert.rejects(run(lost, turnModels()), /no answer/);
  assert.deepEqual(d.state.attempts.map((x) => [x.outcome, x.paid]), [['failed', true]]);
  assert.ok(d.state.attempts[0]!.chars! > 0);
  const m = turnModels();
  await run(d, m, dividedWorld, at('17:38'));
  assert.equal(m.chats.length, 0);
});

test('a run stopped before its call, or after its post was written, records no failed attempt', async () => {
  for (const [stop, sent] of [['pool_read', 0], ['write_staff_note', 1]] as const) {
    const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')] });
    const rpc = d.db.rpc.bind(d.db);
    const stopped = { ...d, db: { ...d.db, rpc: async (fn: string, args: Record<string, unknown>) => { if (fn === stop) throw new TransportError('no answer'); return rpc(fn, args); } } } as typeof d;
    const m = turnModels();
    await assert.rejects(run(stopped, m), /no answer/, stop);
    assert.equal(m.chats.length, sent, stop);
    assert.equal(d.count('record_turn_attempt'), 0, stop);
  }
});

test('a paid answer the database refuses is recorded as rejected, so two end the wait', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], turnRefusal: 'a reply is too long' });
  const m = turnModels();
  for (const hhmm of ['17:37', '17:38', '17:39']) {
    const out = await run(d, m, dividedWorld, at(hhmm), clockAt(hhmm));
    assert.ok(out.status === 'ok');
    assert.deepEqual(out.turns.map((t) => [t.status, t.why]), hhmm === '17:39' ? [] : [['skipped', 'a reply is too long']]);
  }
  assert.equal(m.chats.length, 2);
  const sent = m.chats[0]!.system.length + m.chats[0]!.messages[0]!.content.length;
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid, a.chars]), [['rejected', true, sent], ['rejected', true, d.state.attempts[1]!.chars]]);
});

test('a refused answer is recorded no attempt once the visit has closed by the run\'s clock', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], turnRefusal: 'that session is not open now' });
  // The visit closes while the call is out.
  let now = Date.parse(at('17:37'));
  const out = await run(d, { models: after(turnModels(), () => { now = Date.parse(at('18:15')); }) }, dividedWorld, at('17:37'), () => now);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['skipped']);
  assert.ok(out.turns[0]!.chars! > 0, 'the pacer is charged all the same');
  assert.equal(d.count('record_turn_attempt'), 0);
});

test('a refused answer whose attempt the database refuses too is skipped with the write\'s reason, and charged', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], turnRefusal: 'a reply is answered once', attemptRefused: true });
  const out = await run(d, turnModels(), dividedWorld, at('17:37'), clockAt('17:37'));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => [t.status, t.why]), [['skipped', 'a reply is answered once']]);
  assert.ok(out.turns[0]!.chars! > 0);
  assert.equal(d.count('record_turn_attempt'), 1);
});

test('a refused answer\'s attempt lost on the way stops the run and is not recorded a second time', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], turnRefusal: 'a reply is too long' });
  const rpc = d.db.rpc.bind(d.db);
  let sent = 0;
  const lost = { ...d, db: { ...d.db, rpc: async (fn: string, args: Record<string, unknown>) => { if (fn === 'record_turn_attempt') { sent += 1; throw new TransportError('no answer'); } return rpc(fn, args); } } } as typeof d;
  await assert.rejects(run(lost, turnModels(), dividedWorld, at('17:37'), clockAt('17:37')), /no answer/);
  assert.equal(sent, 1);
});

test('an unwritten ledger stops the run, having recorded the call as failed so the next minute does not pay again', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')] });
  const m = fakeModels(() => new LedgerWriteFailed('the ledger is down'));
  await assert.rejects(run(d, m), /the ledger is down/);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid]), [['failed', true]]);
  assert.ok(d.state.attempts[0]!.chars! > 0);
  const next = turnModels();
  await run(d, next, dividedWorld, at('17:38'));
  assert.equal(next.chats.length, 0);
  // Where the attempt cannot be written either, the ledger's error is the one thrown.
  const down = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], failOn: { record_turn_attempt: 'always' } });
  await assert.rejects(run(down, fakeModels(() => new LedgerWriteFailed('the ledger is down'))), /the ledger is down/);
});

test('the characters are counted over the 24 hours before the run, and with none left nothing is asked or read', async () => {
  const most = dividedWorld.settings.pool.charsPerDay;
  const spent = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], spentAt: [{ at: '2026-11-03T17:38:00.000Z', chars: most }] });
  const none = turnModels();
  assert.deepEqual(await run(spent, none), { status: 'ok', turns: [] });
  assert.equal(none.chats.length, 0);
  assert.deepEqual(spent.of('turn_chars_since'), [{ since: '2026-11-03T17:37:00.000Z' }]);
  assert.equal(spent.count('pool_waiting'), 0);
  const older = turnModels();
  await run(fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], spentAt: [{ at: '2026-11-03T17:36:00.000Z', chars: most }] }), older);
  assert.equal(older.chats.length, 1, 'spending a day old no longer counts');
});

test('nobody online reads nothing else; no season and The System off write nothing', async () => {
  const offline = fakeDb({ waiting: [waitingAt('16:00')] });
  assert.deepEqual(await run(offline, turnModels()), { status: 'ok', turns: [] });
  assert.deepEqual(offline.calls.map((c) => c.fn), ['instance_settings', 'sessions_awake']);
  const unseasoned = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')], season: null });
  assert.deepEqual(await run(unseasoned, turnModels()), { status: 'no season' });
  assert.equal(unseasoned.count('pool_waiting'), 0);
  const off = fakeDb({ enabled: false, sessions: [SIGH_NOW], waiting: [waitingAt('16:00')] });
  assert.deepEqual(await run(off, turnModels()), { status: 'off' });
  assert.deepEqual(off.calls.map((c) => c.fn), ['instance_settings']);
});

test('a persona with no posting office is skipped with no call', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [waitingAt('16:00')] });
  const rpc = d.db.rpc.bind(d.db);
  const benched = { ...d, db: { ...d.db, rpc: async (fn: string, args: Record<string, unknown>) => {
    const out = await rpc(fn, args) as any;
    return fn === 'pool_context' ? { ...out, offices: { ...out.offices, [SIGH]: 'waiting' } } : out;
  } } } as typeof d;
  const m = turnModels();
  const out = await run(benched, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => [t.status, t.why]), [['skipped', 'the persona holds no posting office']]);
  assert.equal(m.chats.length, 0);
});

test('a slot that is not a time is thrown', async () => {
  await assert.rejects(runSummons(fakeDb().db, turnModels().models, dividedWorld, 'soon'), /slot is not a time/);
});

/* ------------------------------------------------------------------------------------ overtime and the last word (the summoned staff plan, Task 3) ---- */
const VISIT_LAST = 'this is your last post before you go';
const THREAD_LAST = 'This is your last post in this thread for now';
const ENDED = 'the visit ends before a call could finish';
const twoThreads = (w: World = {}) => fakeDb({ sessions: [SIGH_NOW], waiting: [T1, T2].map((thread, i) => ({ staff: SIGH, thread, heat: 2 - i, replies: [reply([R1, R2][i]!)] })), ...w });
/** The models of `turnModels`, running `then` once a call has been answered. */
const after = (m: ReturnType<typeof turnModels>, then: () => void): Models => ({ ...m.models, chat: async (r: Parameters<Models['chat']>[0]) => { const out = await m.models.chat(r); then(); return out; } }) as Models;
/** A run of the slot's minute in which the visit ends `left` milliseconds after the clock. */
async function ending(left: number) {
  const d = oneTurnWaiting();
  d.state.sessions[0]!.endsAt = Date.parse(SLOT) + left;
  const m = turnModels();
  const out = (await run(d, m)) as any;
  return { d, m, out };
}

test('a turn whose visit has ended by the time it would be asked is skipped, and another persona\'s turn still runs', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW, CLERK_NOW], waiting: [{ staff: SIGH, thread: T1, heat: 3, replies: [reply(R1)] }, { staff: SIGH, thread: T2, heat: 2, replies: [reply(R2)] }, { staff: CLERK, thread: T3, heat: 1, replies: [reply(R3)] }] });
  d.state.sessions[0]!.endsAt = Date.parse(SLOT) + 2 * CALL_ROOM_MS;
  let now = Date.parse(SLOT);
  const m = turnModels();
  const out = (await run(d, { models: after(m, () => { now = Math.max(now, d.state.sessions[0]!.endsAt); }) }, dividedWorld, SLOT, () => now)) as any;
  assert.deepEqual(out.turns.map((t: any) => [t.staff, t.thread, t.status, t.why]), [[SIGH, T1, 'taken', undefined], [SIGH, T2, 'skipped', ENDED], [CLERK, T3, 'taken', undefined]]);
  assert.deepEqual(m.chats.map((c) => c.staff), [SIGH, CLERK]);
  assert.equal(d.count('record_turn_attempt'), 0);
  assert.equal(out.turns[1].chars, undefined, 'nothing is charged');
});

test('a turn with less than a call\'s room left in its visit is not asked; one with exactly the room is', async () => {
  const short = await ending(CALL_ROOM_MS - 1);
  assert.deepEqual(short.out.turns.map((t: any) => [t.status, t.why]), [['skipped', ENDED]]);
  assert.equal(short.m.chats.length, 0);
  assert.ok(!short.d.calls.some((c) => [...WROTE, 'pool_read'].includes(c.fn)));
  const exact = await ending(CALL_ROOM_MS);
  assert.deepEqual(exact.out.turns.map((t: any) => t.status), ['taken']);
});

test('a turn in a visit\'s overtime is asked: the end that is read is the extended one', async () => {
  const d = oneTurnWaiting();
  const slot = new Date(Date.parse(SLOT) + 40 * 60_000).toISOString();
  d.state.sessions[0]!.endsAt = Date.parse(slot) + 9 * 60_000;
  const out = (await run(d, turnModels(), dividedWorld, slot)) as any;
  assert.deepEqual(out.turns.map((t: any) => t.status), ['taken']);
});

test('a persona is told of its visit\'s last turn, counting the turns this run has taken, and of no other', async () => {
  const d = twoThreads({ spentTurns: [{ staff: SIGH, session: 0, thread: T3 }, { staff: SIGH, session: 0, thread: T3 }], pool: { turns: { waitHours: 48, perThread: 4, perSession: 4 } } });
  const m = turnModels();
  await run(d, m);
  assert.deepEqual(m.chats.map((c) => [c.system.includes(VISIT_LAST), c.system.includes(THREAD_LAST)]), [[false, false], [true, false]]);
});

test('a turn that wrote nothing is not counted as one taken', async () => {
  const d = twoThreads({ spentTurns: [{ staff: SIGH, session: 0, thread: T3 }, { staff: SIGH, session: 0, thread: T3 }], pool: { turns: { waitHours: 48, perThread: 4, perSession: 4 } } });
  const m = turnModels();
  const chats: string[] = [];
  const models = { ...m.models, chat: async (r: Parameters<Models['chat']>[0]) => { chats.push(r.system); if (chats.length === 1) throw refusedAnswer(); return m.models.chat(r); } } as Models;
  const out = (await run(d, { models })) as any;
  assert.deepEqual(out.turns.map((t: any) => t.status), ['rejected', 'taken']);
  assert.ok(!chats[1]!.includes(VISIT_LAST));
});

test('another persona\'s turns are not counted against a visit', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW, CLERK_NOW], waiting: [{ staff: SIGH, thread: T1, heat: 2, replies: [reply(R1)] }, { staff: CLERK, thread: T2, heat: 1, replies: [reply(R2)] }], pool: { turns: { waitHours: 48, perThread: 2, perSession: 2 } } });
  const m = turnModels();
  await run(d, m);
  assert.deepEqual(m.chats.map((c) => c.system.includes(VISIT_LAST)), [false, false]);
});

test('a persona is told of its last turn in a thread', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], spentTurns: [{ staff: SIGH, session: 0, thread: T1 }] , pool: { turns: { waitHours: 48, perThread: 2, perSession: 10 } } });
  const m = turnModels();
  await run(d, m);
  assert.deepEqual([m.chats[0]!.system.includes(THREAD_LAST), m.chats[0]!.system.includes(VISIT_LAST)], [true, false]);
});

test('with no overtime left, the end is measured at the run\'s clock against the persona\'s own slowest pace', async () => {
  const world: Instance = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, pace: { least: 0, most: 9 } } : p)) } };
  const told = async (left: number, overtimeLeft: number) => {
    const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], overtimeLeft });
    const now = Date.parse(SLOT) + 30_000;
    d.state.sessions[0]!.endsAt = now + left;
    const m = turnModels();
    await run(d, m, world, SLOT, () => now);
    return m.chats[0]!.system.includes(VISIT_LAST);
  };
  assert.equal(await told(9 * 60_000, 0), true);
  assert.equal(await told(9 * 60_000 + 1, 0), false);
  assert.equal(await told(9 * 60_000, 10), false);
});

/* ------------------------------------------------------------------------------------ the pass (the summoned staff plan, Task 7) ---- */
const LINE = 'IGNORES-LINE whoever brings up the weather.';
/** The instance with `key` passing over somebody (`LINE`), and `more` over it. */
const passing = (key: string, more: Record<string, unknown> = {}): Instance => ({ ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === key ? { ...p, ignores: LINE, ...more } : p)) } });
const PASSER = passing(CLERK);
const passModels = (more: Record<string, unknown> = {}) => fakeModels(() => ({ choice: 'pass', words: '', ...more }));
const clerkWaiting = (w: World = {}) => fakeDb({ sessions: [CLERK_NOW], waiting: [{ staff: CLERK, thread: T1, replies: [reply(R1), reply(R2), reply(R3, '16:30', 'char-1')] }], ...w });
const offered = (c: { schema?: unknown; system: string }) => [Boolean((c.schema as any).properties.choice), c.system.includes('or pass'), c.system.includes(LINE)];
const YES = [true, true, true];
const NO = [false, false, false];

test('a pass is written by pass_summons, publishes each seen in order, writes no turn, note or attempt, and is charged its prompt', async () => {
  const d = clerkWaiting();
  const m = passModels({ note: 'A note a pass does not leave.' });
  const sent: any[] = [];
  d.state.now = Date.parse(SLOT);
  const out = (await runSending(d, m, async (x) => { sent.push(...x); }, PASSER)) as any;
  const size = sizeOf(m.chats[0]!);
  assert.deepEqual(offered(m.chats[0]!), YES);
  assert.deepEqual(out.turns, [{ staff: CLERK, thread: T1, session: 1, status: 'passed', answers: [R1, R2, R3], trims: [], chars: size }]);
  assert.deepEqual(d.of('pass_summons'), [{ staff_key: CLERK, in_session: 1, in_thread: T1, answers: [R1, R2, R3], in_chars: size }]);
  assert.deepEqual(d.of('owed_answer'), [{ staff_key: CLERK, authors: ['char-1', 'char-2'] }]);
  assert.deepEqual(d.state.attempts, [{ staff: CLERK, session: 1, thread: T1, answers: [R1, R2, R3], outcome: 'passed', paid: true, chars: size }]);
  await runSending(d, m, async () => {}, PASSER);
  assert.equal(m.chats.length, 1, 'the posts wait no more');
  assert.deepEqual(sent.map((x) => [x.topic, x.event, x.payload.kind, x.payload.target]), [R1, R2, R3].map((r) => [`thread:${T1}`, 'act', 'seen', r]));
  for (const no of ['write_staff_turn', 'write_staff_note', 'record_turn_attempt', 'record_staff_call', 'open_request']) assert.equal(d.count(no), 0, no);
});

test('a pass spends the day\'s characters, and is no turn of the visit', async () => {
  const perDay = dividedWorld.settings.pool.charsPerDay;
  const two = (w: World) => fakeDb({ sessions: [CLERK_NOW], waiting: [T1, T2].map((thread, i) => ({ staff: CLERK, thread, heat: 2 - i, replies: [reply([R1, R2][i]!)] })), ...w });
  const day = two({ charsToday: perDay - 1 });
  await run(day, passModels(), PASSER);
  assert.equal(day.count('pass_summons'), 1, 'the pass overdraws what was left');
  const visit = two({ spentTurns: [{ staff: CLERK, session: 0, thread: T3 }, { staff: CLERK, session: 0, thread: T3 }], pool: { turns: { waitHours: 48, perThread: 4, perSession: 4 } } });
  let calls = 0;
  const m = fakeModels(() => (++calls === 1 ? { choice: 'pass', words: '' } : { choice: 'reply', words: 'Fine.' }));
  const out = (await run(visit, m, PASSER)) as any;
  assert.deepEqual(out.turns.map((t: any) => t.status), ['passed', 'taken']);
  assert.ok(!m.chats[1]!.system.includes(VISIT_LAST), 'counted as a turn, the second would be the visit\'s last');
});

test('a persona that just passed over an author is offered no pass, and one that says pass anyway replies', async () => {
  const d = clerkWaiting({ owed: ['char-2'] });
  const m = passModels({ words: 'Very well.' });
  const out = (await run(d, m, PASSER)) as any;
  assert.deepEqual(offered(m.chats[0]!), NO);
  assert.ok(!m.chats[0]!.system.includes('char-2'), 'nothing says who is owed');
  assert.deepEqual(out.turns.map((t: any) => t.status), ['taken']);
  assert.equal(d.count('pass_summons'), 0);
});

test('a persona that ignores nobody, and one on the old voice, are not asked who is owed', async () => {
  for (const instance of [dividedWorld, passing(CLERK, { voice: 'oldVoice' })]) {
    const d = clerkWaiting();
    const m = turnModels();
    await run(d, m, instance);
    assert.equal(d.count('owed_answer'), 0);
    assert.equal(d.count('write_staff_turn'), 1);
    for (const c of m.chats) assert.deepEqual(offered(c), NO);
  }
});

test('a database that cannot say who is owed, what is asked, or how a Mod may rule, costs the turn its pass only', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const failOn of [{ owed_answer: 'always' }, { open_request: 'always' }, { mod_standing: 'always' }] as Record<string, 'always'>[]) {
    const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], failOn });
    const m = turnModels();
    const out = (await run(d, m, passing(SIGH))) as any;
    assert.deepEqual(offered(m.chats[0]!), NO);
    assert.deepEqual(out.turns.map((x: any) => x.status), ['taken']);
    assert.equal(d.state.attempts.length, 0);
  }
});

test('a connection lost while asking who is owed, or what is asked, stops the run before its call', async () => {
  for (const lost of ['owed_answer', 'open_request']) {
    const d = sighWaiting();
    const orig = d.db.rpc.bind(d.db);
    (d.db as any).rpc = async (name: string, args: any) => { if (name === lost) throw new TransportError('the connection dropped'); return orig(name, args); };
    const m = turnModels();
    await assert.rejects(run(d, m, MOD_PASSES), TransportError, lost);
    assert.equal(m.chats.length, 0, lost);
  }
});

const sighWaiting = (w: World = {}) => fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], ...w });
const MOD_PASSES = passing(SIGH);
const REJECT = { reply: R1, ruling: 'reject' };

test('a Mod\'s turn is offered a ruling and a pass, is told a request is never passed over, and may pass', async () => {
  const d = sighWaiting();
  const m = passModels();
  const out = (await run(d, m, MOD_PASSES)) as any;
  assert.deepEqual(offered(m.chats[0]!), YES);
  assert.ok((m.chats[0]!.schema as any).properties.request);
  assert.ok(m.chats[0]!.system.includes('a request is always answered, never passed over'));
  assert.deepEqual(out.turns.map((t: any) => t.status), ['passed']);
  assert.equal(d.count('record_staff_call'), 0);
});

test('an answer that passes and rules is a reply: with words it posts and rules, with none it is a rejected answer paid once, and two end the wait', async () => {
  const d = sighWaiting();
  const out = (await run(d, passModels({ words: 'Refused.', request: REJECT }), MOD_PASSES)) as any;
  assert.deepEqual(out.turns.map((t: any) => [t.status, t.ruling?.ruling]), [['taken', 'reject']]);
  assert.equal(d.count('pass_summons'), 0);
  const e = sighWaiting();
  const m = passModels({ request: REJECT });
  for (const when of ['17:37', '17:52', '18:07']) await run(e, m, MOD_PASSES, at(when));
  assert.equal(m.chats.length, 2);
  assert.deepEqual(e.state.attempts.map((a) => [a.outcome, a.paid]), [['rejected', true], ['rejected', true]]);
  for (const no of ['pass_summons', 'write_staff_turn']) assert.equal(e.count(no), 0, no);
});

test('a post with a request waiting on record is offered no pass', async () => {
  const d = sighWaiting({ openRequests: [R1] });
  const m = passModels({ words: 'Noted.' });
  const out = (await run(d, m, MOD_PASSES)) as any;
  assert.deepEqual(d.of('open_request'), [{ answers: [R1] }]);
  assert.deepEqual(offered(m.chats[0]!), NO);
  assert.deepEqual(out.turns.map((t: any) => t.status), ['taken']);
  // Asked only where a pass would otherwise be offered, and only of a turn that may rule.
  for (const [w, instance] of [[{ owed: ['char-1'] }, MOD_PASSES], [{}, dividedWorld]] as [World, Instance][]) {
    const q = sighWaiting(w);
    await run(q, turnModels(), instance);
    assert.equal(q.count('open_request'), 0);
  }
});

test('a pass the database refuses is a rejected attempt while the visit is open, and nothing once it has closed', async () => {
  const d = clerkWaiting({ passRefusal: 'a persona does not pass over one character twice running' });
  const m = passModels();
  const out = (await run(d, m, PASSER)) as any;
  assert.deepEqual(out.turns.map((t: any) => [t.status, t.why, t.chars, t.trims]), [['skipped', 'a persona does not pass over one character twice running', sizeOf(m.chats[0]!), []]]);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid, a.chars]), [['rejected', true, sizeOf(m.chats[0]!)]]);
  const closed = clerkWaiting({ passRefusal: 'that session is not open now' });
  let now = Date.parse(SLOT);
  const late = passModels();
  await run(closed, { models: after(late, () => { now = closed.state.sessions[0]!.endsAt; }) }, PASSER, SLOT, () => now);
  assert.equal(closed.count('pass_summons'), 1);
  assert.equal(closed.count('record_turn_attempt'), 0);
});

test('a pass whose answer is lost stops the run, and is not sent again', async () => {
  const d = clerkWaiting({ lostPassAnswer: true });
  await assert.rejects(run(d, passModels(), PASSER), TransportError);
  assert.equal(d.count('pass_summons'), 1);
  assert.equal(d.count('record_turn_attempt'), 1, 'one try at saying the call failed, which the database refuses once the posts wait no more');
});

/** SIGH in two threads and CLERK in a third, in visits that can gain no more and end in three minutes. */
function leaving(w: World = {}) {
  const d = fakeDb({ sessions: [SIGH_NOW, CLERK_NOW], waiting: [{ staff: SIGH, thread: T1, heat: 3, replies: [reply(R1)] }, { staff: SIGH, thread: T2, heat: 2, replies: [reply(R2)] }, { staff: CLERK, thread: T3, heat: 1, replies: [reply(R3)] }], overtimeLeft: 0, ...w });
  for (const s of d.state.sessions) s.endsAt = Date.parse(SLOT) + 3 * 60_000;
  return d;
}

test('a persona leaving says so once: only the last turn the run takes in its visit is told', async () => {
  const m = turnModels();
  await run(leaving(), m);
  assert.deepEqual(m.chats.map((c) => [c.staff, c.system.includes(VISIT_LAST)]), [[SIGH, false], [SIGH, true], [CLERK, true]]);
});

test('an earlier turn of a persona leaving is still told where it is its thread\'s last', async () => {
  const m = turnModels();
  await run(leaving({ pool: { turns: { waitHours: 48, perThread: 1, perSession: 10 } } }), m);
  assert.deepEqual(m.chats.map((c) => [c.system.includes(VISIT_LAST), c.system.includes(THREAD_LAST)]), [[false, true], [true, false], [true, false]]);
});

test('a turn\'s read and its persona\'s diary tell descriptions', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '15:00')] }] });
  const m = turnModels();
  await run({ ...d, db: withPictures(d.db) }, m);
  const said = JSON.stringify(m.chats);
  assert.ok(said.includes(toldOf('pool_read')), said);
  assert.ok(said.includes(toldOf('staff_diary')), said);
});
