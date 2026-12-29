/**
 * The fake's Pound beyond its acceptance files: the order it refuses in, what a move changes and which rows stay with which player, the placements on each page, a bar on an
 * adopted character, retiring and restoring, and the writes through a waiting character that are no post.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFake } from './fake.ts';
import { testInstance } from '../../rules/test-instance.ts';
import type { Instance, Settings } from '../../rules/types.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IN_POUND = 'that character is in the Pound; you can take it back from My characters';
const NOT_PLAYED = 'you do not play that character';

const plain = { alignment: 'salty' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c ?? {} }) };
const splat = { ...plain, key: 'splat', name: 'Splat' };
const present = { ...plain, key: 'present', name: 'Present', wraps: true as const, stack: 1 };
const snare = { ...plain, key: 'snare', name: 'Snare', play: 'set' as const, trap: { trigger: { on: 'cast' as const } }, catches: () => 'splat' };
const typewriter = { ...plain, key: 'typewriter', name: 'Typewriter', writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } };
const lockback = { ...plain, key: 'lockback', name: 'Lock Back', play: 'set' as const, trap: { trigger: { on: 'cast' as const }, match: { upTo: 'common' as const }, outcome: { kind: 'lockout' as const, hours: 24 } } };
const whodunnit = { ...plain, key: 'whodunnit', name: 'Whodunnit', reaches: ['post' as const], lasts: { unit: 'day' as const, count: 30 }, veil: 'author' as const };
const blind = { ...plain, key: 'blind', name: 'Blind', reaches: ['post' as const], lasts: { unit: 'day' as const, count: 30 }, veil: 'totals' as const };
const list = (input: unknown, key: string) => ((input as Record<string, unknown>)[key] ?? []) as never;
const wall = { ...plain, key: 'wall', name: 'Wall', surface: { limitKey: 'wall.limit', mostLive: 10, coats: { line: 20, most: 40 },
  validateDraw: (i: unknown) => ({ ok: true as const, value: { strokes: list(i, 'strokes'), payload: { strokes: list(i, 'strokes') } } }),
  validateWash: (i: unknown) => ({ ok: true as const, value: { cuts: list(i, 'cuts'), payload: { cuts: list(i, 'cuts') } } }) } };
const duel = { key: 'face-off', name: 'Face Off', alignment: 'salty' as const, rarity: 'common' as const, reaches: ['character' as const], duel: { banDays: 3, restDays: 7 }, lasts: { unit: 'day' as const, count: 2 }, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }) };

function world(extra: Partial<Settings> = {}) {
  const settings = { ...testInstance.settings, systemEnabled: true, charactersPerPlayer: 3, pound: { letterPrice: 70, fileHours: 24, staleHours: 48, lettersMost: 2, rulingsPerDay: 20 }, ...extra };
  const instance = { ...testInstance, cards: [...testInstance.cards, duel, splat, present, snare, typewriter, lockback, whodunnit, blind, wall], classes: [...testInstance.classes, { key: 'b', name: 'B', earn: () => [] }], settings } as unknown as Instance;
  const fake = createFake({ instance });
  const account = (name: string) => {
    const id = fake.seed.account(name, { admin: name === 'admin' });
    fake.seed.wallet(id, 500);
    return id;
  };
  const giver = account('giver');
  const writer = account('writer');
  const other = account('other');
  const mask = fake.seed.character(giver, 'Spritey', 'a');
  const theirs = fake.seed.character(other, 'Theirs', 'a');
  fake.signInAs(giver);
  return { fake, account, giver, writer, other, mask, theirs };
}
type World = ReturnType<typeof world>;

const error = (a: { readonly ok: boolean }) => (a.ok ? null : (a as unknown as { error: string }).error);
const tick = (w: World) => w.fake.clock.advance(60_000);
async function give(w: World, who = w.giver, id = w.mask) {
  w.fake.signInAs(who);
  assert.equal(error(await w.fake.giveUp(id)), null);
}
async function write(w: World, who: string, cls = 'b') {
  w.fake.signInAs(who);
  return w.fake.writeLetter(w.mask, cls, 'Pick me.');
}
/** Given up and placed with the writer, a minute apart. */
async function move(w: World) {
  await give(w);
  assert.equal(error(await write(w, w.writer)), null);
  tick(w);
  w.fake.closeFile(w.mask, 'placed', w.writer, 'Off you go.');
  tick(w);
}
const mine = async (w: World, who: string, id = w.mask) => {
  w.fake.signInAs(who);
  return (await w.fake.myCharacters()).find((c) => c.id === id);
};
const subs = async (w: World, who: string) => {
  w.fake.signInAs(who);
  return (await w.fake.alerts()).filter((a) => a.kind === 'ruling').map((a) => [a.sub, a.character]);
};

describe('the order of refusals', () => {
  test('giveUp says whose it is before the wait, and whether it is retired before the wait', async () => {
    const w = world({ poundWaits: { giveUp: { unit: 'day', count: 7 } } });
    await give(w);
    assert.equal(error(await w.fake.reclaim(w.mask)), null);
    w.fake.signInAs(w.other);
    assert.equal(error(await w.fake.giveUp(w.mask)), NOT_PLAYED);
    w.fake.seed.retire(w.mask);
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.fake.giveUp(w.mask)), 'that character is retired; an admin can restore it');
  });

  test('a letter: the closed Pound before the character, the second letter before the full file, the full file before the closed one', async () => {
    const off = world({ systemEnabled: false });
    assert.equal(error(await write(off, off.writer)), 'the Pound is closed right now');
    const w = world();
    await give(w);
    assert.equal(error(await write(w, w.writer)), null);
    assert.equal(error(await write(w, w.other)), null);
    w.fake.clock.advance(25 * HOUR);
    assert.equal(error(await write(w, w.writer)), 'you already have a letter in this file');
    assert.equal(error(await write(w, w.account('third'))), 'this file is full');
  });

  test('signed out, the writes ask to be signed in and the page is empty', async () => {
    const w = world();
    await give(w);
    w.fake.signInAs(null);
    for (const a of [await w.fake.giveUp(w.mask), await w.fake.reclaim(w.mask), await w.fake.writeLetter(w.mask, 'b', 'x')]) assert.equal(error(a), 'sign in to act');
    assert.deepEqual(await w.fake.poundPage(null), { masks: [], next: null });
  });

  test('offline, nothing is sent', async () => {
    const w = world();
    w.fake.seed.offline(true);
    assert.equal((await w.fake.giveUp(w.mask)).ok, false);
    w.fake.seed.offline(false);
    assert.deepEqual((await w.fake.poundPage(null)).masks, []);
  });
});

