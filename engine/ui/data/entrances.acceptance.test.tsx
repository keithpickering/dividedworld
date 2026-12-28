/**
 * Acceptance (the debut band plan, Task 2): where a character entered, in the fake. `entrances(ids)` answers one entry for each
 * distinct id the fake knows (a character the directory holds), none for an id it does not, and `threadPage`'s people carry the
 * same `entrance` and `entered` as `entrances` gives for that character at that moment. The entrance is a character's first
 * post or spin by creation time (then id), as a page shows the Act's character; an unmask or an announcement enters a character
 * with no entrance to link; a staff character has always entered. A `.test.tsx` file for the same reason as fake.test.tsx: the
 * fake runs under jsdom. The fake is driven through its own actions; only a Turn's announcement and an old debut, which nothing
 * written now makes by the game's own means from a test, are seeded.
 */
import { describe, expect, test } from 'vitest';
import { createFake } from './fake.ts';
import type { Fake } from './fake.ts';
import type { Answer, Entrance, Id } from './api.ts';
import { testInstance } from '../test-world.tsx';

const DAY = 86_400_000;

/* An author veil (Whodunnit?): the card whose play shows the post's author as the stand-in while it is up. */
const whodunnit = {
  ...testInstance.cards[0]!, key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni' as const, rarity: 'rare' as const, reaches: ['post' as const],
  lasts: { unit: 'day' as const, count: 3 }, veil: 'author' as const,
};
const instance = { ...testInstance, cards: [...testInstance.cards, whodunnit] as typeof testInstance.cards, anonymous: { name: 'Nobody', tagline: '' } };

const must = <T,>(a: Answer<T>): T => {
  if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
  return a.value;
};

function world() {
  const fake: Fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy', { admin: true });
  fake.signInAs(ana);
  const made = async (account: Id, name: string): Promise<Id> => {
    fake.signInAs(account);
    return must(await fake.createCharacter(name, 'face')).id;
  };
  const wait = (ms = 1000) => fake.clock.advance(ms);
  const one = async (c: Id): Promise<Entrance | undefined> => (await fake.entrances([c]))[0];
  return { fake, ana, bo, cy, made, wait, one };
}

/** A thread opened by `by` (its first Act is `by`'s post), as `account`. */
async function opened(w: ReturnType<typeof world>, account: Id, by: Id, title = 'A thread') {
  w.fake.signInAs(account);
  return must(await w.fake.startThread('general', by, title, 'The first post.'));
}

