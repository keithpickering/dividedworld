import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { coatsOf, fromCoatString, takesOf } from './surface.ts';
import { giftChoices, RARITIES, quadrantFree, faceUpOnly, instant, cuttable, OLD_VOICE_OFF, DISCIPLINE_KINDS, openDrive, giftSplit, wardTurnsAway, matchWords, SET_PHRASE_MOST, atOrBelow, refusalTime, spanMs, decidePlay, isLive, decideSet, decideDraw, decideWash, decideUse, effectsOnTarget, landsOn, noQuoteWords, quoteStop, ok, staffConfigOf, staffDrawOf, staffOffers, giftProblem, gearNotFreeWords, giftHand, giftNotHeldWords, fallsOn, castOnPost, postTarget, refuse, effectsUp, postFullWords, roomOnPost, writeTokensMost, WRITE_TOKENS_MOST, rewindWords, type Writes, type CardEffect, type CardRules, type CardTarget } from './cards.ts';
import { isPost, type ActKind, type Settings } from './types.ts';

// The engine's own test cards: no instance's names (the engine/instance boundary).
const base = { alignment: 'salty' as const, playPrice: () => 0, validateConfig: (c: unknown) => ok(c) };
const cast = (key: string, rarity: CardRules['rarity']): CardRules => ({ ...base, key, name: `Test ${key}`, rarity, canApply: (t, e, _config, now) => landsOn({ key }, t, e, now) });
const plain = cast('plain', 'common');
const grand = cast('grand', 'legendary');
const shield: CardRules = { ...base, key: 'shield', name: 'Test Shield', rarity: 'uncommon', play: 'use', gimmick: { kind: 'ward', upTo: 'uncommon' }, lasts: { unit: 'day', count: 7 }, canApply: (t, e, _config, now) => landsOn({ key: 'shield' }, t, e, now) };
const snare: CardRules = { ...base, key: 'snare', name: 'Test Snare', rarity: 'uncommon', play: 'set', trap: { trigger: { on: 'cast' } }, catches: (c) => (c as { card: string }).card, canApply: () => ok(undefined) };
const pick = (c: unknown) => (typeof c === 'object' && c !== null && (c as { ink?: unknown }).ink === 'red' ? ok({ ink: 'red' }) : refuse('the ink is red'));
const inky: CardRules = { ...base, key: 'inky', name: 'Test Inky', rarity: 'common', canApply: (t, e, _config, now) => landsOn({ key: 'inky' }, t, e, now), validateConfig: pick };
const hallway: CardRules = { ...base, key: 'hallway', name: 'Test Hallway', rarity: 'uncommon', play: 'set', trap: { trigger: { on: 'visit' } }, canApply: () => ok(undefined) };
const glue: CardRules = { ...base, key: 'glue', name: 'Test Glue', rarity: 'common', setPhrase: (c) => (c as { phrase: string }).phrase, canApply: (t, e, _config, now) => landsOn({ key: 'glue' }, t, e, now) };
const ground: CardRules = { ...cast('ground', 'common'), reaches: ['thread'], lasts: { unit: 'day', count: 1 } };
const watcher: CardRules = { ...base, key: 'watcher', name: 'Test Watcher', rarity: 'common', play: 'set', trap: { trigger: { on: 'visit' } }, canApply: () => ok(undefined) };

const writer: CardRules = { ...cast('writer', 'rare'), writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: ({ post }) => ({ prompt: post.text, stop: ['\n\n'] }) } };
const cutter: CardRules = { ...cast('cutter', 'rare'), replies: true };
const settings = {} as Settings;
const post = { reach: 'post', act: 'p', kind: 'post', length: 10, text: '', links: [] } as const satisfies CardTarget;
const soon = new Date(Date.now() + 86_400_000).toISOString();
const gone = new Date(Date.now() - 1000).toISOString();
const names = (key: string) => ({ shield: 'Test Shield' } as Record<string, string>)[key] ?? key;

test('the rarities are in order, and atOrBelow reads that order', () => {
  assert.deepEqual(RARITIES, ['common', 'uncommon', 'rare', 'legendary']);
  assert.equal(atOrBelow('common', 'uncommon'), true);
  assert.equal(atOrBelow('uncommon', 'uncommon'), true);
  assert.equal(atOrBelow('rare', 'uncommon'), false);
  assert.equal(atOrBelow('legendary', 'common'), false);
  // A rarity that is not one of the four is below nothing and covers nothing.
  assert.equal(atOrBelow('mythic' as never, 'legendary'), false);
  assert.equal(atOrBelow('common', 'mythic' as never), false);
});

test('a card is priced from the effects already on its target: its own live plays, and not an ended one', () => {
  const counting: CardRules = { ...cast('counting', 'common'), canApply: () => ok(undefined), playPrice: (_s, _t, _c, effects) => 100 * effects.filter((e) => e.card === 'counting' && isLive(e)).length };
  const play = (act: string, ends?: string): CardEffect => ({ card: 'counting', act, ...(ends === undefined ? {} : { ends }) });
  const priced = (effects: CardEffect[]) => { const d = decidePlay(counting, settings, post, effects, {}, ''); assert.equal(d.ok, true); return d.ok ? d.value.price : -1; };
  assert.equal(priced([]), 0);
  assert.equal(priced([play('a', soon), play('b', soon)]), 200);
  assert.equal(priced([play('a', soon), play('b', soon), play('c', gone)]), 200, 'an ended play is not counted');
});

test('a ward that came in with a malformed end still holds, and one whose card is not named is called a ward', () => {
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' }, ends: 'not a time' };
  assert.equal(decidePlay(plain, settings, post, [ward], {}, '').ok, false);
  assert.deepEqual(decidePlay(plain, settings, post, [{ card: null, act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' } }], {}, ''), { ok: false, why: 'this post\'s ward turns away cards up to uncommon' });
});

test('a live ward turns away a cast at or below its rarity, before the card\'s own rules, in the same words for everyone', () => {
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' }, ends: soon };
  // canApply would refuse a second plain; the ward's words come first.
  const refused = decidePlay(plain, settings, post, [ward, { card: 'plain', act: 'q' }], {}, '', { nameOf: names });
  assert.deepEqual(refused, { ok: false, why: 'this post\'s Test Shield turns away cards up to uncommon' });
  const same = decidePlay({ ...plain, rarity: 'uncommon' }, settings, post, [ward], {}, '', { nameOf: names });
  assert.equal(same.ok, false, 'a card of the ward\'s own rarity is turned away');
  const rarer = decidePlay(grand, settings, post, [ward], {}, '', { nameOf: names });
  assert.equal(rarer.ok, true);
});

test('a pierce gets a cast past a ward no rarer than it, and only that', () => {
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' }, ends: soon };
  const salty = { ...plain, alignment: 'salty' as const };
  assert.equal(decidePlay(salty, settings, post, [ward], {}, '', { nameOf: names }).ok, false, 'refused with no pierce');
  assert.equal(decidePlay(salty, settings, post, [ward], {}, '', { nameOf: names, pierce: 'uncommon', rarityOf: () => 'uncommon' }).ok, true, 'lands past an uncommon ward');
  assert.equal(decidePlay(salty, settings, post, [ward], {}, '', { nameOf: names, pierce: 'uncommon', rarityOf: () => 'rare' }).ok, false, 'a rare ward still holds');
  assert.equal(decidePlay(salty, settings, post, [ward], {}, '', { nameOf: names, pierce: 'uncommon', rarityOf: () => 'common' }).ok, true, 'lands past a ward below it');
  assert.equal(decidePlay(salty, settings, post, [ward], {}, '', { nameOf: names, pierce: 'uncommon', rarityOf: () => undefined }).ok, false, 'a ward of an unknown card still holds');
  assert.equal(decidePlay(salty, settings, post, [{ ...ward, card: null }], {}, '', { nameOf: names, pierce: 'uncommon', rarityOf: () => 'common' }).ok, false, 'a ward with no card still holds');
});

test('an ended ward refuses nothing', () => {
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'legendary' }, ends: gone };
  assert.equal(decidePlay(plain, settings, post, [ward], {}, '').ok, true);
});

test('decidePlay casts a Cast and nothing else', () => {
  assert.match((decidePlay(shield, settings, post, [], {}, '') as { why: string }).why, /used on your own post/);
  assert.match((decidePlay(snare, settings, post, [], {}, '') as { why: string }).why, /set face down on your own post/);
});

test('decideUse uses a Use and nothing else, and a ward does not stop a Use', () => {
  assert.match((decideUse(plain, settings, post, [], {}, '') as { why: string }).why, /cast/);
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'legendary' }, ends: soon };
  // A second Shield is the Shield's own canApply to refuse; the ward does not speak for it.
  assert.deepEqual(decideUse(shield, settings, post, [ward], {}, ''), { ok: false, why: 'this post already carries that card' });
  assert.equal(decideUse(shield, settings, post, [], {}, '').ok, true);
});

test('isPost: a post and a spin are posts for every card, and no other kind of Act is', () => {
  // A Record keyed by every ActKind, so a kind added to the union fails the type check here until it is asked.
  const expected: Record<ActKind, boolean> = { post: true, spin: true, card: false, edit: false, unmask: false, announce: false, set: false, spring: false };
  for (const kind of Object.keys(expected) as ActKind[]) assert.equal(isPost(kind), expected[kind], `isPost('${kind}')`);
});

test('decideUse uses a Use on the opening Act of a spun thread as on any post, and still refuses an edit', () => {
  assert.equal(decideUse(shield, settings, { ...post, kind: 'spin' }, [], {}, '').ok, true);
  assert.deepEqual(decideUse(shield, settings, { ...post, kind: 'edit' }, [], {}, ''), { ok: false, why: 'a card lands on a post' });
});

test('decideSet sets a card, one face-down card to a post', () => {
  const back: CardEffect = { card: null, act: 's', faceDown: true, ends: soon };
  assert.deepEqual(decideSet(snare, settings, post, [back], { card: 'inky' }, [inky]), { ok: false, why: 'this post already holds a card face down' });
  assert.equal(decideSet(snare, settings, post, [{ ...back, ends: gone }], { card: 'inky' }, [inky]).ok, true);
  assert.equal(decideSet(watcher, settings, post, [], {}, []).ok, true);
  // A ward never blocks a Set.
  assert.equal(decideSet(snare, settings, post, [{ card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'legendary' }, ends: soon }], { card: 'inky' }, [inky]).ok, true);
  // A spun thread's opening Act is a post for every card: a set lands on it as on any post.
  assert.equal(decideSet(snare, settings, { ...post, kind: 'spin' }, [], { card: 'inky' }, [inky]).ok, true);
  assert.deepEqual(decideSet(snare, settings, { ...post, kind: 'edit' }, [], { card: 'inky' }, [inky]), { ok: false, why: 'a card is set face down on a post' });
});

test('decideSet sets a Move that lands on a character, since the quote decides where it lands', () => {
  const beyond: CardRules = { ...inky, key: 'beyond', reaches: ['character'], lasts: { unit: 'day', count: 7 }, canApply: (t, e, _c, now) => landsOn({ key: 'beyond', reaches: ['character'] }, t, e, now) };
  assert.equal(decideSet(beyond, settings, post, [], { ink: 'red' }, [inky]).ok, true);
})

test('decideSet sets a Move, and returns the phrase its landing needs', () => {
  assert.deepEqual(decideSet(inky, settings, post, [], { ink: 'red' }, [inky]), { ok: true, value: { price: 0, config: { ink: 'red' } } });
  assert.deepEqual(decideSet(inky, settings, post, [], { ink: 'blue' }, [inky]), { ok: false, why: 'the ink is red' });
  assert.deepEqual(decideSet(glue, settings, post, [], { phrase: 'soon' }, [glue]), { ok: true, value: { price: 0, config: { phrase: 'soon' }, phrase: 'soon' } });
  const back: CardEffect = { card: null, act: 's', faceDown: true, ends: soon };
  assert.deepEqual(decideSet(glue, settings, post, [back], { phrase: 'soon' }, [glue]), { ok: false, why: 'this post already holds a card face down' });
  assert.equal(decideSet(glue, settings, { ...post, kind: 'spin' }, [], { phrase: 'soon' }, [glue]).ok, true);
  assert.deepEqual(decideSet(glue, settings, { ...post, kind: 'edit' }, [], { phrase: 'soon' }, [glue]), { ok: false, why: 'a card is set face down on a post' });
  // An empty phrase is in no post, so the back could never land: it is refused before it is set.
  assert.deepEqual(decideSet(glue, settings, post, [], { phrase: '' }, [glue]), { ok: false, why: 'Test Glue needs a phrase to wait for' });
  assert.deepEqual(decideSet(glue, settings, post, [], { phrase: '  ' }, [glue]), { ok: false, why: 'Test Glue needs a phrase to wait for' });
  // The engine's bound on a set phrase, which the server holds too, so every back's pattern is one length (0142's phrase_pattern).
  assert.equal(decideSet(glue, settings, post, [], { phrase: 'é'.repeat(SET_PHRASE_MOST) }, [glue]).ok, true);
  assert.deepEqual(decideSet(glue, settings, post, [], { phrase: 'x'.repeat(SET_PHRASE_MOST + 1) }, [glue]), { ok: false, why: `Test Glue waits for a phrase of at most ${SET_PHRASE_MOST} characters` });
});

