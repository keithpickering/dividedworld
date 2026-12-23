/**
 * Segment 16, Time Machine, with two players (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 6), on the first post of "How is your sex life?", by Johnny.
 *   1. Johnny's own screen, in `blue-steel` (the run sheet's look). A mess stands on his post: Chadluminum's Autocorrect tapes "flying car" over "princess", and Reply Guy's
 *      Whoops! lies over nearly all of the words, the tape with them. He scrubs until the ink is washed clean, for everyone, and peels the tape off for good. His post
 *      reads as he wrote it.
 *   2. A cut to Reply Guy's screen, in `hot-rod` (the sheet's look for `mess-back`), where the post is clean too. He plays Time Machine through the hand and the
 *      play form, which offers the post as first posted and each card's landing, and picks "When Whoops! landed". The rewind runs, and the ink is back.
 *   3. A cut back to Johnny's screen, where his post is a mess again too. He starts scrubbing over, and the correction he had peeled is back under the ink. (No splat
 *      leaves it bare: a Whoops! always covers the middle of a post, where the rewound "princess" is, so the hand has to show it.)
 *
 * The mess is played before the film, unfilmed, through the backend's own play path: the tape 27 hours before by the fake's clock and the ink 26, past the
 * `autocorrect.holdHours` (24) an author's tape is stuck on for.
 */
