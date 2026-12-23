/**
 * Segment 1, Whoops! on `house` light (the run sheet's `01-whoops`), on the first sample thread's second post:
 *   1. Snuckles plays it through the hand and the play form, picking Cyan; the ink lands on the words, the label in on the hit. Where it lands is rolled
 *      from the play's id (tools/deck/inkseed.mjs), so the ids before one that covers the words are spent and the take asserts the play took it.
 *   2. A second coat: the sample's real Whoops!, landed again as it was.
 *   3. A third coat, another seat's.
 *   4. A reader, who holds no character, scrubs with a hand that speeds up and then tires until the words are readable again. The hand first
 *      works the whole of the ink, the top coat where it is thickest (a stroke washes only the coat it began on), then what still lies on the words,
 *      until no ink is over any of them.
 */
import { buzz, seeded } from '../../hype/pointer.mjs';
import { inkSkip } from '../inkseed.mjs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-8000-00000000000b';
export const posts = [POST];
/** The post's own words. */
const SENTENCE = 'It is not B flat. It is closer to a B.';

const F = 60;
const COATS = [{ name: 'Cyan', color: '#19e3ff' }];
const THIRD = { seat: 'tweener', color: '#7dff3a' };
/** How long the hand works the whole of the ink before it goes for the words, and the most it may take in all, seconds. */
const ALL_OVER = 8, MOST = 75;
/** How far the form's submit button is below what its scrolling box shows, px: what the kit's second hold scrolls. */
const SCROLL_NEEDED = `(() => { const b = document.querySelector('form.kb-play button[type="submit"]'); for (let e = b?.parentElement; e; e = e.parentElement) { const over = b.getBoundingClientRect().bottom - (e.getBoundingClientRect().bottom - 24); if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return Math.max(0, Math.round(over)); } return 0; })()`;

