/**
 * Present For You (segment 18), from the author's seat: Spritey's own post, a box Chadluminum leaves on it (the landing), and the unwrap: the box
 * pressed, the question answered, the lid off, the confetti and the card inside rising out with the line that says what it was.
 *
 * `deck.play` passes no gift, and a present is refused without one, so this take plays it through the backend's own play with the gift (the same path).
 * The box holds a card to give (Feelin' Fab), so what comes out of it is seen as itself.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

const POST = '00000000-0000-4000-a000-00000000002f';
export const posts = [POST];
/* The author's own screen, on the post's thread: the run sheet's seat is the one who leaves the box. */
export const stage = { as: 'author:Spritey', view: 'thread:10' };

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (src) => cam.evaluate(src);

  const own = await postOf(deck, POST);
  const post = `document.getElementById('post-${own.seq}')`;
  await cam.until(`Boolean(${post}) && [...document.querySelectorAll('img.kb-bb-img')].every((i) => i.complete && i.naturalWidth > 0)`, { label: "Spritey's post on the page" });
  await scrollToPost(deck, POST, 100);
  const BOX = `${post}.querySelector('.dw-present-face')`;
  const middle = (sel) => ev(`(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);

  await deck.start();
  await gesture(deck);
  let p = { x: cam.css.width + 30, y: 500 };
  await cam.move(p.x, p.y);
  await deck.run(1.1);
  await deck.check("Spritey's post stands with no present on it", `!(${BOX})`);
  deck.still("start: the author's post");

  /* Chadluminum leaves the box. */
  const said = await ev(`(async () => {
    const d = window.__kbDeck, fake = d.fake, s = d.seatOf('wholesome');
    const [act] = await fake.acts(d.threads[${own.thread}], ${own.seq}, ${own.seq});
    fake.signInAs(s.account);
    try {
      fake.seed.cards(s.account, { 'present-for-you': 1, 'feelin-fab': 1 });
      fake.seed.wallet(s.account, 900);
      const r = await fake.playCard('present-for-you', s.character, act.id, { paper: 'cherry', ribbon: 'gold' }, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'feelin-fab', config: {}, how: 'give' });
      return r.ok ? 'ok' : r.error;
    } finally { d.signBack(); }
  })()`);
  deck.assert(`the present was left on the post (${said})`, said === 'ok');
  await landed(deck, POST, { label: 'present-for-you' });
  await deck.run(1.2);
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
  deck.note.openPress = deck.t;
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
  await endTake(deck, 1.1);
  deck.still('end: the gift on the post');
}

export async function after(deck, { wav }) {
  /* Its own window, from the press on "Open it" (seconds after the landing's sting), against the half second before it. */
  const at = deck.note.openPress;
  const unwrap = wav.rms(at, at + 2), before = wav.rms(at - 0.5, at);
  deck.assert(`the unwrap is heard (RMS ${unwrap.toFixed(4)} over the 2 s from the press, ${before.toFixed(4)} just before it)`, unwrap > 0.002 && unwrap > 2 * before);
}
