/**
 * The ad's last run of posts, in order: four bars of the song, cut faster and faster (shots.mjs's `storm1` to `storm4`: 4 posts, 8, 12 and 12). Each is a
 * post alone on a thread of its own, which the stage (stage.tsx, `view=run:<n>`) opens with its cards already on it.
 *
 * It is a pile-up and not a record: who says what, and what is played on whom, is made up here for variety (the owner, 2026-12-28: "Variety is more
 * important than accuracy for the final rapid fire shots"). So no face is seen twice in any six posts in a row, and the cards go from one on a post to three and up to eight. The 40-second film goes from
 * the second bar straight to the last, so the faces stay apart across that join too.
 *
 * The order inside a bar (`ORDER`) is also what keeps the cutting from flashing: bright posts stand by bright ones and dark by dark, the inks are deep ones and every look is a dark one, so that
 * less than a quarter of the picture goes light and dark more than three times in a second (WCAG 2.3.1; about a fifth does, at its worst). Measure the film again after changing the order, a color or a look.
 */

/** @typedef {[card: string, config?: object, marks?: readonly (readonly [string, string, number, number, number])[], kept?: object]} Played */

/* The cards, dressed. */
const ink = (color) => ['whoops', { color }], smoke = (color) => ['hot-box', { color }], curtain = (fabric) => ['its-curtains', { fabric }];
const tape = (phrase, replacement) => ['autocorrect', { phrase, replacement }], arrow = (phrase, words) => ['this', { phrase, words }];
const wrapped = (paper, ribbon) => ['present-for-you', { paper, ribbon }];
/** A wall with stencils on it: [which, its paint, how far across and down the post, how many ems wide]. */
const wall = (...marks) => ['graffiti', {}, marks];
const FAB = ['feelin-fab'], CHAIR = ['steel-chair'], KICK = ['kick-me'], HEADS = ['heads-will-roll'], WHO = ['whodunnit'], ADS = ['adflock'];
/** Enough of a post for a flock to cover. */
const MEMO = (first) => `${first}\n\nPer my documentation, this was settled in 2003.\n\nAny other answer is a rough draft of this one.\n\nPlease direct questions to the documentation.\n\nThe documentation is releasing soon.`;
/** A post cut into so many pieces: the picture cuts to it as they burst apart (shots.mjs). */
const cut = (pieces) => ['cut-to-pieces', { pieces }];
/* Two that a reader is in the middle of, as their browser keeps it: the picture cuts to them as they go on (shots.mjs). */
/** An old TV over the post, its fine tuning `off` the post's station and its hold a little off, so the dial is turned through static and past a ghost of the post. */
const tune = (off) => ['tune-it-out', {}, undefined, { station: { x: 0.5, y: 0.5 }, dials: { x: 0.5 - off, y: 0.62 }, channels: [{ x: 0.98, y: 0.1 }, { x: 0.99, y: 0.5 }, { x: 0.99, y: 0.9 }], deal: ['border-1', 'border-2', 'border-3'] }];
/** A console with so many characters of the post typed out. */
const slog = (shown) => ['console-slog', {}, undefined, { shown }];
const PINK = '#ff2bd6', CYAN = '#12a9cc', YELLOW = '#c79a00', ORANGE = '#f07a12', PURPLE = '#8a3ffc', LIME = '#5aa51c';

/**
 * `near` is how close the picture stands: on the whole post, where most of the cards' fun is, unless it says the poster's face beside the words, the face alone, or the screen the card put over it.
 * `crowd` is the reactions on it, where Heads Will Roll sets them loose: a different handful each time, some with one kind far over the rest and some about even. `x-<code>` is an emoji by its code point.
 * @type {readonly { by: string, look: string, mode?: string, words: string, near?: 'words' | 'face' | 'screen', crowd?: Readonly<Record<string, number>>, cards: readonly Played[] }[]}
 */