test('a set card that catches a cast names the card it catches, which must be cast on a post', () => {
  const set = decideSet(snare, settings, post, [], { card: 'inky' }, [inky, snare]);
  assert.deepEqual(set, { ok: true, value: { price: 0, config: { card: 'inky' }, catches: 'inky' } });
  for (const named of ['shield', 'snare', 'nothing', 'ground']) {
    assert.deepEqual(decideSet(snare, settings, post, [], { card: named }, [inky, shield, snare, ground]), { ok: false, why: 'Test Snare names a card that is cast on a post' }, named);
  }
  assert.deepEqual(decideSet(hallway, settings, post, [], {}, []), { ok: true, value: { price: 0, config: {} } });
});

test('decideSet refuses a Use, as it always did', () => {
  assert.deepEqual(decideSet(shield, settings, post, [], {}, []), { ok: false, why: 'Test Shield is used on your own post' });
});

test('a post\'s stack counts the plays still up: an ended Use holds no place', () => {
  const ended: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' }, ends: gone };
  assert.equal(decideUse(shield, settings, post, [ended], {}, '').ok, true);
  assert.equal(decideUse(shield, settings, post, [{ ...ended, ends: soon }], {}, '').ok, false);
});

test('a decision reads its effects on the clock it is given, and hands that clock to the card\'s landing', () => {
  // One play that ends at noon on a fixed day, decided an hour before and an hour after, whatever the real time is.
  const noon = Date.UTC(2020, 0, 1, 12);
  const before = new Date(noon - 3_600_000);
  const after = new Date(noon + 3_600_000);
  const up: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' }, ends: new Date(noon).toISOString() };
  assert.equal(decideUse(shield, settings, post, [up], {}, '', { now: before }).ok, false);
  assert.equal(decideUse(shield, settings, post, [up], {}, '', { now: after }).ok, true);
  assert.equal(decidePlay(plain, settings, post, [up], {}, '', { now: before }).ok, false);
  assert.equal(decidePlay(plain, settings, post, [up], {}, '', { now: after }).ok, true);
  const mine: CardEffect = { card: 'plain', act: 'p1', ends: new Date(noon).toISOString() };
  assert.equal(decidePlay(plain, settings, post, [mine], {}, '', { now: before }).ok, false);
  assert.equal(decidePlay(plain, settings, post, [mine], {}, '', { now: after }).ok, true);
  const seen: (Date | undefined)[] = [];
  const watcher: CardRules = { ...snare, key: 'watcher', canApply: (_t, _e, _config, now) => { seen.push(now); return ok(undefined); } };
  decideSet(watcher, settings, post, [], { card: 'inky' }, [inky], {}, before);
  assert.deepEqual(seen, [before]);
});

// Reach (the card mechanic's design, section 7): a card lands only where its reaches say, its stack counts the effects on that
// same target, and a board carries one board card at a time.
const character: CardTarget = { reach: 'character', character: 'c1' };
const thread: CardTarget = { reach: 'thread', thread: 't1' };
const board: CardTarget = { reach: 'board', board: 'b1' };
const reaching = (key: string, reaches: CardRules['reaches'], stack?: number): CardRules => ({
  ...base, key, name: `Test ${key}`, rarity: 'legendary', reaches, lasts: { unit: 'day', count: 1 }, ...(stack ? { stack } : {}),
  canApply: (t, e, _config, now) => landsOn({ key, reaches, stack }, t, e, now),
});

test('a card lands only on a reach it lists, a post unless it says', () => {
  assert.equal(landsOn({ key: 'plain' }, post, []).ok, true);
  assert.deepEqual(landsOn({ key: 'plain' }, character, []), { ok: false, why: 'this card lands on a post' });
  const sparkle = { key: 'sparkle', reaches: ['character'] as const };
  assert.equal(landsOn(sparkle, character, []).ok, true);
  assert.deepEqual(landsOn(sparkle, post, []), { ok: false, why: 'this card lands on a character' });
  assert.deepEqual(landsOn({ key: 'both', reaches: ['character', 'thread'] }, board, []), { ok: false, why: 'this card lands on a character or a thread' });
  // A spun thread's opening Act is a post for every card; an Act that is no post is still no post, whatever the card reaches.
  assert.equal(landsOn({ key: 'plain' }, { ...post, kind: 'spin' } as CardTarget, []).ok, true);
  assert.deepEqual(landsOn({ key: 'plain' }, { ...post, kind: 'edit' } as CardTarget, []), { ok: false, why: 'a card lands on a post' });
  assert.deepEqual(landsOn({ key: 'plain' }, { ...post, kind: 'card' } as CardTarget, []), { ok: false, why: 'a card lands on a post' });
});

test('a target\'s stack counts only the effects on that same target, never those above it', () => {
  const sparkle = reaching('sparkle', ['character', 'post']);
  // The author's Sparkle is above the post, not on it, so the post can still take one.
  const onAuthor: CardEffect = { card: 'sparkle', act: 'g1', reach: 'character', ends: soon };
  assert.equal(sparkle.canApply(post, [onAuthor]).ok, true);
  assert.deepEqual(sparkle.canApply(character, [onAuthor]), { ok: false, why: 'this character already carries that card' });
  assert.equal(sparkle.canApply(character, [{ ...onAuthor, ends: gone }]).ok, true, 'an ended effect holds no place');
  assert.deepEqual(sparkle.canApply(post, [{ card: 'sparkle', act: 'g2' }]), { ok: false, why: 'this post already carries that card' });
});

test('a board carries one board card at a time, refused until it ends', () => {
  const quake = reaching('quake', ['board']);
  const other = reaching('tremor', ['board']);
  const live: CardEffect = { card: 'tremor', act: 'b0', reach: 'board', ends: '2099-03-04T05:06:07.000Z' };
  assert.deepEqual(quake.canApply(board, [live]), { ok: false, why: 'this board already carries a board card until 2099-03-04 05:06 UTC' });
  assert.equal(quake.canApply(board, [{ ...live, ends: gone }]).ok, true);
  assert.equal(other.canApply(board, []).ok, true);
});

test('a target\'s effects are those above it, board then thread then character, then its own; live ones only above it', () => {
  const at = (act: string, ends?: string): CardEffect => ({ card: 'k', act, ...(ends ? { ends } : {}) });
  const above = { board: [at('b', soon)], thread: [at('t', soon), at('t-gone', gone)], character: [at('c', soon)] };
  const own = [at('p')];
  assert.deepEqual(effectsOnTarget(post, own, above).map((e) => [e.act, e.reach ?? 'post']), [['b', 'board'], ['t', 'thread'], ['c', 'character'], ['p', 'post']]);
  assert.deepEqual(effectsOnTarget(character, [at('c')], above).map((e) => e.act), ['b', 't', 'c']);
  assert.deepEqual(effectsOnTarget(thread, [at('t')], above).map((e) => e.act), ['b', 't']);
  assert.deepEqual(effectsOnTarget(board, [at('b')], above).map((e) => e.act), ['b']);
});

test('a ward turns away casts on its own target only, never one on a target beside it', () => {
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'legendary' }, ends: soon, reach: 'character' };
  // A ward on the author is above the post, not on it.
  assert.equal(decidePlay(plain, settings, post, [ward], {}, '').ok, true);
});

test('a card is set face down on a post alone', () => {
  assert.match((decideSet(snare, settings, character, [], {}, []) as { why: string }).why, /set face down on a post/);
});

test('a span is read as Postgres compares intervals: a month as 30 days', () => {
  assert.equal(spanMs({ unit: 'month', count: 1 }), spanMs({ unit: 'day', count: 30 }));
  assert.ok(spanMs({ unit: 'month', count: 1 }) < spanMs({ unit: 'day', count: 31 }));
  assert.equal(spanMs({ unit: 'week', count: 1 }), spanMs({ unit: 'day', count: 7 }));
  assert.equal(spanMs({ unit: 'minute', count: 90 }), 90 * 60_000);
});

test('a board card with a malformed end, or none, is still refused, saying it holds until it ends', () => {
  const quake = reaching('quake', ['board']);
  assert.equal(refusalTime('garbage'), 'it ends');
  assert.deepEqual(quake.canApply(board, [{ card: 'tremor', act: 'b0', reach: 'board', ends: 'garbage' }]), { ok: false, why: 'this board already carries a board card until it ends' });
  assert.deepEqual(quake.canApply(board, [{ card: 'tremor', act: 'b0', reach: 'board' }]), { ok: false, why: 'this board already carries a board card until it ends' });
});

test('a stack beyond a post is said of its own target', () => {
  const two = reaching('sparkle', ['character'], 2);
  const on = (act: string): CardEffect => ({ card: 'sparkle', act, reach: 'character', ends: soon });
  assert.equal(two.canApply(character, [on('a')]).ok, true);
  assert.deepEqual(two.canApply(character, [on('a'), on('b')]), { ok: false, why: 'this character already carries 2 of that card, the most it takes' });
});

test('a ward on a character turns away a cast on that character', () => {
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'legendary' }, ends: soon, reach: 'character' };
  const onCharacter = reaching('sparkle', ['character']);
  assert.deepEqual(decidePlay(onCharacter, settings, character, [ward], {}, '', { nameOf: names }), { ok: false, why: 'this character\'s Test Shield turns away cards up to legendary' });
});

test('a card\'s landing may read its checked configuration, and a landing refusal still comes before a configuration\'s', () => {
  const said: unknown[] = [];
  const words: CardRules<{ word: string }> = {
    key: 'words', name: 'Words', alignment: 'pepperoni', rarity: 'common', playPrice: () => 0,
    canApply: (target, _effects, config) => {
      said.push(config);
      if (target.reach !== 'post' || !isPost(target.kind)) return refuse('a post');
      return config && !target.text.includes(config.word) ? refuse('that word is not in this post') : ok(undefined);
    },
    validateConfig: (c) => typeof (c as { word?: unknown })?.word === 'string' ? ok({ word: (c as { word: string }).word.trim() }) : refuse('a word'),
  };
  const on = { ...post, text: 'my cats' };
  assert.deepEqual(decidePlay(words as CardRules, settings, on, [], { word: ' cats ' }, ''), { ok: true, value: { price: 0, config: { word: 'cats' }, message: '' } });
  assert.deepEqual(said.at(-1), { word: 'cats' }, 'it is given the configuration as the card checked it');
  assert.deepEqual(decidePlay(words as CardRules, settings, on, [], { word: 'dogs' }, ''), { ok: false, why: 'that word is not in this post' });
  assert.deepEqual(decidePlay(words as CardRules, settings, { ...on, kind: 'spin' }, [], {}, ''), { ok: false, why: 'a word' }, "a spin is a post, so landing passes and the card's own configuration check speaks");
  assert.deepEqual(decidePlay(words as CardRules, settings, { ...on, kind: 'edit' }, [], {}, ''), { ok: false, why: 'a post' }, 'landing first, as before');
  assert.deepEqual(decidePlay(words as CardRules, settings, on, [], {}, ''), { ok: false, why: 'a word' });
});

test('staffConfigOf: the default as {}, else a valid staffConfigs pick at either edge of rng, else null', () => {
  assert.deepEqual(staffConfigOf(plain, () => 0), {}, 'a card whose validateConfig({}) passes is played as {}');
  assert.equal(staffConfigOf(inky, () => 0), null, 'a card with no default and no staffConfigs is not offered');
  const stocked: CardRules = { ...inky, staffConfigs: [{ ink: 'red' }, { ink: 'blue' }] };
  for (const edge of [0, 0.9999999999]) assert.deepEqual(staffConfigOf(stocked, () => edge), { ink: 'red' }, `rng ${edge} lands on a config the card accepts (the invalid one is never picked)`);
  assert.equal(staffConfigOf({ ...inky, staffConfigs: [{ ink: 'blue' }] }, () => 0), null, 'staffConfigs the card itself refuses leave nothing to play');
});

test('staffOffers: a cast card that carries a gimmick is never offered, and is again without it', () => {
  const earner: CardRules = { ...plain, reaches: ['character'], lasts: { unit: 'hour', count: 36 }, gimmick: { kind: 'earn', quadrants: ['calmPositive'], by: 0.1 } };
  assert.equal(staffOffers(earner), false, 'a staff character\'s Acts are not settled, so an earn a persona cast would never be paid');
  const { gimmick: _gone, ...bare } = earner;
  assert.equal(staffOffers(bare as CardRules), true, 'the same card without the earn');
});

test('staffOffers: a card with a duel is never offered, and is again without it', () => {
  const dueler: CardRules = { ...plain, reaches: ['character'], duel: { banDays: 3, restDays: 7 } };
  assert.equal(staffOffers(dueler), false, 'a staff character can be neither side of a duel');
  const { duel: _gone, ...bare } = dueler;
  assert.equal(staffOffers(bare as CardRules), true, 'the same card without the duel');
});

test('staffOffers: a set card with a ride outcome is never offered, and is again without it', () => {
  const rider: CardRules = { ...snare, trap: { trigger: { on: 'cast' }, outcome: { kind: 'ride', share: 0.5 } } };
  assert.equal(staffOffers(rider), false, 'a staff character has no wallet and its Acts are not settled');
  assert.equal(staffOffers(snare), true, 'the same card without its outcome');
});

