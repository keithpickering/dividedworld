/**
 * Segment 19, You Were Saying? (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 5), on "Look At My Wiggler Sprites". Its opening post's author,
 * Spritey, is signed in throughout, and the erasing is the author's own.
 *   1. on a long post: Grok's play lands on the Wiggler sheet's post (the label goes in on the hit), the cursor types nothing, the old voice's words come.
 *   2. on a short post: Spritey's play, the same on Hotel Mario's answer under it.
 *   3. three chained: two more plays on that post, by the film's cast, each continuing from the one before.
 *   4. the author holds the mouse on their own post's tail until it is erased, which the post keeps ("Erased."). The card erases 6 characters a second and
 *      the tail is 233, so the middle of the hold is cut out of the film twice (`unfilmed`): what is filmed runs at the card's own speed.
 * The posts' words are the owner's. The first two tails are the words the card really wrote on these posts, with their real casters and length (the
 * shortest) and no message; the two chained after are the take's own. All are written through the fake's `seed.text`, which stands where the
 * server's generation does.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost, unfilmed, waitFor } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

export const stage = { view: 'thread:2', as: 'author:Spritey' };
const OWN = '00000000-0000-4000-a000-000000000012';
const SHORT = '00000000-0000-4000-a000-000000000013';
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
const OWN_TOP = -20;
/* Each play's words. `own` and `short` are what the card wrote on the real board, to the letter: its slips and its cut-off ends are its own. */
const TAILS = {
  own: ' being in control of himself and doing what ever you want him too do! Please give me your suggestions on how we can take the idea from here, or if there is anything else that should be included as well (or any other ideas for Sprites',
  short: " What does it do if you run into one...oh! You see the sky, and then there are little lights all around your house. Oh no, he didn't fall down; that was me jumping up to his head before I could stop myself",
  second: ' from saying sorry to the wiggler.',
  third: ' He is still walking.',
};
/* The hold's two cuts: how many characters are left on the post where each ends. */
const CUTS_TO = [110, 12];

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);

  const own = await postOf(deck, OWN);
  const short = await postOf(deck, SHORT);
  /* A real play of the card on one of the posts is landed in the place of the take's first play on that post. */
  const real = await realPlays(deck, CARD, posts);
  const realOn = (key) => real.find((p) => p.key === key)?.id;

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

  /* The sheet's foot, the words under it and the answer: the tail types clear of the HUD. */
  await scrollToPost(deck, OWN, OWN_TOP);
  await cam.move(1290, 440);
  await deck.start();
  await gesture(deck);
  await run(deck, 0.5);
  deck.still('the long post, before the card');

  /* --- 1. on a long post ------------------------------------------------------------------------------------------------------------------------------- */
  say('example 1');
  await lands('author:Grok', OWN, own, TAILS.own, 0, { label: CARD, replay: realOn(OWN) });
  await filmUntil(deck, 'example 1: the real words have typed after the long post', `${typed(own.seq, 0)} === ${JSON.stringify(TAILS.own)}`);
  await run(deck, 0.7);
  deck.still('the real words on a long post');

  /* --- 2. on a short post ------------------------------------------------------------------------------------------------------------------------------- */
  say('example 2');
  await scroll(SHORT, 130, 0.7);
  await lands('author:Spritey', SHORT, short, TAILS.short, 0, { replay: realOn(SHORT) });
  await filmUntil(deck, 'example 2: the real words have typed after the short post', `${typed(short.seq, 0)} === ${JSON.stringify(TAILS.short)}`);
  await run(deck, 0.3);
  deck.still('the real words on a short post');

  /* --- 3. three chained --------------------------------------------------------------------------------------------------------------------------------- */
  say('example 3');
  await lands('wholesome', SHORT, short, TAILS.second, 0, { wait: 0.3 });
  await lands('roboto', SHORT, short, TAILS.third, 0, { wait: 0.3 });
  await filmUntil(deck, 'example 3: three tails are chained on the short post, in play order', `${typed(short.seq, 0)} === ${JSON.stringify(TAILS.short)} && ${typed(short.seq, 1)} === ${JSON.stringify(TAILS.second)} && ${typed(short.seq, 2)} === ${JSON.stringify(TAILS.third)}`);
  await run(deck, 0.8);
  deck.still('three chained');

  /* --- 4. the author erases their own -------------------------------------------------------------------------------------------------------------------- */
  say('the author erases');
  await filmUntil(deck, 'the last landing is over', `!(${LANDING})`);
  await scroll(OWN, OWN_TOP, 0.7);
  await filmUntil(deck, "the author's tail is whole on their post", `${typed(own.seq, 0)} === ${JSON.stringify(TAILS.own)}`);
  const at = await cam.evaluate(`(() => { const r = ${article(own.seq)}.querySelector('[data-kb-tail] [data-play]').getClientRects()[0]; return { x: r.left + Math.min(46, r.width / 2), y: r.top + r.height * 0.6 }; })()`);
  const path = glide({ x: 1290, y: 440 }, at, 0.7, { seed: 19 });
  for (let i = 1; i <= 0.7 * deck.fps; i++) { const p = path.at(i / deck.fps); await cam.move(p.x, p.y); await frame(deck); }
  await cam.press();
  await frame(deck);
  /* The camera's arrow steps aside while a button is down (for cards that draw a tool in the hand); here the hand is what holds, so it stays drawn. */
  await cam.evaluate(`void (document.getElementById('kb-hype-pointer').style.opacity = '1')`);
  await filmUntil(deck, 'the hold erases from the end', `((t) => t !== null && t.length < ${TAILS.own.length} && ${JSON.stringify(TAILS.own)}.startsWith(t))(${typed(own.seq, 0)})`, 2);
  await run(deck, 1.1);
  const LEFT = `(${typed(own.seq, 0)} ?? '').length`;
  for (const [i, to] of CUTS_TO.entries()) {
    const cut = await unfilmed(deck, (tick) => waitFor(deck, tick, `${LEFT} <= ${to}`, `${to} characters left under the hold`, 30));
    say(`cut ${cut.toFixed(1)} s of the hold`);
    if (i < CUTS_TO.length - 1) await run(deck, 0.9);
    const left = await cam.evaluate(LEFT);
    deck.assert(`the hold is part way through (${left} of ${TAILS.own.length} characters left)`, left > 0 && left <= to);
    if (i === 0) deck.still("the author's hold, part way through");
  }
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
