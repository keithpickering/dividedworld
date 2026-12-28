/**
 * The short ad's shots as a phone shows them, for the portrait film: by name, what differs from `shots.mjs`. A shot keeps its place in the song, its length
 * and its story; here it gets a window of a phone's width (`css`), a place for the camera and, where the phone draws the thing otherwise, another way to do
 * it. `close.mjs --tall` films these. A shot that is not here is filmed as it is, in the phone's window.
 *
 * What a shot frames keeps clear of the top eighth and the bottom sixth of the picture where it can: a phone's video app lays its own buttons there.
 */
import { glide } from '../../../tools/hype/pointer.mjs';
import { wallOf } from '../../../tools/deck/segments/22-graffiti.mjs';
import {
  BAR, BEAT, BUY, FLOOD, GONE, HIT, LANDING, SLOT, TURN, Q, along, button, foiled, grown, play, post, pressAt, runOf, said, thrown,
  SHOTS,
} from './shots.mjs';

/** The window: a phone 360 px wide, drawn at three times its size, and a wider one for the shots that need the room. */
export const PHONE = { width: 360, height: 640 }, WIDE_PHONE = { width: 432, height: 768 };

/** Where to look, in a window `css`, for all of `boxes` to be in the picture with `pad` px about them, and no nearer than `max`. `up` lifts them in it, a share of its height. */
const fit = (boxes, { css = PHONE, pad = 14, max = 3, up = 0.04 } = {}) => {
  const left = Math.min(...boxes.map((b) => b.left)) - pad, right = Math.max(...boxes.map((b) => b.right)) + pad, top = Math.min(...boxes.map((b) => b.top)) - pad, bottom = Math.max(...boxes.map((b) => b.bottom)) + pad;
  const zoom = Math.max(1, Math.min(max, css.width / (right - left), css.height / (bottom - top)));
  return { x: (left + right) / 2, y: (top + bottom) / 2 + (up * css.height) / zoom, zoom };
};
/** The box of a post's own words, as they are broken into lines. */
const lines = (cam, seq) => cam.evaluate(`(() => { const g = document.createRange(); g.selectNodeContents(${said(seq)}); const r = [...g.getClientRects()].filter((b) => b.width > 1); return { left: Math.min(...r.map((b) => b.left)), right: Math.max(...r.map((b) => b.right)), top: Math.min(...r.map((b) => b.top)), bottom: Math.max(...r.map((b) => b.bottom)) }; })()`);
const face = (seq) => `${post(seq)}.querySelector('.kb-postbit-avatar')`, main = (seq) => `${post(seq)}.querySelector('.kb-act-main')`;
const by = (at, zoom) => ({ ...at, zoom: Math.max(1, at.zoom * zoom) });
/** The hand put away: a finger that touches nothing is not in the picture. */
const away = (cam) => cam.move(-60, -60);

/** A post's author over their words, then on into the words. */
const line = (seq, ease = 'late') => ({
  async run({ cam, box, scrollTo, roll, pathOf, length }) {
    await away(cam);
    await scrollTo(seq, 170);
    const who = await box(face(seq)), what = await lines(cam, seq), name = { left: who.left, right: who.right + 120, top: who.top, bottom: who.bottom };
    const a = fit([name, what], { max: 1.9 }), b = fit([what], { pad: 12, max: 2.7, up: 0.02 });
    await roll(pathOf([[0, a], [length, b.zoom > a.zoom * 1.08 ? b : by(a, 1.08), ease]]));
  },
});
/** What is on one post, filling the width: the post's own box, from `from` times its fit to `to`. */
const on = (seq, box, from, to, { up = 0.03 } = {}) => { const at = fit([box], { pad: 2, up }); return [by(at, from), by(at, to)]; };

const flip = (n) => ({
  async run({ cam, roll, tick, box }) {
    await bought({ cam, box }, tick); await tick(165);
    for (let k = 0; k < n; k++) { await turn(cam, tick); await tick(65); }
    await whole(cam); await turn(cam, tick); await tick(n > 0 ? 25 : 3);
    const card = await box(`document.querySelector('.kb-opening-stage')`);
    await roll((t) => ({ x: card.x, y: card.y + 14, zoom: [1.03, 1.05, 1.03, 1.05][n] * (1 + 0.05 * t / BEAT) }));
  },
});
/** A press on a button wherever the page has it: a phone's page is long, and the button may be off the window. */
const push = (cam, name) => cam.evaluate(`${button(name)}.click()`);
const turn = async (cam, tick) => { await push(cam, TURN); await tick(4); };
const whole = (cam) => cam.evaluate(`document.querySelector('.kb-opening').scrollTop = 170`);
const bought = async ({ cam }, tick) => { await away(cam); await push(cam, SLOT); await tick(40); await push(cam, BUY); };

