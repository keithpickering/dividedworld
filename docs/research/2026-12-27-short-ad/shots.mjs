/**
 * The short ad's close-ups, by name (docs/plans/2026-12-26-short-ad-script.md, Part 2): where each starts in the song (`at`, seconds) and how long it holds
 * (`length`), the page it is filmed on, and what happens in front of the camera. `close.mjs` films them and `cut.mjs` lays them on the song.
 *
 * A shot's `run` sets its page up with the film held, then calls `roll(view, each)` once: `view(t)` is where the camera looks, in the window's px, and `each(t)`
 * what a hand or another player does on that frame. Everything a shot frames is measured on the page, so no place is typed here.
 */
import { glide } from '../../../tools/hype/pointer.mjs';
import { wallOf } from '../../../tools/deck/segments/22-graffiti.mjs';
import { thrownObject } from '../../../tools/deck/thrown.mjs';
import { CARDS } from './cards.mjs';
import { ORDER, RUN } from './run.mjs';

export const BAR = 1.5, BEAT = 0.375;
export const post = (seq) => `document.getElementById('post-${seq}')`;
export const said = (seq) => `${post(seq)}.querySelector('.kb-bb')`;
export const Q = JSON.stringify;

/** The landing card on a post has hit: its throw has run to its end (tools/deck/take.mjs reads it the same way). */
export const HIT = (seq) => `(() => { const a = ${post(seq)}?.querySelector('.kb-landing-card')?.getAnimations()[0]; if (!a) return false; const { delay, duration } = a.effect.getComputedTiming(); return a.currentTime >= delay + duration - 1; })()`;
/** The landing card itself, as an element. */
export const LANDING = (seq) => `${post(seq)}.querySelector('.kb-landing-card')`;
export const GONE = (seq) => `${post(seq)}.querySelector('.kb-landing-card') === null`;
/** Frames from a card's hit until its color starts off the post and what it did shows. */
export const FLOOD = 25;
/** Frames the chair is in the air before the shot opens, so that it hits with the song's crash. */
const CHAIR_FLIES = 31;
export const play = (cam, ...args) => cam.evaluate(`window.__adStage.play(${args.map((a) => Q(a)).join(', ')})`);
/** A press where the hand is, in a shot's `each`: down on frame `n`, up five frames on. */
export const pressAt = async (cam, i, n) => { if (i === n) await cam.press(); if (i === n + 5) await cam.release(); };
/** The hand along `path` from `from` seconds on. */
export const along = async (cam, path, t, from) => { if (t >= from) { const p = path.at(t - from); await cam.move(p.x, p.y); } };

/** A post with its author's face beside its words, then on into the words until they fill most of the frame (`near`, a share of its width; 0 stays on both). */
const line = (at, length, open, seq, { near = 0.74, ease = 'late' } = {}) => ({
  at, length, ...open,
  async run({ box, words, scrollTo, roll, pathOf, cam }) {
    await cam.move(1400, 790);
    await scrollTo(seq, 230);
    const face = await box(`${post(seq)}.querySelector('.kb-postbit-avatar')`), said1 = await words(said(seq), await cam.evaluate(`${said(seq)}.textContent.trim()`));
    const both = said1.right - face.left, wide = Math.min(3.7, 1440 / (both + 60));
    const a = { x: (face.left + said1.right) / 2 + (said1.right - face.left + 60 < 1440 / wide ? 1440 / wide / 2 - both / 2 - 24 : 0), y: said1.y + 52, zoom: wide };
    const b = near === 0 ? { ...a, y: a.y - 3, zoom: wide * 1.07 } : { x: said1.x, y: said1.y + 8, zoom: Math.min(6, (1440 * near) / said1.w) };
    await roll(pathOf([[0, a], [length, b, near === 0 ? 'drift' : ease]]));
  },
});
/**
 * The board at a run (run.mjs): a bar of the song cut into `count` posts, each on another of the board's looks, faces and words by turns, under more and more cards. The picture starts to shake a third of
 * the way through the four bars and is quaking by the last.
 */
/** The screen a card has put over a post: the middle of a set, or a console from its first line, no more than `most` times its size. */
export async function onScreen({ box }, seq, p, wide, high, most) {
  const set = has(p, 'tune-it-out') ? await box(`${post(seq)}.querySelector('.dw-tune-screen')`) : null;
  if (set) return { x: set.x, y: set.y, zoom: Math.max(high / set.h, Math.min(most, wide / set.w)) };
  const term = await box(`${post(seq)}.querySelector('.dw-slog-term')`);
  return { x: term.left - 44 + wide / 2 / most, y: term.top - 40 + high / 2 / most, zoom: most };
}
/** A post of the run in a wide picture, as near as it asks. */
const wideOf = async ({ cam, box }, seq, p) => {
  const { near } = p;
  if (near === 'screen') { return onScreen({ box }, seq, p, 1440, 810, 2.3); }
  const face = await box(`${post(seq)}.querySelector('.kb-postbit-avatar')`);
  if (near === 'face') return { x: face.x + 90, y: face.y, zoom: 4.4 };
  const all = await box(post(seq));
  if (near !== 'words') return { x: all.left + 460, y: all.top + 218, zoom: 1.45 };
  const main = await cam.evaluate(`(() => { const g = document.createRange(); g.selectNodeContents(${said(seq)}); const r = [...g.getClientRects()]; return { right: Math.max(...r.map((b) => b.right)), y: r[0].top }; })()`);
  const zoom = Math.min(2.7, 1440 / Math.min(700, main.right - face.left + 60));
  return { x: face.left - 24 + 720 / zoom, y: main.y + 100, zoom };
};
/** How many frames after a post is opened its first, second and third steel chairs hit it. */
const HITS = [84, 109, 134];
const has = ({ cards }, key) => cards.some(([card]) => card === key);
const inPieces = (p) => has(p, 'cut-to-pieces');
/** The pop-ups that are never on film (tools/deck/segments/15-adflock.mjs says why): a load that deals one is dealt again. */
const NO_ADS = ['AuraGen_v1.3_cracked.exe', 'PUNCH THE MOD BOT & WIN!!!', 'Catch the Duck!', 'Your AI companion', 'aura.pyramid'];
/** What a reader is doing to a post as the picture is on it, at each frame: turning the set's dial, or typing. */
const pressing = (find, key) => `${find}?.dispatchEvent(new KeyboardEvent('keydown', { key: ${Q(key)}, bubbles: true, cancelable: true }))`;
const busy = (p) => (has(p, 'tune-it-out') ? pressing(`${post(1)}.querySelector('.dw-tune [role=slider][aria-label="Fine tuning"]')`, 'PageUp')
  : has(p, 'console-slog') ? pressing(`${post(1)}.querySelector('.dw-slog-bar')`, 'k') : null);