test('staffOffers: a set card with a refund outcome is offered, and one with a ride outcome is not', () => {
  const refunder: CardRules = { ...snare, trap: { trigger: { on: 'cast' }, outcome: { kind: 'refund' } } };
  assert.equal(staffOffers(refunder), true);
  assert.equal(staffOffers({ ...snare, trap: { trigger: { on: 'cast' }, outcome: { kind: 'ride', share: 0.5 } } }), false);
});

test('decideSet of a refund set card needs no quadrant, and a ride without every still does', () => {
  const refunder: CardRules = { ...snare, key: 'refunder', trap: { trigger: { on: 'cast' }, match: { upTo: 'common' }, outcome: { kind: 'refund' } }, catches: undefined, validateConfig: () => ok({}) };
  assert.deepEqual(decideSet(refunder, settings, post, [], {}, []), { ok: true, value: { price: 0, config: {} } });
  const rider: CardRules = { ...refunder, trap: { trigger: { on: 'cast' }, match: { upTo: 'common' }, outcome: { kind: 'ride', share: 0.5 } } };
  assert.throws(() => decideSet(rider, settings, post, [], {}, []), /names no quadrant/);
});

test('staffOffers offers a lockout set card, and decideSet of it needs no quadrant', () => {
  const locker: CardRules = { ...snare, key: 'locker', trap: { trigger: { on: 'cast' }, match: { upTo: 'common' }, outcome: { kind: 'lockout', hours: 24 } }, catches: undefined, validateConfig: () => ok({}) };
  assert.equal(staffOffers(locker), true);
  assert.deepEqual(decideSet(locker, settings, post, [], {}, []), { ok: true, value: { price: 0, config: {} } });
});

test('staffOffers: a card with staffOptions and no default is offered, and a card with neither is not', () => {
  const options = { prompt: 'Pick an ink.', schema: { type: 'object', properties: { ink: { type: 'string' } }, required: ['ink'], additionalProperties: false } };
  assert.equal(staffOffers(inky), false, 'no default, no staffConfigs, no staffOptions');
  assert.equal(staffOffers({ ...inky, staffOptions: options }), true, 'the persona chooses, so there is something to play');
  assert.equal(staffOffers({ ...inky, staffConfigs: [{ ink: 'red' }] }), true, 'the fallback list alone still offers it');
  assert.equal(staffOffers(plain), true, 'a default alone offers it');
  assert.equal(staffOffers(hallway), false, 'a set card that springs on a visit is never offered: a Mod Bot visits only players\' posts');
  assert.equal(staffOffers({ ...plain, needsMessage: 'an appeal needs words' }), false, 'a card that needs a message is never offered: a persona plays with none');
  assert.equal(staffOffers({ ...snare, staffOptions: options }), true, 'a set card that springs on a cast is offered with its options');
});

// Conditions on a Move's quote trigger (quote-conditions design, sections 1, 2 and 4).
const moveable = { ...post, text: 'The punchline was funny, honestly.' } as const satisfies CardTarget;
const who = (characters: string[], except = false) => ({ except, characters });
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const refusalOf = (v: unknown) => (v as { ok: false; why: string }).why;

test('decideSet returns the conditions a Move was set with, and none it was not', () => {
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], {}), { ok: true, value: { price: 0, config: { ink: 'red' } } });
  const all = decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { says: 'nice try', passage: 'the  punchline', who: who([A, B], true) });
  assert.deepEqual(all, { ok: true, value: { price: 0, config: { ink: 'red' }, phrase: 'nice try', passage: 'the  punchline', who: { except: true, characters: [A, B] } } });
  assert.equal(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { passage: 'punchline was funny' }).ok, true, 'the matcher is the loose one');
  assert.equal(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { who: who([A]) }).ok, true, 'naming one character, the acting one included, is accepted without a word');
});

test('decideSet refuses conditions on a set card, in plain words', () => {
  for (const c of [{ says: 'x' }, { passage: 'punchline' }, { who: who([A]) }]) {
    assert.deepEqual(decideSet(snare, settings, moveable, [], { card: 'inky' }, [inky], c), { ok: false, why: 'Test Snare takes no conditions' });
    assert.deepEqual(decideSet(watcher, settings, moveable, [], {}, [], c), { ok: false, why: 'Test Watcher takes no conditions' });
  }
  assert.equal(decideSet(snare, settings, moveable, [], { card: 'inky' }, [inky], {}).ok, true);
});

test('a Says on a card with its own phrase is refused; its phrase stays the card\'s', () => {
  assert.deepEqual(decideSet(glue, settings, moveable, [], { phrase: 'soon' }, [glue], { says: 'later' }), { ok: false, why: 'Test Glue already waits for its own phrase' });
  assert.deepEqual(decideSet(glue, settings, moveable, [], { phrase: 'soon' }, [glue], {}), { ok: true, value: { price: 0, config: { phrase: 'soon' }, phrase: 'soon' } });
  const withPassage = decideSet(glue, settings, moveable, [], { phrase: 'soon' }, [glue], { passage: 'punchline' });
  assert.deepEqual(withPassage, { ok: true, value: { price: 0, config: { phrase: 'soon' }, phrase: 'soon', passage: 'punchline' } });
});

test('a Says or a passage that is blank, has no letter or digit, or is too long is refused', () => {
  for (const bad of ['', '   ', '...', '?! -']) {
    assert.match(refusalOf(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { says: bad })), /^what they say needs a letter or a digit/, JSON.stringify(bad));
    assert.match(refusalOf(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { passage: bad })), /^the passage needs a letter or a digit/, JSON.stringify(bad));
  }
  const long = 'x'.repeat(SET_PHRASE_MOST + 1);
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { says: long }), { ok: false, why: `what they say is at most ${SET_PHRASE_MOST} characters` });
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { passage: long }), { ok: false, why: `the passage is at most ${SET_PHRASE_MOST} characters` });
  assert.equal(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { says: 'é'.repeat(SET_PHRASE_MOST) }).ok, true);
});

test('a passage that is not in the post\'s words is refused', () => {
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { passage: 'the setup' }), { ok: false, why: 'that passage is not in this post\'s words' });
  assert.deepEqual(decideSet(inky, settings, { ...moveable, text: '' }, [], { ink: 'red' }, [inky], { passage: 'punchline' }), { ok: false, why: 'that passage is not in this post\'s words' });
});

test('a Who with no characters, more than five, or one twice is refused, and none of it reads who owns a character', () => {
  const ids = [1, 2, 3, 4, 5, 6].map((n) => `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`);
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { who: who([]) }), { ok: false, why: 'name at least one character, or choose anyone' });
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { who: who(ids) }), { ok: false, why: 'name at most 5 characters' });
  assert.equal(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { who: who(ids.slice(0, 5)) }).ok, true);
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { who: who([A, B, A], true) }), { ok: false, why: 'name each character once' });
  // An id is the same id in either case: the UUID check accepts both.
  assert.deepEqual(decideSet(inky, settings, moveable, [], { ink: 'red' }, [inky], { who: who(['abcdefab-1111-4111-8111-111111111111', 'ABCDEFAB-1111-4111-8111-111111111111'], true) }), { ok: false, why: 'name each character once' });
});

test('a card that writes is refused in plain words where the instance runs no old voice, and decided as any card where it does', () => {
  const sentence = "The old voice isn't running on this forum, so this card can't be played.";
  assert.deepEqual(decidePlay(writer, { oldVoice: false } as Settings, post, [], {}, ''), { ok: false, why: sentence });
  assert.equal(decidePlay(writer, { oldVoice: true } as Settings, post, [], {}, '').ok, true);
  assert.equal(decidePlay(plain, { oldVoice: false } as Settings, post, [], {}, '').ok, true, 'a card that does not write is unaffected');
  assert.equal(decidePlay(writer, {} as Settings, post, [], {}, '').ok, true, 'settings that say nothing about the old voice do not withhold');
  assert.deepEqual(decideSet(writer, { oldVoice: false } as Settings, post, [], {}, [writer]), { ok: false, why: sentence });
  // Where the old voice runs, it is still never set face down: a card that writes is cast face up.
  assert.deepEqual(decideSet(writer, { oldVoice: true } as Settings, post, [], {}, [writer]), { ok: false, why: `${writer.name} writes, so it is played face up and never set face down` });
  const user: CardRules = { ...writer, key: 'user', play: 'use', lasts: { unit: 'day', count: 1 } };
  assert.deepEqual(decideUse(user, { oldVoice: false } as Settings, post, [], {}, ''), { ok: false, why: sentence });
});

const wardOf = (gimmick: object, over: Partial<CardEffect> = {}): CardEffect => ({ card: 'shield', act: 'w', gimmick, ends: soon, ...over } as CardEffect);
const pep: CardRules = { ...cast('pep', 'common'), alignment: 'pepperoni' };
const sweet: CardRules = { ...cast('sweet', 'common'), alignment: 'sweet' };

test('a ward turns away by rarity, by flavor and by name, each in its own words', () => {
  assert.deepEqual(decidePlay(plain, settings, post, [wardOf({ kind: 'ward', upTo: 'uncommon' })], {}, '', { nameOf: names }), { ok: false, why: "this post's Test Shield turns away cards up to uncommon" });
  assert.deepEqual(decidePlay(plain, settings, post, [wardOf({ kind: 'ward', flavors: ['salty'] })], {}, '', { nameOf: names }), { ok: false, why: "this post's Test Shield turns away Salty cards" });
  assert.equal(decidePlay(sweet, settings, post, [wardOf({ kind: 'ward', flavors: ['salty'] })], {}, '').ok, true, 'a Sweet card passes a Salty ward');
  // Pepperoni is its own flavor: a Salty ward lets it through, and a ward can name it.
  assert.equal(decidePlay(pep, settings, post, [wardOf({ kind: 'ward', flavors: ['salty'] })], {}, '').ok, true);
  assert.deepEqual(decidePlay(pep, settings, post, [wardOf({ kind: 'ward', flavors: ['pepperoni'] })], {}, '', { nameOf: names }), { ok: false, why: "this post's Test Shield turns away Pepperoni cards" });
  assert.deepEqual(decidePlay(plain, settings, post, [wardOf({ kind: 'ward', cards: ['plain'] })], {}, '', { nameOf: names }), { ok: false, why: "this post's Test Shield turns away Test plain" });
  assert.equal(decidePlay(grand, settings, post, [wardOf({ kind: 'ward', cards: ['plain'] })], {}, '').ok, true);
});

test('wardTurnsAway reads rarity, printed flavor and key', () => {
  assert.equal(wardTurnsAway({ kind: 'ward', upTo: 'common' }, plain), true);
  assert.equal(wardTurnsAway({ kind: 'ward', upTo: 'common' }, grand), false);
  assert.equal(wardTurnsAway({ kind: 'ward', flavors: ['sweet'] }, plain), false);
  assert.equal(wardTurnsAway({ kind: 'ward', cards: ['grand'] }, grand), true);
});

test('a ward on a thread does not refuse a cast on a post under it', () => {
  const onThread = wardOf({ kind: 'ward', upTo: 'legendary' }, { reach: 'thread' });
  assert.equal(decidePlay(plain, settings, post, [onThread], {}, '').ok, true);
});

const toll = (add: number, over: Partial<CardEffect> = {}): CardEffect => wardOf({ kind: 'price', flavors: ['salty'], add }, { reach: 'thread', ...over });
const priced: CardRules = { ...plain, playPrice: () => 50 };

test('a price effect on a thread raises a Salty cast on a post under it, and leaves a Sweet one alone', () => {
  const salty = decidePlay(priced, settings, post, [toll(200)], {}, '');
  assert.deepEqual(salty.ok && salty.value.price, 250);
  const calm = decidePlay({ ...priced, alignment: 'sweet' }, settings, post, [toll(200)], {}, '');
  assert.deepEqual(calm.ok && calm.value.price, 50);
  const two = decidePlay(priced, settings, post, [toll(200), toll(30, { act: 'x' })], {}, '');
  assert.deepEqual(two.ok && two.value.price, 280, 'live price effects add');
  const ended = decidePlay(priced, settings, post, [toll(200, { ends: gone })], {}, '');
  assert.deepEqual(ended.ok && ended.value.price, 50, 'an ended one adds nothing');
});

test('a price surcharges a Pepperoni cast only where a price effect names Pepperoni', () => {
  const pepPriced: CardRules = { ...priced, alignment: 'pepperoni' };
  const saltyOnly = decidePlay(pepPriced, settings, post, [toll(200)], {}, '');
  assert.deepEqual(saltyOnly.ok && saltyOnly.value.price, 50, 'a Salty price effect leaves Pepperoni alone');
  const named = decidePlay(pepPriced, settings, post, [wardOf({ kind: 'price', flavors: ['pepperoni'], add: 200 }, { reach: 'thread' })], {}, '');
  assert.deepEqual(named.ok && named.value.price, 250, 'a price effect naming Pepperoni raises it');
  const salty = decidePlay(priced, settings, post, [wardOf({ kind: 'price', flavors: ['pepperoni'], add: 200 }, { reach: 'thread' })], {}, '');
  assert.deepEqual(salty.ok && salty.value.price, 50, 'and a Salty cast is not raised by it');
});

