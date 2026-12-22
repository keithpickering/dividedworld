/**
 * Segment 1, Whoops! on `house` light (the run sheet's `01-whoops`), on the first sample thread's second post:
 *   1. Snuckles plays it through the hand and the play form, picking Cyan; the ink lands, the label in on the hit.
 *   2. A second coat: the sample's real Whoops!, landed again as it was.
 *   3. A third coat, another seat's.
 *   4. A reader, who holds no character, scrubs with a hand that speeds up and then tires until the words are readable again. The hand first
 *      works the whole of the ink, the top coat where it is thickest (a stroke washes only the coat it began on), then the line of words.
 */
import { buzz, seeded } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-8000-00000000000b';
export const posts = [POST];

const F = 60;
const COATS = [{ name: 'Cyan', color: '#19e3ff' }];
const THIRD = { seat: 'tweener', color: '#7dff3a' };
/** How long the hand works the whole of the ink before it goes for the words, and the most it may take in all, seconds. */
const ALL_OVER = 8, MOST = 40;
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

  /* --- 1. the color picked, and the ink ----------------------------------------------------------------------------------------------------------- */
  const swatch = `document.querySelector('form.kb-play input[aria-label="${COATS[0].name}"]')?.closest('label')`;
  let formFrom = 0, scroll = null;
  await playThroughForm(deck, {
    card: 'whoops', key: POST,
    choose: async (d) => {
      /* The kit films 0.3 s of the form before this. */
      formFrom = d.t - 0.3;
      await point(d, swatch, 0.5, 21);
      await tap(d);
      await d.run(0.3);
      scroll = await d.cam.evaluate(SCROLL_NEEDED);
    },
  });
  deck.note.form = { seconds: Number((deck.t - formFrom).toFixed(2)), submitScrollPx: scroll };
  await landed(deck, POST, { label: 'whoops' });
  await until('the ink covers the post: one coat', `${coats} === 1`);
  await deck.run(1.0);
  deck.still('the ink lands');

  /* --- 2 and 3. a second and a third coat --------------------------------------------------------------------------------------------------------- */
  const real = await cam.evaluate('window.__kbDeck.plays.find((p) => p.card === "whoops").id');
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

  /* The words' own line box, and the ink's box (the post's content area). */
  const words = await cam.evaluate(`(() => {
    const holds = (e) => e.textContent.includes('closer to a B');
    let e = [...${post}.querySelectorAll('*')].filter(holds).filter((x) => !x.matches('[data-kb-uncovered]') && ![...x.children].some(holds))[0];
    if (!e) return null;
    const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect();
    return b.width > 0 && b.height > 0 ? { x: b.left, y: b.top, w: b.width, h: b.height, tag: e.tagName + '.' + e.className } : null;
  })()`);
  const box = await cam.evaluate(`(() => { const rs = [...${post}.querySelectorAll('canvas.kb-whoops-ink')].map((c) => c.getBoundingClientRect()); const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top)); return { x, y, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y }; })()`);
  deck.assert('the post\'s words are on the page, under the ink', words !== null);
  console.log('  the words:', JSON.stringify(words), 'the ink:', JSON.stringify(box));
  const READ = `(${post}.querySelector('[data-kb-uncovered]')?.textContent ?? '').includes('closer to a B')`;
  deck.assert('the words are not yet readable', !(await cam.evaluate(READ)));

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

  const SIZE = 16, rnd = seeded(23);
  const band = { x: box.x, y: words.y - 6, w: box.w, h: words.h + 12 };
  const start = { x: words.x + words.w * 0.7, y: words.y + words.h * 2 };
  await point(deck, start, 0.7, 24);
  const hand = buzz({ box, seed: 25, from: start, energy: 0.95 });
  const within = (p) => p.x > box.x + 2 && p.x < box.x + box.w - 2 && p.y > box.y + 2 && p.y < box.y + box.h - 2;
  let map = null, aimUntil = 0, p = start, down = false, stroke = -1, readAt = null;
  const center = (i) => ({ x: box.x + ((i % map.cols) + 0.5) * SIZE, y: box.y + (Math.floor(i / map.cols) + 0.5) * SIZE });
  const from = deck.t;
  for (let f = 0; f < MOST * F; f++) {
    const s = f / F;
    if (f % 9 === 0) map = await cam.evaluate(`window.__deckInk.map(${JSON.stringify(box)}, ${SIZE})`);
    if (s >= aimUntil) {
      /* Where to go: the thickest and nearest of the coat on top, and once the words are the goal, of what lies on their line. */
      const onLine = (i) => { const c = center(i); return c.y > band.y && c.y < band.y + band.h; };
      let cells = map.top.map((l, i) => i).filter((i) => map.top[i] >= 0 && (s < ALL_OVER || onLine(i)));
      if (!cells.length) cells = map.top.map((l, i) => i).filter((i) => map.top[i] >= 0);
      if (cells.length) {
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
  await until('the reader has scrubbed until the words come back', READ, 1);
  /* The hand drifts off the words, which stand clear. */
  await point(deck, { x: box.x + box.w + 60, y: words.y + 190 }, 0.9, 26);
  deck.still('the words come back');
  await endTake(deck, 1.8);
}