let ran = 0;
const storm = (at, count) => {
  const posts = ORDER.slice(ran, ran + count).map((n) => ({ ...RUN[n], view: `run:${n}` }));
  ran += count;
  return {
    /* It opens on a later post, so that the first is cut to like the rest: one that is in no pieces, since a puzzle is seen cut only the first time it is opened. */
    at, length: BAR, posts, stage: { view: posts.find((p, n) => n > 0 && !inPieces(p)).view, look: posts[0].look, mode: posts[0].mode, as: 'Hotel Mario' },
    run: (page) => running(page, { at, posts }, wideOf, 110),
  };
};
/** One of the runs above with each post framed by `frame` in place of the wide picture's way (tall.mjs), and shaken less: a phone's window is a quarter as wide, so the same shake is a bigger one there. */
export const runOf = (name, frame) => ({ run: (page) => running(page, SHOTS[name], frame, 44, 0.45) });
async function running(page, { at, posts }, frame, top, quake = 1) {
  const { cam, scrollTo, roll, tick, wait } = page, count = posts.length;
  await cam.move(1439, 809);
  const each = BAR / count;
  let from = null, n = -1, since = 0;
  await roll((t) => {
    const song = at + t, u = (t - n * each) / each, force = Math.max(0, (song - 80) / 4) ** 1.6 * 15 * quake;
    const shake = (a, b) => force * (Math.sin(song * a) + 0.6 * Math.sin(song * b + 1.3));
    const zoom = from.zoom * (1 + 0.1 * u);
    return { x: from.x + shake(97, 151) / zoom, y: from.y + shake(113, 173) / zoom, zoom };
  }, async (t) => {
    const now = Math.min(count - 1, Math.floor((t + 1e-6) / each));
    if (now === n) {
      if (busy(posts[n]) && ++since % 2 === 0) await cam.evaluate(busy(posts[n]));
      return;
    }
    n = now; since = 0;
    const { view, look, mode, cards, by } = posts[n], chairs = cards.filter(([card]) => card === 'steel-chair').length;
    await cam.evaluate(`(async () => { const page = window.__adStage; await page.look(${Q(look)}${mode ? `, ${Q(mode)}` : ''}); page.show(${Q(view)}); window.__shown = performance.now(); })()`);
    const drawn = async () => { await tick(4); await wait(`${post(1)}?.querySelector('.kb-bb, .dw-slog-bar') != null`, `the post of ${view}`); await tick(10); };
    await drawn();
    /* The page was built with a run of its own: one built before the run last changed has other posts here. */
    if (!has(posts[n], 'whodunnit') && !await cam.evaluate(`${post(1)}.textContent.includes(${Q(by)})`)) throw new Error(`${view} is not ${by}'s post: build the stage again (build.mjs)`);
    await scrollTo(1, top);
    /* The last chair hits as the picture cuts to the post. */
    const gone = Math.round(await cam.evaluate('(performance.now() - window.__shown) * 0.06'));
    await tick(Math.max(0, (chairs > 0 ? HITS[chairs - 1] - 2 : 54) - gone));
    /* A post in pieces is cut to as they burst apart. */
    if (inPieces(posts[n])) await wait(`${post(1)}.querySelector('.dw-cut')?.dataset.phase === 'burst'`, `the pieces of ${view}`);
    /* A flock is cut to as its windows still arrive. It comes once the whole of the post's words stand clear of the HUD, so on a phone the page is run up to them. */
    if (has(posts[n], 'adflock')) for (let deal = 0; ; deal++) {
      await scrollTo(1, top - Math.max(0, await cam.evaluate(`${post(1)}.querySelector('[data-kb-content-area]').getBoundingClientRect().bottom - innerHeight + 130`)));
      await wait(`${post(1)}.querySelectorAll('.dw-ad').length > 0`, `the ads of ${view}`); await tick(70);
      if (await cam.evaluate(`![...document.querySelectorAll('.dw-ad-title')].some((e) => ${JSON.stringify(NO_ADS)}.includes(e.textContent))`)) break;
      if (deal > 12) throw new Error(`${view} deals an ad that is never filmed, every time`);
      /* A new hand is dealt to a page that opens anew: to another post and back. */
      await cam.evaluate(`window.__adStage.show(${Q(posts[n - 1].view)})`); await drawn();
      await cam.evaluate(`window.__adStage.show(${Q(view)})`); await drawn(); await scrollTo(1, top);
    }
    from = await frame(page, 1, posts[n], n);
  });
}
/** The frame of the warnings' shot that is the song's crash, and how many frames the HUD takes to hear of a ban: its portrait grays on the crash, and the stamp hits half a beat later. */
const CRASH = 90, HEARD = 17;
/** Snuckles's warnings filed in turn, and the ban a full bar is: his thermometer, its foot kept `foot` px down the window, climbs and bursts, along the way `path` gives for where it stands. */
export async function warned({ cam, roll, pathOf, box, wait, tick }, foot, path) {
  await cam.move(foot > 600 ? 420 : 1400, foot > 600 ? 200 : 500);
  const METER = `${post(10)}?.querySelector('.kb-postbit-warn')`;
  /* The thread is drawn afresh with the filing in it, between two frames of the film, and the meter put back where it stood: a banned character's side of the post is another height. */
  const seat = () => cam.evaluate(`(() => { document.scrollingElement.scrollTop += ${METER}.getBoundingClientRect().bottom - ${foot}; })()`);
  const redraw = async (says) => {
    await cam.evaluate(`window.__adStage.show('thread')`);
    await wait(`${METER}?.getAttribute('aria-label') === 'Warnings: ${says}'`, `the meter at ${says}`);
    await seat();
  };
  await seat(); await tick(20); await seat(); await tick(4);
  const filed = { 9: [2, '4/10'], 20: [2, '6/10'], 31: [2, '8/10'], 54: [1, '9/10'] };
  await roll(pathOf(path(await box(METER))), async (_t, i) => {
    if (filed[i]) { await cam.evaluate(`window.__adStage.warn('Snuckles', ${filed[i][0]})`); await redraw(filed[i][1]); }
    if (i === CRASH - HEARD) await cam.evaluate(`window.__adStage.ban('Snuckles')`);
    if (i === CRASH) await redraw('full');
  });
}
const zombie = () => ({ deck: { look: 'house', mode: 'light', view: 'thread:6', world: 'snapshot' } });

