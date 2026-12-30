/**
 * What the deck's segment takes share (docs/plans/2026-12-21-effects-deck-plan.md, Tasks 11 to 15): each function takes the shooter's `deck`
 * (tools/deck/shoot.mjs, "THE CONTRACT with a segment module") and does one part of the order of a take on the stage's page.
 *
 *   postOf(deck, key)                       a post of the run sheet (a snapshot Act id, or a key `writePost` registered) as `{ id, seq, thread }`
 *   writePost(deck, { seat, key, body })    writes a post live, as the seat's character, and registers it under `key`
 *   seatAs(deck, key | null)                changes the seat (a DECK_CAST key or `author:<name>`) in place, as a cut: nothing of the redraw is filmed
 *   lookAs(deck, example)                   puts that example's look (the run sheet's `looks`, else the entry's own) on the page, as a cut
 *   scrollToPost(deck, key, top)            brings the post's top `top` px down the view
 *   landed(deck, key, { label, max })       films until the landing on the post hits
 *   gesture(deck)                           the reader's first gesture, without which the page's sound is locked and a landing's sting is not scored
 *   endTake(deck, seconds)                  takes the label out and films the take's foot
 *   playThroughForm(deck, { card, key, choose })   the seat's play through the hand and the play form; returns `formAt`, when the form is first on film
 *   floodLanded(deck, key, { label, still })        a landing that floods the post: hit, label, the beat's still, and the film until it is over
 *   spraysHeard(deck, score, drawings)     in a take's `after`: the can sounds once with each drawing `sprayed` filmed (`startsOf`, a file's starts in the score)
 *   sprayed(deck, seq, { each, max, mid })          films a drawing being sprayed on the post's wall, from its start until it is on
 *   waitFor(deck, tick, expr, label, max)           ticks (filmed or not) until the page answers
 *   ARTICLE(seq), middleOf(deck, seq, selector)     a post's article in the page, and the middle of something in it
 *
 * and beside them `point` and `tap` (the pointer's hand-like moves, for a form's choices) and `unfilmed` (a stretch of the page's time that is cut
 * out of the film). Every pointer move is `glide` (tools/hype/pointer.mjs).
 *
 * THE CUT. A stretch is cut out of the film by asking the camera for frames as a filmed one is asked for and throwing the picture away: the page's time
 * moves and the film's does not. (A frame asked for without its picture, `cam.frame(false)`, was seen never to be answered once the hand was pressed
 * open under the film's clock.) The score is kept on the page's time (tools/deck/score.mjs), so after a cut its earlier events are moved later by the cut's length
 * (`retime`), and the sound of every later frame still lands on that frame.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { glide } from '../hype/pointer.mjs';

const FPS = 60;
/** The least the take's foot holds after the label starts out: label.css's out ends at 0.39 s (the back slab's 150 ms delay and 240 ms wipe), and the plan
 * wants the label gone at least 0.5 s before the last frame, so 0.9 s. */
const FOOT = 0.9;

/**
 * Moves a score's past later by the `h1 - h0` seconds of page time that were not filmed (from `h0` to `h1`), so that each sound keeps its place in the
 * film: an event of before the cut moves by the whole cut, with its times; one made during it is moved to the cut's end, its times keeping their
 * distance from it. A score whose film has not started (`zero` 0) is left alone. It runs in the page (its source is embedded), so it uses nothing
 * outside itself.
 * @param {{ zero: number, events: { t: number, op: string, args: any[] }[] }} score @param {number} h0 @param {number} h1
 */
export function retime(score, h0, h1) {
  if (!score.zero) return;
  const h = h1 - h0;
  /* Where a param call's time stands in its args (`[name, method, ...values]`), as score-plan.mjs reads it. */
  const AT = { setValueAtTime: 3, linearRampToValueAtTime: 3, exponentialRampToValueAtTime: 3, setTargetAtTime: 3, cancelScheduledValues: 2 };
  for (const e of score.events) {
    if (e.t >= h1) continue;
    const by = e.t < h0 ? h : h1 - e.t;
    const at = e.op === 'start' || e.op === 'stop' ? 0 : e.op === 'param' ? AT[e.args[1]] : undefined;
    if (at !== undefined && typeof e.args[at] === 'number') e.args[at] += by;
    e.t += by;
  }
  score.zero += h;
}

