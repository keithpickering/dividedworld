/**
 * Segment 1, Whoops! on `house` light (the run sheet's `01-whoops`), on the thread "The system always gets me down": Spritey's rant, the first post, with
 * Snuckles's "Hear, hear!" under it.
 *   1. The rant stands bare long enough to see its words. Reply Guy plays Whoops! on it through the hand and the play form, picking Cyan; the label is in on
 *      the hit. Where ink lands is rolled from the play's id (tools/deck/inkseed.mjs). No splat in reach covers every word of a post this long, so the ids
 *      before the one that leaves the fewest bare are spent, and the take asserts the play took it.
 *   2. A second coat in magenta (Chadluminum) and a third in lime (Human Josh), each by a live play, each id chosen for the words the ink so far leaves bare.
 *   3. A reader who cast nothing (Serious Deer) scrubs until the words are readable again, with a hand that speeds up and then tires: wide, uneven sweeps
 *      over the whole of the ink first, then what still lies on the words, until no ink is over any of them.
 */
import { buzz, seeded } from '../../hype/pointer.mjs';
import { inkSkip } from '../inkseed.mjs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-a000-000000000019';
/** Snuckles's answer, which stands in frame under the rant. */
const ANSWER = '00000000-0000-4000-a000-00000000001a';
export const posts = [POST, ANSWER];
export const stage = { view: 'thread:4' };

const F = 60;
const COAT = { name: 'Cyan', color: '#19e3ff' };
const LATER = [{ seat: 'wholesome', color: '#ff2bd6' }, { seat: 'roboto', color: '#7dff3a' }];
const READER = 'accountant';
/** How long the hand works the whole of the ink before it goes for the words, and the most it may take in all, seconds. */
const ALL_OVER = 3, MOST = 75;
/** The hand's energy (tools/hype/pointer.mjs's `buzz`, past 1 for a wider, faster stroke than its desperate one) from each second of the scrub on. */
const ENERGY = [[0, 1.5], [1.2, 2.2], [3, 2.6], [9, 2.2], [12, 1.7]];
/** With no more than this many points left on the words, the hand stops sweeping and rubs at the spots that are left, one after another. */
const SPOTS = 320;
/** How far the form's submit button is below what its scrolling box shows, px: what the kit's second hold scrolls. */
const SCROLL_NEEDED = `(() => { const b = document.querySelector('form.kb-play button[type="submit"]'); for (let e = b?.parentElement; e; e = e.parentElement) { const over = b.getBoundingClientRect().bottom - (e.getBoundingClientRect().bottom - 24); if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return Math.max(0, Math.round(over)); } return 0; })()`;

