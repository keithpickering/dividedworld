/**
 * Segment 1, Whoops! on `house` light (the run sheet's `01-whoops`), on the thread "The system always gets me down": Spritey's rant, the first post, with
 * Snuckles's "Hear, hear!" under it.
 *   1. The rant stands bare long enough to see its words. Reply Guy plays Whoops! on it through the hand and the play form, picking Cyan; the label is in on
 *      the hit. Where ink lands is rolled from the play's id (tools/deck/inkseed.mjs). No splat in reach covers every word of a post this long, so the ids
 *      before the one that leaves the fewest bare are spent, and the take asserts the play took it.
 *   2. A second coat in magenta (Chadluminum) and a third in lime (Human Josh), each by a live play, each id chosen for the words the ink so far leaves bare.
 *   3. A reader who cast nothing (Serious Deer) scrubs until the words are readable again, with a hand that speeds up and then tires: wide, uneven sweeps
 *      over the whole of the ink first, then what still lies on the words, until no ink is over any of them.
 */
import { aimInk, INK_READ, INK_UNDER, INK_WORDS, inkEye, scrubInk } from '../ink.mjs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-a000-000000000019';
/** Snuckles's answer, which stands in frame under the rant. */
const ANSWER = '00000000-0000-4000-a000-00000000001a';
export const posts = [POST, ANSWER];
export const stage = { view: 'thread:4' };

const F = 60;
const COAT = { name: 'Cyan', color: '#19e3ff' };
const LATER = [{ seat: 'wholesome', color: '#ff2bd6' }, { seat: 'roboto', color: '#7dff3a' }];
const READER = 'accountant';
/** How long the hand works the whole of the ink before it goes for the words, and the most it may take in all, seconds. */
const ALL_OVER = 3, MOST = 75;
/** The hand's energy (tools/hype/pointer.mjs's `buzz`, past 1 for a wider, faster stroke than its desperate one) from each second of the scrub on. */
const ENERGY = [[0, 1.5], [1.2, 2.2], [3, 2.6], [9, 2.2], [12, 1.7]];
/** How far the form's submit button is below what its scrolling box shows, px: what the kit's second hold scrolls. */
const SCROLL_NEEDED = `(() => { const b = document.querySelector('form.kb-play button[type="submit"]'); for (let e = b?.parentElement; e; e = e.parentElement) { const over = b.getBoundingClientRect().bottom - (e.getBoundingClientRect().bottom - 24); if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return Math.max(0, Math.round(over)); } return 0; })()`;

