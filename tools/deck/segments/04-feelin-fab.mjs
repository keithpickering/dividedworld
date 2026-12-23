/**
 * Segment 4, Feelin' Fab (instances/divided-world/ui/deck/run-sheet.json): on the thread "3 chair smackdown!!!!!!!", three plays land live on Johnny's
 * post, so its foil steps from pearl (level 1) to holo (level 2) to prism (level 3), and after each the pointer sweeps across the post so the foil's light
 * shifts. The take opens on Snuckles's post with Johnny's words under it, so the conversation reads, then scrolls down until Johnny's post is whole in the
 * frame; the plays are Chadluminum's, Serious Deer's and Reply Guy's. The foil also moves on its own (an idle drift
 * and shimmer), so its pixels changing says nothing of the pointer: the take reads the light itself, as the page sends it to the foil's worker. The level is the count of plays up on the post
 * (ui/feelin-fab/Effect.tsx); the finish key the server draws plays no part in it, so none is passed.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-a000-00000000000f'];
export const stage = { view: 'thread:1' };

/** Where the post's top stands for the opening, with the whole of the post above it in the view, and for the plays, px down the view. */
const WITH_ABOVE = 492, WHOLE = 130;

export async function take(deck) {
  const [key] = posts;
  const { cam } = deck;
  await deck.start();
  await gesture(deck);
  const { seq, thread } = await postOf(deck, key);
  await scrollToPost(deck, key, WITH_ABOVE);
  const post = `document.getElementById('post-${seq}')`;
  /* Whether a post's words are in the view: inside the window above the HUD. */
  const read = (n) => `(() => { const e = document.querySelector('#post-${n} .kb-act-main'), hud = document.querySelector('section[aria-label="Game HUD"]').getBoundingClientRect().top; const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), rects = []; for (let t = walk.nextNode(); t; t = walk.nextNode()) { if (!t.textContent.trim() || t.parentElement.closest('button, .kb-visually-hidden')) continue; const r = document.createRange(); r.selectNodeContents(t); rects.push(...r.getClientRects()); } return rects.length > 0 && rects.every((r) => r.top > 48 && r.bottom < hud); })()`;
  const at = (fx, fy) => cam.evaluate(`(() => { const r = ${post}.querySelector('.kb-act-main').getBoundingClientRect(); return { x: r.left + r.width * ${fx}, y: r.top + r.height * ${fy} }; })()`);
  let pointer = { x: 1210, y: 390 };
  await cam.move(pointer.x, pointer.y);
  await deck.run(0.3);
  await deck.check('the conversation reads: the words of the post above and of this one are in the view', `${read(seq - 1)} && ${read(seq)}`);
  await deck.run(1.3);
  deck.still('the conversation, before any Feelin\' Fab');
  /* Down to the post, eased, as a wheel would take it. */
  const by = WITH_ABOVE - WHOLE, scrolled = await cam.evaluate('document.scrollingElement.scrollTop');
  await deck.run(0.9, async (t) => {
    const u = Math.min(1, (t + 1 / deck.fps) / 0.9);
    await cam.evaluate(`document.scrollingElement.scrollTop = ${scrolled + by * u * u * (3 - 2 * u)}`);
  });
  await deck.check('the post stands whole in the view, above the HUD', `(() => { const r = ${post}.getBoundingClientRect(); return r.top > 48 && r.bottom <= document.querySelector('section[aria-label="Game HUD"]').getBoundingClientRect().top; })()`);
  await deck.run(0.3);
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
  const casters = ['wholesome', 'accountant', 'tweener'];
  for (const [i, finish] of finishes.entries()) {
    const level = i + 1;
    await deck.play({ seat: casters[i], card: 'feelin-fab', seq, thread });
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
