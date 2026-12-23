/**
 * Glitter Bomb (segment 13): Reply Guy bombs Spritey's mask from Spritey's first post, on Reply Guy's own screen. The thread is Spritey's two posts and nothing
 * else. It opens at its top with both posts' words readable and no glitter; the burst goes off on the first, the pointer sweeps through it and carries
 * glitter off down the page over the second, where it bursts again.
 *
 * `deck.play` casts on a post or a thread, so this take casts on the character through the backend's own play (the same path, `reach: 'character'`).
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-a000-00000000002e', '00000000-0000-4000-a000-00000000002f'];
/* The posts' thread, so the stage opens on it. */
export const stage = { view: 'thread:10' };

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (src) => cam.evaluate(src);

  const [one, two] = [await postOf(deck, posts[0]), await postOf(deck, posts[1])];
  const post = (at) => `document.getElementById('post-${at.seq}')`;
  await cam.until(`Boolean(${post(one)} && ${post(two)}) && [...document.querySelectorAll('img.kb-bb-img')].every((i) => i.complete && i.naturalWidth > 0)`, { label: "Spritey's two posts on the page" });
  const topOf = (at, y) => ev(`document.scrollingElement.scrollTop + ${post(at)}.getBoundingClientRect().top - ${y}`);
  const scroll = (y) => ev(`(() => { document.scrollingElement.scrollTop = ${y}; })()`);
  /* The first post near the top leaves the second's words over the HUD; the second's own top is where the drag ends. */
  const [first, second] = [await topOf(one, 60), await topOf(two, 110)];
  await scrollToPost(deck, posts[0], 60);

  const hosts = (at) => `${post(at)}.querySelectorAll('.dw-glitter').length`;
  const flying = (at) => `[...${post(at)}.querySelectorAll('canvas.dw-glitter-over')].some((c) => c.width > 0)`;
  const painted = (at) => `(() => { const c = ${post(at)}.querySelector('canvas.dw-glitter-under'); if (!c || c.width === 0) return false; const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4 * 13) if (a[i] > 0) n++; return n > 200; })()`;
  const carrying = `document.querySelector('canvas[data-kb-shine="cling"]') !== null`;

  await deck.start();
  await gesture(deck);
  let p = { x: cam.css.width + 30, y: 420 };
  await cam.move(p.x, p.y);
  await deck.run(1.6);
  const readable = (at) => `((r) => r !== undefined && r.top > 0 && r.bottom < document.querySelector('section[aria-label="Game HUD"]').getBoundingClientRect().top)(${post(at)}.querySelector('[data-kb-words-box]')?.getBoundingClientRect())`;
  await deck.check("both posts' words are readable above the HUD", `${readable(one)} && ${readable(two)}`);
  await deck.check('neither post has glitter yet', `${hosts(one)} === 0 && ${hosts(two)} === 0`);
  deck.still("start: Spritey's two posts, no glitter yet");

  /* The bomb: Reply Guy casts it on Spritey, from the first post. */
  const said = await ev(`(async () => {
    const d = window.__kbDeck, fake = d.fake, s = d.seatOf('tweener');
    const [act] = await fake.acts(d.threads[${one.thread}], ${one.seq}, ${one.seq});
    fake.signInAs(s.account);
    try {
      fake.seed.cards(s.account, { 'glitter-bomb': 1 });
      fake.seed.wallet(s.account, 500);
      const r = await fake.playCard('glitter-bomb', s.character, act.character, {}, '', 'character', act.id);
      return r.ok ? 'ok' : r.error;
    } finally { d.signBack(); }
  })()`);
  deck.assert(`the Glitter Bomb was played on Spritey (${said})`, said === 'ok');
  await landed(deck, posts[0], { label: 'glitter-bomb' });

  let burst = false;
  for (let i = 0; i < 3 * F && !burst; i++) { await deck.frame(); burst = await ev(flying(one)); }
  deck.assert("the burst is in the air over Spritey's first post", burst);
  await deck.run(0.25);
  deck.still('the burst');
  await deck.run(1.0);
  await deck.check("both of Spritey's posts glitter", `${hosts(one)} > 0 && ${hosts(two)} > 0`);
  await deck.check("Spritey's first post is covered in settled glitter", painted(one));

  /* The drag: in from the right, back and forth through the glitter, the page following the hand down to the next post. */
  let seed = 130;
  const to = async (x, y, seconds, settle = false) => {
    const path = glide(p, { x, y }, seconds, { seed: seed++, settle });
    await deck.run(seconds, async (t) => { p = path.at(t + 1 / F); await cam.move(p.x, p.y); });
  };
  await to(1180, 290, 0.6);
  await to(520, 340, 0.55);
  await to(1100, 400, 0.5);
  await to(640, 450, 0.45);
  await deck.check('the pointer carries glitter off the post', carrying);
  deck.still('the drag: glitter riding the pointer');
  await deck.check('nothing is in the air over the second post yet', `!(${flying(two)})`);
  let again = false;
  {
    /* The hand keeps sweeping down while the page rolls up to the second post. */
    const paths = [[1080, 380], [560, 450], [1040, 500]].map(([x, y], i, all) => { const from = i === 0 ? p : { x: all[i - 1][0], y: all[i - 1][1] }; return glide(from, { x, y }, 0.5, { seed: 150 + i, settle: false }); });
    await deck.run(1.5, async (t) => {
      const k = Math.min(2, Math.floor(t / 0.5));
      const u = Math.min(1, (t + 1 / F) / 1.3), e = u * u * (3 - 2 * u);
      await scroll(first + (second - first) * e);
      p = paths[k].at(t - k * 0.5 + 1 / F);
      await cam.move(p.x, p.y);
      again ||= await ev(flying(two));
    });
    deck.assert('it bursts again over the second post as the page reaches it', again);
    await deck.check('the drawn pointer swept down with the page', `(() => { const m = /translate\\((-?[\\d.]+)px,\\s*(-?[\\d.]+)px\\)/.exec(document.getElementById('kb-hype-pointer')?.style.transform ?? ''); return m !== null && Math.hypot(Number(m[1]) - ${p.x}, Number(m[2]) - ${p.y}) < 4; })()`);
  }
  await to(620, 260, 0.5);
  await to(1120, 330, 0.45);
  await deck.check("Spritey's second post is covered in settled glitter", painted(two));
  deck.still("the drag over the second post");
  await to(560, 420, 0.45);
  await to(900, 590, 0.7, true);
  await endTake(deck, 0.9);
  deck.still('end: the glitter dragged down the page');
}

export async function after(deck, { wav }) {
  deck.assert(`the take's sound is not silent (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