const seqSelector = (seq) => JSON.stringify(`post-${seq}`);
const say = (s) => JSON.stringify(s);

/**
 * Runs `fn(tick)` with the film held: each `tick()` moves the page's time one frame and draws nothing into the film. The score is retimed
 * afterward. Before `deck.start()` there is no film to hold, and `tick` only moves the page.
 * @param {any} deck @param {(tick: () => Promise<void>) => Promise<void>} fn @returns {Promise<number>} the seconds of page time cut
 */
export async function unfilmed(deck, fn) {
  const { cam } = deck;
  const h0 = await cam.evaluate('performance.now() / 1000');
  try {
    await fn(async () => { await cam.frame(true); });
  } finally {
    await cam.evaluate(`(() => { const s = window.__deckScore?.(); if (s) (${retime})(s, ${h0}, performance.now() / 1000); })()`);
  }
  return (await cam.evaluate('performance.now() / 1000')) - h0;
}

/** Ticks (filmed or not) until `expr` is truthy in the page; returns its value, or throws `label` after `max` seconds. */
export async function waitFor(deck, tick, expr, label, max = 4) {
  for (let i = 0; ; i++) {
    const v = await deck.cam.evaluate(expr);
    if (v) return v;
    if (i >= max * FPS) throw new Error(`the page never came to: ${label} (waited ${max} s)`);
    await tick();
  }
}

/** `window.__deckWritten` (a key `writePost` registered) or the snapshot's id, then the fake's Act and its thread. */
const POST_OF = (key) => `(async () => {
  const d = window.__kbDeck;
  const id = window.__deckWritten?.[${say(key)}] ?? d.ids.acts[${say(key)}];
  if (!id) return null;
  for (let thread = 0; thread < d.threads.length; thread++) {
    const hit = (await d.fake.acts(d.threads[thread], 1, 100000)).find((a) => a.id === id);
    if (hit) return { id, seq: hit.seq, thread };
  }
  return null;
})()`;

/** The post a run-sheet key names, as `{ id, seq, thread }`; throws naming a key that names none. */
export async function postOf(deck, key) {
  const post = await deck.cam.evaluate(POST_OF(key));
  if (!post) throw new Error(`there is no post "${key}": a key is a snapshot Act id, or one writePost registered`);
  return post;
}

/**
 * Writes a post live on thread `thread` as the seat's character, through the fake's own post path signed in as the seat's account (and signed back at
 * once), registers it under `key` (so `postOf` finds it) and returns `{ id, seq, thread }`. All of it is cut from the film: a thread shows a live post
 * at once only to a reader at its foot (otherwise it waits behind the "new posts" bar), so the thread's end is brought into view, the post is written and
 * drawn, and the scroll is put back where it was. Not the document's foot: that can lie so far under the thread's end that the end is above the view, and the
 * thread's own watch of it reaches only downward. Throws naming the key when the post never appears on the thread shown.
 * @param {any} deck @param {{ seat: string, key: string, body: string, thread?: number }} spec
 * @returns {Promise<{ id: string, seq: number, thread: number }>}
 */
