/**
 * Segment 19, You Were Saying? (docs/plans/2026-12-21-effects-deck-plan.md, Task 14). The seat is `tweener`, the author of `saying-own-1`, a post this
 * take writes through the fake before the film starts.
 *   1. short tail on a long post: the card lands on `saying-own-1` (the label goes in on the hit), the cursor types nothing, the old voice's words come.
 *   2. long tail on a short post: the same on the thread's "It is not B flat" post.
 *   3. three chained: two more plays on that post, each continuing from the one before.
 *   4. the author holds the mouse on their own post's tail until it is erased, which the post keeps ("Erased.").
 * The old voice's words are written by the take through the fake's `seed.text`, which stands where the server's generation does.
 */
import { glide } from '../../hype/pointer.mjs';

const OWN = 'saying-own-1';
const SHORT = '00000000-0000-4000-8000-00000000000b';
export const posts = [OWN, SHORT];

/* --- helpers, named and shaped as tools/deck/take.mjs (PR 11) will have them, to be swapped for it ----------------------------------------------------- */
const LABEL_HOLD = 3;
const WRITTEN = new WeakMap();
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

/** `{ id, seq, thread }` of a post by its run-sheet key: one the take wrote, else the snapshot's. */
async function postOf(deck, key) {
  const written = WRITTEN.get(deck)?.get(key);
  if (written) return written;
  const found = await deck.cam.evaluate(`(async () => {
    const d = window.__kbDeck;
    const id = d.ids.acts[${JSON.stringify(key)}];
    for (const [thread, t] of d.threads.entries()) { const a = (await d.fake.acts(t, 1, 100)).find((x) => x.id === id); if (a) return { id, seq: a.seq, thread }; }
    return null;
  })()`);
  if (!found) throw new Error(`the stage holds no post "${key}"`);
  return found;
}
/** A post the sheet marks `real: false`, written through the fake as the seat's character, and the thread drawn again with it. */
async function writePost(deck, { seat, key, body, thread = 0 }) {
  const made = await deck.cam.evaluate(`(async () => {
    const d = window.__kbDeck;
    const t = d.threads[${thread}];
    const id = d.fake.seed.post(t, d.seats[${JSON.stringify(seat)}].character, ${JSON.stringify(body)});
    const a = (await d.fake.acts(t, 1, 100)).find((x) => x.id === id);
    d.show('thread:${thread}');
    return { id, seq: a.seq, thread: ${thread} };
  })()`);
  if (!WRITTEN.has(deck)) WRITTEN.set(deck, new Map());
  WRITTEN.get(deck).set(key, made);
  await deck.cam.until(`Boolean(${article(made.seq)})`, { label: `${key} drawn` });
  return made;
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

const CARD = 'you-were-saying';
const BODY = 'I have been standing at the vending machine for most of my lunch break, and I want it on the record that the hum is not the compressor. I unplugged it. I asked the janitor, who says it has never had a compressor. I put my ear to the glass next to the pretzels, and the note went up when I mentioned the pretzels. I am not saying the machine is alive. I am not saying that I apologized to it. What I am saying is that when I walked away just now, it';
/* Each play's words, as the old voice would run on. */
const TAILS = {
  own: ' asked me to stay.',
  long: ' My aunt taught choir for thirty years. She listened to it for an hour and said it is a B, but a tired one. She has not gone home. She is harmonizing.',
  second: ' My uncle went to fetch her.',
  third: ' He sings bass now.',
};

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);

  const own = await writePost(deck, { seat: 'tweener', key: OWN, body: BODY });
  const short = await postOf(deck, SHORT);
  const real = await cam.evaluate(`window.__kbDeck.plays.filter((p) => p.card === '${CARD}' && ${JSON.stringify([own.id, short.id])}.includes(p.post)).map((p) => p.id)`);
  if (real.length > 0) throw new Error(`a real play of ${CARD} is on a post of this segment (${real.join(', ')}): replaying a real play needs deck.play's id and seed, from PR 11`);

  const typed = (seq, i) => `([...(${article(seq)}?.querySelectorAll('[data-kb-tail] [data-play]') ?? [])].map((s) => s.textContent)[${i}] ?? null)`;
  /* A card played live on the post, its hit, and its words arriving `wait` seconds after it: the cursor types nothing until they do. */
  const lands = async (seat, key, post, words, steps, { wait = 0.5, label } = {}) => {
    await filmUntil(deck, `no landing is left before the next card (${key})`, `!(${LANDING})`);
    const play = await deck.play({ seat, card: CARD, seq: post.seq, thread: post.thread, config: { steps } });
    await landed(deck, key, { label });
    await run(deck, wait);
    await cam.evaluate(`window.__kbDeck.fake.seed.text(${JSON.stringify(play)}, ${JSON.stringify(post.id)}, { text: ${JSON.stringify(words)} })`);
  };
  /* A scroll the viewer can follow: the same jump, eased over `seconds`. */
  const scroll = async (key, top, seconds) => {
    const read = () => cam.evaluate('document.scrollingElement.scrollTop');
    const from = await read();
    await scrollToPost(deck, key, top);
    const to = await read();
    const set = (y) => cam.evaluate(`void (document.scrollingElement.scrollTop = ${y})`);
    await set(from);
    const n = Math.round(seconds * deck.fps);
    for (let i = 1; i <= n; i++) { const u = i / n; await set(from + (to - from) * u * u * (3 - 2 * u)); await frame(deck); }
  };

  await scrollToPost(deck, OWN, 260);
  await cam.move(1250, 180);
  await unlockSound(deck);
  await deck.start();
  await run(deck, 0.5);
  deck.still('the long post, before the card');

  /* --- 1. a short tail on a long post ------------------------------------------------------------------------------------------------------------------- */
  say('example 1');
  await lands('accountant', OWN, own, TAILS.own, 0, { label: CARD });
  await filmUntil(deck, 'example 1: the short tail has typed after the long post', `${typed(own.seq, 0)} === ${JSON.stringify(TAILS.own)}`);
  await run(deck, 0.7);
  deck.still('a short tail on a long post');

  /* --- 2. a long tail on a short post ------------------------------------------------------------------------------------------------------------------- */
  say('example 2');
  await scroll(SHORT, 130, 0.7);
  await lands('snuckles', SHORT, short, TAILS.long, 4);
  await filmUntil(deck, 'example 2: the long tail has typed after the short post', `${typed(short.seq, 0)} === ${JSON.stringify(TAILS.long)}`);
  await run(deck, 0.3);
  deck.still('a long tail on a short post');

  /* --- 3. three chained --------------------------------------------------------------------------------------------------------------------------------- */
  say('example 3');
  await lands('wholesome', SHORT, short, TAILS.second, 0, { wait: 0.3 });
  await lands('roboto', SHORT, short, TAILS.third, 0, { wait: 0.3 });
  await filmUntil(deck, 'example 3: three tails are chained on the short post, in play order', `${typed(short.seq, 0)} === ${JSON.stringify(TAILS.long)} && ${typed(short.seq, 1)} === ${JSON.stringify(TAILS.second)} && ${typed(short.seq, 2)} === ${JSON.stringify(TAILS.third)}`);
  await run(deck, 0.8);
  deck.still('three chained');

  /* --- 4. the author erases their own -------------------------------------------------------------------------------------------------------------------- */
  say('the author erases');
  await filmUntil(deck, 'the last landing is over', `!(${LANDING})`);
  await scroll(OWN, 260, 0.7);
  await filmUntil(deck, "the author's tail is whole on their post", `${typed(own.seq, 0)} === ${JSON.stringify(TAILS.own)}`);
  const at = await cam.evaluate(`(() => { const r = ${article(own.seq)}.querySelector('[data-kb-tail] [data-play]').getClientRects()[0]; return { x: r.left + Math.min(46, r.width / 2), y: r.top + r.height * 0.6 }; })()`);
  const path = glide({ x: 1250, y: 180 }, at, 0.7, { seed: 19 });
  for (let i = 1; i <= 0.7 * deck.fps; i++) { const p = path.at(i / deck.fps); await cam.move(p.x, p.y); await frame(deck); }
  await cam.press();
  await frame(deck);
  /* The camera's arrow steps aside while a button is down (for cards that draw a tool in the hand); here the hand is what holds, so it stays drawn. */
  await cam.evaluate(`void (document.getElementById('kb-hype-pointer').style.opacity = '1')`);
  await filmUntil(deck, 'the hold erases from the end', `(${typed(own.seq, 0)} ?? '').length < ${TAILS.own.length}`, 2);
  await run(deck, 1.2);
  deck.still("the author's hold, part way through");
  await filmUntil(deck, 'the tail is erased entirely and gone from the post', `${article(own.seq)}.querySelector('[data-kb-tail]') === null`, 8);
  await cam.release();
  await filmUntil(deck, "the author's clear is saved (the post says Erased.)", `[...${article(own.seq)}.querySelectorAll('[data-kb-report]')].some((n) => n.textContent.trim() === 'Erased.')`, 3);
  await endTake(deck, 1);
  deck.still("erased: the post is the author's again");
}

/** The landings are heard: a silent film would pass every look at the page. */
export async function after(deck, { wav }) {
  deck.assert(`the take has sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
