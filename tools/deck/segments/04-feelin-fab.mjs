/**
 * Segment 4, Feelin' Fab (instances/divided-world/ui/deck/run-sheet.json): three plays land live on one post, so its foil steps from pearl (level 1) to holo
 * (level 2) to prism (level 3), and after each the pointer sweeps across the post so the foil's light shifts. The level is the count of plays up on the post
 * (ui/feelin-fab/Effect.tsx); the finish key the server draws plays no part in it, so none is passed.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000d'];

export async function take(deck) {
  const [key] = posts;
  const { cam } = deck;
  await deck.start();
  await gesture(deck);
  const { seq } = await postOf(deck, key);
  await scrollToPost(deck, key, 130);
  const post = `document.getElementById('post-${seq}')`;
  const at = (fx, fy) => cam.evaluate(`(() => { const r = ${post}.querySelector('.kb-act-main').getBoundingClientRect(); return { x: r.left + r.width * ${fx}, y: r.top + r.height * ${fy} }; })()`);
  let pointer = await at(0.9, 0.95);
  await cam.move(pointer.x, pointer.y);
  await deck.run(0.7);
  await deck.check('the post is bare: no Feelin\' Fab on it yet', `${post}.querySelector('.dw-fab') === null`);
  deck.still('the post bare, before any Feelin\' Fab');

  const sweep = async (to, seconds, seed) => {
    const path = glide(pointer, to, seconds, { seed });
    await deck.run(seconds, async (t) => { const p = path.at(t + 1 / deck.fps); await cam.move(p.x, p.y); });
    pointer = to;
  };
  /* The foil's canvas, read small: a canvas handed to a worker still draws into another as an image. */
  const FOIL = `(() => {
    const c = ${post}?.querySelector('canvas.dw-fab-foil');
    if (!c || c.width === 0) return null;
    const small = document.createElement('canvas'); small.width = 64; small.height = 32;
    const g = small.getContext('2d'); g.drawImage(c, 0, 0, 64, 32);
    return [...g.getImageData(0, 0, 64, 32).data].filter((_, i) => i % 4 !== 3);
  })()`;
  const shifted = (a, b) => a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 3 ? 1 : 0), 0) / a.length;

  const finishes = ['pearl', 'holo', 'prism'];
  const casters = ['snuckles', 'accountant', 'tweener'];
  for (const [i, finish] of finishes.entries()) {
    const level = i + 1;
    await deck.play({ seat: casters[i], card: 'feelin-fab', seq });
    await landed(deck, key, { label: i === 0 ? 'feelin-fab' : undefined });
    const DONE = `${post}.querySelector('.kb-landing-card') === null && ${post}.querySelector('.dw-fab')?.dataset.kbLevel === '${level}' && (${FOIL}) !== null`;
    for (let n = 0; n < 4 * deck.fps && !(await cam.evaluate(DONE)); n++) await deck.frame();
    await deck.check(`the ${finish} foil is on the post (level ${level}), its landing over`, DONE);
    await sweep(await at(0.12, 0.25), 0.8, 21 + i);
    const before = await cam.evaluate(FOIL);
    await sweep(await at(0.86, 0.75), 1.1, 31 + i);
    const after = await cam.evaluate(FOIL);
    const part = shifted(before, after);
    deck.assert(`the ${finish} foil shifted as the pointer crossed (${(100 * part).toFixed(0)}% of its sampled channels changed)`, part > 0.05);
    deck.still(`${finish}: level ${level}`);
  }
  await endTake(deck, 0.9);
}
