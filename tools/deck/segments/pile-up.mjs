/**
 * The pile-up (docs/plans/2026-12-21-effects-deck-plan.md, Task 15, and its owner's answers of 2026-12-22, which take Hot Box out of the
 * design's eight): the run sheet's seven cards landed on one post, one after another, each with its landing, and a reader clearing every layer
 * that has a way out. Post 2 of the first thread,
 * a reader's seat (no `as`), starting in the house theme light. The sheet's entry names no post, so the take says it by its number in the thread. No label.
 *
 * The landings, in the order of the sheet's `cards`: Graffiti (with its caster's first tag, which a play of it must carry), Whoops!, Steel Chair,
 * Feelin' Fab, Autocorrect, It's Curtains, Tune It Out. Each is asserted on the page where the effect bands draw it
 * (docs/plans/2026-12-18-effect-bands-design.md, section 2): the foil in `ground`, the tape in the words, the wall and the ink in `surface` (the
 * ink over the wall), the chair in `thrown`, then the row's layers in `rowOrder` (the curtain, then the set). Should the engine refuse a card the sheet
 * holds an alternate for (Below the Fold for It's Curtains, AdFlock for Tune It Out), the alternate is landed and cleared in its place (the fold's bar,
 * which is outside every layer, first of all; the pop-ups after the curtain) and `note.alternates` says so. A card played under the shut fold has no
 * landing, and is recorded in `note.unlanded`. After the Steel Chair's landing the take also waits for the throw itself (the chair's dent drawn and the
 * post no longer settling), so no card is played while the chair is still on its way.
 *
 * The five clears, outermost first: Tune It Out's two dials (by keys, as e2e/tune-dial.ts), It's Curtains' press, Whoops!'s scrub, Graffiti's scrub
 * (the wall is under the ink, so it comes after it; a reader's scrub of a wall is theirs for the visit), then Autocorrect's peek. Steel Chair and
 * Feelin' Fab give a reader no way out, so they stay. The two scrubs are a quick hand's: over the splat wide and fast, warming up and then tiring
 * (`SCRUB`); over the wall calmer, going back along the lines as they were sprayed (`WALL_HAND`).
 *
 * The seven looks are the sheet's, in its order of first appearance: the take starts in the first, puts on the second at the hit of the last card's
 * landing, and one more on the frame each of the five layers clears.
 */
import { readFileSync } from 'node:fs';
import { buzz, glide, seeded } from '../../hype/pointer.mjs';
import { thrownObject } from '../thrown.mjs';

/* The stencil pack, by URL: the tools' type check takes no import path that ends in .ts. */
const { STENCILS } = await import(new URL('../../../instances/divided-world/cards/graffiti/stencils.ts', import.meta.url).href);
/* Read here and not through shoot.mjs, which is still running its own top level when it loads this module. */
const SHEET = JSON.parse(readFileSync(new URL('../../../instances/divided-world/ui/deck/run-sheet.json', import.meta.url), 'utf8'));
/** The sheet's looks, in its segments' order of first appearance. */
const LOOKS = /** @type {[string, string?][]} */ ([...new Map(SHEET.filter((e) => e.look).map((e) => [`${e.look} ${e.mode ?? ''}`, e.mode ? [e.look, e.mode] : [e.look]])).values()]);
export const stage = { look: LOOKS[0][0], mode: LOOKS[0][1] };
/** The sheet names no post for this take: it films the stage's own thread (tools/deck/segments.test.mjs). */
export const posts = [];
/**
 * The scrubbing hand. `energies` are [share of the scrub's expected length, energy of tools/hype/pointer.mjs's `buzz`], past 1 for a wider and
 * faster stroke than its desperate one: it warms up, works hardest, then tires. `tempo` runs the hand's own clock slower, so the wide stroke is not
 * also a blur. A splat is worked in rows `rowPx` apart, at `row` px a second, until less than `tail` of its paint is left; `stroke` is how many seconds
 * the button is held before the hand lifts (the card judges a layer clean when a stroke ends).
 */
const SCRUB = { energies: [[0, 1.5], [0.08, 2.15], [0.2, 2.7], [0.6, 2.4], [0.8, 1.95]], tempo: 0.764, row: 900, rowPx: 100, tail: 0.01, stroke: 3.25 };
/**
 * A wall is a few lines, not a sheet: a calmer hand goes back along them as they were sprayed (`path`, the take's own tag), `row` px a second, and
 * holds the button longer; what is left after that it goes after speck by speck.
 */
