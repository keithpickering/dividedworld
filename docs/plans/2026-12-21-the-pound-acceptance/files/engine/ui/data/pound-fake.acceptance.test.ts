/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 12): the fake keeps the rules of giving up, taking back and writing a letter, and says them in the words of the Spec.
 * It runs under node, on the engine's test instance with a second class, the System on, and the Pound's numbers set here (a price of 70, so a fake that charged a fixed 50 would show).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFake, type Fake } from './fake.ts';
import { testInstance } from '../../rules/test-instance.ts';

const HOUR = 3_600_000;
const IN_POUND = 'that character is in the Pound; you can take it back from My characters';
const NOT_YOURS = 'that character is not yours to take back';
const ROSTER_FULL = 'your roster is full; giving up another character frees a slot';

function world(options: { readonly per?: number; readonly lettersMost?: number; readonly systemEnabled?: boolean } = {}) {
  const settings = {
    ...testInstance.settings,
    systemEnabled: options.systemEnabled ?? true,
    charactersPerPlayer: options.per ?? 3,
    pound: { letterPrice: 70, fileHours: 24, staleHours: 48, lettersMost: options.lettersMost ?? 8, rulingsPerDay: 20 },
  };
  const instance = { ...testInstance, classes: [...testInstance.classes, { key: 'b', name: 'B', earn: () => [] }], settings };
  const fake = createFake({ instance });
  const account = (name: string, wallet = 500) => {
    const id = fake.seed.account(name);
    fake.seed.wallet(id, wallet);
    return id;
  };
  const giver = account('giver');
  const writer = account('writer');
  const other = account('other');
  const mask = fake.seed.character(giver, 'Spritey', 'a');
  fake.signInAs(giver);
  return { fake, account, giver, writer, other, mask };
}
type World = ReturnType<typeof world>;

const mine = async (fake: Fake, id: string) => (await fake.myCharacters()).find((c) => c.id === id);
const listed = async (fake: Fake, id: string) => (await fake.poundPage(null)).masks.find((m) => m.id === id);
const balance = async (w: World, who: string) => {
  w.fake.signInAs(who);
  return (await w.fake.wallet()).balance;
};
const error = (a: { readonly ok: boolean }) => (a.ok ? null : (a as unknown as { error: string }).error);

async function givenUp(w: World) {
  w.fake.signInAs(w.giver);
  assert.equal(error(await w.fake.giveUp(w.mask)), null, 'giveUp by its player is allowed');
}
async function letter(w: World, who: string, cls = 'b', body = 'Pick me.') {
  w.fake.signInAs(who);
  return w.fake.writeLetter(w.mask, cls, body);
}

