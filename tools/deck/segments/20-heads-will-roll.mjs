/**
 * Segment 20, Heads Will Roll (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 5), on Grok's "Will no one challenge me???????". The seat is
 * `accountant`, a reader of the post. The post's reactions are left on it by other characters before the film starts.
 *   1. the card lands, live (the label goes in on the hit): the emoji come loose and orbit inside the post.
 *   2. the reader's pointer chases one and catches it with a press, which leaves that reaction.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

export const stage = { view: 'thread:12' };
const POST = '00000000-0000-4000-a000-000000000036';
export const posts = [POST];

const article = (seq) => `document.getElementById('post-${seq}')`;
const LANDING = `document.querySelector('.kb-landing-card') !== null`;

/* take.mjs has no label that leaves on its own partway through a take (only endTake takes one out), and these beats run long: the label is turned out
 * after `LABEL_HOLD` s of film, by the frames the take films through these three. */
const LABEL_HOLD = 3;
/** When each deck's label went in, until it is turned out. */
const LABELED = new WeakMap();

/** A frame of film; a label that has held `LABEL_HOLD` s is turned to going out. */
async function frame(deck) {
  await deck.frame();
  const at = LABELED.get(deck);
  if (at !== undefined && deck.t - at >= LABEL_HOLD) { LABELED.delete(deck); await deck.cam.evaluate('window.__kbDeck.unlabel()'); }
}
const run = async (deck, seconds) => { for (let i = Math.round(seconds * deck.fps); i > 0; i--) await frame(deck); };
async function filmUntil(deck, label, expr, max = 8) {
  let ok = await deck.cam.evaluate(expr);
  for (let i = 0; !ok && i < max * deck.fps; i++) { await frame(deck); ok = await deck.cam.evaluate(expr); }
  deck.assert(label, ok);
}

/* --- the take ---------------------------------------------------------------------------------------------------------------------------------------- */

const CARD = 'heads-will-roll';
/* Who has reacted before the film: a kind's head is as big as its count. */
const LEFT = { 'author:Hotel Mario': ['thumbs-up', 'hundred-points'], wholesome: ['thumbs-up', 'fire'], roboto: ['fire', 'eye-roll'], tweener: ['thumbs-up', 'salute'] };
const CAUGHT = 'fire';

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);

  const post = await postOf(deck, POST);
  /* A real play of the card on the post is landed in the place of the take's own. */
  const [real] = await realPlays(deck, CARD, posts);
  await cam.evaluate(`(() => {
    const d = window.__kbDeck;
    for (const [seat, kinds] of Object.entries(${JSON.stringify(LEFT)})) for (const kind of kinds) d.fake.seed.react(d.seatOf(seat).account, d.seatOf(seat).character, ${JSON.stringify(post.id)}, kind);
    d.show('thread:${post.thread}');
  })()`);
  await cam.until(`Boolean(${article(post.seq)})`, { label: 'the post drawn' });
  await scrollToPost(deck, POST, 150);
  await cam.move(1280, 130);
  await deck.start();
  await gesture(deck);
  await run(deck, 0.8);
  deck.still('the post and its reactions, before the card');

  /* --- 1. the orbit -------------------------------------------------------------------------------------------------------------------------------------- */
  say('the card');
  if (real) await deck.replay(real.id);
  else await deck.play({ seat: 'tweener', card: CARD, seq: post.seq, thread: post.thread });
  LABELED.set(deck, await landed(deck, POST, { label: CARD }));
  const HEAD = `[...(${article(post.seq)}?.querySelectorAll('.dw-hwr-head') ?? [])]`;
  await filmUntil(deck, 'the reactions are loose heads in the post (five kinds and React)', `${HEAD}.length === 6`, 4);
  await filmUntil(deck, 'the last landing is over', `!(${LANDING})`);
  const places = () => cam.evaluate(`${HEAD}.map((h) => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })`);
  const before = await places();
  await run(deck, 2.2);
  const after = await places();
  deck.assert('the emoji orbit: every head has moved', after.every((p, i) => Math.hypot(p[0] - before[i][0], p[1] - before[i][1]) > 8));
  deck.still('the orbit');

  /* --- 2. one is caught ---------------------------------------------------------------------------------------------------------------------------------- */
  say('the catch');
  const target = `${article(post.seq)}.querySelector('.dw-hwr-head[data-head="k:${CAUGHT}"]')`;
  /* Where the head is now, and whether it is the thing under that point (another head can pass in front of it). */
  const at = () => cam.evaluate(`(() => { const h = ${target}; const r = h.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, clear: h.contains(document.elementFromPoint(x, y)), label: h.getAttribute('aria-label') }; })()`);
  const was = await at();
  const count = (label) => Number(label.split(',')[0].split(' ').at(-1));
  /* The hand goes after the head: the glide's far end is wherever the head is this frame, so it closes on a moving thing. */
  const from = { x: 1280, y: 130 }, CHASE = 1.3;
  let head = was;
  for (let i = 1; i <= CHASE * deck.fps || !head.clear; i++) {
    if (i > 8 * deck.fps) throw new Error('the head was never clear to catch');
    head = await at();
    const p = glide(from, head, CHASE, { seed: 20, settle: false }).at(i / deck.fps);
    await cam.move(p.x, p.y);
    await frame(deck);
  }
  head = await at();
  await cam.move(head.x, head.y);
  await cam.press();
  await frame(deck);
  await cam.release();
  const LABEL = `${target}.getAttribute('aria-label')`;
  /* A reaction waits out its grace before it is sent, on this screen: the head counts it at once, "counting soon". */
  await filmUntil(deck, `the catch took the ${CAUGHT} head: it counts one more, counting soon`, `(() => { const l = ${LABEL}; return Number(l.split(',')[0].split(' ').at(-1)) === ${count(was.label) + 1} && l.includes('counting soon'); })()`, 1);
  await run(deck, 0.2);
  deck.still('caught');
  const off = glide(head, { x: head.x + 170, y: head.y - 120 }, 0.8, { seed: 21 });
  for (let i = 1; i <= 0.8 * deck.fps; i++) { const p = off.at(i / deck.fps); await cam.move(p.x, p.y); await frame(deck); }
  await filmUntil(deck, "the grace ends: the reaction is sent and is the reader's", `(() => { const l = ${LABEL}; return l.includes('yours') && !l.includes('counting soon') && Number(l.split(',')[0].split(' ').at(-1)) === ${count(was.label) + 1}; })()`, 7);
  await endTake(deck, 1.2);
  deck.assert('the label has been taken off before the end', await cam.evaluate(`document.querySelector('.kb-deck-label') === null`));
  deck.still('the heads orbit on, one bigger');
}

/** The landings are heard: a silent film would pass every look at the page. */
export async function after(deck, { wav }) {
  deck.assert(`the take has sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
