/**
 * Segment 24, Stick Around (instances/divided-world/ui/deck/run-sheet.json), house dark, on "I have been told I hum too.".
 *   1. the seat `tweener` plays the card through the hand and the play form; it lands and the label goes in on the hit.
 *   2. the seat changes to the reader, who scrolls the thread, stops on the post and is pulled into the full-screen view.
 *   3. the reader breaks free with a hard scroll: the wheel, turned hard past the post's end, fills the bar until it is full.
 * THE SHEET'S "SENTENCE PICKED" IS NOT FILMED: Stick Around has no settings in the play form (its CardUi has no `ConfigForm`), so no sentence can be
 * picked there. The play carries the rules' own sentence, which the reader's view shows. The take asserts the form offers no field for it, so that a
 * form that gains one turns this take red rather than leaving the pick unfilmed.
 *
 * A stage trick, at the seat change only: the page pulls a reader in as soon as a held post rests on screen, which the redraw under the cut would do
 * unseen. A finger held down stops that (stick-around/takeover.ts), so the page is told of one (`touchstart` on the window) until the film resumes.
 */
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000c'];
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
  const real = await cam.evaluate(`window.__kbDeck.plays.filter((p) => p.card === '${CARD}' && p.post === window.__kbDeck.ids.acts['${POST}']).map((p) => p.id)`);
  if (real.length > 0) throw new Error(`a real play of ${CARD} is on a post of this segment (${real.join(', ')}): replaying a real play needs deck.play's id and seed, from PR 11`);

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
  await seatAs(deck, null);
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
  await deck.check('the view shows the post and the caster\'s sentence', `${VIEW}.textContent.includes('I have been told I hum too.') && ${VIEW}.textContent.includes('I legally certify')`);
  deck.still('the takeover');

  /* --- 3. a hard scroll breaks free --------------------------------------------------------------------------------------------------------------------- */
  say('the hard scroll');
  await point(deck, `document.querySelector('.kb-hold-scroll')`, 0.45, 31);
  const levels = [];
  let stilled = false, free = false;
  /* Two frames of wheel in three: a wheel on every frame, without a break, left the camera's frame unanswered after about 18 of them (measured: it hung at
     the 19th twice), and the bar counts at most one frame's push for each step, so a sparser wheel only fills it slower. */
  for (let i = 0; i < 6 * deck.fps && !free; i++) {
    if (i % 3 !== 2) await cam.wheel(180);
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
  await endTake(deck, 0.9);
  deck.still('broke free: back in the thread');
}

export async function after(deck, { wav }) {
  deck.assert(`the take has sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
