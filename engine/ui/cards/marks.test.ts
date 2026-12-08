/** `kindsOf`: the card kinds of a post's plays, in the order each first appears in billing (marks-and-the-lens design, section 1). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { backWords, CAUGHT_STATE, caughtWords, endedWords, openedWords, endsWords, kindsOf, MARKS_NARROW, MARKS_WIDE, utcDate, gimmickWords } from './marks.ts';
import { dayAndTime } from '../characters/format.ts';
/* The reader's zone, as the words say a date: pinned, so 02:00 UTC on Oct 30 is still Oct 29 here. */
process.env.TZ = 'America/Los_Angeles';
const localDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
import { wordsProblems } from './lens-words.ts';
import type { CardPlay } from './types.ts';

const play = (id: string, card: string): CardPlay => ({ id, card, layer: 1, caster: null, message: '', config: {}, playedAt: '2026-10-29T12:00:00Z', post: 'p' });

describe('kindsOf', () => {
  test('orders kinds by the first play of each in billing, one entry per kind', () => {
    assert.deepEqual(kindsOf([play('a', 'whoops'), play('b', 'stick'), play('c', 'whoops'), play('d', 'grab'), play('e', 'stick')]), ['whoops', 'stick', 'grab']);
  });
  test('is empty for no plays, and does not reorder a kind by a later play of it', () => {
    assert.deepEqual(kindsOf([]), []);
    assert.deepEqual(kindsOf([play('a', 'b'), play('b', 'a'), play('c', 'b')]), ['b', 'a']);
  });
});

test('a strip draws four marks on a desktop and three on a phone', () => {
  assert.equal(MARKS_WIDE, 4);
  assert.equal(MARKS_NARROW, 2);
});

