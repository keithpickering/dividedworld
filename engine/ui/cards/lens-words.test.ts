/**
 * The checks on the Lens's words (backfill-boards plan, Task 9; design section 6), each driven red on the defect it exists to
 * catch: Stick Around's old state (a sentence that describes the card and its way out), a status of eight words, and a view
 * that covers the post or holds the reader with no way out.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { viewProblems, wordsProblems, sprungWords, springConditions, pierceWords, cutByWords, cutWords, surfaceShare, surfaceWords, SURFACE_WORDS, shortQuote, readCaughtFate, hiddenWords, lensAbout, LENS_BACK_ABOUT, momentWords, PRESENT_BACK, PRESENT_LABEL, PRESENT_TILE, REWIND_LEGEND, REWIND_NOTHING, STATUS_MAX_WORDS } from './lens-words.ts';
import { dayAndTime } from '../characters/format.ts';
import type { Settings } from '../../rules/types.ts';
import type { CardPlay, CardView } from './types.ts';
import { caughtWords, endsWords, keptEndedWords } from './marks.ts';

const view = (over: Partial<CardView> = {}): CardView => ({ progress: null, state: 'Holding you on this post', yours: false, controls: [], notes: {}, ...over });

describe('a state or status is a short status, never a sentence', () => {
  test("Stick Around's old state, a sentence that describes the card and how it ends, is refused by name", () => {
    const old = "Holds you on this post until you check the caster's sentence, or break free for this visit";
    assert.match(wordsProblems('state', old).join('\n'), /state .* is 17 words, over the 6/u);
    assert.match(wordsProblems('state', 'It never holds you: you wrote this post').join('\n'), /state .* is a sentence/u);
  });
  test('a status of eight words is refused for its length, and names the predicate', () => {
    const eight = 'Turning away every card up to the rarity';
    assert.equal(eight.split(' ').length, 8);
    assert.deepEqual(wordsProblems('status', eight), [`the status "${eight}" is 8 words, over the ${STATUS_MAX_WORDS} a status may run`]);
  });
  test('a stop followed by more words, or a colon, is a sentence', () => {
    assert.equal(wordsProblems('status', 'Done. Moving on').length, 1);
    assert.equal(wordsProblems('status', 'Wow! Look').length, 1);
    assert.equal(wordsProblems('status', 'Why? Now').length, 1);
    assert.equal(wordsProblems('status', 'Top: yellow').length, 1);
  });
  test('the drafted words pass', () => {
    for (const ok of ['Holding you on this post', 'Not holding you · you wrote it', 'Not holding you · you played it', 'Done holding you', 'Broke free this visit', '41% washed for you', '3 strips, 1 peeled', 'Turning away cards up to uncommon', 'Sparkling every post by that character', "Pinned to its board's top", '2 of 3 stacked', 'Set, face down to everyone else', 'Face down on this post', 'Washed clean', 'Ended by an admin']) {
      assert.deepEqual(wordsProblems('state', ok), [], ok);
    }
    assert.deepEqual(wordsProblems('state', 'Washed clean.'), []);
  });
  test('nothing at all is refused', () => {
    assert.deepEqual(wordsProblems('state', '  '), ['the state is empty']);
  });
});

describe('a view that holds the reader or covers the post names its way out', () => {
  test('a covering view with no ends is refused by name', () => {
    assert.deepEqual(viewProblems(view(), { holds: false, covers: true }), ['the view "Holding you on this post" covers the post and has no ends, its way out']);
  });
  test('a holding view with no ends is refused by name', () => {
    assert.deepEqual(viewProblems(view(), { holds: true, covers: false }), ['the view "Holding you on this post" holds the reader and has no ends, its way out']);
  });
  test('an empty ends is no way out', () => {
    assert.equal(viewProblems(view({ ends: ' ' }), { holds: true, covers: false }).length, 1);
  });
  test('with an ends it passes; a view that neither holds nor covers needs none', () => {
    assert.deepEqual(viewProblems(view({ ends: 'Ends when you press Break free.' }), { holds: true, covers: true }), []);
    assert.deepEqual(viewProblems(view({ state: 'Done holding you' }), { holds: false, covers: false }), []);
  });
  test("the view's own state is checked too", () => {
    assert.equal(viewProblems(view({ state: 'Top: yellow', ends: 'x' }), { holds: true, covers: false }).length, 1);
  });
});

describe('sprungWords', () => {
  const at = '2026-11-05T12:00:00.000Z';
  test('a quote spring: who set it, on what day, and whose quote set it off', () => {
    assert.equal(sprungWords({ setter: 'Pipewrench', setAt: at, quoter: 'Spritey', trigger: 'quote' }, 'UTC'), 'Set face down by Pipewrench on November 5; sprang when Spritey quoted it.');
  });
  test('what could not be read is left out, never guessed', () => {
    assert.equal(sprungWords({ setter: null, setAt: null, quoter: null, trigger: 'quote' }, 'UTC'), 'Set face down by someone; sprang when a post quoted it.');
  });
  test('a quote spring under Who anyone, which has no conditions to show, still names the quoter', () => {
    /* An Anyone spring carries no `when`, so its conditions are all null; the quoter is named all the same. */
    assert.equal(sprungWords({ setter: 'Pipewrench', setAt: at, quoter: 'Spritey', trigger: 'quote', ...springConditions({}) }, 'UTC'), 'Set face down by Pipewrench on November 5; sprang when Spritey quoted it.');
  });
  test('a spring written before the face-down Moves: a reply names its post\'s character, a reaction names no one', () => {
    assert.equal(sprungWords({ setter: 'Pipewrench', setAt: at, quoter: 'Spritey', trigger: 'reply' }, 'UTC'), 'Set face down by Pipewrench on November 5; sprang when Spritey replied to it.');
    const said = sprungWords({ setter: 'Pipewrench', setAt: at, quoter: 'Spritey', trigger: 'reaction' }, 'UTC');
    assert.equal(said, 'Set face down by Pipewrench on November 5; sprang on a reaction.');
    assert.ok(!said.includes('Spritey'));
  });
});

