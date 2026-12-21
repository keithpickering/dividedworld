/**
 * Segment 20, Heads Will Roll (docs/plans/2026-12-21-effects-deck-plan.md, Task 14). The seat is `accountant`, a reader of the post. The post's
 * reactions are left on it by the other seats before the film starts.
 *   1. the card lands, live (the label goes in on the hit): the emoji come loose and orbit inside the post.
 *   2. the reader's pointer chases one and catches it with a press, which leaves that reaction.
 */
import { glide } from '../../hype/pointer.mjs';

const POST = '00000000-0000-4000-8000-000000000010';
export const posts = [POST];

/* --- helpers, named and shaped as tools/deck/take.mjs (PR 11) will have them, to be swapped for it ----------------------------------------------------- */
const LABEL_HOLD = 3;
const LABELED = new WeakMap();
const article = (seq) => `document.getElementById('post-${seq}')`;
const LANDING = `document.querySelector('.kb-landing-card') !== null`;
/* The flood's circle has opened: the landing has hit. */
const HIT = `(() => { const f = document.querySelector('.kb-landing-flood .kb-glass-pane-face'); if (!f) return false; const m = /circle\\(([\\d.]+)px/.exec(getComputedStyle(f).clipPath); return Boolean(m) && Number(m[1]) > 0; })()`;

/** A frame of film; a label that has held `LABEL_HOLD` s is turned to going out. */
async function frame(deck) {
  await deck.frame();
  const l = LABELED.get(deck);
  if (l && !l.out && deck.t - l.at >= LABEL_HOLD) { l.out = true; await deck.cam.evaluate('window.__kbDeck.unlabel()'); }
}
const run = async (deck, seconds) => { for (let i = Math.round(seconds * deck.fps); i > 0; i--) await frame(deck); };
async function filmUntil(deck, label, expr, max = 8) {
  let ok = await deck.cam.evaluate(expr);
  for (let i = 0; !ok && i < max * deck.fps; i++) { await frame(deck); ok = await deck.cam.evaluate(expr); }
  deck.assert(label, ok);
}

/** `{ id, seq, thread }` of a post by its run-sheet key. */
async function postOf(deck, key) {
  const found = await deck.cam.evaluate(`(async () => {
    const d = window.__kbDeck;
    const id = d.ids.acts[${JSON.stringify(key)}];
    for (const [thread, t] of d.threads.entries()) { const a = (await d.fake.acts(t, 1, 100)).find((x) => x.id === id); if (a) return { id, seq: a.seq, thread }; }
    return null;
  })()`);
  if (!found) throw new Error(`the stage holds no post "${key}"`);
  return found;
}
/** Puts the post `top` px under the window's top, at once (an awaited scrollTo never returns under frozen time). */
async function scrollToPost(deck, key, top = 90) {
  const { seq } = await postOf(deck, key);
  await deck.cam.evaluate(`void (document.scrollingElement.scrollTop += ${article(seq)}.getBoundingClientRect().top - ${top})`);
}
/** Films until the play just made lands its hit on the post; with `label` (a card key), the label goes in on that frame. */
async function landed(deck, key, { label } = {}) {
  await filmUntil(deck, `the card is thrown at ${key}`, LANDING, 3);
  await filmUntil(deck, `the landing hits ${key}`, HIT, 2);
  if (label && !LABELED.has(deck)) {
    await deck.cam.evaluate(`window.__kbDeck.label(${JSON.stringify(label)})`);
    LABELED.set(deck, { at: deck.t, out: false });
  }
}
/** The label out (if it is not yet), and `seconds` of tail; at least 0.5 s of film after the label is gone. */
async function endTake(deck, seconds) {
  const l = LABELED.get(deck);
  if (l && !l.out) { l.out = true; await deck.cam.evaluate('window.__kbDeck.unlabel()'); }
  await run(deck, seconds);
  deck.assert('the label has been taken off before the end', await deck.cam.evaluate(`document.querySelector('.kb-deck-label') === null`));
}
/** The page's sound unlocks at its first gesture, and a take may make none before its first landing: one is said to the page before the film starts. */
const unlockSound = (deck) => deck.cam.evaluate(`void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))`);
/* --- the take ---------------------------------------------------------------------------------------------------------------------------------------- */

const CARD = 'heads-will-roll';
/* Who has reacted before the film: a kind's head is as big as its count. */
const LEFT = { snuckles: ['thumbs-up', 'hundred-points'], wholesome: ['thumbs-up', 'fire'], roboto: ['fire', 'eye-roll'], tweener: ['thumbs-up', 'salute'] };
const CAUGHT = 'fire';

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);

  const post = await postOf(deck, POST);
  const real = await cam.evaluate(`window.__kbDeck.plays.filter((p) => p.card === '${CARD}' && p.post === ${JSON.stringify(post.id)}).map((p) => p.id)`);
  if (real.length > 0) throw new Error(`a real play of ${CARD} is on a post of this segment (${real.join(', ')}): replaying a real play needs deck.play's id and seed, from PR 11`);
  await cam.evaluate(`(() => {
    const d = window.__kbDeck;
    for (const [seat, kinds] of Object.entries(${JSON.stringify(LEFT)})) for (const kind of kinds) d.fake.seed.react(d.seats[seat].account, d.seats[seat].character, ${JSON.stringify(post.id)}, kind);
    d.show('thread:${post.thread}');
  })()`);
  await cam.until(`Boolean(${article(post.seq)})`, { label: 'the post drawn' });
  await scrollToPost(deck, POST, 150);
  await cam.move(1280, 130);
  await unlockSound(deck);
  await deck.start();
  await run(deck, 0.8);
  deck.still('the post and its reactions, before the card');

  /* --- 1. the orbit -------------------------------------------------------------------------------------------------------------------------------------- */
  say('the card');
  await deck.play({ seat: 'tweener', card: CARD, seq: post.seq, thread: post.thread });
  await landed(deck, POST, { label: CARD });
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
  deck.still('the heads orbit on, one bigger');
}

/** The landings are heard: a silent film would pass every look at the page. */
export async function after(deck, { wav }) {
  deck.assert(`the take has sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