/* The card mechanic's marks (docs/plans/2026-11-01-card-plays-plan.md, Task 7). */
describe('a card back, a ward and a caught play, in words', () => {
  const back = (over: Partial<CardPlay> = {}): CardPlay => ({ ...play('s1', 'kb:card-back'), caster: 'c', faceDown: true, playedAt: '2026-10-29T12:00:00.000Z', endsAt: '2026-11-05T12:00:00.000Z', ...over });
  const day = (iso: string) => utcDate(iso);
  const NOW = Date.parse('2026-11-01T00:00:00.000Z');

  test('a back says "Face down on this post", the engine\'s own words; who set it and when is its note, and when it ends its way out, the same for any card to any reader but the setter', () => {
    const words = backWords(back(), 'PIPEWRENCH', () => 'Card Collector', NOW);
    assert.deepEqual(words, { name: 'A card set face down by PIPEWRENCH', state: 'Face down on this post', note: `Set face down by PIPEWRENCH on ${localDate('2026-10-29T12:00:00.000Z')}.`, ends: `${endsWords('2026-11-05T12:00:00.000Z', NOW)}, unless it springs first.` });
    assert.deepEqual(wordsProblems('state', words.state), []);
    assert.deepEqual(backWords(back(), 'PIPEWRENCH', () => 'Hall Pass', NOW), words, 'the card behind it changes nothing');
  });

  test('when a back ends is the end the server stored, not the setting added to when it was set', () => {
    const words = backWords(back({ endsAt: '2026-11-20T12:00:00.000Z' }), 'PIPEWRENCH', () => 'Card Collector', NOW);
    assert.equal(words.ends, `${endsWords('2026-11-20T12:00:00.000Z', NOW)}, unless it springs first.`);
  });

  test('a back read with no end claims none: it does not say it ends only by springing', () => {
    assert.equal(backWords(back({ endsAt: null }), 'PIPEWRENCH', () => 'Card Collector', NOW).ends, 'Its end is not shown here.');
  });

  test('a back that sprang names its card, which is public from then', () => {
    const words = backWords(back({ revealed: { card: 'card-collector', spring: 'sp', at: '2026-10-30T02:00:00.000Z' } }), 'PIPEWRENCH', () => 'Card Collector', NOW);
    assert.deepEqual(words, { name: 'Card Collector, set face down by PIPEWRENCH', state: `Sprang on ${localDate('2026-10-30T02:00:00.000Z')}`, note: 'A Card Collector set face down by PIPEWRENCH.', ends: 'It has sprung, and ended.' });
    assert.deepEqual(wordsProblems('state', words.state), []);
  });

  test('a back that sprang into a lockout says when the lockout ends, or that it ended and how; an admin-reversed one says so', () => {
    const LOCK = '2026-11-23T21:14:00.000Z';
    const BEFORE = Date.parse('2026-11-22T00:00:00.000Z');
    const AFTER = Date.parse('2026-11-24T00:00:00.000Z');
    const sprung = (over: Partial<CardPlay> = {}, withLock = true): CardPlay =>
      back({ revealed: { card: 'card-collector', spring: 'sp', at: '2026-10-30T02:00:00.000Z', ...(withLock ? { until: LOCK } : {}) }, ...over });
    const card = () => 'Card Collector';
    const plain = backWords(sprung({}, false), 'PIPEWRENCH', card, BEFORE);
    assert.equal(plain.ends, 'It has sprung, and ended.');

    const reversed = backWords(sprung({ reversed: true }), 'PIPEWRENCH', card, BEFORE);
    assert.equal(reversed.ends, 'It sprang, and an admin ended its lockout.');
    assert.equal(backWords(sprung({ reversed: true }), 'PIPEWRENCH', card, AFTER).ends, 'It sprang, and an admin ended its lockout.');

    const ongoing = backWords(sprung(), 'PIPEWRENCH', card, BEFORE);
    assert.equal(ongoing.ends, `Its lockout ends ${dayAndTime(LOCK)}.`);

    const ended = backWords(sprung(), 'PIPEWRENCH', card, AFTER);
    assert.equal(ended.ends, `It sprang, and its lockout ended ${dayAndTime(LOCK)}.`);
    /* At its `until` to the millisecond the lockout has ended, as `lockoutLive` and `backOver` read it. */
    assert.equal(backWords(sprung(), 'PIPEWRENCH', card, Date.parse(LOCK)).ends, `It sprang, and its lockout ended ${dayAndTime(LOCK)}.`);

    for (const words of [reversed, ongoing, ended]) {
      assert.equal(words.name, plain.name, 'the name is unchanged');
      assert.equal(words.state, plain.state, 'the state is unchanged');
      assert.equal(words.note, plain.note, 'the note is unchanged');
    }
  });

  test('every use card says what it does and when it ends', () => {
    const now = new Date('2026-11-01T00:00:00.000Z');
    const end = '2026-11-06T10:00:00.000Z';
    assert.deepEqual(gimmickWords({ kind: 'ward', upTo: 'uncommon' }, end, now), { state: 'Turns away cards up to uncommon', ends: `Ends ${dayAndTime(end)}` });
    assert.deepEqual(gimmickWords({ kind: 'ward', flavors: ['salty', 'sweet'] }, end, now), { state: 'Turns away Salty and Sweet cards', ends: `Ends ${dayAndTime(end)}` });
    assert.deepEqual(gimmickWords({ kind: 'ward', cards: ['whoops'] }, end, now, (k) => (k === 'whoops' ? 'Whoops!' : k)), { state: 'Turns away Whoops!', ends: `Ends ${dayAndTime(end)}` });
    /* Every condition is said: the ward turns away a card that meets any one of them. */
    const many = gimmickWords({ kind: 'ward', upTo: 'uncommon', flavors: ['salty'], cards: ['whoops', 'glitter'] }, end, now, (k) => (k === 'whoops' ? 'Whoops!' : 'Glitter Bomb'));
    assert.deepEqual(wordsProblems('state', many.state), [], 'the heading stays a short status');
    assert.equal(many.state, 'Turns away some cards');
    assert.equal(many.report, 'Turns away cards up to uncommon, Salty cards, Whoops! and Glitter Bomb.');
    assert.equal(many.ends, `Ends ${dayAndTime(end)}`);
    assert.equal(gimmickWords({ kind: 'ward', upTo: 'uncommon' }, end, now).report, undefined, 'a short, complete heading needs no detail');
    assert.deepEqual(gimmickWords({ kind: 'price', flavors: ['salty'], add: 25 }, end, now), { state: 'Salty cards cost 0.25 more here', ends: `Ends ${dayAndTime(end)}` });
    assert.deepEqual(gimmickWords({ kind: 'earn', by: 0.1 }, end, now), { state: 'Earns 10% more from some reactions', ends: `Ends ${dayAndTime(end)}` });
    /* A flat earn says what each reaction pays more, from the effect's own size, and a cushion the share of a loss it gives back; each heading is within the Lens's word rule. */
    assert.deepEqual(gimmickWords({ kind: 'earn', flat: 0.75 }, end, now), { state: 'Pays more for some reactions', ends: `Ends ${dayAndTime(end)}`, report: 'Each vote it names, from a player who first reacts while it is up, pays three quarters of a vote more.' });
    assert.equal(gimmickWords({ kind: 'earn', flat: 1 }, end, now).report, 'Each vote it names, from a player who first reacts while it is up, pays a vote more.');
    assert.deepEqual(gimmickWords({ kind: 'cushion', share: 0.5 }, end, now), { state: 'Softens losses from reactions', ends: `Ends ${dayAndTime(end)}`, report: 'Gives back 50% of each loss a reaction causes.' });
    /* A ride says its author is paid, with the share the card's rules hold (retuned, the new share is said), in a heading within the Lens's word rule. */
    assert.deepEqual(gimmickWords({ kind: 'ride', share: 0.5 }, end, now), { state: 'Pays its author for votes here', ends: `Ends ${dayAndTime(end)}`, report: 'Each vote on a card another player casts here pays its author half a vote.' });
    assert.equal(gimmickWords({ kind: 'ride', share: 0.25 }, end, now).report, 'Each vote on a card another player casts here pays its author a quarter of a vote.');
    /* A no-quote says what it stops while it is up, in a heading within the Lens's word rule; a ward's words are unchanged beside it. */
    assert.deepEqual(gimmickWords({ kind: 'noQuote' }, end, now), { state: 'Cannot be quoted', ends: `Ends ${dayAndTime(end)}` });
    assert.deepEqual(gimmickWords({ kind: 'ward', upTo: 'uncommon' }, end, now), { state: 'Turns away cards up to uncommon', ends: `Ends ${dayAndTime(end)}` });
    /* A pierce says what its character's next Move gets past, from the effect's own rarity, and that the Move spends it. */
    assert.deepEqual(gimmickWords({ kind: 'pierce', upTo: 'uncommon' }, end, now), { state: 'Next Move slips past defenses', ends: `Ends ${dayAndTime(end)}`, report: "This character's next Move can't be turned away or caught by a card up to uncommon, and that Move uses it up." });
    for (const effect of [{ kind: 'pierce', upTo: 'uncommon' }, { kind: 'noQuote' }, { kind: 'ward', upTo: 'uncommon' }, { kind: 'price', flavors: ['salty'], add: 25 }, { kind: 'earn', by: 0.1 }, { kind: 'earn', flat: 0.5 }, { kind: 'cushion', share: 0.5 }, { kind: 'ride', share: 0.5 }] as const) {
      assert.deepEqual(wordsProblems('state', gimmickWords(effect, undefined, now).state), [], effect.kind);
    }
  });

  test('a back taken back says so, and names no card', () => {
    const words = backWords(back({ takenBack: { at: '2026-10-30T02:00:00.000Z' } }), 'PIPEWRENCH', () => 'never asked', NOW);
    assert.deepEqual(words, { name: 'A card set face down by PIPEWRENCH', state: `Taken back on ${localDate('2026-10-30T02:00:00.000Z')}`, note: `Set face down by PIPEWRENCH on ${localDate(back({}).playedAt)}, and taken back.`, ends: 'It was taken back, and ended.' });
    assert.deepEqual(wordsProblems('state', words.state), []);
  });

  test('a caught play says what caught it', () => {
    assert.equal(caughtWords('Card Collector'), 'Caught by a Card Collector. It did nothing.');
    assert.equal(caughtWords('Card Collector', {}), 'Caught by a Card Collector. It did nothing, and its card is spent.');
    assert.equal(caughtWords('Card Collector', { taken: 'Pipewrench' }), 'Caught by a Card Collector. It did nothing, and its card went to Pipewrench.');
    assert.equal(caughtWords(null), 'Caught by a trap. It did nothing.');
    assert.deepEqual(wordsProblems('state', CAUGHT_STATE), []);
    assert.equal(CAUGHT_STATE, 'Caught, did nothing');
  });
});