export async function writePost(deck, { seat, key, body, thread = 0 }) {
  /** @type {{ id: string, seq: number, thread: number }} */
  let written = { id: '', seq: 0, thread };
  await unfilmed(deck, async (tick) => {
    const was = await deck.cam.evaluate(`(() => {
      const y = document.scrollingElement.scrollTop, end = document.querySelector('.kb-thread-end');
      if (end) document.scrollingElement.scrollTop += end.getBoundingClientRect().top - (innerHeight - 40);
      return y;
    })()`);
    for (let i = 0; i < 0.5 * FPS; i++) await tick();
    written = await deck.cam.evaluate(`(async () => {
      const d = window.__kbDeck, fake = d.fake;
      const s = d.seatOf(${say(seat)});
      window.__deckWritten ??= {};
      if (window.__deckWritten[${say(key)}] || d.ids.acts[${say(key)}]) throw new Error('the post key ' + ${say(key)} + ' is taken');
      fake.signInAs(s.account);
      let done;
      try { done = await fake.post(d.threads[${thread}], s.character, ${say(body)}, null); }
      finally { d.signBack(); }
      if (!done.ok) throw new Error(${say(seat)} + "'s post was refused: " + done.error);
      window.__deckWritten[${say(key)}] = done.value.id;
      return { id: done.value.id, seq: done.value.seq, thread: ${thread} };
    })()`);
    /* A thread that is not the one shown never draws it: it is read with the thread when that is shown. */
    for (let i = 0; i < 2 * FPS && !(await deck.cam.evaluate(`document.getElementById(${seqSelector(written.seq)}) !== null`)); i++) await tick();
    if (await deck.cam.evaluate(`document.getElementById(${seqSelector(written.seq)}) === null && document.querySelector('.kb-thread[data-kb-thread="' + window.__kbDeck.threads[${thread}] + '"]') !== null`)) {
      throw new Error(`the post "${key}" (post ${written.seq}) was written and never drawn on the thread shown: it may wait behind the "new posts" bar`);
    }
    /* A seat's first post has its debut band just before it, which plays only once its whole pane has been in view. With the thread's end in view its
       top can be above the view, and it would wait unrevealed and be filmed blank, so its pane is brought into view until it has played and rests. */
    const BAND = `(() => {
      const before = document.getElementById(${seqSelector(written.seq)})?.previousElementSibling;
      const band = before && (before.matches('.kb-glass') ? before : before.querySelector('.kb-glass'));
      const phase = band?.getAttribute('data-kb-phase');
      if (phase !== 'waiting' && phase !== 'play') return false;
      const r = band.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) document.scrollingElement.scrollTop += r.top - 40;
      return true;
    })()`;
    for (let i = 0; i < 8 * FPS && (await deck.cam.evaluate(BAND)); i++) await tick();
    for (let i = 0; i < 0.5 * FPS; i++) await tick();
    await deck.cam.evaluate(`(() => { document.scrollingElement.scrollTop = ${was}; })()`);
  });
  return written;
}

/** Every post's picture loaded, those drawn since the stage opened included. */
const PICTURES = `(() => { const all = [...document.querySelectorAll('img.kb-bb-img')]; for (const i of all) i.loading = 'eager'; return all.every((i) => i.complete && i.naturalWidth > 0); })()`;

/**
 * Changes the seat in place (a DECK_CAST key or `author:<name>`, or null for the reader), as a cut: the sign-in, the redraw and the screen's entrance happen with the film
 * held. Returns once the HUD shows the new seat and the thread is drawn. The page is drawn afresh at its top: scroll after it.
 * @param {any} deck @param {string | null} key
 */
export async function seatAs(deck, key) {
  await unfilmed(deck, async (tick) => {
    await deck.cam.evaluate(`(() => {
      const state = (window.__deckSeating = { done: false, error: null, before: document.querySelector('article.kb-act') });
      window.__kbDeck.seatAs(${say(key)}).then(() => { state.done = true; }, (e) => { state.error = String(e?.message ?? e); });
    })()`);
    await waitFor(deck, tick, 'window.__deckSeating.done || window.__deckSeating.error', `the seat changed to ${key}`, 8);
    const error = await deck.cam.evaluate('window.__deckSeating.error');
    if (error) throw new Error(error);
    /* The seat's own character by name, not the account's first: an author's account holds every author. */
    const name = await deck.cam.evaluate(`(async () => {
      const d = window.__kbDeck;
      if (d.seat === null) return 'Make a character';
      const own = d.seatOf(d.seat).character;
      return (await d.fake.myCharacters()).find((c) => c.id === own)?.name;
    })()`);
    /* The HUD's plate names the character it plays; where it has none (a phone's), and for the reader, the HUD's words are read. */
    const named = `((h) => h !== null && (h.querySelector('.kb-hud-name') ? h.querySelector('.kb-hud-name').textContent === ${say(name)} : (h.textContent ?? '').includes(${say(name)})))(document.querySelector('section[aria-label="Game HUD"]'))`;
    await waitFor(deck, tick, `${named} && document.querySelector('article.kb-act') !== null && document.querySelector('article.kb-act') !== window.__deckSeating.before`, `the HUD naming "${name}" over the thread drawn again`, 8);
    await waitFor(deck, tick, PICTURES, "the posts' pictures loaded", 8);
    /* The redrawn screen's entrance and the HUD's own motion are over before the film goes on. */
    for (let i = 0; i < 1.5 * FPS; i++) await tick();
  });
}

/**
 * Puts the look of one of the entry's examples on the page (the run sheet's `looks`; where it names none for that example, the entry's own `look`
 * and `mode`), as a cut. Returns once the theme's sheet is loaded and on the page. An example the entry does not hold is refused.
 * @param {any} deck @param {string} example
 */