test('a price effect on the thread above a post reaches the cast through effectsOnTarget', () => {
  const above = { board: [], thread: [toll(200)], character: [] };
  const effects = effectsOnTarget(post, [], above);
  assert.equal(effects.length, 1);
  const cast = decidePlay(priced, settings, post, effects, {}, '');
  assert.deepEqual(cast.ok && cast.value.price, 250);
});

test('a price is never below zero, and a use or a set takes no surcharge', () => {
  const cheap = decidePlay(plain, settings, post, [toll(-500)], {}, '');
  assert.deepEqual(cheap.ok && cheap.value.price, 0);
  const own: CardRules = { ...shield, alignment: 'salty', playPrice: () => 50 };
  const used = decideUse(own, settings, post, [toll(200)], {}, '');
  assert.deepEqual(used.ok && used.value.price, 50);
  const set = decideSet(inky, settings, post, [toll(200)], { ink: 'red' }, [inky]);
  assert.deepEqual(set.ok && set.value.price, 0);
});

test('a set card names, or matches, only cards at or below its own rarity', () => {
  assert.deepEqual(decideSet(snare, settings, post, [], { card: 'grand' }, [grand, snare]), { ok: false, why: 'Test Snare names cards up to uncommon' });
  assert.equal(decideSet(snare, settings, post, [], { card: 'inky' }, [inky, snare]).ok, true);
  const net = (upTo: CardRules['rarity']): CardRules => ({ ...snare, key: 'net', name: 'Test Net', catches: undefined, trap: { trigger: { on: 'cast' }, match: { upTo } } });
  assert.deepEqual(decideSet(net('rare'), settings, post, [], {}, []), { ok: false, why: 'Test Net names cards up to uncommon' });
  assert.equal(decideSet(net('uncommon'), settings, post, [], {}, []).ok, true);
  const salty: CardRules = { ...net('common'), trap: { trigger: { on: 'cast' }, match: { flavors: ['salty'] } } };
  assert.equal(decideSet(salty, settings, post, [], {}, []).ok, true);
});

test('a set card with no trap is refused', () => {
  const none: CardRules = { ...watcher, trap: undefined };
  assert.deepEqual(decideSet(none, settings, post, [], {}, []), { ok: false, why: 'Test Watcher has no trap to spring' });
});

test('a gift splits into the overhead, rounded up, and what arrives', () => {
  assert.deepEqual(giftSplit(10, 25), { overhead: 3, arrives: 7 });
  assert.deepEqual(giftSplit(25, 25), { overhead: 7, arrives: 18 });
  assert.deepEqual(giftSplit(50, 25), { overhead: 13, arrives: 37 });
  assert.deepEqual(giftSplit(100, 25), { overhead: 25, arrives: 75 });
  assert.deepEqual(giftSplit(10, 0), { overhead: 0, arrives: 10 });
  assert.deepEqual(giftSplit(10, 100), { overhead: 10, arrives: 0 });
  // Every overhead and every amount up to a wallet's cap: the overhead is the integer ceiling, and the parts add up.
  for (let pct = 0; pct <= 100; pct++) {
    for (let amount = 1; amount <= 600; amount++) {
      const { overhead, arrives } = giftSplit(amount, pct);
      const exact = Math.floor((amount * pct + 99) / 100);
      if (overhead !== exact || overhead + arrives !== amount || overhead < 0 || overhead > amount) assert.fail(`${amount} at ${pct}%: ${overhead} + ${arrives}`);
    }
  }
});

test('the open drive is the one whose close is after now, with its plays', () => {
  const play = (act: string, drive: string, closes: string): CardEffect => ({ card: 'appeal', act, drive, closes });
  const a = play('a', 'a', gone);
  const b1 = play('b', 'b', soon);
  const b2 = play('c', 'b', soon);
  const open = openDrive([a, b1, b2, { card: 'other', act: 'z' }], 'appeal', new Date());
  assert.equal(open?.id, 'b');
  assert.equal(open?.closes, soon);
  assert.deepEqual(open?.plays, [b1, b2]);
  assert.equal(openDrive([a], 'appeal', new Date()), undefined, 'every drive has closed');
  assert.equal(openDrive([b1], 'other', new Date()), undefined, 'another card has none');
  assert.equal(openDrive([], 'appeal', new Date()), undefined);
  // A drive closing at this very moment has closed; a play of the card with no drive is no drive's.
  const now = new Date();
  assert.equal(openDrive([play('d', 'd', now.toISOString())], 'appeal', now), undefined, 'a drive is open only before its close');
  assert.equal(openDrive([{ card: 'appeal', act: 'e' }], 'appeal', now), undefined, 'a play with no drive');
  // Another drive's plays, open by a stale close the server would never give, are not the open drive's.
  const stray = play('f', 'f', soon);
  assert.deepEqual(openDrive([b1, stray, b2], 'appeal', new Date())?.plays, [b1, b2]);
});

// A card that needs words (`needsMessage`): the refusal is the card's own words, said after the landing and the configuration, and only for a blank message.
test('a card that needs a message refuses a blank one in its own words, after the landing and the configuration', () => {
  const appeal: CardRules = { ...cast('appeal', 'uncommon'), needsMessage: 'an appeal needs a sob story' };
  assert.deepEqual(decidePlay(appeal, settings, post, [], {}, ''), { ok: false, why: 'an appeal needs a sob story' });
  assert.deepEqual(decidePlay(appeal, settings, post, [], {}, undefined), { ok: false, why: 'an appeal needs a sob story' });
  assert.deepEqual(decidePlay(appeal, settings, post, [], {}, '   \n '), { ok: false, why: 'an appeal needs a sob story' }, 'a message of spaces is blank');
  assert.equal(decidePlay(appeal, settings, post, [], {}, 'Please.').ok, true);
  // The landing is said first, then the configuration, then the message.
  assert.match((decidePlay(appeal, settings, post, [{ card: 'appeal', act: 'x' }], {}, '') as { why: string }).why, /already carries/);
  const picky: CardRules = { ...inky, needsMessage: 'say something' };
  assert.deepEqual(decidePlay(picky, settings, post, [], { ink: 'blue' }, ''), { ok: false, why: 'the ink is red' });
  // A card that does not need one plays with none, and a Use that needs one is held to it too.
  assert.equal(decidePlay(plain, settings, post, [], {}, '').ok, true);
  assert.deepEqual(decideUse({ ...shield, needsMessage: 'say something' }, settings, post, [], {}, ''), { ok: false, why: 'say something' });
});

// A drive card refuses a play on its open drive only when that drive holds `stack` plays: a drive that has closed holds none (Jimmy Wails plan, Task 6).
test('a drive card is full by its open drive\'s plays, never by the post\'s plays of earlier drives', () => {
  const drive: CardRules = {
    ...base, key: 'drivey', name: 'Test Drivey', rarity: 'uncommon', stack: 3,
    drive: { lasts: { unit: 'day', count: 7 }, gifts: ['g'], overhead: 'o' },
    canApply: (t, e, _config, now) => {
      const lands = landsOn({ key: 'drivey', reaches: ['post'], stack: Number.MAX_SAFE_INTEGER }, t, e, now);
      if (!lands.ok) return lands;
      const open = openDrive(e, 'drivey', now ?? new Date());
      return open && open.plays.length >= 3 ? refuse('this post\'s drive already carries 3 appeals') : lands;
    },
  };
  const play = (act: string, drive: string, closes: string): CardEffect => ({ card: 'drivey', act, drive, closes });
  const open = [play('a', 'a', soon), play('b', 'a', soon)];
  assert.equal(decidePlay(drive, settings, post, open, {}, '').ok, true, 'a third play joins the open drive');
  assert.deepEqual(decidePlay(drive, settings, post, [...open, play('c', 'a', soon)], {}, ''), { ok: false, why: 'this post\'s drive already carries 3 appeals' }, 'a fourth is refused');
  const closed = [play('a', 'a', gone), play('b', 'a', gone), play('c', 'a', gone)];
  assert.equal(decidePlay(drive, settings, post, closed, {}, '').ok, true, 'a play after the close opens another drive');
  assert.equal(decidePlay(drive, settings, post, [...closed, ...open], {}, '').ok, true, 'earlier closed drives do not count against the open one');
});

test('a Move that writes, needs a message, draws or runs a drive is cast face up only, and decideSet refuses it in plain words', () => {
  const needy: CardRules = { ...cast('needy', 'common'), needsMessage: 'say why' };
  const dealer: CardRules = { ...cast('dealer', 'common'), draws: ['a', 'b'] };
  const driver: CardRules = { ...cast('driver', 'common'), drive: { lasts: { unit: 'day', count: 7 }, gifts: ['g'], overhead: 'o' } };
  for (const card of [writer, needy, dealer, driver]) assert.equal(faceUpOnly(card), true, `${card.key} is face up only`);
  assert.equal(faceUpOnly(plain), false);
  assert.equal(faceUpOnly(cutter), true, 'a card that replies is face up only, so the play form offers it no Set face down switch');
  for (const card of [needy, dealer, driver]) assert.deepEqual(decideSet(card, settings, post, [], {}, [card]), { ok: false, why: `${card.name} is played face up and never set face down` });
  assert.deepEqual(decideSet(writer, settings, post, [], {}, [writer]), { ok: false, why: `${writer.name} writes, so it is played face up and never set face down` });
  assert.equal(decideSet(plain, settings, post, [], {}, [plain]).ok, true);
});

// A skim card as the engine reads one (Mooch's kind, in test-world words): a quadrant in its checked configuration.
const quadrants = ['excitedPositive', 'calmPositive', 'excitedNegative', 'boredNegative'];
const takeQuadrant = (c: unknown) => (quadrants.includes((c as { quadrant?: string } | null)?.quadrant as string) ? ok({ quadrant: (c as { quadrant: never }).quadrant }) : refuse('choose a quadrant'));
const leech: CardRules<{ quadrant: never }> = {
  ...base, key: 'leech', name: 'Test Leech', rarity: 'uncommon', skim: { share: 0.1 }, lasts: { unit: 'week', count: 1 }, stack: 4,
  canApply: (t, e, config, now) => { const lands = landsOn({ key: 'leech', stack: 4 }, t, e, now); return lands.ok && config ? quadrantFree({ key: 'leech' }, t, e, config.quadrant, now) : lands; },
  validateConfig: takeQuadrant as CardRules<{ quadrant: never }>['validateConfig'],
};

test('a cast on a post with a time up is refused a second copy while live, and lands again after its end', () => {
  const veil: CardRules = { ...cast('veil', 'rare'), veil: 'author', lasts: { unit: 'day', count: 3 } };
  const live: CardEffect = { card: 'veil', act: 'a', ends: soon };
  const ended: CardEffect = { card: 'veil', act: 'a', ends: gone };
  assert.deepEqual(decidePlay(veil, settings, post, [live], undefined, ''), { ok: false, why: 'this post already carries that card' });
  assert.equal(decidePlay(veil, settings, post, [ended], undefined, '').ok, true);
});

test('a skim card whose validator drops the quadrant is a fault in the card, thrown and never a refusal', () => {
  const dropped: CardRules = { ...leech as CardRules, validateConfig: () => ok({}) };
  assert.throws(() => decidePlay(dropped, settings, post, [], { quadrant: 'excitedPositive' }, ''), /card leech/);
  assert.equal(decidePlay(leech as CardRules, settings, post, [], { quadrant: 'excitedPositive' }, '').ok, true);
  // A bad configuration is the caster's, and a refusal.
  assert.deepEqual(decidePlay(leech as CardRules, settings, post, [], {}, ''), { ok: false, why: 'choose a quadrant' });
});

test('a card that scores as a class throws where its validator drops the class, and decides where it names one', () => {
  const takeClass = (c: unknown) => (typeof (c as { class?: unknown } | null)?.class === 'string' && (c as { class: string }).class !== '' ? ok({ class: (c as { class: string }).class }) : refuse('choose the class'));
  const off: CardRules = { ...cast('off', 'rare'), reaches: ['character'], scoresAs: true, lasts: { unit: 'day', count: 2 }, validateConfig: takeClass, canApply: (t, e, _config, now) => landsOn({ key: 'off', reaches: ['character'] }, t, e, now) };
  const who = { reach: 'character', character: 'c' } as const satisfies CardTarget;
  assert.equal(decidePlay(off, settings, who, [], { class: 'k' }, '').ok, true);
  assert.deepEqual(decidePlay(off, settings, who, [], {}, ''), { ok: false, why: 'choose the class' });
  for (const dropped of [{}, { class: '' }, { class: 5 }]) assert.throws(() => decidePlay({ ...off, validateConfig: () => ok(dropped) }, settings, who, [], { class: 'k' }, ''), /card off/, JSON.stringify(dropped));
});