describe('shortQuote', () => {
  test('short text is quoted whole; long text is cut at the last word boundary with an ellipsis', () => {
    assert.equal(shortQuote('the punchline'), '“the punchline”');
    const long = 'the punchline that goes on and on and on past forty characters of a long joke';
    assert.equal(shortQuote(long), '“the punchline that goes on and on and on…”');
    assert.equal(shortQuote('x'.repeat(100)), `“${'x'.repeat(40)}…”`);
    assert.equal(shortQuote(long, Infinity), `“${long}”`);
  });
});

describe('shortQuote cuts whole characters', () => {
  test('a run with no space never leaves half an emoji', () => {
    const run = '\u{1F600}'.repeat(50);
    const said = shortQuote(run);
    assert.equal(said, `\u201c${'\u{1F600}'.repeat(40)}\u2026\u201d`);
    assert.doesNotMatch(said, /[\uD800-\uDFFF]/u, 'no lone surrogate');
    assert.equal(shortQuote('a' + '\u{1F600}'.repeat(45), 40), `\u201ca${'\u{1F600}'.repeat(39)}\u2026\u201d`);
  });
});

describe('sprungWords with conditions', () => {
  const at = '2026-11-05T12:00:00.000Z';
  const base = { setter: 'Pipewrench', setAt: at, quoter: 'Spritey', trigger: 'quote' };
  test('the Lens says each matched condition in full', () => {
    const passage = 'p'.repeat(30) + ' ' + 'q'.repeat(70);
    assert.equal(sprungWords({ ...base, passage: 'the punchline', says: 'nice try' }, 'UTC'), 'Set face down by Pipewrench on November 5; sprang when Spritey quoted “the punchline” saying “nice try”.');
    assert.equal(sprungWords({ ...base, says: 'nice try' }, 'UTC'), 'Set face down by Pipewrench on November 5; sprang when Spritey quoted it saying “nice try”.');
    assert.ok(sprungWords({ ...base, passage }, 'UTC').includes(`quoted “${passage}”.`));
  });
});