const WALL_HAND = { ...SCRUB, energies: [[0, 0.6], [0.08, 0.9], [0.2, 1.2], [0.6, 1.05], [0.8, 0.85]], tempo: 0.9, row: 300, stroke: 8 };
const SEQ = 2;
/** The seed of the take's tag: the hand that sprays it (`tagOf`). */
const TAG_SEED = 23;
const POST = `document.getElementById('post-${SEQ}')`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The take's tag, around the owner's M: the painted M of Super Mario Sunshine (the stencil pack's `sunshine`,
 * instances/divided-world/cards/graffiti/stencils.ts) sprayed red in the middle of the post, where a reader sees it once Whoops!'s ink is scrubbed off,
 * and around it the card's own art's curls (instances/divided-world/ui/cards/graffiti/art.webp): loose lines of loops in cyan, pink and lime, three lines
 * either side of the M, one over another, crossing where they meet. The M is the last thing sprayed, so it lies
 * over the loops. A draw is groups or a stencil, never both, so the M is sprayed freehand from the stencil's strokes, in the tag's one group, larger
 * than a stencil is placed. Every line is a stock cap's, so the card's painter lets it run (instances/divided-world/cards/graffiti/drips.ts).
 * A curl is a loop thrown back over the line as it goes on (x = run + across sin, y = rise cos, in radians of the hand's turn), and each loop's size,
 * lean and run is the hand's, from `seeded(seed)`, so the take sprays the same tag every time.
 * `em` is the drawer's box in ems; the points are ems from its middle, as one box-attached group at the middle draws them. Its lines are in the
 * order they are sprayed, which is the order a hand scrubbing them goes back along. `stencils` is the pack the M is read from.
 * @param {{ w: number, h: number }} em @param {number} seed @param {Record<string, { strokes: readonly { cap: string, points: readonly (readonly [number, number])[] }[] }>} [stencils]
 */
export function tagOf(em, seed, stencils = STENCILS) {
  if (!stencils.sunshine) throw new Error("the stencil pack has no `sunshine` (the owner's M, PR #2399): the pile-up's tag is sprayed around it");
  const rnd = seeded(seed);
  const r2 = (n) => Math.round(n * 100) / 100;
  const jitter = (n, by) => n * (1 + (rnd() * 2 - 1) * by);
  /** A line of curls from `x0` to `x1` (shares of the box's width, its loops' outer edges) about height `y` (a share of its height). */
  const curls = (can, y, x0, x1, { loops, rise, across, tilt }) => {
    const left = (x0 - 0.5) * em.w, right = (x1 - 0.5) * em.w, mid = (y - 0.5) * em.h;
    const run = (right - left) / (loops * 2 * Math.PI);
    /* Each loop's own size, and how far it runs, the hand's; the next loop's are eased toward along the turn, so the line never jumps. */
    const sizes = Array.from({ length: loops + 1 }, () => ({ rise: jitter(rise, 0.3), across: jitter(across, 0.25), run: jitter(run, 0.3), dy: (rnd() * 2 - 1) * 1.1 }));
    const points = [];
    let x = left;
    const STEPS = 18;
    /* From a quarter turn before the first loop's foot (the line comes in from the left) to a quarter turn past the last (it trails off). */
    for (let i = -STEPS / 4; i <= loops * STEPS + STEPS / 4; i++) {
      const t = (i / STEPS) * 2 * Math.PI, k = Math.max(0, Math.min(loops - 1, Math.floor(i / STEPS))), f = Math.max(0, Math.min(1, i / STEPS - k));
      const ease = (a, b) => a + (b - a) * (0.5 - Math.cos(f * Math.PI) / 2);
      const s = { rise: ease(sizes[k].rise, sizes[k + 1].rise), across: ease(sizes[k].across, sizes[k + 1].across), run: ease(sizes[k].run, sizes[k + 1].run), dy: ease(sizes[k].dy, sizes[k + 1].dy) };
      if (i > -STEPS / 4) x += s.run * ((2 * Math.PI) / STEPS);
      const px = x + s.across * Math.sin(t), py = mid + s.dy + tilt * (x - left) + s.rise * Math.cos(t) - s.rise * 0.15;
      points.push([px, py]);
    }
    /* The hand's runs add up to more or less than the line it meant: the line is stretched across to lie from `x0` to `x1`, loops and all. */
    const xs = points.map(([px]) => px), lo = Math.min(...xs), k = (right - left) / (Math.max(...xs) - lo);
    return { can, cap: 'stock', points: points.map(([px, py]) => [r2(left + (px - lo) * k), r2(py)]) };
  };
  /** A drawing of the stencil pack, `size` ems across, its middle at (x, y) in shares of the box. */
  const drawn = (key, can, x, y, size) => stencils[key].strokes.map((s) => ({
    can, cap: s.cap === 'skinny' ? 'skinny' : 'stock',
    points: s.points.map(([u, v]) => [r2((x - 0.5) * em.w + (u - 0.5) * size), r2((y - 0.5) * em.h + (v - 0.5) * size)]),
  }));
  return {
    box: em,
    groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: [
      curls('cyan', 0.27, 0.03, 0.35, { loops: 3, rise: 2.7, across: 2.9, tilt: -0.04 }),
      curls('pink', 0.5, 0.05, 0.37, { loops: 3, rise: 3, across: 3, tilt: 0.03 }),
      curls('lime', 0.74, 0.02, 0.34, { loops: 3, rise: 2.7, across: 2.9, tilt: -0.03 }),
      curls('lime', 0.73, 0.65, 0.98, { loops: 3, rise: 2.7, across: 2.9, tilt: 0.03 }),
      curls('pink', 0.51, 0.63, 0.96, { loops: 3, rise: 3, across: 3, tilt: -0.03 }),
      curls('cyan', 0.26, 0.66, 0.97, { loops: 3, rise: 2.7, across: 2.9, tilt: 0.04 }),
      ...drawn('sunshine', 'red', 0.5, 0.5, 19),
    ] }],
  };
}