describe('what giving up and a placement change', () => {
  test('a silent Turn is withdrawn and gear comes off; the public Acts carry the server\'s payloads', async () => {
    const w = world();
    w.fake.seed.gear(w.giver, { cap: 1 });
    assert.ok((await w.fake.setOutfit(w.mask, [{ gear: 'cap', x: 0.5, y: 0.5, w: 0.5, turn: 0, layer: 0, view: null }])).ok);
    w.fake.seed.turn(w.mask, 'b');
    const given = await w.fake.giveUp(w.mask);
    assert.ok(given.ok);
    assert.equal((await mine(w, w.giver))?.pendingTurn, null);
    assert.deepEqual((await w.fake.wardrobe() as unknown as { value: { wornBy: string[] }[] }).value[0]!.wornBy, []);
    const up = (await w.fake.acts(given.value.thread, 1, 9)).map((a) => [a.kind, a.character, a.payload]);
    assert.deepEqual(up, [['give_up', w.mask, {}]]);
    assert.equal((await w.fake.thread(given.value.thread))?.title, 'Season 1: The Pound');
    assert.ok((await write(w, w.writer)).ok);
    w.fake.closeFile(w.mask, 'placed', w.writer, 'Off you go.');
    const [, placed] = await w.fake.acts(given.value.thread, 1, 9);
    assert.deepEqual([placed!.kind, placed!.payload], ['placement', { verdict: 'placed', line: 'Off you go.' }]);
    assert.equal(placed!.targetActId, (await w.fake.acts(given.value.thread, 1, 1))[0]!.id);
  });

  test('an announced Turn is left to land', async () => {
    const w = world();
    w.fake.seed.turn(w.mask, 'b', { loudness: 'announced', thread: w.fake.seed.thread('general', w.mask, 'News', 'Turning.').thread });
    await give(w);
    assert.equal((await mine(w, w.giver))?.pendingTurn?.class, 'b');
  });

  test('the placed character starts its class and cooldown then, and is shown in presence again', async () => {
    const w = world();
    assert.ok((await w.fake.setPresenceHidden(w.mask, true)).ok);
    await give(w);
    assert.ok((await write(w, w.writer, 'a')).ok);
    w.fake.clock.advance(HOUR);
    const at = w.fake.clock.now();
    w.fake.closeFile(w.mask, 'placed', w.writer);
    const got = await mine(w, w.writer);
    assert.equal(Date.parse(got!.classSince), at);
    assert.notEqual(got!.turnOpensAt, null);
    assert.equal(got!.presenceHidden, false);
    assert.deepEqual(await subs(w, w.writer), [['letterChosen', w.mask]]);
    assert.deepEqual(await subs(w, w.giver), [['adopted', w.mask]]);
  });

  test('a seen mark is in the log of whoever held the character when it was made, not of whoever holds it now', async () => {
    const w = world();
    const mod = w.fake.seed.staff('mod', 'Mod Bot', 'mod');
    const before = w.fake.seed.seen(mod, w.fake.seed.thread('general', w.mask, 'Before', 'First').act);
    await give(w);
    assert.ok((await write(w, w.writer)).ok);
    tick(w);
    w.fake.closeFile(w.mask, 'placed', w.writer);
    tick(w);
    w.fake.signInAs(w.writer);
    const after = w.fake.seed.seen(mod, w.fake.seed.thread('general', w.mask, 'After', 'Second').act);
    const acts = async (who: string) => { w.fake.signInAs(who); return ((await w.fake.log(null)).seen ?? []).map((r) => r.act); };
    assert.deepEqual(await acts(w.writer), [after]);
    assert.deepEqual(await acts(w.giver), [before]);
  });

  test('each writer and the giver are told what became of it', async () => {
    const w = world();
    await give(w);
    assert.ok((await write(w, w.writer)).ok);
    assert.ok((await write(w, w.other)).ok);
    w.fake.signInAs(w.giver);
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    w.fake.closeFile(w.mask, 'nobody');
    assert.deepEqual(await subs(w, w.writer), [['letterNotChosen', w.mask]]);
    assert.deepEqual(await subs(w, w.giver), [['reclaimLanded', w.mask]]);
    await give(w);
    assert.ok((await write(w, w.writer)).ok);
    w.fake.closeFile(w.mask, 'failed');
    assert.deepEqual((await subs(w, w.writer)).map((x) => x[0]).sort(), ['letterNotChosen', 'letterRefunded']);
  });

  test('a barred writer is set aside: refunded, and not to be chosen', async () => {
    const w = world();
    await give(w);
    assert.ok((await write(w, w.writer)).ok);
    w.fake.seed.bar(w.writer, null);
    assert.throws(() => w.fake.closeFile(w.mask, 'placed', w.writer));
    w.fake.closeFile(w.mask, 'nobody');
    w.fake.seed.bar(w.writer);
    w.fake.signInAs(w.writer);
    assert.equal((await w.fake.wallet()).balance, 500);
    assert.equal((await w.fake.log(null)).letters?.[0]?.outcome, 'setAside');
    assert.throws(() => w.fake.closeFile(w.mask, 'nobody'), /no open file/);
  });

  test('a waiting character takes no slot when a character is made or a letter written', async () => {
    const w = world({ charactersPerPlayer: 1 });
    await give(w);
    assert.ok((await w.fake.createCharacter('Newcomer', 'a')).ok);
    assert.ok(!(await w.fake.createCharacter('Another', 'a')).ok);
    assert.equal(error(await write(w, w.giver)), 'your roster is full; giving up another character frees a slot');
  });
});

