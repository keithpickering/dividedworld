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
import { endTake, gesture, landed, postOf, scrollToPost, unfilmed, writePost } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

const OWN = 'saying-own-1';
const SHORT = '00000000-0000-4000-8000-00000000000b';
export const posts = [OWN, SHORT];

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
  /* A real play of the card on one of the posts is landed in the place of the take's first play on that post. */
  const real = await realPlays(deck, CARD, posts);
  const realOn = (key) => real.find((p) => p.key === key)?.id;

  /* The written post is D-Guy's first on the thread, so their debut's band stands over it. A band stays blank until its whole pane has been in view, and at
   * the take's opening its top is out of it: it is shown and brought to rest under a cut, so the film opens on it drawn. */
  const band = `[...document.querySelectorAll('.kb-event-window')].filter((w) => w.compareDocumentPosition(${article(own.seq)}) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)`;
  await unfilmed(deck, async (tick) => {
    await cam.evaluate(`void (document.scrollingElement.scrollTop += ${band}.getBoundingClientRect().top - 90)`);
    const rest = `${band}.getAttribute('data-kb-phase') === 'rest'`;
    for (let i = 0; i < 10 * deck.fps && !(await cam.evaluate(rest)); i++) await tick();
    await deck.check("the debut's band over the written post is drawn, at rest", rest);
  });

  const typed = (seq, i) => `([...(${article(seq)}?.querySelectorAll('[data-kb-tail] [data-play]') ?? [])].map((s) => s.textContent)[${i}] ?? null)`;
  /* A card played live on the post, its hit, and its words arriving `wait` seconds after it: the cursor types nothing until they do. */
  const lands = async (seat, key, post, words, steps, /** @type {{ wait?: number, label?: string, replay?: string }} */ { wait = 0.5, label, replay } = {}) => {
    await filmUntil(deck, `no landing is left before the next card (${key})`, `!(${LANDING})`);
    const play = replay ? await deck.replay(replay) : await deck.play({ seat, card: CARD, seq: post.seq, thread: post.thread, config: { steps } });
    const hit = await landed(deck, key, { label });
    if (label) LABELED.set(deck, hit);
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
  await deck.start();
  await gesture(deck);
  await run(deck, 0.5);
  deck.still('the long post, before the card');

  /* --- 1. a short tail on a long post ------------------------------------------------------------------------------------------------------------------- */
  say('example 1');
  /* No real play here: the take writes this post itself, so no play in the world can name it. */
  await lands('accountant', OWN, own, TAILS.own, 0, { label: CARD });
  await filmUntil(deck, 'example 1: the short tail has typed after the long post', `${typed(own.seq, 0)} === ${JSON.stringify(TAILS.own)}`);
  await run(deck, 0.7);
  deck.still('a short tail on a long post');

  /* --- 2. a long tail on a short post ------------------------------------------------------------------------------------------------------------------- */
  say('example 2');
  await scroll(SHORT, 130, 0.7);
  await lands('snuckles', SHORT, short, TAILS.long, 4, { replay: realOn(SHORT) });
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
  const left = await cam.evaluate(`(${typed(own.seq, 0)} ?? '').length`);
  deck.assert(`the hold is part way through (${left} of ${TAILS.own.length} characters left)`, left > 0 && left < TAILS.own.length);
  deck.still("the author's hold, part way through");
  await filmUntil(deck, 'the tail is erased entirely and gone from the post', `${article(own.seq)}.querySelector('[data-kb-tail]') === null`, 8);
  await cam.release();
  /* "Erased." is the post's spoken status (visually hidden, for a screen reader): the picture shows the tail gone. */
  await filmUntil(deck, "the author's clear is saved (the post's status says Erased.)", `[...${article(own.seq)}.querySelectorAll('[data-kb-report]')].some((n) => n.textContent.trim() === 'Erased.')`, 3);
  await endTake(deck, 1);
  deck.assert('the label has been taken off before the end', await cam.evaluate(`document.querySelector('.kb-deck-label') === null`));
  deck.still("erased: the post is the author's again");
}

/** The landings are heard: a silent film would pass every look at the page. */
export async function after(deck, { wav }) {
  deck.assert(`the take has sound (peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
