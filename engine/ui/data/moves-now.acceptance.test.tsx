/**
 * Acceptance (the move band plan, Task 2): a move now, in the fake. `movesNow(ids)` follows `moves_now`: one entry for each distinct id that is a
 * `move` Act and none for any other; each entry says what the move is now, ended or in force, and a `move_end` the fake writes carries the count
 * the move ended on. `threadPage(...)` has `moves`. A `.test.tsx` file for the same reason as fake.test.tsx: the fake runs under jsdom. The fake is
 * driven through its own actions: a move landed (`seed.move`, `seed.groupMove`, `seed.trophyMove`), counted by the posts made, ended (`seed.endMove`,
 * an admin's `reverseMove`) and kept (`seed.keepMove`).
 */
import { describe, expect, test } from 'vitest';
import { createFake } from './fake.ts';
import type { Fake } from './fake.ts';
import type { Answer, Id, MoveNow } from './api.ts';
import { testInstance } from '../test-world.tsx';

const must = <T,>(a: Answer<T>): T => {
  if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
  return a.value;
};
const UNKNOWN = '00000000-0000-4000-8000-ffffffffffff';

function world() {
  const fake: Fake = createFake({ instance: testInstance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const root = fake.seed.account('root', { admin: true });
  const pat = fake.seed.character(ana, 'Pat', 'face');
  const boss = fake.seed.staff('boss', 'The Boss', 'boss');
  const mod = fake.seed.staff('mod', 'A Mod', 'mod');
  const mod2 = fake.seed.staff('mod2', 'Another Mod', 'mod');
  fake.signInAs(ana);
  const wait = (ms = 1000) => fake.clock.advance(ms);
  const demand = (count: number) => ({ kind: 'postsOnBoard', params: { board: 'general', count } });
  /** A rename with a demand of `count` posts on General. */
  const landed = (count = 2, extra: { uncounted?: boolean; at?: number } = {}): Id => fake.seed.move('boss', { board: 'general', name: `Toast Palace ${fake.clock.now()}`, demand: demand(count), ...extra });
  /** One post on General, after the clock has moved on from the landing. */
  const posted = async (): Promise<void> => {
    wait();
    fake.signInAs(ana);
    must(await fake.startThread('general', pat, `A thread ${fake.clock.now()}`, 'A post to count.'));
  };
  const one = async (act: Id): Promise<MoveNow> => {
    const got = await fake.movesNow([act]);
    expect(got, 'one entry for a move').toHaveLength(1);
    return got[0]!;
  };
  /** The Acts of a move's thread, as a page shows them. */
  const actsOf = async (move: MoveNow) => (await fake.threadPage(move.thread, { page: 1 }, 50, []))!.acts;
  return { fake, ana, bo, root, pat, boss, mod, mod2, wait, demand, landed, posted, one, actsOf };
}

const byAct = (rows: readonly MoveNow[]) => [...rows].sort((x, y) => (x.act < y.act ? -1 : 1));

describe('movesNow', () => {
  test('[holds] answers nothing for an empty list, an id the fake does not know, and an Act that is no move', async () => {
    const w = world();
    const move = w.landed();
    w.wait();
    const post = must(await w.fake.startThread('general', w.pat, 'A thread', 'A post that is no move.')).act;
    expect(await w.fake.movesNow([])).toEqual([]);
    expect(await w.fake.movesNow([UNKNOWN, post.id])).toEqual([]);
    expect(await w.fake.movesNow([post.id, post.id])).toEqual([]);
    expect(move).not.toBe(post.id);
  });

  test('one entry for each distinct id that is a move, whatever else is in the list, a repeat included', async () => {
    const w = world();
    const a = w.landed(2);
    const b = w.landed(3);
    const c = w.landed(4);
    const got = await w.fake.movesNow([a, UNKNOWN, a, b, a]);
    expect(got.map((m) => m.act).sort()).toEqual([a, b].sort());
    expect(got.map((m) => m.act)).not.toContain(c);
  });

  test('says what a move in force is: its Act, number, thread, character, kind, params, demand and the time it landed', async () => {
    const w = world();
    const at = Date.UTC(2026, 9, 1, 12);
    const move = w.landed(3, { at });
    const notice = (await w.fake.moveNotice(move))!;
    const got = await w.one(move);
    expect(got.act).toBe(move);
    expect(got.thread).toBe(notice.thread);
    expect(got.character).toBe(w.boss);
    expect(got.kind).toBe(notice.kind);
    expect(got.params).toEqual(notice.params);
    expect(got.demand).toEqual({ kind: notice.demand!.kind, params: notice.demand!.params });
    expect(got.landedAt).toBe(new Date(at).toISOString());
    expect(got.expiresAt).toBe(notice.expiresAt);
    const acts = await w.actsOf(got);
    expect(got.seq).toBe(acts.find((a) => a.id === move)!.seq);
    expect(got.end).toBeNull();
    expect(got.keep).toBeNull();
  });

  test('a move in force with a demand has the progress its notice gives; a move never counted has the notice\'s uncounted answer', async () => {
    const w = world();
    const counted = w.landed(2);
    await w.posted();
    expect((await w.one(counted)).progress).toEqual((await w.fake.moveNotice(counted))!.progress);
    expect((await w.one(counted)).progress).toMatchObject({ done: 1, of: 2, met: false });
    const fresh = w.landed(3, { uncounted: true });
    expect((await w.one(fresh)).progress).toEqual({ done: 0, of: 0, met: false, checkedAt: null });
  });

  test('a move with no demand has no demand and no progress, and one with no end date has no expiry', async () => {
    const w = world();
    const child = w.fake.seed.character(w.bo, 'Kid', 'face');
    const move = w.fake.seed.groupMove('mod', { character: child, group: 'trialMembers', demand: false, expiresAt: null });
    const got = await w.one(move);
    expect(got.demand).toBeNull();
    expect(got.progress).toBeNull();
    expect(got.expiresAt).toBeNull();
  });

  test('the office is the one the move was made in where it is boss or mod, else null', async () => {
    const w = world();
    const kid = w.fake.seed.character(w.bo, 'Kid', 'face');
    const asBoss = w.fake.seed.groupMove('boss', { office: 'boss', character: kid, group: 'trialMembers' });
    const asMod = w.fake.seed.groupMove('mod', { office: 'mod', character: kid, group: 'trialMembers' });
    const none = w.fake.seed.groupMove('mod2', { office: null, character: kid, group: 'trialMembers' });
    expect((await w.one(asBoss)).office).toBe('boss');
    expect((await w.one(asMod)).office).toBe('mod');
    expect((await w.one(none)).office).toBeNull();
    expect((await w.one(asMod)).character).toBe(w.mod);
  });
});

describe('a move\'s end', () => {
  test('an ended move has no progress, and its end says its Act, why, by, and when', async () => {
    const w = world();
    const move = w.landed(2);
    await w.posted();
    w.wait();
    const ended = w.fake.seed.endMove(move, { why: 'expired' });
    const got = await w.one(move);
    expect(got.progress).toBeNull();
    expect(got.end).toMatchObject({ act: ended, why: 'expired', by: 'tick', at: new Date(w.fake.clock.now()).toISOString() });
    const withBy = w.landed(2);
    w.fake.seed.endMove(withBy, { why: 'superseded', by: 'boss' });
    expect((await w.one(withBy)).end).toMatchObject({ why: 'superseded', by: 'boss' });
  });

  test('an end carries the count the move ended on, as its progress stood just before: done, of, met and checkedAt', async () => {
    const w = world();
    const move = w.landed(2);
    await w.posted();
    await w.posted();
    const before = (await w.fake.moveNotice(move))!.progress!;
    expect(before).toMatchObject({ done: 2, of: 2, met: true });
    w.fake.seed.endMove(move, { why: 'met' });
    const end = (await w.one(move)).end!;
    expect(end.progress).toEqual({ done: before.done, of: before.of, met: before.met, checkedAt: before.checkedAt });
    const payload = (await w.actsOf(await w.one(move))).find((a) => a.kind === 'move_end')!.payload;
    expect(payload['progress']).toEqual({ done: before.done, of: before.of, met: before.met, checkedAt: before.checkedAt });
    expect(payload['why']).toBe('met');
  });

  test('an admin\'s reversal carries the count too', async () => {
    const w = world();
    const move = w.landed(3);
    await w.posted();
    const before = (await w.fake.moveNotice(move))!.progress!;
    w.fake.signInAs(w.root);
    must(await w.fake.reverseMove(move));
    const end = (await w.one(move)).end!;
    expect(end).toMatchObject({ why: 'reversed', by: 'admin' });
    expect(end.progress).toEqual({ done: before.done, of: before.of, met: before.met, checkedAt: before.checkedAt });
  });

  test('a move never counted ends with no progress key, and a move with no demand does too', async () => {
    const w = world();
    const fresh = w.landed(3, { uncounted: true });
    const kid = w.fake.seed.character(w.bo, 'Kid', 'face');
    const asked = w.fake.seed.groupMove('mod', { character: kid, group: 'trialMembers', demand: false });
    for (const move of [fresh, asked]) {
      w.fake.seed.endMove(move, { why: 'expired' });
      const got = await w.one(move);
      expect(got.end).not.toBeNull();
      expect(got.end!.progress).toBeNull();
      const payload = (await w.actsOf(got)).find((a) => a.kind === 'move_end' && a.targetActId === move)!.payload;
      expect(payload).not.toHaveProperty('progress');
      expect(payload['why']).toBe('expired');
    }
  });
});

describe('a move\'s keep', () => {
  test('a kept move says who kept it and when, and the latest keep is the keep', async () => {
    const w = world();
    const move = w.landed(2);
    const at1 = w.fake.clock.now() + 1000;
    const at2 = w.fake.clock.now() + 5000;
    const k1 = w.fake.seed.keepMove(move, 'mod', { at: at1 });
    expect((await w.one(move)).keep).toEqual({ act: k1, character: w.mod, at: new Date(at1).toISOString() });
    const k2 = w.fake.seed.keepMove(move, 'mod2', { at: at2 });
    expect((await w.one(move)).keep).toEqual({ act: k2, character: w.mod2, at: new Date(at2).toISOString() });
  });
});

describe('the same for everyone', () => {
  test('every signed-in caller reads the same answer, whoever owns the characters', async () => {
    const w = world();
    const move = w.landed(2);
    await w.posted();
    w.fake.seed.keepMove(move, 'mod');
    const other = w.landed(2);
    w.fake.seed.endMove(other, { why: 'expired' });
    const answers: (readonly MoveNow[])[] = [];
    for (const account of [w.ana, w.bo, w.root]) {
      w.fake.signInAs(account);
      answers.push(byAct(await w.fake.movesNow([move, other])));
    }
    expect(answers[0]).toHaveLength(2);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });
});

describe('threadPage', () => {
  test('has moves: movesNow of the page\'s moves', async () => {
    const w = world();
    const move = w.landed(2);
    const thread = (await w.one(move)).thread;
    w.fake.signInAs(w.ana);
    const page = (await w.fake.threadPage(thread, { page: 1 }, 50, []))!;
    expect(page.moves).toHaveLength(1);
    expect(byAct(page.moves)).toEqual(byAct(await w.fake.movesNow([move])));
  });

  test('[holds] a thread with no move has moves: []', async () => {
    const w = world();
    const { thread } = must(await w.fake.startThread('general', w.pat, 'Plain', 'Nothing here.'));
    expect((await w.fake.threadPage(thread.id, { page: 1 }, 50, []))!.moves).toEqual([]);
  });

  test('a page of an end alone, or of a keep alone, carries the move it is of', async () => {
    const w = world();
    const move = w.landed(2);
    const other = w.landed(3);
    const thread = (await w.one(move)).thread;
    w.wait();
    w.fake.seed.keepMove(move, 'mod');
    w.wait();
    w.fake.seed.endMove(move, { why: 'expired' });
    w.fake.signInAs(w.ana);
    const kinds: string[] = [];
    for (let n = 1; n <= 6; n++) {
      const page = (await w.fake.threadPage(thread, { page: n }, 1, []))!;
      if (page.page !== n) break;
      const act = page.acts[0];
      if (act === undefined) break;
      kinds.push(act.kind);
      if (act.kind === 'move_end' || act.kind === 'move_keep') {
        expect(page.acts, `page ${n}`).toHaveLength(1);
        expect(byAct(page.moves), `page ${n}`).toEqual(byAct(await w.fake.movesNow([move])));
      }
      if (act.kind === 'move') expect(byAct(page.moves), `page ${n}`).toEqual(byAct(await w.fake.movesNow([act.id])));
    }
    expect(kinds).toEqual(expect.arrayContaining(['move', 'move_end', 'move_keep']));
    expect(other).not.toBe(move);
  });
});
