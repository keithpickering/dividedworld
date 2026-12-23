/**
 * 22, Graffiti (instances/divided-world/ui/deck/run-sheet.json), hot-rod, seat roboto reading Spritey's "I forgot what it was. But it exists".
 *   1. Serious Deer's play makes the post a wall with a first tag, which stands alone for a beat. Then the others go up one at a
 *      time, each its own drawing after a gap of its own (`GAPS`): people walking up to a wall, never a page still loading (the owner, 2026-12-23).
 *      Each, the first tag once the landing is over, is sprayed on by the game itself, a can moving along its lines (graffiti/useSpray.tsx).
 *   2. the reader scrubs the scrawl off the post's words with the sponge until they read clean. A reader's scrub is on their own screen only
 *      (graffiti/Effect.tsx): the wall's saved Acts are checked to be what they were.
 *   3. straight away another player draws over the words, live, sprayed on as the others were.
 *      Nobody ever finishes cleaning it: that is the card's hook (the owner, 2026-12-23).
 *
 * The first tag goes with the play (`deck.play`'s `first`): a surface card is refused without its first draw.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buzz, glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost, sprayed } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

/* The stencils are TypeScript, which node loads and the tools' type check does not resolve: read as the pile-up reads them. */
const { STENCILS } = await import(new URL('../../../instances/divided-world/cards/graffiti/stencils.ts', import.meta.url).href);
const { placementOf } = await import(new URL('../../../instances/divided-world/cards/graffiti.ts', import.meta.url).href);

export const stage = { view: 'thread:8' };
export const posts = ['00000000-0000-4000-a000-00000000002a'];
const POST = posts[0];

/* --- the wall --------------------------------------------------------------------------------------------------------------------------------------------- */

/**
 * Another player draws on the wall. The fake reads who is signed in as the call is made, so the page's own player is signed back in before it is
 * answered: were they not, the drawing would arrive on a page that is the other player's, which draws the post afresh and loses the reader's scrub.
 */
const drawsAs = async (deck, seat, play, draw) => {
  const done = await deck.cam.evaluate(`(async () => {
    const d = window.__kbDeck, s = d.seatOf(${JSON.stringify(seat)});
    d.fake.signInAs(s.account);
    const drawn = d.fake.draw(${JSON.stringify(play)}, s.character, ${JSON.stringify(draw)});
    d.signBack();
    const { ok, error } = await drawn;
    return { ok, error };
  })()`);
  if (!done.ok) throw new Error(`${seat}'s drawing was refused: ${done.error}`);
};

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
 * The wall, one draw after another, each by another hand than the one before: a smiley and a scrawl through the words, somebody's mustache and then somebody's crown on the smiley's face and
 * head, each at a lean of its own, a heart, and a zigzag straight through it. The marks are the owner's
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
    { seat: 'tweener', draw: draw(drawn('mustache', 'purple', -3.3, 3.5, 11.5, -5)) },
    { seat: 'wholesome', draw: draw(drawn('crown', 'orange', -2.9, -6.9, 8.8, 11)) },
    { seat: 'accountant', draw: draw(drawn('heart', 'pink', 16.8, 4.9, 6.6, -17)) },
    { seat: 'tweener', draw: draw([{ can: 'lime', cap: 'stock', points: loose([[11.6, 9.3], [14.9, 2.6], [18.3, 8.1], [18.9, 0.7], [22.6, 4.9], [21.4, -3.3], [26.7, 0.9], [23.8, -6.4], [29.4, -5.0], [27.6, -9.3]]) }]) },
  ];
}

/** The seconds the wall stands as it is between the end of one drawing and the next, so each is its own visit, and then full, before the sponge. */
const GAPS = [0.85, 0.7, 1.0, 0.65], FULL_FOR = 0.8;