export async function take(deck) {
  const { cam } = deck;
  await deck.start();
  await gesture(deck);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  const coats = `new Set([...${post}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => c.dataset.kbLayer)).size`;
  const until = async (label, expr, max = 3) => {
    for (let i = 0; i < max * F && !(await cam.evaluate(expr)); i++) await deck.frame();
    await deck.check(label, expr);
  };
  /* The post's own words, as its Act holds them. */
  const written = await cam.evaluate(`window.__kbDeck.fake.acts(window.__kbDeck.threads[${thread}], 1, 100000).then((all) => all.find((a) => a.id === window.__kbDeck.ids.acts['${POST}']).payload.body)`);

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
        /* A cover splits the words into spans, so the words are read from the innermost element that holds the whole body, across its text nodes. */
        const main = ${post}.querySelector('.kb-act-main'), holds = (e) => e.textContent.includes(body) && !e.closest('[data-kb-uncovered]');
        const all = [...main.querySelectorAll('*')].find((e) => holds(e) && ![...e.children].some(holds));
        if (!all) throw new Error('the post\\'s words are not on the page');
        const walk = document.createTreeWalker(all, NodeFilter.SHOW_TEXT), nodes = [], rects = [];
        let text = '';
        for (let n = walk.nextNode(); n; n = walk.nextNode()) { nodes.push({ n, at: text.length }); text += n.textContent; }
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
  const WORDS = 'window.__deckInk.words()';
  /* The share of the points over the words' letters that are under ink, and the share of the words at least half under it. */
  const UNDER = `(() => { const w = ${WORDS}; return { points: w.left.length / w.total, words: 1 - w.bare.length / w.rects.length, of: w.rects.length }; })()`;
  const READ = `(() => { const w = ${WORDS}; return w.total > 0 && w.left.length === 0; })()`;
  const pct = (x) => `${(100 * x).toFixed(0)}%`;

  /* The id the next play takes when the ids are spent for it: the one whose splat leaves the fewest of `rects` bare. */
  const aimAt = async (rects, box) => {
    const probe = await cam.evaluate(`window.__kbDeck.fake.seed.account('deck-probe-' + Math.random().toString(36).slice(2))`);
    const head = probe.slice(0, -12), next = parseInt(probe.slice(-12), 16) + 1;
    const skip = inkSkip({ head, next, box, words: rects, most: 3000, closest: true });
    if (skip > 0) await deck.spare(skip);
    return head + (next + skip).toString(16).padStart(12, '0');
  };

  /* --- 0. the rant, bare ------------------------------------------------------------------------------------------------------------------------- */
  await scrollToPost(deck, POST);
  /* In view: inside the browser window, above the HUD. */
  const bare = await cam.evaluate(`(() => {
    const w = ${WORDS}, main = ${post}.querySelector('.kb-act-main'), top = main.getBoundingClientRect().top + main.clientTop;
    const hud = document.querySelector('section[aria-label="Game HUD"]').getBoundingClientRect().top;
    return { rects: w.rects.length, clear: w.left.length === 0, shown: w.rects.every(([, y, , h]) => top + y > 48 && top + y + h < hud) };
  })()`);
  deck.assert(`the rant stands bare, all ${bare.rects} of its words on screen`, bare.clear && bare.shown && bare.rects === written.split(/\s+/).length);
  await deck.run(1.2);
  deck.still('the rant bare');

  /* --- 1. the color picked, and the ink ----------------------------------------------------------------------------------------------------------- */
  const swatch = `document.querySelector('form.kb-play input[aria-label="${COAT.name}"]')?.closest('label')`;
  let formFrom = 0, scroll = null, foreseen = '';
  await playThroughForm(deck, {
    card: 'whoops', key: POST,
    choose: async (d) => {
      /* The kit films 0.3 s of the form before this. */
      formFrom = d.t - 0.3;
      await point(d, swatch, 0.5, 21);
      await tap(d);
      await d.run(0.3);
      scroll = await d.cam.evaluate(SCROLL_NEEDED);
      /* The ids ahead that would leave more words bare are spent: the next one the backend gives is this play's. */
      const { box, rects } = await cam.evaluate(WORDS);
      foreseen = await aimAt(rects, box);
    },
  });
  deck.note.form = { seconds: Number((deck.t - formFrom).toFixed(2)), submitScrollPx: scroll };
  await landed(deck, POST, { label: 'whoops' });
  await until('the ink covers the post: one coat', `${coats} === 1`);
  await deck.check(`the play took the id foreseen (${foreseen})`, `window.__kbDeck.fake.postPlays([window.__kbDeck.ids.acts['${POST}']]).then((r) => r.plays.some((a) => a.id === '${foreseen}'))`);
  /* The pointer leaves the form's place, where it would rest on the HUD's Menu button, for a bare stretch of the answer under the rant. */
  await point(deck, { x: 1180, y: 565 }, 0.7, 22);
  await deck.run(0.3);
  const first = await cam.evaluate(UNDER);
  deck.assert(`the first coat lies over the words (${pct(first.words)} of the ${first.of} words at least half under it, ${pct(first.points)} of their points)`, first.words > 0.7 && first.points > 0.7);
  deck.still('the ink lands');

  /* --- 2 and 3. a second and a third coat --------------------------------------------------------------------------------------------------------- */
  for (const [i, { seat, color }] of LATER.entries()) {
    const { box, bare: open, rects } = await cam.evaluate(WORDS);
    const next = await aimAt(open.length > 0 ? open : rects, box);
    const id = await deck.play({ seat, card: 'whoops', seq, thread, config: { color } });
    deck.assert(`coat ${i + 2} took the id foreseen (${next})`, id === next);
    await landed(deck, POST);
    await until(i === 0 ? 'a second coat lies over the first' : 'a third coat lies over both', `${coats} === ${i + 2}`);
    await deck.run(i === 0 ? 0.9 : 1.2);
  }
  const all = await cam.evaluate(UNDER);
  deck.assert(`the three coats lie over the words (${pct(all.words)} of the words at least half under them, ${pct(all.points)} of their points)`, all.words > 0.95 && all.points > 0.95);
  deck.still('three coats');

  /* --- 4. a reader scrubs ------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, READER);
  await deck.check('one tree of the thread after the change of seat', `document.querySelectorAll('#post-${seq}').length === 1`);
  await scrollToPost(deck, POST);
  await until('the reader sees three coats', `${coats} === 3`, 5);
  await deck.run(0.4);

  /* The words' block, and the ink's box (the post's content area). */
  const box = await cam.evaluate(`(() => { const rs = [...${post}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => c.getBoundingClientRect()); const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top)); return { x, y, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y }; })()`);
  const { rects } = await cam.evaluate(WORDS);
  deck.assert('the post\'s words are on the page', rects.length > 0);
  const origin = await cam.evaluate(`(() => { const b = ${post}.querySelector('.kb-act-main'), r = b.getBoundingClientRect(); return { x: r.left + b.clientLeft, y: r.top + b.clientTop }; })()`);
  const x0 = Math.min(...rects.map((r) => r[0])), y0 = Math.min(...rects.map((r) => r[1]));
  const words = { x: origin.x + x0, y: origin.y + y0, w: Math.max(...rects.map((r) => r[0] + r[2])) - x0, h: Math.max(...rects.map((r) => r[1] + r[3])) - y0 };
  deck.note.boxes = { words, ink: box };
  deck.assert('the words are under ink', !(await cam.evaluate(READ)));

  const SIZE = 16, rnd = seeded(23);
  const start = { x: words.x + words.w * 0.6, y: words.y + words.h * 3 };
  await point(deck, start, 0.6, 24);
  const within = (p) => p.x > box.x + 2 && p.x < box.x + box.w - 2 && p.y > box.y + 2 && p.y < box.y + box.h - 2;
  let hand = null, map = null, aimUntil = 0, p = start, down = false, stroke = -1, readAt = null, phase = -1, closing = false, spot = null, way = 1, at = { x: start.x, y: start.y };
  const center = (i) => ({ x: box.x + ((i % map.cols) + 0.5) * SIZE, y: box.y + (Math.floor(i / map.cols) + 0.5) * SIZE });
  const from = deck.t;
  for (let f = 0; f < MOST * F; f++) {
    const s = f / F;
    const k = ENERGY.filter(([t]) => s >= t).length - 1;
    if (k !== phase) { phase = k; hand = buzz({ box, seed: 25 + k, from: p, energy: ENERGY[k][1] }); aimUntil = s; }
    if (f % 9 === 0) map = await cam.evaluate(`window.__deckInk.map(${JSON.stringify(box)}, ${SIZE})`);
    if (s >= aimUntil) {
      const still = s < ALL_OVER ? [] : (await cam.evaluate(WORDS)).left;
      const cells = map.top.map((l, i) => i).filter((i) => map.top[i] >= 0);
      if (still.length && still.length <= SPOTS) closing = true;
      if (still.length && closing) {
        /* The thickest of what is left near the hand: the point with the most of the rest around it, the farther ones counting for less. */
        const worth = (c) => still.filter((o) => Math.hypot(o.x - c.x, o.y - c.y) < 24).length / (1 + Math.hypot(c.x - p.x, c.y - p.y) / 300);
        spot = still.map((c) => [c, worth(c) * (0.7 + 0.6 * rnd())]).sort((a, b) => b[1] - a[1])[0][0];
        aimUntil = s + 0.22 + 0.2 * rnd();
        /* It lifts at each spot: a stroke washes only the coat it began on. */
        if (down) { await cam.release(); down = false; }
      } else if (still.length) {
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
      if (closing && spot) {
        /* A quick rub about the spot, the hand drawn to it from where it is. */
        const t = s + q / (4 * F);
        p = { x: p.x + (spot.x + 34 * Math.sin(2 * Math.PI * 5.3 * t) - p.x) * 0.3, y: p.y + (spot.y + 11 * Math.sin(2 * Math.PI * 2.1 * t + 1) - p.y) * 0.3 };
        at = p;
      } else {
        p = hand.step(0.25 / F);
        /* Over the words the strokes are kept near their lines, as a hand's are along a line of text. */
        at = s < ALL_OVER ? p : { x: p.x, y: words.y + words.h / 2 + Math.max(-1, Math.min(1, (p.y - words.y - words.h / 2) / 110)) * (words.h / 2 + 26) };
      }
      await cam.move(at.x, at.y);
      const top = within(at) ? await cam.evaluate(`window.__deckInk.at(${at.x}, ${at.y}, ${s < ALL_OVER ? 110 : 40})`) : -1;
      if (down && (!within(at) || (top >= 0 && top !== stroke))) { await cam.release(); down = false; }
      /* A press reaches the page with the next frame, so the hand holds still until then. */
      else if (!down && top >= 0) { await cam.press(); down = pressed = true; stroke = top; break; }
    }
    await deck.frame();
    /* On a trace too thin for the card to call ink, the press was on clear words: the hand lets go before it moves, as it has nothing to scrub there. */
    if (pressed && !(await cam.evaluate('window.__deckInk.took'))) { await cam.release(); down = false; }
    if (f % 15 === 0 && await cam.evaluate(READ)) { readAt = s; break; }
  }
  if (down) await cam.release();
  deck.note.scrub = { seconds: Number((deck.t - from).toFixed(2)), readAt };
  await until('the reader has scrubbed until no ink lies on any word', READ, 1);
  await deck.check('the scrub selected none of the words', 'getSelection().isCollapsed');
  /* The hand drifts off the words, which stand clear. */
  await point(deck, { x: box.x + box.w - 120, y: words.y + 210 }, 0.8, 26);
  /* The foam over them pops: the last of it is gone about 2.5 s after the hand leaves (by eye, on the film of 1263a62). */
  await deck.run(2.6);
  deck.still('the words come back');
  await endTake(deck, 1.2);
}
