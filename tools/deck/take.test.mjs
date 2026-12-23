/** take.mjs's parts that need no browser: endTake's floor and label, and the score's retiming across a stretch that was not filmed. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { planScore } from './score-plan.mjs';
import { PARTS } from './stage.mjs';
import { ARTICLE, endTake, floodLanded, landed, lookAs, middleOf, playThroughForm, retime, seatAs, sprayed, spraysHeard, waitFor, writePost } from './take.mjs';

/** A deck that records what a helper asked of it; `labeled` is whether the page holds a label that is in. */
function fakeDeck(labeled) {
  const asked = [];
  return { asked, run: async (s) => { asked.push(['run', s]); }, cam: { evaluate: async (js) => { asked.push(['evaluate', js]); return js.includes('unlabel') ? undefined : labeled; } } };
}

test('endTake refuses less than 0.9 s (the label\'s out of 0.39 s, then 0.5 s with it gone), and films nothing', async () => {
  for (const seconds of [0.5, 0.85, 0, undefined, Number.NaN]) {
    const deck = fakeDeck(true);
    await assert.rejects(endTake(deck, seconds), /at least 0\.9 s/);
    assert.deepEqual(deck.asked, []);
  }
});

test('endTake takes a label that is in out before it films', async () => {
  const deck = fakeDeck(true);
  await endTake(deck, 0.9);
  assert.deepEqual(deck.asked.map((a) => a[0]), ['evaluate', 'evaluate', 'run']);
  assert.match(deck.asked[1][1], /__kbDeck\.unlabel\(\)/);
  assert.deepEqual(deck.asked[2], ['run', 0.9]);
});

test('endTake with no label in only films', async () => {
  const deck = fakeDeck(false);
  await endTake(deck, 2);
  assert.deepEqual(deck.asked.map((a) => a[0]), ['evaluate', 'run']);
});

test('retime keeps every sound where the film shows it, when 2 s of page time were not filmed', () => {
  /* The film starts at page time 10; the hold runs from 13 to 15. */
  const gain = (t, args) => ({ t, op: 'param', node: 1, args });
  const score = {
    zero: 10, faults: [], buffers: {}, bytes: {}, media: {},
    events: [
      { t: 1, op: 'create', node: 1, args: ['gain'] },
      gain(11, ['gain', 'setValueAtTime', 0.5, 11.5]),
      gain(13, ['gain', 'setValueAtTime', 0.1, 13]),        // on the cut
      gain(14, ['gain', 'linearRampToValueAtTime', 1, 14.25]), // made inside the hold
      gain(16, ['gain', 'setValueAtTime', 0, 16]),
    ],
  };
  retime(score, 13, 15);
  const steps = planScore(score, { length: 10 }).filter((s) => s.op === 'param');
  const at = steps.map((s) => [Number(s.at.toFixed(6)), Number(s.args.at(-1).toFixed(6))]);
  assert.deepEqual(at, [[1, 1.5], [3, 3], [3, 3.25], [4, 4]]);
});

test('retime does nothing to a score whose film has not started', () => {
  const score = { zero: 0, events: [{ t: 3, op: 'create', node: 1, args: ['gain'] }] };
  retime(score, 2, 4);
  assert.deepEqual(score, { zero: 0, events: [{ t: 3, op: 'create', node: 1, args: ['gain'] }] });
});

/**
 * A deck whose page answers the helpers' questions: a post at seq 3, a landing that has hit, a label in, the pointer and every target at one spot,
 * and the flood's radius from `floods` (then none). `seen(js)` hears each expression with the deck's time.
 */
function pageDeck({ floods = /** @type {number[]} */ ([]), seen = /** @type {(js: string, t: number) => void} */ (() => {}), answer = /** @type {(js: string) => unknown} */ (() => undefined) } = {}) {
  const log = [];
  const deck = {
    t: 0,
    note: {},
    frame: async () => { deck.t += 1 / 60; },
    run: async (s, each) => { for (let i = 0, n = Math.round(s * 60); i < n; i++) { if (each) await each(i / 60, i); await deck.frame(); } },
    still: (label) => { log.push(['still', label]); },
    assert: (label, ok) => { log.push(['assert', label, ok]); if (!ok) throw new Error(label); },
    cam: {
      key() {}, async move() {}, async press() {}, async release() {}, async frame() {},
      async evaluate(js) {
        seen(js, deck.t);
        const own = answer(js);
        if (own !== undefined) return own;
        if (js.includes('fake.acts')) return { id: 'a', seq: 3, thread: 0 };
        if (js.includes('myCards')) return false;
        if (js.includes('kb-landing-flood')) return floods.length ? floods.shift() : null;
        if (js.includes('getAnimations')) return { card: true, hit: true };
        if (js.includes('elementFromPoint') || js.includes('kb-hype-pointer') || js.includes('getBoundingClientRect')) return { x: 1, y: 1 };
        if (js === 'performance.now() / 1000') return deck.t;
        return true;
      },
    },
  };
  return { deck, log };
}

