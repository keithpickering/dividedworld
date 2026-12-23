/**
 * Segment 5, Feelin' Glam (instances/divided-world/ui/deck/run-sheet.json): one play on the thread of the fangames, and every post in it steps up a
 * level of Feelin' Fab's rainbow, here from none to level 1. Reply Guy (`tweener`) casts it from the first post: the play lands live there, then the view
 * scrolls down the thread and finds the rainbow on each of its three real posts.
 *
 * Glam reaches a thread, so it is played with `reach: 'thread'`: cast on the thread, from the post framed.
 */
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const stage = { view: 'thread:0' };
export const posts = [
  '00000000-0000-4000-a000-000000000006',
  '00000000-0000-4000-a000-000000000008',
  '00000000-0000-4000-a000-00000000000a',
];

export async function take(deck) {
  const { cam } = deck;
  await deck.start();
  await gesture(deck);
  const found = [];
  for (const key of posts) found.push(await postOf(deck, key));
  const [first] = posts;
  await scrollToPost(deck, first, 90);
  const post = (seq) => `document.getElementById('post-${seq}')`;
  const level = (seq) => `(${post(seq)}?.querySelector('.dw-fab')?.dataset.kbLevel ?? null)`;
  const FOILED = (seq) => `${level(seq)} === '1' && (${post(seq)}.querySelector('canvas.dw-fab-foil')?.width ?? 0) > 0`;
  await deck.run(0.8);
  await deck.check('no post of the thread wears a rainbow before the play', `[${found.map((p) => level(p.seq))}].every((l) => l === null)`);
  deck.still('the thread bare');

  deck.note.glam = await deck.play({ seat: 'tweener', card: 'feelin-glam', post: found[0].id, reach: 'thread' });
  await landed(deck, first, { label: 'feelin-glam' });
  const DONE = `${post(found[0].seq)}.querySelector('.kb-landing-card') === null && ${FOILED(found[0].seq)}`;
  for (let n = 0; n < 4 * deck.fps && !(await cam.evaluate(DONE)); n++) await deck.frame();
  await deck.check('the first post stepped up to level 1, its landing over', DONE);
  await deck.run(1);
  deck.still('the play landed: the first post in pearl');

  /* Down the thread, a post at a time: the scroll eases over 0.8 s and rests on each. */
  for (const [i, p] of found.entries()) {
    if (i === 0) continue;
    const from = await cam.evaluate('document.scrollingElement.scrollTop');
    const to = from + (await cam.evaluate(`${post(p.seq)}.getBoundingClientRect().top - ${i === 2 ? 130 : 90}`));
    const ease = (u) => u * u * (3 - 2 * u);
    await deck.run(0.8, async (t) => { await cam.evaluate(`void (document.scrollingElement.scrollTop = ${from + (to - from) * ease(Math.min(1, (t + 1 / deck.fps) / 0.8))})`); });
    await deck.run(1.45);
    for (let n = 0; n < 2 * deck.fps && !(await cam.evaluate(FOILED(p.seq))); n++) await deck.frame();
    await deck.check(`post ${i + 1} of 3 stepped up to level 1, its foil drawn`, FOILED(p.seq));
    if (i === 1) deck.still('down the thread: the second post in pearl');
  }
  await deck.check('every post of the thread is at level 1', `[${found.map((p) => level(p.seq))}].every((l) => l === '1')`);
  deck.still('the foot of the thread');
  await endTake(deck, 0.9);
}