export async function take(deck) {
  const { cam } = deck;
  await deck.start();
  await gesture(deck);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  const coats = `new Set([...${post}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => c.dataset.kbLayer)).size`;
  const until = async (label, expr, max = 3) => {
    for (let i = 0; i < max * F && !(await cam.evaluate(expr)); i++) await deck.frame();
    await deck.check(label, expr);
  };
  /* The hand's eye on the ink (tools/deck/ink.mjs), and the post's own words, as its Act holds them. */
  const written = await inkEye(deck, POST);
  const pct = (x) => `${(100 * x).toFixed(0)}%`;

  /* --- 0. the rant, bare ------------------------------------------------------------------------------------------------------------------------- */
  await scrollToPost(deck, POST);
  /* In view: inside the browser window, above the HUD. */
  const bare = await cam.evaluate(`(() => {
    const w = ${INK_WORDS}, main = ${post}.querySelector('.kb-act-main'), top = main.getBoundingClientRect().top + main.clientTop;
    const hud = document.querySelector('section[aria-label="Game HUD"]').getBoundingClientRect().top;
    return { rects: w.rects.length, clear: w.left.length === 0, shown: w.rects.every(([, y, , h]) => top + y > 48 && top + y + h < hud) };
  })()`);
  deck.assert(`the rant stands bare, all ${bare.rects} of its words on screen`, bare.clear && bare.shown && bare.rects === written.split(/\s+/).length);
  await deck.run(1.2);
  deck.still('the rant bare');

  /* --- 1. the color picked, and the ink ----------------------------------------------------------------------------------------------------------- */
  const swatch = `document.querySelector('form.kb-play input[aria-label="${COAT.name}"]')?.closest('label')`;
  let formFrom = 0, scroll = null, foreseen = '';
  await playThroughForm(deck, {
    card: 'whoops', key: POST,
    choose: async (d) => {
      /* The kit films 0.3 s of the form before this. */
      formFrom = d.t - 0.3;
      await point(d, swatch, 0.5, 21);
      await tap(d);
      await d.run(0.3);
      scroll = await d.cam.evaluate(SCROLL_NEEDED);
      /* The ids ahead that would leave more words bare are spent: the next one the backend gives is this play's. */
      const { box, rects } = await cam.evaluate(INK_WORDS);
      foreseen = await aimInk(deck, rects, box);
    },
  });
  deck.note.form = { seconds: Number((deck.t - formFrom).toFixed(2)), submitScrollPx: scroll };
  await landed(deck, POST, { label: 'whoops' });
  await until('the ink covers the post: one coat', `${coats} === 1`);
  await deck.check(`the play took the id foreseen (${foreseen})`, `window.__kbDeck.fake.postPlays([window.__kbDeck.ids.acts['${POST}']]).then((r) => r.plays.some((a) => a.id === '${foreseen}'))`);
  /* The pointer leaves the form's place, where it would rest on the HUD's Menu button, for a bare stretch of the answer under the rant. */
  await point(deck, { x: 1180, y: 565 }, 0.7, 22);
  await deck.run(0.3);
  const first = await cam.evaluate(INK_UNDER);
  deck.assert(`the first coat lies over the words (${pct(first.words)} of the ${first.of} words at least half under it, ${pct(first.points)} of their points)`, first.words > 0.7 && first.points > 0.7);
  deck.still('the ink lands');

  /* --- 2 and 3. a second and a third coat --------------------------------------------------------------------------------------------------------- */
  for (const [i, { seat, color }] of LATER.entries()) {
    const { box, bare: open, rects } = await cam.evaluate(INK_WORDS);
    const next = await aimInk(deck, open.length > 0 ? open : rects, box);
    const id = await deck.play({ seat, card: 'whoops', seq, thread, config: { color } });
    deck.assert(`coat ${i + 2} took the id foreseen (${next})`, id === next);
    await landed(deck, POST);
    await until(i === 0 ? 'a second coat lies over the first' : 'a third coat lies over both', `${coats} === ${i + 2}`);
    await deck.run(i === 0 ? 0.9 : 1.2);
  }
  const all = await cam.evaluate(INK_UNDER);
  deck.assert(`the three coats lie over the words (${pct(all.words)} of the words at least half under them, ${pct(all.points)} of their points)`, all.words > 0.95 && all.points > 0.95);
  deck.still('three coats');

  /* --- 4. a reader scrubs ------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, READER);
  await deck.check('one tree of the thread after the change of seat', `document.querySelectorAll('#post-${seq}').length === 1`);
  await scrollToPost(deck, POST);
  await until('the reader sees three coats', `${coats} === 3`, 5);
  await deck.run(0.4);

  /* The words' block, and the ink's box (the post's content area). */
  const box = await cam.evaluate(`(() => { const rs = [...${post}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => c.getBoundingClientRect()); const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top)); return { x, y, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y }; })()`);
  const { rects } = await cam.evaluate(INK_WORDS);
  deck.assert('the post\'s words are on the page', rects.length > 0);
  const origin = await cam.evaluate(`(() => { const b = ${post}.querySelector('.kb-act-main'), r = b.getBoundingClientRect(); return { x: r.left + b.clientLeft, y: r.top + b.clientTop }; })()`);
  const x0 = Math.min(...rects.map((r) => r[0])), y0 = Math.min(...rects.map((r) => r[1]));
  const words = { x: origin.x + x0, y: origin.y + y0, w: Math.max(...rects.map((r) => r[0] + r[2])) - x0, h: Math.max(...rects.map((r) => r[1] + r[3])) - y0 };
  deck.note.boxes = { words, ink: box };
  deck.assert('the words are under ink', !(await cam.evaluate(INK_READ)));

  const start = { x: words.x + words.w * 0.6, y: words.y + words.h * 3 };
  await point(deck, start, 0.6, 24);
  const from = deck.t;
  const readAt = await scrubInk(deck, { box, words, start, until: INK_READ, energy: ENERGY, allOver: ALL_OVER, most: MOST, seed: 23 });
  deck.note.scrub = { seconds: Number((deck.t - from).toFixed(2)), readAt };
  await until('the reader has scrubbed until no ink lies on any word', INK_READ, 1);
  await deck.check('the scrub selected none of the words', 'getSelection().isCollapsed');
  /* The hand drifts off the words, which stand clear. */
  await point(deck, { x: box.x + box.w - 120, y: words.y + 210 }, 0.8, 26);
  /* The foam over them pops: the last of it is gone about 2.5 s after the hand leaves (by eye, on the film of 1263a62). */
  await deck.run(2.6);
  deck.still('the words come back');
  await endTake(deck, 1.2);
}
