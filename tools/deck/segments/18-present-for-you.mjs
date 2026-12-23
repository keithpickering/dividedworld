/**
 * Present For You (segment 18), from the author's seat, twice. Chadluminum leaves a box on Spritey's post, and Spritey unwraps it: the box pressed, the
 * question answered, the lid off, the confetti and the card inside rising out with the line that says what it was. Then, in another look, Chadluminum leaves
 * a box on Johnny's happy post, which starts out just the same, and out of it comes a Whoops! all over the words.
 *
 * `deck.play` passes no gift, and a present is refused without one, so this take plays it through the backend's own play with the gift (the same path).
 * The first box holds a card to give (Feelin' Fab), so what comes out of it is seen as itself; the second a Move to spring, which the open lands on the post
 * as the giver's own play. Where its ink lies is rolled from that play's id (tools/deck/inkseed.mjs), so the ids before one that covers the words are spent.
 */
import { glide } from '../../hype/pointer.mjs';
import { inkSkip } from '../inkseed.mjs';
import { endTake, gesture, landed, lookAs, postOf, scrollToPost, seatAs } from '../take.mjs';

const POST = '00000000-0000-4000-a000-00000000002f', HAPPY = '00000000-0000-4000-a000-00000000000f';
export const posts = [POST, HAPPY];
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
  const boxOn = (on) => `${on}.querySelector('.dw-present-face')`;
  const BOX = boxOn(post);
  const middle = (sel) => ev(`(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  /** Chadluminum leaves a box on the post at `at`, wrapped so, holding `gift`: 'ok', or the backend's refusal. */
  const leave = (at, wrap, gift) => ev(`(async () => {
    const d = window.__kbDeck, fake = d.fake, s = d.seatOf('wholesome'), gift = ${JSON.stringify(gift)};
    const [act] = await fake.acts(d.threads[${at.thread}], ${at.seq}, ${at.seq});
    fake.signInAs(s.account);
    try {
      fake.seed.cards(s.account, { 'present-for-you': 1, [gift.card]: 1 });
      fake.seed.wallet(s.account, 900);
      const r = await fake.playCard('present-for-you', s.character, act.id, ${JSON.stringify(wrap)}, '', 'post', undefined, undefined, undefined, undefined, gift);
      return r.ok ? 'ok' : r.error;
    } finally { d.signBack(); }
  })()`);

  await deck.start();
  await gesture(deck);
  let p = { x: cam.css.width + 30, y: 500 };
  await cam.move(p.x, p.y);
  await deck.run(1.1);
  await deck.check("Spritey's post stands with no present on it", `!(${BOX})`);
  deck.still("start: the author's post");

  /* Chadluminum leaves the box. */
  const said = await leave(own, { paper: 'cherry', ribbon: 'gold' }, { kind: 'card', card: 'feelin-fab', config: {}, how: 'give' });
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
  await deck.run(0.8);
  deck.still('the gift on the post');

  /* --- the bad present: another author, another look, and a box that starts out just the same ------------------------------------------------------- */
  const happy = await postOf(deck, HAPPY);
  const theirs = `document.getElementById('post-${happy.seq}')`;
  await ev(`window.__kbDeck.show('thread:${happy.thread}')`);
  await seatAs(deck, 'author:Johnny');
  await lookAs(deck, 'splat');
  await scrollToPost(deck, HAPPY, 100);
  p = { x: 1120, y: 500 };
  await cam.move(p.x, p.y);
  /** Each of the post's words, as `[left, top, width, height]` from the corner of its content area, `box`, and how much of them lies under ink. */
  const words = () => ev(`(() => {
    const body = ${theirs}.querySelector('.kb-act-main'), o = body.getBoundingClientRect(), rects = [];
    const walk = document.createTreeWalker(body.querySelector('[data-kb-words-box]'), NodeFilter.SHOW_TEXT, (n) => (n.parentElement.closest('[data-kb-uncovered], .dw-present-slot') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of n.textContent.matchAll(/\\S+/g)) {
      const at = document.createRange();
      at.setStart(n, m.index);
      at.setEnd(n, m.index + m[0].length);
      rects.push(at.getBoundingClientRect());
    }
    const sheets = [...${theirs}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => ({ c, r: c.getBoundingClientRect(), g: c.getContext('2d') }));
    let all = 0, under = 0;
    for (const w of rects) for (let x = w.left + 1; x < w.right; x += 3) for (let y = w.top + 3; y <= w.bottom - 3; y += 4) {
      all++;
      if (sheets.some(({ c, r, g }) => x >= r.left && x < r.right && y >= r.top && y < r.bottom && g.getImageData(Math.floor((x - r.left) * c.width / r.width), Math.floor((y - r.top) * c.height / r.height), 1, 1).data[3] >= 110)) under++;
    }
    return { count: rects.length, under: all > 0 ? under / all : 0, box: { w: body.clientWidth, h: body.clientHeight }, rects: rects.map((w) => [w.left - o.left - body.clientLeft, w.top - o.top - body.clientTop, w.width, w.height]) };
  })()`);
  await deck.run(1.0);
  const clear = await words();
  deck.assert(`Johnny's post stands clear, with no box and no ink on it (${clear.count} words)`, clear.count > 10 && clear.under === 0 && !(await ev(`Boolean(${boxOn(theirs)})`)));
  deck.still("the second author's happy post");

  const left = await leave(happy, { paper: 'royal', ribbon: 'silver' }, { kind: 'card', card: 'whoops', config: { color: '#8a1fd6' }, how: 'spring' });
  deck.assert(`a second present was left on the post (${left})`, left === 'ok');
  await landed(deck, HAPPY, { label: 'present-for-you' });
  await deck.run(0.7);
  await deck.check('the second box sits on the post as the first did', `Boolean(${boxOn(theirs)}) && ${boxOn(theirs)}.getBoundingClientRect().height > 80`);
  deck.still('the second box on the post');
  await to(await middle(boxOn(theirs)), 0.6);
  await click();
  for (let i = 0; i < F && !(await ev(`Boolean(${YES})`)); i++) await deck.frame();
  await deck.check('the second author is asked too', `Boolean(${YES})`);
  await deck.run(0.25);
  await to(await middle(YES), 0.4);

  /* The open takes the backend's next id and the play it lands the one after: the ids ahead whose ink would miss the words are spent. */
  const probe = await ev(`window.__kbDeck.fake.seed.account('deck-probe-' + Math.random().toString(36).slice(2))`);
  const head = probe.slice(0, -12), next = parseInt(probe.slice(-12), 16) + 2;
  const skip = inkSkip({ head, next, box: clear.box, words: clear.rects });
  if (skip > 0) await deck.spare(skip);
  const foreseen = head + (next + skip).toString(16).padStart(12, '0');
  await click();
  /* The hand draws off the post, so nothing is over what comes out. */
  await to({ x: p.x + 380, y: p.y + 60 }, 0.5);
  deck.note.splatAt = await landed(deck, HAPPY, { max: 6 });
  /* A salty gift comes out in smoke, which lies over the ink and clears (Present For You's own puff): the splat is seen plainly once it has. */
  const SMOKE = `${theirs}.querySelector('[data-kb-piece="puff"]') !== null`;
  deck.assert('the gift came out in smoke', await ev(SMOKE));
  for (let i = 0; i < 6 * F && (await ev(SMOKE)); i++) await deck.frame();
  await deck.check('the smoke has cleared off the splat', `!(${SMOKE})`);
  await deck.run(0.5);
  await deck.check('the second box has gone', `!(${boxOn(theirs)})`);
  await deck.check(`out of it came a Whoops! by the giver, on the post (${foreseen})`, `(async () => {
    const d = window.__kbDeck, [act] = await d.fake.acts(d.threads[${happy.thread}], ${happy.seq}, ${happy.seq});
    return (await d.fake.postPlays([act.id])).plays.some((a) => a.id === '${foreseen}' && a.payload.card === 'whoops' && a.character === d.seatOf('wholesome').character);
  })()`);
  const ruined = await words();
  deck.assert(`the ink covers the words (${(100 * ruined.under).toFixed(0)}% of them under it)`, ruined.under > 0.85);
  deck.still('the splat: the post is ruined');
  await endTake(deck, 1.0);
  deck.still('end: the ink runs');
}

export async function after(deck, { wav }) {
  /* Its own window, from the press on "Open it" (seconds after the landing's sting), against the half second before it. */
  const at = deck.note.openPress;
  const unwrap = wav.rms(at, at + 2), before = wav.rms(at - 0.5, at);
  deck.assert(`the unwrap is heard (RMS ${unwrap.toFixed(4)} over the 2 s from the press, ${before.toFixed(4)} just before it)`, unwrap > 0.002 && unwrap > 2 * before);
  const splat = wav.rms(deck.note.splatAt, deck.note.splatAt + 1);
  deck.assert(`the splat is heard (RMS ${splat.toFixed(4)} over the 1 s from its hit)`, splat > 0.002);
}