export async function lookAs(deck, example) {
  const { entry } = deck;
  if (!entry?.examples?.includes(example)) throw new Error(`${deck.id} holds no example "${example}": its examples are ${entry?.examples?.join(', ') || 'none'}`);
  const { look, mode } = entry.looks?.[example] ?? entry;
  await unfilmed(deck, async (tick) => {
    await deck.cam.evaluate(`(() => {
      const state = (window.__deckLooking = { done: false, error: null });
      window.__kbDeck.look(${say(look)}${mode ? `, ${say(mode)}` : ''}).then(() => { state.done = true; }, (e) => { state.error = String(e?.message ?? e); });
    })()`);
    await waitFor(deck, tick, 'window.__deckLooking.done || window.__deckLooking.error', `the look ${look} asked for`, 8);
    const error = await deck.cam.evaluate('window.__deckLooking.error');
    if (error) throw new Error(error);
    /* The page marks the theme once its sheet is in, or at once for a page's first theme: the sheet is in when the link's own is the one asked for. */
    await waitFor(deck, tick, `((l) => document.documentElement.getAttribute('data-kb-theme') === ${say(look)}${mode ? ` && document.documentElement.getAttribute('data-kb-mode') === ${say(mode)}` : ''} && l !== null && l.sheet !== null && l.sheet.href === l.href)(document.querySelector('link#kb-theme'))`, `the sheet of the look ${look} on the page`, 8);
    for (let i = 0; i < 0.5 * FPS; i++) await tick();
  });
}

/**
 * The reader's gesture, as trusted input: until the page has had one its sound is locked and whatever it plays is dropped (engine/ui/audio/mixer.ts),
 * so a take whose first sound comes before any press or key would render a silent WAV. A take calls this right after `deck.start()`; `scrollToPost`
 * (and so `playThroughForm`) and `landed` make one too. It is a keydown of the empty key, so it types nothing into a focused field, moves and closes
 * nothing, and ends no landing (a key inside the post would).
 */
export async function gesture(deck) {
  deck.cam.key('');
  await deck.cam.evaluate('void 0');
}

/** Brings the post's top `top` px down the view, at once (the page is scrolled by its scrolling element: `scrollTo` never answers under the camera's frozen time). */
export async function scrollToPost(deck, key, top = 90) {
  const { seq } = await postOf(deck, key);
  await gesture(deck);
  const there = `document.getElementById(${seqSelector(seq)}) !== null`;
  if (!(await deck.cam.evaluate(there))) await unfilmed(deck, async (tick) => { await waitFor(deck, tick, there, `post ${seq} drawn`); });
  await deck.cam.evaluate(`(() => { document.scrollingElement.scrollTop += document.getElementById(${seqSelector(seq)}).getBoundingClientRect().top - ${top}; })()`);
}

/**
 * What the landing on post `seq` shows now: whether a thrown card is on its row, and whether that throw has run to its end, which is the hit
 * (engine/ui/cards/Landing.tsx: the card's first animation is the throw, ending at the beats' `hitAt`).
 *
 * A card already hit on the `first` look is an earlier landing's, still falling, and is never counted. It is known by its animations and not its element,
 * which a next run may draw on again: each animation seen beside a known one is known too, since the browser drops a finished throw that the fall replaced.
 */
const LANDING = (seq, first) => `(() => {
  const post = document.getElementById(${seqSelector(seq)});
  const card = post?.querySelector('.kb-landing-card');
  if (!card) return { card: false, hit: false };
  const runs = card.getAnimations();
  const thrown = runs[0];
  if (!thrown) return { card: true, hit: false };
  const { delay, duration } = thrown.effect.getComputedTiming();
  const earlier = (window.__deckEarlier ??= new WeakSet());
  if (runs.some((a) => earlier.has(a)) || (${first} && thrown.currentTime >= delay + duration - 1)) {
    for (const a of runs) earlier.add(a);
    return { card: true, hit: false, earlier: true };
  }
  return { card: true, hit: thrown.currentTime >= delay + duration - 1, at: thrown.currentTime, of: delay + duration };
})()`;

const LABEL_IN = `document.querySelector('.kb-deck-label[data-phase="in"]') !== null`;