test('quadrantFree refuses the same quadrant of the same card on the post, and lets another, an ended play and a play above the post through', () => {
  const live = (quadrant: string, more: Partial<CardEffect> = {}): CardEffect => ({ card: 'leech', act: 'm', ends: soon, quadrant: quadrant as never, ...more });
  const free = (effects: CardEffect[], quadrant: string) => quadrantFree({ key: 'leech' }, post, effects, quadrant as never, new Date());
  assert.deepEqual(free([live('excitedPositive')], 'excitedPositive'), { ok: false, why: 'this post already carries that card for that quadrant' });
  assert.equal(free([live('excitedPositive')], 'calmPositive').ok, true);
  assert.equal(free([live('excitedPositive', { ends: gone })], 'excitedPositive').ok, true);
  assert.equal(free([live('excitedPositive', { reach: 'thread' })], 'excitedPositive').ok, true);
  assert.equal(free([live('excitedPositive', { card: 'other' })], 'excitedPositive').ok, true);
  // Through the card's own canApply: a second Leech on the same quadrant is refused, on another it lands, and with no configuration only the stack is read.
  const first = live('excitedPositive');
  assert.deepEqual(decidePlay(leech as CardRules, settings, post, [first], { quadrant: 'excitedPositive' }, ''), { ok: false, why: 'this post already carries that card for that quadrant' });
  assert.equal(decidePlay(leech as CardRules, settings, post, [first], { quadrant: 'calmPositive' }, '').ok, true);
  assert.equal(leech.canApply(post, [first]).ok, true);
});

test('a ride trap names its quadrant in its configuration: a card that drops it throws in decideSet, and the name checks stand', () => {
  const ride: CardRules = { ...snare, key: 'ride-set', name: 'Test Ride', trap: { trigger: { on: 'cast' }, outcome: { kind: 'ride', share: 1 } }, validateConfig: (c) => ok({ card: (c as { card: string }).card, quadrant: (c as { quadrant: string }).quadrant }) };
  const named = { card: 'inky', quadrant: 'excitedPositive' };
  assert.equal(decideSet(ride, settings, post, [], named, [inky]).ok, true);
  for (const quadrant of [undefined, 'spicy', 5]) assert.throws(() => decideSet(ride, settings, post, [], { card: 'inky', quadrant }, [inky]), /card ride-set/, String(quadrant));
  assert.match((decideSet(ride, settings, post, [], { ...named, card: 'grand' }, [grand]) as { why: string }).why, /names cards up to uncommon/);
  assert.match((decideSet(ride, settings, post, [], { ...named, card: 'shield' }, [shield]) as { why: string }).why, /names a card that is cast on a post/);
  assert.match((decideSet(ride, settings, post, [], { ...named, card: 'nothing' }, [inky]) as { why: string }).why, /names a card that is cast on a post/);
  // A catching trap has no outcome and needs no quadrant.
  assert.equal(decideSet(snare, settings, post, [], { card: 'inky' }, [inky]).ok, true);
});

test('a ride with every beside a match needs no quadrant and no catch; without every the quadrant guard still stands', () => {
  const trap = (outcome: { kind: 'ride'; share: number; every?: true }): CardRules => ({ ...snare, key: 'every-set', name: 'Test Every', catches: undefined, validateConfig: (c) => ok(c), trap: { trigger: { on: 'cast' }, match: { upTo: 'common' }, outcome } });
  const every = decideSet(trap({ kind: 'ride', share: 0.25, every: true }), settings, post, [], {}, [inky]);
  assert.equal(every.ok, true);
  const value = (every as { value: { price: number; catches?: string } }).value;
  assert.equal(value.price, 0);
  assert.equal(value.catches, undefined);
  assert.throws(() => decideSet(trap({ kind: 'ride', share: 0.25 }), settings, post, [], {}, [inky]), /card every-set has a ride and its checked configuration names no quadrant/);
});

test('a card\'s repairStaff is the persona\'s alone: a player\'s play with the same options is decided as given, never repaired', () => {
  const trimmed = { path: 'card.config.fixer.list', predicate: 'mostTwo', before: 3, after: 2 };
  const fixer: CardRules = {
    ...cast('fixer', 'common'),
    validateConfig: (c) => ((c as { list?: unknown[] }).list?.length ?? 0) <= 2 ? ok(c) : refuse('a play holds at most two'),
    repairStaff: (c, target, play) => ({ config: { list: (c as { list: unknown[] }).list.slice(0, 2), seen: target.text, play }, trims: [trimmed] }),
  };
  const target = { reach: 'post', act: 'p', kind: 'post', length: 3, text: 'abc', links: [] } as const satisfies CardTarget;
  const repaired = fixer.repairStaff!({ list: [1, 2, 3] }, target, 'cast');
  assert.deepEqual(repaired, { config: { list: [1, 2], seen: 'abc', play: 'cast' }, trims: [trimmed] });
  assert.equal(decidePlay(fixer, settings, target, [], { list: [1, 2, 3] }, '').ok, false, 'decidePlay never calls it');
  assert.equal(decidePlay(fixer, settings, target, [], repaired.config, '').ok, true);
});

// A surface card: its draws and washes are the card's to keep; the engine counts their cells and reads the limit from the settings.
const strokeOf = (input: unknown) => (typeof input === 'object' && input !== null && Array.isArray((input as { strokes?: unknown }).strokes) ? ok({ strokes: (input as { strokes: never[] }).strokes, payload: { kept: true } }) : refuse('draw some strokes'));
const washOf = (input: unknown) => ok({ cuts: ((input as { cuts: { draw: string; presses: [number, number][] }[] }).cuts).map((c) => ({ ...c, radius: 0.03, aspect: 1 })), payload: { kept: true } });
const wall: CardRules = { ...cast('wall', 'rare'), screenReads: [{ key: 'wall.limit', whole: true, min: 1, max: 100 }], surface: { limitKey: 'wall.limit', mostLive: 48, coats: { line: 20, most: 40 }, validateDraw: strokeOf, validateWash: (i) => (i === 'nothing' ? refuse('wash something') : washOf(i)) } };
const dab = { strokes: [{ width: 0.012, aspect: 1, points: [[0.505, 0.505]] }] };
const walled = { cardSettings: { 'wall.limit': 40 } } as unknown as Settings;

test('a draw is refused with the card\'s own words, and kept with its coat string and the limit from the settings', () => {
  assert.deepEqual(decideDraw(wall, walled, 'scribble'), { ok: false, why: 'draw some strokes' });
  const drawn = decideDraw(wall, walled, dab);
  assert.equal(drawn.ok, true);
  if (!drawn.ok) return;
  assert.deepEqual(drawn.value.payload, { kept: true });
  assert.equal(drawn.value.coats.length, 10000);
  assert.deepEqual(fromCoatString(drawn.value.coats), coatsOf(dab.strokes as never, { line: 20, most: 40 }), 'it decodes to the coats of its strokes');
  assert.equal(drawn.value.coats.indexOf('k'), 50 * 100 + 50, 'a dab lays one line (20 tenths) on its cell');
  assert.equal(drawn.value.most, 4000);
  const other = decideDraw(wall, { cardSettings: { 'wall.limit': 7 } } as unknown as Settings, dab);
  assert.equal(other.ok && other.value.most, 700);
});

test('a wash is refused with the card\'s own words, and names one entry per cut draw with what its presses take', () => {
  const none = new Map<string, unknown>();
  assert.deepEqual(decideWash(wall, walled, 'nothing', none), { ok: false, why: 'wash something' });
  const input = { cuts: [{ draw: 'd1', presses: [[0.505, 0.505]] }, { draw: 'd2', presses: [[0.2, 0.2], [0.21, 0.2]] }] };
  const washed = decideWash(wall, walled, input, none);
  assert.equal(washed.ok && washed.value.payload.kept, true);
  assert.ok(washed.ok);
  if (!washed.ok) return;
  assert.deepEqual(washed.value.takes.map((t) => t.draw), ['d1', 'd2']);
  assert.deepEqual(fromCoatString(washed.value.takes[0]!.takes), takesOf([[0.505, 0.505]], 0.03, 1));
  assert.equal(washed.value.takes[1]!.takes.length, 10000);
});

test('a wash that cuts one draw in two pieces (two of its groups) gives that draw one entry, its presses taken together', () => {
  const input = { cuts: [{ draw: 'd1', presses: [[0.3, 0.3]] }, { draw: 'd2', presses: [[0.2, 0.2]] }, { draw: 'd1', presses: [[0.305, 0.3]] }] };
  const washed = decideWash(wall, walled, input, new Map());
  assert.ok(washed.ok);
  if (!washed.ok) return;
  assert.deepEqual(washed.value.takes.map((t) => t.draw), ['d1', 'd2']);
  assert.deepEqual(fromCoatString(washed.value.takes[0]!.takes), takesOf([[0.3, 0.3], [0.305, 0.3]], 0.03, 1));
});

test('a card with no surface takes no draw and no wash, and a limit the settings do not hold is a fault', () => {
  assert.equal(decideDraw(plain, walled, dab).ok, false);
  assert.equal(decideWash(plain, walled, dab, new Map()).ok, false);
  assert.throws(() => decideDraw(wall, { cardSettings: {} } as unknown as Settings, dab), /wall\.limit/);
});

test('a surface card is played with its first draw, and refused without it; other cards are untouched', () => {
  const none = decidePlay(wall, walled, post, [], {}, '');
  assert.deepEqual(none, { ok: false, why: 'draw your tag first' });
  const played = decidePlay(wall, walled, post, [], {}, '', { first: dab });
  assert.equal(played.ok && played.value.draw?.most, 4000);
  assert.equal(played.ok && played.value.draw?.coats.indexOf('k'), 5050);
  assert.deepEqual(decidePlay(wall, walled, post, [], {}, '', { first: 'scribble' }), { ok: false, why: 'draw some strokes' });
  const plainPlay = decidePlay(plain, settings, post, [], {}, '');
  assert.equal(plainPlay.ok && plainPlay.value.draw, undefined);
});

test('a surface card is cast face up only: decideSet refuses it in the sentence the other face-up cards get', () => {
  assert.equal(faceUpOnly(wall), true);
  assert.deepEqual(decideSet(wall, walled, post, [], {}, [plain]), { ok: false, why: `${wall.name} is played face up and never set face down` });
});

test('a second play of a surface card is refused as a wall, in the words the database uses; other cards keep the stack\'s words', () => {
  const post: CardTarget = { reach: 'post', act: 'p', kind: 'post', length: 1, body: 'x', version: 'v', effects: [] } as unknown as CardTarget;
  const up = [{ card: 'wall', act: 'k1' }] as unknown as CardEffect[];
  assert.deepEqual(landsOn({ key: 'wall', surface: true }, post, up), { ok: false, why: 'This post is already a wall. Draw on it instead.' });
  assert.deepEqual(landsOn({ key: 'wall' }, post, up), { ok: false, why: 'this post already carries that card' });
  assert.equal(landsOn({ key: 'wall', surface: true }, post, []).ok, true);
});

// A Mod Bot's first draw on a surface card: staffConfigOf returns {} where validateConfig({}) accepts, so it never reaches staffConfigs; staffDrawOf does.
test('a surface card\'s fallback first draw is one of its staffConfigs that the card\'s own validateDraw accepts, chosen by the seed', () => {
  const stencils = [{ strokes: [{ width: 0.012, aspect: 1, points: [[0.505, 0.505]] }] }, { strokes: [{ width: 0.012, aspect: 1, points: [[0.205, 0.205]] }] }];
  const staffed: CardRules = { ...wall, staffConfigs: [...stencils, { strokes: 'junk' } as never] };
  assert.deepEqual(staffConfigOf(staffed, () => 0), {}, 'the play\'s configuration is still the default');
  assert.deepEqual(staffDrawOf(staffed, () => 0), stencils[0]);
  assert.deepEqual(staffDrawOf(staffed, () => 0.99), stencils[1], 'the junk entry is never chosen');
  assert.equal(staffDrawOf({ ...wall, staffConfigs: [{ strokes: 'junk' } as never] }, () => 0), null);
  assert.equal(staffDrawOf(plain, () => 0), null, 'a card with no surface has no draw');
  assert.equal(staffOffers(staffed), true);
  assert.equal(staffOffers({ ...wall }), false, 'a surface card with no draw to fall back on and no options is not offered');
  assert.equal(staffOffers({ ...wall, staffOptions: { prompt: 'p', schema: { type: 'object' } } }), true);
  assert.equal(staffOffers({ ...staffed, play: 'set' }), false, 'a surface card is played, never set');
});

const hush: CardRules = { ...base, key: 'hush', name: 'Test Hush', rarity: 'uncommon', play: 'use', gimmick: { kind: 'noQuote' }, lasts: { unit: 'day', count: 7 }, canApply: (t, e, _config, now) => landsOn({ key: 'hush' }, t, e, now) };