describe('readCaughtFate: where a caught play\'s card went, for the Lens', () => {
  const spring = (payload: Record<string, unknown>, character: string | null = 'cPipe') =>
    ({ id: 'sp', kind: 'spring', character, thread: 't', targetActId: null, seq: null, createdAt: '2026-11-02T09:41:00.000Z', payload, currentPayload: {}, editedAt: null, shownEditedAt: null });
  const api = (sp: unknown, staff: boolean) => ({
    actsById: async () => [sp],
    characters: async () => [{ id: 'cPipe', name: 'Pipewrench', ...(staff ? { staff: 'clerk' } : {}) }],
  }) as never;
  test('a player setter took the card', async () => {
    assert.deepEqual(await readCaughtFate(api(spring({ did: 'caught' }), false), 'sp'), { taken: 'Pipewrench' });
  });
  test('a staff setter takes nothing: the card is spent', async () => {
    const fate = await readCaughtFate(api(spring({ did: 'caught' }), true), 'sp');
    assert.deepEqual(fate, {});
    assert.equal(caughtWords('Card Collector', fate ?? undefined), 'Caught by a Card Collector. It did nothing, and its card is spent.');
  });
  test('a setter that could not be read yields no claim: never "spent"', async () => {
    const none = { actsById: async () => [spring({ did: 'caught' })], characters: async () => [] } as never;
    assert.equal(await readCaughtFate(none, 'sp'), null);
  });
  test('a spring written before has no did: the card was spent', async () => {
    assert.deepEqual(await readCaughtFate(api(spring({ outcome: { do: 'payout' } }), false), 'sp'), {});
  });
});

describe('an end, in both tenses', () => {
  const ends = '2026-11-08T12:00:00.000Z';
  const at = Date.parse(ends);
  test('says "Ends" a minute before its end, and "Ended" at it and after, with the same date', () => {
    assert.equal(endsWords(ends, at - 60_000), `Ends ${dayAndTime(ends)}`);
    assert.equal(endsWords(ends, at), `Ended ${dayAndTime(ends)}`);
    assert.equal(endsWords(ends, at + 60_000), `Ended ${dayAndTime(ends)}`);
  });
});

describe('the way out of a card that keeps, once its time is up', () => {
  const ends = '2026-11-08T12:00:00.000Z';
  const after = Date.parse(ends) + 60_000;
  test('says it ended, and that posts written while it was up keep it, with the date as a live end says it', () => {
    assert.equal(keptEndedWords(ends, after), `${endsWords(ends, Date.parse(ends) - 60_000).replace(/^Ends /u, 'Ended ')}. Posts written while it was up keep it.`);
    assert.match(keptEndedWords(ends, after), /^Ended .+\. Posts written while it was up keep it\.$/u);
  });
  test('passes the Lens word rules as the ends of a view that covers the post, beside a short state', () => {
    assert.deepEqual(viewProblems(view({ state: 'Lifting every post', ends: keptEndedWords(ends, after) }), { holds: false, covers: true }), []);
  });
});

describe('pierceWords: what a play that got past a ward says', () => {
  test('names the card it was played on, and the Ward it got past where there was one', () => {
    assert.equal(pierceWords('Cheap Shot'), 'Played on a Cheap Shot');
    assert.equal(pierceWords('Cheap Shot', 'Force Field'), 'Played on a Cheap Shot, past Force Field');
  });
});

describe('a rewind\'s words: the Lens and the moment picker', () => {
  test('the count says one card and many, in the two forms', () => {
    assert.equal(hiddenWords(1), '1 later card hidden until it ends');
    assert.equal(hiddenWords(3), '3 later cards hidden until it ends');
  });
  test('a moment is named for the post as first posted, for its edit or for the card that landed, with the date given', () => {
    assert.equal(momentWords('first', 'Nov 14, 9:02 PM'), 'As first posted, Nov 14, 9:02 PM');
    assert.equal(momentWords('edit', 'Nov 14, 9:02 PM'), 'Edit of Nov 14, 9:02 PM');
    assert.equal(momentWords('play', 'Nov 14, 9:02 PM', 'Graffiti'), 'When Graffiti landed, Nov 14, 9:02 PM');
  });
  test('the tile, the tag, the way back, the legend and the empty line are the plan\'s words, and say "play" where they say it at all', () => {
    assert.deepEqual([PRESENT_TILE, PRESENT_LABEL, PRESENT_BACK, REWIND_LEGEND, REWIND_NOTHING], ['Return to present', 'The present', 'Back to the rewind', 'Rewind to', 'Nothing to rewind on this post']);
    for (const w of [PRESENT_TILE, PRESENT_LABEL, PRESENT_BACK, REWIND_LEGEND, REWIND_NOTHING, hiddenWords(2), momentWords('edit', 'x')]) assert.doesNotMatch(w, /\bcast/iu);
  });
});

