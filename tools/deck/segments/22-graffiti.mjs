/**
 * 22, Graffiti (instances/divided-world/ui/deck/run-sheet.json), hot-rod, seat roboto reading Spritey's "I forgot what it was. But it exists". Serious Deer's play makes
 * the post a wall with a first tag, Reply Guy and then Chadluminum add to it, and the reader scrubs the scrawl off the post's words with the sponge. A reader's scrub is on their own screen only (graffiti/Effect.tsx): the wall's
 * saved Acts are checked to be what they were.
 *
 * The first tag goes with the play (`deck.play`'s `first`): a surface card is refused without its first draw.
 */
import { buzz, glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

/* The stencils are TypeScript, which node loads and the tools' type check does not resolve: read as the pile-up reads them. */
const { STENCILS } = await import(new URL('../../../instances/divided-world/cards/graffiti/stencils.ts', import.meta.url).href);
const { placementOf } = await import(new URL('../../../instances/divided-world/cards/graffiti.ts', import.meta.url).href);

export const stage = { view: 'thread:8' };
export const posts = ['00000000-0000-4000-a000-00000000002a'];
const POST = posts[0];

/* --- the wall --------------------------------------------------------------------------------------------------------------------------------------------- */

/** A call to the fake as `seat`'s player, the page's own player signed back in at once. The script sees `d`, `fake` and `s` (the seat). */
const asSeat = (deck, seat, script) => deck.cam.evaluate(`(async () => {
  const d = window.__kbDeck, fake = d.fake, s = d.seatOf(${JSON.stringify(seat)});
  fake.signInAs(s.account);
  try { ${script} } finally { d.signBack(); }
})()`);

/** A curve through hand-written points, so a line of a few of them is as loose as a wrist and not a row of corners. @param {number[][]} pts @returns {number[][]} */
function loose(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    for (let k = 0; k < 6; k++) {
      const t = k / 6, at = (/** @type {0 | 1} */ n) => 0.5 * (2 * p1[n] + (p2[n] - p0[n]) * t + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * t * t + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  return [...out, pts[pts.length - 1]];
}
/** One of the owner's hand-drawn stencils (cards/graffiti/stencils.ts) sprayed freehand: `size` ems across, its middle at (x, y) ems from the wall's, leaning `lean` degrees. */
const drawn = (key, can, x, y, size, lean) => STENCILS[key].strokes.map((s) => {
  const r = (lean * Math.PI) / 180;
  return { can, cap: s.cap, points: s.points.map(([u, v]) => [x + ((u - 0.5) * Math.cos(r) - (v - 0.5) * Math.sin(r)) * size, y + ((u - 0.5) * Math.sin(r) + (v - 0.5) * Math.cos(r)) * size]) };
});
/** The scrawl over the post's words, by hand: what the reader scrubs off. */
const SCRAWL = [[-30.3, -9.4], [-26.4, -10.9], [-21.9, -11.0], [-16.0, -10.6], [-14.8, -10.1], [-19.6, -9.5], [-25.6, -9.7], [-29.1, -8.3], [-24.2, -7.9], [-18.3, -9.0], [-13.7, -8.8], [-12.9, -7.6], [-17.1, -6.8]];
/**
 * The wall, one draw after another, each by another hand: a smiley and a scrawl through the words, somebody's mustache on the smiley (crooked, and not
 * where a mustache goes), then a crown that misses its head, a heart, and a zigzag straight through it. The marks are the owner's
 * hand-drawn stencils at sizes and leans of their own, and two scribbles; nothing is lined up with anything (the owner, 2026-12-23: haphazard, never
 * arranged). Points are ems from the middle of the wall, whose size is `box`.
 * @param {{ w: number, h: number }} box
 */
export function wallOf(box) {
  const r2 = (n) => Math.round(n * 100) / 100;
  /* A group for each mark: the card keeps a whole group in from the edge by its widest line, and would push the scrawl off the words for the smiley's fat eyes. */
  const draw = (...marks) => ({ box, groups: marks.map((strokes) => ({ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => [r2(x), r2(y)]) })) })) });
  return [
    { seat: 'accountant', draw: draw(drawn('smiley', 'yellow', -3.6, 1.6, 17, -9), [{ can: 'red', cap: 'stock', points: loose(SCRAWL) }]) },
    { seat: 'tweener', draw: draw(drawn('mustache', 'purple', -1.1, 3.1, 14.5, 13)) },
    { seat: 'wholesome', draw: draw(
      drawn('crown', 'orange', 5.2, -6.3, 9.8, 31),
      drawn('heart', 'pink', 16.8, 4.9, 6.6, -17),
      [{ can: 'lime', cap: 'stock', points: loose([[11.6, 9.3], [14.9, 2.6], [18.3, 8.1], [18.9, 0.7], [22.6, 4.9], [21.4, -3.3], [26.7, 0.9], [23.8, -6.4], [29.4, -5.0], [27.6, -9.3]]) }],
    ) },
  ];
}