test('quoteStop finds a live no-quote on a post, and not an ended one or one on a thread', () => {
  const stop: CardEffect = { card: 'hush', act: 'h', gimmick: { kind: 'noQuote' }, ends: soon };
  assert.equal(quoteStop([stop])?.act, 'h');
  assert.equal(quoteStop([{ ...stop, reach: 'post' }])?.act, 'h');
  assert.equal(quoteStop([{ ...stop, ends: gone }]), undefined);
  assert.equal(quoteStop([{ ...stop, reach: 'thread' }]), undefined);
  assert.equal(quoteStop([{ card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' }, ends: soon }]), undefined);
  assert.equal(quoteStop([stop], new Date(Date.parse(soon) + 1000)), undefined, 'read on the clock it is given');
});

test('noQuoteWords names the post by its number where it is in the thread, and says so where it is not', () => {
  const ends = '2030-01-02T03:04:05.000Z';
  assert.equal(noQuoteWords('Test Hush', ends, 4), `post 4 carries Test Hush, so it cannot be quoted until ${refusalTime(ends)}; take that quote out and send again`);
  assert.equal(noQuoteWords('Test Hush', ends, null), `a post in another thread carries Test Hush, so it cannot be quoted until ${refusalTime(ends)}; take that quote out and send again`);
  assert.equal(noQuoteWords('Test Hush', undefined, 4), 'post 4 carries Test Hush, so it cannot be quoted until it ends; take that quote out and send again');
});

test('a no-quote is refused on a post that holds a live back, and accepted once the back has ended', () => {
  const back: CardEffect = { card: null, act: 'b', faceDown: true, ends: soon };
  assert.deepEqual(decideUse(hush, settings, post, [back], {}, ''), { ok: false, why: 'Test Hush stops quotes, and this post holds a card face down; take that card back first' });
  assert.equal(decideUse(hush, settings, post, [{ ...back, ends: gone }], {}, '').ok, true);
  assert.equal(decideUse(hush, settings, post, [], {}, '').ok, true);
  assert.equal(decideUse(shield, settings, post, [back], {}, '').ok, true, 'a ward is no no-quote');
});

test('a card is not set face down on a post with a live no-quote, and is once it has ended', () => {
  const stop: CardEffect = { card: 'hush', act: 'h', gimmick: { kind: 'noQuote' }, ends: soon };
  const why = `this post's Test Hush stops quotes until ${refusalTime(soon)}, so no card is set face down here until then`;
  assert.deepEqual(decideSet(snare, settings, post, [stop], { card: 'inky' }, [inky, hush]), { ok: false, why });
  assert.deepEqual(decideSet(inky, settings, post, [stop], { ink: 'red' }, [inky, hush]), { ok: false, why }, 'a Move too');
  assert.deepEqual(decideSet(watcher, settings, post, [stop], {}, [hush]), { ok: false, why }, 'a Reversal that springs on a visit too');
  assert.equal(decideSet(snare, settings, post, [{ ...stop, ends: gone }], { card: 'inky' }, [inky, hush]).ok, true);
  assert.match((decideSet(watcher, settings, post, [stop], {}, []) as { why: string }).why, /this post's hush stops quotes until/, 'the key where the card is not found');
});

test('the most a play may buy is the smaller of the card bound and the window less the floor (design section 4)', () => {
  const held = (oldVoiceWindow: number, oldVoicePromptFloor: number) => ({ oldVoiceWindow, oldVoicePromptFloor }) as Settings;
  assert.equal(writeTokensMost(held(1024, 256)), 768);
  assert.equal(writeTokensMost(held(100_000, 256)), WRITE_TOKENS_MOST);
  assert.equal(writeTokensMost(held(400, 256)), 144);
  assert.equal(writeTokensMost(held(64, 256)), 1, 'a window under the floor still leaves one token');
  assert.equal(writeTokensMost(held(256, 256)), 1, 'a window equal to the floor too');
});

test('a card that carries a reply lands on a plain post, and not on a reply drawn under one', () => {
  assert.equal(decidePlay(cutter, settings, post, [], {}, '').ok, true);
  const under = postTarget('r', 'post', 'a reply', undefined, 'p');
  assert.equal(under.under, 'p');
  const refused = decidePlay(cutter, settings, under, [], {}, '');
  assert.equal(refused.ok, false);
  assert.equal(refused.ok ? '' : refused.why, 'a reply drawn under a post takes no reply under it');
  assert.equal(decidePlay(plain, settings, under, [], {}, '').ok, true, 'a card without the flag is not stopped by it');
  assert.equal(postTarget('r', 'post', 'x').under, undefined);
});

test('a post target reads a forged quote as the poster\'s own words, and a real one as another post\'s', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const body = `[quote=${id}]quoted words[/quote] mine`;
  assert.equal(postTarget('p', 'post', body).text.includes('quoted words'), false);
  assert.equal(postTarget('p', 'post', body, undefined, undefined, undefined, [id]).text.includes('quoted words'), true);
  assert.equal(postTarget('p', 'post', body, undefined, undefined, undefined, ['1f8fad5b-d9cb-469f-a165-70867728950e']).text.includes('quoted words'), false);
});

test('a card that carries a reply is cast face up and never set face down, and no staff persona is offered it', () => {
  const set = decideSet(cutter, settings, post, [], {}, [cutter]);
  assert.equal(set.ok, false);
  assert.equal(set.ok ? '' : set.why, 'Test cutter carries a reply, so it is played face up and never set face down');
  assert.equal(staffOffers(cutter), false);
  assert.equal(staffOffers(plain), true);
  assert.equal(castOnPost(cutter), true);
});

test('fallsOn: a live play falls on any post, a kept one on the posts written while it was up', () => {
  const play = { at: '2026-11-01T00:00:00.000Z', ends: '2026-11-08T00:00:00.000Z' };
  const at = (iso: string) => ({ at: iso });
  const during = new Date('2026-11-05T00:00:00.000Z');
  const after = new Date('2026-11-09T00:00:00.000Z');
  assert.equal(fallsOn(play, at('2026-10-01T00:00:00.000Z'), false, during), true, 'a live play falls on a post of any date');
  assert.equal(fallsOn(play, at('2026-12-01T00:00:00.000Z'), false, during), true);
  assert.equal(fallsOn({ at: play.at }, at('2026-10-01T00:00:00.000Z'), false, after), true, 'a play with no end falls on all');
  assert.equal(fallsOn(play, at('2026-11-01T00:00:00.000Z'), true, after), true, 'a kept play holds at its first instant');
  assert.equal(fallsOn(play, at('2026-11-04T00:00:00.000Z'), true, after), true);
  assert.equal(fallsOn(play, at('2026-11-08T00:00:00.000Z'), true, after), false, 'and not at its end instant');
  assert.equal(fallsOn(play, at('2026-10-31T23:59:59.999Z'), true, after), false, 'nor before it');
  assert.equal(fallsOn(play, at('2026-11-09T00:00:00.000Z'), true, after), false, 'nor after it');
  assert.equal(fallsOn(play, at('2026-11-04T00:00:00.000Z'), false, after), false, 'an ended play that does not keep falls on none');
  assert.equal(fallsOn(play, at('not a time'), true, after), false, 'a date that is no time reads as not kept');
  assert.equal(fallsOn({ at: 'nope', ends: play.ends }, at('2026-11-04T00:00:00.000Z'), true, after), false);
  assert.equal(fallsOn({ at: play.at, ends: 'never' }, at('2026-11-04T00:00:00.000Z'), true, after), false, 'an end that is no time is neither up nor kept');
  assert.equal(fallsOn({ at: play.at, ends: 'never' }, at('2026-11-04T00:00:00.000Z'), false, after), false);
});

test('a card that writes must name its sampling: a Writes without it does not compile (you-were-saying voice design, section 1)', () => {
  // @ts-expect-error `sampling` is required on Writes
  const unsampled: Writes = { tokens: () => 40, frame: () => ({ prompt: '', stop: [] }) };
  assert.equal(unsampled.tokens({}, settings), 40);
});

// The discipline effects (card notes, Part 5): the engine's own test cards, in test-world words. A heart does its work at once, so it leaves no effect and takes no place.
const discipline = (key: string, effect: NonNullable<CardRules['discipline']>, reaches: CardRules['reaches']): CardRules => ({
  ...cast(key, 'rare'), discipline: effect, reaches, canApply: (t, e, _config, now) => landsOn({ key, reaches, discipline: effect }, t, e, now),
});
const relief = discipline('relief', { kind: 'relief', points: 'all' }, ['character']);
const unban = discipline('unban', { kind: 'unban' }, ['character']);
const fall = discipline('fall', { kind: 'fall' }, ['post']);
const watch: CardRules = { ...discipline('watch', { kind: 'watch', weight: 2 }, ['character']), lasts: { unit: 'day', count: 7 } };
const mask = { reach: 'character', character: 'c1' } as const satisfies CardTarget;

test('the discipline kinds are four, and only a relief or an unban is over the moment it lands', () => {
  assert.deepEqual([...DISCIPLINE_KINDS], ['relief', 'unban', 'fall', 'watch']);
  assert.deepEqual([relief, unban, fall, watch, plain].map(instant), [true, true, false, false, false]);
});

test('a relief is refused on a character whose warn bar is empty, and an unban on one that is not banned, in the same words for every caster', () => {
  assert.deepEqual(decidePlay(relief, settings, { ...mask, warnPoints: 0 }, [], {}, ''), { ok: false, why: "this character's warn bar is empty" });
  assert.equal(decidePlay(relief, settings, { ...mask, warnPoints: 3 }, [], {}, '').ok, true);
  assert.equal(decidePlay(relief, settings, mask, [], {}, '').ok, true, 'a fact left undefined refuses nothing; the server decides again');
  const refused = { ok: false, why: 'this character is not banned' };
  assert.deepEqual(decidePlay(unban, settings, { ...mask, bannedUntil: null }, [], {}, ''), refused);
  assert.deepEqual(decidePlay(unban, settings, { ...mask, bannedUntil: gone }, [], {}, ''), refused, 'a ban that has ended is no ban');
  assert.equal(decidePlay(unban, settings, { ...mask, bannedUntil: soon }, [], {}, '').ok, true);
  assert.equal(decidePlay(unban, settings, mask, [], {}, '').ok, true, 'a fact left undefined refuses nothing');
});

test('a fall is refused on the caster\'s own post, by character and never by account, and passes with a fact undefined', () => {
  assert.deepEqual(decidePlay(fall, settings, { ...post, author: 'c1' }, [], {}, '', { caster: 'c1' }), { ok: false, why: "Test fall is played on another character's post" });
  assert.equal(decidePlay(fall, settings, { ...post, author: 'c2' }, [], {}, '', { caster: 'c1' }).ok, true);
  assert.equal(decidePlay(fall, settings, { ...post, author: 'c1' }, [], {}, '').ok, true, 'no caster known');
  assert.equal(decidePlay(fall, settings, post, [], {}, '', { caster: 'c1' }).ok, true, 'no author known');
});

test('a watch refuses nothing of its own', () => {
  assert.equal(decidePlay(watch, settings, { ...mask, warnPoints: 0, bannedUntil: null }, [], {}, '').ok, true);
});

test('decideSet refuses each discipline kind face down, in words that say why', () => {
  for (const card of [relief, unban, fall, watch]) {
    assert.deepEqual(decideSet(card, settings, post, [], {}, [card]), { ok: false, why: `${card.name} acts the moment it lands, so it is played face up and never set face down` }, card.key);
    assert.equal(faceUpOnly(card), true, `${card.key} is face up only, so the play form offers it no Set face down switch`);
  }
});

test('a second instant play lands where a first was, and a fall or a watch still takes its stack', () => {
  const here = (card: CardRules, target: CardTarget): CardEffect[] => [{ card: card.key, act: 'x', reach: target.reach, ends: soon }];
  assert.equal(landsOn(relief, mask, here(relief, mask)).ok, true, 'a relief leaves no effect, but a stale one counts for nothing');
  assert.equal(landsOn(unban, mask, [...here(unban, mask), ...here(unban, mask)]).ok, true);
  assert.equal(landsOn(fall, post, here(fall, post)).ok, false, 'one fall waits on a post');
  assert.equal(landsOn(watch, mask, here(watch, mask)).ok, false, 'one watch is live on a character');
  assert.deepEqual(landsOn(relief, post, []), { ok: false, why: 'this card lands on a character' }, 'the reach check stays');
});

test('a persona is never offered a discipline card', () => {
  for (const card of [relief, unban, fall, watch]) assert.equal(staffOffers(card), false, card.key);
  assert.equal(staffOffers(plain), true);
});

test('matchWords says what a match takes, with the lower of its rarity and the rarity of the set card itself, left out at the rarest', () => {
  assert.equal(matchWords({ flavors: ['salty'], upTo: 'common' }, 'uncommon'), 'a Salty card, up to common');
  assert.equal(matchWords({ flavors: ['salty', 'pepperoni'], upTo: 'uncommon' }, 'rare'), 'a Salty or Pepperoni card, up to uncommon');
  assert.equal(matchWords({ flavors: ['sweet', 'salty', 'pepperoni'], upTo: 'rare' }, 'legendary'), 'a Sweet, Salty or Pepperoni card, up to rare');
  assert.equal(matchWords({ flavors: ['pepperoni'], upTo: 'legendary' }, 'legendary'), 'a Pepperoni card');
  assert.equal(matchWords({ upTo: 'common' }, 'rare'), 'a card up to common');
  assert.equal(matchWords({ upTo: 'legendary' }, 'legendary'), 'a card');
  assert.equal(matchWords({ flavors: ['salty'] }, 'uncommon'), 'a Salty card, up to uncommon');
  assert.equal(matchWords({}, 'legendary'), 'a card');
});

test('matchWords: a match up to rare on a common card says up to common, since a back never takes a card rarer than itself', () => {
  assert.equal(matchWords({ flavors: ['salty'], upTo: 'rare' }, 'common'), 'a Salty card, up to common');
  assert.equal(matchWords({ upTo: 'legendary' }, 'common'), 'a card up to common');
});

// The Buzzkill's property (docs/plans/2026-11-21-buzzkill-plan.md, Task 1): a cast card whose play ends one live Gimmick.
const buzzer: CardRules = { ...base, key: 'buzzer', name: 'Test Buzzer', rarity: 'rare', reaches: ['post', 'character'], cuts: { upTo: 'rare' }, canApply: () => ok(undefined), validateConfig: (c) => (typeof (c as { play?: unknown } | null)?.play === 'string' ? ok(c) : refuse('name a Gimmick')) };
const cuttables: Record<string, { play: CardRules['play']; rarity: CardRules['rarity'] }> = {
  rareUse: { play: 'use', rarity: 'rare' }, legendUse: { play: 'use', rarity: 'legendary' }, commonUse: { play: 'use', rarity: 'common' }, mover: { play: 'cast', rarity: 'common' },
};
const rulesOf = (key: string) => cuttables[key];
const upOf = (act: string, card: string, over: Partial<CardEffect> = {}): CardEffect => ({ card, act, gimmick: { kind: 'earn', by: 1.2 }, ends: soon, ...over } as CardEffect);

test('a card that cuts is instant, face up only and never offered to a staff persona', () => {
  assert.equal(instant(buzzer), true);
  assert.equal(faceUpOnly(buzzer), true);
  assert.equal(staffOffers(buzzer), false);
  assert.equal(instant(plain), false);
  assert.equal(staffOffers(plain), true);
  assert.equal(staffOffers({ ...plain, cuts: { upTo: 'rare' } }), false, 'the same card with cuts');
});

test('cuttable is the live Use-card effects on the target, no rarer than upTo', () => {
  const now = new Date();
  const effects = [upOf('a', 'rareUse'), upOf('b', 'legendUse'), upOf('c', 'commonUse'), upOf('d', 'mover'), upOf('e', 'rareUse', { ends: gone }), upOf('f', 'rareUse', { reach: 'character' }), upOf('g', 'unknown')];
  assert.deepEqual(cuttable(buzzer, effects, post, now, rulesOf).map((e) => e.act), ['a', 'c']);
  assert.deepEqual(cuttable(plain, effects, post, now, rulesOf), [], 'a card that does not cut');
});

test('decidePlay of a card that cuts: refused where the target holds no Gimmick it may end, landed with a named live one', () => {
  const ctx = { nameOf: (k: string) => k, rulesOf };
  assert.deepEqual(decidePlay(buzzer, settings, post, [], { play: 'a' }, '', ctx), { ok: false, why: "there's no Gimmick up on this post for Test Buzzer to end" });
  assert.equal(decidePlay(buzzer, settings, post, [upOf('m', 'mover')], { play: 'm' }, '', ctx).ok, false, 'a cast card\'s earn is not a Gimmick to cut');
  assert.equal(decidePlay(buzzer, settings, post, [upOf('a', 'rareUse')], { play: 'a' }, '', ctx).ok, true);
  assert.deepEqual(decidePlay(buzzer, settings, post, [upOf('a', 'rareUse')], { play: 'zzz' }, '', ctx), { ok: false, why: "that Gimmick isn't up on this post" });
  assert.deepEqual(decidePlay(buzzer, settings, post, [upOf('a', 'rareUse'), upOf('e', 'rareUse', { ends: gone })], { play: 'e' }, '', ctx), { ok: false, why: "that Gimmick isn't up on this post" }, 'one past its end');
  assert.deepEqual(decidePlay(buzzer, settings, post, [upOf('a', 'rareUse'), upOf('l', 'legendUse')], { play: 'l' }, '', ctx), { ok: false, why: 'Test Buzzer ends a Gimmick up to rare, and legendUse is legendary' });
  assert.equal(decidePlay(buzzer, settings, post, [], { play: 'a' }, '').ok, true, 'with no rulesOf it refuses nothing of these');
  assert.equal(decidePlay(buzzer, settings, post, [upOf('l', 'legendUse')], { play: 'l' }, '', { nameOf: (k) => k }).ok, true, 'nor the named play');
});

test('a card that cuts: the refusals on a character, the old voice and a ward come in order', () => {
  const ctx = { nameOf: (k: string) => k, rulesOf };
  const char = { reach: 'character', act: 'c' } as unknown as CardTarget;
  const onChar = (e: CardEffect) => ({ ...e, reach: 'character' }) as CardEffect;
  assert.deepEqual(decidePlay(buzzer, settings, char, [], { play: 'a' }, '', ctx), { ok: false, why: "there's no Gimmick up on this character for Test Buzzer to end" });
  assert.deepEqual(decidePlay(buzzer, settings, char, [onChar(upOf('a', 'rareUse'))], { play: 'zzz' }, '', ctx), { ok: false, why: "that Gimmick isn't up on this character" });
  assert.deepEqual(decidePlay(buzzer, settings, char, [onChar(upOf('a', 'rareUse')), onChar(upOf('l', 'legendUse'))], { play: 'l' }, '', ctx), { ok: false, why: 'Test Buzzer ends a Gimmick up to rare, and legendUse is legendary' });
  assert.equal(decidePlay(buzzer, settings, char, [onChar(upOf('a', 'rareUse'))], { play: 'a' }, '', ctx).ok, true);
  const voiced: CardRules = { ...buzzer, writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] }) } };
  assert.deepEqual(decidePlay(voiced, { oldVoice: false } as Settings, post, [], { play: 'a' }, '', ctx), { ok: false, why: OLD_VOICE_OFF }, 'the old voice is said first');
  const ward = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'legendary' }, ends: soon } as CardEffect;
  const why = (v: unknown) => (v as { why: string }).why;
  assert.match(why(decidePlay(buzzer, settings, post, [ward], { play: 'a' }, '', { ...ctx, nameOf: names })), /Test Shield/, 'a ward turns the card away before the cuts refusal');
});