/**
 * The alternate to land for `card` when playing it threw `error`: the run sheet's entry that `replaces` it, with the refusal as its reason. Null
 * when the error is not the engine refusing the play (tools/deck/stage.mjs words a refusal) or the sheet holds no alternate: the take then throws.
 * @param {{ alternates?: { card: string, replaces: string }[] }} entry @param {string} card @param {unknown} error
 * @returns {{ card: string, replaces: string, reason: string } | null}
 */
export function alternateFor(entry, card, error) {
  const reason = error instanceof Error ? error.message : String(error);
  if (!reason.includes(' was refused: ')) return null;
  const alt = entry.alternates?.find((a) => a.replaces === card);
  return alt ? { card: alt.card, replaces: card, reason } : null;
}

/** The page's readings the take asks for, installed once: the paint left on a surface's canvases and the nearest of it to a point. */
const READINGS = `(() => {
  const post = () => ${POST};
  const canvases = (sel) => [...post().querySelectorAll(sel)].filter((c) => c.width > 0 && c.height > 0);
  const painted = (sel, over = 40) => {
    const out = [];
    for (const c of canvases(sel)) {
      const r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, kx = r.width / c.width, ky = r.height / c.height;
      for (let y = 0; y < c.height; y += 6) for (let x = 0; x < c.width; x += 6) if (d[(y * c.width + x) * 4 + 3] > over) out.push([r.left + x * kx, r.top + y * ky]);
    }
    return out;
  };
  window.__pileUp = {
    paint: (sel) => painted(sel).length,
    /** A point to press on, picked by \`r\` (0 to 1): solid paint where there is any, for a press on a thinned edge starts no stroke. */
    any(sel, r) { const solid = painted(sel, 250); const all = solid.length > 0 ? solid : painted(sel); const q = all[Math.floor(r * all.length)]; return q ? { x: q[0], y: q[1] } : null; },
    nearest(sel, x, y, skip = 0) {
      const all = painted(sel).filter(([px, py]) => Math.hypot(px - x, py - y) >= skip);
      let best = null, d = Infinity;
      for (const [px, py] of all) { const q = Math.hypot(px - x, py - y); if (q < d) { d = q; best = { x: px, y: py }; } }
      return best;
    },
    box(sel) {
      const all = painted(sel);
      if (all.length === 0) return null;
      const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
      const x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    },
  };
})()`;

/** A line's length, px. @param {{ x: number, y: number }[]} line */
const lengthOf = (line) => line.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - line[i].x, b.y - line[i].y), 0);

/** The point `d` px along a line of points (its end past its length). @param {{ x: number, y: number }[]} line @param {number} d */
function pointAlong(line, d) {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= len) return { x: a.x + ((b.x - a.x) * d) / (len || 1), y: a.y + ((b.y - a.y) * d) / (len || 1) };
    d -= len;
  }
  return line[line.length - 1];
}

/**
 * Scrubs a surface's paint off with a mouse held down: the hand goes to paint, presses and works over it, its energy rising and then tiring, until
 * `gone` says so. With `rows` (a splat, which covers its box) it goes back and forth down what is still painted, row by row; without
 * (a wall's lines), and for the last specks of a splat, it goes after the nearest paint. A hand given a `path` goes along it first. It lifts and presses again
 * every few seconds, as a hand does (a stroke is counted when it ends). The pointer starts at `from`; `reach(to, seconds)` glides it, and `p` is
 * where it ends. `seconds` is how long this scrub is expected to take: the hand's energy rises and falls over that length. `gone` is asked after
 * every filmed frame, so the take's look changes on the frame the layer clears.
 */
