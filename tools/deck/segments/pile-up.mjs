/**
 * The pile-up (docs/plans/2026-12-21-effects-deck-plan.md, Task 15; docs/plans/2026-12-21-effects-deck-design.md, section 3): eight cards landed on
 * one post, one after another, each with its landing, and a reader clearing every layer that has a way out. Post 2 of the first thread, in the
 * house theme light, a reader's seat (no `as`). The sheet's entry names no post, so the take says it by its number in the thread.
 *
 * The landings, in the sheet's order: Graffiti (with its caster's first tag, which a play of it must carry), Whoops!, Steel Chair, Feelin' Fab,
 * Autocorrect, Hot Box, It's Curtains, Tune It Out. Each is asserted on the page where the effect bands draw it
 * (docs/plans/2026-12-18-effect-bands-design.md, section 2): the foil in `ground`, the tape in the words, the wall and the ink in `surface` (the
 * ink over the wall), the chair in `thrown`, then the row's layers in `rowOrder` (the smoke, then the curtain, then the set). Should the engine refuse a
 * card the sheet holds an alternate for (Below the Fold for It's Curtains, AdFlock for Tune It Out), the alternate is landed and cleared in its place
 * (the fold's bar, which is outside every layer, first of all; the pop-ups, which are inside the smoke, after it) and `note.alternates` says so.
 * Not every mix of them films: with both at once (Below the Fold and AdFlock), Autocorrect's peek fails, with no `.dw-ac-piece` left on the post
 * (not root-caused). A card played under the shut fold has no landing, and is recorded in `note.unlanded`.
 *
 * The clears, outermost first: Tune It Out's two dials (by keys, as e2e/tune-dial.ts), It's Curtains' press, Hot Box's wave, Whoops!'s scrub,
 * Graffiti's scrub (the wall is under the ink, so it comes after it; a reader's scrub of a wall is theirs for the visit), then Autocorrect's peek.
 * Steel Chair and Feelin' Fab give a reader no way out, so they stay. The look changes on the frame each layer clears: six changes and the look
 * the take starts in are the sheet's seven, in its order of first appearance.
 */
import { buzz, glide, seeded } from '../../hype/pointer.mjs';
import { thrownObject } from '../thrown.mjs';

export const stage = { look: 'house', mode: 'light' };

