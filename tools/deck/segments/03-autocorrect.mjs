/**
 * Segment 3, Autocorrect on `midnight` (the run sheet's `03-autocorrect`), in the second sample thread ("Rate my sandwich"):
 *   1. The accountant plays it through the hand and the play form on the real post: one word taped ("chip"), the label in on the hit.
 *   2. A long post the accountant wrote (`autocorrect-own-1`) is taped by another seat: its phrase everywhere it occurs.
 *   3. Two more corrections land on the real post, one after the other, each phrase holding the last whole, so each tape covers the one
 *      before it and the stack reads as its top tape's words: three stacked.
 *   4. A reader peeks under a strip: drags it by one end, holds it up, lets it lay back.
 *   5. The author peels one. Autocorrect's tape is stuck on for the author for `autocorrect.holdHours` (24) after it lands, so the long post's play
 *      is stamped 25 hours old by the fake's clock as it lands (live, with its landing), and the hold has ended when the accountant takes the seat.
 */
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap, writePost } from '../take.mjs';

const REAL = '00000000-0000-4000-8000-000000000010';
const OWN = 'autocorrect-own-1';
export const posts = [REAL, OWN];
export const stage = { view: 'thread:1' };

const BODY = 'Sandwich update, since you all asked. The sandwich has been moved to the good shelf. I have reheated the sandwich twice and I regret the second time. '
  + 'If anyone touches my sandwich I will know. The new mustard is on the sandwich, not beside it. A toast to the sandwich. '
  + 'Ratings close Friday; after that the sandwich is history and I will be writing its memoir.';

const F = 60;
const Q = (v) => JSON.stringify(v);
/** How far the form's submit button is below what its scrolling box shows, px: what the kit's second hold scrolls. */
const SCROLL_NEEDED = `(() => { const b = document.querySelector('form.kb-play button[type="submit"]'); for (let e = b?.parentElement; e; e = e.parentElement) { const over = b.getBoundingClientRect().bottom - (e.getBoundingClientRect().bottom - 24); if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return Math.max(0, Math.round(over)); } return 0; })()`;

