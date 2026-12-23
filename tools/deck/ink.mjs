/**
 * What a take that inks and scrubs a post shares (segments 01-whoops and 16-time-machine): an eye that measures the ink and the words under it on the page, the
 * choice of the id whose splat covers those words, and a person's hand that scrubs the ink off.
 *
 *   inkEye(deck, key)                  puts the eye on post `key` (`window.__deckInk`), so `INK_WORDS` and `INK_READ` answer
 *   aimInk(deck, rects, box)           spends the ids before the one whose splat leaves the fewest of `rects` bare; returns that id, the next play's
 *   scrubInk(deck, { ... })            scrubs, filmed, until `until` holds or `most` seconds are up; returns when it held (seconds of scrubbing), or null
 */
import { buzz, seeded } from '../hype/pointer.mjs';
import { inkSkip } from './inkseed.mjs';
import { postOf } from './take.mjs';

const F = 60;

/** The words' measure: `{ total, left, bare, box, rects }` (see `words` in the eye). */
export const INK_WORDS = 'window.__deckInk.words()';
/** Whether no ink, however faint, lies on any word. */
export const INK_READ = `(() => { const w = ${INK_WORDS}; return w.total > 0 && w.left.length === 0; })()`;
/** The share of the points over the words' letters that are under ink, and the share of the words at least half under it. */
export const INK_UNDER = `(() => { const w = ${INK_WORDS}; return { points: w.left.length / w.total, words: 1 - w.bare.length / w.rects.length, of: w.rects.length }; })()`;