describe('giving up', () => {
  test('giveUp answers the thread, marks the character, and lists it on the Pound page', async () => {
    const w = world();
    assert.ok((await w.fake.setProfile(w.mask, 'Seen things', '', 'default')).ok);
    const answer = await w.fake.giveUp(w.mask);
    assert.ok(answer.ok, 'giveUp is allowed');
    assert.equal(typeof answer.value.thread, 'string');
    const c = await mine(w.fake, w.mask);
    assert.equal(c?.inPoundSince === undefined ? null : Date.parse(c.inPoundSince), w.fake.clock.now());
    const page = await w.fake.poundPage(null);
    assert.equal(page.next, null);
    assert.equal(page.masks.length, 1);
    const m = page.masks[0]!;
    assert.deepEqual(Object.keys(m).sort(), ['file', 'id', 'name', 'pronouns', 'since', 'standing', 'tagline']);
    assert.equal(m.id, w.mask);
    assert.equal(m.name, 'Spritey');
    assert.equal(m.tagline, 'Seen things');
    assert.equal(m.standing, 0);
    assert.equal(m.file, null);
    assert.equal(Date.parse(m.since), w.fake.clock.now());
  });

  test('the slot is free: a full roster can make a new character', async () => {
    const w = world({ per: 1 });
    assert.ok(!(await w.fake.createCharacter('Newcomer', 'a')).ok, 'the roster is full first');
    await givenUp(w);
    assert.equal(error(await w.fake.createCharacter('Newcomer', 'a')), null);
  });

  test('a character that is not the caller\'s, has not debuted, or is retired is refused, and one already waiting is said to be in the Pound', async () => {
    const w = world({ per: 6 });
    const unborn = w.fake.seed.character(w.giver, 'Unborn', 'a', { debuted: false });
    const gone = w.fake.seed.character(w.giver, 'Gone', 'a', { retired: true });
    const theirs = w.fake.seed.character(w.other, 'Theirs', 'a');
    for (const id of [unborn, gone, theirs]) assert.ok(!(await w.fake.giveUp(id)).ok);
    assert.deepEqual((await w.fake.poundPage(null)).masks, []);
    await givenUp(w);
    assert.equal(error(await w.fake.giveUp(w.mask)), 'that character is already in the Pound');
  });

  test('a post, a reaction and a Turn through a waiting character are refused in the Pound\'s words', async () => {
    const w = world();
    const theirs = w.fake.seed.character(w.other, 'Theirs', 'a');
    const { thread, act } = w.fake.seed.thread('general', theirs, 'Hello', 'Hello there.');
    await givenUp(w);
    assert.equal(error(await w.fake.post(thread, w.mask, 'Still here?', null)), IN_POUND);
    assert.equal(error(await w.fake.react(act, w.mask, 'fire')), IN_POUND);
    assert.equal(error(await w.fake.turn(w.mask, 'b', 'silent', false, false)), IN_POUND);
  });

  test('the Pound page answers the same to every account, newest first, and names no account', async () => {
    const w = world();
    const theirs = w.fake.seed.character(w.other, 'Theirs', 'a');
    await givenUp(w);
    w.fake.clock.advance(HOUR);
    w.fake.signInAs(w.other);
    assert.ok((await w.fake.giveUp(theirs)).ok);
    const asOther = await w.fake.poundPage(null);
    assert.deepEqual(asOther.masks.map((m) => m.id), [theirs, w.mask]);
    for (const who of [w.giver, w.writer]) {
      w.fake.signInAs(who);
      assert.deepEqual(await w.fake.poundPage(null), asOther);
    }
    const text = JSON.stringify(asOther);
    for (const account of [w.giver, w.other, w.writer]) assert.ok(!text.includes(account), 'no account id is in the page');
  });

  test('the Pound page holds 25 a page, and its cursor gives the rest', async () => {
    const w = world();
    const ids: string[] = [];
    for (let i = 0; i < 26; i++) {
      const id = w.fake.seed.character(w.giver, `Waiting ${i}`, 'a');
      w.fake.clock.advance(60_000);
      assert.equal(error(await w.fake.giveUp(id)), null);
      ids.unshift(id);
    }
    const first = await w.fake.poundPage(null);
    assert.deepEqual(first.masks.map((m) => m.id), ids.slice(0, 25));
    assert.notEqual(first.next, null);
    const second = await w.fake.poundPage(first.next);
    assert.deepEqual(second.masks.map((m) => m.id), ids.slice(25));
    assert.equal(second.next, null);
  });
});

describe('reclaiming', () => {
  test('reclaim returns the character with the class it had', async () => {
    const w = world();
    await givenUp(w);
    const answer = await w.fake.reclaim(w.mask);
    assert.ok(answer.ok, 'reclaim by the player who gave it up is allowed');
    assert.equal(answer.value.waits, false);
    const c = await mine(w.fake, w.mask);
    assert.equal(c?.inPoundSince, undefined);
    assert.equal(c?.class, 'a');
    assert.equal(await listed(w.fake, w.mask), undefined);
  });

  test('a character that is not waiting, or was given up by another, is refused in one set of words', async () => {
    const w = world();
    assert.equal(error(await w.fake.reclaim(w.mask)), NOT_YOURS);
    await givenUp(w);
    w.fake.signInAs(w.other);
    assert.equal(error(await w.fake.reclaim(w.mask)), NOT_YOURS);
    assert.ok(await listed(w.fake, w.mask), 'it still waits');
  });

  test('with no free slot and no file, reclaim is refused', async () => {
    const w = world({ per: 1 });
    await givenUp(w);
    w.fake.seed.character(w.giver, 'Replacement', 'a');
    assert.equal(error(await w.fake.reclaim(w.mask)), ROSTER_FULL);
    assert.ok(await listed(w.fake, w.mask), 'it still waits');
  });
});