/**
 * What goes up on the words as soon as they are clean: a big pair of shades with a grin and its tongue out, by hand, in cans the scrawl was not. The
 * brow of the shades lies along the line of words.
 * @param {{ w: number, h: number }} box
 */
export function overOf(box) {
  const line = (can, cap, pts) => ({ can, cap, points: loose(pts).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]) });
  const group = (...strokes) => ({ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes });
  return { seat: 'wholesome', draw: { box, groups: [
    group(
      line('cyan', 'fat', [[-31.0, -10.0], [-27.1, -10.3], [-22.2, -9.9], [-18.9, -10.3], [-15.6, -9.8]]),
      line('cyan', 'fat', [[-30.1, -8.6], [-29.7, -6.3], [-27.6, -5.2], [-25.6, -6.6], [-25.3, -8.9], [-27.8, -7.6]]),
      line('cyan', 'fat', [[-21.6, -8.8], [-21.3, -5.9], [-18.9, -4.6], [-16.9, -6.2], [-16.4, -8.7], [-19.1, -7.3]]),
    ),
    group(
      line('pink', 'fat', [[-23.4, 2.9], [-23.3, 5.1], [-21.7, 6.6], [-19.8, 5.3], [-19.9, 2.6]]),
      line('cyan', 'stock', [[-30.4, -2.3], [-28.7, 0.7], [-24.6, 2.5], [-19.5, 1.9], [-15.9, -1.9]]),
    ),
  ] } };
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
  const wall = wallOf({ w: box.w, h: box.h }), over = overOf({ w: box.w, h: box.h });
  const moved = [...wall, over].flatMap(({ draw }) => draw.groups.map((g) => placementOf(draw.box, g))).filter((p) => p.k !== 1 || p.dx !== 0 || p.dy !== 0);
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
  /* The label goes when it has had its hold, whichever drawing is going up by then. */
  let labeled = true;
  const unlabelWhenDue = async () => { if (labeled && deck.t - labeledAt >= 3) { labeled = false; await cam.evaluate('window.__kbDeck.unlabel()'); } };
  if (real) await drawsAs(deck, wall[0].seat, deck.note.play, wall[0].draw);
  const wentUp = [];
  const goesOn = async (mid) => {
    const { from, to } = await sprayed(deck, seq, { each: unlabelWhenDue, mid });
    wentUp.push({ from: Number(from.toFixed(3)), to: Number(to.toFixed(3)) });
  };
  await goesOn();
  await deck.frame();
  await deck.frame();
  const one = await cam.evaluate(ALL);
  await deck.check(`the landing is over and the post is a wall with the first tag on it (${one} painted px)`, `${IDLE} && ${one} > 2000`);
  deck.still('the wall under the post: the first tag alone');

  /* --- the others walk up, one at a time -------------------------------------------------------------------------------------------------------------------- */
  let painted = one;
  for (const [i, { seat, draw }] of wall.slice(1).entries()) {
    await deck.run(GAPS[i], unlabelWhenDue);
    deck.assert(`the wall stood as it was until drawing ${i + 2}`, (await cam.evaluate(ALL)) === painted);
    await drawsAs(deck, seat, deck.note.play, draw);
    await goesOn(i === 0 ? 'the mustache going on, the can on it' : undefined);
    const now = await cam.evaluate(ALL);
    deck.assert(`drawing ${i + 2} is on the wall too (${painted} then ${now} painted px)`, now > painted + 500);
    painted = now;
  }
  await deck.run(FULL_FOR, unlabelWhenDue);
  deck.assert('the wall is full, and has held', (await cam.evaluate(ALL)) === painted);
  deck.still('the wall, full');

  /* --- the reader scrubs a patch clear --------------------------------------------------------------------------------------------------------------------- */
  const saved = `(async () => { const s = await window.__kbDeck.fake.surfaceActs(${JSON.stringify(deck.note.play)}); return JSON.stringify([s.covered, s.acts.map((a) => a.id)]); })()`;
  const before = await cam.evaluate(saved);
  const area = await cam.evaluate(`(() => { const r = ${post}.querySelector('[data-kb-content-area]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  /* The patch is the scrawl over the words, with the width of its line around it. */
  const xs = SCRAWL.map(([x]) => area.x + area.w / 2 + x * box.px.em), ys = SCRAWL.map(([, y]) => area.y + area.h / 2 + y * box.px.em), pad = 1.6 * box.px.em;
  const patch = { x: Math.min(...xs) - pad, y: Math.max(area.y, Math.min(...ys) - pad), w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...ys) + pad - Math.max(area.y, Math.min(...ys) - pad) };
  const inPatch = INK(patch.x, patch.y, patch.x + patch.w, patch.y + patch.h);
  /* The scrawl's own red in the patch. */
  const RED = `(() => { const c = ${post}.querySelector('.kb-graffiti-ink'), r = c.getBoundingClientRect(), k = c.width / r.width;
    const d = c.getContext('2d').getImageData(Math.max(0, Math.round((${patch.x} - r.left) * k)), Math.round((${patch.y} - r.top) * k), Math.round(${patch.w} * k), Math.round(${patch.h} * k)).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] > 170 && d[i + 1] < 80 && d[i + 2] < 90) n++; return n; })()`;
  const redBefore = await cam.evaluate(RED);
  const paintedBefore = await cam.evaluate(inPatch);
  deck.assert(`the patch is painted before the scrub (${paintedBefore} px)`, paintedBefore > 500);
  /* The press is on paint: where the scrawl turns back at its right end. */
  const first = { x: xs[4], y: ys[4] };
  await goTo(first, 0.7, 7);
  await cam.press();
  await deck.frame();
  /* Calm, then hard, then the scrawl's two ends, which a hand rubbing across leaves: the foam over the words has popped by the time they are done. */
  const tip = (x, y) => ({ x: area.x + area.w / 2 + x * box.px.em, y: area.y + area.h / 2 + y * box.px.em });
  /** @type {[number, number, number, { x: number, y: number }?][]} */
  const legs = [[0.9, 0.35, 11], [2.4, 0.85, 12], [0.6, 0.4, 13, tip(-30.2, -9.2)], [0.7, 0.4, 14, tip(-13.0, -8.0)]];
  let sweep = 0;
  for (const [seconds, energy, seed, end] of legs) {
    const hand = buzz({ box: patch, seed, from: at, energy });
    await deck.run(seconds, async () => {
      await unlabelWhenDue();
      /* The hand is shown the patch a row at a time, down and back up, so no part of it is left. */
      sweep += 1 / deck.fps;
      const u = (sweep * 0.75) % 2, row = u < 1 ? u : 2 - u;
      if (end) {
        const goal = { x: end.x + 22 * Math.sin(sweep * 17), y: end.y + 13 * Math.cos(sweep * 12) };
        at = { x: at.x + (goal.x - at.x) * 0.22, y: Math.max(area.y + 6, at.y + (goal.y - at.y) * 0.22) };
        await cam.move(at.x, at.y);
        return;
      }
      hand.seek({ x: patch.x + patch.w * (0.5 + 0.46 * Math.sin(sweep * 9)), y: patch.y + patch.h * (0.08 + 0.84 * row) });
      const p = hand.step(1 / deck.fps);
      at = { x: Math.max(patch.x - 20, Math.min(patch.x + patch.w + 20, p.x)), y: Math.max(area.y + 6, Math.min(area.y + area.h - 6, p.y)) };
      await cam.move(at.x, at.y);
    });
    if (seed === 12) { say(`mid scrub: ${await cam.evaluate(inPatch)} of ${paintedBefore} px`); deck.still('the scrub at its hardest'); }
  }
  await cam.release();
  await deck.frame();
  await goTo({ x: patch.x + patch.w + 260, y: area.y + area.h + 90 }, 0.5, 17);
  /* The line of words itself, where the reader reads it: the share of it under paint. */
  const words = await cam.evaluate(`(() => { const walk = document.createTreeWalker(${post}.querySelector('[data-kb-content-area]'), NodeFilter.SHOW_TEXT); let text = walk.nextNode(); while (text && !text.textContent.includes('I forgot what it was')) text = walk.nextNode(); const range = document.createRange(); range.selectNode(text); const r = range.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  deck.note.words = words;
  const onWords = `(() => { const c = ${post}.querySelector('.kb-graffiti-ink'), k = c.width / c.getBoundingClientRect().width; return ${INK(words.x, words.y, words.x + words.w, words.y + words.h)} / (${words.w} * ${words.h} * k * k); })()`;
  await deck.run(1.6);
  const paintedAfter = await cam.evaluate(inPatch), bare = await cam.evaluate(onWords);
  deck.assert(`the patch is clear (${paintedAfter} of ${paintedBefore} px left)`, paintedAfter < paintedBefore * 0.02);
  deck.assert(`the words are clear before the new drawing (${(bare * 100).toFixed(1)}% under paint)`, bare < 0.01);
  const rest = await cam.evaluate(ALL);
  deck.assert(`the rest of the wall is still painted (${rest} px)`, rest > (painted - paintedBefore) * 0.7);
  deck.assert('the scrub is the reader\'s screen only: the saved wall is what it was', (await cam.evaluate(saved)) === before);
  deck.still('the words scrubbed clear');

  /* --- and straight away another player draws over them ------------------------------------------------------------------------------------------------------ */
  await drawsAs(deck, over.seat, deck.note.play, over.draw);
  await goesOn('drawn over: the can on the words');
  deck.note.wentUp = wentUp;
  await deck.run(0.8);
  const red = await cam.evaluate(RED);
  deck.assert(`the scrawl the reader scrubbed off stays gone under the new drawing (${red} of ${redBefore} red px)`, redBefore > 5000 && red < redBefore * 0.03);
  const under = await cam.evaluate(onWords), full = await cam.evaluate(ALL);
  deck.assert(`the words are covered by the new drawing (${(under * 100).toFixed(0)}% under paint)`, under > 0.8);
  deck.assert(`the wall is as busy as it began (${painted} then ${full} painted px)`, full > painted * 0.95);
  deck.still('drawn over again: the wall as busy as it began');
  /* The take's last sounds are scheduled a little past 0.9 s after the still: a shorter foot ends the film before them and the score is refused. */
  await endTake(deck, 1.2);
}

export async function after(deck, { score, wav }) {
  deck.assert(`the film has sound (WAV peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
  /* The score names a decoded file by its bytes' hash, so the can's sound is told from every other. */
  const sha = createHash('sha256').update(readFileSync(new URL('../../../instances/divided-world/ui/sounds/graffiti-spray.mp3', import.meta.url))).digest('hex');
  const sources = new Set(score.events.filter((e) => e.op === 'set' && e.args[0] === 'buffer' && score.buffers[e.args[1]]?.sha256 === sha).map((e) => e.node));
  const starts = score.events.filter((e) => e.op === 'start' && sources.has(e.node)).map((e) => e.args[0] - score.zero);
  deck.assert(`the can sounds once for each drawing and at no other time (${starts.length} for ${deck.note.wentUp.length})`, starts.length === deck.note.wentUp.length);
  /* `from` is read after the frame the drawing was first seen on, so its sound starts up to two frames before it. */
  for (const { from } of deck.note.wentUp) {
    const at = starts.filter((t) => t >= from - 2 / deck.fps - 0.001 && t <= from + 1 / deck.fps + 0.001);
    deck.assert(`the can's sound starts once with the drawing at ${from.toFixed(2)} s (starts at ${starts.map((t) => t.toFixed(2)).join(', ') || 'none'})`, at.length === 1);
  }
}
