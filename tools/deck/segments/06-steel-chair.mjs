/**
 * Segment 6, Steel Chair (instances/divided-world/ui/deck/run-sheet.json): each of the four objects lands live on a post of its own (the chair, the can, the
 * ladder, the extinguisher), then two more chairs on the first post make three on one.
 *
 * What a play throws is rolled from its id (ui/steel-chair/objects.ts), and nine in ten are chairs. The backend's ids are one counter, so before each play
 * the take reads where it stands (a spare account's id), finds the first id ahead that rolls the object wanted (tools/deck/thrown.mjs), spends the ids in
 * between (`deck.spare`) and asserts the play took the id it foresaw.
 */
import { thrownObject } from '../thrown.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = [
  '00000000-0000-4000-8000-00000000000a',
  '00000000-0000-4000-8000-00000000000b',
  '00000000-0000-4000-8000-00000000000c',
  '00000000-0000-4000-8000-00000000000d',
];

/*
 * The stage opens in `house` and is dressed in the segment's own look before the film starts: a stage opened with look=hot-rod hung before the take began
 * (seen on 2026-12-21; the fix is PR 14's). The take films in hot-rod throughout. Remove this and the dressing once that fix is on the branch.
 */
export const stage = { look: 'house', mode: 'dark' };

export async function take(deck) {
  const { cam } = deck;
  await cam.evaluate(`window.__kbDeck.look('hot-rod')`);
  await cam.until(`document.documentElement.getAttribute('data-kb-theme') === 'hot-rod' && Boolean(document.querySelector('link#kb-theme')?.sheet)`, { label: 'the hot-rod look on the page, its sheet loaded' });
  await deck.start();
  await gesture(deck);
  await deck.run(0.4);
  const post = (seq) => `document.getElementById('post-${seq}')`;

  /** Plays a Steel Chair on post `seq` whose id rolls `object`; returns the play's id. */
  const toss = async (seq, object) => {
    const probe = await cam.evaluate(`window.__kbDeck.fake.seed.account('deck-probe-' + Math.random().toString(36).slice(2))`);
    const head = probe.slice(0, -12), next = parseInt(probe.slice(-12), 16) + 1;
    const idAt = (n) => head + n.toString(16).padStart(12, '0');
    let skip = 0;
    while (thrownObject(idAt(next + skip)) !== object) if (++skip > 600) throw new Error(`no id within 600 of ${probe} rolls a ${object}`);
    if (skip > 0) await deck.spare(skip);
    const id = await deck.play({ seat: 'snuckles', card: 'steel-chair', seq });
    deck.assert(`the play on post ${seq} throws the ${object} (${id} rolls ${thrownObject(id)})`, id === idAt(next + skip) && thrownObject(id) === object);
    return id;
  };
  /** The play's pieces are on the post, drawn as solids, and its landing is over. */
  const DRAWN = (seq, id) => `(() => {
    const el = ${post(seq)}, layer = el?.querySelector('.dw-chair-layer');
    return el.querySelector('.kb-landing-card') === null && layer?.getAttribute('data-dw-chair-drawing') === 'solid'
      && el.querySelector('canvas.dw-chair-solid') !== null && (layer.querySelector('.dw-chair-group[data-play="${id}"]')?.childElementCount ?? 0) > 0;
  })()`;
  const thrown = async (seq, id, label, what) => {
    for (let n = 0; n < 5 * deck.fps && !(await cam.evaluate(DRAWN(seq, id))); n++) await deck.frame();
    await deck.check(what, DRAWN(seq, id));
  };

  const found = [];
  for (const key of posts) found.push(await postOf(deck, key));
  const objects = ['chair', 'can', 'ladder', 'extinguisher'];
  deck.note.plays = [];
  for (const [i, object] of objects.entries()) {
    const key = posts[i], { seq } = found[i];
    await scrollToPost(deck, key, i === 3 ? 130 : 90);
    await deck.run(0.5);
    if (i === 0) deck.still('the post before the chair');
    const id = await toss(seq, object);
    deck.note.plays.push({ post: key, object, id });
    await landed(deck, key, { label: i === 0 ? 'steel-chair' : undefined });
    await thrown(seq, id, key, `the ${object} is on post ${i + 1}, drawn as a solid`);
    await deck.run(1.6);
    deck.still(`the ${object}, landed`);
  }

  /* Back to the first post, whose chair is thrown again as it comes into view, and two more on top of it. */
  const [first] = posts;
  const { seq } = found[0];
  await scrollToPost(deck, first, 90);
  await deck.run(1.6);
  for (const n of [2, 3]) {
    const id = await toss(seq, 'chair');
    deck.note.plays.push({ post: first, object: 'chair', id });
    await landed(deck, first);
    await thrown(seq, id, first, `chair ${n} of three is on the first post`);
    await deck.run(n === 2 ? 0.8 : 2.2);
  }
  await deck.check('three chairs lie on the first post', `${post(seq)}.querySelectorAll('.dw-chair-group').length === 3 && [...${post(seq)}.querySelectorAll('.dw-chair-group')].every((g) => g.childElementCount > 0)`);
  deck.still('three chairs on one post');
  await endTake(deck, 0.9);
}
