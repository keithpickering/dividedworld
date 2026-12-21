/**
 * Segment 10, Below the Fold, on a reader's page (docs/plans/2026-12-21-effects-deck-plan.md, Task 12; the run sheet's entry): the reader's seat is Chadluminum
 * (`wholesome`), and the card is played by Serious Deer (`accountant`) on post 2 of the sample's second thread. The reader works the bar with the mouse.
 *
 *   1. The post, at rest. The card is thrown; its label goes in on the hit's frame.
 *   2. The row is held open through the landing, then slams shut into a spoiler bar. Asserted: the bar is drawn, says it is not expanded, and the row is hidden.
 *   3. The reader glides to the bar and presses it: the row unfolds. Asserted: the bar is expanded and the post's words are on the screen, readable.
 *   4. The reader presses it again: the row slams shut. Asserted: the bar is not expanded and the row is hidden.
 *   5. The label goes out and the folded post rests.
 */
import { glide } from '../../hype/pointer.mjs';

export const posts = ['00000000-0000-4000-8000-000000000010'];
export const stage = { look: 'blue-steel', as: 'wholesome', view: 'thread:1' };

/** Where that post stands in the stage's world. */
const WHERE = { thread: 1, seq: 2 };
const PLAYER = 'accountant';

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const POST = `document.getElementById('post-${WHERE.seq}')`;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  /* The page is scrolled by assigning `scrollTop`: an awaited scrollTo never returns while the camera's time is frozen. */
  const scrollTo = (top) => cam.evaluate(`(() => { document.scrollingElement.scrollTop += ${POST}.getBoundingClientRect().top - ${top}; })()`);

  const pointer = { x: 1500, y: 430 };
  const glideTo = async (to, seconds, seed) => {
    const path = glide({ ...pointer }, to, seconds, { seed });
    await deck.run(seconds + 1 / F, async (t) => { Object.assign(pointer, path.at(t)); await cam.move(pointer.x, pointer.y); });
  };

  await scrollTo(90);
  await cam.move(pointer.x, pointer.y);
  const words = await cam.evaluate(`[...${POST}.querySelectorAll('.kb-bb')].map((e) => e.textContent).join(' ').trim()`);
  await deck.start();
  await deck.frame();
  deck.still('start: the post before the card');
  await deck.run(0.5);

  /* --- the throw, and the label on the hit ----------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: PLAYER, card: 'below-the-fold', seq: WHERE.seq, thread: WHERE.thread });
  const HIT = `(() => { const a = document.querySelector('.kb-landing-card')?.getAnimations()[0]; if (!a) return null; const t = a.effect.getTiming(); return { now: a.currentTime, hit: t.delay + t.duration }; })()`;
  let hit = null;
  for (let i = 0; i < 4 * F && !(hit && hit.now >= hit.hit); i++) { await deck.frame(); hit = await cam.evaluate(HIT); }
  deck.assert(`the card hits the post (its throw is at ${hit?.now?.toFixed?.(0)} of ${hit?.hit} ms)`, Boolean(hit && hit.now >= hit.hit));
  await cam.evaluate(`window.__kbDeck.label('below-the-fold')`);
  deck.note.labelAt = Number(deck.t.toFixed(3));
  say('label in on the hit');

  /* --- the slam into a bar --------------------------------------------------------------------------------------------------------------------------- */
  /** The fold as the page shows it: whether the bar says it is open, and whether the row is hidden. */
  const FOLD = `(() => { const b = ${POST}?.querySelector('.kb-fold-toggle'), row = ${POST}?.querySelector('[data-kb-post-row]'); return b && row ? { open: b.getAttribute('aria-expanded') === 'true', hidden: row.hidden } : null; })()`;
  /* Films until the fold reads as asked, at most `max` seconds, then `settle` more for its motion to end. */
  const untilFold = async (open, max, settle) => {
    let f = await cam.evaluate(FOLD);
    for (let i = 0; i < max * F && !(f && f.open === open && f.hidden === !open); i++) { await deck.frame(); f = await cam.evaluate(FOLD); }
    await deck.run(settle);
    return cam.evaluate(FOLD);
  };
  let f = await untilFold(false, 4, 0.7);
  deck.assert(`the row has slammed shut into a spoiler bar (${JSON.stringify(f)})`, f !== null && f.open === false && f.hidden === true);
  deck.still('shut: the spoiler bar');

  /* --- opened ---------------------------------------------------------------------------------------------------------------------------------------- */
  const bar = () => cam.evaluate(`(() => { const r = ${POST}.querySelector('.kb-fold-words').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const click = async () => { await cam.press(); await deck.run(0.12); await cam.release(); await deck.frame(); };
  await glideTo(await bar(), 0.7, 31);
  await deck.run(0.25);
  say('open');
  await click();
  /* The hand moves off the bar a little, so the words are seen. */
  await glideTo({ x: pointer.x - 60, y: pointer.y + 70 }, 0.4, 32);
  f = await untilFold(true, 2, 0.6);
  deck.assert(`the bar is opened (${JSON.stringify(f)})`, f !== null && f.open === true && f.hidden === false);
  await deck.check(`the post's words are on the screen, readable ("${words}")`, `(() => {
    const el = ${POST}.querySelector('[data-kb-post-row] .kb-bb');
    if (!el || el.textContent.trim() !== ${JSON.stringify(words)}) return false;
    const range = document.createRange(); range.selectNodeContents(el);
    const r = range.getClientRects()[0];
    return Boolean(r) && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  })()`);
  await deck.run(0.8);
  deck.still('open: the words readable');

  /* --- closed again ---------------------------------------------------------------------------------------------------------------------------------- */
  await glideTo(await bar(), 0.6, 33);
  await deck.run(0.2);
  say('close');
  await click();
  f = await untilFold(false, 2, 0.4);
  deck.assert(`the bar is closed again (${JSON.stringify(f)})`, f !== null && f.open === false && f.hidden === true);
  await glideTo({ x: 1500, y: 450 }, 0.6, 34);
  deck.still('closed again: the bar');
  await cam.evaluate('window.__kbDeck.unlabel()');
  await deck.run(1.3);
  deck.assert('the label has gone before the last frame', await cam.evaluate(`document.querySelector('.kb-deck-label') === null`));
  deck.still('end: the folded post');
}
