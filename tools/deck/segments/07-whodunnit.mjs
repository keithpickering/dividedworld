/**
 * Whodunnit? (segment 7 of the run sheet): the byline becomes a stand-in, seen by a reader. `house` light, Snuckles's seat, who only reads; the card is played by
 * another seat (Serious Deer's player), on a post neither of them wrote.
 *
 * The post is on the world's second thread, and is scrolled to the top of the page before the film, since a landing waits until its post is framed. Then:
 *   1. 0 to 2 s    the pointer glides to the post's author. Asserted: the postbit names the author, and the post wears no card.
 *   2. the play    the card is thrown at the post; on the frame its flood starts to open (the hit) the label comes in.
 *   3. the landing Asserted: the postbit and its picture are the instance's stand-in ("Anonymous", "Could be anyone."), and the post wears the card's mark.
 *   4. the end     the pointer crosses the stand-in; the label goes out. Whodunnit? wears off with time, so the take ends on it settled.
 */
import { glide } from '../../hype/pointer.mjs';

export const stage = { view: 'thread:1' };

export const posts = ['00000000-0000-4000-8000-00000000000f'];
/** Where the sheet's post is in the deck's world. */
const AT = { thread: 1, seq: 1 };
const CASTER = 'accountant';

const ARTICLE = `document.getElementById('post-${AT.seq}').closest('article')`;
const BYLINE = `(() => { const a = ${ARTICLE}, b = a.querySelector('.kb-postbit'); return {
  name: b.querySelector('.kb-postbit-name')?.textContent ?? null,
  face: b.querySelector('.kb-postbit-none')?.textContent ?? null,
  text: b.innerText,
  mark: a.querySelector('.kb-mark[data-kb-card="whodunnit"]') !== null,
}; })()`;
/** The radius of the landing's flood, in px: 0 until the hit, null where no landing is drawn. */
const FLOOD = `(() => { const f = document.querySelector('.kb-landing-flood .kb-glass-pane-face'); if (!f) return null; return parseFloat(/circle\\(([\\d.]+)px/.exec(getComputedStyle(f).clipPath)?.[1] ?? '0'); })()`;

const toTop = (cam, top = 90) => cam.evaluate(`(() => { const el = document.getElementById('post-${AT.seq}'); document.scrollingElement.scrollTop += el.getBoundingClientRect().top - ${top}; })()`);
const middleOf = (cam, selector) => cam.evaluate(`(() => { const r = ${ARTICLE}.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);

export async function take(deck) {
  const { cam } = deck;
  await toTop(cam);

  await deck.start();
  /* The page's sound is unlocked by a gesture: a modifier's key, which does nothing else. */
  await cam.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))`);

  const who = await middleOf(cam, '.kb-postbit-name');
  let p = { x: 1250, y: 640 };
  const go = async (to, seconds, seed) => {
    const path = glide(p, to, seconds, { seed });
    await cam.move(p.x, p.y);
    await deck.run(seconds, async (t) => { const q = path.at(t); await cam.move(q.x, q.y); });
    p = to;
  };
  await go({ x: who.x + 85, y: who.y + 30 }, 1.4, 7);
  await deck.run(0.6);
  const before = await cam.evaluate(BYLINE);
  deck.note.before = before;
  deck.assert(`the post is signed by its author ("${before.name}") and wears no card`, before.name !== null && before.name !== 'Anonymous' && !before.mark);
  deck.still('start: the post and its author');

  /* --- the play, and its landing ------------------------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: CASTER, card: 'whodunnit', seq: AT.seq, thread: AT.thread });
  let radius = 0;
  for (let i = 0; i < 2 * deck.fps && !(radius > 0); i++) { await deck.frame(); radius = await cam.evaluate(FLOOD); }
  deck.assert(`the card hits the post: the landing's flood is opening (radius ${radius}px)`, radius > 0);
  await cam.evaluate(`window.__kbDeck.label('whodunnit')`);
  deck.note.hitAt = Number(deck.t.toFixed(3));
  await deck.run(0.25);
  deck.still('the beat: the card on the post, the label in');
  for (let i = 0; i < 3 * deck.fps && (await cam.evaluate(FLOOD)) !== null; i++) await deck.frame();
  deck.assert('the landing is over', (await cam.evaluate(FLOOD)) === null);

  /* --- the stand-in -------------------------------------------------------------------------------------------------------------------------------------- */
  await deck.run(0.8);
  const after = await cam.evaluate(BYLINE);
  deck.note.after = after;
  deck.assert(`stand-in: the byline and its picture are the stand-in's ("${after.name}", "${after.face}")`, after.name === 'Anonymous' && after.face === 'A' && after.text.includes('Could be anyone.'));
  deck.assert('stand-in: the post wears the card\'s mark', after.mark);
  deck.still('the byline is a stand-in');
  const stand = await middleOf(cam, '.kb-postbit-name');
  await go({ x: stand.x + 150, y: stand.y + 55 }, 1.2, 13);
  await deck.run(0.8);
  await cam.evaluate('window.__kbDeck.unlabel()');
  await deck.run(1.2);
  deck.assert('the label has gone before the last frame', await cam.evaluate(`document.querySelector('.kb-deck-label') === null`));
  deck.assert('the byline is still the stand-in at the end', (await cam.evaluate(BYLINE)).name === 'Anonymous');
  deck.still('end: settled');
}