/**
 * Films until a landing on the post reaches its hit, at most `max` s; returns `deck.t` there. Call it right after the play: a card already hit when it is
 * called is an earlier landing's and is waited past. With `label` (a card key) and no label in, the label
 * goes in there and a frame or so more is filmed until it is on the page. `each` is awaited on every frame before the hit. Throws naming what it saw when no hit comes.
 * @param {any} deck @param {string} key @param {{ label?: string, max?: number, each?: () => Promise<void> }} [options]
 */
export async function landed(deck, key, { label, max = 4, each } = {}) {
  const { seq } = await postOf(deck, key);
  await gesture(deck);
  let saw = null, thrown = false, state = await deck.cam.evaluate(LANDING(seq, true));
  for (let i = 0; !state.hit; i++) {
    saw = state;
    thrown ||= state.card;
    if (i >= max * FPS) throw new Error(`no landing hit post "${key}" (post ${seq}) in ${max} s: ${thrown ? `a card was thrown and last seen ${JSON.stringify(saw)}` : 'no card was thrown at it (a landing waits until its post is framed: scroll to it first, with scrollToPost)'}`);
    if (each) await each();
    await deck.frame();
    state = await deck.cam.evaluate(LANDING(seq, false));
  }
  const hit = deck.t;
  if (label !== undefined && !(await deck.cam.evaluate(LABEL_IN))) {
    await deck.cam.evaluate(`window.__kbDeck.label(${say(label)})`);
    /* The page draws the label with its next frame: under the film's clock its tasks wait for one. */
    await waitFor(deck, () => deck.frame(), LABEL_IN, `the label of ${label} on the page`, 1);
  }
  return hit;
}

/** The can's own file, which the score names by its bytes' hash (tools/deck/score.mjs). */
const SPRAY = new URL('../../instances/divided-world/ui/sounds/graffiti-spray.mp3', import.meta.url);

/**
 * When a sound file starts in a rendered score, in seconds of the film: a decoded file is told from every other by its bytes. For a take's `after`.
 * @param {{ zero: number, events: { t: number, op: string, node?: any, args: any[] }[], buffers: Record<string, { sha256?: string }> }} score @param {URL} [file]
 */
export function startsOf(score, file = SPRAY) {
  const sha = createHash('sha256').update(readFileSync(file)).digest('hex');
  const sources = new Set(score.events.filter((e) => e.op === 'set' && e.args[0] === 'buffer' && score.buffers[e.args[1]]?.sha256 === sha).map((e) => e.node));
  return score.events.filter((e) => e.op === 'start' && sources.has(e.node)).map((e) => e.args[0] - score.zero);
}

/**
 * Asserts, once the score is rendered, that the can sounds once with each drawing `sprayed` filmed, and at no other time. `from` is read after the frame
 * the drawing was first seen on, so its sound starts up to two frames before it.
 * @param {any} deck @param {any} score @param {{ from: number }[]} drawings
 */
export function spraysHeard(deck, score, drawings) {
  const starts = startsOf(score);
  deck.assert(`the can sounds once for each drawing and at no other time (${starts.length} for ${drawings.length})`, starts.length === drawings.length);
  for (const { from } of drawings) {
    const at = starts.filter((t) => t >= from - 2 / FPS - 0.001 && t <= from + 1 / FPS + 0.001);
    deck.assert(`the can's sound starts once with the drawing at ${from.toFixed(2)} s (starts at ${starts.map((t) => t.toFixed(2)).join(', ') || 'none'})`, at.length === 1);
  }
}

/**
 * Films a drawing going on by itself on post `seq`'s wall (instances/divided-world/cards/graffiti/useSpray.tsx): until one has begun, the post
 * holding `data-kb-spraying` and the can on the page, at most half a second, then until the mark has gone, at most `max` s. Both are asserted. The
 * game times the drawing itself; this only films it. `each` is awaited before every frame. With `mid`, a still of that name is kept about half way
 * through a drawing, the can on it. Returns `{ from, to }`: `deck.t` where the mark was first seen and where it was first seen gone.
 * @param {any} deck @param {number} seq @param {{ each?: () => Promise<void>, max?: number, mid?: string }} [options]
 */