describe('each player keeps their own stretch', () => {
  test('the new player reads none of the old player\'s rows, and the old player keeps them and reads none of the new', async () => {
    const w = world();
    const { thread, act } = w.fake.seed.thread('general', w.mask, 'Mine', 'Opening.');
    w.fake.seed.card(w.theirs, act, 'splat');
    w.fake.seed.post(thread, w.theirs, 'Quoting.', { quote: act });
    w.fake.seed.conductDecision({ account: w.giver, outcome: 'hide', version: act });
    tick(w);
    await move(w);
    const read = async (who: string) => {
      w.fake.signInAs(who);
      const log = await w.fake.log(null);
      const alerts = (await w.fake.alerts()).filter((a) => a.kind === 'quote' || a.kind === 'cardOnYours' || a.kind === 'followed').map((a) => a.kind).sort();
      return { plays: log.playsOnMine.length, alerts, conduct: (await w.fake.conductLog()).length, follows: await w.fake.following(thread) };
    };
    assert.deepEqual(await read(w.writer), { plays: 0, alerts: [], conduct: 0, follows: false });
    const old = await read(w.giver);
    assert.equal(old.plays, 1);
    assert.deepEqual(old.alerts.filter((k) => k !== 'followed'), ['cardOnYours', 'quote']);
    assert.equal(old.conduct, 1);
    assert.equal(old.follows, true);
    tick(w);
    w.fake.seed.card(w.theirs, w.fake.seed.post(thread, w.mask, 'New hands.'), 'splat');
    assert.equal((await read(w.writer)).plays, 1);
    assert.equal((await read(w.giver)).plays, 1);
  });

  test('the new player\'s log says since when they hold it and names it; the old one\'s still names it', async () => {
    const w = world();
    await move(w);
    w.fake.signInAs(w.writer);
    const page = await w.fake.logPage(null);
    assert.deepEqual(page.heldSince!.map((h) => h.character), [w.mask]);
    w.fake.signInAs(w.giver);
    const old = await w.fake.logPage(null);
    assert.deepEqual(old.heldSince, []);
    assert.ok(old.people.some((c) => c.id === w.mask));
  });

  test('a hidden post is edited by the account that wrote it alone', async () => {
    const w = world();
    const { act } = w.fake.seed.thread('general', w.mask, 'Mine', 'Opening.');
    w.fake.seed.hide(act, 'hideUntilEdited');
    tick(w);
    await move(w);
    w.fake.signInAs(w.writer);
    assert.equal(await w.fake.myHiddenVersion(act), null);
    assert.equal(error(await w.fake.edit(act, w.mask, 'Better.')), 'An admin hid this post, so it can\'t be edited. Only an admin can bring it back.');
  });
});

describe('placements', () => {
  test('every page that names the adopted character carries its placement, and the standings say who waits', async () => {
    const w = world();
    const { thread } = w.fake.seed.thread('general', w.mask, 'Mine', 'Opening.');
    await move(w);
    const placement = (await w.fake.poundPage(null)).masks.length === 0;
    assert.ok(placement);
    const want = (rows: readonly { character: string }[]) => assert.deepEqual(rows.map((p) => p.character), [w.mask]);
    want((await w.fake.threadPage(thread, {}, null, []))!.people.find((p) => p.character.id === w.mask)!.placements);
    want((await w.fake.profilePage(w.mask))!.placements);
    want((await w.fake.recordPage(w.mask, 'post', 1))!.placements);
    w.fake.signInAs(w.writer);
    want((await w.fake.myCharactersPage()).placements);
    const season = await w.fake.seasonPage('standings', null, null, null);
    assert.ok(season?.tab === 'standings');
    want(season.placements);
    assert.ok(season.standings.every((s) => s.inPound === undefined));
    await give(w, w.other, w.theirs);
    const after = await w.fake.seasonPage('standings', null, null, null);
    assert.ok(after?.tab === 'standings');
    assert.deepEqual(after.standings.filter((s) => s.inPound).map((s) => s.character), [w.theirs]);
    assert.ok((await w.fake.standingsPage(0, 50)).every((s) => s.inPound === undefined));
  });
});

describe('a bar on an adopted character', () => {
  test('its new player reads the ban and the apologies, but not the old player\'s returned one', async () => {
    const w = world();
    w.fake.seed.staff('boss', 'The Boss', 'boss');
    const { act } = w.fake.seed.thread('general', w.mask, 'Mine', 'Opening.');
    const infraction = w.fake.seed.infraction(w.fake.seed.visit(w.fake.seed.staff('mod', 'Mod Bot', 'mod'), act));
    const ban = w.fake.seed.ban(w.mask, w.fake.clock.now() + 30 * DAY, { infraction });
    const moved = w.fake.seed.groupMove('boss', { character: w.mask, group: 'trialMembers', board: 'general', expiresAt: w.fake.clock.now() + 30 * DAY });
    w.fake.seed.apology(w.mask, moved, 'returned');
    w.fake.seed.apology(w.mask, moved, 'rejected');
    w.fake.signInAs(w.giver);
    assert.deepEqual((await w.fake.barState(w.mask, moved)).apologies.map((a) => a.state).sort(), ['rejected', 'returned']);
    tick(w);
    await move(w);
    w.fake.signInAs(w.writer);
    assert.deepEqual((await w.fake.barState(w.mask, moved)).apologies.map((a) => a.state), ['rejected']);
    assert.equal((await w.fake.barState(w.mask, moved)).appealed, false);
    assert.equal((await w.fake.myBan(w.mask))?.appealed, false);
    w.fake.seed.appeal(w.mask, ban, 'Not me.');
    assert.equal((await w.fake.myBan(w.mask))?.appealed, true);
    assert.equal((await w.fake.barState(w.mask, moved)).appealed, false);
    w.fake.seed.appeal(w.mask, moved, 'Nor this.');
    assert.equal((await w.fake.barState(w.mask, moved)).appealed, true);
    w.fake.signInAs(w.giver);
    assert.deepEqual(await w.fake.barState(w.mask, moved), { apologies: [], appealed: false });
    assert.equal(await w.fake.myBan(w.mask), null);
  });
});