const MACHINE = 'boards-booster-packs--machine';
export const SLOT = 'Buy Booster, 3.00 orbs, a pack of 5 postcards', BUY = 'Buy Booster · 3.00', TURN = 'Turn the next card';
export const button = (name) => `[...document.querySelectorAll('button')].find((e) => (e.getAttribute('aria-label') ?? e.textContent.trim()) === ${Q(name)} && e.getBoundingClientRect().width > 0)`;
const press = async ({ cam, box }, tick, name) => { const b = await box(button(name)); await cam.move(b.x, b.y); await tick(4); await cam.press(); await tick(4); await cam.release(); };
const bought = async (page, tick) => { await press(page, tick, SLOT); await tick(40); await press(page, tick, BUY); await page.cam.move(1400, 790); };

/**
 * The next card turned with the whole of it in the window. A press on the button leaves the page scrolled down to it, the card's top cut off, so the page is
 * scrolled back up first and the button pressed from the page, out of the window as it then is.
 */
const TURNED = { x: 720, y: 285 };
const turnWhole = async (cam, tick) => { await cam.move(1400, 790); await cam.evaluate(`document.querySelector('.kb-opening').scrollTop -= 108`); await tick(6); await cam.evaluate(`${button(TURN)}.click()`); };
/** One card of the pack turning over. Each is a shot of its own, brought up to its turn before its film starts: a page held in mid-shot goes on making its sounds late. */
const flip = (n) => ({
  at: 31.5 + n * BEAT, length: BEAT, story: MACHINE,
  async run({ cam, roll, tick, box }) {
    await bought({ cam, box }, tick); await tick(165);
    for (let k = 0; k < n; k++) { await press({ cam, box }, tick, TURN); await tick(65); }
    await turnWhole(cam, tick); await tick(n > 0 ? 25 : 3);
    await roll((t) => ({ x: TURNED.x + [-8, 8, -6, 6][n], y: TURNED.y, zoom: [1.5, 1.55, 1.6, 1.65][n] * (1 + 0.05 * t / BEAT) }));
  },
});

/** Chadluminum's answer under two foils, and the chairs into it: three, thrown by three people, each a shot of its own that starts as its chair comes in. */
const BURIED = { view: 'thread', as: 'Snuckles', look: 'midnight', seed: 'short-ad-4' };
export const foiled = async ({ cam, scrollTo, wait, tick, top = 170 }) => {
  await cam.move(1400, 790);
  await scrollTo(6, top);
  for (const by of ['Reply Guy', 'Snuckles']) { await play(cam, by, 6, 'feelin-fab'); await wait(HIT(6), 'a foil landed'); await wait(GONE(6), 'its landing over'); }
  await tick(20);
};
/** Ids whose throw is a chair, since a throw's object is drawn from its Act's id. */
const CHAIRS = [];
for (let n = 0; CHAIRS.length < 3; n++) { const id = `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`; if (thrownObject(id) === 'chair') CHAIRS.push(id); }
export const thrown = async ({ cam, wait, tick }, n) => { await play(cam, ['Hotel Mario', 'Serious Deer', 'Reply Guy'][n], 6, 'steel-chair', { id: CHAIRS[n] }); await wait(HIT(6), 'the chair played'); await wait(GONE(6), 'its landing over'); await tick(CHAIR_FLIES); };
const chair = (n) => ({
  at: 42 + n * 2 * BEAT, length: 2 * BEAT, stage: BURIED,
  async run(page) {
    await foiled(page);
    for (let k = 0; k < n; k++) { await thrown(page, k); await page.tick(45); }
    await thrown(page, n);
    const first = await page.words(said(6), 'Big talk'), last = await page.words(said(6), 'one night.'), main = await page.box(`${post(6)}.querySelector('.kb-act-main')`);
    const v = [{ x: first.left + 172, y: main.top + 104, zoom: 3.4, to: 3.9 }, { x: (first.left + last.right) / 2 + 330, y: main.top + 118, zoom: 2.3, to: 2.6 }, { x: first.left - 30 + 720 / 1.75, y: main.top + 150, zoom: 1.6, to: 1.75 }][n];
    await page.roll((t) => ({ x: v.x, y: v.y, zoom: v.zoom + (v.to - v.zoom) * (1 - (1 - t / (2 * BEAT)) ** 2) }));
  },
});

/** A wall's worth of graffiti drawn on post 1, hand after hand. */
export async function grown({ cam, wait, tick }, draws) {
  const id = await cam.evaluate(`window.__deckTake.play(${Q({ seat: draws[0].seat, card: 'graffiti', seq: 1, thread: 8, first: draws[0].draw })})`);
  await wait(HIT(1), 'the wall started'); await tick(200);
  for (const [n, d] of draws.slice(1).entries()) {
    await cam.evaluate(`(async () => { const d = window.__kbDeck, s = d.seatOf(${Q(d.seat)}); d.fake.signInAs(s.account); const drawn = d.fake.draw(${Q(id)}, s.character, ${Q(d.draw)}); d.signBack(); const r = await drawn; if (!r.ok) throw new Error(r.error); })()`);
    if (n < draws.length - 2) await tick(150);
  }
  await tick(12);
}

