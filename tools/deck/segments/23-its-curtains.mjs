/**
 * Segment 23, It's Curtains (instances/divided-world/ui/deck/run-sheet.json), fan-site, on "Where is the mustard." in "Rate my sandwich".
 *   1. the seat `wholesome` plays the card through the hand and the play form, picking Purple; it lands and the label goes in on the hit.
 *   2. two more seats hang Gold and then Red on the same post, live, at once: the engine lands each after the one before. Three deep, Red outermost.
 *   3. the seat changes to the reader, who moves over each curtain (drumroll, spotlights) and clicks it (crash, whoosh, ta-da, confetti): Red, Gold, Purple.
 * Where the world holds a real play of the card on the post, it is landed in the place of 2's first further play (Gold), and its fabric is the middle
 * one: 1's play through the form is the seat's either way, and the post stays three deep.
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
/*
 * The page's confetti canvas is one, shared, and stays while earlier paper falls (ui/confetti/canvas.ts), so it cannot say whose paper is on it. A frame
 * of it saves its context once, unnested, for each throw still falling: a frame with more of those than the one before it holds a new throw. This counts
 * them in `window.__deckThrows.thrown`, by wrapping the 2d context's own methods for that canvas alone.
 */
const COUNT_THROWS = `(() => {
  const seen = (window.__deckThrows = { thrown: 0, before: 0, now: 0, depth: 0 });
  const proto = CanvasRenderingContext2D.prototype;
  const wrap = (name, note) => { const own = proto[name]; proto[name] = function (...args) { if (this.canvas.classList.contains('dw-confetti')) note(); return own.apply(this, args); }; };
  wrap('clearRect', () => { seen.before = seen.now; seen.now = 0; seen.depth = 0; });
  wrap('save', () => { if (seen.depth++ === 0 && ++seen.now > seen.before) seen.thrown++; });
  wrap('restore', () => { seen.depth--; });
})()`;
const THROWN = `window.__deckThrows.thrown`;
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
  say('thrown');
  labelAt = await landed(deck, POST, { label: CARD });
  await cam.evaluate(NEW_HIT);
  say(`first hit at ${labelAt.toFixed(2)}`);
  deck.still('the first curtain lands');
  /* The hand leaves the foot of the screen, where the form's button left it over the HUD. */
  await point(deck, { x: 1330, y: 430 }, 0.4, 9);

  /* --- 2. two more, live, each waiting on the one before ---------------------------------------------------------------------------------------------- */
  const middle = real ? real.config.fabric ?? 'red' : 'gold';
  if (real) await deck.replay(real.id);
  else await deck.play({ seat: 'tweener', card: CARD, seq, thread, config: { fabric: middle } });
  await deck.play({ seat: 'accountant', card: CARD, seq, thread, config: { fabric: 'red' } });
  await until('the second curtain lands after the first', NEW_HIT, 8);
  say('second hit');
  await until('the third curtain lands after the second', NEW_HIT, 8);
  say('third hit');
  await until('the landings are over', `${post}.querySelector('.kb-landing-card') === null`, 6);
  await until('three curtains deep, Red outermost', `${FRONT} === 'red' && ${WORDS} === 'Open the curtain, 1 of 3' && Boolean(document.querySelector('[data-dw-curtain] [data-dw-under][data-dw-fabric="${middle}"]'))`, 4);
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
  const fabrics = ['red', middle, 'purple'];
  await cam.evaluate(COUNT_THROWS);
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
    /* Only before the first press is the canvas sure to be absent; after it, each opening is held to its own throw by the count. */
    if (i === 0) await deck.check('no confetti before the first curtain is pressed', `!(${CONFETTI})`);
    const thrown = await cam.evaluate(THROWN);
    await tap(deck);
    await until(`the ${fabric} curtain is opening`, `Boolean(document.querySelector('[data-dw-curtain] button[data-dw-fabric="${fabric}"][data-dw-opening]'))`, 1);
    await until(`the ${fabric} curtain's opening throws its own confetti`, `${CONFETTI} && ${THROWN} > ${thrown}`, 1);
    /* The first opening's still is taken while its halves are still on their way out: the confetti is thrown part-way through. */
    if (i === 0) { await run(0.05); deck.still('the halves part with confetti, the next curtain under'); }
    await run(i === 0 ? 0.5 : 0.45);
    const next = fabrics[i + 1];
    /* A real play's fabric may be a neighbor's, so the next curtain is known by its number too: the one just pressed wears the same fabric until it is out. */
    const hangs = `${FRONT} === '${next}' && ${WORDS} === 'Open the curtain, ${i + 2} of 3' && !document.querySelector('[data-dw-opening]')`;
    await until(next ? `the ${next} curtain hangs next` : 'all three are open', next ? hangs : `${CURTAIN} === null`, 5);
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
  /* When each of the card's sounds starts, in film seconds. Each opening's own: `to` is where its curtain was pressed. */
  const startsOf = (name) => {
    const sha = shaOf(name);
    const sources = new Set(score.events.filter((e) => e.op === 'set' && e.args[0] === 'buffer' && score.buffers[e.args[1]]?.sha256 === sha).map((e) => e.node));
    return score.events.filter((e) => e.op === 'start' && sources.has(e.node)).map((e) => e.args[0] - score.zero);
  };
  const list = (starts) => starts.map((t) => t.toFixed(2)).join(', ') || 'none';
  const drumrolls = startsOf('drumroll');
  /* The drumroll starts on the hand's way to the curtain: its own start, since the tada of the curtain before may still be ringing there. */
  for (const s of spans) deck.assert(`the score holds the drumroll of the ${s.fabric} curtain (starts at ${list(drumrolls)}; the hand on its way ${s.from.toFixed(2)} to ${s.to.toFixed(2)})`, drumrolls.some((t) => t >= s.from && t <= s.to));
  for (const name of ['crash', 'whoosh', 'tada']) {
    const starts = startsOf(name);
    for (const s of spans) deck.assert(`the score holds the ${name} of the ${s.fabric} curtain's opening (starts at ${list(starts)}; pressed at ${s.to.toFixed(2)})`, starts.some((t) => t > s.to - 0.1 && t < s.to + 1));
  }
}
