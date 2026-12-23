/**
 * Laugh Track (segment 9 of the run sheet): a studio audience on cue, on two of the owner's posts. `fan-site`, Reply Guy's seat (`tweener`), who casts;
 * Chadluminum (`wholesome`) then reads and meets the cues.
 *
 * The play form's post is Spritey's "I killed 99 zombies but a witch ain't one" (thread 6, "Left 4 Dead"); a second play of the card, for the boo, lands
 * on Snuckles's "Y'all like beans?" (thread 7, "What is a pointless post?"). Then:
 *   1. the form     Reply Guy opens the hand and arms Laugh Track on the zombies post. The two phrases are typed under a cut, the punch line first; on film the
 *                   second cue's sound is picked (cheer; the first keeps the laugh a cue starts with). Asserted: the form holds both cues and their sounds,
 *                   and is on film at most 2 s.
 *   2. the landing  the card is thrown; the label comes in on the hit.
 *   3. the reader   a cut to Chadluminum reading. The pointer finds the cues in reading order: "killed 99 zombies" (the audience cheers), then "a witch ain't one"
 *                   (it laughs), and moves off each so its words are read. Asserted for each: the place is marked heard and offers its replay (the deck is
 *                   filmed without captions).
 *   4. the beans    a cut to the second thread, in `hot-rod` (the run sheet's look for the boo), framed with the long post above the short one. The
 *                   caster's second Laugh Track is played, the page scrolls down to the short post, where the card lands, and the pointer finds "beans" (a boo).
 *                   Same assertions.
 *   5. the end      the label goes out; all three reactions have been heard.
 * After the render, the score is asked for each reaction's own file (by its bytes' hash), started inside the film.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { endTake, gesture, landed, lookAs, playThroughForm, point, scrollToPost, seatAs, tap, unfilmed, postOf, waitFor } from '../take.mjs';

export const posts = ['00000000-0000-4000-a000-000000000025', '00000000-0000-4000-a000-000000000028'];
export const stage = { view: 'thread:6' };
const [FIRST, SECOND] = posts;
const CASTER = 'tweener';
const READER = 'wholesome';
const CUES = [{ phrase: "a witch ain't one", sound: 'laugh' }, { phrase: 'killed 99 zombies', sound: 'cheer' }];
const BOO = { phrase: 'beans', sound: 'boo' };
const SECOND_THREAD = `[...document.querySelectorAll('h1')].map((h) => h.textContent).join('|') === 'What is a pointless post?'`;
const VERB = { laugh: 'laughs', cheer: 'cheers', boo: 'boos' };

const CUE = (i) => `document.querySelectorAll('form.kb-play .kb-play-config-cue')[${i}]`;
const ADD = `[...document.querySelectorAll('form.kb-play button')].find((b) => b.textContent === 'Add a cue')`;
const SOUND = (i, label) => `[...${CUE(i)}.querySelectorAll('label')].find((l) => l.textContent.trim() === '${label}')`;
const FILLED = `[...document.querySelectorAll('form.kb-play .kb-play-config-cue')].map((c) => [c.querySelector('input:not([type=radio])').value, c.querySelector('input[type=radio]:checked')?.closest('label')?.textContent.trim().toLowerCase()])`;

/** Brings `find` into the middle of the form's own scroll, under the cut (the form is taller than its panel). */
const reveal = (d, find) => d.cam.evaluate(`(() => {
  const e = ${find};
  for (let p = e.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight <= p.clientHeight || !/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
    const r = e.getBoundingClientRect(), box = p.getBoundingClientRect();
    p.scrollTop += r.top + r.height / 2 - (box.top + box.height / 2);
  }
})()`);

/** Types `text` into the focused field, a key every few frames, unevenly. */
async function type(deck, text) {
  const gaps = [4, 6, 3, 7, 4, 5, 3];
  let i = 0;
  for (const ch of text) { deck.cam.key(ch); await deck.run(gaps[i++ % gaps.length] / deck.fps); }
}

/** Points at the cue of `sound` on the post, which fires it, and asserts it was heard. */
async function hear(deck, seq, sound, seed) {
  const cue = `document.querySelector('#post-${seq} .dw-lt-cue[data-sound="${sound}"]')`;
  await point(deck, cue, 0.7, seed);
  await deck.run(0.25);
  await deck.check(`${sound}: the place is marked heard`, `${cue}.classList.contains('dw-lt-fired')`);
  /* The deck is filmed without captions, so what was heard is read from the place's own name; the sound itself is asked of the score in `after`. */
  await deck.check(`${sound}: the place now offers "Replay: the audience ${VERB[sound]}"`, `(${cue}.getAttribute('aria-label') ?? '').endsWith('Replay: the audience ${VERB[sound]}')`);
}

/** Takes the pointer off the cue, under its line, so the words and their glow are read. */
async function moveOff(deck, seq, sound, seed) {
  const at = await deck.cam.evaluate(`(() => { const r = document.querySelector('#post-${seq} .dw-lt-cue[data-sound="${sound}"]').getBoundingClientRect(); return { x: r.right, y: r.bottom }; })()`);
  await point(deck, { x: at.x + 60, y: at.y + 75 }, 0.4, seed);
}

/** Scrolls the page down `by` px over `seconds`, filmed, easing in and out. */
async function scrollDown(deck, by, seconds) {
  const from = await deck.cam.evaluate('document.scrollingElement.scrollTop');
  await deck.run(seconds, async (t) => {
    const k = Math.min(1, (t + 1 / deck.fps) / seconds);
    await deck.cam.evaluate(`document.scrollingElement.scrollTop = ${from + by * k * k * (3 - 2 * k)}`);
  });
}