const chair = (n) => ({
  async run(page) {
    await foiled({ ...page, top: 60 });
    for (let k = 0; k < n; k++) { await thrown(page, k); await page.tick(45); }
    await thrown(page, n);
    const all = await page.box(main(6)), [a, b] = on(6, all, ...[[1.35, 1.6], [1.2, 1.35], [1, 1.08]][n]);
    const x = [all.left + 130, all.right - 130, all.x][n];
    await page.roll((t) => { const u = 1 - (1 - t / (2 * BEAT)) ** 2; return { x, y: a.y - 20 * (1 - n / 2), zoom: a.zoom + (b.zoom - a.zoom) * u }; });
  },
});
/** The run of posts: every third a face alone, and the rest a post's head over its words. */
const storm = (name) => runOf(name, async ({ cam, box }, seq, n, count) => {
  const who = await box(face(seq));
  if (count > 4 && n % 3 === 2) return { x: who.x, y: who.y, zoom: 4.2 };
  const what = await lines(cam, seq);
  return fit([who, { left: who.left, right: who.left + 210, top: who.top, bottom: who.bottom }, { ...what, bottom: Math.min(what.bottom, what.top + 190) }], { max: 1.7 });
});

const END = `
  .kb-deck-end { --px: calc(100vw / 1200) !important; --up: 420; overflow: hidden; align-items: start !important; }
  .kb-deck-end-card { width: calc(1920 * var(--px)); margin-inline-start: calc(50vw - 960 * var(--px)); height: calc(1080 * var(--px)) !important; margin-block-start: calc(var(--up) * var(--px)); overflow: visible !important; }
  .kb-deck-end-skins { top: calc(-1 * var(--up) * var(--px)) !important; height: calc((390 + var(--up)) * var(--px)) !important; }
  .kb-deck-skin { transform-origin: 50% 100%; }
  .kb-deck-skin > .kb-banner { left: calc(50% - 768 * 2.6 * var(--px)) !important; scale: tan(atan2(calc(5.2 * var(--px)), 1px)) !important; }
  @keyframes kb-deck-skin-open {
    from { clip-path: circle(0 at 50% 100%); }
    to { clip-path: circle(calc(1300 * var(--px)) at 50% 100%); }
  }`;

