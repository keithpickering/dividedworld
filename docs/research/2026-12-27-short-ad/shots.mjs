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

const BAR = 1.5, BEAT = 0.375;
const post = (seq) => `document.getElementById('post-${seq}')`;
const said = (seq) => `${post(seq)}.querySelector('.kb-bb')`;
const Q = JSON.stringify;

/** The landing card on a post has hit: its throw has run to its end (tools/deck/take.mjs reads it the same way). */
const HIT = (seq) => `(() => { const a = ${post(seq)}?.querySelector('.kb-landing-card')?.getAnimations()[0]; if (!a) return false; const { delay, duration } = a.effect.getComputedTiming(); return a.currentTime >= delay + duration - 1; })()`;
const GONE = (seq) => `${post(seq)}.querySelector('.kb-landing-card') === null`;
/** Frames from a card's hit until its color starts off the post and what it did shows. */
const FLOOD = 25;
/** Frames the chair is in the air before the shot opens, so that it hits with the song's crash. */
const CHAIR_FLIES = 31;
const play = (cam, ...args) => cam.evaluate(`window.__adStage.play(${args.map((a) => Q(a)).join(', ')})`);
/** A press where the hand is, in a shot's `each`: down on frame `n`, up five frames on. */
const pressAt = async (cam, i, n) => { if (i === n) await cam.press(); if (i === n + 5) await cam.release(); };
/** The hand along `path` from `from` seconds on. */
const along = async (cam, path, t, from) => { if (t >= from) { const p = path.at(t - from); await cam.move(p.x, p.y); } };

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
const zombie = () => ({ deck: { look: 'house', mode: 'light', view: 'thread:6', world: 'snapshot' } });