describe('retiring', () => {
  test('ends the stay and closes the file as failed; a restore hands it back to play and to give up', async () => {
    const w = world({ poundWaits: { giveUp: { unit: 'day', count: 7 } } });
    await give(w);
    assert.ok((await write(w, w.writer)).ok);
    w.fake.seed.retire(w.mask);
    assert.deepEqual((await w.fake.poundPage(null)).masks, []);
    w.fake.signInAs(w.writer);
    assert.equal((await w.fake.wallet()).balance, 500);
    w.fake.seed.restore(w.mask);
    assert.equal((await mine(w, w.giver))?.inPoundSince, undefined);
    await give(w);
  });

  test('a restore wants a free slot', () => {
    const w = world({ charactersPerPlayer: 1 });
    w.fake.seed.retire(w.mask);
    w.fake.seed.character(w.giver, 'Newcomer', 'a');
    assert.throws(() => w.fake.seed.restore(w.mask));
  });
});

describe('a waiting character', () => {
  test('plays no card, unmasks nothing, marks no presence, is not suggested, is given no trophy and fights no duel', async () => {
    const w = world();
    const { thread, act } = w.fake.seed.thread('general', w.theirs, 'Hello', 'Hello there.');
    w.fake.seed.cards(w.giver, { splat: 1 });
    w.fake.seed.cards(w.other, { 'face-off': 1 });
    w.fake.seed.nextSettlementAt(w.fake.clock.now() + DAY);
    const own = w.fake.seed.thread('general', w.mask, 'Mine', 'Opening.').act;
    await give(w);
    assert.equal(error(await w.fake.playCard('splat', w.mask, act, {}, '')), IN_POUND);
    assert.equal(error(await w.fake.unmask(w.mask, thread, 'Me.')), IN_POUND);
    await w.fake.here({ kind: 'thread', thread }, w.mask);
    assert.deepEqual((await w.fake.here({ kind: 'thread', thread }, null)).names, []);
    assert.deepEqual((await w.fake.suggest('Sprit', { kinds: ['characters'] })).characters, []);
    w.fake.signInAs(w.account('admin'));
    assert.equal(error(await w.fake.awardTrophy('first', w.mask)), 'that character is in the Pound');
    w.fake.signInAs(w.other);
    assert.equal(error(await w.fake.playCard('face-off', w.theirs, w.mask, {}, '', 'character', own)), 'Spritey is waiting in the Pound and earns no Aura, so it cannot be in Face Off');
  });

  test('its back springs nothing', async () => {
    const w = world();
    const { act } = w.fake.seed.thread('general', w.theirs, 'Hello', 'Hello there.');
    w.fake.seed.cards(w.other, { snare: 1 });
    w.fake.seed.cards(w.giver, { splat: 1 });
    w.fake.signInAs(w.other);
    assert.equal(error(await w.fake.setCard('snare', w.theirs, act, {})), null);
    await give(w, w.other, w.theirs);
    w.fake.signInAs(w.giver);
    const cast = await w.fake.playCard('splat', w.mask, act, {}, '');
    assert.ok(cast.ok);
    assert.equal(cast.value.payload.caught, undefined);
  });

  test('a present its character gave goes back unopened, and one on a waiting character\'s post is not opened', async () => {
    const w = world();
    const { act } = w.fake.seed.thread('general', w.theirs, 'Hello', 'Hello there.');
    w.fake.seed.cards(w.giver, { present: 2, splat: 2 });
    const gift = { kind: 'card' as const, card: 'splat', config: {}, how: 'spring' as const };
    const box = await w.fake.playCard('present', w.mask, act, {}, '', 'post', undefined, undefined, undefined, undefined, gift);
    assert.ok(box.ok, error(box) ?? '');
    await give(w);
    w.fake.signInAs(w.other);
    const opened = await w.fake.openGift(box.value.id);
    assert.ok(opened.ok);
    assert.deepEqual([opened.value.did, opened.value.why], ['returned', null]);
    w.fake.signInAs(w.giver);
    assert.equal((await w.fake.myCards()).find((c) => c.card === 'splat')?.held, 2);
    assert.equal(error(await w.fake.reclaim(w.mask)), null);
    const second = await w.fake.playCard('present', w.mask, act, {}, '', 'post', undefined, undefined, undefined, undefined, gift);
    assert.ok(second.ok, error(second) ?? '');
    await give(w, w.other, w.theirs);
    assert.equal(error(await w.fake.openGift(second.value.id)), IN_POUND);
  });

  test('a player who lost the character reads why a back set with it is not taken back', async () => {
    const w = world();
    const { act } = w.fake.seed.thread('general', w.mask, 'Mine', 'Opening.');
    const back = w.fake.seed.set(w.mask, act, 'snare', { endsAt: w.fake.clock.now() + 30 * DAY });
    await move(w);
    w.fake.signInAs(w.giver);
    assert.match(error(await w.fake.takeBack(w.mask, back)) ?? '', /^the character that set that card is no longer yours, so it can't be taken back; it ends by itself on [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  });
});

describe('an old Act answers to the player who made it', () => {
  test('neither the player who made a post nor the one who plays its character now reacts to it', async () => {
    const w = world();
    const { act } = w.fake.seed.thread('general', w.mask, 'Hello', 'Hello there.');
    const spare = w.fake.seed.character(w.giver, 'Spare', 'a');
    const second = w.fake.seed.character(w.writer, 'Second', 'a');
    tick(w);
    await move(w);
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.fake.react(act, spare, 'fire')), 'your characters cannot react to each other');
    w.fake.signInAs(w.writer);
    assert.equal(error(await w.fake.react(act, second, 'fire')), 'your characters cannot react to each other');
    w.fake.signInAs(w.other);
    assert.equal(error(await w.fake.react(act, w.theirs, 'fire')), null);
  });
});

describe('closeFile, as the server closes one', () => {
  test('a take-back dropped for a full roster stays in the log when that player is chosen in a later file', async () => {
    const w = world({ charactersPerPlayer: 1 });
    await give(w);
    assert.equal(error(await write(w, w.writer)), null);
    w.fake.signInAs(w.giver);
    const spare = w.fake.seed.character(w.giver, 'Replacement', 'a');
    assert.equal(error(await w.fake.reclaim(w.mask)), null);
    tick(w);
    w.fake.closeFile(w.mask, 'nobody');
    tick(w);
    w.fake.seed.retire(spare);
    assert.equal(error(await write(w, w.giver)), null);
    tick(w);
    w.fake.closeFile(w.mask, 'placed', w.giver);
    w.fake.signInAs(w.giver);
    /* Its own file's ruling decides, as `my_pound` (0555) asks; the later choice says itself in the letter's row, with no `adopted` here. */
    assert.deepEqual((await w.fake.log(null)).pound!.map((r) => [r.kind, r.why]), [['reclaimDropped', 'full'], ['reclaimWaits', null], ['gaveUp', null]]);
  });

  test('a waiting reclaim that lands is heard after the ruling, and only a placement names a writer', async () => {
    const w = world();
    await give(w);
    assert.equal(error(await write(w, w.writer)), null);
    w.fake.signInAs(w.giver);
    assert.ok((await w.fake.reclaim(w.mask)).ok);
    assert.throws(() => w.fake.closeFile(w.mask, 'nobody', w.writer), /only a placement names a writer/);
    assert.throws(() => w.fake.closeFile(w.mask, 'failed', w.writer), /only a placement names a writer/);
    const thread = (await w.fake.act((await w.fake.log(null)).pound!.at(-1)!.act!))!.thread;
    const heard: string[] = [];
    const stop = w.fake.subscribeThread(thread, { onAct: (a) => heard.push(a.kind) });
    w.fake.closeFile(w.mask, 'nobody', undefined, 'Nobody.');
    await new Promise((done) => setTimeout(done));
    stop();
    assert.deepEqual(heard, ['placement', 'reclaim']);
  });
});

/** Every owner-only read and log source, with one row of each made before a move and one after it: the old player keeps the first, and the new one reads the second alone. */
describe('a move, then every read, for both players', () => {
  async function history() {
    const w = world({ cardSettings: { ...testInstance.settings.cardSettings, 'wall.limit': 9000 }, modBots: { ...testInstance.settings.modBots, reportsPerDay: 3, reportPrice: 1 } });
    const { fake, mask, theirs, giver, writer, other } = w;
    const own = fake.seed.character(giver, 'Ownly', 'a');
    const own2 = fake.seed.character(giver, 'Spare', 'a');
    const mine = fake.seed.character(writer, 'Writerly', 'a');
    const admin = w.account('admin');
    const mod = fake.seed.staff('mod', 'Mod Bot', 'mod');
    for (const a of [giver, writer, other]) fake.seed.cards(a, { splat: 20, typewriter: 9, lockback: 9, whodunnit: 9, blind: 9, wall: 9, 'face-off': 3 });
    const at = <T,>(who: string, f: () => T): T => (fake.signInAs(who), f());
    const must = async <T,>(who: string, answer: () => Promise<{ readonly ok: boolean }>): Promise<T> => {
      fake.signInAs(who);
      const a = (await answer()) as { ok: boolean; value: T; error?: string };
      assert.ok(a.ok, a.error);
      return a.value;
    };
    const card = async (who: string, name: string, by: string, post: string) => (await must<{ id: string }>(who, () => fake.playCard(name, by, post, {}, ''))).id;
    const thread = (by: string) => fake.seed.thread('general', by, 'T', 'Words.');

    /* A duel is settled first: its window has to be over before the move. */
    const duelThread = thread(theirs);
    const duelPost = fake.seed.post(duelThread.thread, mask, 'Duel me.');
    fake.seed.settle({ at: fake.clock.now(), ledger: [] });
    fake.seed.nextSettlementAt(fake.clock.now() + DAY);
    fake.clock.advance(1000);
    const fight = (await must<{ id: string }>(other, () => fake.playCard('face-off', theirs, mask, {}, '', 'character', duelPost))).id;
    for (const sum of [0, 1]) {
      fake.clock.advance(DAY);
      fake.seed.settle({ at: fake.clock.now(), ledger: sum ? [{ character: theirs, reason: 'face.cheered', amount: 100 }] : [] });
      fake.seed.nextSettlementAt(fake.clock.now() + DAY);
    }
    /* The loser's ban runs out. */
    fake.clock.advance(4 * DAY);

    /* One round of rows on what the mask's holder does and what is done to it. */
    const round = async (holder: string, second: string) => {
      const posted = thread(mask);
      const elsewhere = thread(theirs);
      const played = await card(other, 'splat', theirs, posted.act);
      const excluded = await card(holder, 'splat', second, posted.act);
      /* Plays of the mask itself: on its own post, and on its player's other character's. Neither was ever another player's. */
      const onSelf = await card(holder, 'splat', mask, posted.act);
      const outward = await card(holder, 'splat', mask, thread(second).act);
      const written = await card(other, 'typewriter', theirs, posted.act);
      fake.seed.text(written, posted.act, { text: 'Typed.' });
      fake.signInAs(holder);
      assert.ok((await fake.saveEffect(played, mask, { seen: 1 })).ok);
      assert.ok((await fake.saveEffect(excluded, mask, { seen: 1 })).ok);
      assert.ok((await fake.saveEffect(onSelf, mask, { seen: 1 })).ok);
      const cast = await card(holder, 'splat', mask, elsewhere.act);
      at(holder, () => fake.seed.cardEnd(cast));
      const onWall = fake.seed.card(theirs, posted.act, 'wall');
      const draw = async (who: string, by: string, on: string) => (await must<{ act: string; id: string }>(who, () => fake.draw(on, by, { strokes: [{ width: 0.01, points: [[0.1, 0.1]] }] }))).id;
      const wallOn = await draw(other, theirs, onWall);
      const theirWall = fake.seed.card(theirs, elsewhere.act, 'wall');
      const drew = await draw(holder, mask, theirWall);
      const award = fake.seed.award(mask, holder === giver ? 'first' : 'second', { by: 'admin' });
      const infraction = fake.seed.infraction(fake.seed.visit(mod, posted.act));
      const pollPost = fake.seed.post(elsewhere.thread, theirs, 'Vote.');
      const draft = { question: 'Q?', options: ['a', 'b'], pick: 1, secret: false, lasts: { unit: 'day' as const, count: 7 } };
      const ballot = fake.seed.ballot(mask, fake.seed.poll(pollPost, draft), [0]);
      const askedPost = fake.seed.post(posted.thread, mask, 'My poll.');
      const close = fake.seed.pollClose(fake.seed.poll(askedPost, draft));
      /* A lockout on each side: the mask's own back springs, and another's back locks the mask. */
      const trapThread = thread(mask);
      fake.signInAs(holder);
      assert.equal(error(await fake.setCard('lockback', mask, trapThread.act, {})), null);
      await card(other, 'splat', theirs, trapThread.act);
      const lockThread = thread(theirs);
      fake.signInAs(other);
      assert.equal(error(await fake.setCard('lockback', theirs, lockThread.act, {})), null);
      await card(holder, 'splat', mask, lockThread.act);
      const sprung = async (setter: string) => (await fake.characterActs(setter, ['spring'], { offset: 0, limit: 1 }))[0]!.id;
      const springs = [await sprung(mask), await sprung(theirs)];
      for (const spring of springs) assert.ok((await (fake.signInAs(admin), fake.reverseCard(spring))).ok);
      const veiled = thread(mask);
      await card(holder, 'whodunnit', mask, veiled.act);
      const hidden = thread(mask);
      await card(other, 'blind', theirs, hidden.act);
      fake.seed.react(other, theirs, hidden.act, 'fire');
      return { onSelf, outward, posted, elsewhere, trapThread, played, written, cast, wallOn, drew, award, infraction, ballot, close, springs, veiled, hidden, pollPost };
    };

    const before = await round(giver, own);
    fake.clock.advance(60_000);
    await move(w);
    fake.clock.advance(60_000);
    const after = await round(writer, mine);
    return { w, own, own2, mine, before, after, fight, admin };
  }

  test('each log source and owner-only read', async () => {
    const { w, before, after, fight } = await history();
    const read = async (who: string, row: typeof before) => {
      w.fake.signInAs(who);
      const log = await w.fake.log(null);
      const page = await w.fake.threadPage(row.elsewhere.thread, {}, null, []);
      return {
        playsOnMine: log.playsOnMine.some((p) => p.play === row.played),
        ownPlays: log.playsOnMine.filter((p) => p.play === row.onSelf || p.play === row.outward).length,
        writes: log.writes.some((x) => x.play === row.written),
        saves: log.saves.map((x) => x.play).filter((p) => p === row.played),
        ownSaved: log.saves.length,
        endedCast: log.ended.some((e) => e.play === row.cast),
        setterEnded: log.ended.some((e) => e.play === row.springs[0]),
        lockedEnded: log.ended.some((e) => e.play === row.springs[1]),
        walls: log.wallsDrawn!.some((x) => x.act === row.wallOn),
        draws: log.draws!.some((x) => x.act === row.drew),
        cosmetics: log.cosmetics.some((x) => x.id === row.award),
        infractions: log.infractions.some((x) => x.infraction === row.infraction),
        ballots: log.ballots!.some((x) => x.act === row.ballot),
        pollCloses: log.pollCloses!.some((x) => x.act === row.close),
        myBallots: page!.myBallots.some((x) => x.act === row.ballot),
        veiled: (await w.fake.threadPage(row.veiled.thread, {}, null, []))!.veiled.length > 0,
        totals: Object.keys((await w.fake.tallies([row.hidden.act]))[row.hidden.act]!).length > 0,
        following: await w.fake.following(row.trapThread.thread),
      };
    };
    const all = { playsOnMine: true, writes: true, endedCast: true, setterEnded: true, lockedEnded: true, walls: true, draws: true, cosmetics: true, infractions: true, ballots: true, pollCloses: true, myBallots: true, veiled: true, totals: true, following: true };
    const none = Object.fromEntries(Object.keys(all).map((k) => [k, false]));
    const saved = (row: typeof before) => ({ saves: [row.played], ownSaved: 1, ownPlays: 0 });
    const unsaved = { saves: [], ownSaved: 1, ownPlays: 0 };
    assert.deepEqual(await read(w.giver, before), { ...all, ...saved(before) }, 'the old player, the row before');
    assert.deepEqual(await read(w.writer, before), { ...none, ...unsaved }, 'the new player, the row before');
    assert.deepEqual(await read(w.giver, after), { ...none, ...unsaved }, 'the old player, the row after');
    assert.deepEqual(await read(w.writer, after), { ...all, ...saved(after) }, 'the new player, the row after');
    for (const [who, mine] of [[w.giver, true], [w.writer, false]] as const) {
      w.fake.signInAs(who);
      assert.equal((await w.fake.log(null)).duels?.some((d) => d.play === fight) ?? false, mine, 'duels');
    }
  });

  test('a followed thread counts another player\'s post by the mask, by who held it then', async () => {
    const { w, before, after } = await history();
    const fresh = async (who: string) => {
      w.fake.signInAs(who);
      for (const t of [before.posted.thread, after.posted.thread]) assert.ok((await w.fake.follow(t, true)).ok);
      return (await w.fake.followed()).map((f) => [f.thread, f.newPosts]).filter(([t]) => t === before.posted.thread || t === after.posted.thread);
    };
    /* Each of those threads is the mask's opener and its post under a poll: the other player's posts are the new ones. */
    assert.deepEqual(await fresh(w.giver), [[after.posted.thread, 2]]);
    assert.deepEqual(await fresh(w.writer), [[before.posted.thread, 2]]);
  });

  test('the day\'s reports and a quiz\'s one try are each player\'s own', async () => {
    const w = world({ modBots: { ...testInstance.settings.modBots, reportsPerDay: 1, reportPrice: 1 } });
    const own = w.fake.seed.character(w.giver, 'Ownly', 'a');
    const mine = w.fake.seed.character(w.writer, 'Writerly', 'a');
    const mod = w.fake.seed.staff('mod', 'Mod Bot', 'mod');
    const post = () => w.fake.seed.thread('general', w.theirs, 'T', 'Words.').act;
    const visit = w.fake.seed.visit(mod, post(), { challenge: { kind: 'quiz', question: 'Q?', choices: ['yes', 'no'], answer: 'yes' } });
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.fake.fileReport(w.mask, post(), 'Rude.')), null);
    assert.equal(error(await w.fake.intercept(w.mask, visit, 'no')), null);
    tick(w);
    await move(w);
    w.fake.signInAs(w.writer);
    assert.equal(await w.fake.reportsLeft(w.mask), 1);
    assert.equal(error(await w.fake.fileReport(w.mask, post(), 'Rude.')), null);
    assert.equal(await w.fake.reportsLeft(w.mask), 0);
    assert.equal(error(await w.fake.intercept(mine, visit, 'no')), null);
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.fake.intercept(own, visit, 'no')), 'you\'ve already answered this quiz with one of your characters');
  });

  test('an effect saved after the move is the new player\'s, though the card landed before it', async () => {
    const { w, before } = await history();
    w.fake.clock.advance(60_000);
    w.fake.signInAs(w.writer);
    assert.equal(error(await w.fake.saveEffect(before.played, w.mask, { seen: 2 })), null);
    const saves = async (who: string) => (w.fake.signInAs(who), (await w.fake.log(null)).saves.map((x) => x.play).includes(before.played));
    assert.equal(await saves(w.writer), true);
    assert.equal(await saves(w.giver), false);
  });

  test('neither player reacts to their own old post with another character', async () => {
    const { w, before, own2 } = await history();
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.fake.react(before.posted.act, own2, 'fire')), 'your characters cannot react to each other');
  });
});