describe('entrances', () => {
  test('a character that has made no Act has not entered, and has no entrance', async () => {
    const w = world();
    const c = await w.made(w.ana, 'Quiet');
    expect(await w.fake.entrances([c])).toEqual([{ character: c, entrance: null, entered: false, returns: [], returning: false }]);
  });

  test('a first post is the entrance, a thread\'s first Act included, and a later post changes nothing', async () => {
    const w = world();
    const c = await w.made(w.ana, 'Opener');
    const { thread, act } = await opened(w, w.ana, c);
    w.wait();
    must(await w.fake.post(thread.id, c, 'A second post.', null));
    expect(await w.one(c)).toEqual({ character: c, entrance: act.id, entered: true, returns: [], returning: false });
  });

  test('a spin is an entrance when it is the first of the four', async () => {
    const w = world();
    const b = await w.made(w.bo, 'Bob');
    const c = await w.made(w.ana, 'Spinner');
    const { act: bp } = await opened(w, w.bo, b);
    w.wait();
    w.fake.signInAs(w.ana);
    const spun = must(await w.fake.spin(bp.id, c, 'About that', ''));
    w.wait();
    must(await w.fake.post(spun.thread.id, c, 'And a post after it.', null));
    expect(await w.one(c)).toEqual({ character: c, entrance: spun.act.id, entered: true, returns: [], returning: false });
  });

  test('a post before a spin is the entrance, whichever kind comes first', async () => {
    const w = world();
    const b = await w.made(w.bo, 'Bob');
    const c = await w.made(w.ana, 'Poster');
    const { act: bp, thread } = await opened(w, w.bo, b);
    w.wait();
    w.fake.signInAs(w.ana);
    const post = must(await w.fake.post(thread.id, c, 'Before the spin.', null));
    w.wait();
    must(await w.fake.spin(bp.id, c, 'A spin', ''));
    expect(await w.one(c)).toEqual({ character: c, entrance: post.id, entered: true, returns: [], returning: false });
  });

  test('a reveal enters a character and is no entrance, even when a post follows it', async () => {
    const w = world();
    const c = await w.made(w.ana, 'Unmasked');
    const b = await w.made(w.bo, 'Bob');
    const { thread } = await opened(w, w.bo, b);
    w.fake.signInAs(w.ana);
    must(await w.fake.unmask(c, thread.id, ''));
    expect(await w.one(c)).toEqual({ character: c, entrance: null, entered: true, returns: [], returning: false });
    w.wait();
    must(await w.fake.post(thread.id, c, 'Posting after the reveal.', null));
    expect(await w.one(c)).toEqual({ character: c, entrance: null, entered: true, returns: [], returning: false });
  });

  test('an announced Turn and an old debut announcement enter a character and are no entrance', async () => {
    const w = world();
    const t = await w.made(w.ana, 'Turned');
    const d = await w.made(w.ana, 'Debuted');
    const b = await w.made(w.bo, 'Bob');
    const { thread } = await opened(w, w.bo, b);
    w.fake.seed.announceTurn(t, thread.id, { class: 'face' });
    w.fake.seed.debutHistory(d, { class: 'face' });
    w.wait();
    w.fake.signInAs(w.ana);
    must(await w.fake.post(thread.id, t, 'After the announcement.', null));
    expect(await w.one(t)).toEqual({ character: t, entrance: null, entered: true, returns: [], returning: false });
    expect(await w.one(d)).toEqual({ character: d, entrance: null, entered: true, returns: [], returning: false });
  });

  test('a post before a reveal is the entrance', async () => {
    const w = world();
    const c = await w.made(w.ana, 'Posts First');
    const { thread, act } = await opened(w, w.ana, c);
    w.wait();
    must(await w.fake.unmask(c, thread.id, ''));
    expect(await w.one(c)).toEqual({ character: c, entrance: act.id, entered: true, returns: [], returning: false });
  });

  test('a card play, a reaction and a ballot are no entrance, before the first post or after it', async () => {
    const w = world();
    const b = await w.made(w.bo, 'Bob');
    const c = await w.made(w.ana, 'Plays First');
    const { thread, act: bp } = await opened(w, w.bo, b);
    const poll = w.fake.seed.poll(bp.id, { question: 'Best kart?', options: ['A', 'B'], pick: 1, secret: false, lasts: { unit: 'day', count: 1 } });
    w.fake.seed.cards(w.ana, { whoops: 2 });
    w.fake.seed.wallet(w.ana, 500);
    w.wait();
    w.fake.signInAs(w.ana);
    must(await w.fake.playCard('whoops', c, bp.id, {}, ''));
    w.wait();
    must(await w.fake.react(bp.id, c, 'fire'));
    must(await w.fake.castBallot(poll, c, [0]));
    expect(await w.one(c)).toEqual({ character: c, entrance: null, entered: false, returns: [], returning: false });
    w.wait(DAY);
    const post = must(await w.fake.post(thread.id, c, 'My first post, after all of that.', null));
    expect(await w.one(c)).toEqual({ character: c, entrance: post.id, entered: true, returns: [], returning: false });
  });

  test('two Acts at the very same time: the lower id is the entrance', async () => {
    const w = world();
    const { fake } = w;
    for (let i = 0; i < 6; i++) {
      const account = fake.seed.account(`tie-${i}`);
      const c = await w.made(account, `Tie ${i}`);
      const { thread, act } = await opened(w, account, c, `Tie thread ${i}`);
      const again = must(await fake.post(thread.id, c, 'In the same instant.', null));
      expect((await w.one(c))?.entrance).toBe([act.id, again.id].sort()[0]);
    }
  });

  test('a staff character has entered with no entrance, with Acts or without', async () => {
    const w = world();
    const quiet = w.fake.seed.staff('mod', 'Mod Bot', 'mod');
    const boss = w.fake.seed.staff('boss', 'The Boss', 'boss');
    const { thread } = await opened(w, w.ana, await w.made(w.ana, 'Ann'));
    w.fake.seed.staffPost(boss, thread.id, 'The Boss has a word.');
    expect([...(await w.fake.entrances([quiet, boss]))].sort((x, y) => (x.character < y.character ? -1 : 1))).toEqual(
      [{ character: quiet, entrance: null, entered: true, returns: [], returning: false }, { character: boss, entrance: null, entered: true, returns: [], returning: false }].sort((x, y) => (x.character < y.character ? -1 : 1)),
    );
  });

  test('an id the fake does not know, and a character that has not debuted, have no entry; a repeated id has one', async () => {
    const w = world();
    const known = await w.made(w.ana, 'Known');
    const waiting = w.fake.seed.character(w.ana, 'Waiting', 'face', { debuted: false });
    expect(await w.fake.entrances(['00000000-0000-4000-8000-ffffffffffff', waiting])).toEqual([]);
    expect(await w.fake.entrances([])).toEqual([]);
    expect(await w.fake.entrances([known, known, known])).toEqual([{ character: known, entrance: null, entered: false, returns: [], returning: false }]);
    const other = await w.made(w.ana, 'Other');
    const both = await w.fake.entrances([known, '00000000-0000-4000-8000-ffffffffffff', other, known]);
    expect(both.map((e) => e.character).sort()).toEqual([known, other].sort());
  });

  test('the answer is the same for every signed-in caller, whoever owns the characters', async () => {
    const w = world();
    const posted = await w.made(w.ana, 'Posted');
    const quiet = await w.made(w.bo, 'Quiet');
    const { thread } = await opened(w, w.ana, posted);
    w.fake.seed.reveal(quiet, thread.id, { class: 'face' });
    const byId = (rows: readonly Entrance[]) => [...rows].sort((x, y) => (x.character < y.character ? -1 : 1));
    const answers = [];
    for (const account of [w.ana, w.bo, w.cy]) {
      w.fake.signInAs(account);
      answers.push(byId(await w.fake.entrances([posted, quiet])));
    }
    expect(answers[0]).toHaveLength(2);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });

  describe('under an author veil', () => {
    /** Ann's character posts a first post and a later one; Bo plays Whodunnit? on the first. */
    async function veiled(second: boolean) {
      const w = world();
      const c = await w.made(w.ana, 'Veiled');
      const b = await w.made(w.bo, 'Caster');
      const { thread, act: first } = await opened(w, w.ana, c);
      w.wait();
      let later: Id | null = null;
      if (second) later = must(await w.fake.post(thread.id, c, 'Unveiled, later.', null)).id;
      w.fake.seed.cards(w.bo, { whodunnit: 1 });
      w.wait();
      w.fake.signInAs(w.bo);
      const play = must(await w.fake.playCard('whodunnit', b, first.id, {}, ''));
      return { w, c, first: first.id, later, play: play.id };
    }

    test('a veiled first post is no entrance: the next post is, and a character with no other has not entered', async () => {
      const a = await veiled(true);
      expect(await a.w.one(a.c)).toEqual({ character: a.c, entrance: a.later, entered: true, returns: [], returning: false });
      const b = await veiled(false);
      expect(await b.w.one(b.c)).toEqual({ character: b.c, entrance: null, entered: false, returns: [], returning: false });
    });

    test('once the veil has worn off, the post is its author\'s entrance again', async () => {
      const a = await veiled(true);
      a.w.wait(4 * DAY);
      expect(await a.w.one(a.c)).toEqual({ character: a.c, entrance: a.first, entered: true, returns: [], returning: false });
      const b = await veiled(false);
      b.w.wait(4 * DAY);
      expect(await b.w.one(b.c)).toEqual({ character: b.c, entrance: b.first, entered: true, returns: [], returning: false });
    });

    test('once an admin has ended the veil, the post is its author\'s entrance again', async () => {
      const a = await veiled(false);
      a.w.fake.signInAs(a.w.cy);
      must(await a.w.fake.reverseCard(a.play));
      expect(await a.w.one(a.c)).toEqual({ character: a.c, entrance: a.first, entered: true, returns: [], returning: false });
    });

    test('the stand-in a veil shows has entered, with no entrance', async () => {
      const a = await veiled(false);
      const shown = (await a.w.fake.act(a.first))!.character!;
      expect(shown).not.toBe(a.c);
      expect(await a.w.one(shown)).toEqual({ character: shown, entrance: null, entered: true, returns: [], returning: false });
    });
  });
});

