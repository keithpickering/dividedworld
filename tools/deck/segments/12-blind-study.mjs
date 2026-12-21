/**
 * Blind Study (segment 12 of the run sheet): the post's reaction totals are withheld, seen by a reader. `house` dark, Snuckles's seat, who only reads; the card
 * is played by another seat (Serious Deer's player).
 *
 * Before the film starts, four other seats react to the post (each signed in, its own reaction made through the fake's `react`, the page's player signed back),
 * so there are totals to withhold, and the post is scrolled to the top of the page, since a landing waits until its post is framed. Then:
 *   1. 0 to 2 s    the pointer glides to the reaction row. Asserted: every total is shown, with its number, and no line says they are hidden.
 *   2. the play    the card is thrown at the post; on the frame its flood starts to open (the hit) the label comes in.
 *   3. the landing Asserted: no total has a number, no kind is left in the row (the reader left none), the row says the totals are hidden until a day and time,
 *                  and the post wears the card's mark.
 *   4. the end     the pointer crosses the row and nothing shows; the label goes out. Blind Study wears off with time, so the take ends on it settled.
 */
import { glide } from '../../hype/pointer.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000a'];
/** Where the sheet's post is in the deck's world. */
const AT = { thread: 0, seq: 1 };
const CASTER = 'accountant';
/** Who reacts before the film, and with what: never the page's own seat. */
const REACTIONS = [['wholesome', 'laughing'], ['accountant', 'laughing'], ['tweener', 'laughing'], ['roboto', 'heart'], ['wholesome', 'heart'], ['tweener', 'fire']];

const ARTICLE = `document.getElementById('post-${AT.seq}').closest('article')`;
const ROW = `(() => { const a = ${ARTICLE}; return {
  counts: [...a.querySelectorAll('.kb-reactions [data-kb-reaction]')].map((e) => [e.getAttribute('data-kb-reaction'), e.querySelector('.kb-reaction-count')?.textContent ?? null]),
  line: a.querySelector('.kb-reactions-line')?.textContent ?? null,
  mark: a.querySelector('.kb-mark[data-kb-card="blind-study"]') !== null,
}; })()`;
/** The radius of the landing's flood, in px: 0 until the hit, null where no landing is drawn. */
const FLOOD = `(() => { const f = document.querySelector('.kb-landing-flood .kb-glass-pane-face'); if (!f) return null; return parseFloat(/circle\\(([\\d.]+)px/.exec(getComputedStyle(f).clipPath)?.[1] ?? '0'); })()`;

const toTop = (cam, top = 90) => cam.evaluate(`(() => { const el = document.getElementById('post-${AT.seq}'); document.scrollingElement.scrollTop += el.getBoundingClientRect().top - ${top}; })()`);
const middleOf = (cam, selector) => cam.evaluate(`(() => { const r = ${ARTICLE}.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);

export async function take(deck) {
  const { cam } = deck;

  await cam.evaluate(`(async () => {
    const d = window.__kbDeck, act = await window.__deckTake.postOf(${AT.seq}, ${AT.thread});
    const back = d.seat === null ? d.reader : d.seats[d.seat].account;
    try {
      for (const [seat, kind] of ${JSON.stringify(REACTIONS)}) {
        d.fake.signInAs(d.seats[seat].account);
        const done = await d.fake.react(act.id, d.seats[seat].character, kind);
        if (!done.ok) throw new Error(seat + "'s " + kind + ' was refused: ' + done.error);
      }
    } finally { d.fake.signInAs(back); }
    d.show('thread:${AT.thread}');
  })()`);
  await cam.until(`(${ARTICLE}?.querySelectorAll('.kb-reaction-count').length ?? 0) === 3`, { label: 'the seeded totals drawn' });
  await toTop(cam);

  await deck.start();
  /* The page's sound is unlocked by a gesture: a modifier's key, which does nothing else. */
  await cam.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))`);

  const chips = await middleOf(cam, '.kb-reaction-list');
  let p = { x: 1250, y: 640 };
  const go = async (to, seconds, seed) => {
    const path = glide(p, to, seconds, { seed });
    await cam.move(p.x, p.y);
    await deck.run(seconds, async (t) => { const q = path.at(t); await cam.move(q.x, q.y); });
    p = to;
  };
  await go({ x: chips.x + 130, y: chips.y + 34 }, 1.4, 3);
  await deck.run(0.6);
  const before = await cam.evaluate(ROW);
  deck.note.before = before;
  deck.assert(`the totals show before the play (${JSON.stringify(before.counts)}), with no line hiding them`,
    before.counts.length === 3 && before.counts.every(([, n]) => Number(n) > 0) && before.line === null && !before.mark);
  deck.still('start: the post with its reaction totals');

  /* --- the play, and its landing ------------------------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: CASTER, card: 'blind-study', seq: AT.seq, thread: AT.thread });
  let radius = 0;
  for (let i = 0; i < 2 * deck.fps && !(radius > 0); i++) { await deck.frame(); radius = await cam.evaluate(FLOOD); }
  deck.assert(`the card hits the post: the landing's flood is opening (radius ${radius}px)`, radius > 0);
  await cam.evaluate(`window.__kbDeck.label('blind-study')`);
  deck.note.hitAt = Number(deck.t.toFixed(3));
  await deck.run(0.25);
  deck.still('the beat: the card on the post, the label in');
  for (let i = 0; i < 3 * deck.fps && (await cam.evaluate(FLOOD)) !== null; i++) await deck.frame();
  deck.assert('the landing is over', (await cam.evaluate(FLOOD)) === null);

  /* --- withheld ------------------------------------------------------------------------------------------------------------------------------------------ */
  await deck.run(0.8);
  const after = await cam.evaluate(ROW);
  deck.note.after = after;
  deck.assert(`totals-withheld: the row holds no kind and no number (${JSON.stringify(after.counts)})`, after.counts.length === 0);
  deck.assert(`totals-withheld: the row says they are hidden ("${after.line}"), and the post wears the card's mark`, /^Reaction totals are hidden on this post until /.test(after.line ?? '') && after.mark);
  deck.still('the totals withheld, and the line saying so');
  const line = await middleOf(cam, '.kb-reactions-line');
  await go({ x: line.x + 190, y: line.y + 12 }, 1.2, 11);
  await deck.run(0.8);
  await cam.evaluate('window.__kbDeck.unlabel()');
  await deck.run(1.2);
  deck.assert('the label has gone before the last frame', await cam.evaluate(`document.querySelector('.kb-deck-label') === null`));
  deck.assert('the totals are still withheld at the end', (await cam.evaluate(ROW)).counts.length === 0);
  deck.still('end: settled');
}