/** The sheet's seven looks, in its order of first appearance. */
/** @type {[string, string?][]} */
const LOOKS = [['house', 'light'], ['fan-site'], ['midnight'], ['blue-steel'], ['house', 'dark'], ['hot-rod'], ['minimal-green']];
const SEQ = 2;
const BODY = 'It is not B flat. It is closer to a B.';
const POST = `document.getElementById('post-${SEQ}')`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A wave of paint across a box of `em` (the drawer's box in ems), about height `y` from `x0` to `x1`, as e2e/graffiti.spec.ts draws them.
 * @param {{ w: number, h: number }} em @param {[string, string, number, number, number, number]} stroke
 */
const wave = (em, [can, cap, y, x0, x1, amp]) => ({
  can, cap,
  points: Array.from({ length: 25 }, (_, i) => [
    Math.round((x0 + (x1 - x0) * (i / 24) - 0.5) * em.w * 100) / 100,
    Math.round((y + amp * Math.sin((i / 24) * Math.PI * 4) - 0.5) * em.h * 100) / 100,
  ]),
});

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

/** The page's readings the take asks for, installed once: the paint left on a surface's canvases, the nearest of it to a point, and the smoke over the words. */
const READINGS = `(() => {
  const post = () => ${POST};
  const canvases = (sel) => [...post().querySelectorAll(sel)].filter((c) => c.width > 0 && c.height > 0);
  const painted = (sel) => {
    const out = [];
    for (const c of canvases(sel)) {
      const r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, kx = r.width / c.width, ky = r.height / c.height;
      for (let y = 0; y < c.height; y += 6) for (let x = 0; x < c.width; x += 6) if (d[(y * c.width + x) * 4 + 3] > 40) out.push([r.left + x * kx, r.top + y * ky]);
    }
    return out;
  };
  const wordRects = () => {
    const rects = [], walk = document.createTreeWalker(post().querySelector('.kb-act-main'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.data.trim().length < 2 || !${JSON.stringify(BODY)}.includes(n.data.trim()) || n.parentElement.closest('.kb-visually-hidden, .dw-ac-tape')) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) rects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    return rects;
  };
  window.__pileUp = {
    paint: (sel) => painted(sel).length,
    /** A painted point picked by \`r\` (0 to 1) from all of them. */
    any(sel, r) { const all = painted(sel); const q = all[Math.floor(r * all.length)]; return q ? { x: q[0], y: q[1] } : null; },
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
    words() {
      const rects = wordRects();
      const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y));
      return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
    },
    /** The smoke's mean alpha (0 to 255) over the words, sampled every 8 px along them (null with no sample), and what there was to sample. */
    smoke() {
      const tiles = canvases('canvas.dw-hotbox-smoke').map((c) => ({ c, r: c.getBoundingClientRect() }));
      let sum = 0, n = 0;
      const rects = wordRects();
      for (const w of rects) for (let x = w.x + 2; x < w.x + w.w; x += 8) for (const y of [w.y + w.h * 0.3, w.y + w.h * 0.7]) {
        const t = tiles.find(({ r }) => x >= r.left && x < r.right && y >= r.top && y < r.bottom);
        if (!t) continue;
        const k = t.c.width / t.r.width;
        sum += t.c.getContext('2d').getImageData(Math.round((x - t.r.left) * k), Math.round((y - t.r.top) * k), 1, 1).data[3]; n++;
      }
      return { mean: n === 0 ? null : sum / n, samples: n, tiles: tiles.length, rects: rects.length };
    },
  };
})()`;

/**
 * Scrubs a surface's paint off with a mouse held down: the hand goes to paint, presses and works over it, its energy rising and then tiring, until
 * `gone` says so. With `rows` (a splat, which covers its box) it goes back and forth down the painted box, row by row, until most is off; without
 * (a wall's lines), and for what a splat has left, it goes after the nearest paint. It lifts and presses again
 * every few seconds, as a hand does (a stroke is counted when it ends). The pointer starts at `from`; `reach(to, seconds)` glides it, and `p` is
 * where it ends. `seconds` is how long this scrub is expected to take: the hand's energy rises and falls over that length. `gone` is asked after
 * every filmed frame, so the take's look changes on the frame the layer clears.
 */
async function scrubOff({ deck, sel, gone, seed, from, reach, seconds, rows: byRows = false }) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (expr) => cam.evaluate(expr);
  const at = (x, y, skip = 0) => ev(`window.__pileUp.nearest(${JSON.stringify(sel)}, ${x}, ${y}, ${skip})`);
  const box = await ev(`window.__pileUp.box(${JSON.stringify(sel)})`);
  const full = await ev(`window.__pileUp.paint(${JSON.stringify(sel)})`);
  let p = from;
  const first = await at(box.x, box.y);
  await reach(first, 0.5, p);
  p = first;
  await cam.press();
  /* [share of the expected length, energy]: it warms up, works hardest, then tires. */
  const energies = [[0, 0.35], [0.07, 0.65], [0.18, 0.95], [0.6, 0.75], [0.8, 0.55]];
  const rows = Math.max(1, Math.ceil(box.h / 45));
  let hand = null, energy = 0, done = false, lifts = 0, stroke = 0, left = full, along = 0, mark = full, still = 0;
  const rnd = seeded(seed);
  for (let i = 0; i < 40 * F && !done; i++) {
    const e = energies.findIndex(([t]) => Math.round(t * seconds * F) === i);
    if (e >= 0) { energy = energies[e][1]; hand = buzz({ box, seed: seed + e, from: p, energy }); }
    if (byRows && left > full * 0.15) {
      /* The work goes down the painted box and back up it, a row at a time, each row the other way. */
      along += 560 / F;
      const k = Math.floor(along / box.w) % (2 * rows), u = along % box.w, row = k < rows ? k : 2 * rows - 1 - k;
      hand.seek({ x: box.x + (k % 2 ? box.w - u : u), y: box.y + ((row + 0.5) * box.h) / rows });
    } else if (i % 10 === 0) {
      const next = (await at(p.x, p.y, 40)) ?? (await at(p.x, p.y));
      if (next) hand.seek(next);
    }
    p = hand.step(1 / F);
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
    if (++stroke >= 5 * F || still >= 10) {
      await cam.release();
      await deck.frame();
      /* The stroke that just ended may be the one that clears the layer. */
      done = await ev(gone);
      if (done) break;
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
  const nextLook = async (cleared) => {
    const to = LOOKS[++look], name = to.join(' ');
    await putOn(to);
    let frames = 0, ok = false;
    for (; !ok && frames < 6; frames++) { await deck.frame(); ok = await ev(worn(to)); }
    deck.assert(`${cleared} has cleared, and the look is ${name} within ${frames} frame(s) of it`, ok);
    deck.note.order.cleared.push(cleared);
    deck.note.looks.push({ look: name, cleared, t: Number(deck.t.toFixed(3)) });
  };

  await ev(READINGS);
  /* No sample is no reading, never a thin smoke: null compares as 0, so a wave would pass on it. */
  const smoke = async () => {
    const got = await ev(`window.__pileUp.smoke()`);
    if (!Number.isFinite(got?.mean)) throw new Error(`no reading of the smoke over the words: ${got?.samples} samples, from ${got?.tiles} smoke canvases and ${got?.rects} word rects`);
    return /** @type {number} */ (got.mean);
  };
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
  deck.note.looks.push({ look: 'house light', cleared: null, t: 0 });
  await deck.run(0.5);
  deck.still('the post, before the first card');

  /* ---- the landings ----------------------------------------------------------------------------------------------------------------------------------- */
  /* Tune It Out's channels hold a still copy of the post, which can carry a landing card caught mid-flight, so what is inside the set is not counted. */
  const LANDING = `[...document.querySelectorAll('.kb-landing-layer, .kb-landing-flood')].some((e) => !e.closest('.dw-tune'))`;
  const SHUT_FOLD = `${POST}.querySelector('.kb-fold-toggle[aria-expanded="false"]') !== null`;
  const band = (sel) => `(${POST}.querySelector(${JSON.stringify(sel)})?.closest('div[data-kb-band]')?.getAttribute('data-kb-band') ?? null)`;
  const z = (sel) => `Number(${POST}.querySelector(${JSON.stringify(sel)})?.closest('[data-kb-row-layer]')?.style.zIndex ?? NaN)`;
  const land = async (wanted, spec, settle = 0.5) => {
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
    } else {
      deck.assert(`${card}'s landing is drawn`, await until(LANDING, 3));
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
  const tag = { box: em, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: /** @type {[string, string, number, number, number, number][]} */ ([['cyan', 'stock', 0.34, 0.06, 0.7, 0.09], ['lime', 'stock', 0.66, 0.3, 0.94, 0.09]]).map((s) => wave(em, s)) }] };
  await land('graffiti', { seat: 'snuckles', first: tag });
  await layer("Graffiti's wall", '.kb-graffiti-ink', 'surface');
  deck.assert('the wall has paint on it', (await ev(`window.__pileUp.paint('.kb-graffiti-ink')`)) > 100);

  await land('whoops', { seat: 'wholesome', config: { color: '#ff3d7f' } }, 0.8);
  await layer("Whoops!'s ink", '.kb-whoops-ink', 'surface');
  deck.assert('the ink is over the wall: its slot in the band comes after the wall\'s', await ev(`Boolean(${POST}.querySelector('.kb-graffiti-ink').compareDocumentPosition(${POST}.querySelector('.kb-whoops-ink')) & Node.DOCUMENT_POSITION_FOLLOWING)`));

  /* The object thrown is rolled from the play's id, and one in ten is not a chair: ids are spent first for the id this play takes to roll one. */
  await deck.spare(1);
  const { id: chair } = await land('steel-chair', { seat: 'roboto' }, 1.6);
  deck.note.chair = chair;
  deck.assert(`the Steel Chair threw a chair (the play's id rolls ${thrownObject(chair)})`, thrownObject(chair) === 'chair');
  await layer('the chair', '.dw-chair-layer', 'thrown');
  deck.assert('the chair draws as a solid', await ev(`${POST}.querySelector('.dw-chair-layer')?.getAttribute('data-dw-chair-drawing') === 'solid'`));

  await land('feelin-fab', { seat: 'tweener' });
  await layer("Feelin' Fab's foil", '.dw-fab-foil', 'ground');
  const zs = await ev(`['ground', 'surface', 'thrown'].map((b) => Number(getComputedStyle(${POST}.querySelector('div[data-kb-band="' + b + '"]')).zIndex))`);
  deck.assert(`the bands stack ground under surface under thrown (z ${zs.join(', ')})`, zs[0] < zs[1] && zs[1] < zs[2]);

  await land('autocorrect', { seat: 'accountant', config: { phrase: 'B flat', replacement: 'in tune' } }, 1.0);
  deck.assert('the tape is in the line with the words, in no band', (await ev(`${POST}.querySelector('.dw-ac-piece') !== null`)) && (await ev(band('.dw-ac-piece'))) === null);

  await land('hot-box', { seat: 'snuckles', config: { color: '#bfe6dc' } }, 2.0);
  const smokeZ = await ev(z('.dw-hotbox'));
  deck.assert(`Hot Box fills the post's row, over the bands (a row layer at z ${smokeZ}), at its finest rung`, smokeZ > zs[2] && (await ev(`${POST}.querySelector('.dw-hotbox').getAttribute('data-dw-fog-level') === '0'`)));

  const ADS = `${POST}.querySelectorAll('.dw-ad').length`;
  const curtain = await land('its-curtains', { seat: 'wholesome', config: { fabric: 'red' } }, 1.0);
  const folded = curtain.card === 'below-the-fold';
  let curtainZ = 0;
  if (folded) {
    deck.assert('Below the Fold has folded the post to its bar', await until(SHUT_FOLD, 3));
  } else {
    curtainZ = await ev(z('.kb-row-cover .dw-curtain'));
    deck.assert(`the curtain hangs over the smoke (z ${curtainZ} over ${smokeZ})`, curtainZ > smokeZ);
  }

  const set = await land('tune-it-out', { seat: 'accountant' }, 1.0);
  const flocked = set.card === 'adflock';
  if (flocked) {
    deck.assert('no pop-up is drawn while the cover over the post is shut', (await ev(ADS)) === 0);
  } else if (!folded) {
    const tuneZ = await ev(z('.kb-row-cover .dw-tune'));
    deck.assert(`the set is over the curtain (z ${tuneZ} over ${curtainZ}), and it is the one cover drawn`, tuneZ > curtainZ && (await ev(`[...${POST}.querySelectorAll('.dw-curtain')].every((e) => e.closest('.dw-tune'))`)));
  } else {
    deck.assert('the fold is outside the set: the post is still its bar', await ev(SHUT_FOLD));
  }
  deck.still(folded || flocked ? 'all eight landed' : 'all eight landed: the set over the row');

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
    }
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
    await deck.run(2.4);
    deck.still('the curtain open: the pile under the smoke');
  }

  /* ---- Hot Box: a wave of the hand over the words ----------------------------------------------------------------------------------------------------- */
  const words = await ev(`window.__pileUp.words()`);
  const thick = await smoke();
  deck.assert(`the smoke lies over the words (mean alpha ${thick.toFixed(0)} of 255)`, thick > 60);
  await reach({ x: words.x - 20, y: words.y + words.h / 2 }, 0.8);
  const waveBox = { x: words.x - 10, y: words.y - 10, w: words.w + 20, h: words.h + 20 };
  let hand = buzz({ box: waveBox, seed: 21, from: p, energy: 0.3 });
  let left = thick;
  for (let i = 0; i < 8 * F; i++) {
    if (i === 45) hand = buzz({ box: waveBox, seed: 22, from: p, energy: 0.6 });
    if (i % 8 === 0) hand.seek({ x: words.x + words.w * (((i / 8) % 7) / 6), y: words.y + words.h / 2 });
    p = hand.step(1 / F);
    await cam.move(p.x, p.y);
    await deck.frame();
    left = await smoke();
    if (left < thick * 0.25) break;
  }
  deck.assert(`the smoke is parted over the words (mean alpha ${left.toFixed(0)}, from ${thick.toFixed(0)})`, left < thick * 0.25);
  deck.note.smoke = { before: Math.round(thick), after: Math.round(left) };
  await nextLook('hot-box');
  deck.still('the smoke parted over the words');
  await deck.run(0.6);

  /* ---- AdFlock, where it stands in for the set: every window closed, inside the smoke ------------------------------------------------------------------ */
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
  const scrub = async (sel, gone, seed, seconds, byRows = false) => {
    const got = await scrubOff({ deck, sel, gone, seed, from: p, reach, seconds, rows: byRows });
    p = got.p;
    return got.done;
  };

  const INK_GONE = `(() => { const w = ${POST}.querySelector('.kb-whoops'); if (!w) return true; return (w.getAttribute('data-kb-layers') ?? '').split(' ').every((l) => l === 'clean') || window.__pileUp.paint('.kb-whoops-ink') === 0; })()`;
  const inked = await ev(`window.__pileUp.paint('.kb-whoops-ink')`);
  deck.assert(`the ink is on the post (${inked} samples)`, inked > 0);
  deck.assert("Whoops!'s ink is scrubbed away", await scrub('.kb-whoops-ink', INK_GONE, 31, 28, true));
  await nextLook('whoops');
  await deck.run(1.0);
  deck.still('the ink scrubbed off: the wall under it');

  const walled = await ev(`window.__pileUp.paint('.kb-graffiti-ink')`);
  deck.assert(`the wall's paint is still there (${walled} samples)`, walled > 100);
  /* The wall's canvas must be there to be clean: a wall that vanished (redrawn at a look change) has no paint either. */
  const WALL_GONE = `[...${POST}.querySelectorAll('.kb-graffiti-ink')].some((c) => c.width > 0 && c.height > 0) && window.__pileUp.paint('.kb-graffiti-ink') <= ${Math.floor(walled * 0.02)}`;
  deck.assert("Graffiti's paint is scrubbed away", await scrub('.kb-graffiti-ink', WALL_GONE, 41, 15));
  deck.note.paint = { before: walled, after: await ev(`window.__pileUp.paint('.kb-graffiti-ink')`) };
  await nextLook('graffiti');
  await deck.run(0.8);

  /* ---- Autocorrect: a peek ---------------------------------------------------------------------------------------------------------------------------- */
  const hit = await ev(`(() => { const r = ${POST}.querySelector('.dw-ac-piece .dw-ac-hit').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })()`);
  /* How far the tape is lifted from its end, as a share of the piece: its body's mask is clear that far (e2e/autocorrect.spec.ts reads the same). */
  const LIFT = `(() => { const piece = ${POST}.querySelector('.dw-ac-piece'), body = piece.querySelector('.dw-ac-body'); const m = /linear-gradient\\(90deg, transparent 0px, transparent ([\\d.]+)px/.exec(body.style.cssText); return m ? Number(m[1]) / body.offsetWidth : 0; })()`;
  /* The tape is taken by its right end and pulled back over itself, so the hand (and the smoke it holds off, which closes behind it) finishes over the words. */
  await reach({ x: hit.x + hit.w - 4, y: hit.y }, 0.8);
  await cam.press();
  const pull = glide(p, { x: hit.x - 12, y: hit.y + 4 }, 1.4, { seed: 51, settle: false });
  let lifted = 0, looked = false;
  for (let i = 0; i < 1.4 * F; i++) {
    p = pull.at((i + 1) / F);
    await cam.move(p.x, p.y);
    await deck.frame();
    lifted = await ev(LIFT);
    if (!looked && lifted >= 0.6) { await nextLook('autocorrect'); looked = true; }
  }
  await deck.run(1.5);
  lifted = await ev(LIFT);
  deck.assert(`the tape is peeked: ${Math.round(lifted * 100)}% of the piece is lifted`, looked && lifted >= 0.6);
  deck.still('the tape peeked: the words under it');
  await cam.release();
  await deck.run(0.6);

  /* One last wide wave across the whole post, over the words' height: the smoke, long since rolled back, parts again, and what a reader cannot clear shows under it. */
  const area = await ev(`(() => { const r = ${POST}.querySelector('.kb-act-main').getBoundingClientRect(); return { x: r.left + 60, y: r.top + 60, w: r.width - 120, h: r.height - 100 }; })()`);
  await reach({ x: area.x, y: area.y + area.h / 2 }, 0.5);
  const back = await smoke();
  deck.assert(`the smoke has rolled back over the words (mean alpha ${back.toFixed(0)})`, back > 60);
  const line = await ev(`window.__pileUp.words()`);
  let parted = back;
  const sweep = buzz({ box: area, seed: 61, from: p, energy: 1 });
  for (let i = 0; i < 3 * F; i++) {
    sweep.seek({ x: area.x + area.w * Math.min(1, i / (2.6 * F)), y: Math.max(area.y, line.y + line.h / 2 + area.h * 0.25 * Math.sin((i / F) * 7)) });
    p = sweep.step(1 / F);
    await cam.move(p.x, p.y);
    await deck.frame();
    parted = Math.min(parted, await smoke());
  }
  deck.assert(`the last wave parts the smoke over the words again (mean alpha down to ${parted.toFixed(0)}, from ${back.toFixed(0)})`, parted < back * 0.6);

  /* ---- what is left ----------------------------------------------------------------------------------------------------------------------------------- */
  deck.assert('the covers are still gone, the ink and the wall still clean', (await ev(`${POST}.querySelector('.kb-row-cover') === null`)) && (await ev(INK_GONE)) && (await ev(WALL_GONE)));
  deck.assert('the chair and the foil, which a reader cannot clear, are still on the post', await ev(`${POST}.querySelector('.dw-chair-layer') !== null && ${POST}.querySelector('.dw-fab-foil') !== null`));
  deck.assert(`all seven looks were worn (${deck.note.looks.map((l) => l.look).join(', ')})`, look === LOOKS.length - 1);
  deck.still('the end: what a reader cannot clear');
}