describe('writing a letter', () => {
  test('it charges the price, opens the file, and answers when the file closes', async () => {
    const w = world();
    await givenUp(w);
    const answer = await letter(w, w.writer, 'b', '   Pick me.   ');
    assert.ok(answer.ok, 'the letter is taken');
    assert.equal(answer.value.balance, 430);
    assert.equal(Date.parse(answer.value.closesAt), w.fake.clock.now() + 24 * HOUR);
    assert.equal(await balance(w, w.writer), 430);
    assert.deepEqual((await listed(w.fake, w.mask))?.file, { closesAt: answer.value.closesAt, full: false });
    w.fake.signInAs(w.giver);
    assert.equal((await mine(w.fake, w.mask))?.fileClosesAt, answer.value.closesAt);
    w.fake.clock.advance(HOUR);
    const second = await letter(w, w.other);
    assert.ok(second.ok);
    assert.equal(second.value.closesAt, answer.value.closesAt, 'a later letter joins the file');
  });

  test('the player who gave it up may write like any other', async () => {
    const w = world();
    await givenUp(w);
    assert.equal(error(await letter(w, w.giver)), null);
  });

  test('refusals: the System off, a character not waiting, no roster slot, a second letter', async () => {
    const off = world({ systemEnabled: false });
    await givenUp(off);
    assert.equal(error(await letter(off, off.writer)), 'the Pound is closed right now');
    assert.equal(await balance(off, off.writer), 500);

    const w = world({ per: 1 });
    assert.equal(error(await letter(w, w.writer)), 'that character is not in the Pound');
    await givenUp(w);
    const full = w.account('full');
    w.fake.seed.character(full, 'Only', 'a');
    assert.equal(error(await letter(w, full)), ROSTER_FULL);
    assert.equal(await balance(w, full), 500);
    assert.ok((await letter(w, w.writer)).ok);
    assert.equal(error(await letter(w, w.writer, 'a', 'Again.')), 'you already have a letter in this file');
    assert.equal(await balance(w, w.writer), 430);
  });

  test('refusals: a full file and a closed one', async () => {
    const w = world({ lettersMost: 2 });
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    assert.deepEqual((await listed(w.fake, w.mask))?.file?.full, false);
    assert.ok((await letter(w, w.other)).ok, 'the last place in the file is taken');
    assert.equal((await listed(w.fake, w.mask))?.file?.full, true);
    const third = w.account('third');
    assert.equal(error(await letter(w, third)), 'this file is full');
    assert.equal(await balance(w, third), 500);

    const late = world();
    await givenUp(late);
    assert.ok((await letter(late, late.writer)).ok);
    late.fake.clock.advance(25 * HOUR);
    assert.equal(error(await letter(late, late.other)), 'this file has closed');
  });

  test('a wallet one short is refused, and one that holds the price exactly pays it', async () => {
    const w = world();
    await givenUp(w);
    const short = w.account('short', 69);
    assert.equal(error(await letter(w, short)), 'your wallet holds less than that');
    assert.equal(await balance(w, short), 69);
    assert.equal((await listed(w.fake, w.mask))?.file, null, 'no file was opened');
    const exact = w.account('exact', 70);
    assert.ok((await letter(w, exact)).ok);
    assert.equal(await balance(w, exact), 0);
  });

  test('a blank letter, one over 1000 characters and an unknown class are refused and cost nothing', async () => {
    const w = world();
    await givenUp(w);
    for (const [cls, body] of [['b', '   '], ['b', 'x'.repeat(1001)], ['nope', 'Pick me.']] as const) {
      assert.ok(!(await letter(w, w.writer, cls, body)).ok);
    }
    assert.equal(await balance(w, w.writer), 500);
    assert.equal((await listed(w.fake, w.mask))?.file, null);
    assert.equal(error(await letter(w, w.writer, 'b', ` ${'x'.repeat(1000)} `)), null, '1000 characters once trimmed');
  });

  test('reclaim while a file is open waits, needs no slot, and answers the same asked again', async () => {
    const w = world({ per: 1 });
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    w.fake.signInAs(w.giver);
    w.fake.seed.character(w.giver, 'Replacement', 'a');
    for (let i = 0; i < 2; i++) {
      const answer = await w.fake.reclaim(w.mask);
      assert.ok(answer.ok, 'the reclaim is recorded');
      assert.equal(answer.value.waits, true);
    }
    const c = await mine(w.fake, w.mask);
    assert.equal(c?.reclaimWaits, true);
    assert.notEqual(c?.inPoundSince, undefined);
    assert.ok(await listed(w.fake, w.mask));
  });
});

