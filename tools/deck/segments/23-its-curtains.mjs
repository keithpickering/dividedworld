/**
 * Segment 23, It's Curtains (instances/divided-world/ui/deck/run-sheet.json), fan-site, on "Where is the mustard." in "Rate my sandwich".
 *   1. the seat `wholesome` plays the card through the hand and the play form, picking Purple; it lands and the label goes in on the hit.
 *   2. two more seats hang Gold and then Red on the same post, live, at once: the engine lands each after the one before. Three deep, Red outermost.
 *   3. the seat changes to the reader, who moves over each curtain (drumroll, spotlights) and clicks it (crash, whoosh, ta-da, confetti): Red, Gold, Purple.
 * Where the world holds a real play of the card on the post, it is landed in the place of 1's play through the form, and its fabric is the innermost.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

export const stage = { view: 'thread:1' };
export const posts = ['00000000-0000-4000-8000-000000000011'];
const POST = posts[0];
const CARD = 'its-curtains';
const LABEL_HOLD = 3;

const CURTAIN = `document.querySelector('[data-dw-curtain]')`;
const FRONT = `(document.querySelector('[data-dw-curtain] button[data-dw-fabric]')?.getAttribute('data-dw-fabric') ?? null)`;
const WORDS = `(document.querySelector('[data-dw-curtain] .dw-curtain-label')?.textContent ?? null)`;
const SPOT_LIGHT = `Number(document.querySelector('[data-dw-curtain] .dw-curtain-spot')?.style.getPropertyValue('--dw-spot-a') ?? 0)`;
const CONFETTI = `document.querySelector('canvas.dw-confetti') !== null`;
/** The score names a decoded file by its bytes' hash. */
const shaOf = (name) => createHash('sha256').update(readFileSync(new URL(`../../../instances/divided-world/ui/sounds/its-curtains-${name}.mp3`, import.meta.url))).digest('hex');