import { aimInk, INK_READ, INK_UNDER, INK_WORDS, inkEye, scrubInk } from '../ink.mjs';
import { endTake, gesture, landed, lookAs, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-a000-000000000015';
export const posts = [POST];

const AUTHOR = 'author:Johnny', CASTER = 'tweener', TAPER = 'wholesome';
export const stage = { view: 'thread:3', as: AUTHOR };

/** How long the card's label is in, seconds. */
const LABEL_HOLD = 3;
const F = 60, HOUR = 3_600_000;
const Q = (v) => JSON.stringify(v);
const INK = '#ff2bd6';
const PHRASE = 'princess', REPLACEMENT = 'flying car';
/** Where the post's top stands, px down the view, and where the pointer rests: empty room in the post under it. */
const TOP = 96, REST = { x: 1150, y: 560 };
/** How long the hand works the whole of the ink before it goes for the words, and the most it may take in all, seconds. */
const ALL_OVER = 2.5, MOST = 60;
/** The hand's energy from each second of the scrub on (ink.mjs, `scrubInk`): it warms up, goes at it, and tires. */
const ENERGY = [[0, 1.2], [1.2, 2], [3, 2.4], [9, 2], [14, 1.6]];
/** How fast the author pulls the tape, px a second: under `autocorrect.pace` (90), past which a hand gets ahead of the roll and tears it. */
const PULL = 82;

export async function take(deck) {
  const { cam } = deck;
  const ev = (e) => cam.evaluate(e);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  const main = `${post}.querySelector('.kb-act-main')`;
  const inks = `[...${post}.querySelectorAll('canvas.kb-whoops-ink')]`, strips = `[...${post}.querySelectorAll('.dw-ac-piece')]`;
  const HUD = `(document.querySelector('section[aria-label="Game HUD"]')?.textContent ?? '')`;
  const inHud = (name) => deck.check(`the HUD plays ${name}, with Aura`, `${HUD}.includes(${Q(name)}) && /[1-9]\\.\\d\\d/.test(${HUD})`);
  const until = async (label, expr, max = 3) => {
    for (let i = 0; i < max * F && !(await ev(expr)); i++) await deck.frame();
    await deck.check(label, expr);
  };
  const pct = (x) => `${(100 * x).toFixed(0)}%`;
  /** The mess stands: ink over most of the words, and one strip of tape that says the correction. The aimed splat leaves a word or two at the edges bare; with a
   * fifth of the words bare a viewer reads the post instead of seeing the mess. */
  const mess = async (where) => {
    const { words, of } = await ev(INK_UNDER);
    deck.assert(`${where}, ink covers the post's words (${pct(words)} of the ${of} words at least half under it)`, words > 0.8);
    await deck.check(`${where}, "${PHRASE}" is taped over with "${REPLACEMENT}"`, `${strips}.length === 1 && ${strips}[0].textContent.trim() === ${Q(REPLACEMENT)}`);
  };
  /** The share of the strip of tape that lies under ink, and that none of it does. */
  const INKED_TAPE = `(() => {
    const r = ${strips}[0].getBoundingClientRect();
    let n = 0, inked = 0;
    for (let x = r.left + 2; x < r.right; x += 6) for (let y = r.top + 2; y < r.bottom; y += 5) { n++; if (window.__deckInk.at(x, y, 40) >= 0) inked++; }
    return inked / n;
  })()`;
  const BARE_TAPE = `${INKED_TAPE} === 0`;
  /** Where the ink's box (the post's content area) and the words' block stand now, in the view's px. */
  const placed = async () => {
    const { box: area, rects } = await ev(INK_WORDS);
    const o = await ev(`(() => { const r = ${main}.getBoundingClientRect(); return { x: r.left + ${main}.clientLeft, y: r.top + ${main}.clientTop }; })()`);
    const x = Math.min(...rects.map((r) => r[0])), y = Math.min(...rects.map((r) => r[1]));
    return { box: { ...o, ...area }, words: { x: o.x + x, y: o.y + y, w: Math.max(...rects.map((r) => r[0] + r[2])) - x, h: Math.max(...rects.map((r) => r[1] + r[3])) - y } };
  };
  /** The post reads as it was written: no ink on any word, no ink left at all, and no tape. */
  const CLEAN = `${INK_READ} && ${inks}.length === 0 && ${strips}.length === 0`;

  /* --- the mess, before the film --------------------------------------------------------------------------------------------------------------------------- */
  await inkEye(deck, POST);
  const bare = await ev(INK_WORDS);
  const ago = async (hours, spec) => {
    await ev(`window.__kbDeck.fake.clock.advance(${-hours * HOUR})`);
    try { return await deck.play({ seq, thread, ...spec }); } finally { await ev(`window.__kbDeck.fake.clock.advance(${hours * HOUR})`); }
  };
  await ago(27, { seat: TAPER, card: 'autocorrect', config: { phrase: PHRASE, replacement: REPLACEMENT } });
  const foreseen = await aimInk(deck, bare.rects, bare.box);
  const splat = await ago(26, { seat: CASTER, card: 'whoops', config: { color: INK } });
  deck.assert(`the ink took the id foreseen (${foreseen})`, splat === foreseen);
  /* Drawn afresh, so both cards stand as cards that landed the day before. */
  await seatAs(deck, AUTHOR);
  await scrollToPost(deck, POST, TOP);
  await cam.move(REST.x, REST.y);

  /* --- 1. the author cleans his post ----------------------------------------------------------------------------------------------------------------------- */
  await deck.start();
  await gesture(deck);
  await inHud('Johnny');
  await mess('on the author\'s screen');
  await deck.run(1.4);
  deck.still('the author finds a mess on his post');

  const { box, words } = await placed();
  const start = { x: box.x + box.w * 0.62, y: box.y + box.h * 0.45 };
  await point(deck, start, 0.6, 24);
  const from = deck.t;
  /* The card calls a layer washed at `whoops.clean` (95%) of it, and fades the rest for everyone. */
  await scrubInk(deck, { box, words, start, until: `${inks}.every((c) => Number(getComputedStyle(c).opacity) < 1)`, energy: ENERGY, allOver: ALL_OVER, most: MOST, seed: 31 });
  deck.note.scrubSeconds = Number((deck.t - from).toFixed(2));
  await until('the author has scrubbed all of the ink off', `${inks}.length === 0`, 3);
  await deck.check('the scrub selected none of the words', 'getSelection().isCollapsed');
  await deck.check('the correction is still taped on', `${strips}.length === 1`);

  /* The tape: an end held still until it is picked (`autocorrect.pickMs`, 1 s), then pulled past the far end at an even pace with an easy start and stop. */
  const strip = await ev(`(() => { const r = ${strips}[0].querySelector('.dw-ac-hit').getBoundingClientRect(); return { left: r.left, right: r.right, y: r.top + r.height / 2 }; })()`);
  const grip = { x: strip.left + 6, y: strip.y };
  await point(deck, grip, 0.8, 26);
  /* The foam the scrub left on the words pops first, so the tape is seen to be peeled. */
  await deck.run(0.8);
  deck.still('the ink is gone and the tape is left');
  await cam.press();
  await deck.run(1.2);
  const to = { x: strip.right + 60, y: strip.y + 8 }, EASE = 0.3, reach = to.x - grip.x, seconds = reach / PULL + EASE;
  const travel = (t) => (t < EASE ? (PULL * t * t) / (2 * EASE) : t > seconds - EASE ? reach - (PULL * (seconds - t) ** 2) / (2 * EASE) : PULL * (t - EASE / 2));
  await deck.run(seconds, async (t) => {
    const u = travel(Math.min(seconds, t + 1 / F)) / reach;
    await cam.move(grip.x + u * reach, grip.y + u * (to.y - grip.y) + Math.sin(u * 9) * 1.5);
  });
  await cam.release();
  await point(deck, REST, 0.7, 30);
  await until('the author\'s post is clean: no ink, no tape, every word as he wrote it', CLEAN, 2);
  await deck.run(1.6);
  deck.still('the author\'s post is clean');

  /* --- 2. another player casts Time Machine ---------------------------------------------------------------------------------------------------------------- */
  await lookAs(deck, 'mess-back');
  await seatAs(deck, CASTER);
  await scrollToPost(deck, POST, TOP);
  await inHud('Reply Guy');
  await deck.check('before the cast the post is clean on another player\'s screen too', CLEAN);
  await deck.run(1.2);
  deck.still('another player\'s screen, before the cast');

  const MOMENT = `[...document.querySelectorAll('.kb-play-dialog label')].find((l) => l.textContent.startsWith('When Whoops! landed'))`;
  await playThroughForm(deck, {
    card: 'time-machine', key: POST,
    choose: async () => {
      await until('the form offers the post as first posted, and when each card landed', `['As first posted', 'When Autocorrect landed', 'When Whoops! landed'].every((s) => [...document.querySelectorAll('.kb-play-dialog label')].some((l) => l.textContent.startsWith(s)))`);
      /* Held to be read, then picked: the one choice there is, so none of it is cut. */
      await deck.run(1.2);
      deck.still('the form offers the moments');
      await point(deck, `${MOMENT}?.querySelector('.kb-glass-tab')`, 0.7, 3);
      await tap(deck);
      await deck.run(0.6);
      await deck.check('"When Whoops! landed" is picked', `Boolean(${MOMENT}?.querySelector('input').checked)`);
      deck.still('the moment is picked');
    },
  });
  /* `landed` is called at once: it waits for this play's hit, and takes a card already hit when it looks as an earlier landing's. */
  const labeledAt = await landed(deck, POST, { label: 'time-machine' });
  await point(deck, REST, 0.4, 7);
  await until('the rewind streaks across the post', `${post}.querySelector('[data-tm-streak]') !== null`, 2);
  await deck.run(0.3);
  deck.still('the rewind');
  const TAPED = `/PLAY/.test(${post}.querySelector('.dw-tm-layer .dw-tm-readout')?.textContent ?? '')`;
  await until('the tape plays', TAPED, 2);
  await mess('after the cast');
  /* The moment of the shot, held. The label goes during it, so it does not stand over both players' screens for the rest of the take. */
  let labeled = true;
  await deck.run(3.2, async () => { if (labeled && deck.t - labeledAt >= LABEL_HOLD) { labeled = false; await ev('window.__kbDeck.unlabel()'); } });
  deck.assert('the label has gone in the hold', !labeled);
  deck.still('the mess is back');

  /* --- 3. and on the author's screen ----------------------------------------------------------------------------------------------------------------------- */
  await lookAs(deck, 'clean-up');
  await seatAs(deck, AUTHOR);
  await scrollToPost(deck, POST, TOP);
  await inHud('Johnny');
  await deck.check('the tape plays on the author\'s screen too', TAPED);
  await mess('back on the author\'s screen');
  await deck.check('the ink hides the correction', `${INKED_TAPE} > 0.9`);
  await deck.run(2.4);
  deck.still('the author\'s post is a mess again');
  const again = await placed();
  const back = { x: again.words.x + again.words.w * 0.5, y: again.words.y + again.words.h + 30 };
  await point(deck, back, 0.7, 33);
  await scrubInk(deck, { box: again.box, words: again.words, start: back, until: BARE_TAPE, energy: [[0, 1.6], [2, 2]], allOver: 0.6, most: 20, seed: 41 });
  await until('under the ink the correction he had peeled is back', BARE_TAPE, 1);
  await point(deck, REST, 0.8, 34);
  /* The foam over the words pops, and the tape reads. */
  await deck.run(2.8);
  await deck.check('the correction still reads', `${BARE_TAPE} && ${strips}[0].textContent.trim() === ${Q(REPLACEMENT)}`);
  deck.still('the correction is back too');
  await endTake(deck, 1.2);
}
