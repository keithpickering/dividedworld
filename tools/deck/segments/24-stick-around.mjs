/**
 * Segment 24, Stick Around (instances/divided-world/ui/deck/run-sheet.json), house dark, on Snuckles's "I see you browsin you freaky fangame fan".
 *   1. the seat `tweener` plays the card through the hand and the play form; it lands and the label goes in on the hit.
 *   2. the seat changes to `accountant`, who cast nothing: a reader, who scrolls the thread, stops on the post and is pulled into the full-screen view.
 *   3. the reader breaks free with a hard scroll: the wheel, turned hard up past the post's top, fills the bar until it is full. (Down past
 *      its foot frees them too, and leaves them on this one-post thread's reply box, the post out of view.)
 * The sheet's beat has one play, through the form: where the world holds a real play of the card on the post, the take stops and says so, since how a
 * real play fits is the owner's question.
 * The card's own sentence: Stick Around has no settings in the play form (its CardUi has no `ConfigForm`), so a player picks no sentence, and the
 * play carries the rules' default, which the reader's view shows. The owner kept it so and the sheet's beat says it (#2269). The take asserts the
 * form offers no field for a sentence, so that a form that gains one turns this take red rather than leaving the pick unfilmed.
 *
 * A stage trick, at the seat change only: the page pulls a reader in as soon as a held post rests on screen, which the redraw under the cut would do
 * unseen. A finger held down stops that (stick-around/takeover.ts), so the page is told of one (`touchstart` on the window) until the film resumes.
 */
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

export const stage = { view: 'thread:14' };
export const posts = ['00000000-0000-4000-a000-00000000003b'];
const POST = posts[0];
const CARD = 'stick-around';
const LABEL_HOLD = 3;

const VIEW = `document.querySelector('.kb-hold-view')`;
const BAR = `Number.parseFloat(document.querySelector('.kb-hold-fill')?.style.width ?? '0')`;

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  const { seq } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  const [real] = await realPlays(deck, CARD, posts);
  if (real) throw new Error(`a real Stick Around play is on ${POST}: the sheet's segment 24 has one play, through the form; how a real play fits is the owner's question`);

  let labelAt = null;
  const frame = async () => {
    await deck.frame();
    if (labelAt !== null && deck.t - labelAt >= LABEL_HOLD) { labelAt = null; await cam.evaluate('window.__kbDeck.unlabel()'); say('label out'); }
  };
  const run = async (seconds) => { for (let i = Math.round(seconds * deck.fps); i > 0; i--) await frame(); };
  const until = async (label, expr, max = 6) => {
    let ok = await cam.evaluate(expr);
    for (let i = 0; !ok && i < max * deck.fps; i++) { await frame(); ok = await cam.evaluate(expr); }
    deck.assert(label, ok);
  };

  await scrollToPost(deck, POST);
  await cam.move(1180, 330);
  await deck.start();
  await gesture(deck);
  await deck.run(0.35);
  deck.still('the post before the card');

  /* --- 1. the play, through the form ------------------------------------------------------------------------------------------------------------------- */
  say('the form');
  await playThroughForm(deck, {
    card: CARD, key: POST,
    choose: async (d) => {
      await d.check('the play form offers no sentence to pick (only the message)', `!/sentence|certif|release/i.test(document.querySelector('form.kb-play').textContent) && !document.querySelector('form.kb-play input[type="radio"]')`);
      await d.run(0.3);
      d.still('the play form');
    },
  });
  say('thrown');
  labelAt = await landed(deck, POST, { label: CARD });
  say(`hit at ${labelAt.toFixed(2)}`);
  await run(0.5);
  deck.still('the card lands');
  await point(deck, { x: 1330, y: 430 }, 0.4, 9);
  await until('the landing is over', `${post}.querySelector('.kb-landing-card') === null`, 6);
  await until('the label has had its hold and gone', `document.querySelector('.kb-deck-label') === null`, 5);

  /* --- 2. the reader is pulled in ---------------------------------------------------------------------------------------------------------------------- */
  say('the reader');
  await cam.evaluate(`void (window.__deckFinger = setInterval(() => window.dispatchEvent(new Event('touchstart')), 30))`);
  await seatAs(deck, 'accountant');
  await deck.check('the reader is not yet held: the post is in its thread', `${VIEW} === null && ${post}.querySelector('[data-kb-hold="held"]') !== null`);
  /* The reader starts above the post (or at the page's head, where it is already high) and scrolls down onto it. */
  const span = await cam.evaluate(`(() => { const r = ${post}.getBoundingClientRect(); return { top: r.top + document.scrollingElement.scrollTop, h: r.height, room: innerHeight, max: document.scrollingElement.scrollHeight - innerHeight }; })()`);
  const from = Math.max(0, Math.min(span.max, span.top - span.room + span.h * 0.35));
  const to = Math.max(0, Math.min(span.max, span.top - 110));
  console.log(`  post ${JSON.stringify(span)}; scroll ${from} -> ${to}`);
  const setTop = (y) => cam.evaluate(`void (document.scrollingElement.scrollTop = ${y})`);
  await setTop(from);
  await cam.move(1180, 560);
  await run(0.4);
  await cam.evaluate(`(() => { clearInterval(window.__deckFinger); window.dispatchEvent(new Event('touchend')); })()`);
  const n = Math.round(0.7 * deck.fps);
  for (let i = 1; i <= n; i++) { const u = i / n; await setTop(from + (to - from) * u * u * (3 - 2 * u)); await frame(); }
  await until('the reader is pulled into the takeover', `${VIEW} !== null && ${post}.querySelector('[data-kb-hold="lifted"]') !== null`, 5);
  say('pulled in');
  await run(0.9);
  await deck.check('the view shows the post and the caster\'s sentence', `${VIEW}.textContent.includes('I see you browsin you freaky fangame fan') && ${VIEW}.textContent.includes('I legally certify')`);
  deck.still('the takeover');

  /* --- 3. a hard scroll breaks free --------------------------------------------------------------------------------------------------------------------- */
  say('the hard scroll');
  await point(deck, `document.querySelector('.kb-hold-scroll')`, 0.45, 31);
  const levels = [];
  let stilled = false, free = false;
  for (let i = 0; i < 6 * deck.fps && !free; i++) {
    await cam.wheel(-180);
    await frame();
    const s = await cam.evaluate(`({ bar: ${BAR}, gone: ${VIEW} === null })`);
    free = s.gone;
    if (!free) levels.push(s.bar);
    if (!stilled && s.bar >= 50) { stilled = true; deck.still('the bar half full under the wheel'); }
  }
  const peak = Math.max(...levels);
  deck.assert(`the wheel filled the bar (seen up to ${peak.toFixed(0)}%) and the reader is free`, free && stilled && peak >= 70);
  say('free');
  await run(0.5);
  await until('the reader is back in the thread, the post no longer holding them', `${VIEW} === null && ${post}.querySelector('.kb-hold-off') !== null`, 3);
  await deck.check('the post they were held on is in view, its words readable', `(() => { const r = ${post}.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; })()`);
  await endTake(deck, 0.9);
  deck.still('broke free: back in the thread');
}

export async function after(deck, { wav }) {
  deck.assert(`the take has sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