export const TALL = {
  zombie1: line(1), zombie2: line(2, 'drift'),
  /* The brag, held for a moment; then over to what it leaves out. */
  zombie3: {
    async run({ cam, words, scrollTo, roll, pathOf }) {
      await away(cam);
      await scrollTo(3, 170);
      const brag = await words(said(3), 'I killed 99 zombies'), but = await words(said(3), "but a witch ain't one"), zoom = 344 / (brag.w + 16);
      /* The brag ends at the picture's edge, so nothing of what follows shows before the camera goes to it. */
      const at = (b) => ({ x: b === brag ? b.right + 2 - 180 / zoom : b.x, y: b.y - 6, zoom });
      await roll(pathOf([[0, at(brag)], [0.62, { ...at(brag), y: at(brag).y + 5 }, 'drift'], [1.12, by(at(but), 1.03), 'over'], [BAR, by(at(but), 1.06), 'drift']]));
    },
  },

  /* The classes go by under a thumb, one to a beat. */
  classes: {
    async run({ cam, box, tick, roll }) {
      await away(cam);
      await cam.evaluate(`(() => { document.scrollingElement.scrollTop += document.querySelector('.kb-class-card').getBoundingClientRect().top - 220; const g = document.querySelector('.kb-class-grid'); g.style.scrollSnapType = 'none'; })()`);
      await tick(20);
      const one = await box(`document.querySelector('.kb-class-card')`), two = await box(`document.querySelectorAll('.kb-class-card')[1]`), step = two.left - one.left;
      const at = { x: 180, y: one.top + 150 };
      await roll((t) => ({ ...at, zoom: 1.12 + 0.05 * (t / BAR) }), async (t) => {
        const n = Math.min(3, Math.floor((t + 1e-6) / BEAT)), u = Math.min(1, (t - n * BEAT) / 0.24), e = n === 0 ? 0 : 1 - (1 - u) ** 3;
        await cam.evaluate(`document.querySelector('.kb-class-grid').scrollLeft = ${step * (n === 0 ? 0 : n - 1 + e)}`);
      });
    },
  },

  roster: {
    css: WIDE_PHONE,
    async run({ cam, box, scrollTo, roll, pathOf, finger }) {
      await scrollTo(9, 330);
      const select = await box(`document.querySelector('.kb-hud-select')`), plate = await box(`document.querySelector('.kb-hud-avatar')`);
      const from = { x: select.right + 90, y: select.top - 60 }, path = glide(from, { x: select.x + 24, y: select.y + 4 }, 0.3, { seed: 5 });
      await finger(true); await cam.move(from.x, from.y);
      const up = { x: (plate.left + select.right) / 2, y: select.y - 34, zoom: 2.05 };
      await roll(pathOf([[0, up], [0.36, by(up, 1.05), 'drift'], [BAR, { x: select.x + 20, y: select.y - 150, zoom: 1.62 }, 'push']]), async (t, i) => { await along(cam, path, t, 0); await pressAt(cam, i, 20); });
    },
  },

  /* The insult, read as the eye goes along its lines and lands on the last word; then down to the tomatoes it earns, and out until all they are worth is in the picture. */
  insult: {
    async run({ cam, box, words, scrollTo, roll, pathOf }) {
      await away(cam);
      /* The words, the reactions and the orbs, all in the window at once: the reactions clear of the HUD. */
      await scrollTo(3, 34);
      const [one, two, three] = [await words(said(3), 'OF COURSE YOUR SPRITES LOOK LIKE THIS'), await words(said(3), 'WITH THOSE STEAMBOAT WILLIE ASS'), await words(said(3), 'FINGERS')];
      const row = await box(`${post(3)}.querySelector('.kb-reactions')`), near = 2.3, half = 180 / near;
      const from = (b) => ({ x: b.left + half - 8, y: b.y + 8, zoom: near }), to = (b) => ({ x: b.right - half + 8, y: b.y + 8, zoom: near }), last = { x: three.x + 14, y: three.y, zoom: 3.4 };
      const fill = { x: row.left + 75, y: row.y + 34, zoom: 2.05 }, all = { x: 180, y: 640, zoom: 1 };
      const crowd = [3.75, 4, 4.2, 4.36, 4.5, 4.56, 4.62, 4.68, 4.74, 4.8, 4.88, 4.96, 5.05, 5.15, 5.26, 5.38].map((t) => Math.round(t * 60));
      await roll(pathOf([[0, from(one)], [0.2, from(one), 'drift'], [1.1, to(one), 'over'], [1.42, from(two), 'over'], [2.15, to(two), 'over'], [2.5, last, 'over'], [3.05, by(last, 1.05), 'drift'],
        [3.7, fill, 'glide'], [4.6, by(fill, 1.05), 'drift'], [5.35, by(all, 1.02), 'glide'], [6, all, 'drift']]),
        async (_t, i) => { const n = crowd.indexOf(i); if (n >= 0) await cam.evaluate(`void window.__adStage.react('crowd:${n + 1}', 3, 'tomato')`); });
    },
  },

  /* The joke is new here, so here it is read: along its line, then out, so the words are still there as the cheers come in under them. Half a bar longer than the wide film's (`cuts.mjs`). */
  cheers: {
    length: BAR * 1.5,
    async run({ cam, box, scrollTo, roll, pathOf, tick }) {
      await away(cam);
      await scrollTo(6, 34);
      await cam.evaluate(`window.__adStage.react('crowd:1', 6, 'heart')`);
      await tick(50);
      const row = await box(`${post(6)}.querySelector('.kb-reactions')`), what = await lines(cam, 6), kinds = ['fire', 'heart', 'fire', 'hundred-points', 'heart', 'fire', 'heart'];
      const zoom = 1.3, half = 180 / zoom, y = what.top + 60, all = { x: 180, y: Math.max(320, row.y - 230), zoom: 1 };
      await roll(pathOf([[0, { x: what.left + half - 8, y, zoom }], [0.25, { x: what.left + half - 8, y, zoom }, 'drift'], [1.15, { x: what.right - half + 8, y, zoom }, 'over'], [1.7, all, 'glide'], [2.25, by(all, 1.02), 'drift']]), async (_t, i) => {
        /* They come as the camera does. */
        const n = (i - 72) / 8;
        if (kinds[n]) await cam.evaluate(`void window.__adStage.react('crowd:${2 + n}', 6, ${Q(kinds[n])})`);
      });
    },
  },

  paid: {
    async run({ cam, box, roll, pathOf, wait, tick }) {
      await away(cam);
      await cam.evaluate(`window.__adStage.show('settled')`);
      await wait(`document.querySelector('.kb-settled-orbs') !== null`, 'the settlement drawn');
      await cam.evaluate(`document.scrollingElement.scrollTop += document.querySelector('.kb-settled-orbs').getBoundingClientRect().top - 120`);
      await tick(30);
      const orbs = await box(`document.querySelector('.kb-settled-orbs')`), move = await box(`document.querySelector('.kb-settled-move')`);
      const top = await cam.evaluate(`document.scrollingElement.scrollTop`), near = fit([orbs, move], { pad: 16, max: 1.5, up: 0.02 }), all = { x: 180, y: 320, zoom: 1 };
      await roll(pathOf([[0, near], [1.35, by(near, 1.05), 'drift'], [2.05, all, 'glide'], [3, by(all, 1.03), 'drift']]), async (t) => {
        const u = Math.max(0, Math.min(1, (t - 1.35) / 0.75)), e = u * u * (3 - 2 * u);
        await cam.evaluate(`document.scrollingElement.scrollTop = ${top + 190 * e}`);
      });
    },
  },

  buy: {
    css: WIDE_PHONE,
    async run({ cam, roll, box, pathOf, tick, finger }) {
      /* `void`: the scroll's promise is never kept while the page's clock is stopped. */
      await cam.evaluate(`void ${button(SLOT)}.scrollIntoView({ block: 'center' })`); await tick(20);
      /* The slot's name changes once it is picked, and the button's row grows the page above it a little. */
      const slot = await box(button(SLOT));
      await push(cam, SLOT); await tick(40);
      const top = await cam.evaluate(`document.scrollingElement.scrollTop`), away1 = await box(button(BUY)), down = Math.max(0, away1.y - 380);
      const end = { x: away1.x + 40, y: away1.y - down + 6 };
      await finger(true); await cam.move(slot.x + 10, slot.y + 20);
      const path = glide({ x: slot.x + 10, y: slot.y + 20 }, end, 0.7, { seed: 12 });
      await roll(pathOf([[0, { x: 216, y: 384, zoom: 1 }], [0.85, { x: 216, y: 384, zoom: 1 }, 'glide'], [BAR, { x: away1.x, y: end.y - 14, zoom: 1.22 }, 'push']]), async (t, i) => {
        const u = Math.min(1, t / 0.8), e = u * u * (3 - 2 * u);
        await cam.evaluate(`document.scrollingElement.scrollTop = ${top + down * e}`);
        await along(cam, path, Math.min(t, 0.75), 0.05); await pressAt(cam, i, 78);
      });
    },
  },
  tear: {
    async run({ roll, pathOf, tick, ...page }) {
      await bought(page, tick); await tick(16);
      await roll(pathOf([[0, { x: 180, y: 285, zoom: 1.75 }], [0.55, { x: 180, y: 290, zoom: 1.5 }, 'drift'], [BAR, { x: 180, y: 320, zoom: 1.02 }, 'glide']]));
    },
  },
  flip0: flip(0), flip1: flip(1), flip2: flip(2), flip3: flip(3),
  hit: {
    async run({ cam, roll, pathOf, tick, box }) {
      await bought({ cam, box }, tick); await tick(165);
      for (let n = 0; n < 4; n++) { await turn(cam, tick); await tick(50); }
      await cam.evaluate(`document.querySelector('.kb-opening').scrollTop = 130`); await turn(cam, tick); await tick(28);
      const card = await box(`document.querySelector('.kb-opening-stage')`);
      await roll(pathOf([[0, { x: card.x, y: card.y, zoom: 1 }], [BAR, { x: card.x, y: card.y, zoom: 1.12 }, 'push']]));
    },
  },

  burn: {
    async run({ cam, scrollTo, roll, pathOf, wait, box, tick }) {
      await away(cam);
      await scrollTo(6, 60);
      await play(cam, 'Reply Guy', 6, 'feelin-fab'); await wait(HIT(6), 'the first foil landed'); await wait(GONE(6), 'its landing over');
      await play(cam, 'Snuckles', 6, 'feelin-fab'); await wait(HIT(6), 'the second foil landed'); await tick(3);
      const card = await box(LANDING(6)), all = await box(main(6)), what = await lines(cam, 6), [, near] = on(6, all, 1, 1.04);
      const close = { x: card.x, y: card.y, zoom: 1.45 }, sweep = glide({ x: all.left + 20, y: what.bottom + 30 }, { x: all.right - 20, y: what.bottom + 60 }, 2.9, { seed: 21 });
      await roll(pathOf([[0, close], [0.5, by(close, 1.06), 'drift'], [1.15, { x: 180, y: what.top + 130, zoom: 1.32 }, 'glide'], [3, { ...near, zoom: 1 }, 'drift']]), async (t) => along(cam, sweep, t, 0));
    },
  },
  glam: {
    async run({ cam, scrollTo, roll, pathOf, wait, tick, box }) {
      await away(cam);
      await scrollTo(1, 60);
      await cam.evaluate(`window.__deckTake.play({ seat: 'tweener', card: 'feelin-glam', seq: 1, thread: 1, reach: 'thread' })`);
      await wait(HIT(1), 'the glitter landed'); await wait(GONE(1), 'its landing over'); await tick(20);
      const all = await box(main(1)), sweep = glide({ x: all.left + 20, y: 220 }, { x: all.right - 20, y: 400 }, 1.5, { seed: 22 }), top = await cam.evaluate(`document.scrollingElement.scrollTop`);
      await roll(pathOf([[0, { x: 180, y: 300, zoom: 1.12 }], [BAR, { x: 180, y: 310, zoom: 1.04 }, 'drift']]), async (t) => {
        const u = Math.min(1, t / BAR), e = u * u * (3 - 2 * u);
        await cam.evaluate(`document.scrollingElement.scrollTop = ${top + 620 * e}`);
        await along(cam, sweep, t, 0);
      });
    },
  },

  chair0: chair(0), chair1: chair(1), chair2: chair(2),
  fold: {
    async run(page) {
      const { cam, roll, wait, tick, box } = page;
      await foiled({ ...page, top: 60 });
      for (let n = 0; n < 3; n++) { await thrown(page, n); await tick(45); }
      await play(cam, 'Mrs. Hooligan', 6, 'below-the-fold'); await wait(HIT(6), 'the fold played'); await tick(6);
      const card = await box(LANDING(6)), wide = { x: card.x, y: card.y, zoom: 1.45 };
      const FOLDED = `${post(6)}.querySelector('.kb-fold-toggle')?.getAttribute('aria-expanded') === 'false'`;
      let shut = null, bar = null;
      await roll((t) => {
        if (!bar) return wide;
        const u = Math.min(1, (Math.round(t * 60) - shut) / 34), e = u * u * (3 - 2 * u);
        return { x: wide.x + (180 - wide.x) * e, y: wide.y + (bar - wide.y) * e, zoom: wide.zoom + (1.02 - wide.zoom) * e };
      }, async (_t, i) => {
        if (shut === null && await cam.evaluate(FOLDED)) shut = i;
        if (shut !== null && i === shut + 1) bar = (await box(`${post(6)}.querySelector('.kb-fold-toggle')`)).y + 30;
      });
    },
  },

  peel: { grip: { zoom: 2.9, more: 0.35, top: 60 } },

  whoops: {
    async run({ cam, scrollTo, roll, pathOf, wait, tick, box }) {
      await away(cam);
      await scrollTo(3, 60);
      await play(cam, 'Chadluminum', 3, 'whoops', { config: { color: '#e8402a', seed: 1 } }); await wait(HIT(3), 'the ink played'); await tick(FLOOD);
      const [a, b] = on(3, await box(main(3)), 1, 1.12);
      await roll(pathOf([[0, a], [2 * BEAT, b]]));
    },
  },
  graffiti: {
    async run({ cam, scrollTo, roll, pathOf, wait, tick, box }) {
      await away(cam);
      await scrollTo(1, 60);
      const wall = await box(main(1)), em = await cam.evaluate(`parseFloat(getComputedStyle(${said(1)}).fontSize)`);
      const draws = wallOf({ w: Math.round((wall.w / em) * 100) / 100, h: Math.round((wall.h / em) * 100) / 100 });
      /* A phone's wall is smaller, and a wall takes only so much paint: the last two hands have no room. */
      await grown({ cam, wait, tick }, draws.slice(0, -2));
      const [a, b] = on(1, wall, 1, 1.14);
      await roll(pathOf([[0, a], [2 * BEAT, b]]));
    },
  },
  adflock: {
    async run({ cam, scrollTo, roll, pathOf, wait, tick, box }) {
      await away(cam);
      await scrollTo(1, -75);
      await cam.evaluate(`window.__deckTake.play({ seat: 'accountant', card: 'adflock', seq: 1, thread: 2 })`);
      await wait(`document.querySelectorAll('.dw-ad').length >= 2`, 'the windows up', 8);
      await tick(40);
      const [a, b] = on(1, await box(main(1)), 1.2, 1);
      await roll(pathOf([[0, a], [2 * BEAT, b]]));
    },
  },
  curtains: {
    async run({ cam, scrollTo, roll, pathOf, wait, box, tick, finger }) {
      await away(cam);
      await scrollTo(9, 60);
      await play(cam, 'Reply Guy', 9, 'its-curtains', { config: { fabric: 'red' } });
      await wait(HIT(9), 'the curtain played'); await wait(GONE(9), 'its landing over'); await tick(20);
      const all = await box(`${post(9)}.querySelector('[data-dw-curtain]')`), [a, b] = on(9, all, 1, 1.08);
      const at = { x: all.x + 14, y: all.y + 20 }, from = { x: all.right - 30, y: all.bottom + 60 }, path = glide(from, at, 0.3, { seed: 23 });
      await cam.move(from.x, from.y); await tick(24);
      await roll(pathOf([[0, a], [0.55, b, 'glide'], [1.15, by(a, 1.04), 'drift'], [6 * BEAT, a, 'glide']]),
        async (t, i) => { if (i === 0) await finger(true); await along(cam, path, Math.min(t, 0.3), 0); await pressAt(cam, i, 33); if (i === 50) await finger(false); });
    },
  },

  boss: {
    async run({ cam, scrollTo, roll, pathOf, box }) {
      await away(cam);
      await scrollTo(2, 200);
      const who = await box(face(2)), core = await box(`${post(2)}.querySelector('.kb-group-bar')`);
      await roll(pathOf([[0, { x: who.x, y: who.top + who.h * 0.45, zoom: 5 }], [0.42, { x: who.x, y: who.top + who.h * 0.45, zoom: 5.4 }, 'drift'], [3 * BEAT, { x: core.left + 121, y: core.y, zoom: 1.38 }, 'glide']]));
    },
  },
  robot: {
    async run({ cam, scrollTo, roll, pathOf, box, words, tick }) {
      await away(cam);
      await scrollTo(3, 200);
      const who = await box(face(3)), start = await words(said(3), 'Replay Value: high.'), end = await words(said(3), 'finished this thread.');
      /* From its face down to its verdict: the page is run down under a still camera, as a thumb would. */
      const top = await cam.evaluate(`document.scrollingElement.scrollTop`), down = start.top - 250;
      const verdict = { x: 180, y: 262 + (end.bottom - start.top) / 2, zoom: 1.06 };
      await tick(4);
      await roll(pathOf([[0, { x: who.x, y: who.y, zoom: 4.6 }], [0.4, { x: who.x, y: who.y, zoom: 4.9 }, 'drift'], [0.8, verdict, 'glide'], [6 * BEAT, by(verdict, 1.05), 'drift']]), async (t) => {
        const u = Math.max(0, Math.min(1, (t - 0.4) / 0.45)), e = u * u * (3 - 2 * u);
        await cam.evaluate(`document.scrollingElement.scrollTop = ${top + down * e}`);
      });
    },
  },
  move: {
    async run({ cam, roll, pathOf, tick, box }) {
      await away(cam);
      await cam.evaluate(`document.scrollingElement.scrollTop += document.querySelector('.kb-event-window').getBoundingClientRect().top - 54`);
      await tick(17);
      const band = await box(`document.querySelector('.kb-event-window')`);
      await roll(pathOf([[0, { x: 180, y: band.y + 10, zoom: 1 }], [11 * BEAT, { x: 180, y: band.y + 10, zoom: 1.08 }, 'drift']]));
    },
  },
  exit: line(10, 'glide'),

  warnings: {
    css: WIDE_PHONE,
    async run({ cam, scrollTo, roll, pathOf, box, wait }) {
      await away(cam);
      const TOP = 300;
      await scrollTo(10, TOP);
      const bar = await box(`${post(10)}.querySelector('.kb-postbit-warn')`), who = await box(`document.querySelector('.kb-hud-avatar')`), name = await box(`document.querySelector('.kb-hud-select')`);
      const filed = { 9: 4, 20: 6, 31: 8, 43: 10 }, BAN = 81, at = { x: bar.x + 4, y: bar.y - 8 }, hud = { x: (who.left + name.right) / 2, y: who.y };
      await roll(pathOf([[0, { ...at, zoom: 2.4 }], [0.72, { ...at, zoom: 3 }, 'drift'], [1, { ...at, zoom: 3.1 }, 'drift'], [1.42, { ...hud, zoom: 1.75 }, 'glide'], [3, { ...hud, zoom: 2.1 }, 'push']]), async (_t, i) => {
        if (i === BAN) await cam.evaluate(`window.__adStage.ban('Snuckles')`);
        if (!filed[i]) return;
        await cam.evaluate(`(() => { window.__adStage.warn('Snuckles', 2); window.__adStage.show('thread'); })()`);
        await wait(`(() => { const e = ${post(10)}?.querySelector('.kb-postbit-warn'); return e !== null && e !== undefined && e.getAttribute('aria-label') === 'Warnings: ${filed[i]}/10'; })()`, 'the bar fuller');
        await scrollTo(10, TOP);
      });
    },
  },

  rankings: {
    async run({ cam, roll, pathOf, box, tick }) {
      await away(cam);
      await cam.evaluate(`document.scrollingElement.scrollTop += document.querySelector('main tbody tr').getBoundingClientRect().top - 200`); await tick(20);
      const row = (n) => box(`document.querySelectorAll('main tbody tr')[${n}]`), first = await row(0), last = await row(3);
      await roll(pathOf([[0, { x: 180, y: last.y - 60, zoom: 1.02 }], [2 * BEAT, { x: 180, y: first.y + 60, zoom: 1.1 }]]));
    },
  },
  trophy: {
    async run({ cam, roll, pathOf, box, tick }) {
      await away(cam);
      await cam.evaluate(`document.scrollingElement.scrollTop += document.querySelector('.kb-trophy').getBoundingClientRect().top - 280`); await tick(20);
      const cup = await box(`document.querySelector('.kb-trophy')`), name = await box(`document.querySelector('.kb-trophy-name')`);
      await roll(pathOf([[0, { x: cup.x + 4, y: cup.y, zoom: 6 }], [2 * BEAT, { ...fit([cup, name], { max: 2.4, up: 0 }) }]]));
    },
  },
  /* A phone keeps the six side by side, so they are swiped through, two at a time. */
  banned: {
    css: WIDE_PHONE,
    async run({ cam, roll, pathOf, box, tick }) {
      await away(cam);
      await cam.evaluate(`(() => { const c = document.querySelector('.kb-roster-card'); document.scrollingElement.scrollTop += c.getBoundingClientRect().top - 250; document.querySelector('.kb-class-grid').style.scrollSnapType = 'none'; })()`); await tick(20);
      const card = (n) => box(`document.querySelectorAll('.kb-roster-card')[${n}]`), one = await card(0), three = await card(2), step = three.left - one.left;
      const flick = (t, from) => { const u = Math.max(0, Math.min(1, (t - from) / 0.42)); return 1 - (1 - u) ** 3; };
      await roll(pathOf([[0, { x: 200, y: one.y - 20, zoom: 1.08 }], [3, { x: 200, y: one.y - 20, zoom: 1.16 }, 'drift']]), async (t) => { await cam.evaluate(`document.querySelector('.kb-class-grid').scrollLeft = ${step * (flick(t, 0.75) + flick(t, 1.65))}`); });
    },
  },
  choice: { picker: { zoom: 1, to: 1.08, lean: 0.12, top: 0 } },

  storm1: storm('storm1'), storm2: storm('storm2'), storm3: storm('storm3'), storm4: storm('storm4'),

  /* The name's card is drawn for a wide picture (instances/divided-world/ui/deck/end.css): here 1200 of its 1920 pixels fill the width, and the themes stand taller over its line. */
  end: {
    async run(page) {
      await page.cam.evaluate(`(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(${Q(END)});
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      })()`);
      await SHOTS.end.run(page);
    },
  },
};
