/**
 * Segment 3, Autocorrect on `midnight` (the run sheet's `03-autocorrect`):
 *   1. The Front Door's own example. The thread "Look At My Wiggler Sprites" (its first five posts, words and corrections read from front-door.ts by
 *      tools/deck/front-door.mjs) is written on the fake before the film. Reply Guy, signed in, plays post #5's first correction through the hand and
 *      the play form; Chadluminum's two land live, one after another, and the finished line is held.
 *   2. A cut to the real thread "How is your sex life?", as Serious Deer (who casts nothing there). Johnny's post is held long enough to
 *      read, then the view scrolls down to Hotel Mario's answer. On it "busy" is corrected three deep by Reply Guy, Chadluminum and Human Josh, each tape
 *      covering the last and each longer than the one before, so the line makes room for it.
 *   3. Serious Deer peeks the top strip: drags it by one end, holds it up, lets it lay back.
 *   4. The author, Hotel Mario, peels the top strip off for good, and the correction under it reads. Autocorrect's tape is stuck on for the author for
 *      `autocorrect.holdHours` (24) after it lands, so all three plays are stamped 25 hours old by the fake's clock as they land (live, with their
 *      landings, and layered in the order played), and the hold has ended when the author takes the seat.
 */
import { frontDoorThread } from '../front-door.mjs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap, unfilmed, waitFor } from '../take.mjs';

/** Johnny's post, which sets the joke up, and Hotel Mario's under it, which the corrections are played on. */
const JOHNNY = '00000000-0000-4000-a000-000000000015', LISA = '00000000-0000-4000-a000-000000000016';
export const posts = [JOHNNY, LISA];
export const stage = { view: 'thread:3' };

/** The Front Door's post the film plays on, as `writePost` would register it: the fifth of its thread. */
const DEMO = 'front-door-5';
/** The sheet's picture at the address the camera answers: the bundled one is not drawn on the stage (Deck.board.stories.tsx, `SHEET`). */
const SHEET = 'https://dw.gripe/hype/wiggler-sheet.gif';
/** Who plays each of the Front Door's corrections here: both are the film's seats. */
const CASTER = { 'Reply Guy': 'tweener', Chadluminum: 'wholesome' };
/** The real post's three corrections of "busy", each longer than the last. */
const PHRASE = 'busy';
const STACK = [
  { seat: 'tweener', replacement: 'Faithful' },
  { seat: 'wholesome', replacement: 'Beautiful' },
  { seat: 'roboto', replacement: 'TRAMP!!! HOW COULD YOU LOVE HIM???' },
];
/** How long Johnny's words are held to be read, seconds. */
const HOLD_JOHNNY = 4;
/** How fast the author pulls the tape, px a second: under `autocorrect.pace` (90), past which a hand gets ahead of the roll and tears it. */
const PULL = 82;
/** Where the pointer rests between its parts: empty room in the post, under its words, clear of the HUD's buttons. */
const REST = { x: 1180, y: 350 };

const F = 60;
const Q = (v) => JSON.stringify(v);
/** How far the form's submit button is below what its scrolling box shows, px: what the kit's second hold scrolls. */
const SCROLL_NEEDED = `(() => { const b = document.querySelector('form.kb-play button[type="submit"]'); for (let e = b?.parentElement; e; e = e.parentElement) { const over = b.getBoundingClientRect().bottom - (e.getBoundingClientRect().bottom - 24); if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return Math.max(0, Math.round(over)); } return 0; })()`;

