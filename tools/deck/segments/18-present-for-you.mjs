/**
 * Present For You (segment 18), from the author's seat: Chadluminum's own post, a box another player leaves on it (the landing), and the unwrap: the
 * box pressed, the question answered, the lid off, the confetti and the card inside rising out with the line that says what it was.
 *
 * `deck.play` passes no gift, and a present is refused without one, so this take plays it through the backend's own play with the gift (the same path).
 * The box holds a card to give (Feelin' Fab), so what comes out of it is seen as itself.
 */
import { glide } from '../../hype/pointer.mjs';

export const posts = ['present-own-1'];

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (src) => cam.evaluate(src);

  await deck.write({ seat: 'wholesome', name: 'present-own-1', body: 'I sat up with the vending machine so nobody else had to. No need to thank me.' });
  const own = await deck.find('present-own-1');
  /* A written post waits behind the "new posts" button on a thread already drawn, so the thread is drawn afresh. */
  await ev(`window.__kbDeck.show('thread:0')`);
  const post = `document.getElementById('post-${own.seq}')`;
  await cam.until(`Boolean(${post}) && [...document.querySelectorAll('img.kb-bb-img')].every((i) => i.complete && i.naturalWidth > 0)`, { label: "Chadluminum's post on the page" });
  await ev(`(() => { document.scrollingElement.scrollTop += ${post}.getBoundingClientRect().top - 100; })()`);
  const BOX = `${post}.querySelector('.dw-present-face')`;
  const middle = (sel) => ev(`(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);

  await deck.start();
  /* The page's sound opens at a player's first gesture, and nothing is pressed before the box lands: a key that types and closes nothing. */
  cam.key('');
  await cam.evaluate('void 0');
  let p = { x: cam.css.width + 30, y: 500 };
  await cam.move(p.x, p.y);
  await deck.run(0.6);
  await deck.check("Chadluminum's post stands with no present on it", `!(${BOX})`);
  deck.still("start: the author's post");

  /* Snuckles leaves the box. */
  const said = await ev(`(async () => {
    const d = window.__kbDeck, fake = d.fake, s = d.seats.snuckles;
    const [act] = await fake.acts(d.threads[${own.thread}], ${own.seq}, ${own.seq});
    fake.signInAs(s.account);
    try {
      fake.seed.cards(s.account, { 'present-for-you': 1, 'feelin-fab': 1 });
      fake.seed.wallet(s.account, 900);
      const r = await fake.playCard('present-for-you', s.character, act.id, { paper: 'royal', ribbon: 'gold' }, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'feelin-fab', config: {}, how: 'give' });
      return r.ok ? 'ok' : r.error;
    } finally { fake.signInAs(d.seats.wholesome.account); }
  })()`);
  deck.assert(`the present was left on the post (${said})`, said === 'ok');
  let landed = false;
  for (let i = 0; i < 2 * F && !landed; i++) { await deck.frame(); landed = await ev(`document.querySelector('.kb-landing-layer') !== null`); }
  deck.assert('the present is landing', landed);
  await deck.label('present-for-you');
  await deck.run(1.7);
  await deck.check('the box sits on the post, under its words', `Boolean(${BOX}) && ${BOX}.getBoundingClientRect().height > 80`);
  deck.still('the box on the post');

  let seed = 180;
  const to = async (at, seconds) => {
    const path = glide(p, at, seconds, { seed: seed++ });
    await deck.run(seconds, async (t) => { p = path.at(t + 1 / F); await cam.move(p.x, p.y); });
  };
  const click = async () => { await cam.press(); await deck.run(0.09); await cam.release(); };

  /* The author presses the box, is asked, and says open it. */
  const box = await middle(BOX);
  await to(box, 0.8);
  await deck.run(0.15);
  await click();
  const YES = `[...document.querySelectorAll('.dw-present-ask-foot button')].find((b) => b.textContent.trim() === 'Open it')`;
  for (let i = 0; i < F && !(await ev(`Boolean(${YES})`)); i++) await deck.frame();
  await deck.run(0.5);
  await deck.check('the author is asked before the box is opened', `Boolean(${YES})`);
  deck.still('the question: OPEN IT?');
  const yes = await middle(YES);
  await to(yes, 0.6);
  await deck.run(0.15);
  await click();

  /* The unwrap: the hush, the pop, the burst, the box held open, and the card rising out of it. */
  let popped = false;
  for (let i = 0; i < 2 * F && !popped; i++) { await deck.frame(); popped = await ev(`document.querySelector('.dw-present-layer') !== null`); }
  deck.assert('the lid is off the box', popped);
  /* The hand draws away from the box so what comes out of it is clear of the arrow. */
  await to({ x: p.x + 330, y: p.y + 70 }, 0.55);
  deck.still('the unwrap: the lid off, the confetti out');
  const RISEN = `Boolean(${post}.querySelector('.dw-present-reveal'))`;
  for (let i = 0; i < 4 * F && !(await ev(RISEN)); i++) await deck.frame();
  await deck.run(1.1);
  await deck.check("the card inside has risen out of the box (Feelin' Fab's face)", RISEN);
  await deck.check('the line says what it was', `${post}.querySelector('.dw-present-said')?.textContent.includes("You got Feelin' Fab")`);
  await deck.check('the box has gone', `!(${BOX})`);
  deck.still("the gift: Feelin' Fab, and the line");
  await deck.unlabel();
  await deck.run(1.1);
  deck.still('end: the gift on the post');
}

export async function after(deck, { wav }) {
  deck.assert(`the unwrap is heard (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
