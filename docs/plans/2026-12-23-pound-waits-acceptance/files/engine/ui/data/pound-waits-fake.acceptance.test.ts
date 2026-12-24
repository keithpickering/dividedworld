/**
 * Acceptance (docs/plans/2026-12-23-pound-waits-plan.md, Task 2): the fake keeps the two waits of Task 1 on its own clock, by its instance's `poundWaits`, and says
 * them in Task 1's words. The Pound's methods and fields are reached through loose types, so the file type-checks before and after they are added.
 *
 * Not decided by the Spec, so not asserted: retiring and restoring in the fake; a card, a reaction or a Turn through a waiting character (the Spec names a post).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFake } from './fake.ts';
import { settingText } from '../guide/markdown.ts';
import { testInstance } from '../../rules/test-instance.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Span = { readonly unit: 'hour' | 'day' | 'week'; readonly count: number };
type Waits = { readonly takeBack?: Span; readonly giveUp?: Span };
const days = (count: number): Span => ({ unit: 'day', count });

type Answer = { readonly ok: boolean; readonly error?: string; readonly value?: any };
/** What Task 12 of the Pound adds to the fake, and what this task's fields are read from. */
interface PoundFake {
  giveUp(character: string): Promise<Answer>;
  reclaim(character: string): Promise<Answer>;
  writeLetter(character: string, cls: string, body: string): Promise<Answer>;
  closeFile(character: string, verdict: 'placed' | 'nobody' | 'failed', writer?: string): void;
  poundPage(before: null): Promise<{ readonly masks: readonly Record<string, unknown>[]; readonly next: unknown }>;
}

function world(waits: Waits | undefined) {
  const settings = {
    ...testInstance.settings,
    systemEnabled: true,
    charactersPerPlayer: 4,
    pound: { letterPrice: 70, fileHours: 24, staleHours: 48, lettersMost: 8, rulingsPerDay: 20 },
    ...(waits === undefined ? {} : { poundWaits: waits }),
  };
  const instance = { ...testInstance, classes: [...testInstance.classes, { key: 'b', name: 'B', earn: () => [] }], settings } as unknown as typeof testInstance;
  const fake = createFake({ instance, settings: (waits === undefined ? {} : { poundWaits: waits }) as never });
  const account = (name: string) => {
    const id = fake.seed.account(name);
    fake.seed.wallet(id, 500);
    return id;
  };
  const giver = account('giver');
  const writer = account('writer');
  const other = account('other');
  const mask = fake.seed.character(giver, 'Spritey', 'a');
  fake.signInAs(giver);
  /* Off a whole minute, so that a time said to the minute shows which way it was rounded. */
  fake.clock.advance(90_500);
  const loose = fake as unknown as Partial<PoundFake>;
  const call = <K extends keyof PoundFake>(name: K): PoundFake[K] => {
    assert.equal(typeof loose[name], 'function', `the fake has ${name}`);
    return (loose[name] as (...args: unknown[]) => unknown).bind(fake) as PoundFake[K];
  };
  return { fake, call, giver, writer, other, mask };
}
type World = ReturnType<typeof world>;