describe('a card an admin ends after the move', () => {
  /** The ends each player is told of and reads in the log: the alert's sub (null for the caster), and the log's side. */
  async function ends(w: World, play: string) {
    const admin = w.account('admin');
    w.fake.signInAs(admin);
    const end = await w.fake.reverseCard(play);
    assert.ok(end.ok, String(error(end)));
    const read = async (who: string) => {
      w.fake.signInAs(who);
      return {
        alerts: (await w.fake.alerts()).filter((a) => a.kind === 'cardEnded').map((a) => a.sub),
        log: (await w.fake.log(null)).ended.filter((e) => e.play === play).map((e) => e.side),
      };
    };
    return { giver: await read(w.giver), writer: await read(w.writer), other: await read(w.other) };
  }
  const caster = { alerts: [null], log: ['cast'] };
  const target = { alerts: ['onYours'], log: ['onMine'] };
  const nobody = { alerts: [], log: [] };

  test('is told to the player who played it, though another player holds its character now', async () => {
    const w = world();
    w.fake.seed.cards(w.giver, { splat: 1 });
    const post = w.fake.seed.thread('general', w.theirs, 'T', 'Words.').act;
    w.fake.signInAs(w.giver);
    const played = await w.fake.playCard('splat', w.mask, post, {}, '');
    assert.ok(played.ok, String(error(played)));
    tick(w);
    await move(w);
    assert.deepEqual(await ends(w, (played as { value: { id: string } }).value.id), { giver: caster, writer: nobody, other: target });
  });

  test('is told, for one played on its post, to the player who holds the character at the end', async () => {
    const w = world();
    const post = w.fake.seed.thread('general', w.mask, 'T', 'Words.').act;
    const play = w.fake.seed.card(w.theirs, post, 'splat');
    tick(w);
    await move(w);
    assert.deepEqual(await ends(w, play), { giver: nobody, writer: target, other: caster });
  });

  test('is told, for a lockout whose back was set before the move and sprung after it, to the player who set the back', async () => {
    const w = world();
    w.fake.seed.cards(w.giver, { lockback: 1 });
    w.fake.seed.cards(w.other, { splat: 1 });
    const post = w.fake.seed.thread('general', w.mask, 'T', 'Words.').act;
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.fake.setCard('lockback', w.mask, post, {})), null);
    tick(w);
    await move(w);
    w.fake.signInAs(w.other);
    assert.equal(error(await w.fake.playCard('splat', w.theirs, post, {}, '')), null);
    const spring = (await w.fake.characterActs(w.mask, ['spring'], { offset: 0, limit: 1 }))[0]!.id;
    /* A card that back laid, too: it came from the same account. */
    const laid = w.fake.seed.card(w.mask, w.fake.seed.thread('general', w.theirs, 'T', 'Words.').act, 'splat', { spring });
    assert.deepEqual(await ends(w, spring), { giver: caster, writer: nobody, other: target });
    const told = await ends(w, laid);
    assert.deepEqual([told.giver.alerts, told.writer.alerts, told.other.alerts], [[null, null], [], ['onYours', 'onYours']]);
  });

  test('is told, for a card landed from a present given before the move and opened after it, to the player who gave it', async () => {
    const w = world();
    w.fake.seed.cards(w.giver, { present: 1, splat: 1 });
    const post = w.fake.seed.thread('general', w.theirs, 'T', 'Words.').act;
    w.fake.signInAs(w.giver);
    const box = await w.fake.playCard('present', w.mask, post, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'splat', config: {}, how: 'spring' });
    assert.ok(box.ok, String(error(box)));
    tick(w);
    await move(w);
    w.fake.signInAs(w.other);
    const opened = await w.fake.openGift(box.value.id);
    assert.ok(opened.ok && opened.value.gift, String(error(opened)));
    const told = await ends(w, opened.value.gift.id);
    assert.deepEqual([told.giver.alerts, told.writer.alerts, told.other.alerts], [[null], [], ['onYours']]);
  });
});