export const SHOTS = {

  zombie1: line(1.5, BAR, zombie(), 1),
  zombie2: line(3, BAR, zombie(), 2, { near: 0.42 }),
  zombie3: line(4.5, BAR, zombie(), 3),

  /* Along the classes of New Character, close enough to read their names and nothing else. */
  classes: {
    at: 9, length: BAR, stage: { view: 'new', as: 'Hotel Mario' },
    async run({ cam, box, tick, roll, pathOf }) {
      await cam.evaluate(`(() => { document.scrollingElement.scrollTop += document.querySelector('.kb-class-card').getBoundingClientRect().top - 260; })()`);
      await tick(20);
      const cards = [];
      for (let i = 0; i < 4; i++) cards.push(await box(`document.querySelectorAll('.kb-class-card')[${i}]`));
      const y = cards[0].top + 84;
      await cam.move(cards[0].x, cards[0].bottom + 200);
      await roll(pathOf([[0, { x: cards[0].x - 10, y, zoom: 4.6 }], [BAR, { x: cards[3].x, y, zoom: 4.6 }, 'drift']]));
    },
  },

  /* Swap Mask dropping open on six names. */
  roster: {
    at: 10.5, length: BAR, stage: { view: 'thread', as: 'Serious Deer' },
    async run({ cam, box, roll, pathOf }) {
      const select = await box(`document.querySelector('.kb-hud-select')`), plate = await box(`document.querySelector('.kb-hud-name')`);
      const path = glide({ x: select.right + 60, y: select.bottom + 24 }, { x: select.x + 20, y: select.y }, 0.3, { seed: 5 });
      await cam.move(select.right + 60, select.bottom + 24);
      const up = { x: plate.left + 130, y: select.y - 10, zoom: 4.4 };
      await roll(pathOf([[0, up], [0.36, { ...up, zoom: 4.7 }, 'drift'], [BAR, { x: select.x + 10, y: select.y - 104, zoom: 2.75 }, 'push']]), async (t, i) => { await along(cam, path, t, 0); await pressAt(cam, i, 20); });
    },
  },

  /* The insult, run along as it is read; then back, until the tomatoes it earns and the orbs they fill are in one picture. */
  insult: {
    at: 13.5, length: 6, stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' },
    async run({ cam, box, words, scrollTo, roll, pathOf }) {
      await cam.move(1400, 790);
      await scrollTo(3, 212);
      const start = await words(said(3), 'OF COURSE'), end = await words(said(3), 'FINGERS'), row = await box(`${post(3)}.querySelector('.kb-reaction-list')`), orbs = await box(`document.querySelector('.kb-orbs-row')`);
      const near = 3.9, half = 720 / near, wide = 1.45;
      const at = (zoom, x) => ({ x, y: 810 - 405 / zoom, zoom }), both = at(wide, 30 + 720 / wide);
      const view = pathOf([
        [0, { x: start.left + half - 40, y: start.y + 6, zoom: near }], [0.3, { x: start.left + half - 40, y: start.y + 6, zoom: near }, 'drift'],
        [2.75, { x: end.right - half + 24, y: end.y + 6, zoom: near }, 'over'], [3.05, { x: end.right - half + 24, y: end.y + 6, zoom: near }, 'drift'], [4.05, both, 'glide'], [6, at(1.56, 44 + 720 / 1.56), 'drift'],
      ]);
      const thrown = [3.75, 4, 4.2, 4.36, 4.5, 4.56, 4.62, 4.68, 4.74, 4.8, 4.88, 4.96, 5.05, 5.15, 5.26, 5.38].map((t) => Math.round(t * 60));
      await roll(view, async (_t, i) => { const n = thrown.indexOf(i); if (n >= 0) await cam.evaluate(`void window.__adStage.react('crowd:${n + 1}', 3, 'tomato')`); });
    },
  },

  /* The same in half the time, for the 40-second cut: the whole line in the frame at once, so there is no pan, then out to the crowd and the ghost. */
  insultShort: {
    short: true, at: 0, length: 3, stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' },
    async run({ cam, words, scrollTo, roll, pathOf }) {
      await cam.move(1400, 790);
      await scrollTo(3, 212);
      const start = await words(said(3), 'OF COURSE'), end = await words(said(3), 'FINGERS');
      const near = 1440 / (end.right - start.left + 44), line = { x: (start.left + end.right) / 2, y: start.y + 14 };
      const at = (zoom, x) => ({ x, y: 810 - 405 / zoom, zoom });
      const thrown = [1.02, 1.14, 1.25, 1.35, 1.44, 1.52, 1.6, 1.67, 1.74, 1.81, 1.88, 1.96, 2.05, 2.15, 2.26, 2.38].map((t) => Math.round(t * 60));
      await roll(pathOf([[0, { ...line, zoom: near * 0.95 }], [1.15, { ...line, zoom: near }, 'drift'], [1.85, at(1.45, 30 + 720 / 1.45), 'glide'], [3, at(1.56, 44 + 720 / 1.56), 'drift']]),
        async (_t, i) => { const n = thrown.indexOf(i); if (n >= 0) await cam.evaluate(`void window.__adStage.react('crowd:${n + 1}', 3, 'tomato')`); });
    },
  },

  /* A crowd's hearts and fire, landing on one post in time with the song. */
  cheers: {
    at: 22.5, length: BAR, stage: { view: 'thread', as: 'Snuckles', look: 'midnight', bare: 1 },
    async run({ cam, box, scrollTo, roll, pathOf, tick }) {
      await cam.move(1400, 790);
      await scrollTo(6, 150);
      await cam.evaluate(`window.__adStage.react('crowd:1', 6, 'heart')`);
      await tick(50);
      const row = await box(`${post(6)}.querySelector('.kb-reactions')`);
      const kinds = ['fire', 'heart', 'fire', 'hundred-points', 'heart', 'fire', 'heart'];
      await roll(pathOf([[0, { x: row.left + 118, y: row.y, zoom: 5.4 }], [BAR, { x: row.left + 122, y: row.y, zoom: 5.9 }, 'drift']]), async (_t, i) => {
        if (i % 11 === 1 && kinds[(i - 1) / 11]) await cam.evaluate(`void window.__adStage.react('crowd:${2 + (i - 1) / 11}', 6, ${Q(kinds[(i - 1) / 11])})`);
      });
    },
  },

  /* And the boos: the settlement, which pays the ghost of the insult's shot for real, orb by orb, then says why. */
  paid: {
    at: 24, length: 3, stage: { view: 'settled', as: 'Hotel Mario' },
    async run({ cam, box, roll, pathOf, wait, tick }) {
      await cam.move(1439, 809);
      /* The screen drawn afresh, so its orbs begin again: one fills each second, and the second of them on the song's bar. */
      await cam.evaluate(`window.__adStage.show('settled')`);
      await wait(`document.querySelector('.kb-settled-orbs') !== null`, 'the settlement drawn'); await tick(30);
      const orbs = await box(`document.querySelector('.kb-settled-orbs')`), move = await box(`document.querySelector('.kb-settled-move')`), rank = await box(`document.querySelector('.kb-settled-rank')`);
      const near = { x: orbs.left + 285, y: (orbs.top + move.bottom) / 2, zoom: 2.25 };
      await roll(pathOf([[0, near], [1.35, { ...near, zoom: 2.4 }, 'drift'], [2.05, { x: (orbs.left + rank.right) / 2, y: rank.y + 30, zoom: 1.06 }, 'glide'], [3, { x: (orbs.left + rank.right) / 2, y: rank.y + 30, zoom: 1.1 }, 'drift']]));
    },
  },

  /* A Booster bought, torn open, and its last card turned over gold: one purchase, filmed in three. */
  buy: {
    at: 28.5, length: BAR, story: MACHINE,
    async run({ cam, roll, box, pathOf, tick }) {
      const slot = await box(button(SLOT));
      await cam.move(slot.x, slot.y); await tick(4); await cam.press(); await tick(4); await cam.release(); await tick(40);
      const buy = await box(button(BUY));
      const path = glide({ x: slot.x, y: slot.y }, { x: buy.x + 10, y: buy.y + 6 }, 0.7, { seed: 12 });
      await roll(pathOf([[0, { x: slot.x + 90, y: slot.y + 10, zoom: 2.7 }], [0.85, { x: buy.x - 10, y: buy.y - 20, zoom: 3.8 }, 'glide'], [BAR, { x: buy.x, y: buy.y - 8, zoom: 4.8 }, 'push']]),
        async (t, i) => { await along(cam, path, Math.min(t, 0.75), 0.05); await pressAt(cam, i, 78); });
    },
  },
  tear: {
    at: 30, length: BAR, story: MACHINE,
    async run({ roll, pathOf, tick, ...page }) {
      await bought(page, tick); await tick(16);
      await roll(pathOf([[0, { x: 720, y: 300, zoom: 3.6 }], [0.55, { x: 720, y: 306, zoom: 3 }, 'drift'], [BAR, { x: 720, y: 330, zoom: 1.55 }, 'glide']]));
    },
  },
  /* The pack's first four, a beat each, and then the gold one. */
  flip0: flip(0), flip1: flip(1), flip2: flip(2), flip3: flip(3),
  hit: {
    at: 33, length: BAR, story: MACHINE,
    async run({ cam, roll, pathOf, tick, box }) {
      await bought({ cam, box }, tick); await tick(165);
      for (let n = 0; n < 4; n++) { await press({ cam, box }, tick, TURN); await tick(50); }
      await turnWhole(cam, tick); await tick(28);
      /* A little higher than the rest, for the gold tag over it. */
      await roll(pathOf([[0, { ...TURNED, y: 268, zoom: 1.3 }], [BAR, { ...TURNED, y: 268, zoom: 1.54 }, 'push']]));
    },
  },

  /* Chadluminum's answer, whole in the frame, as the foil lands on it. */
  burn: {
    at: 36, length: 3, stage: { view: 'thread', as: 'Snuckles', look: 'midnight' },
    async run({ cam, words, scrollTo, roll, pathOf, wait, box, tick }) {
      await cam.move(1300, 420);
      await scrollTo(6, 170);
      await play(cam, 'Reply Guy', 6, 'feelin-fab');
      await wait(HIT(6), 'the first foil landed'); await wait(GONE(6), 'its landing over');
      await play(cam, 'Snuckles', 6, 'feelin-fab');
      await wait(HIT(6), 'the second foil landed'); await tick(3);
      const card = await box(LANDING(6));
      const said1 = await words(said(6), 'Big talk'), end = await words(said(6), 'one night.'), main = await box(`${post(6)}.querySelector('.kb-act-main')`);
      const middle = (said1.left + end.right) / 2, y = said1.y, whole = 1440 / (end.right - said1.left + 70);
      const sweep = glide({ x: main.left + 30, y: y + 60 }, { x: main.right - 60, y: y + 50 }, 2.9, { seed: 21 });
      await roll(pathOf([[0, { x: card.x, y: card.y, zoom: 1.75 }], [0.5, { x: card.x, y: card.y, zoom: 1.85 }, 'drift'], [1.15, { x: middle, y: y + 66, zoom: whole * 0.9 }, 'glide'], [3, { x: middle, y: y + 44, zoom: whole }, 'drift']]), async (t) => along(cam, sweep, t, 0));
    },
  },
  /* A whole thread of it, down the page. */
  glam: {
    at: 39, length: BAR, deck: { look: 'hot-rod', view: 'thread:1', world: 'snapshot', as: 'accountant' },
    async run({ cam, scrollTo, roll, pathOf, wait, tick, box }) {
      await cam.move(1300, 500);
      await scrollTo(1, 120);
      await cam.evaluate(`window.__deckTake.play({ seat: 'tweener', card: 'feelin-glam', seq: 1, thread: 1, reach: 'thread' })`);
      await wait(HIT(1), 'the glitter landed'); await wait(GONE(1), 'its landing over'); await tick(20);
      const main = await box(`${post(1)}.querySelector('.kb-act-main')`), sweep = glide({ x: main.left + 40, y: 250 }, { x: main.left + 700, y: 420 }, 1.5, { seed: 22 });
      const top = await cam.evaluate(`document.scrollingElement.scrollTop`);
      await roll(pathOf([[0, { x: 560, y: 330, zoom: 2 }], [BAR, { x: 580, y: 350, zoom: 1.85 }, 'drift']]), async (t) => {
        const u = Math.min(1, t / BAR), e = u * u * (3 - 2 * u);
        await cam.evaluate(`document.scrollingElement.scrollTop = ${top + 620 * e}`);
        await along(cam, sweep, t, 0);
      });
    },
  },

  /* The song comes back on a chair, in that same post: three of them, and then the post itself is folded away under them. Four pictures in one take. */
  chair0: chair(0), chair1: chair(1), chair2: chair(2),
  fold: {
    at: 44.25, length: 6 * BEAT, stage: BURIED,
    async run(page) {
      const { cam, roll, wait, tick, box } = page;
      await foiled(page);
      for (let n = 0; n < 3; n++) { await thrown(page, n); await tick(45); }
      await play(cam, 'Mrs. Hooligan', 6, 'below-the-fold'); await wait(HIT(6), 'the fold played'); await tick(6);
      const card = await box(LANDING(6)), wide = { x: card.x, y: card.y, zoom: 1.75 };
      const FOLDED = `${post(6)}.querySelector('.kb-fold-toggle')?.getAttribute('aria-expanded') === 'false'`;
      let shut = null, bar = null;
      await roll((t) => {
        if (!bar) return wide;
        const since = Math.round(t * 60) - shut, u = Math.min(1, since / 34), e = u * u * (3 - 2 * u), rest = Math.max(0, since - 34) / 60;
        return { x: wide.x + (bar.x - wide.x) * e, y: wide.y + (bar.y - wide.y) * e, zoom: wide.zoom + (1.17 - wide.zoom) * e + rest * 0.05 };
      }, async (_t, i) => {
        if (shut === null && await cam.evaluate(FOLDED)) { shut = i; console.log(`fold: it shuts on frame ${i}`); }
        if (shut !== null && i === shut + 1) { const b = await box(`${post(6)}.querySelector('.kb-fold-toggle')`); bar = { x: b.right + 24 - 720 / 1.17, y: b.y + 40 }; }
      });
    },
  },

  /* The author peels a correction off his own words: the tightest shot in the ad. */
  peel: {
    at: 46.5, length: BAR, stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' },
    async run({ cam, scrollTo, roll, wait, tick, box, grip = { zoom: 6.4, more: 0.7, top: 250 } }) {
      await scrollTo(5, grip.top);
      /* A day old by the backend's clock, since tape is stuck on for the author until then. */
      await cam.evaluate(`window.__adStage.fake.clock.advance(-25 * 3600e3)`);
      await play(cam, 'Chadluminum', 5, 'autocorrect', { config: { phrase: 'put that thumbs up', replacement: 'do the Mario' } });
      await cam.evaluate(`window.__adStage.fake.clock.advance(25 * 3600e3)`);
      await wait(HIT(5), 'the tape landed'); await wait(GONE(5), 'its landing over'); await tick(30);
      const strip = await box(`${post(5)}.querySelector('.dw-ac-hit')`);
      const from = { x: strip.left + 5, y: strip.y }, PULL = 84;
      await cam.move(from.x, from.y); await tick(4); await cam.press(); await tick(72);
      const at = (t) => Math.min(strip.w + 46, PULL * t);
      let hand = from.x;
      await roll((t) => ({ x: hand + 24 - 10 * t, y: strip.y - 6, zoom: grip.zoom + grip.more * t }), async (t) => { hand = from.x + at(t); await cam.move(hand, from.y + (at(t) / strip.w) * 6 + Math.sin(t * 9)); });
      await cam.release();
    },
  },

  whoops: {
    at: 48, length: 2 * BEAT, stage: { view: 'thread', as: 'Snuckles', look: 'house', mode: 'light' },
    async run({ cam, words, scrollTo, roll, pathOf, wait, tick }) {
      await cam.move(1400, 790);
      await scrollTo(3, 170);
      await play(cam, 'Chadluminum', 3, 'whoops', { config: { color: '#e8402a', seed: 1 } });
      await wait(HIT(3), 'the ink played'); await tick(FLOOD);
      const w = await words(said(3), 'LOOK LIKE THIS');
      await roll(pathOf([[0, { x: w.x - 60, y: w.y + 90, zoom: 2.4 }], [2 * BEAT, { x: w.x - 60, y: w.y + 80, zoom: 2.8 }]]));
    },
  },

  graffiti: {
    at: 48.75, length: 2 * BEAT, deck: { look: 'hot-rod', view: 'thread:8', world: 'snapshot', as: 'roboto' },
    async run({ cam, scrollTo, roll, pathOf, wait, tick, box }) {
      await cam.move(1400, 790);
      await scrollTo(1, 120);
      const wall = await box(`${post(1)}.querySelector('.kb-act-main')`), em = await cam.evaluate(`parseFloat(getComputedStyle(${said(1)}).fontSize)`);
      const draws = wallOf({ w: Math.round((wall.w / em) * 100) / 100, h: Math.round((wall.h / em) * 100) / 100 });
      await grown({ cam, wait, tick }, draws);
      await roll(pathOf([[0, { x: wall.x + 60, y: wall.y, zoom: 2.1 }], [2 * BEAT, { x: wall.x + 160, y: wall.y, zoom: 2.75 }]]));
    },
  },

  adflock: {
    at: 49.5, length: 2 * BEAT, deck: { look: 'midnight', view: 'thread:2', world: 'snapshot', as: 'accountant', chance: 'adflock-517419', seed: '15-adflock' },
    async run({ cam, scrollTo, roll, pathOf, wait, box }) {
      await cam.move(1400, 790);
      await scrollTo(1, 60);
      await cam.evaluate(`window.__deckTake.play({ seat: 'accountant', card: 'adflock', seq: 1, thread: 2 })`);
      await wait(`document.querySelectorAll('.dw-ad').length >= 5`, 'five windows up', 8);
      const main = await box(`${post(1)}.querySelector('.kb-act-main')`);
      await roll(pathOf([[0, { x: main.x - 60, y: main.top + 170, zoom: 2.3 }], [2 * BEAT, { x: main.x, y: main.top + 200, zoom: 1.7 }]]));
    },
  },

  /* A reader opens it: the drumroll's lights, the halves away in confetti, and what was under it. */
  curtains: {
    at: 50.25, length: 6 * BEAT, stage: { view: 'thread', as: 'Snuckles', look: 'fan-site' },
    async run({ cam, words, scrollTo, roll, pathOf, wait, box, tick }) {
      await cam.move(1400, 790);
      await scrollTo(9, 150);
      await play(cam, 'Reply Guy', 9, 'its-curtains', { config: { fabric: 'red' } });
      await wait(HIT(9), 'the curtain played'); await wait(GONE(9), 'its landing over'); await tick(20);
      const main = await box(`${post(9)}.querySelector('[data-dw-curtain]')`), under = await words(said(9), 'After analyzing');
      const at = { x: main.x + 20, y: main.y + 30 }, path = glide({ x: main.x + 260, y: main.bottom - 20 }, at, 0.3, { seed: 23 });
      await cam.move(main.x + 260, main.bottom - 20); await tick(24);
      await roll(pathOf([[0, { x: main.x, y: main.y, zoom: 1.55 }], [0.55, { x: main.x, y: main.y, zoom: 1.7 }, 'glide'], [1.15, { x: main.x, y: main.y, zoom: 1.62 }, 'drift'], [6 * BEAT, { x: under.left - 24 + 720 / 1.34, y: under.y + 220, zoom: 1.34 }, 'glide']]),
        async (t, i) => { await along(cam, path, Math.min(t, 0.3), 0); await pressAt(cam, i, 33); });
    },
  },

  /* FanGaME's face, down to what he is. */
  boss: {
    at: 54, length: 3 * BEAT, stage: { view: 'staff', as: 'Snuckles', look: 'midnight' },
    async run({ cam, scrollTo, roll, pathOf, box }) {
      await cam.move(1400, 790);
      await scrollTo(2, 130);
      const face = await box(`${post(2)}.querySelector('.kb-postbit-avatar')`), core = await box(`${post(2)}.querySelector('.kb-group-bar')`);
      await roll(pathOf([[0, { x: face.x + 8, y: face.top + face.h * 0.43, zoom: 6 }], [0.42, { x: face.x + 8, y: face.top + face.h * 0.45, zoom: 6.5 }, 'drift'], [3 * BEAT, { x: core.x, y: core.y - 6, zoom: 7.6 }, 'glide']]));
    },
  },
  robot: {
    at: 55.125, length: 6 * BEAT, stage: { view: 'staff', as: 'Snuckles', look: 'midnight' },
    async run({ cam, scrollTo, roll, pathOf, box, words, tick }) {
      await cam.move(1400, 790);
      await scrollTo(3, 90);
      const w = await words(said(3), 'Replay Value: high.');
      if (w.y > 560) { await cam.evaluate(`document.scrollingElement.scrollTop += ${Math.round(w.y - 480)}`); await tick(20); }
      const start = await words(said(3), 'Replay Value: high.'), end = await words(said(3), 'finished this thread.');
      const face = await box(`${post(3)}.querySelector('.kb-postbit-avatar')`);
      const zoom = Math.min(4.4, 1440 / (end.right - start.left + 50)), x = (start.left + end.right) / 2;
      await roll(pathOf([[0, { x: face.x + 6, y: face.top + 60, zoom: 5.4 }], [0.4, { x: face.x + 6, y: face.top + 62, zoom: 5.7 }, 'drift'], [0.8, { x, y: start.y, zoom }, 'glide'], [6 * BEAT, { x: x + 6, y: start.y, zoom: zoom * 1.08 }, 'drift']]));
    },
  },
  /* The Boss's move, as the thread's band tells it. */
  move: {
    at: 57.375, length: 11 * BEAT, stage: { view: 'move', as: 'Snuckles', look: 'house', mode: 'light' },
    async run({ cam, roll, pathOf, tick }) {
      await cam.move(1400, 790);
      /* The thread's title over its band; the band's entrance starts once it has been in the window for a moment. */
      await cam.evaluate(`document.scrollingElement.scrollTop += document.querySelector('.kb-event-window').getBoundingClientRect().top - 150`);
      await tick(17);
      await roll(pathOf([[0, { x: 690, y: 376, zoom: 1.2 }], [11 * BEAT, { x: 598, y: 400, zoom: 1.4 }, 'drift']]));
    },
  },

  exit: line(63, BAR, { stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' } }, 10, { ease: 'glide' }),

  /* His warn thermometer climbs, filing by filing, and on the song's crash it bursts, his badge above it and his own HUD under it saying what that means. */
  warnings: {
    at: 64.5, length: 3, stage: { view: 'thread', as: 'Snuckles', look: 'midnight', warned: 2 },
    run: (page) => warned(page, 590, (bar) => [[0, { x: bar.x + 10, y: bar.y, zoom: 6.2 }], [0.9, { x: bar.x + 4, y: bar.y, zoom: 7.2 }, 'drift'], [1.4, { x: bar.x + 50, y: bar.y + 58, zoom: 3.2 }, 'glide'], [3, { x: bar.x + 42, y: bar.y + 57, zoom: 3.5 }, 'push']]),
  },

  rankings: {
    at: 69, length: 2 * BEAT, stage: { view: 'season', as: 'Snuckles' },
    async run({ cam, roll, pathOf, box, tick }) {
      await cam.move(1400, 790);
      await cam.evaluate(`document.scrollingElement.scrollTop += 220`); await tick(20);
      const row = (n) => box(`document.querySelectorAll('main tbody tr')[${n}]`), first = await row(0), last = await row(4);
      await roll(pathOf([[0, { x: first.left + 235, y: last.y - 10, zoom: 3 }], [2 * BEAT, { x: first.left + 185, y: first.y + 16, zoom: 3.9 }]]));
    },
  },
  trophy: {
    at: 69.75, length: 2 * BEAT, stage: { view: 'profile:Hotel Mario', as: 'Hotel Mario', look: 'house', mode: 'light' },
    async run({ cam, roll, pathOf, box, tick }) {
      await cam.move(1400, 790);
      await cam.evaluate(`document.scrollingElement.scrollTop += 420`); await tick(20);
      const cup = await box(`document.querySelector('.kb-trophy')`), name = await box(`document.querySelector('.kb-trophy-name')`);
      await roll(pathOf([[0, { x: cup.x + 40, y: cup.y, zoom: 9 }], [2 * BEAT, { x: (cup.left + name.right) / 2, y: cup.y, zoom: 5.6 }]]));
    },
  },
  /* Everybody the film has shown arguing turns out to be one player's, and every one of them is banned: down the page, mask by mask. */
  banned: {
    at: 70.5, length: 3, stage: { view: 'characters', as: 'Hotel Mario', banned: 'Hotel Mario,Snuckles,Chadluminum,Serious Deer,Reply Guy,Spritey' },
    async run({ cam, roll, pathOf, box }) {
      await cam.move(1400, 790);
      const CARD = (n) => `document.querySelectorAll('.kb-roster-card')[${n}]`, one = await box(CARD(0)), two = await box(CARD(3));
      /* Two flicks of the page: to the first three, and to the rest. */
      const flick = (t, from) => { const u = Math.max(0, Math.min(1, (t - from) / 0.5)); return 1 - (1 - u) ** 3; };
      const a = one.y - 420, b = two.y - 420, top = await cam.evaluate('document.scrollingElement.scrollTop');
      await roll(pathOf([[0, { x: 560, y: 470, zoom: 1.3 }], [3, { x: 540, y: 462, zoom: 1.42 }, 'drift']]), async (t) => { await cam.evaluate(`document.scrollingElement.scrollTop = ${top} + ${a * flick(t, 0.5) + (b - a) * flick(t, 1.4)}`); });
    },
  },
  /* The desktop's joke again: a hand that cannot choose. */
  choice: {
    at: 75, length: BAR, stage: { view: 'thread', as: 'Snuckles', look: 'midnight' },
    async run({ cam, box, scrollTo, roll, tick, wait, finger, picker = { zoom: 3.4, to: 5.2, lean: 0.65, top: 150 } }) {
      await scrollTo(6, picker.top);
      const react = await box(`${post(6)}.querySelector('.kb-react-button')`);
      await cam.move(react.x, react.y); await tick(4); await cam.press(); await tick(4); await cam.release();
      const KIND = (name) => `[...document.querySelectorAll('.kb-picker-kind')].find((b) => b.getAttribute('aria-label')?.startsWith(${Q(name)}))`;
      await wait(`Boolean(${KIND('Tomato')})`, 'the picker open'); await tick(40); await finger(true);
      const heart = await box(KIND('Heart')), tomato = await box(KIND('Tomato'));
      const spot = (b) => ({ x: b.x + 5, y: b.y + 7 });
      const start = { x: (heart.x + tomato.x) / 2, y: (heart.y + tomato.y) / 2 + 50 };
      const legs = [[0, 0.34, start, spot(heart)], [0.46, 0.36, spot(heart), spot(tomato)], [0.92, 0.3, spot(tomato), spot(heart)]].map(([from, s, a, b], n) => ({ from, s, path: glide(a, b, s, { seed: 40 + n }) }));
      let hand = start;
      const at = (t) => { const leg = legs.findLast((l) => t >= l.from), p = leg.path.at(Math.min(leg.s, t - leg.from)), quiver = t > 1.22 ? 1.6 : 0.35; return { x: p.x + Math.sin(t * 95) * quiver, y: p.y + Math.cos(t * 83) * quiver }; };
      await cam.move(start.x, start.y); await tick(2);
      const middle = { x: (heart.x + tomato.x) / 2, y: (heart.y + tomato.y) / 2 };
      await roll((t) => { const u = Math.min(1, t / BAR), lean = picker.lean - 0.3 * (1 - u); return { x: middle.x + (hand.x - middle.x) * lean, y: middle.y + (hand.y - middle.y) * lean + 6, zoom: picker.zoom * (picker.to / picker.zoom) ** u }; }, async (t) => { hand = at(t); await cam.move(hand.x, hand.y); });
    },
  },

  storm1: storm(78, 4), storm2: storm(79.5, 8), storm3: storm(81, 12), storm4: storm(82.5, 12),
  /* The name, as the Effects Deck ends on it. */
  end: {
    at: 84, length: 8, deck: { view: 'end' },
    async run({ cam, roll, wait }) {
      await cam.move(1439, 809);
      await cam.evaluate(`window.__kbDeck.show('end')`);
      await wait(`document.querySelector('.kb-deck-end') !== null`, 'the name drawn');
      await roll(() => null);
    },
  },
};
/** The text cards, filmed as shots of their own: `card0` on. */
for (const [n, card] of CARDS.entries()) {
  SHOTS[card.id ?? `card${n}`] = {
    short: card.short, at: card.at, length: card.to - card.at, card, stage: { view: `card:${n}`, as: 'Hotel Mario' },
    async run({ cam, roll, tick }) {
      await cam.move(1439, 809); await tick(30);
      await cam.evaluate(`window.__adStage.show('card:${n}')`);
      await roll(() => null);
    },
  };
}