export async function take(deck) {
  const { cam } = deck;
  await deck.start();
  await gesture(deck);
  const real = await postOf(deck, REAL);
  const post = (seq) => `document.getElementById('post-${seq}')`;
  /* The strips drawn on a post: the pieces of tape, and the words written on them. */
  const strips = (seq) => `[...(${post(seq)}?.querySelectorAll('.dw-ac-piece') ?? [])].map((p) => p.getAttribute('data-kb-ac-piece'))`;
  const stripCount = (seq) => cam.evaluate(`new Set(${strips(seq)}).size`);
  const anchors = (seq) => cam.evaluate(`[...(${post(seq)}?.querySelectorAll('[data-kb-ac-anchor]') ?? [])].map((a) => a.getAttribute('aria-label')).join(' | ')`);
  const until = async (label, expr, max = 3) => {
    for (let i = 0; i < max * F && !(await cam.evaluate(expr)); i++) await deck.frame();
    await deck.check(label, expr);
  };

  /* --- 1. one word, through the play form ------------------------------------------------------------------------------------------------------- */
  const field = (label) => `[...document.querySelectorAll('form.kb-play input')].find((i) => i.labels[0]?.textContent === ${Q(label)})`;
  let rnd = 7;
  const type = async (text) => {
    for (const ch of text) {
      cam.key(ch);
      rnd = (rnd * 31 + 17) % 101;
      await deck.run((3 + (rnd % 6)) / F);
    }
  };
  let formFrom = 0, scroll = null, cut = 0;
  await playThroughForm(deck, {
    card: 'autocorrect', key: REAL,
    choose: async (d, hold) => {
      /* The kit films 0.3 s of the form before this. */
      formFrom = d.t - 0.3;
      await point(d, field('Phrase to cover'), 0.3, 21);
      await tap(d);
      await type('chip');
      await hold(async () => {
        await point(d, field('Cover it with'), 0.3, 22);
        await tap(d);
        await type('crouton');
      });
      scroll = await d.cam.evaluate(SCROLL_NEEDED);
    },
  });
  deck.note.form = { seconds: Number((deck.t - formFrom).toFixed(2)), submitScrollPx: scroll };
  await landed(deck, REAL, { label: 'autocorrect' });
  await until('one word is taped: "chip" reads as "crouton"', `(${post(real.seq)}?.querySelector('[data-kb-ac-anchor]')?.getAttribute('aria-label') ?? '').includes('crouton')`);
  await deck.run(1.3);
  deck.still('one word taped');

  /* --- 2. a phrase, everywhere in a long post --------------------------------------------------------------------------------------------------- */
  /* The long post is the accountant's own, written now, off the film. */
  const own = await writePost(deck, { seat: 'accountant', key: OWN, body: BODY, thread: 1 });
  await scrollToPost(deck, OWN, 80);
  await deck.run(0.3);
  /* This play is stamped a day old by the fake's clock (it lands live all the same), so that the author's hold on it has ended when the accountant comes to peel it. */
  await cam.evaluate('window.__kbDeck.fake.clock.advance(-25 * 3600e3)');
  await deck.play({ seat: 'snuckles', card: 'autocorrect', seq: own.seq, thread: 1, config: { phrase: 'sandwich', replacement: 'casserole' } });
  await cam.evaluate('window.__kbDeck.fake.clock.advance(25 * 3600e3)');
  await landed(deck, OWN);
  const places = (BODY.match(/sandwich/gi) ?? []).length;
  await until(`"sandwich" is taped at all ${places} places in the long post`, `${post(own.seq)}?.querySelectorAll('[data-kb-ac-anchor]').length === ${places}`);
  await deck.run(1.4);
  deck.still('a phrase taped everywhere in a long post');

  /* --- 3. three corrections stacked ------------------------------------------------------------------------------------------------------------- */
  /* Each correction's phrase holds the one before it whole, so each tape lies wholly over the last and the stack reads as its top
   * tape's words. Tape is layered as real tape is (the tape design, section 8): a phrase that only overlaps the one before leaves the
   * lower tape's uncovered end showing beside the top one, and the line reads garbled. */
  const STACK = [
    { seat: 'tweener', phrase: 'chip is a bold choice', replacement: 'soup was a cry for help' },
    { seat: 'wholesome', phrase: 'The chip is a bold choice', replacement: 'A single pickle is the real hero' },
  ];
  await scrollToPost(deck, REAL, 90);
  await deck.run(0.3);
  for (const [i, c] of STACK.entries()) {
    await deck.play({ seat: c.seat, card: 'autocorrect', seq: real.seq, thread: 1, config: { phrase: c.phrase, replacement: c.replacement } });
    await landed(deck, REAL);
    if (i < STACK.length - 1) await deck.run(0.8);
  }
  await until('three corrections are stacked on the post', `${post(real.seq)}?.querySelectorAll('[data-kb-ac-anchor]').length === 3`);
  await deck.run(1.3);
  /* The stack reads as one correction: wherever a lower strip lies (inset past its tilt), the strip on top is the last one played. */
  const TOP = STACK.at(-1).replacement;
  const covered = `(() => {
    const p = ${post(real.seq)}; const pieces = [...p.querySelectorAll('.dw-ac-piece')];
    const top = pieces.reduce((t, x) => (Number(getComputedStyle(x).zIndex) > Number(getComputedStyle(t).zIndex) ? x : t));
    const key = top.getAttribute('data-kb-ac-piece'); let seen = 0;
    for (const lo of pieces.filter((x) => x.getAttribute('data-kb-ac-piece') !== key)) {
      const r = lo.getBoundingClientRect();
      for (let fx = 0; fx <= 1; fx += 0.1) for (const fy of [0.3, 0.5, 0.7]) {
        const x = r.left + 4 + (r.width - 8) * fx, y = r.top + r.height * fy;
        const hit = document.elementsFromPoint(x, y).map((e) => e.closest('.dw-ac-piece')).find(Boolean);
        if (hit?.getAttribute('data-kb-ac-piece') !== key) return false;
        seen++;
      }
    }
    const label = p.querySelector('[data-kb-ac-anchor]')?.getAttribute('aria-label') ?? '';
    return seen > 0 && label.includes(${Q(TOP)});
  })()`;
  deck.note.stack = await cam.evaluate(`(() => { const p = ${post(real.seq)}; return [...p.querySelectorAll('.dw-ac-piece')].map((x) => { const r = x.getBoundingClientRect(); return { key: x.getAttribute('data-kb-ac-piece'), z: getComputedStyle(x).zIndex, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; }); })()`);
  await deck.check(`the stack reads as its top correction's words alone: "${TOP}"`, covered);
  deck.still('three corrections stacked');

  /* A change of seat must leave one tree of the thread on the page. */
  const oneTree = async (seqs) => { for (const seq of seqs) await deck.check(`post ${seq} is on the page once`, `document.querySelectorAll('#post-${seq}').length === 1`); };

  /* --- 4. a reader peeks a strip ---------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, null);
  await oneTree([real.seq, own.seq]);
  await scrollToPost(deck, OWN, 80);
  await deck.run(0.5);
  await until('the reader sees the tape', `${post(own.seq)}?.querySelector('.dw-ac-hit') !== null`);
  /* The grips of the post's first stretch of tape that shows: its right end. */
  const grip = (n) => `(() => { const h = ${post(own.seq)}.querySelectorAll('.dw-ac-hit')[${n}]; const r = h.getBoundingClientRect(); return { left: r.left, right: r.right, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`;
  const first = await cam.evaluate(grip(0));
  deck.note.strip = first;
  await point(deck, { x: first.right - 7, y: first.y }, 0.7, 23);
  await cam.press();
  await deck.run(0.1);
  await point(deck, { x: first.left + first.w * 0.25, y: first.y - first.h * 1.1 }, 0.9, 24);
  const lifted = `${post(own.seq)}.querySelector('.dw-ac-flap') !== null`;
  await until('the reader lifts a strip and the words under it show', lifted, 1);
  await deck.run(0.8);
  deck.still('a reader peeks a strip');
  await point(deck, { x: first.right - 10, y: first.y }, 0.6, 25);
  await cam.release();
  await deck.run(0.8);
  await until('the strip the reader let go has laid back down', `${post(own.seq)}.querySelector('.dw-ac-flap') === null`, 1);

  /* --- 5. the author peels one ------------------------------------------------------------------------------------------------------------------ */
  await seatAs(deck, 'accountant');
  await oneTree([real.seq, own.seq]);
  await scrollToPost(deck, OWN, 80);
  await deck.run(0.6);
  await until('the author\'s strips are unstuck after the hold', `!(${post(own.seq)}?.querySelector('[data-kb-ac-anchor]')?.getAttribute('aria-label') ?? 'Stuck on').includes('Stuck on')`);
  const end = await cam.evaluate(grip(0));
  await point(deck, { x: end.right - 6, y: end.y }, 0.7, 26);
  await cam.press();
  /* Held still: the corner lifts, and at `pickMs` (1 s) the end is picked. */
  await deck.run(0.6);
  await deck.check('the author holds an end still and its corner lifts', `${post(own.seq)}.querySelector('.dw-ac-fold') !== null`);
  deck.still('the corner lifting');
  await deck.run(0.7);
  /* The slow pull, past the strip's far end, well under the pace at which the tape tears. */
  const to = { x: end.left - 70, y: end.y + 8 };
  const seconds = Math.max(1.4, (end.right - to.x) / 65);
  await point(deck, to, seconds, 27);
  await cam.release();
  await deck.run(0.6);
  /* A strip peeled for good leaves the page: the post says what was under it, and one place fewer is taped. */
  deck.note.left = { places, anchors: await anchors(own.seq) };
  await deck.check('one strip is peeled off for good and "sandwich" reads there', `(() => { const p = ${post(own.seq)}; return p.querySelectorAll('.dw-ac-piece').length === ${places - 1} && [...p.querySelectorAll('[aria-live], [role=status]')].some((e) => /Peeled\\. Under it: “sandwich”/i.test(e.textContent)); })()`);
  deck.still('the author has peeled one');
  await endTake(deck, 1.2);
}