test('waitFor ticks until the page answers, and throws naming what never came', async () => {
  const answers = [false, false, 'there'];
  let ticks = 0;
  const deck = { cam: { evaluate: async () => answers.shift() ?? false } };
  assert.equal(await waitFor(deck, async () => { ticks++; }, 'x', 'the thing'), 'there');
  assert.equal(ticks, 2);
  await assert.rejects(waitFor(deck, async () => {}, 'x', 'the thing', 0.1), /never came to: the thing/);
});

test("playThroughForm returns `formAt`, the film's time of the form's first frame", async () => {
  let formSeen;
  const { deck } = pageDeck({ seen: (js, t) => { if (formSeen === undefined && js.includes('form.kb-play button[type="submit"]') && js.endsWith('!== null')) formSeen = t; } });
  const { formAt } = await playThroughForm(deck, { card: 'whoops', key: 'k' });
  assert.ok(formSeen !== undefined, 'the form was looked for');
  assert.ok(deck.t - formAt >= 0.3, 'the form is filmed from there on');
  assert.equal(formAt, formSeen);
});

test('ARTICLE and middleOf name the post\'s article', async () => {
  assert.equal(ARTICLE(3), `document.getElementById("post-3").closest('article')`);
  let asked = '';
  const { deck } = pageDeck({ seen: (js) => { asked = js; } });
  assert.deepEqual(await middleOf(deck, 3, '.x'), { x: 1, y: 1 });
  assert.ok(asked.includes(ARTICLE(3)) && asked.includes('".x"'));
});

test("floodLanded asserts the flood opening at the hit, stills the beat, and films until the landing is over", async () => {
  const { deck, log } = pageDeck({ floods: [120, 900, 900] });
  await floodLanded(deck, 'k', { label: 'whodunnit', still: 'the beat' });
  assert.deepEqual(log.map((l) => [l[0], l[2]]), [['assert', true], ['still', undefined], ['assert', true]]);
  assert.match(log[0][1], /radius 120px/);
  assert.ok(deck.note.hitAt >= 0);
});

test('floodLanded fails where no flood opens at the hit', async () => {
  const { deck } = pageDeck({ floods: [0] });
  await assert.rejects(floodLanded(deck, 'k', { label: 'whodunnit', still: 'the beat' }), /flood is opening/);
});

/** A page whose flood's opening animation is finished (the cover shut) on the answers `shut` gives, one a frame. */
const shutAnswers = (shut, asWas = () => true) => (js) => (js.includes('kb-landing-flood') && js.includes('getComputedTiming') ? shut.shift() ?? true : js === 'ASWAS' ? asWas() : undefined);

