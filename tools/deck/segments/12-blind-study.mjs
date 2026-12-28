/**
 * Blind Study (segment 12 of the run sheet): the post's reaction totals are withheld, seen by a reader. `house` dark, a reader's seat (Serious Deer,
 * `accountant`), who only reads; the card is played by another seat (Chadluminum's player), on Snuckles's post about the buildings in Left 4 Dead.
 *
 * Before the film starts, six other players react to the post (the thread's other characters and two of the film's seats, never the page's own seat nor the
 * post's author; each signed in, its own reaction made through the fake's `react`, the page's player signed back), so there are totals to withhold, and
 * the post is scrolled to the top of the page, since a landing waits until its post is framed. Then:
 *   1. 0 to 2 s    the pointer glides to the reaction row. Asserted: every total is shown, with its number, and no line says they are hidden.
 *   2. the play    the card is thrown at the post; on the frame its flood starts to open (the hit) the label comes in.
 *   3. the landing Asserted: no total has a number, no kind is left in the row (the reader left none), the row says the totals are hidden until a day and time,
 *                  and the post wears the card's mark.
 *   4. the end     the pointer crosses the row and nothing shows; the label goes out. Blind Study wears off with time, so the take ends on it settled.
 */
import { ARTICLE, endTake, floodLanded, gesture, middleOf, point, postOf, scrollToPost } from '../take.mjs';

export const stage = { view: 'thread:5' };

export const posts = ['00000000-0000-4000-a000-00000000001d'];
const [POST] = posts;
const CASTER = 'wholesome';
/** Who reacts before the film, and with what: never the page's own seat, nor the post's author. */
const REACTIONS = [
  ['author:Johnny', 'laughing'], ['author:Spritey', 'laughing'], ['author:Grok', 'laughing'], ['tweener', 'laughing'],
  ['author:Hotel Mario', 'facepalm'], ['roboto', 'facepalm'], ['author:Grok', 'light-bulb'], ['author:Spritey', 'light-bulb'],
  ['author:Johnny', 'heart'], ['tweener', 'fire'], ['author:Hotel Mario', 'eye-roll'],
];

const ROW = (seq) => `(() => { const a = ${ARTICLE(seq)}; return {
  counts: [...a.querySelectorAll('.kb-reactions [data-kb-reaction]')].map((e) => [e.getAttribute('data-kb-reaction'), e.querySelector('.kb-reaction-count')?.textContent ?? null]),
  line: a.querySelector('.kb-reactions-line')?.textContent ?? null,
  mark: a.querySelector('.kb-mark[data-kb-card="blind-study"]') !== null,
}; })()`;
export async function take(deck) {
  const { cam } = deck;
  const { id, seq, thread } = await postOf(deck, POST);

  await cam.evaluate(`(async () => {
    const d = window.__kbDeck;
    try {
      for (const [seat, kind] of ${JSON.stringify(REACTIONS)}) {
        const s = d.seatOf(seat);
        d.fake.signInAs(s.account);
        const done = await d.fake.react(${JSON.stringify(id)}, s.character, kind);
        if (!done.ok) throw new Error(seat + "'s " + kind + ' was refused: ' + done.error);
      }
    } finally { d.signBack(); }
    d.show('thread:${thread}');
  })()`);
  await cam.until(`(document.getElementById('post-${seq}')?.closest('article')?.querySelectorAll('.kb-reaction-count').length ?? 0) > 0`, { label: 'the seeded totals drawn' });
  await scrollToPost(deck, POST);

  await cam.move(1250, 640);

  await deck.start();
  await gesture(deck);

  const chips = await middleOf(deck, seq, '.kb-reaction-list');
  await point(deck, { x: chips.x + 340, y: chips.y - 36 }, 1.4, 3);
  await deck.run(0.6);
  const before = await cam.evaluate(ROW(seq));
  deck.note.before = before;
  deck.assert(`the totals show before the play (${JSON.stringify(before.counts)}), with no line hiding them`,
    before.counts.length > 0 && before.counts.every(([, n]) => Number(n) > 0) && before.line === null && !before.mark);
  deck.still('start: the post with its reaction totals');

  /* --- the play, and its landing ------------------------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: CASTER, card: 'blind-study', seq, thread });
  /* The cover shuts on the post as it was: the same totals, no line hiding them, no mark, through the throw and the hit until the flood has covered it. */
  await floodLanded(deck, POST, {
    label: 'blind-study', still: 'the beat: the card on the post, the label in',
    asWas: { what: `the totals still show (${JSON.stringify(before.counts)}) with no line hiding them`, js: `(() => { const r = ${ROW(seq)}; return JSON.stringify(r.counts) === ${JSON.stringify(JSON.stringify(before.counts))} && r.line === null && !r.mark; })()` },
  });

  /* --- withheld ------------------------------------------------------------------------------------------------------------------------------------------ */
  await deck.run(0.8);
  const after = await cam.evaluate(ROW(seq));
  deck.note.after = after;
  deck.assert(`totals-withheld: the row holds no kind and no number (${JSON.stringify(after.counts)})`, after.counts.length === 0);
  deck.assert(`totals-withheld: the row says they are hidden ("${after.line}"), and the post wears the card's mark`, /^Reaction totals are hidden on this post until /.test(after.line ?? '') && after.mark);
  deck.still('the totals withheld, and the line saying so');
  const line = await middleOf(deck, seq, '.kb-reactions-line');
  /* Over the end of the line, where the totals were, and out to its right. */
  await point(deck, { x: line.x + 110, y: line.y - 6 }, 0.7, 11);
  await point(deck, { x: line.x + 250, y: line.y - 30 }, 0.5, 12);
  await deck.run(0.8);
  await endTake(deck, 1.2);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  await deck.check('the totals are still withheld at the end', `${ROW(seq)}.counts.length === 0`);
  deck.still('end: settled');
}
