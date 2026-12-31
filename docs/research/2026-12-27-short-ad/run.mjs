/**
 * The ad's last run of posts, in order: four bars of the song, cut faster and faster (shots.mjs's `storm1` to `storm4`: 4 posts, 8, 12 and 12). Each is a
 * post alone on a thread of its own, which the stage (stage.tsx, `view=run:<n>`) opens with its cards already on it.
 *
 * It is a pile-up and not a record: who says what, and what is played on whom, is made up here for variety (the owner, 2026-12-28: "Variety is more
 * important than accuracy for the final rapid fire shots"). So no face is seen twice in any six posts in a row, and the cards go from one on a post to three and up to eight. The 40-second film goes from
 * the second bar straight to the last, so the faces stay apart across that join too.
 *
 * The order inside a bar is also what keeps the cutting from flashing: bright posts stand by bright ones and dark by dark, the inks are deep ones and every look is a dark one, so that
 * less than a quarter of the picture goes light and dark more than three times in a second (WCAG 2.3.1; about a fifth does, at its worst). Measure the film again after changing the order, a color or a look.
 */

/** @typedef {[card: string, config?: object, marks?: readonly (readonly [string, string, number, number, number])[]]} Played */

/* The cards, dressed. */
const ink = (color) => ['whoops', { color }], smoke = (color) => ['hot-box', { color }], curtain = (fabric) => ['its-curtains', { fabric }];
const tape = (phrase, replacement) => ['autocorrect', { phrase, replacement }], arrow = (phrase, words) => ['this', { phrase, words }], note = (sentence) => ['stick-around', { sentence }];
const wrapped = (paper, ribbon) => ['present-for-you', { paper, ribbon }], emoji = (sign, quadrant) => ['overreaction', { emoji: sign, quadrant }];
/** A wall with stencils on it: [which, its paint, how far across and down the post, how many ems wide]. */
const wall = (...marks) => ['graffiti', {}, marks];
const FAB = ['feelin-fab'], CHAIR = ['steel-chair'], KICK = ['kick-me'], HEADS = ['heads-will-roll'], CONSOLE = ['console-slog'], BLIND = ['blind-study'], WHO = ['whodunnit'];
/** A post cut into so many pieces: the picture cuts to it as they burst apart (shots.mjs). */
const cut = (pieces) => ['cut-to-pieces', { pieces }];
const PINK = '#ff2bd6', CYAN = '#12a9cc', YELLOW = '#c79a00', ORANGE = '#f07a12', PURPLE = '#8a3ffc', LIME = '#5aa51c';

/**
 * `near` is how close the picture stands: on the whole post, where most of the cards' fun is, unless it says the poster's face beside the words, or the face alone.
 * `crowd` is the reactions on it, where Heads Will Roll sets them loose: a different handful each time, some with one kind far over the rest and some about even. `x-<code>` is an emoji by its code point.
 * @type {readonly { by: string, look: string, mode?: string, words: string, near?: 'words' | 'face', crowd?: Readonly<Record<string, number>>, cards: readonly Played[] }[]}
 */