const MACHINE = 'boards-booster-packs--machine', SLOT = 'Buy Booster, 3.00 orbs, a pack of 5 postcards', BUY = 'Buy Booster · 3.00', TURN = 'Turn the next card';
const button = (name) => `[...document.querySelectorAll('button')].find((e) => (e.getAttribute('aria-label') ?? e.textContent.trim()) === ${Q(name)} && e.getBoundingClientRect().width > 0)`;
const press = async ({ cam, box }, tick, name) => { const b = await box(button(name)); await cam.move(b.x, b.y); await tick(4); await cam.press(); await tick(4); await cam.release(); };
const bought = async (page, tick) => { await press(page, tick, SLOT); await tick(40); await press(page, tick, BUY); await page.cam.move(1400, 790); };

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

  /* The insult, run along as it is read, then straight down through the tomatoes it earns to the orbs they fill. */
  insult: {
    at: 13.5, length: 4.5, stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' },
    async run({ cam, box, words, scrollTo, roll, pathOf }) {
      await cam.move(1400, 790);
      await scrollTo(3, 186);
      const start = await words(said(3), 'OF COURSE'), end = await words(said(3), 'FINGERS'), row = await box(`${post(3)}.querySelector('.kb-reaction-list')`), orbs = await box(`document.querySelector('.kb-orbs-row')`);
      const near = 4.3, half = 720 / near;
      const view = pathOf([
        [0, { x: start.left + half - 90, y: start.y + 10, zoom: 3.6 }], [0.45, { x: start.left + half - 30, y: start.y + 4, zoom: near }, 'push'],
        [2.75, { x: end.right - half + 40, y: end.y + 4, zoom: near }, 'drift'], [3.35, { x: row.x + 60, y: row.y, zoom: 4 }, 'glide'], [4.5, { x: orbs.x - 8, y: orbs.top - 5 + 810 / 4.2 / 2, zoom: 4.2 }, 'glide'],
      ]);
      const thrown = Array.from({ length: 8 }, (_, n) => Math.round((2.5 + n * 0.17) * 60));
      await roll(view, async (_t, i) => { const n = thrown.indexOf(i); if (n >= 0) await cam.evaluate(`void window.__adStage.react('crowd:${n + 1}', 3, 'tomato')`); });
    },
  },

  /* A crowd's hearts and fire, landing on one post in time with the song. */
  cheers: {
    at: 21, length: BAR, stage: { view: 'thread', as: 'Snuckles', look: 'midnight', bare: 1 },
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

  /* Somebody with a name, a class and a HUD of their own holds a tomato over Hotel Mario's post, and lets go. */
  tomato: {
    at: 22.5, length: BAR, stage: { view: 'thread', as: 'Snuckles', look: 'midnight' },
    async run({ cam, box, scrollTo, roll, pathOf, tick, wait }) {
      await scrollTo(3, 150);
      const react = await box(`${post(3)}.querySelector('.kb-react-button')`), name = await box(`document.querySelector('.kb-hud-name')`), row = await box(`${post(3)}.querySelector('.kb-reaction-list')`);
      const TOMATO = `[...document.querySelectorAll('.kb-picker-kind')].find((b) => b.getAttribute('aria-label')?.startsWith('Tomato'))`;
      const press = async () => { await cam.press(); await tick(4); await cam.release(); };
      /* Where the picker will hang the tomato, found by opening it once with the film held. */
      await cam.move(react.x, react.y); await tick(4); await press();
      await wait(`Boolean(${TOMATO})`, 'the picker open'); await tick(40);
      const tomato = await box(TOMATO);
      await press(); await wait(`!${TOMATO}`, 'the picker shut'); await tick(40);
      const path = glide({ x: react.x, y: react.y }, { x: tomato.x + 6, y: tomato.y + 8 }, 0.4, { seed: 9 });
      await roll(pathOf([[0, { x: name.left + 80, y: name.y + 14, zoom: 5 }], [0.4, { x: name.left + 84, y: name.y + 14, zoom: 5.4 }, 'drift'], [0.8, { x: tomato.x + 16, y: tomato.y + 6, zoom: 4.8 }, 'glide'], [1.02, { x: tomato.x + 12, y: tomato.y + 4, zoom: 5.4 }, 'drift'], [BAR, { x: row.x + 10, y: row.y, zoom: 6 }, 'push']]),
        async (t, i) => { await along(cam, path, Math.min(t, 0.86), 0.46); await pressAt(cam, i, 22); await pressAt(cam, i, 58); });
    },
  },

  /* A Booster bought, torn open, and its last card turned over gold: one purchase, filmed in three. */
  buy: {
    at: 25.5, length: BAR, story: MACHINE,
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
    at: 27, length: BAR, story: MACHINE,
    async run({ roll, pathOf, tick, ...page }) {
      await bought(page, tick); await tick(16);
      await roll(pathOf([[0, { x: 720, y: 300, zoom: 3.6 }], [0.55, { x: 720, y: 306, zoom: 3 }, 'drift'], [BAR, { x: 720, y: 330, zoom: 1.55 }, 'glide']]));
    },
  },
  hit: {
    at: 28.5, length: BAR, story: MACHINE,
    async run({ cam, roll, pathOf, tick, box }) {
      await bought({ cam, box }, tick); await tick(165);
      for (let n = 0; n < 5; n++) { await press({ cam, box }, tick, TURN); await tick(n < 4 ? 50 : 14); }
      await roll(pathOf([[0, { x: 720, y: 205, zoom: 1.9 }], [BAR, { x: 720, y: 185, zoom: 2.9 }, 'push']]));
    },
  },

  /* Chadluminum's answer, as the foil lands on it. */
  burn: {
    at: 31.5, length: 3, stage: { view: 'thread', as: 'Snuckles', look: 'midnight' },
    async run({ cam, words, scrollTo, roll, pathOf, wait, box, tick }) {
      await cam.move(1300, 420);
      await scrollTo(6, 170);
      await play(cam, 'Reply Guy', 6, 'feelin-fab');
      await wait(HIT(6), 'the first foil landed'); await wait(GONE(6), 'its landing over');
      await play(cam, 'Snuckles', 6, 'feelin-fab');
      await wait(HIT(6), 'the second foil landed'); await wait(GONE(6), 'its landing over'); await tick(10);
      const said1 = await words(said(6), 'Big talk'), end = await words(said(6), 'one night.'), main = await box(`${post(6)}.querySelector('.kb-act-main')`);
      const near = 4.4, half = 720 / near, middle = (said1.left + end.right) / 2, y = said1.y;
      const sweep = glide({ x: main.left + 30, y: y + 60 }, { x: main.right - 60, y: y + 50 }, 2.9, { seed: 21 });
      await roll(pathOf([[0, { x: said1.left + half - 44, y: y + 26, zoom: near * 0.94 }], [0.35, { x: said1.left + half - 30, y: y + 24, zoom: near }, 'drift'], [2, { x: end.right - half + 40, y: y + 24, zoom: near }, 'drift'], [3, { x: middle, y: y + 70, zoom: Math.min(3, 1440 / (end.right - said1.left + 70)) }, 'glide']]), async (t) => along(cam, sweep, t, 0));
    },
  },

  /* The song comes back on the chair, in that same post. The seed is one whose chair hits under the words, 125 px along them; its hit is then on the same frame every take. */
  chair: {
    at: 36, length: BAR, stage: { view: 'thread', as: 'Snuckles', look: 'midnight', seed: 'short-ad-4' },
    async run({ cam, words, scrollTo, roll, pathOf, wait, tick, box }) {
      await cam.move(1400, 790);
      await scrollTo(6, 170);
      for (const by of ['Reply Guy', 'Snuckles']) { await play(cam, by, 6, 'feelin-fab'); await wait(HIT(6), 'a foil landed'); await wait(GONE(6), 'its landing over'); }
      await tick(20);
      const id = '00000000-0000-4000-9000-000000000000';
      if (thrownObject(id) !== 'chair') throw new Error('the play that threw a chair throws something else now: choose another id');
      await play(cam, 'Hotel Mario', 6, 'steel-chair', { id });
      await wait(HIT(6), 'the chair played'); await wait(GONE(6), 'its landing over'); await tick(CHAIR_FLIES);
      const said1 = await words(said(6), 'Big talk'), main = await box(`${post(6)}.querySelector('.kb-act-main')`);
      let hit = null;
      await roll(pathOf([[0, { x: said1.left + 172, y: main.top + 104, zoom: 3.4 }], [BAR, { x: said1.left + 150, y: main.top + 100, zoom: 4.2 }, 'push']]), async (_t, i) => {
        if (hit === null && await cam.evaluate(`document.querySelector('.dw-chair-dent[data-play="${id}"]') !== null`)) { hit = i; console.log(`chair: it hits on frame ${i}`); }
      });
    },
  },

  /* The author peels a correction off his own words: the tightest shot in the ad. */
  peel: {
    at: 37.5, length: BAR, stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' },
    async run({ cam, scrollTo, roll, wait, tick, box }) {
      await scrollTo(5, 250);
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
      await roll((t) => ({ x: hand + 24 - 10 * t, y: strip.y - 6, zoom: 6.4 + 0.7 * t }), async (t) => { hand = from.x + at(t); await cam.move(hand, from.y + (at(t) / strip.w) * 6 + Math.sin(t * 9)); });
      await cam.release();
    },
  },

  whoops: {
    at: 39, length: 2 * BEAT, stage: { view: 'thread', as: 'Snuckles', look: 'house', mode: 'light' },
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
    at: 39.75, length: 2 * BEAT, deck: { look: 'hot-rod', view: 'thread:8', world: 'snapshot', as: 'roboto' },
    async run({ cam, scrollTo, roll, pathOf, wait, tick, box }) {
      await cam.move(1400, 790);
      await scrollTo(1, 120);
      const wall = await box(`${post(1)}.querySelector('.kb-act-main')`), em = await cam.evaluate(`parseFloat(getComputedStyle(${said(1)}).fontSize)`);
      const draws = wallOf({ w: Math.round((wall.w / em) * 100) / 100, h: Math.round((wall.h / em) * 100) / 100 });
      const id = await cam.evaluate(`window.__deckTake.play(${Q({ seat: draws[0].seat, card: 'graffiti', seq: 1, thread: 8, first: draws[0].draw })})`);
      await wait(HIT(1), 'the wall started'); await tick(200);
      for (const [n, d] of draws.slice(1).entries()) {
        await cam.evaluate(`(async () => { const d = window.__kbDeck, s = d.seatOf(${Q(d.seat)}); d.fake.signInAs(s.account); const drawn = d.fake.draw(${Q(id)}, s.character, ${Q(d.draw)}); d.signBack(); const r = await drawn; if (!r.ok) throw new Error(r.error); })()`);
        if (n < draws.length - 2) await tick(150);
      }
      await tick(12);
      await roll(pathOf([[0, { x: wall.x + 60, y: wall.y, zoom: 2.1 }], [2 * BEAT, { x: wall.x + 160, y: wall.y, zoom: 2.75 }]]));
    },
  },

  adflock: {
    at: 40.5, length: 2 * BEAT, deck: { look: 'midnight', view: 'thread:2', world: 'snapshot', as: 'accountant', chance: 'adflock-517419', seed: '15-adflock' },
    async run({ cam, scrollTo, roll, pathOf, wait, box }) {
      await cam.move(1400, 790);
      await scrollTo(1, 60);
      await cam.evaluate(`window.__deckTake.play({ seat: 'accountant', card: 'adflock', seq: 1, thread: 2 })`);
      await wait(`document.querySelectorAll('.dw-ad').length >= 5`, 'five windows up', 8);
      const main = await box(`${post(1)}.querySelector('.kb-act-main')`);
      await roll(pathOf([[0, { x: main.x - 60, y: main.top + 170, zoom: 2.3 }], [2 * BEAT, { x: main.x, y: main.top + 200, zoom: 1.7 }]]));
    },
  },

  curtains: {
    at: 41.25, length: 2 * BEAT, stage: { view: 'thread', as: 'Snuckles', look: 'fan-site' },
    async run({ cam, scrollTo, roll, pathOf, wait, box, tick }) {
      await cam.move(1400, 790);
      await scrollTo(9, 120);
      await play(cam, 'Reply Guy', 9, 'its-curtains', { config: { fabric: 'red' } });
      await wait(HIT(9), 'the curtain played'); await tick(FLOOD);
      const main = await box(`${post(9)}.querySelector('.kb-act-main')`);
      await roll(pathOf([[0, { x: main.x, y: main.y, zoom: 1.45 }], [2 * BEAT, { x: main.x, y: main.y, zoom: 2.1 }]]));
    },
  },

  /* FanGaME's face, down to what he is. */
  boss: {
    at: 43.5, length: 3 * BEAT, stage: { view: 'staff', as: 'Snuckles', look: 'midnight' },
    async run({ cam, scrollTo, roll, pathOf, box }) {
      await cam.move(1400, 790);
      await scrollTo(2, 130);
      const face = await box(`${post(2)}.querySelector('.kb-postbit-avatar')`), core = await box(`${post(2)}.querySelector('.kb-group-bar')`);
      await roll(pathOf([[0, { x: face.x + 8, y: face.top + face.h * 0.62, zoom: 6 }], [0.42, { x: face.x + 8, y: face.top + face.h * 0.64, zoom: 6.5 }, 'drift'], [3 * BEAT, { x: core.x, y: core.y - 6, zoom: 7.6 }, 'glide']]));
    },
  },
  robot: {
    at: 44.625, length: 6 * BEAT, stage: { view: 'staff', as: 'Snuckles', look: 'midnight' },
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
  renamed: {
    at: 46.875, length: 3 * BEAT, stage: { view: 'board', as: 'Snuckles', look: 'house', mode: 'light' },
    async run({ cam, roll, pathOf, box }) {
      await cam.move(1400, 790);
      const tag = await box(`document.querySelector('.kb-move-label')`), title = await box(`document.querySelector('.kb-board-title')`);
      await roll(pathOf([[0, { x: title.x + 60, y: title.y + 14, zoom: 5 }], [0.3, { x: title.x + 64, y: title.y + 14, zoom: 5.2 }, 'drift'], [3 * BEAT, { x: tag.x, y: tag.y + 6, zoom: 4.6 }, 'push']]));
    },
  },

  exit: line(49.5, BAR, { stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' } }, 10, { ease: 'glide' }),

  /* Each filing fills the bar a little more. */
  warnings: {
    at: 51, length: 2 * BEAT, stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight', warned: 3 },
    async run({ cam, scrollTo, roll, pathOf, box, wait }) {
      await cam.move(1400, 790);
      await scrollTo(10, 160);
      const bar = await box(`${post(10)}.querySelector('.kb-postbit-warn')`);
      await roll(pathOf([[0, { x: bar.x + 20, y: bar.y, zoom: 7 }], [2 * BEAT, { x: bar.x + 6, y: bar.y, zoom: 8.4 }]]), async (_t, i) => {
        if (i !== 11 && i !== 28) return;
        /* The thread is drawn afresh with the filing in it, between two frames of the film. */
        await cam.evaluate(`(() => { window.__adStage.warn('Snuckles', 3); window.__adStage.show('thread'); })()`);
        await wait(`(() => { const e = ${post(10)}?.querySelector('.kb-postbit-warn'); return e !== null && e !== undefined && e.getAttribute('aria-label') === 'Warnings: ${i === 11 ? 6 : 9}/10'; })()`, 'the bar fuller');
        await scrollTo(10, 160);
      });
    },
  },
  pound: {
    at: 51.75, length: 2 * BEAT, stage: { view: 'pound', as: 'Snuckles' },
    async run({ cam, roll, pathOf, box }) {
      await cam.move(1400, 790);
      const name = await box(`document.querySelector('.kb-pound-name')`), facts = await box(`document.querySelector('.kb-pound-facts')`);
      await roll(pathOf([[0, { x: name.left + 170, y: name.y - 60, zoom: 2.9 }], [2 * BEAT, { x: name.left + 150, y: facts.y - 12, zoom: 4.5 }]]));
    },
  },

  rankings: {
    at: 54, length: 2 * BEAT, stage: { view: 'season', as: 'Snuckles' },
    async run({ cam, roll, pathOf, box, tick }) {
      await cam.move(1400, 790);
      await cam.evaluate(`document.scrollingElement.scrollTop += 220`); await tick(20);
      const row = (n) => box(`document.querySelectorAll('main tbody tr')[${n}]`), first = await row(0), last = await row(4);
      await roll(pathOf([[0, { x: first.left + 235, y: last.y - 10, zoom: 3 }], [2 * BEAT, { x: first.left + 185, y: first.y + 16, zoom: 3.9 }]]));
    },
  },
  trophy: {
    at: 54.75, length: 2 * BEAT, stage: { view: 'profile:Hotel Mario', as: 'Hotel Mario', look: 'house', mode: 'light' },
    async run({ cam, roll, pathOf, box, tick }) {
      await cam.move(1400, 790);
      await cam.evaluate(`document.scrollingElement.scrollTop += 420`); await tick(20);
      const cup = await box(`document.querySelector('.kb-trophy')`), name = await box(`document.querySelector('.kb-trophy-name')`);
      await roll(pathOf([[0, { x: cup.x + 40, y: cup.y, zoom: 9 }], [2 * BEAT, { x: (cup.left + name.right) / 2, y: cup.y, zoom: 5.6 }]]));
    },
  },
  banned: {
    at: 55.5, length: BAR, stage: { view: 'thread', as: 'Snuckles', look: 'midnight', banned: 'Snuckles' },
    async run({ cam, roll, pathOf, box }) {
      await cam.move(1400, 700);
      const face = await box(`document.querySelector('.kb-hud-avatar')`);
      await roll(pathOf([[0, { x: face.x + 70, y: face.y, zoom: 4.6 }], [BAR, { x: face.x + 10, y: face.y, zoom: 7.6 }, 'snap']]));
    },
  },

  /* The desktop's joke again: a hand that cannot choose. */
  choice: {
    at: 58.5, length: BAR, stage: { view: 'thread', as: 'Snuckles', look: 'midnight' },
    async run({ cam, box, scrollTo, roll, pathOf, tick, wait }) {
      await scrollTo(6, 150);
      const react = await box(`${post(6)}.querySelector('.kb-react-button')`);
      await cam.move(react.x, react.y); await tick(4); await cam.press(); await tick(4); await cam.release();
      const KIND = (name) => `[...document.querySelectorAll('.kb-picker-kind')].find((b) => b.getAttribute('aria-label')?.startsWith(${Q(name)}))`;
      await wait(`Boolean(${KIND('Tomato')})`, 'the picker open'); await tick(40);
      const heart = await box(KIND('Heart')), tomato = await box(KIND('Tomato'));
      const spot = (b) => ({ x: b.x + 5, y: b.y + 7 });
      const start = { x: (heart.x + tomato.x) / 2, y: (heart.y + tomato.y) / 2 + 50 };
      const legs = [[0, 0.34, start, spot(heart)], [0.46, 0.36, spot(heart), spot(tomato)], [0.92, 0.3, spot(tomato), spot(heart)]].map(([from, s, a, b], n) => ({ from, s, path: glide(a, b, s, { seed: 40 + n }) }));
      let hand = start;
      const at = (t) => { const leg = legs.findLast((l) => t >= l.from), p = leg.path.at(Math.min(leg.s, t - leg.from)), quiver = t > 1.22 ? 1.6 : 0.35; return { x: p.x + Math.sin(t * 95) * quiver, y: p.y + Math.cos(t * 83) * quiver }; };
      await cam.move(start.x, start.y); await tick(2);
      const middle = { x: (heart.x + tomato.x) / 2, y: (heart.y + tomato.y) / 2 };
      await roll((t) => { const u = Math.min(1, t / BAR), lean = 0.35 + 0.3 * u; return { x: middle.x + (hand.x - middle.x) * lean, y: middle.y + (hand.y - middle.y) * lean + 6, zoom: 3.4 * (5.2 / 3.4) ** u }; }, async (t) => { hand = at(t); await cam.move(hand.x, hand.y); });
    },
  },

  ours1: line(61.5, BEAT, { deck: { look: 'hot-rod', view: 'thread:7', world: 'snapshot' } }, 2, { near: 0 }),
  ours2: line(61.875, BEAT, { deck: { look: 'fan-site', view: 'thread:5', world: 'snapshot' } }, 4, { near: 0 }),
  ours3: line(62.25, BEAT, { deck: { look: 'blue-steel', view: 'thread:11', world: 'snapshot' } }, 2, { near: 0 }),
  ours4: line(62.625, BEAT, { deck: { look: 'midnight', view: 'thread:13', world: 'snapshot' } }, 2, { near: 0 }),

  /* One player, two masks. */
  masks: {
    at: 64.5, length: BAR, stage: { view: 'thread', as: 'Hotel Mario', look: 'midnight' },
    async run({ cam, box, roll, pathOf, wait, tick }) {
      const select = await box(`document.querySelector('.kb-hud-select')`), name = await box(`document.querySelector('.kb-hud-name')`), face = await box(`document.querySelector('.kb-hud-avatar')`);
      /* Where the second name will hang, found by opening the list once with the film held. */
      const press = async () => { await cam.press(); await tick(4); await cam.release(); await tick(12); };
      await cam.move(select.x, select.y); await tick(4); await press();
      const second = await box(`[...document.querySelector('.kb-hud-select').options].find((o) => o.textContent.includes('Chadluminum'))`);
      await press(); await tick(20);
      const from = { x: select.right + 30, y: select.bottom + 10 };
      const a = glide(from, { x: select.x + 10, y: select.y + 2 }, 0.24, { seed: 3 }), b = glide({ x: select.x + 10, y: select.y + 2 }, { x: second.x - 10, y: second.y + 2 }, 0.22, { seed: 4 });
      await cam.move(from.x, from.y); await tick(4);
      const all = { x: (face.left + select.right) / 2 + 4, y: (name.top + select.bottom) / 2 - 4 };
      await roll(pathOf([[0, { ...all, zoom: 4.4 }], [BAR, { ...all, zoom: 4.8 }, 'drift']]), async (t, i) => {
        if (t < 0.45) await along(cam, a, Math.min(t, 0.24), 0); else await along(cam, b, Math.min(t, 0.67), 0.45);
        await pressAt(cam, i, 17); await pressAt(cam, i, 44);
      });
      void wait;
    },
  },
};