describe('closing a file', () => {
  test('placed moves the character to the writer with the class in their letter', async () => {
    const w = world();
    await givenUp(w);
    assert.ok((await letter(w, w.writer, 'b')).ok);
    assert.ok((await letter(w, w.other, 'a')).ok);
    w.fake.signInAs(w.giver);
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    w.fake.closeFile(w.mask, 'placed', w.writer, 'Off you go.');
    w.fake.signInAs(w.writer);
    const got = await mine(w.fake, w.mask);
    assert.equal(got?.class, 'b');
    assert.equal(got?.inPoundSince, undefined);
    assert.equal(await listed(w.fake, w.mask), undefined);
    w.fake.signInAs(w.giver);
    assert.equal(await mine(w.fake, w.mask), undefined, 'the old player no longer has it');
    assert.equal(await balance(w, w.writer), 430, 'the chosen letter is paid for');
    assert.equal(await balance(w, w.other), 430, 'and so is one not chosen');
  });

  test('nobody keeps the price, leaves the character waiting, and lets the same account write in a new file', async () => {
    const w = world();
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    w.fake.closeFile(w.mask, 'nobody');
    assert.equal((await listed(w.fake, w.mask))?.file, null);
    assert.equal(await balance(w, w.writer), 430);
    assert.equal(error(await letter(w, w.writer)), null);
  });

  test('nobody lands a waiting reclaim, and gives back the price of a letter whose writer has no slot left', async () => {
    const w = world({ per: 1 });
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    w.fake.seed.character(w.writer, 'Filled since', 'a');
    w.fake.signInAs(w.giver);
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    w.fake.closeFile(w.mask, 'nobody');
    w.fake.signInAs(w.giver);
    const c = await mine(w.fake, w.mask);
    assert.equal(c?.inPoundSince, undefined);
    assert.equal(c?.reclaimWaits, undefined);
    assert.equal(c?.class, 'a');
    assert.equal(await listed(w.fake, w.mask), undefined);
    assert.equal(await balance(w, w.writer), 500, 'the letter set aside is refunded');
  });

  test('a waiting reclaim is dropped when its player has no free slot', async () => {
    const w = world({ per: 1 });
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    w.fake.signInAs(w.giver);
    w.fake.seed.character(w.giver, 'Replacement', 'a');
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    w.fake.closeFile(w.mask, 'nobody');
    w.fake.signInAs(w.giver);
    const c = await mine(w.fake, w.mask);
    assert.notEqual(c?.inPoundSince, undefined);
    assert.equal(c?.reclaimWaits, undefined);
    assert.ok(await listed(w.fake, w.mask));
  });

  test('placed with a writer who has no letter in the file, or no free slot, throws and changes nothing', async () => {
    const w = world({ per: 1 });
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    assert.throws(() => w.fake.closeFile(w.mask, 'placed', w.other));
    w.fake.seed.character(w.writer, 'Filled since', 'a');
    assert.throws(() => w.fake.closeFile(w.mask, 'placed', w.writer));
    assert.notEqual((await listed(w.fake, w.mask))?.file ?? null, null, 'the file is still open');
    assert.equal(await balance(w, w.writer), 430);
  });

  test('failed gives every letter\'s price back and the character waits', async () => {
    const w = world();
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    assert.ok((await letter(w, w.other)).ok);
    w.fake.closeFile(w.mask, 'failed');
    assert.equal(await balance(w, w.writer), 500);
    assert.equal(await balance(w, w.other), 500);
    assert.equal((await listed(w.fake, w.mask))?.file, null);
    assert.equal(error(await letter(w, w.writer)), null);
  });
});

const logOf = async (w: World, who: string) => {
  w.fake.signInAs(who);
  const log = await w.fake.log(null);
  return { pound: log.pound ?? [], letters: log.letters ?? [] };
};
const kinds = async (w: World, who: string) => (await logOf(w, who)).pound.map((r) => [r.kind, r.why]);