/* --- the take --------------------------------------------------------------------------------------------------------------------------------------------- */

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  let at = { x: 1320, y: 560 };
  const goTo = async (to, seconds, seed) => {
    const path = glide(at, to, seconds, { seed });
    await deck.run(seconds, (t) => cam.move(path.at(t).x, path.at(t).y));
    at = to;
    await cam.move(to.x, to.y);
  };

  await scrollToPost(deck, POST);
  await cam.move(24, 420);
  await deck.start();
  await gesture(deck);
  await cam.move(at.x, at.y);
  await deck.frame();
  deck.still('the start: the post before the wall');
  await deck.run(0.3);

  /* --- the wall under the post ---------------------------------------------------------------------------------------------------------------------------- */
  const box = await cam.evaluate(`(() => { const a = ${post}.querySelector('[data-kb-content-area]'); const em = parseFloat(getComputedStyle(a.querySelector('.kb-bbcode') ?? a).fontSize); return { w: Math.round((a.clientWidth / em) * 100) / 100, h: Math.round((a.clientHeight / em) * 100) / 100, px: { w: a.clientWidth, h: a.clientHeight, em } }; })()`);
  deck.note.box = box;
  const wall = wallOf({ w: box.w, h: box.h });
  const moved = wall.flatMap(({ draw }) => draw.groups.map((g) => placementOf(draw.box, g))).filter((p) => p.k !== 1 || p.dx !== 0 || p.dy !== 0);
  deck.assert(`the card moves no mark of the wall: each lands where it was drawn ${moved.length ? JSON.stringify(moved) : ''}`.trim(), moved.length === 0);
  /* A real play of the card on the post is landed in the place of the take's own. Its replay carries no strokes: the first tag is drawn on it as its caster here once it has landed. */
  const [real] = await realPlays(deck, 'graffiti', posts);
  deck.note.play = real ? await deck.replay(real.id) : await deck.play({ seat: wall[0].seat, card: 'graffiti', seq, thread, first: wall[0].draw });
  const labeledAt = await landed(deck, POST, { label: 'graffiti' });
  const IDLE = `!document.querySelector('.kb-landing-card') && !document.querySelector('.kb-landing-flood')`;
  const INK = (x0, y0, x1, y1) => `(() => { const c = ${post}.querySelector('.kb-graffiti-ink'); if (!c || !c.width) return 0;
    const r = c.getBoundingClientRect(), k = c.width / r.width;
    const d = c.getContext('2d').getImageData(Math.max(0, Math.round((${x0} - r.left) * k)), Math.max(0, Math.round((${y0} - r.top) * k)), Math.max(1, Math.round((${x1} - ${x0}) * k)), Math.max(1, Math.round((${y1} - ${y0}) * k))).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; })()`;
  const ALL = `(() => { const c = ${post}.querySelector('.kb-graffiti-ink'); if (!c || !c.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; })()`;
  for (let i = 0; i < 4 * deck.fps && !(await cam.evaluate(IDLE)); i++) await deck.frame();
  if (real) await asSeat(deck, wall[0].seat, `
    const done = await fake.draw(${JSON.stringify(deck.note.play)}, s.character, ${JSON.stringify(wall[0].draw)});
    if (!done.ok) throw new Error('the first tag was refused: ' + done.error);
    return true;`);
  await deck.run(0.4);
  const one = await cam.evaluate(ALL);
  await deck.check(`the landing is over and the post is a wall with the first tag on it (${one} painted px)`, `${IDLE} && ${one} > 2000`);
  deck.still('the wall under the post: the first tag');

  /* --- two more hands add to it ---------------------------------------------------------------------------------------------------------------------------- */
  let painted = one;
  for (const { seat, draw } of wall.slice(1)) {
    await asSeat(deck, seat, `
      const done = await fake.draw(${JSON.stringify(deck.note.play)}, s.character, ${JSON.stringify(draw)});
      if (!done.ok) throw new Error('a tag was refused: ' + done.error);
      return true;`);
    await deck.run(0.75);
    const now = await cam.evaluate(ALL);
    deck.assert(`${seat}'s tag is on the wall too (${painted} then ${now} painted px)`, now > painted + 500);
    painted = now;
  }
  deck.still('the wall: three hands');
  if (deck.t - labeledAt < 3) await deck.run(3 - (deck.t - labeledAt));
  await cam.evaluate('window.__kbDeck.unlabel()');

  /* --- the reader scrubs a patch clear --------------------------------------------------------------------------------------------------------------------- */
  const saved = `(async () => { const s = await window.__kbDeck.fake.surfaceActs(${JSON.stringify(deck.note.play)}); return JSON.stringify([s.covered, s.acts.map((a) => a.id)]); })()`;
  const before = await cam.evaluate(saved);
  const area = await cam.evaluate(`(() => { const r = ${post}.querySelector('[data-kb-content-area]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  /* The patch is the scrawl over the words, with the width of its line around it. */
  const xs = SCRAWL.map(([x]) => area.x + area.w / 2 + x * box.px.em), ys = SCRAWL.map(([, y]) => area.y + area.h / 2 + y * box.px.em), pad = box.px.em;
  const patch = { x: Math.min(...xs) - pad, y: Math.max(area.y, Math.min(...ys) - pad), w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...ys) + pad - Math.max(area.y, Math.min(...ys) - pad) };
  const inPatch = INK(patch.x, patch.y, patch.x + patch.w, patch.y + patch.h);
  const paintedBefore = await cam.evaluate(inPatch);
  deck.assert(`the patch is painted before the scrub (${paintedBefore} px)`, paintedBefore > 500);
  /* The press is on paint: where the scrawl turns back at its right end. */
  const first = { x: xs[4], y: ys[4] };
  await goTo(first, 0.7, 7);
  await cam.press();
  await deck.frame();
  /* Calm, then hard, then tiring. */
  const legs = [[1.0, 0.35, 11], [2.6, 0.85, 12], [1.2, 0.3, 13]];
  let sweep = 0;
  for (const [seconds, energy, seed] of legs) {
    const hand = buzz({ box: patch, seed, from: at, energy });
    await deck.run(seconds, async () => {
      /* The hand is shown the patch a row at a time, down and back up, so no part of it is left. */
      sweep += 1 / deck.fps;
      const u = (sweep * 0.75) % 2, row = u < 1 ? u : 2 - u;
      hand.seek({ x: patch.x + patch.w * (0.5 + 0.35 * Math.sin(sweep * 9)), y: patch.y + patch.h * (0.08 + 0.84 * row) });
      const p = hand.step(1 / deck.fps);
      at = { x: Math.max(patch.x - 20, Math.min(patch.x + patch.w + 20, p.x)), y: Math.max(area.y + 6, Math.min(area.y + area.h - 6, p.y)) };
      await cam.move(at.x, at.y);
    });
    if (seed === 12) { say(`mid scrub: ${await cam.evaluate(inPatch)} of ${paintedBefore} px`); deck.still('the scrub at its hardest'); }
  }
  await cam.release();
  await deck.frame();
  await goTo({ x: patch.x + patch.w + 260, y: area.y + area.h + 90 }, 0.6, 17);
  await deck.run(0.8);
  const paintedAfter = await cam.evaluate(inPatch);
  deck.assert(`the patch is clear (${paintedAfter} of ${paintedBefore} px left)`, paintedAfter < paintedBefore * 0.12);
  const rest = await cam.evaluate(ALL);
  deck.assert(`the rest of the wall is still painted (${rest} px)`, rest > (painted - paintedBefore) * 0.7);
  deck.assert('the scrub is the reader\'s screen only: the saved wall is what it was', (await cam.evaluate(saved)) === before);
  deck.still('the end: the words scrubbed clear, the rest of the wall left');
  /* The take's last sounds are scheduled a little past 0.9 s after the still: a shorter foot ends the film before them and the score is refused. */
  await endTake(deck, 1.2);
}

export async function after(deck, { wav }) {
  deck.assert(`the film has sound (WAV peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