describe('threadPage people', () => {
  /** Every person on the page carries what `entrances` says of that character now. */
  async function agrees(fake: Fake, thread: Id): Promise<readonly { id: Id; entrance: Id | null; entered: boolean }[]> {
    const page = (await fake.threadPage(thread, { page: 1 }, null, []))!;
    const said = new Map((await fake.entrances(page.people.map((p) => p.character.id))).map((e) => [e.character, e]));
    for (const p of page.people) {
      const e = said.get(p.character.id)!;
      expect(e).toBeDefined();
      expect({ entrance: p.entrance, entered: p.entered }).toEqual({ entrance: e.entrance, entered: e.entered });
    }
    return page.people.map((p) => ({ id: p.character.id, entrance: p.entrance, entered: p.entered }));
  }

  test('each person has the entrance and entered that entrances gives, for a poster, an unmasked character and one who only played a card', async () => {
    const w = world();
    const poster = await w.made(w.ana, 'Poster');
    const unmasked = await w.made(w.ana, 'Unmasked');
    const caster = await w.made(w.bo, 'Caster');
    const { thread, act } = await opened(w, w.ana, poster);
    w.wait();
    w.fake.signInAs(w.ana);
    must(await w.fake.unmask(unmasked, thread.id, ''));
    w.wait();
    must(await w.fake.post(thread.id, unmasked, 'Posting after the reveal.', null));
    w.fake.seed.cards(w.bo, { whoops: 1 });
    w.fake.seed.wallet(w.bo, 500);
    w.fake.signInAs(w.bo);
    must(await w.fake.playCard('whoops', caster, act.id, {}, ''));
    for (const account of [w.ana, w.bo, w.cy]) {
      w.fake.signInAs(account);
      const people = await agrees(w.fake, thread.id);
      expect(people.find((p) => p.id === poster)).toEqual({ id: poster, entrance: act.id, entered: true });
      expect(people.find((p) => p.id === unmasked)).toEqual({ id: unmasked, entrance: null, entered: true });
      expect(people.find((p) => p.id === caster)).toEqual({ id: caster, entrance: null, entered: false });
    }
  });

  test('a person is read at that moment: a later first post moves the entrance on the next page read', async () => {
    const w = world();
    const poster = await w.made(w.ana, 'Poster');
    const caster = await w.made(w.bo, 'Caster');
    const { thread, act } = await opened(w, w.ana, poster);
    w.fake.seed.cards(w.bo, { whoops: 1 });
    w.fake.seed.wallet(w.bo, 500);
    w.fake.signInAs(w.bo);
    must(await w.fake.playCard('whoops', caster, act.id, {}, ''));
    expect((await agrees(w.fake, thread.id)).find((p) => p.id === caster)).toEqual({ id: caster, entrance: null, entered: false });
    w.wait();
    const post = must(await w.fake.post(thread.id, caster, 'Now the first post.', null));
    expect((await agrees(w.fake, thread.id)).find((p) => p.id === caster)).toEqual({ id: caster, entrance: post.id, entered: true });
  });

  test('a staff character on the page has entered with no entrance', async () => {
    const w = world();
    const poster = await w.made(w.ana, 'Poster');
    const boss = w.fake.seed.staff('boss', 'The Boss', 'boss');
    const { thread } = await opened(w, w.ana, poster);
    w.fake.seed.staffPost(boss, thread.id, 'A word from the Boss.');
    const people = await agrees(w.fake, thread.id);
    expect(people.find((p) => p.id === boss)).toEqual({ id: boss, entrance: null, entered: true });
  });

  test('under a veil the page shows the stand-in, who has entered with no entrance, and not the author', async () => {
    const w = world();
    const c = await w.made(w.ana, 'Veiled');
    const b = await w.made(w.bo, 'Caster');
    const { thread, act } = await opened(w, w.ana, c);
    w.fake.seed.cards(w.bo, { whodunnit: 1 });
    w.fake.signInAs(w.bo);
    must(await w.fake.playCard('whodunnit', b, act.id, {}, ''));
    const people = await agrees(w.fake, thread.id);
    const stand = (await w.fake.act(act.id))!.character!;
    expect(people.find((p) => p.id === stand)).toEqual({ id: stand, entrance: null, entered: true });
    expect(people.some((p) => p.id === c)).toBe(false);
  });
});