async function scrubOff({ deck, sel, gone, seed, from, reach, seconds, rows: byRows = false, with: SC = SCRUB }) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (expr) => cam.evaluate(expr);
  const at = (x, y, skip = 0) => ev(`window.__pileUp.nearest(${JSON.stringify(sel)}, ${x}, ${y}, ${skip})`);
  let box = await ev(`window.__pileUp.box(${JSON.stringify(sel)})`);
  const full = await ev(`window.__pileUp.paint(${JSON.stringify(sel)})`);
  let p = from;
  const first = await ev(`window.__pileUp.any(${JSON.stringify(sel)}, 0.3)`);
  await reach(first, 0.5, p);
  p = first;
  await cam.press();
  const { energies } = SC;
  let rows = Math.max(1, Math.ceil(box.h / SC.rowPx));
  let hand = null, energy = 0, done = false, lifts = 0, stroke = 0, left = full, along = 0, mark = full, still = 0;
  const rnd = seeded(seed);
  for (let i = 0; i < 40 * F && !done; i++) {
    const e = energies.findIndex(([t]) => Math.round(t * seconds * F) === i);
    if (e >= 0) { energy = energies[e][1]; hand = buzz({ box, seed: seed + e, from: p, energy }); }
    if (byRows && left > full * SC.tail) {
      /* The work goes down the painted box and back up it, a row at a time, each row the other way. */
      along += SC.row / F;
      const k = Math.floor(along / box.w) % (2 * rows), u = along % box.w, row = k < rows ? k : 2 * rows - 1 - k;
      hand.seek({ x: box.x + (k % 2 ? box.w - u : u), y: box.y + ((row + 0.5) * box.h) / rows });
    } else if (SC.path && along < SC.length) {
      /* Down the lines as they were drawn. */
      along += SC.row / F;
      hand.seek(pointAlong(SC.path, along));
    } else if (i % 6 === 0) {
      const next = (await at(p.x, p.y, 40)) ?? (await at(p.x, p.y));
      if (next) hand.seek(next);
    }
    p = hand.step(SC.tempo / F);
    await cam.move(p.x, p.y);
    await deck.frame();
    done = await ev(gone);
    if (done) break;
    if (i % 12 === 11) {
      left = await ev(`window.__pileUp.paint(${JSON.stringify(sel)})`);
      if (left < mark * 0.97) { mark = left; still = 0; } else still++;
    }
    /* The hand lifts every five seconds (a stroke is counted when it ends), and after two with nothing coming off, and presses on paint somewhere
       else: a press that falls on a drip or a fleck starts no stroke. */
    if (++stroke >= SC.stroke * F || still >= 10) {
      await cam.release();
      await deck.frame();
      /* The stroke that just ended may be the one that clears the layer. */
      done = await ev(gone);
      if (done) break;
      /* The rows are drawn over what is still painted. */
      if (byRows) { box = (await ev(`window.__pileUp.box(${JSON.stringify(sel)})`)) ?? box; rows = Math.max(1, Math.ceil(box.h / SC.rowPx)); }
      const again = await ev(`window.__pileUp.any(${JSON.stringify(sel)}, ${rnd()})`);
      if (again) {
        await reach(again, 0.35, p); p = again; await cam.press();
        /* A new hand where the pointer now is: the old one would carry on from where it was, and the held pointer would jump. */
        hand = buzz({ box, seed: seed + 100 + lifts++, from: p, energy });
      }
      stroke = 0; still = 0;
    }
  }
  await cam.release();
  return { done, p };
}

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (expr) => cam.evaluate(expr);
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  deck.note.alternates = [];
  deck.note.looks = [];
  deck.note.order = { landed: [], cleared: [] };

  /* A look put on in place, as the stage's `look` sets the player's own preference. The page draws it with a frame, so it is asked for on the frame a layer clears and the next filmed frames wear it. */
  const worn = (/** @type {[string, string?]} */ [key, mode]) => `(() => {
    const root = document.documentElement, link = document.querySelector('link#kb-theme');
    return root.getAttribute('data-kb-theme') === ${JSON.stringify(key)}${mode ? ` && root.getAttribute('data-kb-mode') === ${JSON.stringify(mode)}` : ''}
      && Boolean(link?.sheet) && link.sheet.href.endsWith(link.getAttribute('href'));
  })()`;
  const putOn = (/** @type {[string, string?]} */ [key, mode]) => ev(`(() => { void window.__kbDeck.look(${JSON.stringify(key)}${mode ? `, ${JSON.stringify(mode)}` : ''}); })()`);
  let look = 0;
  /* The change under way: put on once, then looked for on each filmed frame that follows, whatever the hand does meanwhile. */
  let due = /** @type {{ to: [string, string?], how: 'cleared' | 'landed', card: string, frames: number } | null} */ (null);
  const changeLook = async (card, how = /** @type {'cleared' | 'landed'} */ ('cleared')) => {
    due = { to: LOOKS[++look], how, card, frames: 0 };
    await putOn(due.to);
  };
  const seeLook = async () => {
    if (!due) return;
    const { to, how, card } = due, frames = ++due.frames, ok = await ev(worn(to)), name = to.join(' ');
    if (!ok && frames < 6) return;
    due = null;
    deck.assert(`${card} has ${how}, and the look is ${name} within ${frames} frame(s) of it`, ok);
    if (how === 'cleared') deck.note.order.cleared.push(card);
    deck.note.looks.push({ look: name, [how]: card, t: Number(deck.t.toFixed(3)) });
  };
  const nextLook = async (cleared) => {
    await changeLook(cleared);
    while (due) { await deck.frame(); await seeLook(); }
  };

  await ev(READINGS);
  /* Every look's sheet and pictures are fetched once before the film, so a change in the film is not a load. */
  for (const l of [...LOOKS.slice(1), LOOKS[0]]) {
    await putOn(l);
    let ok = false;
    for (let i = 0; i < 500 && !(ok = await ev(worn(l))); i++) await sleep(20);
    if (!ok) throw new Error(`the look ${l.join(' ')} was not put on`);
  }
  /* The page is scrolled by assigning `scrollTop` (a `scrollTo` awaited under the camera's frozen time never answers). */
  await ev(`(() => { document.scrollingElement.scrollTop += ${POST}.getBoundingClientRect().top - 90; })()`);
  await deck.start();

  let p = { x: 1500, y: 560 }, legSeed = 3;
  await cam.move(p.x, p.y);
  const reach = async (to, seconds, from = p) => {
    const path = glide(from, to, seconds, { seed: legSeed++ });
    await deck.run(seconds, async (t) => { p = path.at(t + 1 / F); await cam.move(p.x, p.y); });
  };
  const until = async (expr, seconds) => {
    let v = await ev(expr);
    for (let i = 0; i < seconds * F && !v; i++) { await deck.frame(); v = await ev(expr); }
    return v;
  };
  deck.note.looks.push({ look: LOOKS[0].join(' '), cleared: null, t: 0 });
  await deck.run(0.5);
  deck.still('the post, before the first card');

  /* ---- the landings ----------------------------------------------------------------------------------------------------------------------------------- */
  /* Tune It Out's channels hold a still copy of the post, which can carry a landing card caught mid-flight, so what is inside the set is not counted. */
  const LANDING = `[...document.querySelectorAll('.kb-landing-layer, .kb-landing-flood')].some((e) => !e.closest('.dw-tune'))`;
  const SHUT_FOLD = `${POST}.querySelector('.kb-fold-toggle[aria-expanded="false"]') !== null`;
  const band = (sel) => `(${POST}.querySelector(${JSON.stringify(sel)})?.closest('div[data-kb-band]')?.getAttribute('data-kb-band') ?? null)`;
  const z = (sel) => `Number(${POST}.querySelector(${JSON.stringify(sel)})?.closest('[data-kb-row-layer]')?.style.zIndex ?? NaN)`;
  /* The hit: the flood of the card's color starts to open (engine/ui/cards/Landing.tsx), with the hit's sound and the shake. */
  const HIT = `[...document.querySelectorAll('.kb-landing-flood')].some((f) => !f.closest('.dw-tune') && f.getAnimations({ subtree: true }).some((a) => a.effect.getTiming().delay > 0 && a.currentTime >= a.effect.getTiming().delay))`;
  /* With `onHit`, the sheet's last card by default, the look changes on the landing's hit (at once for a play that has no landing). */
  const land = async (wanted, spec, settle = 0.5, onHit = wanted === deck.entry.cards.at(-1)) => {
    let card = wanted, id;
    /* Under Below the Fold's shut bar the engine has no words to land on: the play is at rest at once, and the reader meets it on unfolding. */
    const unseen = await ev(SHUT_FOLD);
    deck.assert(`no landing is under way before ${card} is played`, !(await ev(LANDING)));
    try { id = await deck.play({ card, seq: SEQ, ...spec }); } catch (e) {
      const alt = alternateFor(deck.entry, wanted, e);
      if (!alt) throw e;
      say(`${wanted} was refused; ${alt.card} is landed in its place`);
      deck.note.alternates.push(alt);
      card = alt.card;
      id = await deck.play({ card, seq: SEQ, seat: spec.seat });
    }
    if (unseen) {
      (deck.note.unlanded ??= []).push(card);
      if (onHit) { await changeLook(card, 'landed'); while (due) { await deck.frame(); await seeLook(); } }
    } else {
      deck.assert(`${card}'s landing is drawn`, await until(LANDING, 3));
      if (onHit) {
        deck.assert(`${card}'s landing hits`, await until(HIT, 3));
        await changeLook(card, 'landed');
        while (due) { await deck.frame(); await seeLook(); }
      }
      deck.assert(`${card}'s landing is over`, await until(`!(${LANDING})`, 8));
    }
    await deck.run(settle);
    deck.note.order.landed.push(card);
    say(`${card} landed`);
    return { id, card };
  };
  const layer = async (label, sel, want) => {
    await until(`${band(sel)} === ${JSON.stringify(want)}`, 3);
    const got = await ev(band(sel));
    deck.assert(`${label} is drawn in the \`${want}\` band (${got})`, got === want);
  };

  const em = await ev(`(() => { const b = ${POST}.querySelector('.kb-act-main'), r = b.getBoundingClientRect(), f = parseFloat(getComputedStyle(b).fontSize); return { w: Math.round((r.width / f) * 10) / 10, h: Math.round((r.height / f) * 10) / 10 }; })()`);
  const tag = tagOf(em, TAG_SEED);
  const ADS = `${POST}.querySelectorAll('.dw-ad').length`;
  let zs = [], chair = '', curtainZ = 0, folded = false, flocked = false;
  /* The clips the set showed while it was tuned: only a shown channel's clip goes to the mixer (instances/divided-world/ui/tune-it-out/Cover.tsx). */
  const shown = new Set();
  /* Each of the sheet's cards: who lands it, and what the page then shows. */
  const LANDINGS = {
    graffiti: async () => {
      await land('graffiti', { seat: 'snuckles', first: tag });
      await layer("Graffiti's wall", '.kb-graffiti-ink', 'surface');
      deck.assert('the wall has paint on it', (await ev(`window.__pileUp.paint('.kb-graffiti-ink')`)) > 100);
    },
    whoops: async () => {
      await land('whoops', { seat: 'wholesome', config: { color: '#ff3d7f' } }, 0.5);
      await layer("Whoops!'s ink", '.kb-whoops-ink', 'surface');
      deck.assert('the ink is over the wall: its slot in the band comes after the wall\'s', await ev(`Boolean(${POST}.querySelector('.kb-graffiti-ink').compareDocumentPosition(${POST}.querySelector('.kb-whoops-ink')) & Node.DOCUMENT_POSITION_FOLLOWING)`));
    },
    'steel-chair': async () => {
      /* The object thrown is rolled from the play's id, and one in ten is not a chair: ids are spent first for the id this play takes to roll one. */
      await deck.spare(1);
      ({ id: chair } = await land('steel-chair', { seat: 'roboto' }, 0));
      deck.note.chair = chair;
      /* The next card waits for the throw itself, not for a time: the chair has hit (its dent is drawn) and the effect no longer says it is moving
         the post (engine/ui/cards/settling.ts). It holds whether the throw runs under the landing or after it (#2376). */
      const SETTLED = `${POST}.querySelector('.dw-chair-dent[data-play="${chair}"]') !== null && !${POST}.matches('[data-kb-settling]') && ${POST}.querySelector('[data-kb-settling]') === null`;
      deck.assert('the chair has hit and settled', await until(SETTLED, 10));
      await deck.run(0.3);
      deck.assert(`the Steel Chair threw a chair (the play's id rolls ${thrownObject(chair)})`, thrownObject(chair) === 'chair');
      await layer('the chair', '.dw-chair-layer', 'thrown');
      deck.assert('the chair draws as a solid', await ev(`${POST}.querySelector('.dw-chair-layer')?.getAttribute('data-dw-chair-drawing') === 'solid'`));
    },
    'feelin-fab': async () => {
      await land('feelin-fab', { seat: 'tweener' });
      await layer("Feelin' Fab's foil", '.dw-fab-foil', 'ground');
    },
    autocorrect: async () => {
      await land('autocorrect', { seat: 'accountant', config: { phrase: 'B flat', replacement: 'in tune' } });
      deck.assert('the tape is in the line with the words, in no band', (await ev(`${POST}.querySelector('.dw-ac-piece') !== null`)) && (await ev(band('.dw-ac-piece'))) === null);
    },
    'its-curtains': async () => {
      zs = await ev(`['ground', 'surface', 'thrown'].map((b) => Number(getComputedStyle(${POST}.querySelector('div[data-kb-band="' + b + '"]')).zIndex))`);
      deck.assert(`the bands stack ground under surface under thrown (z ${zs.join(', ')})`, zs[0] < zs[1] && zs[1] < zs[2]);
      folded = (await land('its-curtains', { seat: 'wholesome', config: { fabric: 'red' } })).card === 'below-the-fold';
      if (folded) {
        deck.assert('Below the Fold has folded the post to its bar', await until(SHUT_FOLD, 3));
      } else {
        curtainZ = await ev(z('.kb-row-cover .dw-curtain'));
        deck.assert(`the curtain hangs over the bands (z ${curtainZ} over ${zs[2]})`, curtainZ > zs[2]);
      }
    },
    'tune-it-out': async () => {
      flocked = (await land('tune-it-out', { seat: 'accountant' }, 0.6)).card === 'adflock';
      if (flocked) {
        deck.assert('no pop-up is drawn while the cover over the post is shut', (await ev(ADS)) === 0);
      } else if (!folded) {
        const tuneZ = await ev(z('.kb-row-cover .dw-tune'));
        deck.assert(`the set is over the curtain (z ${tuneZ} over ${curtainZ}), and it is the one cover drawn`, tuneZ > curtainZ && (await ev(`[...${POST}.querySelectorAll('.dw-curtain')].every((e) => e.closest('.dw-tune'))`)));
      } else {
        deck.assert('the fold is outside the set: the post is still its bar', await ev(SHUT_FOLD));
      }
    },
  };
  for (const card of deck.entry.cards) {
    if (!Object.hasOwn(LANDINGS, card)) throw new Error(`the take has no landing for the sheet's card "${card}"`);
    await LANDINGS[card]();
  }
  deck.still(folded || flocked ? 'all seven landed' : 'all seven landed: the set over the row');

  /* A press of the hand at the middle of what `expr` finds. */
  const tap = async (expr, seconds) => {
    const to = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await reach(to, seconds);
    await cam.press();
    await deck.run(0.08);
    await cam.release();
  };

  /* ---- Below the Fold, where it stands in for the curtain: its bar, outside every layer ---------------------------------------------------------------- */
  if (folded) {
    await deck.run(0.8);
    await tap(`${POST}.querySelector('.kb-fold-toggle')`, 0.9);
    deck.assert('the post has unfolded', await until(`!(${SHUT_FOLD})`, 3));
    await nextLook('below-the-fold');
    await deck.run(1.4);
  }

  /* ---- Tune It Out: the two dials, by keys ------------------------------------------------------------------------------------------------------------ */
  if (!flocked) {
    const DIAL = (name) => `document.querySelector('.dw-tune [role=slider][aria-label="${name}"]')`;
    const read = (name) => ev(`(() => { const d = ${DIAL(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
    const press = (name, key) => ev(`(() => { const d = ${DIAL(name)}; if (!d) return; d.focus({ preventScroll: true }); d.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); })()`);
    const kept = await ev(`(() => { try { for (const k of Object.keys(localStorage)) { if (!k.startsWith('kb-reader:')) continue; const v = JSON.parse(localStorage.getItem(k)); if (v?.station) return v; } return null; } catch { return null; } })()`);
    deck.assert('the set kept its station for the reader', kept?.station);
    const SHOWN = `(() => { const v = document.querySelector('.dw-tune video.dw-tune-clip'); return v && !v.hidden ? v.currentSrc : ''; })()`;
    const dialBox = await ev(`(() => { const r = ${DIAL('Fine tuning')}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await reach(dialBox, 0.8);
    const STEP = 0.008;
    /* The keys come at a hand's uneven pace: 3 to 6 frames apart. */
    const beat = seeded(71);
    for (let i = 0, next = 0; i < 30 * F; i++) {
      if (await ev(`${POST}.querySelector('.kb-row-cover .dw-tune') === null`)) break;
      if (i === next) {
        next += 3 + Math.floor(beat() * 4);
        for (const [name, goal] of [['Fine tuning', kept.station.x], ['Vertical hold', kept.station.y]]) {
          const at = await read(name);
          if (at === null || Math.abs(goal - at) <= 0.012) continue;
          const diff = goal - at;
          await press(name, Math.abs(diff) > 5 * STEP ? (diff > 0 ? 'PageUp' : 'PageDown') : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
          break;
        }
      }
      await deck.frame();
      const c = await ev(SHOWN);
      if (c) shown.add(c);
    }
    deck.assert('the set showed a channel\'s clip as it was tuned', shown.size > 0);
    deck.assert('the set has tuned in and gone', await ev(`${POST}.querySelector('.kb-row-cover .dw-tune') === null`));
    await nextLook('tune-it-out');
    if (!folded) deck.assert('the curtain is what hides the post now', await until(`${POST}.querySelector('.kb-row-cover .dw-curtain-button') !== null`, 3));
    await deck.run(1.0);
  }

  /* ---- It's Curtains: a press ------------------------------------------------------------------------------------------------------------------------- */
  if (!folded) {
    const face = await ev(`(() => { const r = ${POST}.querySelector('.kb-row-cover .dw-curtain-button').getBoundingClientRect(); return { x: r.left + r.width * 0.52, y: r.top + r.height * 0.55 }; })()`);
    await reach(face, 0.9);
    await deck.run(0.8);
    await cam.press();
    await deck.run(0.1);
    await cam.release();
    deck.assert('the curtain has opened', await until(`${POST}.querySelector('.kb-row-cover') === null`, 8));
    await nextLook('its-curtains');
    await deck.run(1.0);
    deck.still('the curtain open: the pile under it');
  }

  /* ---- AdFlock, where it stands in for the set: every window closed ------------------------------------------------------------------------------------- */
  if (flocked) {
    deck.assert('the pop-ups have arrived', await until(`${ADS} > 0 && ${POST}.querySelector('[data-dw-arriving]') === null`, 20));
    await deck.run(0.8);
    /* The front window each time, by its no-thanks line where its × is a decoy; a dodging × is pressed again where it went, a hydra's until its spawns are spent. */
    const FRONT = `[...${POST}.querySelectorAll('.dw-ad')].at(-1)`;
    const CLOSE = `(${FRONT}).querySelector('.dw-ad-nt') ?? (${FRONT}).querySelector('.dw-ad-x')`;
    /* A window hanging over the row's top can lie under the fold's bar, which is outside every layer: it is moved down first, by its title bar's arrow keys. */
    const BURIED = `(() => { const b = ${CLOSE}, r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`;
    for (let i = 0; i < 80 && (await ev(ADS)) > 0; i++) {
      if (await ev(BURIED)) {
        await ev(`(() => { const t = (${FRONT}).querySelector('.dw-ad-tb'); t.focus({ preventScroll: true }); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); })()`);
        await deck.run(0.1);
        continue;
      }
      await tap(CLOSE, 0.4);
      await deck.run(0.25);
    }
    deck.assert('every pop-up is closed', (await ev(ADS)) === 0);
    await nextLook('adflock');
    await deck.run(1.0);
  }

  /* ---- the two scrubs --------------------------------------------------------------------------------------------------------------------------------- */
  const scrub = async (sel, gone, seed, seconds, byRows = false, hand = SCRUB) => {
    const got = await scrubOff({ deck, sel, gone, seed, from: p, reach, seconds, rows: byRows, with: hand });
    p = got.p;
    return got.done;
  };

  const INK_GONE = `(() => { const w = ${POST}.querySelector('.kb-whoops'); if (!w) return true; return (w.getAttribute('data-kb-layers') ?? '').split(' ').every((l) => l === 'clean') || window.__pileUp.paint('.kb-whoops-ink') === 0; })()`;
  const inked = await ev(`window.__pileUp.paint('.kb-whoops-ink')`);
  deck.assert(`the ink is on the post (${inked} samples)`, inked > 0);
  deck.assert("Whoops!'s ink is scrubbed away", await scrub('.kb-whoops-ink', INK_GONE, 31, 14, true));
  await nextLook('whoops');
  await deck.run(0.8);
  deck.still('the ink scrubbed off: the wall under it');

  /* Where the tag's lines lie on the screen: its points are ems from the middle of the post's words box. They are gone along in the order they were
     sprayed, every other one from its end, so the hand turns back at the end of a line rather than crossing the post to start the next. */
  const mid = await ev(`(() => { const b = ${POST}.querySelector('.kb-act-main'), r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, f: parseFloat(getComputedStyle(b).fontSize) }; })()`);
  const sprayed = tag.groups[0].strokes.flatMap((s, i) => { const line = s.points.map(([x, y]) => ({ x: mid.x + x * mid.f, y: mid.y + y * mid.f })); return i % 2 ? line.reverse() : line; });
  const walled = await ev(`window.__pileUp.paint('.kb-graffiti-ink')`);
  deck.assert(`the wall's paint is still there (${walled} samples)`, walled > 100);
  /* The wall's canvas must be there to be clean: a wall that vanished (redrawn at a look change) has no paint either. */
  const WALL_GONE = `[...${POST}.querySelectorAll('.kb-graffiti-ink')].some((c) => c.width > 0 && c.height > 0) && window.__pileUp.paint('.kb-graffiti-ink') <= ${Math.floor(walled * 0.02)}`;
  deck.assert("Graffiti's paint is scrubbed away", await scrub('.kb-graffiti-ink', WALL_GONE, 41, 9, false, { ...WALL_HAND, path: sprayed, length: lengthOf(sprayed) }));
  deck.note.paint = { before: walled, after: await ev(`window.__pileUp.paint('.kb-graffiti-ink')`) };
  await nextLook('graffiti');
  await deck.run(0.8);

  /* ---- Autocorrect: a peek ---------------------------------------------------------------------------------------------------------------------------- */
  const hit = await ev(`(() => { const r = ${POST}.querySelector('.dw-ac-piece .dw-ac-hit').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })()`);
  /* How far the tape is lifted from its end, as a share of the piece: its body's mask is clear that far (e2e/autocorrect.spec.ts reads the same). */
  const LIFT = `(() => { const piece = ${POST}.querySelector('.dw-ac-piece'), body = piece.querySelector('.dw-ac-body'); const m = /linear-gradient\\(90deg, transparent 0px, transparent ([\\d.]+)px/.exec(body.style.cssText); return m ? Number(m[1]) / body.offsetWidth : 0; })()`;
  /* The tape is taken by its right end and pulled back over itself. */
  await reach({ x: hit.x + hit.w - 4, y: hit.y }, 0.8);
  await cam.press();
  const pull = glide(p, { x: hit.x - 12, y: hit.y + 4 }, 1.4, { seed: 51, settle: false });
  let lifted = 0, looked = false;
  for (let i = 0; i < 1.4 * F; i++) {
    p = pull.at((i + 1) / F);
    await cam.move(p.x, p.y);
    await deck.frame();
    await seeLook();
    lifted = await ev(LIFT);
    /* Put on while the hand is still pulling: the frames that wear it are the pull's own. */
    if (!looked && lifted >= 0.6) { await changeLook('autocorrect'); looked = true; }
  }
  for (let i = 0; i < F; i++) { await deck.frame(); await seeLook(); }
  lifted = await ev(LIFT);
  deck.assert(`the tape is peeked: ${Math.round(lifted * 100)}% of the piece is lifted`, looked && lifted >= 0.6);
  deck.still('the tape peeked: the words under it');
  await cam.release();
  await deck.run(1.0);

  /* ---- what is left ----------------------------------------------------------------------------------------------------------------------------------- */
  const clips = await ev(`Object.values(window.__deckScore().media).map((m) => m.src)`);
  /* Tune It Out's set plays its channel through the mixer; AdFlock, standing in for it, has no clip of its own. */
  if (!flocked) deck.assert('a clip the set showed is in the score', clips.some((c) => shown.has(c)));
  deck.assert('every clip in the score has its source', clips.every(Boolean));
  deck.assert('the covers are still gone, the ink and the wall still clean', (await ev(`${POST}.querySelector('.kb-row-cover') === null`)) && (await ev(INK_GONE)) && (await ev(WALL_GONE)));
  deck.assert('the chair and the foil, which a reader cannot clear, are still on the post', await ev(`${POST}.querySelector('.dw-chair-layer') !== null && ${POST}.querySelector('.dw-fab-foil') !== null`));
  deck.assert(`all seven looks were worn (${deck.note.looks.map((l) => l.look).join(', ')})`, LOOKS.length === 7 && look === LOOKS.length - 1);
  deck.still('the end: what a reader cannot clear');
}
