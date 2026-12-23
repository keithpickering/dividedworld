/**
 * Whodunnit? (segment 7 of the run sheet): the byline becomes a stand-in, seen by a reader. `house` light, a reader's seat (Chadluminum, `wholesome`), who only
 * reads; the card is played by another seat (Serious Deer's player), on a post neither of them wrote: Snuckles's, the second of the owner's thread about
 * a favorite Mario fangame.
 *
 * The film opens low on the page, with Spritey's opening line over the top of Snuckles's post, and scrolls down to Snuckles's post, since a
 * landing waits until its post is framed. Then:
 *   1. to 2.2 s    the pointer glides to the post's author. Asserted: the postbit names the author, and the post wears no card.
 *   2. the play    the card is thrown at the post; on the frame its flood starts to open (the hit) the label comes in.
 *   3. the landing Asserted: the postbit and its picture are the instance's stand-in ("Anonymous", "Could be anyone."), and the post wears the card's mark.
 *   4. the end     the pointer crosses the stand-in; the label goes out. Whodunnit? wears off with time, so the take ends on it settled.
 */
import { ARTICLE, endTake, floodLanded, gesture, middleOf, point, postOf, scrollToPost } from '../take.mjs';

export const stage = { view: 'thread:13' };

export const posts = ['00000000-0000-4000-a000-000000000039'];
const [POST] = posts;
const CASTER = 'accountant';
/** How far down the view the post's top stands as the film opens (Spritey's post above it, its words in frame), and once it is scrolled to. */
const OPENING = 475, FRAMED = 150;

const BYLINE = (seq) => `(() => { const a = ${ARTICLE(seq)}, b = a.querySelector('.kb-postbit'); return {
  name: b.querySelector('.kb-postbit-name')?.textContent ?? null,
  face: b.querySelector('.kb-postbit-none')?.textContent ?? null,
  text: b.innerText,
  mark: a.querySelector('.kb-mark[data-kb-card="whodunnit"]') !== null,
}; })()`;

export async function take(deck) {
  const { cam } = deck;
  const { seq, thread } = await postOf(deck, POST);
  await scrollToPost(deck, POST, OPENING);

  /* The pointer starts over the empty part of Spritey's post, clear of every word and of the HUD. */
  await cam.move(1050, 270);

  await deck.start();
  await gesture(deck);
  await deck.run(0.3);
  deck.still('start: the thread, Spritey over Snuckles');
  /* The page is scrolled by its scrolling element (take.mjs's `scrollToPost`), a little each frame, eased at both ends. */
  const top0 = await cam.evaluate('document.scrollingElement.scrollTop');
  await deck.run(0.8, async (t) => {
    const u = Math.min(1, (t + 1 / deck.fps) / 0.8), e = u * u * (3 - 2 * u);
    await cam.evaluate(`(() => { document.scrollingElement.scrollTop = ${top0 + (OPENING - FRAMED) * e}; })()`);
  });

  const who = await middleOf(deck, seq, '.kb-postbit-name');
  await point(deck, { x: who.x + 85, y: who.y + 55 }, 0.8, 7);
  await deck.run(0.3);
  const before = await cam.evaluate(BYLINE(seq));
  deck.note.before = before;
  deck.assert(`the post is signed by its author ("${before.name}") and wears no card`, before.name !== null && before.name !== 'Anonymous' && !before.mark);
  deck.still('start: the post and its author');

  /* --- the play, and its landing ------------------------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: CASTER, card: 'whodunnit', seq, thread });
  /* The cover shuts on the post as it was: the author's byline, no mark, through the throw and the hit until the flood has covered it. */
  await floodLanded(deck, POST, {
    label: 'whodunnit', still: 'the beat: the card on the post, the label in',
    asWas: { what: `the byline is still the author's ("${before.name}") and the post wears no card`, js: `(() => { const b = ${BYLINE(seq)}; return b.name === ${JSON.stringify(before.name)} && !b.mark; })()` },
  });

  /* --- the stand-in -------------------------------------------------------------------------------------------------------------------------------------- */
  await deck.run(0.8);
  const after = await cam.evaluate(BYLINE(seq));
  deck.note.after = after;
  deck.assert(`stand-in: the byline and its picture are the stand-in's ("${after.name}", "${after.face}")`, after.name === 'Anonymous' && after.face === 'A' && after.text.includes('Could be anyone.'));
  deck.assert('stand-in: the post wears the card\'s mark', after.mark);
  deck.still('the byline is a stand-in');
  const stand = await middleOf(deck, seq, '.kb-postbit-name');
  await point(deck, { x: stand.x + 150, y: stand.y + 55 }, 1.2, 13);
  await deck.run(0.8);
  await endTake(deck, 1.2);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  await deck.check('the byline is still the stand-in at the end', `${BYLINE(seq)}.name === 'Anonymous'`);
  deck.still('end: settled');
}