test("floodLanded's `asWas` holds on every frame until the cover has shut (the flood's opening has finished), and the beat is stilled 0.25 s after the hit as before", async () => {
  const checked = [];
  const { deck, log } = pageDeck({ floods: [120, 900, 900], answer: shutAnswers([false, false, true]), seen: (js, t) => { if (js === 'ASWAS') checked.push(t); } });
  await floodLanded(deck, 'k', { label: 'whodunnit', still: 'the beat', asWas: { what: 'the byline is the author\'s', js: 'ASWAS' } });
  /* At the hit, and on the two frames the flood was still opening; not on the frame it had shut, when the post may show the play. */
  assert.equal(checked.length, 3);
  const held = log.find((l) => l[0] === 'assert' && /until the cover shut/.test(l[1]));
  assert.ok(held && held[2] === true, 'the hold is asserted');
  assert.match(held[1], /the byline is the author's/);
  assert.deepEqual(log.filter((l) => l[0] === 'still').map((l) => l[1]), ['the beat']);
  assert.ok(log.findIndex((l) => l[0] === 'still') > log.indexOf(held), 'the still comes after the cover has shut');
});

test("floodLanded fails, naming `asWas`, where the change is on the page before the cover shuts", async () => {
  let n = 0;
  const { deck } = pageDeck({ floods: [120, 900, 900], answer: shutAnswers([false, false, true], () => ++n < 2) });
  await assert.rejects(floodLanded(deck, 'k', { label: 'whodunnit', still: 'the beat', asWas: { what: 'the byline is the author\'s', js: 'ASWAS' } }), /the byline is the author's/);
});

test("the cover counts as shut on the frame nearest the flood's end, as the landing's timer shuts it (the animation's clock may stand a few ms short there)", async () => {
  const { SHUT } = await import('./take.mjs');
  const page = (localTime, endTime = 435) => ({ querySelector: () => ({ getAnimations: () => [{ effect: { getComputedTiming: () => ({ localTime, endTime, progress: localTime >= endTime ? 1 : localTime / endTime }) } }] }) });
  const shut = (document) => new Function('document', `return ${SHUT}`)(document);
  assert.equal(shut(page(416.6)), false, '18.4 ms short: a frame before the shut');
  assert.equal(shut(page(433.3)), true, '1.7 ms short: the frame the timer shuts it on');
  assert.equal(shut(page(435)), true);
  assert.equal(shut({ querySelector: () => null }), true, 'no flood');
});

test("floodLanded fails where the cover never shuts (the flood still opening 1 s after the hit)", async () => {
  const { deck } = pageDeck({ floods: [120], answer: shutAnswers(Array.from({ length: 200 }, () => false)) });
  await assert.rejects(floodLanded(deck, 'k', { label: 'whodunnit', still: 'the beat', asWas: { what: 'x', js: 'ASWAS' } }), /cover never shut/);
});

/** A page whose one post's landing card is what `cardAt(frame)` says, and a deck that films it: `evaluate` runs the helper's own page source. */
function landingDeck(cardAt) {
  let frames = 0;
  const window = { __kbDeck: { ids: { acts: { k: 'id' } }, threads: ['t'], fake: { acts: async () => [{ id: 'id', seq: 1 }] } } };
  const document = { getElementById: () => ({ querySelector: () => cardAt(frames) }), querySelector: () => null };
  return {
    get t() { return frames; },
    frame: async () => { assert.ok(++frames < 100, 'landed filmed 100 frames and more'); },
    cam: { key() {}, evaluate: async (js) => new Function('window', 'document', `return (${js});`)(window, document) },
  };
}
/** An animation of the card's: the throw hits at 100. */
const anim = (currentTime) => ({ currentTime, effect: { getComputedTiming: () => ({ delay: 0, duration: 100 }) } });
const card = (...animations) => ({ getAnimations: () => animations });

test('landed does not take an earlier landing\'s card, still falling on the post, for the one it waits for', async () => {
  const old = card(anim(500));
  const fresh = [anim(0), anim(100)];
  const deck = landingDeck((f) => (f < 5 ? old : f < 8 ? null : card(fresh[f < 10 ? 0 : 1])));
  assert.equal(await landed(deck, 'k'), 10);
});

test('landed knows a new landing drawn on the earlier one\'s element by its new animations', async () => {
  const [thrown, fresh, hit] = [anim(500), anim(0), anim(100)];
  let now = [thrown];
  const element = { getAnimations: () => now };
  const deck = landingDeck((f) => { now = f < 4 ? [thrown] : f < 7 ? [fresh] : [hit]; return element; });
  assert.equal(await landed(deck, 'k'), 7);
});

test('landed still knows the earlier card after the browser has dropped its throw for its fall', async () => {
  const [thrown, fall, fresh] = [anim(500), anim(50), anim(100)];
  fall.effect = anim(0).effect;
  const element = { getAnimations: () => [] };
  const deck = landingDeck((f) => {
    if (f >= 8) return card(fresh);
    fall.currentTime = 50 + 20 * f;
    element.getAnimations = () => (f < 3 ? [thrown, fall] : [fall]);
    return element;
  });
  assert.equal(await landed(deck, 'k'), 8);
});

test('landed takes a card thrown and not yet hit when it is called', async () => {
  const [flying, hit] = [anim(40), anim(100)];
  const deck = landingDeck((f) => card(f < 3 ? flying : hit));
  assert.equal(await landed(deck, 'k'), 3);
});

/**
 * A page 4178 px tall in a view of 810, whose thread ends at 3360: at the document's foot the end is 8 px above the view, as under hot-rod with two posts
 * written (the reader is then not at the thread's foot, and a new post waits behind the bar). `draws` says whether the written post is drawn; the page
 * shows the thread `shown`.
 */
function writingDeck({ draws, shown = 't0', band = false }) {
  const page = { scrollTop: 100, get scrollHeight() { return 4178; } };
  /* A seat's first post has a debut band before it (a GlassBand at 2500 to 2700 px, above the view when the thread's end is in it), which plays only once its whole pane has been in view, then rests. */
  const glass = { phase: 'waiting', matches: (sel) => sel === '.kb-glass', querySelector: () => null,
    getBoundingClientRect: () => ({ top: 2500 - page.scrollTop, bottom: 2700 - page.scrollTop }),
    getAttribute() { const r = this.getBoundingClientRect(); if (this.phase === 'waiting' && r.top >= 0 && r.bottom <= 810) this.phase = 'play'; else if (this.phase === 'play') this.phase = 'rest'; return this.phase; } };
  const post = { previousElementSibling: band ? glass : null };
  const at = { endTop: null };
  const scroll = { get scrollTop() { return page.scrollTop; }, set scrollTop(y) { page.scrollTop = Math.max(0, Math.min(y, page.scrollHeight - 810)); }, get scrollHeight() { return page.scrollHeight; } };
  const end = { getBoundingClientRect: () => ({ top: 3360 - page.scrollTop }) };
  const seats = { s: { account: 'a', character: 'c' } };
  const window = { __kbDeck: { seat: null, reader: 'r', seats, seatOf: (key) => seats[key], signBack() {}, ids: { acts: {} }, threads: ['t0', 't1'], fake: {
    signInAs() {}, post: async () => { at.endTop = end.getBoundingClientRect().top; return { ok: true, value: { id: 'new', seq: 7 } }; },
  } } };
  const document = {
    scrollingElement: scroll,
    getElementById: (id) => (draws && id === 'post-7' ? post : null),
    querySelector: (sel) => (sel === '.kb-thread-end' ? end : sel === `.kb-thread[data-kb-thread="${shown}"]` ? {} : null),
  };
  const evaluate = async (js) => new Function('window', 'document', 'innerHeight', 'performance', `return (${js});`)(window, document, 810, { now: () => 0 });
  return { at, page, glass, cam: { frame: async () => {}, evaluate } };
}

test('writePost writes with the thread\'s end in view, so the post is drawn at once, and puts the scroll back', async () => {
  const deck = writingDeck({ draws: true });
  assert.deepEqual(await writePost(deck, { seat: 's', key: 'k', body: 'b' }), { id: 'new', seq: 7, thread: 0 });
  assert.ok(deck.at.endTop >= 0 && deck.at.endTop < 810, `the thread's end was ${deck.at.endTop} px down the view when the post was written`);
  assert.equal(deck.page.scrollTop, 100);
});

test('writePost leaves a seat\'s first post\'s debut band played and at rest, not waiting for a sight it never got', async () => {
  /* At the thread's end in view the band's top is above the view, so it would wait unrevealed and be filmed blank. */
  const deck = writingDeck({ draws: true, band: true });
  await writePost(deck, { seat: 's', key: 'k', body: 'b' });
  assert.equal(deck.glass.phase, 'rest');
  assert.equal(deck.page.scrollTop, 100);
});

test('writePost throws, naming the key, when the post never appears on the thread shown', async () => {
  await assert.rejects(writePost(writingDeck({ draws: false }), { seat: 's', key: 'own-one', body: 'b' }), /"own-one".*never drawn/);
});

test('writePost on a thread that is not shown does not wait for it to be drawn', async () => {
  await writePost(writingDeck({ draws: false }), { seat: 's', key: 'k', body: 'b', thread: 1 });
});

/** A page that runs the helpers' own page source against `window` and `document`, one frame at a time. */
function sourceDeck(window, document, extra = {}) {
  return {
    ...extra,
    cam: { frame: async () => {}, key() {}, evaluate: async (js) => new Function('window', 'document', 'performance', `return (${js});`)(window, document, { now: () => 0 }) },
  };
}

test("seatAs waits for the HUD's plate to name the seat's own character, where its player holds several", async () => {
  /* The plate names what the HUD plays; the picker beside it lists every character of the account, the first among them. */
  const plate = { textContent: 'Snuckles' };
  const hud = { textContent: 'Snuckles Johnny Snuckles', querySelector: (sel) => (sel === '.kb-hud-name' ? plate : null) };
  let article = {};
  const window = { __kbDeck: {
    seat: null,
    seatOf: () => ({ account: 'o', character: 'j' }),
    async seatAs(key) { this.seat = key; article = {}; },
    fake: { myCharacters: async () => [{ id: 's', name: 'Snuckles' }, { id: 'j', name: 'Johnny' }] },
  } };
  const document = { querySelector: (sel) => (sel === 'article.kb-act' ? article : sel === 'section[aria-label="Game HUD"]' ? hud : null), querySelectorAll: () => [] };
  await assert.rejects(seatAs(sourceDeck(window, document), 'author:Johnny'), /never came to: the HUD naming "Johnny"/);
  window.__kbDeck.seat = null;
  plate.textContent = 'Johnny';
  await seatAs(sourceDeck(window, document), 'author:Johnny');
});

/** A page whose look is applied `after` frames after it is asked for, its sheet loading a frame later again. */
function lookingDeck(entry) {
  const asked = [];
  const root = { theme: 'hot-rod', mode: null, getAttribute(n) { return n === 'data-kb-theme' ? this.theme : this.mode; } };
  const link = { href: '/hot-rod.css', sheet: { href: '/hot-rod.css' } };
  let pending = null;
  const window = { __kbDeck: { async look(look, mode) { asked.push([look, mode]); pending = { look, mode, frames: 0 }; } } };
  const document = { documentElement: root, querySelector: (sel) => (sel === 'link#kb-theme' ? link : null) };
  const deck = sourceDeck(window, document, { id: entry.id, entry });
  const applied = [];
  deck.cam.frame = async () => {
    if (!pending) return;
    pending.frames++;
    if (pending.frames === 3) { root.theme = pending.look; root.mode = pending.mode ?? null; link.href = `/${pending.look}.css`; link.sheet = null; }
    if (pending.frames === 6) { link.sheet = { href: link.href }; applied.push(pending.look); pending = null; }
  };
  return { deck, asked, applied };
}
const LOOKS = { id: '05-x', look: 'house', mode: 'light', examples: ['one', 'two', 'three'], looks: { one: { look: 'midnight' }, two: { look: 'house', mode: 'dark' } } };

test("lookAs puts the example's own look on the page, and returns once the theme's sheet is in", async () => {
  for (const [example, want] of /** @type {[string, (string | undefined)[]][]} */ ([['one', ['midnight', undefined]], ['two', ['house', 'dark']], ['three', ['house', 'light']]])) {
    const { deck, asked, applied } = lookingDeck(LOOKS);
    await lookAs(deck, example);
    assert.deepEqual(asked, [want], `${example}: what was asked of the page`);
    assert.deepEqual(applied, [want[0]], `${example}: it had landed when lookAs returned`);
  }
});

test('lookAs refuses an example the entry does not hold, naming those it does, and asks the page nothing', async () => {
  const { deck, asked } = lookingDeck(LOOKS);
  await assert.rejects(lookAs(deck, 'four'), /05-x.*"four".*one, two, three/);
  assert.deepEqual(asked, []);
});

/** The takes' parts installed on a page whose seat is `seat`; `log` hears each sign-in and sign-back. */
function partsPage(seat) {
  const log = [];
  const seats = { roboto: { account: 'a', character: 'c' }, 'author:Johnny': { account: 'o', character: 'j' } };
  const window = { __kbDeck: {
    seat, reader: 'r', threads: ['t'], ids: { acts: {} }, plays: [],
    seatOf: (key) => { if (!seats[key]) throw new Error(`the deck has no seat "${key}"`); return seats[key]; },
    signBack: () => { log.push(['back']); },
    fake: {
      signInAs: (a) => { log.push(['in', a]); }, myCards: async () => [{ card: 'whoops', held: 1 }], seed: { wallet() {}, cards() {} },
      acts: async () => [{ id: 'p', seq: 1 }], playCard: async (card, character) => { log.push(['play', card, character]); return { ok: true, value: { id: 'play' } }; },
    },
  } };
  new Function('window', `return ${PARTS};`)(window);
  return { log, take: window.__deckTake };
}

test("a play is made as a seat or an author, and the page is signed back as it was, its HUD's character with it", async () => {
  for (const [sitting, casting, account, character] of [['author:Johnny', 'roboto', 'a', 'c'], ['roboto', 'author:Johnny', 'o', 'j']]) {
    const { log, take } = partsPage(sitting);
    await take.play({ seat: casting, card: 'whoops', seq: 1 });
    assert.deepEqual(log, [['in', account], ['play', 'whoops', character], ['back']]);
  }
  await assert.rejects(partsPage(null).take.play({ seat: 'author:Nobody', card: 'whoops', seq: 1 }), /no seat "author:Nobody"/);
});

test('writePost writes as an author and signs the page back', async () => {
  const deck = writingDeck({ draws: true, shown: 't0' });
  const log = [];
  const was = deck.cam.evaluate;
  deck.cam.evaluate = async (js) => {
    if (!js.includes('fake.post(')) return was(js);
    const window = { __kbDeck: { seatOf: (key) => ({ account: 'o', character: key }), signBack: () => { log.push('back'); }, ids: { acts: {} }, threads: ['t0'], fake: {
      signInAs: (a) => { log.push(a); }, post: async (_, character) => { log.push(character); return { ok: true, value: { id: 'new', seq: 7 } }; },
    } } };
    return new Function('window', `return (${js});`)(window);
  };
  await writePost(deck, { seat: 'author:Johnny', key: 'k', body: 'b' });
  assert.deepEqual(log, ['o', 'author:Johnny', 'back']);
});

/** A page whose post has a drawing going on over the film's times `[from, to)`, its can with it. */
function sprayDeck(from, to) {
  const seen = [];
  const page = pageDeck({ answer: (js) => (js.includes('data-kb-spray') ? page.deck.t >= from && page.deck.t < to : undefined), seen: (js) => { seen.push(js); } });
  return { ...page, seen };
}

test('sprayed films a drawing going on until it is on, with a still half way and `each` before every frame', async () => {
  const { deck, log, seen } = sprayDeck(0.1, 0.9);
  let frames = 0;
  const { from, to } = await sprayed(deck, 3, { mid: 'going on', each: async () => { frames++; } });
  assert.ok(Math.abs(from - 0.1) < 0.02 && Math.abs(to - 0.9) < 0.02, `${from} to ${to}`);
  assert.equal(to, deck.t);
  assert.equal(frames, Math.round(deck.t * 60));
  assert.deepEqual(log.map((l) => [l[0], l[2]]), [['assert', true], ['still', undefined], ['assert', true]]);
  assert.equal(log[1][1], 'going on');
  assert.ok(seen.some((js) => js.includes('[data-kb-spraying]') && js.includes(ARTICLE(3))), 'the mark is looked for in the post');
  assert.ok(seen.some((js) => js.includes('[data-kb-spray-can]')), 'the can is looked for');
});

test('sprayed fails where no drawing starts to go on', async () => {
  const { deck } = sprayDeck(10, 11);
  await assert.rejects(sprayed(deck, 3), /began to be sprayed/);
  assert.ok(deck.t <= 0.6, `${deck.t} s filmed`);
});

test('sprayed fails where the drawing goes on with no can', async () => {
  const page = pageDeck({ answer: (js) => (js.includes('[data-kb-spraying]') ? page.deck.t < 0.8 : js.includes('[data-kb-spray-can]') ? false : undefined) });
  await assert.rejects(sprayed(page.deck, 3), /the can with it/);
});

test('sprayed fails where the drawing never finishes', async () => {
  const { deck } = sprayDeck(0, Infinity);
  await assert.rejects(sprayed(deck, 3), /is on/);
  assert.ok(deck.t < 4.2, `${deck.t} s filmed`);
});

test('spraysHeard wants the can heard once with each drawing, and at no other time', () => {
  const sha256 = createHash('sha256').update(readFileSync('instances/divided-world/ui/sounds/graffiti-spray.mp3')).digest('hex');
  /* A page 5 s old when the film starts: the can at each of `cans`, and another file at 1 s. */
  const score = (...cans) => ({
    zero: 5, buffers: { b1: { sha256 }, b2: { sha256: 'another' } },
    events: [...cans.map((t, i) => [`can${i}`, 'b1', t]), ['other', 'b2', 1]].flatMap(([node, key, t]) => [{ t: 5 + t, op: 'set', node, args: ['buffer', key] }, { t: 5 + t, op: 'start', node, args: [5 + t] }]),
  });
  const heard = (...cans) => { const failed = []; spraysHeard({ assert: (label, ok) => { if (!ok) failed.push(label); } }, score(...cans), [{ from: 1.017 }, { from: 3 }]); return failed; };
  assert.deepEqual(heard(1, 2.984), []);
  assert.match(heard(1).join(), /1 for 2.*drawing at 3\.00/);
  assert.match(heard(1, 2.984, 6).join(), /3 for 2/);
  assert.match(heard(1, 2.5).join(), /drawing at 3\.00/);
});