// The limit on a post's effects (post-plays design section 4).
const drawer: CardRules = { ...cast('drawer', 'common'), drawsEffect: {}, stack: 3 };
const clearable: CardRules = { ...cast('clearable', 'common'), drawsEffect: { cleared: (s) => (s as { clean?: boolean } | null)?.clean === true } };
const marker: CardRules = { ...cast('marker', 'common') };
const drawerUse: CardRules = { ...base, key: 'drawerUse', name: 'Test DrawerUse', rarity: 'common', play: 'use', gimmick: { kind: 'ward', upTo: 'common' }, lasts: { unit: 'day', count: 1 }, drawsEffect: {}, canApply: () => ok(undefined) };
const limit = { postEffects: 2 } as Settings;
const drawing = (act: string, extra: Partial<CardEffect> = {}): CardEffect => ({ card: 'x', act, drawing: true, ...extra });
const back = (act: string): CardEffect => ({ card: null, act, faceDown: true, ends: soon });
const full = [drawing('a'), drawing('b')];
const said = postFullWords(2);

test('the database raises the words the rules do (0411_post_effects.sql)', () => {
  const sql = fs.readFileSync(path.join(import.meta.dirname, '../../supabase/migrations/0411_post_effects.sql'), 'utf8');
  const raised = /replace\('(this post already shows % effects[^']*)', '%', /.exec(sql);
  assert.ok(raised, 'the migration holds the refusal once, with % for the number');
  for (const n of [1, 2, 8, 16]) assert.equal(raised![1]!.replace('%', String(n)), postFullWords(n), `at ${n}`);
});

test('a full post refuses a drawing cast, a drawing use and any set, in the words', () => {
  assert.equal(said, 'this post already shows 2 effects, the most it takes. A slot opens when one ends, is ended by an admin, or its author clears it');
  assert.deepEqual(decidePlay(drawer, limit, post, full, {}, ''), { ok: false, why: said });
  assert.deepEqual(decideUse(drawerUse, limit, post, full, {}, ''), { ok: false, why: said });
  assert.deepEqual(decideSet(glue, limit, post, full, { phrase: 'x' }, [glue]), { ok: false, why: said });
  assert.deepEqual(decideSet(snare, limit, post, [drawing('a'), drawing('c')], { card: 'plain' }, [snare, plain]), { ok: false, why: said });
});

test('a post below the limit takes each, and a mark-only card lands on a full post', () => {
  const one = [drawing('a')];
  assert.equal(decidePlay(drawer, limit, post, one, {}, '').ok, true);
  assert.equal(decideUse(drawerUse, limit, post, one, {}, '').ok, true);
  assert.equal(decideSet(glue, limit, post, one, { phrase: 'x' }, [glue]).ok, true);
  assert.equal(decidePlay(marker, limit, post, full, {}, '').ok, true, 'a mark-only card counts none');
});

test('a cleared play, an ended one and an effect from above count none; a live back counts one', () => {
  const now = new Date();
  assert.equal(effectsUp(post, [drawing('a', { cleared: true }), drawing('b', { ends: gone }), drawing('c', { reach: 'thread' }), drawing('d', { reach: 'character' }), drawing('e', { reach: 'board' })], now), 0);
  assert.equal(effectsUp(post, [back('a')], now), 1);
  assert.equal(effectsUp(post, [{ card: null, act: 'a', faceDown: true, ends: gone }], now), 0);
  assert.equal(effectsUp(post, [{ card: 'm', act: 'm' }], now), 0, 'a mark-only effect');
  assert.equal(effectsUp(post, [drawing('a', { reach: 'post' }), drawing('b')], now), 2);
  assert.equal(decidePlay(drawer, limit, post, [drawing('a', { cleared: true }), drawing('b', { cleared: true }), drawing('c')], {}, '').ok, true);
  assert.deepEqual(decidePlay(drawer, limit, post, [back('a'), drawing('b')], {}, ''), { ok: false, why: said });
});

test('a final clear holds no stack place; a clear that is not final still does', () => {
  const clean = (s: unknown) => (s as { clean?: boolean } | null)?.clean === true;
  const finals: CardRules = { ...cast('finals', 'common'), drawsEffect: { cleared: clean, final: true } };
  const plain1: CardRules = { ...cast('plain1', 'common'), drawsEffect: { cleared: clean } };
  const now = new Date();
  const play = (card: string, extra: Partial<CardEffect> = {}): CardEffect => ({ card, act: `${card}-${Math.random()}`, drawing: true, ...extra });
  const clearedFinal = [play('finals', { cleared: true })];
  assert.equal(landsOn(finals, post, clearedFinal, now).ok, true, 'a cleared play of a final card blocks nothing');
  assert.equal(landsOn(plain1, post, [play('plain1', { cleared: true })], now).ok, false, 'a cleared play of a card that is not final still holds its place');
  assert.equal(landsOn(finals, post, [play('finals')], now).ok, false, 'an uncleared play holds its place');
  assert.equal(landsOn(plain1, post, [play('plain1')], now).ok, false);
  assert.equal(landsOn(finals, post, [play('plain1', { cleared: true })], now).ok, true, 'another card\'s cleared play changes nothing');
  assert.equal(landsOn(plain1, post, [play('finals', { cleared: true })], now).ok, true);
  assert.equal(landsOn(finals, post, [play('plain1')], now).ok, true);
  assert.equal(landsOn(finals, post, [play('finals', { cleared: true }), play('finals')], now).ok, false, 'the uncleared one still blocks');
  assert.equal(effectsUp(post, clearedFinal, now), 0, 'effectsUp is unchanged: a cleared play counts none');
});

test('a target that is not a post is never refused by the count', () => {
  const character = { reach: 'character', act: 'c', kind: 'character' } as unknown as CardTarget;
  assert.equal(effectsUp(character, full, new Date()), 0);
  assert.equal(roomOnPost(drawer, limit, character, full, new Date()).ok, true);
});

test('the card\'s own stack refusal comes first', () => {
  const one: CardRules = { ...drawer, canApply: () => refuse('the card says no') };
  assert.deepEqual(decidePlay(one, limit, post, full, {}, ''), { ok: false, why: 'the card says no' });
});

// A rewind card: its play carries `rewind` on the post's effect, and the post turns away cards up to `upTo` until it ends.
const clock: CardRules = { ...cast('clock', 'legendary'), reaches: ['post'], lasts: { unit: 'day', count: 1 }, rewind: { upTo: 'rare' }, drawsEffect: {} };
const rewound = (over: Partial<CardEffect> = {}): CardEffect => ({ card: 'clock', act: 'r', rewind: { upTo: 'rare' }, ends: soon, ...over });
const rareMove = cast('raremove', 'rare');
const rareUse: CardRules = { ...base, key: 'rareuse', name: 'Test Rare Use', rarity: 'rare', play: 'use', gimmick: { kind: 'ward', upTo: 'common' }, lasts: { unit: 'day', count: 7 }, canApply: (t, e, _config, now) => landsOn({ key: 'rareuse' }, t, e, now) };
const rareSet: CardRules = { ...cast('rareset', 'rare'), setPhrase: () => 'x' };
const rewindRefusal = (ends: string) => `this post's Test clock turns away cards up to rare until ${refusalTime(ends)}`;