export async function sprayed(deck, seq, { each, max = 3.5, mid } = {}) {
  const ON = `${ARTICLE(seq)}.querySelector('[data-kb-spraying]') !== null`;
  const CAN = `${ARTICLE(seq)}.querySelector('[data-kb-spray-can]') !== null`;
  const frame = async () => { if (each) await each(); await deck.frame(); };
  let from = null, began = false;
  /* The can is drawn in a band of its own, which can be a frame behind the mark. */
  for (let i = 0; ; i++) {
    const on = await deck.cam.evaluate(ON);
    if (on) from ??= deck.t;
    began = on && (await deck.cam.evaluate(CAN));
    if (began || i >= 0.5 * FPS) break;
    await frame();
  }
  deck.assert(`a drawing began to be sprayed on post ${seq}, the can with it`, began);
  let on = true, stilled = false;
  for (let i = 0; on && i < max * FPS; i++) {
    await frame();
    on = await deck.cam.evaluate(ON);
    /* Half of the 0.8 s a drawing takes (cards/graffiti/arrival.ts). */
    if (mid && on && !stilled && deck.t - from > 0.39) { deck.still(mid); stilled = true; }
  }
  deck.assert(`the drawing on post ${seq} is on (sprayed from ${from.toFixed(2)} to ${deck.t.toFixed(2)} s)`, !on);
  return { from, to: deck.t };
}

/** Takes the label out where one is in, then films `seconds` (at least 0.5 s, so the label is gone before the last frame). */
export async function endTake(deck, seconds) {
  if (!(seconds >= FOOT)) throw new Error(`endTake films at least ${FOOT} s, so the label is gone before the last frame: it was asked for ${seconds}`);
  if (await deck.cam.evaluate(LABEL_IN)) await deck.cam.evaluate('window.__kbDeck.unlabel()');
  await deck.run(seconds);
}

/** Where the drawn pointer is (camera.mjs's `drawPointer` moves it with the real one), or near the middle of the view before its first move. */
export const pointerAt = (deck) => deck.cam.evaluate(`(() => {
  const m = /translate\\((-?[\\d.]+)px,\\s*(-?[\\d.]+)px\\)/.exec(document.getElementById('kb-hype-pointer')?.style.transform ?? '');
  const x = m ? Number(m[1]) : -1, y = m ? Number(m[2]) : -1;
  return x >= 0 && y >= 0 ? { x, y } : { x: innerWidth * 0.52, y: innerHeight * 0.5 };
})()`);

/**
 * A point of the element `find` (a JS expression) gives where it is the one on top, nearest its upper middle (cards in the open hand overlap), or
 * null while no part of it shows.
 */
const SPOT = (find) => `(() => {
  const e = ${find};
  if (!e) return null;
  const r = e.getBoundingClientRect();
  let best = null;
  for (let fy = 0.1; fy < 0.95; fy += 0.08) for (let fx = 0.1; fx < 0.95; fx += 0.08) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    const top = document.elementFromPoint(x, y);
    if (!top || !(e === top || e.contains(top))) continue;
    const d = Math.hypot(fx - 0.5, fy - 0.45);
    if (!best || d < best.d) best = { x, y, d };
  }
  return best;
})()`;

/**
 * Glides the pointer, filmed, to the element `find` (a JS expression in the page) gives, or to a point `{ x, y }`. Throws when the element never shows.
 * @param {any} deck @param {string | { x: number, y: number }} to @param {number} [seconds] @param {number} [seed]
 */
export async function point(deck, to, seconds = 0.5, seed = 3) {
  const aim = typeof to === 'string' ? await waitFor(deck, () => deck.frame(), SPOT(to), `${to} in view`) : to;
  const path = glide(await pointerAt(deck), aim, seconds, { seed });
  await deck.run(seconds, async (t) => { const p = path.at(t + 1 / FPS); await deck.cam.move(p.x, p.y); });
}

/** A press and release where the pointer is, filmed. */
export async function tap(deck) {
  await deck.cam.press();
  await deck.run(4 / FPS);
  await deck.cam.release();
  await deck.run(4 / FPS);
}

/** The play form's submit button: "Play as …", "Set face down …". */
const SUBMIT = `document.querySelector('form.kb-play button[type="submit"]')`;

/** How many cards the HUD's hand button counts. */
const HELD = `Number(/\\d+/.exec(document.querySelector('.kb-hud-hand')?.textContent ?? '')?.[0] ?? 0)`;

/**
 * Gives the current seat a copy of `card` and a wallet that covers it, where it has no copy. The HUD reads the player's rows as the account signs in and
 * hears nothing of a grant, so after one the seat is signed out and in again, under a cut.
 */
