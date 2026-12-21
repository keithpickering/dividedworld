/**
 * Glitter Bomb (segment 13): another player bombs D-Guy's mask, and the page is D-Guy's own. The burst goes off on D-Guy's post, the pointer sweeps
 * through it and carries glitter off down the page over D-Guy's next post, where it bursts again. The posts above are other characters' and take none.
 *
 * The two posts written for the deck can only stand at the thread's end, so the other characters' posts stand above them, not between them.
 * `deck.play` casts on a post only, so this take casts on the character through the backend's own play (the same path, `reach: 'character'`).
 */
import { glide } from '../../hype/pointer.mjs';

export const posts = ['glitter-own-1', 'glitter-own-2', '00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-00000000000d'];

/*
 * The stage is opened in `house` and turned to the segment's own look (`hot-rod`) before the first filmed frame: on `hot-rod` the shooter's
 * unfrozen settling frames are never answered by the headless browser (the take hangs before it starts). Frames under the film's clock are.
 */
export const stage = { look: 'house', mode: 'dark' };

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (src) => cam.evaluate(src);

  await deck.write({ seat: 'tweener', name: 'glitter-own-1', body: 'For the record, the machine is fine. You people are the ones humming.' });
  await deck.write({ seat: 'tweener', name: 'glitter-own-2', body: 'Also I did not unplug it. Whoever keeps saying that can stop.' });
  const [one, two, b, d] = [await deck.find('glitter-own-1'), await deck.find('glitter-own-2'), await deck.find('00000000-0000-4000-8000-00000000000b'), await deck.find('00000000-0000-4000-8000-00000000000d')];
  /* A written post waits behind the "new posts" button on a thread already drawn, so the thread is drawn afresh. */
  await ev(`window.__kbDeck.show('thread:0')`);
  const post = (at) => `document.getElementById('post-${at.seq}')`;
  await cam.until(`Boolean(${post(one)} && ${post(two)}) && [...document.querySelectorAll('img.kb-bb-img')].every((i) => i.complete && i.naturalWidth > 0)`, { label: "D-Guy's two posts on the page" });
  /* The segment's look, waited for without asking for a frame (see `stage`). */
  await ev(`window.__kbDeck.look('hot-rod')`);
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const dressed = `(document.querySelector('link#kb-theme')?.href.includes('hot-rod') || [...document.styleSheets].some((x) => (x.href ?? '').includes('hot-rod'))) && document.fonts.status === 'loaded'`;
  for (let i = 0; i < 100 && !(await ev(dressed)); i++) await sleep(100);
  await sleep(500);
  await ev(`(() => {
    /* A real pointer event is stamped with the wall's time, and glitter is picked up by the distance moved between two stamps less than 100 ms
       apart; a filmed frame takes longer than that. The stamp is read on the film's clock instead, as every other time on the page is. */
    Object.defineProperty(PointerEvent.prototype, 'timeStamp', { configurable: true, get() { return performance.now(); } });
  })()`);
  const topOf = (at, y) => ev(`document.scrollingElement.scrollTop + ${post(at)}.getBoundingClientRect().top - ${y}`);
  const scroll = (y) => ev(`(() => { document.scrollingElement.scrollTop = ${y}; })()`);
  const above = await topOf(d, 120), first = await topOf(one, 150), second = await topOf(two, 110);
  await scroll(above);

  const hosts = (at) => `${post(at)}.querySelectorAll('.dw-glitter').length`;
  const flying = (at) => `[...${post(at)}.querySelectorAll('canvas.dw-glitter-over')].some((c) => c.width > 0)`;
  const painted = (at) => `(() => { const c = ${post(at)}.querySelector('canvas.dw-glitter-under'); if (!c || c.width === 0) return false; const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4 * 13) if (a[i] > 0) n++; return n > 200; })()`;
  const carrying = `document.querySelector('canvas[data-kb-shine="cling"]') !== null`;

  await deck.start();
  /* The page's sound opens at a player's first gesture, and nothing is pressed before the bomb lands: a key that types and closes nothing. */
  cam.key('');
  await cam.evaluate('void 0');
  let p = { x: cam.css.width + 30, y: 420 };
  await cam.move(p.x, p.y);
  await deck.run(0.5);
  deck.still("start: another character's post, above D-Guy's");
  /* Down from the last of the others' posts to D-Guy's first. */
  await deck.run(0.9, async (t) => { const u = Math.min(1, (t + 1 / F) / 0.9); await scroll(above + (first - above) * u * u * (3 - 2 * u)); });
  await deck.run(0.3);
  await deck.check("D-Guy's two posts stand with no glitter yet", `${hosts(one)} === 0 && ${hosts(two)} === 0`);
  deck.still("D-Guy's post, no glitter yet");

  /* The bomb: Snuckles casts it on D-Guy, from D-Guy's post. */
  const said = await ev(`(async () => {
    const d = window.__kbDeck, fake = d.fake, s = d.seats.snuckles;
    const [act] = await fake.acts(d.threads[${one.thread}], ${one.seq}, ${one.seq});
    fake.signInAs(s.account);
    try {
      fake.seed.cards(s.account, { 'glitter-bomb': 1 });
      fake.seed.wallet(s.account, 500);
      const r = await fake.playCard('glitter-bomb', s.character, act.character, {}, '', 'character', act.id);
      return r.ok ? 'ok' : r.error;
    } finally { fake.signInAs(d.seats.tweener.account); }
  })()`);
  deck.assert(`the Glitter Bomb was played on D-Guy (${said})`, said === 'ok');
  let landed = false;
  for (let i = 0; i < 2 * F && !landed; i++) { await deck.frame(); landed = await ev(`document.querySelector('.kb-landing-layer') !== null`); }
  deck.assert('the bomb is landing', landed);
  await deck.label('glitter-bomb');

  let burst = false;
  for (let i = 0; i < 3 * F && !burst; i++) { await deck.frame(); burst = await ev(flying(one)); }
  deck.assert("the burst is in the air over D-Guy's first post", burst);
  await deck.run(0.25);
  deck.still('the burst');
  await deck.run(1.0);
  await deck.check("both of D-Guy's posts glitter", `${hosts(one)} > 0 && ${hosts(two)} > 0`);
  await deck.check("the other characters' posts above take none", `${hosts(b)} === 0 && ${hosts(d)} === 0`);
  await deck.check("D-Guy's first post is covered in settled glitter", painted(one));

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
  {
    /* The hand keeps sweeping down while the page rolls up to D-Guy's next post. */
    const paths = [[1080, 380], [560, 450], [1040, 500]].map(([x, y], i, all) => { const from = i === 0 ? p : { x: all[i - 1][0], y: all[i - 1][1] }; return glide(from, { x, y }, 0.5, { seed: 150 + i, settle: false }); });
    await deck.run(1.5, async (t) => {
      const k = Math.min(2, Math.floor(t / 0.5));
      const u = Math.min(1, (t + 1 / F) / 1.3), e = u * u * (3 - 2 * u);
      await scroll(first + (second - first) * e);
      p = paths[k].at(t - k * 0.5 + 1 / F);
    });
  }
  await to(620, 260, 0.5);
  await to(1120, 330, 0.45);
  await deck.check("D-Guy's second post is covered in settled glitter", painted(two));
  deck.still("the drag over D-Guy's next post");
  await to(560, 420, 0.45);
  await deck.unlabel();
  await to(900, 590, 0.7, true);
  await deck.run(0.6);
  deck.still('end: the glitter dragged down the page');
}

export async function after(deck, { wav }) {
  deck.assert(`the bomb's sting is in the sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