/** Puts the eye on the page for the post `key`; returns the post's own words, as its Act holds them. It is kept across a change of seat. */
export async function inkEye(deck, key) {
  const { cam } = deck;
  const { id, seq, thread } = await postOf(deck, key);
  const post = `document.getElementById('post-${seq}')`;
  const written = await cam.evaluate(`window.__kbDeck.fake.acts(window.__kbDeck.threads[${thread}], 1, 100000).then((all) => all.find((a) => a.id === ${JSON.stringify(id)}).payload.body)`);
  /* The hand's eye, in the page: the ink as cells (the coat on top in each, and how much of the cell it covers), and whether there is ink at a point. */
  await cam.evaluate(`(() => {
    const coats = () => {
      const by = new Map();
      for (const c of ${post}.querySelectorAll('canvas.kb-whoops-ink')) { const k = Number(c.dataset.kbLayer); if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
      return [...by].sort((a, b) => a[0] - b[0]);
    };
    const solid = 110;
    const body = ${JSON.stringify(written)};
    window.__deckInk = {
      map(box, size) {
        const cols = Math.ceil(box.w / size), rows = Math.ceil(box.h / size), top = new Array(cols * rows).fill(-1), thick = new Array(cols * rows).fill(0);
        for (const [layer, canvases] of coats()) for (const c of canvases) {
          const r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Map();
          for (let y = 0; y < c.height; y += 4) for (let x = 0; x < c.width; x += 4) {
            const cx = Math.floor((r.left - box.x + x * r.width / c.width) / size), cy = Math.floor((r.top - box.y + y * r.height / c.height) / size);
            if (cx < 0 || cy < 0 || cx >= cols || cy >= rows || d[4 * (y * c.width + x) + 3] < solid) continue;
            seen.set(cy * cols + cx, (seen.get(cy * cols + cx) ?? 0) + 1);
          }
          const full = (size / 4) ** 2;
          for (const [i, n] of seen) if (n / full > 0.12) { top[i] = layer; thick[i] = Math.min(1, n / full); }
        }
        return { cols, rows, top, thick };
      },
      /* Every word of the post, each its own box, and points over its letters every 3 by 4 px: those with ink on them, faint ink included. */
      words() {
        /* A cover splits the words into spans and Autocorrect sets a hidden button and its room among them, so the words are read from the innermost element
           whose own text holds the whole body, across its text nodes, with what a card put there left out. */
        const main = ${post}.querySelector('.kb-act-main');
        const own = (e) => {
          const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT, (n) => (n.parentElement.closest('.kb-visually-hidden, .dw-ac-room') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)), out = [];
          for (let n = walk.nextNode(); n; n = walk.nextNode()) out.push(n);
          return out;
        };
        const holds = (e) => !e.closest('[data-kb-uncovered]') && own(e).map((n) => n.textContent).join('').includes(body);
        const all = [...main.querySelectorAll('*')].find((e) => holds(e) && ![...e.children].some(holds));
        if (!all) throw new Error('the post\\'s words are not on the page');
        const nodes = [], rects = [];
        let text = '';
        for (const n of own(all)) { nodes.push({ n, at: text.length }); text += n.textContent; }
        const spot = (i) => { const hit = nodes.findLast((x) => x.at <= i); return [hit.n, i - hit.at]; };
        const from = text.indexOf(body);
        for (const m of body.matchAll(/\\S+/g)) {
          const r = document.createRange();
          r.setStart(...spot(from + m.index));
          const [end, offset] = spot(from + m.index + m[0].length - 1);
          r.setEnd(end, offset + 1);
          rects.push(r.getBoundingClientRect());
        }
        /* Only the pixels over the words are read back: a whole canvas's read is slow enough to tell on a take of thousands of frames. */
        const x0 = Math.min(...rects.map((r) => r.left)), y0 = Math.min(...rects.map((r) => r.top)), x1 = Math.max(...rects.map((r) => r.right)), y1 = Math.max(...rects.map((r) => r.bottom));
        const sheets = coats().flatMap(([, canvases]) => canvases).flatMap((c) => {
          const r = c.getBoundingClientRect(), kx = c.width / r.width, ky = c.height / r.height;
          const sx = Math.max(0, Math.floor((x0 - r.left) * kx)), sy = Math.max(0, Math.floor((y0 - r.top) * ky));
          const w = Math.min(c.width, Math.ceil((x1 - r.left) * kx)) - sx, h = Math.min(c.height, Math.ceil((y1 - r.top) * ky)) - sy;
          return w > 0 && h > 0 ? [{ r, kx, ky, sx, sy, w, h, d: c.getContext('2d').getImageData(sx, sy, w, h).data }] : [];
        });
        const inked = (x, y) => sheets.some(({ r, kx, ky, sx, sy, w, h, d }) => {
          const px = Math.floor((x - r.left) * kx) - sx, py = Math.floor((y - r.top) * ky) - sy;
          return px >= 0 && px < w && py >= 0 && py < h && d[4 * (py * w + px) + 3] >= 40;
        });
        let total = 0;
        const left = [], bare = [], o = main.getBoundingClientRect();
        const rel = (r) => [r.left - o.left - main.clientLeft, r.top - o.top - main.clientTop, r.width, r.height];
        for (const r of rects) {
          let n = 0, hit = 0;
          for (let x = r.left + 1; x < r.right; x += 3) for (let y = r.top + 3; y <= r.bottom - 3; y += 4) { n++; if (inked(x, y)) { hit++; left.push({ x, y }); } }
          total += n;
          if (hit * 2 < n) bare.push(rel(r));
        }
        return { total, left, bare, box: { w: main.clientWidth, h: main.clientHeight }, rects: rects.map(rel) };
      },
      /* Whether the last press took hold of the ink: the card refuses the press's default only then, and any other press is the page's, which would select the words. */
      took: false,
      /* The coat on top where ink of at least \`least\` alpha lies at a point, or -1. */
      at(x, y, least) {
        let found = -1;
        for (const [layer, canvases] of coats()) for (const c of canvases) {
          const r = c.getBoundingClientRect();
          if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
          if (c.getContext('2d').getImageData(Math.floor((x - r.left) * c.width / r.width), Math.floor((y - r.top) * c.height / r.height), 1, 1).data[3] >= least) found = layer;
        }
        return found;
      },
    };
  })()`);
  await cam.evaluate(`addEventListener('pointerdown', (e) => { window.__deckInk.took = e.defaultPrevented; })`);
  return written;
}