async function holdCard(deck, card) {
  const granted = await deck.cam.evaluate(`(async () => {
    const d = window.__kbDeck, fake = d.fake;
    if (d.seat === null) throw new Error('playThroughForm plays as a seat: call seatAs first');
    const { account } = d.seatOf(d.seat);
    fake.seed.wallet(account, 500);
    const hand = await fake.myCards();
    if (hand.some((h) => h.card === ${say(card)} && h.held > 0)) return false;
    fake.seed.cards(account, { ...Object.fromEntries(hand.map((h) => [h.card, h.held])), [${say(card)}]: 1 });
    return true;
  })()`);
  if (!granted) return;
  await unfilmed(deck, async (tick) => {
    await deck.cam.evaluate(`window.__kbDeck.fake.signInAs(window.__kbDeck.reader)`);
    for (let i = 0; i < 0.5 * FPS; i++) await tick();
    await deck.cam.evaluate(`window.__kbDeck.signBack()`);
    await waitFor(deck, tick, `${HELD} > 0`, `the HUD's hand holding ${card}`, 8);
    for (let i = 0; i < 0.5 * FPS; i++) await tick();
  });
}

/**
 * Plays `card` on post `key` as the current seat (call `seatAs` first), through the hand on the HUD and the play form. The seat is given a copy of the
 * card and a wallet that covers it where it has none. Films the hand, the card, the post's mark and the form's opening; then `choose(deck, hold)`
 * drives the form's choices with `point` and `tap`, and wraps the LAST one in `await hold(async () => { … })`, which is cut from the film (inside
 * it, `point` and `tap` still move the pointer). The submit button is then brought into view under the same cut, pointed at and pressed, filmed.
 * Returns once the card is thrown at the post, a few frames after the press: film the landing with `landed`. Returns `{ formAt }`, `deck.t` at the
 * first frame the form is on the page.
 * @param {any} deck @param {{ card: string, key: string, choose?: (deck: any, hold: (fn: () => Promise<void>) => Promise<void>) => Promise<void> }} spec
 * @returns {Promise<{ formAt: number }>}
 */
export async function playThroughForm(deck, { card, key, choose }) {
  const { seq } = await postOf(deck, key);
  await holdCard(deck, card);
  await scrollToPost(deck, key);
  const filmed = () => deck.frame();
  /* The hand, fanned open, and the card in it. */
  await point(deck, `document.querySelector('.kb-hud-hand')`, 0.6, 11);
  await tap(deck);
  const inHand = `document.querySelector('.kb-hand-card[data-kb-card=${say(card)}] button')`;
  await waitFor(deck, filmed, SPOT(inHand), `${card} in the open hand`);
  await deck.run(0.5);
  await point(deck, inHand, 0.6, 12);
  await tap(deck);
  /* The card is armed: the post holds its ghost mark. */
  const mark = `document.querySelector('#post-${seq} .kb-ghost-mark[data-kb-card=${say(card)}]')`;
  await waitFor(deck, filmed, `${mark} !== null`, `${card} armed: its mark on post ${seq}`);
  await point(deck, mark, 0.6, 13);
  await tap(deck);
  await waitFor(deck, filmed, `${SUBMIT} !== null`, 'the play form');
  const formAt = deck.t;
  await deck.run(0.3);

  /* The held part: the film stops, the page goes on. `point` and `tap` film through the deck they are given, so the hold hands them one that does not. */
  const real = { frame: deck.frame, run: deck.run };
  const hold = async (fn) => {
    await unfilmed(deck, async (tick) => {
      deck.frame = tick;
      deck.run = async (seconds, each) => { for (let i = 0, n = Math.round(seconds * FPS); i < n; i++) { if (each) await each(i / FPS, i); await tick(); } };
      try { await fn(); } finally { deck.frame = real.frame; deck.run = real.run; }
    });
  };
  if (choose) await choose(deck, hold);
  /* The form's own scroll brings its button into view, under the cut; where the form needs no scroll nothing moves. */
  await hold(async () => {
    await deck.cam.evaluate(`(() => {
      const b = ${SUBMIT};
      for (let e = b.parentElement; e; e = e.parentElement) {
        const over = b.getBoundingClientRect().bottom - (e.getBoundingClientRect().bottom - 24);
        if (e.scrollHeight > e.clientHeight && over > 0 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop += over;
      }
    })()`);
    await deck.run(0.5);
  });
  await point(deck, SUBMIT, 0.5, 14);
  await tap(deck);
  /* Back as soon as the card is thrown (the form is still leaving), so the caller sees the hit; a play refused leaves the form up and says why. */
  const sent = `document.querySelector('#post-${seq} .kb-landing-card') !== null || document.querySelector('form.kb-play') === null`;
  try { await waitFor(deck, filmed, sent, 'the play sent', 4); } catch (e) {
    const said = await deck.cam.evaluate(`[...document.querySelectorAll('form.kb-play [data-kb-tone="refusal"], form.kb-play [role="alert"]')].map((x) => x.textContent).join(' ')`);
    throw new Error(`${e.message}${said ? `: the form says "${said}"` : ''}`);
  }
  return { formAt };
}