describe('openedWords', () => {
  test('says the post\'s author opened it, names no card, and is not an admin\'s end', () => {
    assert.equal(openedWords(), 'Opened by the post\'s author');
    assert.notEqual(openedWords(), endedWords());
  });
  const names = { author: 'Gloomba', giver: 'Spritey', card: (k: string) => k.toUpperCase(), gear: (k: string) => k };
  const at = '2026-10-01T00:00:00Z';
  test('a returned gift with no reason invents none, and one with a reason loses its closing period', () => {
    const returned = { at, by: 'c', did: 'returned' as const, inside: { card: 'k1' }, why: null };
    assert.equal(openedWords(returned, names), `Opened by Gloomba, ${dayAndTime(at)}: it held K1, which could not land. It went back to Spritey.`);
    assert.equal(openedWords({ ...returned, why: 'the post is warded.' }, names), `Opened by Gloomba, ${dayAndTime(at)}: it held K1, which could not land: the post is warded. It went back to Spritey.`);
  });
});

describe('openedWords for a card given that was renamed', () => {
  const names = { author: 'Gloomba', giver: 'Spritey', card: (k: string) => ({ k1: 'K1', k2: 'K2' } as Record<string, string>)[k], gear: (k: string) => k };
  const at = '2026-10-01T00:00:00Z';
  test('says it held the old card, given as the new one', () => {
    assert.equal(openedWords({ at, by: 'c', did: 'given', inside: { card: 'k1', became: 'k2' }, why: null }, names), `Opened by Gloomba, ${dayAndTime(at)}: it held K1, given to Gloomba as K2.`);
  });
  test('a new card the instance cannot name says only that it was given', () => {
    assert.equal(openedWords({ at, by: 'c', did: 'given', inside: { card: 'k1', became: 'k9' }, why: null }, names), `Opened by Gloomba, ${dayAndTime(at)}: it held K1, given to Gloomba.`);
  });
});

describe('openedWords for a card that had left the game', () => {
  test('says it held the card, which had left the game, and does not say it went back', () => {
    const names = { author: 'Gloomba', giver: 'Spritey', card: (k: string) => k.toUpperCase(), gear: (k: string) => k };
    const at = '2026-10-01T00:00:00Z';
    assert.equal(openedWords({ at, by: 'c', did: 'returned', inside: { card: 'k1' }, why: 'that card has left the game' }, names), `Opened by Gloomba, ${dayAndTime(at)}: it held K1, which had left the game.`);
  });
});

describe('endedWords', () => {
  test('says an admin ended the play, in plain words', () => {
    assert.equal(endedWords(), 'Ended by an admin');
  });
});