test('a quote by the character before the move is still told to the player it quoted, who holds the character now', async () => {
  const w = world();
  const writerly = w.fake.seed.character(w.writer, 'Writerly', 'a');
  const { thread, act } = w.fake.seed.thread('general', writerly, 'T', 'Words.');
  const quote = w.fake.seed.post(thread, w.mask, 'Quoting.', { quote: act });
  tick(w);
  await move(w);
  w.fake.signInAs(w.writer);
  assert.deepEqual((await w.fake.alerts()).filter((a) => a.kind === 'quote').map((a) => a.act), [quote]);
});

/* The re-debut (docs/plans/2026-12-21-the-pound-re-debut-plan.md, Task 1's rules, which the fake follows). */
describe('where an adopted character returns', () => {
  const board = (w: World) => w.fake.seed.thread('general', w.theirs, 'Talk', 'Say it.').thread;
  const said = (w: World, thread: string, who = w.mask) => { tick(w); return w.fake.seed.post(thread, who, 'here'); };
  const at = async (w: World, id = w.mask) => (await w.fake.entrances([id]))[0]!;
  /** The mask, adopted a second time: given up by its new player and placed with the first. */
  async function back(w: World) {
    await give(w, w.writer);
    assert.equal(error(await write(w, w.giver)), null);
    tick(w);
    w.fake.closeFile(w.mask, 'placed', w.giver, 'Off you go.');
    tick(w);
  }

  test('the first post after each adoption, oldest first, and never the entrance or a later post', async () => {
    const w = world({ poundWaits: {} });
    const thread = board(w);
    const debut = said(w, thread);
    await move(w);
    assert.deepEqual(await at(w), { character: w.mask, entrance: debut, entered: true, returns: [], returning: true });
    const first = said(w, thread);
    said(w, thread);
    assert.deepEqual(await at(w), { character: w.mask, entrance: debut, entered: true, returns: [first], returning: false });
    await back(w);
    assert.equal((await at(w)).returning, true);
    const second = said(w, thread);
    assert.deepEqual((await at(w)).returns, [first, second]);
  });

  test('an adoption with no post before the next one has no return of its own', async () => {
    const w = world({ poundWaits: {} });
    const thread = board(w);
    said(w, thread);
    await move(w);
    await back(w);
    const only = said(w, thread);
    assert.deepEqual((await at(w)).returns, [only]);
  });

  test('a character adopted before it ever posted: its first post is its entrance, in no returns', async () => {
    const w = world();
    const thread = board(w);
    await move(w);
    assert.deepEqual(await at(w), { character: w.mask, entrance: null, entered: false, returns: [], returning: false });
    const debut = said(w, thread);
    assert.deepEqual(await at(w), { character: w.mask, entrance: debut, entered: true, returns: [], returning: false });
  });

  test('a placement that chose nobody, and a reclaim, change neither', async () => {
    const w = world({ poundWaits: {} });
    const thread = board(w);
    const debut = said(w, thread);
    await give(w);
    assert.equal(error(await write(w, w.writer)), null);
    tick(w);
    w.fake.closeFile(w.mask, 'nobody', undefined, 'No.');
    w.fake.signInAs(w.giver);
    assert.equal(error(await w.fake.reclaim(w.mask)), null);
    said(w, thread);
    assert.deepEqual(await at(w), { character: w.mask, entrance: debut, entered: true, returns: [], returning: false });
  });

  test('a reveal or an announced Turn that returns is in no returns, and ends returning', async () => {
    for (const how of ['unmask', 'announce'] as const) {
      const w = world();
      const thread = board(w);
      said(w, thread);
      await move(w);
      if (how === 'unmask') w.fake.seed.reveal(w.mask, thread); else w.fake.seed.announceTurn(w.mask, thread, { class: 'b' });
      said(w, thread);
      const got = await at(w);
      assert.deepEqual([got.returns, got.returning], [[], false], how);
    }
  });

  test('a post under a live author veil is no return; the next post is', async () => {
    const w = world();
    const thread = board(w);
    said(w, thread);
    await move(w);
    const veiled = said(w, thread);
    w.fake.seed.cards(w.writer, { whodunnit: 1 });
    w.fake.signInAs(w.writer);
    assert.equal(error(await w.fake.playCard('whodunnit', w.mask, veiled, {}, '')), null);
    assert.equal((await at(w)).returning, true);
    const next = said(w, thread);
    assert.deepEqual((await at(w)).returns, [next]);
  });

  test('a staff character has none, and a thread page\'s people carry what entrances gives', async () => {
    const w = world();
    const thread = board(w);
    const boss = w.fake.seed.staff('boss', 'The Boss', 'boss');
    w.fake.seed.staffPost(boss, thread, 'A word.');
    said(w, thread);
    await move(w);
    said(w, thread);
    assert.deepEqual(await at(w, boss), { character: boss, entrance: null, entered: true, returns: [], returning: false });
    const page = (await w.fake.threadPage(thread, { page: 1 }, 20, []))!;
    for (const p of page.people) {
      const e = await at(w, p.character.id);
      assert.deepEqual([p.returns, p.returning], [e.returns, e.returning]);
    }
    assert.equal(page.people.find((p) => p.character.id === w.mask)?.returns.length, 1);
  });
});