const spans = [];

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  const [real] = await realPlays(deck, CARD, posts);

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
  /* A landing's hit not yet counted: the thrown card's own animation has run out (as take.mjs's `landed` reads it), told once for each card. */
  const NEW_HIT = `(() => { const c = ${post}.querySelector('.kb-landing-card'); if (!c || c.dataset.kbCounted) return false; const a = c.getAnimations()[0]; if (!a) return false;
    const t = a.effect.getComputedTiming(); if (a.currentTime < t.delay + t.duration - 1) return false; c.dataset.kbCounted = '1'; return true; })()`;

  await scrollToPost(deck, POST);
  await cam.move(1180, 330);
  await deck.start();
  await gesture(deck);
  await deck.run(0.35);
  deck.still('the post before the card');

  /* --- 1. the play, through the form ------------------------------------------------------------------------------------------------------------------- */
  if (real) await deck.replay(real.id);
  else {
    say('the form');
    const swatch = `document.querySelector('form.kb-play label.kb-whoops-swatch[title="Purple"]')`;
    await playThroughForm(deck, {
      card: CARD, key: POST,
      choose: async (d, hold) => {
        await point(d, swatch, 0.45, 5);
        d.still('the play form: the fabric');
        await hold(async () => { await tap(d); await d.check('the fabric picked in the form is Purple', `${swatch}.querySelector('input').checked`); });
      },
    });
  }
  say('thrown');
  labelAt = await landed(deck, POST, { label: CARD });
  await cam.evaluate(NEW_HIT);
  say(`first hit at ${labelAt.toFixed(2)}`);
  deck.still('the first curtain lands');
  /* The hand leaves the foot of the screen, where the form's button left it over the HUD. */
  await point(deck, { x: 1330, y: 430 }, 0.4, 9);

  /* --- 2. two more, live, each waiting on the one before ---------------------------------------------------------------------------------------------- */
  await deck.play({ seat: 'tweener', card: CARD, seq, thread, config: { fabric: 'gold' } });
  await deck.play({ seat: 'accountant', card: CARD, seq, thread, config: { fabric: 'red' } });
  await until('the second curtain lands after the first', NEW_HIT, 8);
  say('second hit');
  await until('the third curtain lands after the second', NEW_HIT, 8);
  say('third hit');
  await until('the landings are over', `${post}.querySelector('.kb-landing-card') === null`, 6);
  await until('three curtains deep, Red outermost', `${FRONT} === 'red' && ${WORDS} === 'Open the curtain, 1 of 3' && Boolean(document.querySelector('[data-dw-curtain] [data-dw-under][data-dw-fabric="gold"]'))`, 4);
  await run(0.5);
  deck.still('three curtains deep');
  await until('the label has had its hold', `document.querySelector('.kb-deck-label') === null`, 5);

  /* --- 3. the reader opens them ------------------------------------------------------------------------------------------------------------------------ */
  say('the reader');
  await seatAs(deck, null);
  await scrollToPost(deck, POST, 150);
  await until("the curtains are shut for the reader", `${FRONT} === 'red' && ${WORDS} === 'Open the curtain, 1 of 3'`);
  await cam.move(1180, 640);
  await run(0.3);
  const fabrics = ['red', 'gold', real ? real.config.fabric ?? 'red' : 'purple'];
  for (const [i, fabric] of fabrics.entries()) {
    const box = await cam.evaluate(`(() => { const r = ${CURTAIN}.getBoundingClientRect(); return { l: r.left, t: Math.max(0, r.top), w: r.width, b: Math.min(innerHeight, r.bottom) }; })()`);
    const at = { x: box.l + box.w * [0.56, 0.46, 0.53][i], y: box.t + (box.b - box.t) * [0.6, 0.66, 0.56][i] };
    const rest = await cam.evaluate(SPOT_LIGHT);
    const from = deck.t;
    await point(deck, at, i === 0 ? 0.6 : 0.35, 21 + i);
    await run(i === 0 ? 0.7 : 0.35);
    const lit = await cam.evaluate(SPOT_LIGHT);
    deck.assert(`the drumroll's spotlights come up on the ${fabric} curtain (${rest.toFixed(2)} to ${lit.toFixed(2)})`, lit > rest);
    if (i === 0) deck.still('the drumroll on the outermost curtain');
    spans.push({ fabric, from, to: deck.t });
    /* The page's confetti canvas stays while earlier paper falls, so only before the first press is it sure to be absent. */
    if (i === 0) await deck.check('no confetti before the first curtain is pressed', `!(${CONFETTI})`);
    await tap(deck);
    await until(`the ${fabric} curtain is opening`, `Boolean(document.querySelector('[data-dw-curtain] button[data-dw-fabric="${fabric}"][data-dw-opening]'))`, 1);
    await until(`confetti is on the page as the ${fabric} curtain opens`, CONFETTI, 1);
    await run(i === 0 ? 0.55 : 0.45);
    if (i === 0) deck.still('the halves part with confetti, the next curtain under');
    const next = fabrics[i + 1];
    await until(next ? `the ${next} curtain hangs next` : 'all three are open', next ? `${FRONT} === '${next}'` : `${CURTAIN} === null`, 5);
    say(`${fabric} open`);
    if (next) await run(0.1);
  }
  await run(0.3);
  await deck.check('the words are bare', `${post}.textContent.includes('Where is the mustard.') && ${CURTAIN} === null`);
  await endTake(deck, 0.9);
  deck.still('all three opened');
  deck.note.drumrolls = spans;
}

export async function after(deck, { score, wav }) {
  deck.assert(`the take has sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
  for (const s of spans) deck.assert(`the ${s.fabric} curtain's drumroll is heard (rms ${wav.rms(s.from, s.to).toFixed(4)})`, wav.rms(s.from, s.to) > 0.002);
  for (const name of ['whoosh', 'tada']) {
    const sha = shaOf(name);
    const sources = new Set(score.events.filter((e) => e.op === 'set' && e.args[0] === 'buffer' && score.buffers[e.args[1]]?.sha256 === sha).map((e) => e.node));
    const starts = score.events.filter((e) => e.op === 'start' && sources.has(e.node)).map((e) => e.args[0] - score.zero);
    /* Each opening's own: `to` is where its curtain was pressed. */
    for (const s of spans) deck.assert(`the score holds the ${name} of the ${s.fabric} curtain's opening (starts at ${starts.map((t) => t.toFixed(2)).join(', ') || 'none'}; pressed at ${s.to.toFixed(2)})`, starts.some((t) => t > s.to - 0.1 && t < s.to + 1));
  }
}
