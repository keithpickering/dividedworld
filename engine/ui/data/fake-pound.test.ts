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
const duel = { key: 'face-off', name: 'Face Off', alignment: 'salty' as const, rarity: 'common' as const, reaches: ['character' as const], duel: { banDays: 3, restDays: 7 }, lasts: { unit: 'day' as const, count: 2 }, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }) };

function world(extra: Partial<Settings> = {}) {
  const settings = { ...testInstance.settings, systemEnabled: true, charactersPerPlayer: 3, pound: { letterPrice: 70, fileHours: 24, staleHours: 48, lettersMost: 2, rulingsPerDay: 20 }, ...extra };
  const instance = { ...testInstance, cards: [...testInstance.cards, duel, splat, present, snare], classes: [...testInstance.classes, { key: 'b', name: 'B', earn: () => [] }], settings } as unknown as Instance;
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