export const RUN = [
  /* A bar of four: one card each, plain to see, but for the foil under the first puzzle. */
  { by: 'Snuckles', look: 'hot-rod', words: "Y'all like beans?", cards: [ink(CYAN)] },
  { by: 'Chadluminum', look: 'fan-site', words: "You've lost it!", cards: [FAB, FAB, FAB, cut(12)] },
  { by: 'coolguy2003', look: 'midnight', words: 'ok unpopular opinion but water levels are good :D', near: 'words', cards: [tape('water levels', 'zombies')] },
  { by: 'Serious Deer', look: 'house', mode: 'dark', words: 'You would do well to address the pillow shading.', cards: [CHAIR] },
  /* Eight: one or two. */
  { by: 'ONTOPIC 5.0', look: 'hot-rod', words: 'Please return to the topic of beans.', near: 'words', cards: [tape('beans', 'chairs'), smoke(LIME)] },
  { by: 'QC-1000', look: 'midnight', words: 'What on earth is a wiggler?', near: 'screen', cards: [tune(0.1)] },
  { by: 'Hotel Mario', look: 'fan-site', words: 'Why dontcha tell us how you really feel?', cards: [wall(['mustache', 'yellow', 0.3, 0.5, 15], ['x', 'red', 0.72, 0.5, 10])] },
  { by: 'Snuckles', look: 'midnight', words: 'I got arrested for hitting people with chairs!', near: 'words', cards: [arrow('I got arrested', 'explains a lot'), CHAIR] },
  { by: 'Spritey', look: 'hot-rod', words: 'I forgot what it was. But it exists', cards: [wall(['smiley', 'yellow', 0.42, 0.5, 17]), cut(24)] },
  { by: 'Reply Guy', look: 'midnight', words: 'The walk looks like it was hard to make 💪', cards: [FAB, KICK] },
  { by: 'FanGaME', look: 'fan-site', words: MEMO('The answer to the thread title is yes.'), cards: [ADS] },
  { by: 'Chadluminum', look: 'midnight', words: 'I want the meeting to be successful.', cards: [curtain('red')] },
  /* Twelve: two to four. */
  { by: 'Hotel Mario', look: 'hot-rod', words: 'What the hell happened to you in college?', near: 'words', cards: [FAB, FAB, ink(PURPLE)] },
  { by: 'Serious Deer', look: 'hot-rod', words: 'I have a list.', near: 'words', cards: [arrow('I have a list', 'is a threat'), smoke(PURPLE)] },
  { by: 'Snuckles', look: 'fan-site', words: "What's shading?", cards: [WHO, ink(LIME)] },
  { by: 'QC-1000', look: 'hot-rod', words: 'Your sprite has been declined.', crowd: { 'x-274c': 12, 'red-flag': 7, 'thumbs-down': 5, 'x-1f6ab': 3 }, cards: [FAB, HEADS] },
  { by: 'ONTOPIC 5.0', look: 'midnight', words: 'This thread is about a thread.', cards: [CHAIR, FAB, FAB] },
  { by: 'coolguy2003', look: 'fan-site', words: 'reminds me of college :D', near: 'face', cards: [smoke(CYAN), KICK] },
  { by: 'Chadluminum', look: 'midnight', words: 'I killed 99 zombies but a witch ain\'t one', crowd: { 'x-1f9df': 99, 'x-1fa93': 30, 'x-1f480': 24, 'x-1f9f9': 16, 'x-1f9e0': 10 }, cards: [ink(PINK), HEADS] },
  { by: 'Serious Deer', look: 'midnight', words: 'It was created with the assistance of generative AI.', cards: [tape('generative AI', 'spaghetti'), wall(['crown', 'yellow', 0.5, 0.4, 16])] },
  { by: 'Hotel Mario', look: 'fan-site', words: "I'm gonna write a lettah", cards: [wrapped('cherry', 'gold')] },
  { by: 'Reply Guy', look: 'midnight', words: 'Is that good or bad?', cards: [curtain('purple')] },
  { by: 'FanGaME', look: 'hot-rod', words: 'My demo is ninety percent done.', near: 'screen', cards: [slog(12)] },
  { by: 'Spritey', look: 'midnight', words: 'We need to break our chains.', cards: [CHAIR, ink(YELLOW)] },
  /* Twelve more: everything. */
  { by: 'coolguy2003', look: 'midnight', words: 'who keeps throwing chairs :(', cards: [FAB, CHAIR, CHAIR, ink(PURPLE)] },
  { by: 'Serious Deer', look: 'fan-site', words: 'I withdraw my list.', near: 'words', cards: [tape('withdraw', 'wiggle'), FAB, FAB, wall(['x', 'red', 0.4, 0.5, 14])] },
  { by: 'Snuckles', look: 'hot-rod', words: 'That does it!', cards: [FAB, ink(LIME), CHAIR, KICK] },
  { by: 'QC-1000', look: 'fan-site', words: 'Hear, hear!', cards: [FAB, FAB, FAB, wrapped('bubblegum', 'sky'), KICK] },
  { by: 'Hotel Mario', look: 'midnight', words: 'Everyone fuggetsabout Hotel Mario!', near: 'screen', cards: [slog(9), ink(PINK)] },
  { by: 'Reply Guy', look: 'midnight', words: 'Big talk from a guy with no chair', near: 'words', cards: [arrow('no chair', 'yet'), CHAIR, CHAIR, CHAIR] },
  { by: 'Spritey', look: 'midnight', words: 'Divided we stand', cards: [ink(CYAN), ink(PINK), cut(24)] },
  { by: 'ONTOPIC 5.0', look: 'midnight', words: 'I have lost control of the topic.', near: 'screen', cards: [tune(0.3)] },
  { by: 'coolguy2003', look: 'midnight', words: 'best forum ever :D', cards: [wall(['heart', 'pink', 0.3, 0.5, 15], ['heart', 'red', 0.7, 0.5, 15]), CHAIR, smoke(CYAN), KICK] },
  { by: 'FanGaME', look: 'fan-site', words: MEMO('I accept your apology.'), cards: [FAB, FAB, ADS] },
  { by: 'Chadluminum', look: 'hot-rod', words: 'Nobody is safe.', crowd: { tomato: 9, 'x-1fa91': 8, 'x-1f4a3': 8, cursing: 7, 'x-1f52a': 6, vomiting: 5 }, cards: [FAB, wall(['smiley', 'yellow', 0.5, 0.5, 18]), HEADS, KICK] },
  { by: 'QC-1000', look: 'hot-rod', words: 'Everything is approved.', crowd: { 'x-2705': 24, 'hundred-points': 21, 'thumbs-up': 18, salute: 15, 'x-1f389': 13, 'folded-hands': 11, 'x-1f43c': 9 }, cards: [FAB, FAB, FAB, ink(YELLOW), ink(CYAN), CHAIR, HEADS, KICK] },
];

/**
 * The order the film shows them in, by place in `RUN`. A post's foil, ink and reactions are drawn from its place in `RUN` (stage.tsx), so a new order here moves the posts as they were filmed
 * and measured, where one made in the list would draw them all afresh.
 */
export const ORDER = [...RUN.keys()].slice(0, 24).concat([0, 3, 1, 7, 5, 10, 2, 4, 8, 6, 9, 11].map((n) => 24 + n));
