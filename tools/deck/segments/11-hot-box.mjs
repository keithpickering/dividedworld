/**
 * Hot Box (segment 11 of the run sheet): smoke over a post. `midnight`, Human Josh's seat (`roboto`), who casts; a reader then meets the smoke.
 *
 * On thread 0's "Please stop humming at the machine.":
 *   1. the form     Human Josh opens the hand and arms Hot Box on the post; on film the pointer picks cyan. Asserted: cyan is the color checked, and the form
 *                   is on film at most 2 s.
 *   2. the landing  the card is thrown; the label comes in on the hit, and the smoke rolls in. Asserted: the fog is at its finest rung, and the smoke lies
 *                   thick over the words (read from the fog's own canvases) before the seat changes.
 *   3. the reader   a cut to a reader. Asserted: the smoke lies thick over the words. The pointer glides along the line and back, parting it. Asserted: over the
 *                   words the smoke is thin (read from the fog's own canvases).
 *   4. the end      the pointer leaves the post; the smoke rolls back. Asserted: it is thick over the words again. The label goes out.
 */
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000d'];
const [POST] = posts;
const COLOR = 'Cyan';

const swatch = (name) => `document.querySelector('form.kb-play input[type=radio][aria-label="${name}"]')?.closest('label')`;

/** The boxes of the post's words: where the reader wants to read. */
const WORDS = (seq) => `(() => {
  const walk = document.createTreeWalker(document.getElementById('post-${seq}'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.data.includes('humming') || n.parentElement.closest('.kb-visually-hidden')) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const b = r.getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
  }
  return null;
})()`;

/** How thick the smoke is over the words, 0 to 1: the mean alpha of the fog's canvases at points along them. */
const THICK = (seq) => `(() => {
  const words = ${WORDS(seq)};
  const canvases = [...document.querySelectorAll('#post-${seq} canvas.dw-hotbox-smoke')];
  if (!words || !canvases.length) return null;
  const probe = document.createElement('canvas'); probe.width = probe.height = 1;
  const g = probe.getContext('2d', { willReadFrequently: true });
  let sum = 0, n = 0;
  for (let i = 0; i < 12; i++) {
    const x = words.left + (words.right - words.left) * (i + 0.5) / 12, y = (words.top + words.bottom) / 2;
    g.clearRect(0, 0, 1, 1);
    for (const c of canvases) {
      const r = c.getBoundingClientRect();
      if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
      g.drawImage(c, (x - r.left) * c.width / r.width, (y - r.top) * c.height / r.height, 1, 1, 0, 0, 1, 1);
    }
    sum += g.getImageData(0, 0, 1, 1).data[3] / 255; n++;
  }
  return Math.round(sum / n * 1000) / 1000;
})()`;

export async function take(deck) {
  const { cam } = deck;
  const { seq } = await postOf(deck, POST);
  await scrollToPost(deck, POST);

  await deck.start();
  await gesture(deck);
  await deck.run(0.5);
  deck.still('start: the post, before the card');

  /* --- the form, and the landing ------------------------------------------------------------------------------------------------------------------------- */
  const { formAt } = await playThroughForm(deck, {
    card: 'hot-box',
    key: POST,
    choose: async (d, hold) => {
      /* Cut: the pointer comes to the swatches ('Violet' is only where it rests before the pick). Filmed: the pick. */
      await hold(async () => { await point(d, swatch('Violet'), 0.4, 41); });
      await point(d, swatch(COLOR), 0.3, 42);
      await tap(d);
      await d.run(0.2);
      await d.check(`the smoke's color is picked: ${COLOR}`, `document.querySelector('form.kb-play input[type=radio][aria-label="${COLOR}"]').checked`);
      d.still('the form: the color picked');
    },
  });
  const form = Number((deck.t - formAt).toFixed(2));
  deck.note.formSeconds = form;
  deck.assert(`the form is on film for ${form} s, at most 2`, form <= 2);
  await landed(deck, POST, { label: 'hot-box' });
  await deck.run(0.3);
  deck.still('the card on the post, the label in');
  await deck.run(1.2);
  await deck.check('the fog is at its finest rung, level 0', `document.querySelector('#post-${seq} .dw-hotbox')?.getAttribute('data-dw-fog-level') === '0'`);
  const rolled = await cam.evaluate(THICK(seq));
  deck.assert(`the smoke rolls in: in the caster's seat it covers the words (${rolled})`, rolled > 0.6);
  deck.still('the smoke has rolled in');

  /* --- the reader ---------------------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, null);
  await scrollToPost(deck, POST);
  const words = await cam.evaluate(WORDS(seq));
  deck.assert('the post\'s words are on the page', words !== null);
  const y = (words.top + words.bottom) / 2;
  await deck.run(0.8);
  const thick = await cam.evaluate(THICK(seq));
  deck.assert(`smoke: it lies thick over the words (${thick})`, thick > 0.6);
  deck.still('the smoke over the words');

  await point(deck, { x: words.left - 10, y: y + 8 }, 0.8, 43);
  await point(deck, { x: words.right + 10, y: y - 4 }, 1.1, 44);
  await point(deck, { x: words.left + (words.right - words.left) * 0.4, y: y + 6 }, 0.7, 45);
  const parted = await cam.evaluate(THICK(seq));
  /* THICK is null where the canvases or the words have gone, which is not parted smoke. */
  deck.assert(`parted: the smoke over the words is thin (${parted}, from ${thick})`, parted !== null && parted > 0 && parted < thick * 0.4);
  await deck.check('the fog\'s canvases are still on the post', `document.querySelectorAll('#post-${seq} canvas.dw-hotbox-smoke').length > 0`);
  deck.still('parted: the words show through');
  await deck.run(0.5);

  /* --- it rolls back ------------------------------------------------------------------------------------------------------------------------------------- */
  await point(deck, { x: words.right + 420, y: words.top - 260 }, 0.6, 46);
  await deck.run(2.8);
  const back = await cam.evaluate(THICK(seq));
  deck.assert(`the smoke has rolled back over the words (${back}, from ${parted})`, back > thick * 0.8);
  await endTake(deck, 1.0);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  deck.still('end: rolled back');
}