export async function take(deck) {
  const { cam } = deck;
  await deck.start();
  await gesture(deck);
  const { seq } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  const coats = `new Set([...${post}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => c.dataset.kbLayer)).size`;
  const until = async (label, expr, max = 3) => {
    for (let i = 0; i < max * F && !(await cam.evaluate(expr)); i++) await deck.frame();
    await deck.check(label, expr);
  };

  /* The hand's eye, in the page: the ink as cells (the coat on top in each, and how much of the cell it covers), and whether there is ink at a point. */
  await cam.evaluate(`(() => {
    const coats = () => {
      const by = new Map();
      for (const c of ${post}.querySelectorAll('canvas.kb-whoops-ink')) { const k = Number(c.dataset.kbLayer); if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
      return [...by].sort((a, b) => a[0] - b[0]);
    };
    const solid = 110;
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
      /* Each word's box, and points over its letters every 3 by 4 px: those with ink on them, faint ink included. */
      words() {
        /* A cover splits the words into spans, so the words are read from the innermost element that holds the whole sentence, across its text nodes. */
        const body = ${post}.querySelector('.kb-act-main'), holds = (e) => e.textContent.includes(${JSON.stringify(SENTENCE)}) && !e.closest('[data-kb-uncovered]');
        const line = [...body.querySelectorAll('*')].find((e) => holds(e) && ![...e.children].some(holds));
        if (!line) throw new Error('the post\\'s sentence is not on the page');
        const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT), nodes = [], rects = [];
        let text = '';
        for (let n = walk.nextNode(); n; n = walk.nextNode()) { nodes.push({ n, at: text.length }); text += n.textContent; }
        const spot = (i) => { const hit = nodes.findLast((x) => x.at <= i); return [hit.n, i - hit.at]; };
        for (const m of text.matchAll(/\\S+/g)) {
          const r = document.createRange();
          r.setStart(...spot(m.index));
          const [end, offset] = spot(m.index + m[0].length - 1);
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
        const left = [];
        for (const r of rects) for (let x = r.left + 1; x < r.right; x += 3) for (let y = r.top + 3; y <= r.bottom - 3; y += 4) { total++; if (inked(x, y)) left.push({ x, y }); }
        const o = body.getBoundingClientRect();
        return { total, left, box: { w: body.clientWidth, h: body.clientHeight }, rects: rects.map((r) => [r.left - o.left - body.clientLeft, r.top - o.top - body.clientTop, r.width, r.height]) };
      },
      at(x, y) {
        let found = -1;
        for (const [layer, canvases] of coats()) for (const c of canvases) {
          const r = c.getBoundingClientRect();
          if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
          if (c.getContext('2d').getImageData(Math.floor((x - r.left) * c.width / r.width), Math.floor((y - r.top) * c.height / r.height), 1, 1).data[3] >= solid) found = layer;
        }
        return found;
      },
    };
  })()`);

  const WORDS = 'window.__deckInk.words()';
  const UNDER = `(() => { const w = ${WORDS}; return w.total > 0 ? w.left.length / w.total : 0; })()`;
  const READ = `(() => { const w = ${WORDS}; return w.total > 0 && w.left.length === 0; })()`;

  /* --- 1. the color picked, and the ink ----------------------------------------------------------------------------------------------------------- */
  const swatch = `document.querySelector('form.kb-play input[aria-label="${COATS[0].name}"]')?.closest('label')`;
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
      /* The ids ahead whose ink would miss the words are spent: the next one the backend gives is this play's. */
      const probe = await cam.evaluate(`window.__kbDeck.fake.seed.account('deck-probe-' + Math.random().toString(36).slice(2))`);
      const head = probe.slice(0, -12), next = parseInt(probe.slice(-12), 16) + 1;
      const { box, rects } = await cam.evaluate(WORDS);
      const skip = inkSkip({ head, next, box, words: rects });
      if (skip > 0) await deck.spare(skip);
      foreseen = head + (next + skip).toString(16).padStart(12, '0');
    },
  });
  deck.note.form = { seconds: Number((deck.t - formFrom).toFixed(2)), submitScrollPx: scroll };
  await landed(deck, POST, { label: 'whoops' });
  await until('the ink covers the post: one coat', `${coats} === 1`);
  await deck.check(`the play took the id foreseen (${foreseen})`, `window.__kbDeck.fake.postPlays([window.__kbDeck.ids.acts['${POST}']]).then((r) => r.plays.some((a) => a.id === '${foreseen}'))`);
  await deck.run(1.0);
  const landedOn = await cam.evaluate(UNDER);
  deck.assert(`the first coat lies over the words (${(100 * landedOn).toFixed(0)}% of them under ink)`, landedOn > 0.85);
  deck.still('the ink lands');

  /* --- 2 and 3. a second and a third coat --------------------------------------------------------------------------------------------------------- */
  const real = await cam.evaluate(`window.__kbDeck.plays.find((p) => p.card === 'whoops' && p.post === window.__kbDeck.ids.acts['${POST}']).id`);
  await deck.replay(real);
  await landed(deck, POST);
  await until('a second coat lies over the first: the real play, landed again', `${coats} === 2`);
  await deck.run(0.9);
  await deck.play({ seat: THIRD.seat, card: 'whoops', seq, config: { color: THIRD.color } });
  await landed(deck, POST);
  await until('a third coat lies over both', `${coats} === 3`);
  await deck.run(1.2);
  deck.still('three coats');

  /* --- 4. a reader scrubs ------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, null);
  await deck.check('one tree of the thread after the change of seat', `document.querySelectorAll('#post-${seq}').length === 1`);
  await scrollToPost(deck, POST);
  await until('the reader sees three coats', `${coats} === 3`, 5);
  await deck.run(0.8);

  /* The words' line, and the ink's box (the post's content area). */
  const box = await cam.evaluate(`(() => { const rs = [...${post}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => c.getBoundingClientRect()); const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top)); return { x, y, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y }; })()`);
  const { rects } = await cam.evaluate(WORDS);
  deck.assert('the post\'s words are on the page', rects.length > 0);
  const origin = await cam.evaluate(`(() => { const b = ${post}.querySelector('.kb-act-main'), r = b.getBoundingClientRect(); return { x: r.left + b.clientLeft, y: r.top + b.clientTop }; })()`);
  const left = Math.min(...rects.map((r) => r[0])), top = Math.min(...rects.map((r) => r[1]));
  const words = { x: origin.x + left, y: origin.y + top, w: Math.max(...rects.map((r) => r[0] + r[2])) - left, h: Math.max(...rects.map((r) => r[1] + r[3])) - top };
  deck.note.boxes = { words, ink: box };
  deck.assert('the words are under ink', !(await cam.evaluate(READ)));

  const SIZE = 16, rnd = seeded(23);
  const band = { x: box.x, y: words.y - 6, w: box.w, h: words.h + 12 };
  const start = { x: words.x + words.w * 0.7, y: words.y + words.h * 2 };
  await point(deck, start, 0.7, 24);
  const hand = buzz({ box, seed: 25, from: start, energy: 0.95 });
  const within = (p) => p.x > box.x + 2 && p.x < box.x + box.w - 2 && p.y > box.y + 2 && p.y < box.y + box.h - 2;
  let map = null, still = [], aimUntil = 0, p = start, down = false, stroke = -1, readAt = null;
  const center = (i) => ({ x: box.x + ((i % map.cols) + 0.5) * SIZE, y: box.y + (Math.floor(i / map.cols) + 0.5) * SIZE });
  const from = deck.t;
  for (let f = 0; f < MOST * F; f++) {
    const s = f / F;
    if (f % 9 === 0) map = await cam.evaluate(`window.__deckInk.map(${JSON.stringify(box)}, ${SIZE})`);
    if (s >= aimUntil) {
      /* Where to go: the thickest and nearest of the coat on top, and once the words are the goal, one of the nearest places ink still lies on them. */
      still = s < ALL_OVER ? [] : (await cam.evaluate(WORDS)).left;
      const cells = map.top.map((l, i) => i).filter((i) => map.top[i] >= 0);
      if (still.length) {
        const near = still.map((c) => [c, Math.hypot(c.x - p.x, c.y - p.y)]).sort((a, b) => a[1] - b[1]);
        hand.seek(near[Math.floor(rnd() * Math.min(40, near.length))][0]);
      } else if (cells.length) {
        const high = Math.max(...cells.map((i) => map.top[i]));
        const ranked = cells.filter((i) => map.top[i] === high).map((i) => [i, map.thick[i] / (1 + Math.hypot(center(i).x - p.x, center(i).y - p.y) / 260)]).sort((a, b) => b[1] - a[1]);
        hand.seek(center(ranked[Math.floor(rnd() * Math.min(5, ranked.length))][0]));
      }
      aimUntil = s + 0.3 + 0.35 * rnd();
    }
    /* The hand warms up, is at its fastest a third of the way in, and tires. */
    const pace = s < 4 ? 0.65 + 0.14 * s : s < 14 ? 1.2 : Math.max(0.75, 1.2 - 0.04 * (s - 14));
    for (let half = 0; half < 2; half++) {
      p = hand.step((0.5 / F) * pace);
      /* On the words' line the strokes are kept flat, as a hand's are along a line. */
      const at = s < ALL_OVER ? p : { x: p.x, y: band.y + band.h / 2 + Math.max(-1, Math.min(1, (p.y - band.y - band.h / 2) / 90)) * band.h * 0.7 };
      await cam.move(at.x, at.y);
      const top = within(at) ? await cam.evaluate(`window.__deckInk.at(${at.x}, ${at.y})`) : -1;
      if (down && (!within(at) || (top >= 0 && top !== stroke))) { await cam.release(); down = false; }
      else if (!down && top >= 0) { await cam.press(); down = true; stroke = top; }
    }
    await deck.frame();
    if (f % 30 === 0 && await cam.evaluate(READ)) { readAt = s; break; }
  }
  if (down) await cam.release();
  deck.note.scrub = { seconds: Number((deck.t - from).toFixed(2)), readAt };
  await until('the reader has scrubbed until no ink lies on any word', READ, 1);
  /* The hand drifts off the words, which stand clear. */
  await point(deck, { x: box.x + box.w + 60, y: words.y + 190 }, 0.9, 26);
  /* The foam over them pops: the last of it is gone about 2.5 s after the hand leaves (by eye, on the film of 1263a62). */
  await deck.run(2.8);
  deck.still('the words come back');
  await endTake(deck, 1.8);
}