/** A JS expression for the article of post `seq`. */
export const ARTICLE = (seq) => `document.getElementById(${seqSelector(seq)}).closest('article')`;

/** The middle of the first `selector` in post `seq`'s article, in the view's px. */
export const middleOf = (deck, seq, selector) => deck.cam.evaluate(`(() => { const r = ${ARTICLE(seq)}.querySelector(${say(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);

/** The radius of the landing's flood, in px: 0 until the hit, null where no landing is drawn. */
const FLOOD = `(() => { const f = document.querySelector('.kb-landing-flood .kb-glass-pane-face'); if (!f) return null; return parseFloat(/circle\\(([\\d.]+)px/.exec(getComputedStyle(f).clipPath)?.[1] ?? '0'); })()`;

/**
 * Whether the landing's cover has shut: the flood's opening is within half a frame of its end, or there is no flood. Landing.tsx shuts the cover on a timer
 * at the opening's end, and on the frame the two meet the animation's own clock can stand a few ms short of it (433.3 of 435 ms), so the frame nearest
 * the end is the shut one.
 */
export const SHUT = `(() => { const f = document.querySelector('.kb-landing-flood .kb-glass-pane-face'); return !f || f.getAnimations().every((a) => { const t = a.effect?.getComputedTiming(); return !t || (t.progress ?? 1) >= 1 || Number(t.endTime) - Number(t.localTime) < ${(1000 / FPS / 2).toFixed(1)}; }); })()`;

/**
 * Films a landing that floods the post: to the hit, where the label `label` goes in and the flood is asserted to be opening; a quarter second, stilled
 * as `still`; then on, at most 3 s, until the landing has gone, which is asserted.
 *
 * `asWas` is the post as it was: an expression that holds on every frame from the throw until the cover has shut, the frame the flood's opening ends,
 * since a landing's cover shuts on the post as it was and opens on it as it is (docs/plans/2026-12-16-play-landing-design.md, section 2).
 * @param {any} deck @param {string} key @param {{ label: string, still: string, asWas?: { what: string, js: string } }} options
 */
export async function floodLanded(deck, key, { label, still, asWas }) {
  let frames = 0;
  const holds = async () => {
    frames++;
    if (!(await deck.cam.evaluate(asWas.js))) deck.assert(`before the cover shut, ${asWas.what} (it changed on frame ${frames} of the landing, at ${deck.t.toFixed(3)} s)`, false);
  };
  await landed(deck, key, { label, ...(asWas ? { each: holds } : {}) });
  const hit = deck.t;
  deck.note.hitAt = Number(deck.t.toFixed(3));
  const radius = await deck.cam.evaluate(FLOOD);
  deck.assert(`the card hits the post: the landing's flood is opening (radius ${radius}px)`, radius > 0);
  if (asWas) {
    await holds();
    for (;;) {
      if (deck.t - hit > 1) throw new Error(`the landing's cover never shut on post "${key}": its flood was still opening 1 s after the hit`);
      await deck.frame();
      if (await deck.cam.evaluate(SHUT)) break;
      await holds();
    }
    deck.assert(`${asWas.what} until the cover shut (${frames} frames, to ${deck.t.toFixed(3)} s)`, true);
  }
  const left = 0.25 - (deck.t - hit);
  if (left > 0) await deck.run(left);
  deck.still(still);
  for (let i = 0; i < 3 * FPS && (await deck.cam.evaluate(FLOOD)) !== null; i++) await deck.frame();
  deck.assert('the landing is over', (await deck.cam.evaluate(FLOOD)) === null);
}
