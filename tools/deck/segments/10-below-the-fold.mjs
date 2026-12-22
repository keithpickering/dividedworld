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
import { ARTICLE, endTake, gesture, landed, point, postOf, scrollToPost, tap } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-000000000010'];
export const stage = { view: 'thread:1' };

const [POST] = posts;
const CASTER = 'accountant';

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const post = await postOf(deck, POST);
  const article = ARTICLE(post.seq);
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  await scrollToPost(deck, POST, 90);
  await cam.move(1500, 430);
  const words = await cam.evaluate(`[...${article}.querySelectorAll('.kb-bb')].map((e) => e.textContent).join(' ').trim()`);
  await deck.start();
  await gesture(deck);
  await deck.frame();
  deck.still('start: the post before the card');
  await deck.run(0.5);

  /* --- the throw, and the label on the hit ----------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: CASTER, card: 'below-the-fold', seq: post.seq, thread: post.thread });
  await landed(deck, POST, { label: 'below-the-fold' });
  deck.note.labelAt = Number(deck.t.toFixed(3));
  say('label in on the hit');

  /* --- the slam into a bar --------------------------------------------------------------------------------------------------------------------------- */
  /** The fold as the page shows it: whether the bar says it is open, and whether the row is hidden. */
  const FOLD = `(() => { const b = ${article}?.querySelector('.kb-fold-toggle'), row = ${article}?.querySelector('[data-kb-post-row]'); return b && row ? { open: b.getAttribute('aria-expanded') === 'true', hidden: row.hidden } : null; })()`;
  /* Films until the fold reads as asked, at most `max` seconds, then `settle` more for its motion to end. */
  const untilFold = async (open, max, settle) => {
    let f = await cam.evaluate(FOLD);
    for (let i = 0; i < max * F && !(f && f.open === open && f.hidden === !open); i++) { await deck.frame(); f = await cam.evaluate(FOLD); }
    await deck.run(settle);
    return cam.evaluate(FOLD);
  };
  const held = await cam.evaluate(FOLD);
  deck.assert(`the row is held open through the landing, under its bar (${JSON.stringify(held)})`, held !== null && held.open === true && held.hidden === false);
  let f = await untilFold(false, 4, 0.7);
  deck.assert(`the row has slammed shut into a spoiler bar (${JSON.stringify(f)})`, f !== null && f.open === false && f.hidden === true);
  deck.still('shut: the spoiler bar');

  /* --- opened ---------------------------------------------------------------------------------------------------------------------------------------- */
  const bar = () => cam.evaluate(`(() => { const r = ${article}.querySelector('.kb-fold-words').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await point(deck, await bar(), 0.7, 31);
  await deck.run(0.25);
  say('open');
  const pressed = await bar();
  await tap(deck);
  /* The hand moves off the bar a little, so the words are seen. */
  await point(deck, { x: pressed.x - 60, y: pressed.y + 70 }, 0.4, 32);
  f = await untilFold(true, 2, 0.6);
  deck.assert(`the bar is opened (${JSON.stringify(f)})`, f !== null && f.open === true && f.hidden === false);
  await deck.check(`the post's words are on the screen, readable ("${words}")`, `(() => {
    const el = ${article}.querySelector('[data-kb-post-row] .kb-bb');
    if (!el || el.textContent.trim() !== ${JSON.stringify(words)}) return false;
    const range = document.createRange(); range.selectNodeContents(el);
    const r = range.getClientRects()[0];
    return Boolean(r) && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  })()`);
  await deck.run(0.8);
  deck.still('open: the words readable');

  /* --- closed again ---------------------------------------------------------------------------------------------------------------------------------- */
  await point(deck, await bar(), 0.6, 33);
  await deck.run(0.2);
  say('close');
  await tap(deck);
  f = await untilFold(false, 2, 0.4);
  deck.assert(`the bar is closed again (${JSON.stringify(f)})`, f !== null && f.open === false && f.hidden === true);
  await point(deck, { x: 1500, y: 450 }, 0.6, 34);
  deck.still('closed again: the bar');
  await endTake(deck, 1.3);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  deck.still('end: the folded post');
}