const said = (at: number) => `${new Date(Math.ceil(at / MINUTE) * MINUTE).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const notYet = (at: number) => `you can take that character back from ${said(at)}, unless somebody adopts it first`;
const tooSoon = (at: number) => `that character came out of the Pound too recently; you can give it up from ${said(at)}`;
const inPoundUntil = (at: number) => `that character is in the Pound; you can take it back from ${said(at)}, unless somebody adopts it first`;
const IN_POUND = 'that character is in the Pound; you can take it back from My characters';
const NOT_YOURS = 'that character is not yours to take back';
const NOT_PLAYED = 'you do not play that character';

const error = (a: Answer) => (a.ok ? null : a.error);
async function mine(w: World, id = w.mask): Promise<Record<string, unknown>> {
  const c = (await w.fake.myCharacters()).find((x) => x.id === id);
  assert.ok(c, 'the character is one of the caller\'s');
  return c as unknown as Record<string, unknown>;
}
/** The two fields hold these times; undefined: the field is not there. */
async function opens(w: World, takeBack: number | undefined, giveUp: number | undefined, what: string, id = w.mask) {
  const c = await mine(w, id);
  const at = (v: unknown) => (v === undefined || v === null ? undefined : Date.parse(v as string));
  assert.equal(at(c['takeBackOpensAt']), takeBack, `${what}: takeBackOpensAt`);
  assert.equal(at(c['giveUpOpensAt']), giveUp, `${what}: giveUpOpensAt`);
}
async function give(w: World, who = w.giver, id = w.mask, what = 'giveUp') {
  w.fake.signInAs(who);
  assert.equal(error(await w.call('giveUp')(id)), null, `${what}: taken`);
}
async function back(w: World, waits: boolean, what: string, who = w.giver, id = w.mask) {
  w.fake.signInAs(who);
  const answer = await w.call('reclaim')(id);
  assert.equal(error(answer), null, `${what}: reclaim taken`);
  assert.equal(answer.value.waits, waits, `${what}: waits`);
}
async function letter(w: World, who: string, what = 'the letter') {
  w.fake.signInAs(who);
  assert.equal(error(await w.call('writeLetter')(w.mask, 'b', 'Pick me.')), null, `${what}: taken`);
}
/** Past the file's hours, then ruled on. */
function rule(w: World, verdict: 'placed' | 'nobody', writer?: string) {
  w.fake.clock.advance(25 * HOUR);
  w.call('closeFile')(w.mask, verdict, writer);
}

describe('no waits', () => {
  test('with no poundWaits, giving up, taking back at once and giving up again are all taken, and neither field is ever there', async () => {
    for (const waits of [undefined, {}]) {
      const w = world(waits);
      await opens(w, undefined, undefined, 'before');
      await give(w);
      await opens(w, undefined, undefined, 'waiting');
      await back(w, false, 'at once');
      await opens(w, undefined, undefined, 'back');
      await give(w, w.giver, w.mask, 'again at once');
      await opens(w, undefined, undefined, 'waiting again');
    }
  });
});

describe('the take-back wait', () => {
  for (const [name, span, length] of [['3 days', days(3), 3 * DAY], ['30 hours', { unit: 'hour', count: 30 } as Span, 30 * HOUR]] as const) {
    test(`of ${name}: reclaim is refused until then, and taken at that time`, async () => {
      const w = world({ takeBack: span });
      await give(w);
      const ends = w.fake.clock.now() + length;
      await opens(w, ends, undefined, 'just given up');
      assert.equal(error(await w.call('reclaim')(w.mask)), notYet(ends));
      w.fake.clock.advance(length - 1);
      assert.equal(error(await w.call('reclaim')(w.mask)), notYet(ends), 'a moment before the end');
      await opens(w, ends, undefined, 'a moment before the end');
      w.fake.clock.advance(1);
      await opens(w, undefined, undefined, 'at exactly the end, still waiting');
      await back(w, false, 'at exactly the end');
    });
  }

  test('with a letter in, it is refused the same, and at its end answers that it waits', async () => {
    const w = world({ takeBack: days(3) });
    await give(w);
    const ends = w.fake.clock.now() + 3 * DAY;
    w.fake.clock.advance(3 * DAY - HOUR);
    await letter(w, w.writer);
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.call('reclaim')(w.mask)), notYet(ends));
    w.fake.clock.advance(HOUR);
    await opens(w, undefined, undefined, 'the wait ended with a file open');
    await back(w, true, 'at the end with a file open');
  });

  test('a reclaim refused inside the wait leaves nothing to land at a nobody, and the wait still holds', async () => {
    const w = world({ takeBack: days(3) });
    await give(w);
    const ends = w.fake.clock.now() + 3 * DAY;
    await letter(w, w.writer);
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.call('reclaim')(w.mask)), notYet(ends));
    rule(w, 'nobody');
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.call('reclaim')(w.mask)), notYet(ends), 'after nobody inside the wait');
    await opens(w, ends, undefined, 'after nobody inside the wait');
  });

  test('a full roster inside the wait is told the wait', async () => {
    const w = world({ takeBack: days(3) });
    await give(w);
    const ends = w.fake.clock.now() + 3 * DAY;
    for (const n of [1, 2, 3, 4]) w.fake.seed.character(w.giver, `Filler ${n}`, 'a');
    assert.equal(error(await w.call('reclaim')(w.mask)), notYet(ends));
    w.fake.clock.advance(3 * DAY);
    assert.equal(error(await w.call('reclaim')(w.mask)), 'your roster is full; giving up another character frees a slot');
  });

  test('a post through the character is refused with one set of words before the wait ends and another after', async () => {
    const w = world({ takeBack: days(3) });
    const theirs = w.fake.seed.character(w.other, 'Theirs', 'a');
    const { thread } = w.fake.seed.thread('general', theirs, 'Hello', 'Hello there.');
    await give(w);
    const ends = w.fake.clock.now() + 3 * DAY;
    assert.equal(error(await w.fake.post(thread, w.mask, 'Still here?', null)), inPoundUntil(ends));
    w.fake.signInAs(w.other);
    assert.equal(error(await w.fake.post(thread, w.mask, 'Mine?', null)), NOT_PLAYED);
    w.fake.signInAs(w.giver);
    w.fake.clock.advance(3 * DAY);
    assert.equal(error(await w.fake.post(thread, w.mask, 'Still here?', null)), IN_POUND);
  });

  test('another account\'s reclaim is refused in its own words, and the Pound page is the same for every account with no new key', async () => {
    const w = world({ takeBack: days(3), giveUp: days(7) });
    await give(w);
    const check = async (what: string) => {
      w.fake.signInAs(w.other);
      assert.equal(error(await w.call('reclaim')(w.mask)), NOT_YOURS, what);
      const page = await w.call('poundPage')(null);
      for (const who of [w.giver, w.writer]) {
        w.fake.signInAs(who);
        assert.deepEqual(await w.call('poundPage')(null), page, `${what}: the page is the same for every account`);
      }
      assert.deepEqual(Object.keys(page).sort(), ['masks', 'next'], what);
      assert.equal(page.masks.length, 1, what);
      assert.deepEqual(Object.keys(page.masks[0]!).sort(), ['file', 'id', 'name', 'pronouns', 'since', 'standing', 'tagline'], what);
    };
    await check('inside the wait');
    w.fake.clock.advance(3 * DAY);
    await check('past the wait');
  });
});

describe('the give-up wait', () => {
  for (const [name, span, length] of [['7 days', days(7), 7 * DAY], ['2 weeks', { unit: 'week', count: 2 } as Span, 14 * DAY]] as const) {
    test(`of ${name}: after a reclaim, giveUp is refused until then and taken at that time`, async () => {
      const w = world({ giveUp: span });
      const bystander = w.fake.seed.character(w.giver, 'Bystander', 'a');
      await give(w);
      await opens(w, undefined, undefined, 'waiting');
      w.fake.clock.advance(HOUR);
      await back(w, false, 'with no takeBack');
      const ends = w.fake.clock.now() + length;
      await opens(w, undefined, ends, 'just reclaimed');
      assert.equal(error(await w.call('giveUp')(w.mask)), tooSoon(ends));
      w.fake.signInAs(w.other);
      assert.equal(error(await w.call('giveUp')(w.mask)), NOT_PLAYED, 'a stranger inside the wait');
      await give(w, w.giver, bystander, 'the player\'s other character');
      w.fake.clock.advance(length - 1);
      assert.equal(error(await w.call('giveUp')(w.mask)), tooSoon(ends), 'a moment before the end');
      w.fake.clock.advance(1);
      await opens(w, undefined, undefined, 'at exactly the end');
      w.fake.signInAs(w.other);
      assert.equal(error(await w.call('giveUp')(w.mask)), NOT_PLAYED, 'a stranger past the wait');
      await give(w, w.giver, w.mask, 'at exactly the end');
    });
  }

  for (const chosen of ['another player', 'the giver'] as const) {
    test(`follows an adoption by ${chosen}, on the chosen writer's character`, async () => {
      const w = world({ giveUp: days(7) });
      const who = chosen === 'the giver' ? w.giver : w.writer;
      await give(w);
      await letter(w, who);
      rule(w, 'placed', who);
      const ends = w.fake.clock.now() + 7 * DAY;
      w.fake.signInAs(who);
      await opens(w, undefined, ends, 'adopted');
      assert.equal(error(await w.call('giveUp')(w.mask)), tooSoon(ends));
      w.fake.clock.advance(7 * DAY);
      await give(w, who, w.mask, 'at that time');
    });
  }

  test('follows a nobody that lands a waiting reclaim, though takeBack was passed only just', async () => {
    const w = world({ takeBack: days(3), giveUp: days(7) });
    await give(w);
    w.fake.clock.advance(3 * DAY);
    await letter(w, w.writer);
    await back(w, true, 'with a file open');
    await opens(w, undefined, undefined, 'a waiting reclaim');
    rule(w, 'nobody');
    const ends = w.fake.clock.now() + 7 * DAY;
    w.fake.signInAs(w.giver);
    await opens(w, undefined, ends, 'the reclaim landed at the close');
    assert.equal(error(await w.call('giveUp')(w.mask)), tooSoon(ends));
    w.fake.clock.advance(7 * DAY);
    await give(w, w.giver, w.mask, 'at that time');
  });
});

describe('the settings', () => {
  test('settings() answers the instance\'s poundWaits, and none where it has none', async () => {
    const waits = { takeBack: days(2), giveUp: { unit: 'hour', count: 30 } as Span };
    const read = async (w: World) => ((await w.fake.settings()) as unknown as Record<string, unknown>)['poundWaits'];
    assert.deepEqual(await read(world(waits)), waits);
    assert.equal(await read(world(undefined)), undefined);
  });

  test('a guide can say each wait as a span', () => {
    const say = (path: string, waits: Waits) => settingText(path, { poundWaits: waits } as unknown as Parameters<typeof settingText>[1]);
    assert.equal(say('poundWaits.takeBack', { takeBack: days(3), giveUp: days(7) }), 'three days');
    assert.equal(say('poundWaits.giveUp', { takeBack: days(3), giveUp: days(7) }), 'seven days');
    assert.equal(say('poundWaits.takeBack', { takeBack: { unit: 'hour', count: 30 } }), '30 hours');
    assert.equal(say('poundWaits.giveUp', { giveUp: { unit: 'week', count: 2 } }), 'two weeks');
  });
});