export async function take(deck) {
  const { cam } = deck;
  const first = await postOf(deck, FIRST);
  await deck.check('the thread shown is "Left 4 Dead"', `[...document.querySelectorAll('h1')].map((h) => h.textContent).join('|') === 'Left 4 Dead'`);
  await scrollToPost(deck, FIRST);

  await deck.start();
  await gesture(deck);
  await deck.run(0.5);
  deck.still('start: the post, before the card');

  /* --- the form, and the landing ------------------------------------------------------------------------------------------------------------------------- */
  const { formAt } = await playThroughForm(deck, {
    card: 'laugh-track',
    key: FIRST,
    choose: async (d, hold) => {
      /* Cut: both phrases are typed (a new cue's sound is a laugh, the first one's choice), and the second cue's sounds are brought into view. */
      await hold(async () => {
        await point(d, `${CUE(0)}.querySelector('input:not([type=radio])')`, 0.45, 21);
        await tap(d);
        await type(d, CUES[0].phrase);
        await reveal(d, ADD);
        await point(d, ADD, 0.3, 23);
        await tap(d);
        await d.run(0.3);
        await type(d, CUES[1].phrase);
        await reveal(d, SOUND(1, 'Cheer'));
        await point(d, SOUND(1, 'Laugh'), 0.3, 22);
      });
      /* Filmed: the second cue's sound is picked. */
      await point(d, SOUND(1, 'Cheer'), 0.3, 24);
      await tap(d);
      await d.run(0.2);
      const filled = await cam.evaluate(FILLED);
      d.assert(`the form holds both cues and their sounds (${JSON.stringify(filled)})`, JSON.stringify(filled) === JSON.stringify(CUES.map((c) => [c.phrase, c.sound])));
      d.still('the form: the cues picked');
    },
  });
  const form = Number((deck.t - formAt).toFixed(2));
  deck.note.formSeconds = form;
  deck.assert(`the form is on film for ${form} s, at most 2`, form <= 2);
  await landed(deck, FIRST, { label: 'laugh-track' });
  await deck.run(0.3);
  deck.still('the card on the post, the label in');
  await deck.run(0.5);

  /* --- the reader ---------------------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, READER);
  await scrollToPost(deck, FIRST);
  await deck.check('the reader sees the post with both places cued', `document.querySelectorAll('#post-${first.seq} .dw-lt-cue').length >= 2`);
  await deck.run(0.3);
  await hear(deck, first.seq, 'cheer', 31);
  await deck.run(0.6);
  await moveOff(deck, first.seq, 'cheer', 34);
  await hear(deck, first.seq, 'laugh', 32);
  await deck.run(0.3);
  await moveOff(deck, first.seq, 'laugh', 35);
  deck.still('the reader has found the cheer and the laugh');
  await deck.run(0.6);

  /* --- the second post ----------------------------------------------------------------------------------------------------------------------------------- */
  await unfilmed(deck, async (tick) => {
    await cam.evaluate(`window.__kbDeck.show('thread:7')`);
    await waitFor(deck, tick, SECOND_THREAD, 'the second thread alone on the page');
    /* The redrawn screen's entrance is over before the film goes on. */
    for (let i = 0; i < 1.5 * deck.fps; i++) await tick();
  });
  await lookAs(deck, 'boo');
  await deck.check('the second thread alone is on the page', SECOND_THREAD);
  await scrollToPost(deck, SECOND, 500);
  const second = await postOf(deck, SECOND);
  await deck.run(0.3);
  await deck.play({ seat: CASTER, card: 'laugh-track', seq: second.seq, thread: second.thread, config: { cues: [BOO] } });
  /* The reader scrolls on down to the short post: a landing waits until its post is framed. */
  await scrollDown(deck, 270, 0.7);
  await landed(deck, SECOND);
  await deck.run(0.4);
  await hear(deck, second.seq, 'boo', 33);
  await deck.run(0.3);
  await moveOff(deck, second.seq, 'boo', 36);
  deck.still('the beans post: the audience boos');
  await endTake(deck, 1.0);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  deck.still('end: all three heard');
}

/** Each reaction's own file (one of its sound's three takes) is started inside the film. */
export async function after(deck, { score, wav }) {
  const names = new Map();
  for (const sound of ['laugh', 'cheer', 'boo']) {
    for (const n of [1, 2, 3]) {
      const sha = createHash('sha256').update(readFileSync(new URL(`../../../instances/divided-world/ui/sounds/${sound}-${n}.mp3`, import.meta.url))).digest('hex');
      names.set(sha, sound);
    }
  }
  const bufferOf = new Map();
  const started = {};
  for (const e of score.events) {
    if (e.op === 'set' && e.args[0] === 'buffer') bufferOf.set(e.node, e.args[1]);
    if (e.op !== 'start') continue;
    const sound = names.get(score.buffers[bufferOf.get(e.node)]?.sha256);
    if (sound) (started[sound] ??= []).push(Number((e.t - score.zero).toFixed(3)));
  }
  deck.note.reactions = started;
  for (const sound of ['laugh', 'cheer', 'boo']) {
    const at = started[sound]?.[0];
    deck.assert(`the score holds the ${sound} at ${at} s of the film, and the WAV sounds there`, at !== undefined && at >= 0 && at < deck.t && wav.rms(at, at + 0.8) > 0.005);
  }
}