export const RUN = [
  /* A bar of four: one card each, plain to see, but for the foil under the first puzzle. */
  { by: 'Snuckles', look: 'hot-rod', words: "Y'all like beans?", cards: [ink(CYAN)] },
  { by: 'Chadluminum', look: 'fan-site', words: "You've lost it!", cards: [FAB, FAB, FAB, cut(12)] },
  { by: 'coolguy2003', look: 'midnight', words: 'ok unpopular opinion but water levels are good :D', near: 'words', cards: [tape('water levels', 'zombies')] },
  { by: 'Serious Deer', look: 'house', mode: 'dark', words: 'You would do well to address the pillow shading.', cards: [CHAIR] },
  /* Eight: one or two. */
  { by: 'ONTOPIC 5.0', look: 'hot-rod', words: 'Please return to the topic of beans.', near: 'words', cards: [tape('beans', 'chairs'), smoke(LIME)] },
  { by: 'QC-1000', look: 'midnight', words: 'What on earth is a wiggler?', cards: [wall(['mustache', 'yellow', 0.3, 0.5, 15], ['x', 'red', 0.72, 0.5, 10])] },
  { by: 'Hotel Mario', look: 'fan-site', words: 'Why dontcha tell us how you really feel?', near: 'words', cards: [smoke(PINK)] },
  { by: 'Snuckles', look: 'midnight', words: 'I got arrested for hitting people with chairs!', cards: [CHAIR, CHAIR] },
  { by: 'Spritey', look: 'hot-rod', words: 'I forgot what it was. But it exists', cards: [wall(['smiley', 'yellow', 0.42, 0.5, 17]), cut(24)] },
  { by: 'Reply Guy', look: 'midnight', words: 'The walk looks like it was hard to make 💪', cards: [FAB, KICK] },
  { by: 'FanGaME', look: 'fan-site', words: 'The answer to the thread title is yes.', cards: [ink(ORANGE), CHAIR] },
  { by: 'Chadluminum', look: 'midnight', words: 'I want the meeting to be successful.', cards: [curtain('red')] },
  /* Twelve: two to four. */
  { by: 'Hotel Mario', look: 'hot-rod', words: 'What the hell happened to you in college?', near: 'words', cards: [FAB, FAB, ink(PURPLE)] },
  { by: 'Serious Deer', look: 'hot-rod', words: 'I have a list.', near: 'face', cards: [ink(CYAN), ink(PINK)] },
  { by: 'Snuckles', look: 'fan-site', words: "What's shading?", cards: [ink(LIME), FAB, cut(12)] },
  { by: 'QC-1000', look: 'hot-rod', words: 'Your sprite has been declined.', crowd: { 'x-274c': 12, 'red-flag': 7, 'thumbs-down': 5, 'x-1f6ab': 3 }, cards: [FAB, HEADS] },
  { by: 'ONTOPIC 5.0', look: 'midnight', words: 'This thread is about a thread.', cards: [CHAIR, FAB, FAB] },
  { by: 'coolguy2003', look: 'fan-site', words: 'reminds me of college :D', near: 'face', cards: [smoke(CYAN), KICK] },
  { by: 'Chadluminum', look: 'midnight', words: 'I killed 99 zombies but a witch ain\'t one', crowd: { 'x-1f9df': 99, 'x-1fa93': 30, 'x-1f480': 24, 'x-1f9f9': 16, 'x-1f9e0': 10 }, cards: [ink(PINK), HEADS] },
  { by: 'Serious Deer', look: 'midnight', words: 'It was created with the assistance of generative AI.', cards: [tape('generative AI', 'spaghetti'), wall(['crown', 'yellow', 0.5, 0.4, 16])] },
  { by: 'Hotel Mario', look: 'fan-site', words: "I'm gonna write a lettah", cards: [wall(['sunshine', 'red', 0.5, 0.5, 18]), KICK] },
  { by: 'Reply Guy', look: 'midnight', words: 'Is that good or bad?', cards: [wall(['smiley', 'lime', 0.35, 0.5, 14], ['heart', 'pink', 0.75, 0.5, 12]), CHAIR] },
  { by: 'FanGaME', look: 'hot-rod', words: 'My demo is ninety percent done.', near: 'words', cards: [tape('ninety', 'nine'), smoke(ORANGE)] },
  { by: 'Spritey', look: 'midnight', words: 'We need to break our chains.', cards: [CHAIR, ink(YELLOW)] },
  /* Twelve more: everything. */
  { by: 'QC-1000', look: 'fan-site', words: 'Hear, hear!', cards: [FAB, FAB, wall(['mustache', 'pink', 0.45, 0.45, 17]), KICK] },
  { by: 'Snuckles', look: 'hot-rod', words: 'That does it!', cards: [FAB, ink(LIME), CHAIR, KICK] },
  { by: 'ONTOPIC 5.0', look: 'midnight', words: 'I have lost control of the topic.', near: 'face', cards: [tape('topic', 'spaghetti'), CHAIR, CHAIR, smoke(LIME)] },
  { by: 'coolguy2003', look: 'midnight', words: 'best forum ever :D', cards: [wall(['heart', 'pink', 0.3, 0.5, 15], ['heart', 'red', 0.7, 0.5, 15]), CHAIR, smoke(CYAN), KICK] },
  { by: 'Reply Guy', look: 'midnight', words: 'Big talk from a guy with no chair', cards: [tape('guy', 'wiggler'), wall(['x', 'red', 0.3, 0.5, 13], ['crown', 'cyan', 0.7, 0.4, 13]), smoke(YELLOW), KICK] },
  { by: 'FanGaME', look: 'fan-site', words: 'I accept your apology.', cards: [FAB, FAB, FAB, CHAIR, ink(PURPLE)] },
  { by: 'Spritey', look: 'midnight', words: 'Divided we stand', cards: [ink(CYAN), ink(PINK), cut(24)] },
  { by: 'Hotel Mario', look: 'midnight', words: 'Everyone fuggetsabout Hotel Mario!', cards: [ink(PINK), ink(CYAN), CHAIR, KICK] },
  { by: 'Chadluminum', look: 'hot-rod', words: 'Nobody is safe.', crowd: { tomato: 9, 'x-1fa91': 8, 'x-1f4a3': 8, cursing: 7, 'x-1f52a': 6, vomiting: 5 }, cards: [FAB, wall(['smiley', 'yellow', 0.5, 0.5, 18]), HEADS, KICK] },
  { by: 'Serious Deer', look: 'fan-site', words: 'I withdraw my list.', cards: [FAB, FAB, ink(ORANGE), ink(PINK), cut(48)] },
  { by: 'coolguy2003', look: 'midnight', words: 'who keeps throwing chairs :(', cards: [FAB, CHAIR, CHAIR, ink(YELLOW)] },
  { by: 'QC-1000', look: 'hot-rod', words: 'Everything is approved.', crowd: { 'x-2705': 24, 'hundred-points': 21, 'thumbs-up': 18, salute: 15, 'x-1f389': 13, 'folded-hands': 11, 'x-1f43c': 9 }, cards: [FAB, FAB, FAB, ink(YELLOW), ink(CYAN), CHAIR, HEADS, KICK] },
];