describe('lensAbout edge cases', () => {
  const cards = [{ key: 'k1', summary: 'One.' }, { key: 'k2', summary: 'Two.' }];
  const back = (card: string, revealed?: CardPlay['revealed']): CardPlay => ({ id: `p-${card}`, card, layer: 1, caster: 'c', message: '', config: {}, playedAt: '2026-10-01T00:00:00Z', post: 'p', faceDown: true, ...(revealed ? { revealed } : {}) });
  test('a sprung kind whose own play has no revealed card is still the back\'s line, and another spring\'s reveal is not read', () => {
    assert.equal(lensAbout(cards, 'kb:card-back:s1', [back('kb:card-back:s1'), back('kb:card-back:s2', { card: 'k2', spring: 's2', at: 'x' })]), LENS_BACK_ABOUT);
  });
  test('with no cards at all, a card key and a sprung back give null or the back\'s line, never a throw', () => {
    assert.equal(lensAbout([], 'k1', []), null);
    assert.equal(lensAbout([], 'kb:card-back', []), LENS_BACK_ABOUT);
    assert.equal(lensAbout([], 'kb:card-back:s1', [back('kb:card-back:s1', { card: 'k1', spring: 's1', at: 'x' })]), null);
  });
  test('a function summary is the line under the settings, and null without them', () => {
    const calls = [{ key: 'k1', summary: (s: Settings) => `Lasts ${(s as unknown as { n: number }).n} days.` }];
    assert.equal(lensAbout(calls, 'k1', [], { n: 7 } as unknown as Settings), 'Lasts 7 days.');
    assert.equal(lensAbout(calls, 'k1', []), null);
  });
  test('a kind that only starts like the back kind is a card key, not a back', () => {
    assert.equal(lensAbout([{ key: 'kb:card-backer', summary: 'Backer.' }], 'kb:card-backer', []), 'Backer.');
    assert.equal(lensAbout(cards, 'kb:card-backer', []), null);
  });
});

describe('the article before a card\'s name', () => {
  test('suits the name, in a pierce\'s line and a cut play\'s', () => {
    assert.equal(pierceWords('Autocorrect'), 'Played on an Autocorrect');
    assert.equal(pierceWords('Autocorrect', 'Force Field'), 'Played on an Autocorrect, past Force Field');
    assert.equal(pierceWords('Cheap Shot'), 'Played on a Cheap Shot');
    assert.equal(cutByWords('Overreaction'), 'Ended early by an Overreaction');
    assert.equal(cutByWords('Buzzkill'), 'Ended early by a Buzzkill');
  });
});

describe('a surface card\'s words', () => {
  test('are the engine\'s own where the card gives none, and the card\'s where it does', () => {
    assert.deepEqual(surfaceWords(undefined), SURFACE_WORDS);
    assert.deepEqual(surfaceWords({}), SURFACE_WORDS);
    const logDraw = { verb: 'tagged', noun: 'tag', nouns: 'tags', surface: 'the wall' };
    assert.deepEqual(surfaceWords({ logDraw }), { ...logDraw, washVerb: 'washed' });
    assert.deepEqual(surfaceWords({ logDraw, logWash: { verb: 'scrubbed' } }), { ...logDraw, washVerb: 'scrubbed' });
  });
  test('a share is whole percents rounded down, and one too small for a percent is under 1%, never 0%', () => {
    assert.equal(surfaceShare(699, 'the wall'), '6% of the wall');
    assert.equal(surfaceShare(100, 'the wall'), '1% of the wall');
    assert.equal(surfaceShare(99, 'the wall'), 'under 1% of the wall');
    assert.equal(surfaceShare(1, 'the wall'), 'under 1% of the wall');
    assert.equal(surfaceShare(0, 'the wall'), '0% of the wall');
    assert.equal(surfaceShare(-500, 'the wall'), '0% of the wall');
  });
});

test('a cutting play\'s row names the Gimmick it ended', () => {
  assert.equal(cutWords('Sugar Coat'), 'Ended the Sugar Coat here early');
});