/** Spends the ids before the one whose splat leaves the fewest of `rects` bare, and returns that id: the one the next play takes. */
export async function aimInk(deck, rects, box) {
  const { cam } = deck;
  const probe = await cam.evaluate(`window.__kbDeck.fake.seed.account('deck-probe-' + Math.random().toString(36).slice(2))`);
  const head = probe.slice(0, -12), next = parseInt(probe.slice(-12), 16) + 1;
  const skip = inkSkip({ head, next, box, words: rects, most: 3000, closest: true });
  if (skip > 0) await deck.spare(skip);
  return head + (next + skip).toString(16).padStart(12, '0');
}

/** With no more than this many points left on the words, the hand stops sweeping and rubs at the spots that are left, one after another. */
const SPOTS = 320;
/** With the words clear and no more than this many 16 px cells of ink left, the hand rubs at those the same way. */
const PATCHES = 90;
/** The most the pointer moves in a quarter of a frame, px, as it goes over to the next spot and at all: a hand that changes its mind does not jump. */
const REACH = 24, FASTEST = 60;
/** The point from `a` to `b`, or `most` px of the way there where it is farther. */
const toward = (a, b, most) => { const d = Math.hypot(b.x - a.x, b.y - a.y); return d <= most ? b : { x: a.x + (b.x - a.x) * most / d, y: a.y + (b.y - a.y) * most / d }; };

/**
 * A person's hand on the ink, filmed: wide, uneven sweeps over the whole of it for `allOver` seconds, then what still lies on the words, then (where `until` asks for
 * more than the words) whatever is left of the ink. `energy` is the hand's (tools/hype/pointer.mjs's `buzz`, past 1 for a wider, faster stroke than its desperate
 * one) from each second of the scrub on. The pointer is at `start` as it begins.
 * @param {any} deck
 * @param {{ box: { x: number, y: number, w: number, h: number }, words: { x: number, y: number, w: number, h: number }, start: { x: number, y: number },
 *   until: string, energy: number[][], allOver: number, most: number, seed: number }} spec `box` the ink's and `words` the words', in the view's px
 * @returns {Promise<number | null>}
 */