export async function take(deck) {
  const { cam } = deck;
  const post = (seq) => `document.getElementById('post-${seq}')`;
  const until = async (label, expr, max = 3) => {
    for (let i = 0; i < max * F && !(await cam.evaluate(expr)); i++) await deck.frame();
    await deck.check(label, expr);
  };
  const HUD = `(document.querySelector('section[aria-label="Game HUD"]')?.textContent ?? '')`;
  const inHud = async (name) => deck.check(`the HUD plays ${name}, with Aura`, `${HUD}.includes(${Q(name)}) && !${HUD}.includes('Make a character') && /[1-9]\\.\\d\\d/.test(${HUD})`);

  /* --- the Front Door's thread, written before the film ------------------------------------------------------------------------------------------ */
  const door = frontDoorThread();
  const five = door.posts.slice(0, 5).map((p) => ({ name: door.cast[p.by], body: p.body }));
  deck.assert('the Front Door\'s first post holds its sprite sheet', five[0].body.includes('[img][/img]'));
  five[0].body = five[0].body.replace('[img][/img]', `[img]${SHEET}[/img]`);
  const demo = door.posts[4];
  const [opening, ...landing] = demo.plays.filter((p) => p.card === 'autocorrect').map((p) => ({ by: door.cast[p.by], ...p.config }));
  deck.assert('the Front Door\'s fifth post carries three corrections, the first Reply Guy\'s', landing.length === 2 && opening.by === 'Reply Guy');
  const written = await cam.evaluate(`(() => {
    const d = window.__kbDeck, seed = d.fake.seed, now = d.fake.clock.now(), DAY = 86400000, MIN = 60000;
    const guy = d.seatOf('tweener');
    /* Reply Guy's first post, days before, in a thread of its own: the post in this one is no entrance. */
    seed.thread('general', guy.character, 'Hello.', 'Hello.', { at: now - 9 * DAY });
    const posts = ${Q(five)};
    const who = (name) => (name === 'Reply Guy' ? guy : d.seatOf('author:' + name)).character;
    const made = seed.thread('general', who(posts[0].name), ${Q(door.title)}, posts[0].body, { at: now - 50 * MIN });
    const ids = [made.act, ...posts.slice(1).map((p, i) => seed.post(made.thread, who(p.name), p.body, { at: now - (40 - 8 * i) * MIN }))];
    d.threads.push(made.thread);
    window.__deckWritten = { ${Q(DEMO)}: ids[4] };
    d.show('thread:' + made.thread);
    return { thread: made.thread };
  })()`);
  await seatAs(deck, 'tweener');
  const five5 = await postOf(deck, DEMO);
  await deck.check(`the thread is "${door.title}", post #5 Hotel Mario's and no entrance in it`,
    `document.querySelector('.kb-thread[data-kb-thread="${written.thread}"]') !== null && ${post(five5.seq)}.textContent.includes(${Q(demo.body)}) && ${post(five5.seq)}.closest('article').textContent.includes(${Q(door.cast[demo.by])}) && document.querySelector('[data-kb-debut]') === null`);
  await scrollToPost(deck, DEMO, 90);

  await deck.start();
  await gesture(deck);
  await inHud('Reply Guy');

  /* --- 1. the first correction, through the play form -------------------------------------------------------------------------------------------- */
  const field = (label) => `[...document.querySelectorAll('form.kb-play input')].find((i) => i.labels[0]?.textContent === ${Q(label)})`;
  let rnd = 7;
  const type = async (text) => {
    for (const ch of text) {
      cam.key(ch);
      rnd = (rnd * 31 + 17) % 101;
      await deck.run((3 + (rnd % 6)) / F);
    }
  };
  let formFrom = 0, scroll = null;
  await playThroughForm(deck, {
    card: 'autocorrect', key: DEMO,
    choose: async (d, hold) => {
      /* The kit films 0.3 s of the form before this. */
      formFrom = d.t - 0.3;
      await point(d, field('Phrase to cover'), 0.3, 21);
      await tap(d);
      await type(opening.phrase);
      await hold(async () => {
        await point(d, field('Cover it with'), 0.3, 22);
        await tap(d);
        await type(opening.replacement);
      });
      scroll = await d.cam.evaluate(SCROLL_NEEDED);
    },
  });
  deck.note.form = { seconds: Number((deck.t - formFrom).toFixed(2)), submitScrollPx: scroll };
  await landed(deck, DEMO, { label: 'autocorrect' });
  /* What the tape on a post says, in reading order. */
  const inks = (seq) => `[...${post(seq)}.querySelectorAll('.dw-ac-piece')].map((p) => ({ r: p.getBoundingClientRect(), says: p.textContent.trim() })).sort((a, b) => (Math.abs(a.r.top - b.r.top) > 12 ? a.r.top - b.r.top : a.r.left - b.r.left)).map((p) => p.says).join(' | ')`;
  await until(`one correction is taped: "${opening.phrase}" reads as "${opening.replacement}"`, `${inks(five5.seq)} === ${Q(opening.replacement)}`);
  await point(deck, REST, 0.5, 29);
  deck.still('the first correction');
  for (const c of landing) {
    await deck.play({ seat: CASTER[c.by], card: 'autocorrect', seq: five5.seq, thread: five5.thread, config: { phrase: c.phrase, replacement: c.replacement } });
    await landed(deck, DEMO);
    await deck.run(0.9);
  }
  const says = [opening, ...landing].map((c) => c.replacement);
  const line = [opening, ...landing].reduce((text, c) => text.replace(c.phrase, c.replacement), demo.body);
  await until(`the finished line is taped, left to right "${says.join('", "')}"`, `${inks(five5.seq)} === ${Q(says.join(' | '))}`);
  deck.note.finished = line;
  deck.assert(`the Front Door's own corrections make its line "…${line.slice(line.indexOf('Come'))}"`, line.endsWith('Come fight me like a Goomba and I\'ll show ya how to do the Mario.'));
  await deck.run(0.9);
  deck.still('the Front Door\'s finished line');

  /* --- 2. "busy", three deep, on the real post --------------------------------------------------------------------------------------------------- */
  /* Cut: the other thread, seen by Serious Deer, who casts nothing on it. */
  await unfilmed(deck, async (tick) => {
    await cam.evaluate(`(() => { window.__deckBefore = document.querySelector('article.kb-act'); window.__kbDeck.show('thread:3'); })()`);
    await waitFor(deck, tick, `((a) => a !== null && a !== window.__deckBefore)(document.querySelector('article.kb-act'))`, 'the other thread drawn', 8);
  });
  await seatAs(deck, 'accountant');
  const johnny = await postOf(deck, JOHNNY), lisa = await postOf(deck, LISA);
  await scrollToPost(deck, JOHNNY);
  await inHud('Serious Deer');
  /* Every line of a post's words is in the view: under the toolbar and above the HUD. */
  const reads = (seq) => `(() => {
    const words = ${post(seq)}.querySelector('.kb-bb'), hud = document.querySelector('section[aria-label="Game HUD"]').getBoundingClientRect().top;
    const range = document.createRange(); range.selectNodeContents(words);
    const lines = [...range.getClientRects()].filter((r) => r.width > 0);
    return lines.length > 0 && lines.every((r) => r.top > 48 && r.bottom < hud);
  })()`;
  await deck.check('Johnny\'s words are in the view', reads(johnny.seq));
  await deck.run(HOLD_JOHNNY);
  deck.still('Johnny asks');
  /* Down to the answer, eased, as a wheel would take it, until it stands mid-view with the foot of Johnny's post above it: a landing waits until 85% of
     the post's content area is clear of the toolbar and the HUD, which leaves no room for Johnny's words above. */
  const TOP_AT = 210, SCROLL = 1.1;
  const { scrolled, by } = await cam.evaluate(`({ scrolled: document.scrollingElement.scrollTop, by: ${post(lisa.seq)}.getBoundingClientRect().top - ${TOP_AT} })`);
  deck.assert('the answer is further down than Johnny\'s post', by > 0);
  await deck.run(SCROLL, async (t) => {
    const u = Math.min(1, (t + 1 / F) / SCROLL);
    await cam.evaluate(`document.scrollingElement.scrollTop = ${scrolled + by * u * u * (3 - 2 * u)}`);
  });
  await deck.check('Hotel Mario\'s answer is in the view', reads(lisa.seq));
  await deck.run(0.8);
  deck.still('the real post before');
  for (const [i, c] of STACK.entries()) {
    /* Stamped a day old by the fake's clock (it lands live all the same), so that the author's hold on it has ended when they come to peel it. */
    await cam.evaluate('window.__kbDeck.fake.clock.advance(-25 * 3600e3)');
    await deck.play({ seat: c.seat, card: 'autocorrect', seq: lisa.seq, thread: lisa.thread, config: { phrase: PHRASE, replacement: c.replacement } });
    await cam.evaluate('window.__kbDeck.fake.clock.advance(25 * 3600e3)');
    await landed(deck, LISA);
    await until(`correction ${i + 1} of "${PHRASE}" lies on top and reads "${c.replacement}"`,
      `${post(lisa.seq)}.querySelectorAll('[data-kb-ac-anchor]').length === ${i + 1} && ${post(lisa.seq)}.querySelector('[data-kb-ac-anchor]').getAttribute('aria-label').includes(${Q(c.replacement)})`);
    await deck.run(i < STACK.length - 1 ? 0.7 : 1.1);
  }
  /* The strip on top, the last one played. */
  const TOPPIECE = `[...${post(lisa.seq)}.querySelectorAll('.dw-ac-piece')].reduce((t, x) => (Number(getComputedStyle(x).zIndex) > Number(getComputedStyle(t).zIndex) ? x : t))`;
  /* The stack reads as one correction: wherever a lower strip lies (inset past its tilt), the strip on top is the last one played. */
  const TOP = STACK.at(-1).replacement;
  const covered = `(() => {
    const p = ${post(lisa.seq)}; const pieces = [...p.querySelectorAll('.dw-ac-piece')];
    const top = ${TOPPIECE};
    const key = top.getAttribute('data-kb-ac-piece'); let seen = 0;
    for (const lo of pieces.filter((x) => x.getAttribute('data-kb-ac-piece') !== key)) {
      const r = lo.getBoundingClientRect();
      for (let fx = 0; fx <= 1; fx += 0.1) for (const fy of [0.3, 0.5, 0.7]) {
        const x = r.left + 4 + (r.width - 8) * fx, y = r.top + r.height * fy;
        const hit = document.elementsFromPoint(x, y).map((e) => e.closest('.dw-ac-piece')).find(Boolean);
        if (hit?.getAttribute('data-kb-ac-piece') !== key) return false;
        seen++;
      }
    }
    return seen > 0 && top.textContent.trim() === ${Q(TOP)};
  })()`;
  deck.note.stack = await cam.evaluate(`(() => [...${post(lisa.seq)}.querySelectorAll('.dw-ac-piece')].map((x) => { const r = x.getBoundingClientRect(); return { key: x.getAttribute('data-kb-ac-piece'), z: getComputedStyle(x).zIndex, says: x.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; }))()`);
  await deck.check(`the stack reads as its top correction's words alone: "${TOP}"`, covered);
  deck.still('three corrections stacked');

  /* --- 3. a reader peeks the strip --------------------------------------------------------------------------------------------------------------- */
  /* The grip of the top strip: its left end, where the words of the tape under it begin. */
  const grip = `(() => { const r = (${TOPPIECE}).querySelector('.dw-ac-hit').getBoundingClientRect(); return { left: r.left, right: r.right, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`;
  const first = await cam.evaluate(grip);
  deck.note.strip = first;
  await point(deck, { x: first.left + 7, y: first.y }, 0.7, 23);
  await cam.press();
  await deck.run(0.1);
  await point(deck, { x: first.left + first.w * 0.65, y: first.y - first.h * 1.1 }, 0.9, 24);
  const lifted = `${post(lisa.seq)}.querySelector('.dw-ac-flap') !== null`;
  await until('the reader lifts the strip and what is under it shows', lifted, 1);
  await deck.run(0.8);
  deck.still('a reader peeks the strip');
  await point(deck, { x: first.left + 10, y: first.y }, 0.6, 25);
  await cam.release();
  await deck.run(0.6);
  await until('the strip the reader let go has laid back down', `${post(lisa.seq)}.querySelector('.dw-ac-flap') === null`, 1);

  /* --- 4. the author peels it -------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, 'author:Hotel Mario');
  /* A change of seat must leave one tree of the thread on the page. */
  await deck.check('the post is on the page once', `document.querySelectorAll('#post-${lisa.seq}').length === 1`);
  await scrollToPost(deck, LISA, TOP_AT);
  await inHud('Hotel Mario');
  await deck.run(0.4);
  await until('the author\'s strips are unstuck after the hold', `[...${post(lisa.seq)}.querySelectorAll('[data-kb-ac-anchor]')].length === 3 && [...${post(lisa.seq)}.querySelectorAll('[data-kb-ac-anchor]')].every((a) => !a.getAttribute('aria-label').includes('Stuck on'))`);
  const end = await cam.evaluate(grip);
  const from = { x: end.left + 6, y: end.y };
  await point(deck, from, 0.7, 26);
  await cam.press();
  /* Held still: the corner lifts, and at `pickMs` (1 s) the end is picked. */
  await deck.run(0.6);
  await deck.check('the author holds an end still and its corner lifts', `${post(lisa.seq)}.querySelector('.dw-ac-fold') !== null`);
  deck.still('the corner lifting');
  await deck.run(0.6);
  /* The slow pull, past the strip's far end: an even pace with an easy start and stop, since a hand's quick middle would run ahead of the roll and tear the tape. */
  const to = { x: end.right + 60, y: end.y + 8 };
  const EASE = 0.3, reach = to.x - from.x, seconds = reach / PULL + EASE;
  const travel = (t) => (t < EASE ? (PULL * t * t) / (2 * EASE) : t > seconds - EASE ? reach - (PULL * (seconds - t) ** 2) / (2 * EASE) : PULL * (t - EASE / 2));
  await deck.run(seconds, async (t) => {
    const at = travel(Math.min(seconds, t + 1 / F)) / reach;
    await cam.move(from.x + at * reach, from.y + at * (to.y - from.y) + Math.sin(at * 9) * 1.5);
  });
  await cam.release();
  await point(deck, REST, 0.5, 30);
  /* A strip peeled for good leaves the page: the correction under it is on top, and one strip fewer is taped. */
  const UNDER = STACK.at(-2).replacement;
  await deck.check(`the top strip is peeled off for good and "${UNDER}" reads there`, `(() => { const p = ${post(lisa.seq)}; const top = ${TOPPIECE}; return p.querySelectorAll('.dw-ac-piece').length === ${STACK.length - 1} && top.textContent.trim() === ${Q(UNDER)} && [...p.querySelectorAll('[aria-live], [role=status]')].some((e) => e.textContent.includes('Peeled. Under it:')); })()`);
  deck.still('the author has peeled one');
  await endTake(deck, 1.2);
}
