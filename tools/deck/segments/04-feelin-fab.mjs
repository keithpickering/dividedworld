/**
 * Segment 4, Feelin' Fab (instances/divided-world/ui/deck/run-sheet.json): three plays land live on one post, so its foil steps from pearl (level 1) to holo
 * (level 2) to prism (level 3), and after each the pointer sweeps across the post so the foil's light shifts. The foil also moves on its own (an idle drift
 * and shimmer), so its pixels changing says nothing of the pointer: the take reads the light itself, as the page sends it to the foil's worker. The level is the count of plays up on the post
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
  /* The light the page last sent the foil's worker for this post (engine/ui/shine/foilProtocol.ts's `frame` message; the foil's seed starts with the post's id). */
  await cam.evaluate(`(() => {
    const send = Worker.prototype.postMessage;
    window.__deckLight = null;
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message?.kind === 'frame') for (const d of message.draws) if (d.spec.seed.startsWith(window.__kbDeck.ids.acts['${key}'] + ':')) window.__deckLight = { x: d.light.x, y: d.light.y };
      return send.call(this, message, ...rest);
    };
  })()`);
  const LIGHT = 'window.__deckLight';

  const finishes = ['pearl', 'holo', 'prism'];
  const casters = ['snuckles', 'accountant', 'tweener'];
  for (const [i, finish] of finishes.entries()) {
    const level = i + 1;
    await deck.play({ seat: casters[i], card: 'feelin-fab', seq });
    await landed(deck, key, { label: i === 0 ? 'feelin-fab' : undefined });
    const DONE = `${post}.querySelector('.kb-landing-card') === null && ${post}.querySelector('.dw-fab')?.dataset.kbLevel === '${level}' && (${post}.querySelector('canvas.dw-fab-foil')?.width ?? 0) > 0 && ${LIGHT} !== null`;
    for (let n = 0; n < 4 * deck.fps && !(await cam.evaluate(DONE)); n++) await deck.frame();
    await deck.check(`the ${finish} foil is on the post (level ${level}), its landing over`, DONE);
    await sweep(await at(0.12, 0.25), 0.8, 21 + i);
    const before = await cam.evaluate(LIGHT);
    await sweep(await at(0.86, 0.75), 1.1, 31 + i);
    const after = await cam.evaluate(LIGHT);
    /* The idle drift alone moves x by 0.25 at most (engine/ui/shine/light.ts `lightAt`); the pointer's crossing moves it well past that, to the right. */
    const moved = after.x - before.x;
    deck.assert(`the ${finish} foil's light followed the pointer across (x moved by ${moved.toFixed(2)})`, moved > 0.4);
    deck.still(`${finish}: level ${level}`);
  }
  await endTake(deck, 0.9);
}