export async function scrubInk(deck, { box, words, start, until, energy, allOver, most, seed }) {
  const { cam } = deck;
  const SIZE = 16, rnd = seeded(seed);
  const within = (p) => p.x > box.x + 2 && p.x < box.x + box.w - 2 && p.y > box.y + 2 && p.y < box.y + box.h - 2;
  let hand = null, map = null, aimUntil = 0, p = start, down = false, stroke = -1, doneAt = null, phase = -1, closing = false, spot = null, onWords = false, way = 1, at = { x: start.x, y: start.y };
  const center = (i) => ({ x: box.x + ((i % map.cols) + 0.5) * SIZE, y: box.y + (Math.floor(i / map.cols) + 0.5) * SIZE });
  for (let f = 0; f < most * F; f++) {
    const s = f / F;
    const k = energy.filter(([t]) => s >= t).length - 1;
    if (k !== phase) { phase = k; hand = buzz({ box, seed: seed + 2 + k, from: p, energy: energy[k][1] }); aimUntil = s; }
    if (f % 9 === 0) map = await cam.evaluate(`window.__deckInk.map(${JSON.stringify(box)}, ${SIZE})`);
    if (s >= aimUntil) {
      const still = s < allOver ? [] : (await cam.evaluate(INK_WORDS)).left;
      const cells = map.top.map((l, i) => i).filter((i) => map.top[i] >= 0);
      onWords = still.length > 0;
      /* Once the words are clear, what is left of the ink is swept wide while there is much of it, and rubbed at spot by spot when there is little. */
      if (onWords ? still.length <= SPOTS : s >= allOver && cells.length > 0 && cells.length <= PATCHES) closing = true;
      else if (!onWords && closing) {
        closing = false; spot = null;
        /* The sweeps go on from where the rubbing left the hand. */
        hand = buzz({ box, seed: seed + 50 + f, from: p, energy: energy[k][1] });
      }
      if (closing) {
        const left = onWords ? still : cells.map(center);
        /* The thickest of what is left near the hand: the point with the most of the rest around it, the farther ones counting for less. */
        const worth = (c) => left.filter((o) => Math.hypot(o.x - c.x, o.y - c.y) < 24).length / (1 + Math.hypot(c.x - p.x, c.y - p.y) / 300);
        spot = left.map((c) => [c, worth(c) * (0.7 + 0.6 * rnd())]).sort((a, b) => b[1] - a[1])[0][0];
        aimUntil = s + 0.22 + 0.2 * rnd();
        /* It lifts at each spot: a stroke washes only the coat it began on. */
        if (down) { await cam.release(); down = false; }
      } else if (onWords) {
        /* What is left on the words: the next of it along the way the hand is going, at an uneven reach, and back again at an end. */
        let ahead = still.filter((c) => (c.x - p.x) * way > 60);
        if (!ahead.length) { way = -way; ahead = still.filter((c) => (c.x - p.x) * way > 0); }
        const pick = (ahead.length ? ahead : still).map((c) => [c, Math.abs(c.x - p.x) + 2 * Math.abs(c.y - p.y)]).sort((a, b) => a[1] - b[1]);
        hand.seek(pick[Math.floor(rnd() ** 2 * Math.min(120, pick.length))][0]);
        aimUntil = s + 0.18 + 0.3 * rnd();
      } else if (cells.length) {
        /* Over the whole of the ink: across to the other side, to where the coat on top lies thickest there, never the same way twice. */
        const high = Math.max(...cells.map((i) => map.top[i]));
        way = -way;
        const far = cells.filter((i) => map.top[i] === high && (center(i).x - (box.x + box.w * (0.5 + 0.2 * (rnd() - 0.5)))) * way > 0);
        const ranked = (far.length ? far : cells).map((i) => [i, map.thick[i] * (0.4 + rnd())]).sort((a, b) => b[1] - a[1]);
        hand.seek(center(ranked[Math.floor(rnd() * Math.min(20, ranked.length))][0]));
        aimUntil = s + 0.28 + 0.4 * rnd();
      } else aimUntil = s + 0.2;
    }
    let pressed = false;
    for (let q = 0; q < 4; q++) {
      let to = at;
      if (closing && spot) {
        /* A quick rub about the spot, the hand drawn to it from where it is. */
        const t = s + q / (4 * F);
        p = toward(p, { x: p.x + (spot.x + 34 * Math.sin(2 * Math.PI * 5.3 * t) - p.x) * 0.3, y: p.y + (spot.y + 11 * Math.sin(2 * Math.PI * 2.1 * t + 1) - p.y) * 0.3 }, REACH);
        to = p;
      } else {
        p = hand.step(0.25 / F);
        /* Over the words the strokes are kept near their lines, as a hand's are along a line of text. */
        to = !onWords ? p : { x: p.x, y: words.y + words.h / 2 + Math.max(-1, Math.min(1, (p.y - words.y - words.h / 2) / 110)) * (words.h / 2 + 26) };
      }
      at = toward(at, to, FASTEST);
      await cam.move(at.x, at.y);
      const top = within(at) ? await cam.evaluate(`window.__deckInk.at(${at.x}, ${at.y}, ${onWords ? 40 : 110})`) : -1;
      if (down && (!within(at) || (top >= 0 && top !== stroke))) { await cam.release(); down = false; }
      /* A press reaches the page with the next frame, so the hand holds still until then. */
      else if (!down && top >= 0) { await cam.press(); down = pressed = true; stroke = top; break; }
    }
    await deck.frame();
    /* On a trace too thin for the card to call ink, the press was on clear words: the hand lets go before it moves, as it has nothing to scrub there. */
    if (pressed && !(await cam.evaluate('window.__deckInk.took'))) { await cam.release(); down = false; }
    if (f % 15 === 0 && await cam.evaluate(until)) { doneAt = s; break; }
  }
  if (down) await cam.release();
  return doneAt;
}