describe('the log', () => {
  test('holds what the player who gave a character up did and what became of it, newest first', async () => {
    const w = world();
    await givenUp(w);
    w.fake.clock.advance(HOUR);
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    const first = (await logOf(w, w.giver)).pound;
    assert.deepEqual(first.map((r) => [r.kind, r.character, r.name, r.why]), [['tookBack', w.mask, 'Spritey', null], ['gaveUp', w.mask, 'Spritey', null]]);
    assert.equal(Date.parse(first[0]!.at), w.fake.clock.now());
    w.fake.clock.advance(HOUR);
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    w.fake.clock.advance(HOUR);
    w.fake.signInAs(w.giver);
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    assert.deepEqual((await kinds(w, w.giver))[0], ['reclaimWaits', null]);
    w.fake.clock.advance(HOUR);
    w.fake.closeFile(w.mask, 'placed', w.writer);
    const after = await kinds(w, w.giver);
    assert.deepEqual(after.slice(0, 2).map(String).sort(), ['adopted,', 'reclaimDropped,chosen']);
    assert.deepEqual(after.slice(2).map((k) => k[0]), ['reclaimWaits', 'gaveUp', 'tookBack', 'gaveUp']);
    assert.deepEqual((await logOf(w, w.writer)).pound, [], 'the adopter reads none of the old player\'s rows');
  });

  test('says a reclaim was dropped for a full roster, and that one landing took the character back', async () => {
    const w = world({ per: 1 });
    await givenUp(w);
    assert.ok((await letter(w, w.writer)).ok);
    w.fake.signInAs(w.giver);
    const spare = w.fake.seed.character(w.giver, 'Replacement', 'a');
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    w.fake.clock.advance(HOUR);
    w.fake.closeFile(w.mask, 'nobody');
    assert.deepEqual((await kinds(w, w.giver))[0], ['reclaimDropped', 'full']);
    w.fake.seed.retire(spare);
    assert.ok((await letter(w, w.writer)).ok);
    w.fake.clock.advance(HOUR);
    w.fake.signInAs(w.giver);
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    w.fake.clock.advance(HOUR);
    w.fake.closeFile(w.mask, 'failed');
    assert.deepEqual((await kinds(w, w.giver))[0], ['tookBack', null]);
  });

  test('holds each writer\'s letter with its outcome and whether the price came back', async () => {
    const w = world({ per: 1 });
    await givenUp(w);
    const sent = await letter(w, w.writer, 'b');
    assert.ok(sent.ok);
    const [waiting] = (await logOf(w, w.writer)).letters;
    assert.deepEqual(
      [waiting?.character, waiting?.name, waiting?.class, waiting?.price, waiting?.outcome, waiting?.ruledAt, waiting?.refunded, waiting?.closesAt],
      [w.mask, 'Spritey', 'b', 70, 'waiting', null, false, sent.value.closesAt],
    );
    w.fake.clock.advance(HOUR);
    w.fake.closeFile(w.mask, 'failed');
    const [unruled] = (await logOf(w, w.writer)).letters;
    assert.deepEqual([unruled?.outcome, unruled?.refunded], ['unruled', true]);
    assert.notEqual(unruled?.ruledAt, null);

    const third = w.account('third');
    assert.ok((await letter(w, w.writer)).ok);
    assert.ok((await letter(w, w.other)).ok);
    assert.ok((await letter(w, third)).ok);
    w.fake.seed.character(third, 'Filled since', 'a');
    w.fake.clock.advance(HOUR);
    w.fake.closeFile(w.mask, 'placed', w.writer);
    const outcome = async (who: string) => { const [l] = (await logOf(w, who)).letters; return [l?.outcome, l?.refunded]; };
    assert.deepEqual(await outcome(w.writer), ['chosen', false]);
    assert.deepEqual(await outcome(w.other), ['notChosen', false]);
    assert.deepEqual(await outcome(third), ['setAside', true]);
    assert.equal((await logOf(w, w.writer)).letters.length, 2);
    assert.deepEqual((await logOf(w, w.writer)).pound, []);
    assert.deepEqual((await logOf(w, w.giver)).letters, []);
  });
});