test('rewindWords says what the freeze turns away and until when', () => {
  assert.equal(rewindWords('Test clock', 'rare', soon), `this post's Test clock turns away cards up to rare until ${refusalTime(soon)}`);
});

test('a live rewind refuses a Move up to its rarity on the post, and a rarer one passes', () => {
  const ctx = { nameOf: (k: string) => (k === 'clock' ? 'Test clock' : k) };
  assert.deepEqual(decidePlay(rareMove, settings, post, [rewound()], {}, '', ctx), { ok: false, why: rewindRefusal(soon) });
  assert.deepEqual(decidePlay(plain, settings, post, [rewound()], {}, '', ctx), { ok: false, why: rewindRefusal(soon) }, 'a common card too');
  assert.equal(decidePlay(grand, settings, post, [rewound()], {}, '', ctx).ok, true, 'a legendary Move passes');
  assert.equal(decidePlay(rareMove, settings, post, [rewound({ ends: gone })], {}, '', ctx).ok, true, 'an ended rewind refuses nothing');
});

test('two live rewinds that both cover the card: the refusal names the latest played, whatever order the effects come in', () => {
  const ctx = { nameOf: (k: string) => (k === 'clock' ? 'Test clock' : k) };
  const t1 = new Date(Date.parse(soon) - 3600_000).toISOString();
  const t2 = new Date(Date.parse(soon) - 1800_000).toISOString();
  const lesser = rewound({ act: 'lesser', rewind: { upTo: 'common' }, at: t1, ends: soon });
  const rarer = rewound({ act: 'rarer', rewind: { upTo: 'rare' }, at: t2, ends: new Date(Date.parse(soon) + 60_000).toISOString() });
  const said = (effects: CardEffect[]) => decidePlay(plain, settings, post, effects, {}, '', ctx);
  const rarerWords = { ok: false, why: `this post's Test clock turns away cards up to rare until ${refusalTime(rarer.ends!)}` };
  assert.deepEqual(said([lesser, rarer]), rarerWords, 'oldest first');
  assert.deepEqual(said([rarer, lesser]), rarerWords, 'newest first: the time decides, not the order');
  const newerLesser = { ...lesser, at: new Date(Date.parse(t2) + 1000).toISOString() };
  assert.deepEqual(said([newerLesser, rarer]), { ok: false, why: `this post's Test clock turns away cards up to common until ${refusalTime(soon)}` }, 'a lesser rewind played later is the one named');
  assert.deepEqual(said([{ ...lesser, at: undefined }, { ...rarer, at: undefined }].map((e) => { const { at: _a, ...rest } = e; return rest; })), rarerWords, 'with no time, the later in the list (card_target lists oldest first)');
});

test('the freeze is said after a ward and before discipline', () => {
  const ward: CardEffect = { card: 'shield', act: 'w', gimmick: { kind: 'ward', upTo: 'uncommon' }, ends: soon };
  const r = decidePlay(plain, settings, post, [rewound(), ward], {}, '', { nameOf: names });
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.why, /Test Shield turns away/, 'the ward speaks first');
});

test('the freeze speaks before discipline\'s own refusal', () => {
  const own = { ...post, author: 'me' };
  const ctx = { nameOf: (k: string) => (k === 'clock' ? 'Test clock' : k), caster: 'me' };
  const said = (effects: CardEffect[]) => decidePlay(fall, settings, own, effects, {}, '', ctx);
  assert.deepEqual(said([]), { ok: false, why: `${fall.name} is played on another character's post` }, 'without the rewind, discipline speaks');
  assert.deepEqual(said([rewound()]), { ok: false, why: rewindRefusal(soon) }, 'with a live rewind, the freeze speaks first');
});

test('a pierce no weaker than the rewind\'s card gets a Move past it, as a ward', () => {
  const ctx = { nameOf: names, rarityOf: (k: string) => (k === 'clock' ? ('rare' as const) : undefined) };
  assert.equal(decidePlay(rareMove, settings, post, [rewound()], {}, '', { ...ctx, pierce: 'rare' }).ok, true, 'a pierce up to rare passes');
  assert.equal(decidePlay(rareMove, settings, post, [rewound()], {}, '', { ...ctx, pierce: 'uncommon' }).ok, false, 'a pierce up to uncommon does not');
});

test('a live rewind refuses a Use and a Set on the post likewise', () => {
  const ctx = { nameOf: (k: string) => (k === 'clock' ? 'Test clock' : k) };
  assert.deepEqual(decideUse(rareUse, settings, post, [rewound()], {}, '', ctx), { ok: false, why: rewindRefusal(soon) });
  assert.equal(decideUse(rareUse, settings, post, [rewound({ ends: gone })], {}, '', ctx).ok, true, 'an ended rewind refuses nothing');
  assert.deepEqual(decideSet(rareSet, settings, post, [rewound()], {}, [rareSet, clock]), { ok: false, why: rewindRefusal(soon) });
  assert.equal(decideSet(rareSet, settings, post, [rewound({ ends: gone })], {}, [rareSet, clock]).ok, true, 'an ended rewind refuses nothing');
});

test('a rewind card is face up only and is never offered to a staff persona', () => {
  assert.equal(faceUpOnly(clock), true);
  assert.deepEqual(decideSet(clock, settings, post, [], {}, [clock]), { ok: false, why: `${clock.name} is played face up and never set face down` });
  assert.equal(staffOffers(clock), false);
  const { rewind: _gone, ...bare } = clock;
  assert.equal(staffOffers(bare as CardRules), true, 'the same card without the rewind');
});

// A card wrapped in another (season two design, section 1.4): a present holds a Move cast on a post, opened by the post's author.
const present: CardRules = { ...cast('present', 'uncommon'), wraps: true };

test('a wrapper is face up only and is never offered to a staff persona', () => {
  assert.equal(faceUpOnly(present), true);
  assert.equal(faceUpOnly(plain), false, 'the same card without wraps');
  assert.equal(staffOffers(present), false, 'a persona\'s play has no second card to give');
  assert.equal(staffOffers(plain), true);
});

test('giftProblem holds a Move cast on a post, and says in plain words why a card cannot be wrapped', () => {
  assert.equal(giftProblem(present, plain, {}), null);
  assert.equal(giftProblem(present, inky, { ink: 'red' }), null);
  assert.equal(giftProblem(present, present, {}), "a present can't hold another present");
  assert.equal(giftProblem(present, shield, {}), 'a present holds a Move that is cast on a post', 'a Use is not a Move');
  assert.equal(giftProblem(present, snare, {}), 'a present holds a Move that is cast on a post', 'a Set is not a Move');
  assert.equal(giftProblem(present, ground, {}), 'a present holds a Move that is cast on a post', 'a Move on a thread does not reach a post');
  assert.equal(giftProblem(present, inky, { ink: 'blue' }), 'the ink is red', 'the gift\'s own validator speaks');
  assert.equal(giftProblem(plain, plain, {}), 'Test plain holds no card', 'only a wrapper holds a gift');
});

test('giftProblem refuses a gift an open with no words could never land, in true words', () => {
  const words = "a present can't hold a card that needs words of its own";
  assert.equal(giftProblem(present, { ...plain, needsMessage: 'say why' }, {}), words);
  assert.equal(giftProblem(present, { ...plain, replies: true }, {}), words);
  assert.equal(giftProblem(present, { ...plain, surface: {} as never }, {}), words);
  assert.equal(giftProblem(present, plain, {}), null);
});

test('a present may hold a card that writes (#1274): the giver pays at the wrap, so only the old voice being off refuses it', () => {
  const writer = { ...plain, key: 'writer', writes: {} as never };
  assert.equal(giftProblem(present, writer, {}), null, 'a card that writes is a gift');
  assert.equal(giftProblem(present, writer, {}, { oldVoice: true }), null);
  assert.equal(giftProblem(present, writer, {}, { oldVoice: false }), OLD_VOICE_OFF, 'the old voice is off: the gift could never be written');
  assert.equal(giftProblem(present, plain, {}, { oldVoice: false }), null, 'a card that writes nothing is not withheld');
});

test('giftChoices lists, for each card of the hand a present can hold, the ways it can go: sprung, given, or both (#1263, #1270)', () => {
  const writer = { ...plain, key: 'writer', writes: {} as never };
  const talker = { ...plain, key: 'talker', needsMessage: 'say why' };
  const old = { ...plain, key: 'old', retired: true as const };
  const hand = [plain, inky, present, shield, snare, ground, writer, talker, old];
  const keys = (cs: readonly { card: CardRules; spring: boolean; give: boolean }[]) => cs.map((c) => [c.card.key, c.spring, c.give]);
  assert.deepEqual(keys(giftChoices(present, hand, { oldVoice: true })), [
    [plain.key, true, true], [inky.key, true, true], ['present', false, true], [shield.key, false, true], [snare.key, false, true], [ground.key, false, true], ['writer', true, true], ['talker', false, true],
    ['old', true, false],
  ], 'any card can be given but a retired one; only a Move a post takes is sprung');
  assert.deepEqual(keys(giftChoices(present, hand, { oldVoice: false })).filter(([k]) => k === 'writer'), [['writer', false, true]], 'the old voice off keeps a card that writes from springing, never from being given');
  assert.deepEqual(giftChoices(plain, hand, { oldVoice: true }), [], 'only a wrapper holds a gift');
  assert.equal(giftProblem(present, plain, {}), null);
});

test('giftHand leaves the box\'s own copy out of the hand, so a card of the box\'s kind is offered only when the player holds a second (#1323)', () => {
  const held = (n: number) => [{ card: plain, held: 2 }, { card: present, held: n }, { card: inky, held: 1 }];
  assert.deepEqual(giftHand(present, held(1)).map((c) => c.key), [plain.key, inky.key], 'one Present For You is the box being played: nothing left to wrap');
  assert.deepEqual(giftHand(present, held(2)).map((c) => c.key), [plain.key, 'present', inky.key], 'two: one is the box, one is the gift');
  assert.deepEqual(giftHand(present, held(0)).map((c) => c.key), [plain.key, inky.key], 'none held is none listed');
  assert.deepEqual(giftChoices(present, giftHand(present, held(1))).map((c) => c.card.key), [plain.key, inky.key]);
  assert.deepEqual(giftChoices(present, giftHand(present, held(2))).filter((c) => c.card.key === 'present').map((c) => c.give), [true]);
  assert.equal(giftNotHeldWords('Present For You'), 'You hold no Present For You card to wrap; the Vending Machine sells them.');
});

test('a card to give is refused only when it is out of print; a retired Move still springs, and a Present For You is given but never sprung', () => {
  const old = { ...plain, key: 'old', name: 'Old Move', retired: true as const };
  assert.equal(giftProblem(present, old, {}, {}, 'give'), "Old Move is out of print, so it can't be given");
  assert.equal(giftProblem(present, old, {}, {}, 'spring'), null, 'a retired Move may still be sprung');
  assert.equal(giftProblem(present, old, {}), null, 'spring is the default');
  assert.equal(giftProblem(present, present, {}, {}, 'give'), null, 'a present can be given');
  assert.equal(giftProblem(present, present, {}), "a present can't hold another present", 'but not sprung');
  assert.equal(giftProblem(present, shield, {}, {}, 'give'), null, 'a Use is given as any card is');
  assert.equal(giftProblem(present, inky, { ink: 'blue' }, {}, 'give'), null, 'a given card has no configuration to check');
  assert.equal(giftProblem(present, { ...plain, writes: {} as never }, {}, { oldVoice: false }, 'give'), null, 'a given writer is no play of it');
  assert.equal(giftProblem(plain, plain, {}, {}, 'give'), 'Test plain holds no card');
});

test('the refusal of a gear that is not free is one function, so the form and the server say the same', () => {
  assert.equal(gearNotFreeWords('Mustache'), "You hold no free Mustache. Gear your masks wear can't be wrapped: take it off on the dress-up page first.");
});

test('a duel card\'s live play on a character holds no stack: the database says who is in a duel, in its own words; every other card counts as before', () => {
  const character = { reach: 'character', character: 'c' } as unknown as CardTarget;
  const base = { alignment: 'salty' as const, rarity: 'common' as const, reaches: ['character' as const], playPrice: () => 0, validateConfig: () => ok({}), canApply: (t: CardTarget, e: readonly CardEffect[]) => landsOn(plainCard, t, e) };
  const plainCard = { ...base, key: 'face-off', name: 'Face Off' } as unknown as CardRules;
  const duel = { ...plainCard, duel: { banDays: 3, restDays: 7 }, canApply: (t: CardTarget, e: readonly CardEffect[]) => landsOn(duel, t, e) } as CardRules;
  const up: CardEffect[] = [{ card: 'face-off', act: 'k', reach: 'character', ends: new Date(Date.now() + 1e6).toISOString() }];
  assert.equal(decidePlay(duel, settings, character, up, {}, '').ok, true);
  assert.deepEqual(decidePlay(plainCard, settings, character, up, {}, ''), { ok: false, why: 'this character already carries that card' });
  /* The reach is still checked. */
  assert.equal(landsOn(duel, { reach: 'thread', thread: 't' } as unknown as CardTarget, []).ok, false);
});
