/**
 * The pile-up (docs/plans/2026-12-21-effects-deck-plan.md, Task 15, and its owner's answers of 2026-12-22, which take Hot Box out of the
 * design's eight; of the owner's first watch of the take, which took Steel Chair out, since its hit replayed after every later card, and landed Below
 * the Fold last; and of their second: "Pileup: autocorrect is also not too visible with where it occurs on the stack. Let's go Fab -> Autocorrect ->
 * Graffiti -> whoops. Also, switching between themes as different users doing casts works, but switching between themes for the cleanup doesn't make
 * as much sense. Seems the cleanup should be all one theme"): the run sheet's seven cards landed on one post, one after another, each with its
 * landing, capped off by slamming it shut, and a reader clearing every layer that has a way out. The post is Hotel Mario's, opening a thread the take
 * writes before the film (`THREAD`), with Snuckles's answer under it. The sheet's entry names no post and no seat: the take signs its players in
 * itself (`CASTERS`, `CLEANER`). No label.
 *
 * The landings, in the order of the sheet's `cards`: Feelin' Fab, Autocorrect (`CORRECTION`, held on the foil for a beat, `STRIP_HOLD`, before
 * anything covers it), Graffiti (with its caster's first tag, which a play of it must carry: the owner's M and four scribbles around it, `tagOf`, the
 * first line of words left clear; sprayed on by the game once the landing is over, and played by another player than the one whose screen is filmed,
 * `HANDS`, since a reader's own drawing is there whole at once), Whoops! (in a purple the wall has no line in), It's Curtains, Tune It Out, Below the
 * Fold. Each is asserted on the page where the effect bands draw it (docs/plans/2026-12-18-effect-bands-design.md, section 2): the foil in `ground`, the tape in the words, the wall
 * and the ink in `surface` (the ink over the wall), then the row's layers in `rowOrder` (the curtain, then the set), and last the fold, which slams the
 * row shut into its bar, outside every layer (segments/10-below-the-fold.mjs). The bar holds for a beat. Should the engine refuse Tune It Out, the
 * sheet's alternate, AdFlock, is landed and cleared in its place (its pop-ups after the curtain) and `note.alternates` says so.
 *
 * Each cast is seen by another player in their own look: the take cuts to the next of the sheet's seven looks (in their order of first appearance)
 * before each card is played, cast 1 in the first and cast 7 in the seventh (`note.looks`), and signs in that cast's player (`CASTERS`), seven players in
 * all, each with a character, Aura and a hand on the HUD (`note.seats`). The clean-up is one player, the first cast's (Reply Guy, down to his own foil), in one look, house dark
 * (`CLEANUP`), signed in again before the fold is pressed open and to the end (`note.cleanup`). No clear changes the look or the player.
 *
 * Autocorrect's strips are read on the foil, each piece's box and its word's, and held to them twice more: when the curtain has opened, and just
 * before the peek. Each must be the size it was and cover its word (`stripsHold`), whatever the fold's swing did to the post in between.
 *
 * Tune It Out's wrong channels in this film are the owner's own cartoons alone (`HOTEL_MARIO`): the reader's deal comes from the screens' own dice,
 * and `stage.chance` seeds them with one whose deal is those (the game's pool is not changed). The take asserts it of the deal the set kept, and of
 * every clip it showed. The seed does not fix the deal: how many throws the page made before the set dealt varies from run to run (see `stage`).
 *
 * The six clears, outermost first: Below the Fold's bar (pressed open), Tune It Out's two dials (by keys, as e2e/tune-dial.ts), It's Curtains' press,
 * Whoops!'s scrub, Graffiti's scrub (the wall is under the ink, so it comes after it; a reader's scrub of a wall is theirs for the visit), then
 * Autocorrect's peek. Feelin' Fab gives a reader no way out, so it is left shining at the end. The two scrubs are a quick hand's: over the splat wide
 * and fast, warming up and then tiring (`SCRUB`); over the wall going back along the marks as they were sprayed, the scribbles first and the M last
 * (`WALL_HAND`). The note records each scrub's length (`note.scrubs`).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buzz, glide, seeded } from '../../hype/pointer.mjs';
import { gesture, seatAs, sprayed, spraysHeard } from '../take.mjs';

/* The stencil pack, by URL: the tools' type check takes no import path that ends in .ts. */
const { STENCILS } = await import(new URL('../../../instances/divided-world/cards/graffiti/stencils.ts', import.meta.url).href);
/* Read here and not through shoot.mjs, which is still running its own top level when it loads this module. */
const SHEET = JSON.parse(readFileSync(new URL('../../../instances/divided-world/ui/deck/run-sheet.json', import.meta.url), 'utf8'));
/** The sheet's looks, in its segments' order of first appearance. */
const LOOKS = /** @type {[string, string?][]} */ ([...new Map(SHEET.filter((e) => e.look).map((e) => [`${e.look} ${e.mode ?? ''}`, e.mode ? [e.look, e.mode] : [e.look]])).values()]);
/**
 * `chance` seeds the screens' dice, from which Tune It Out deals the reader's channels: one whose deal is the owner's cartoons alone (`HOTEL_MARIO`).
 * The live set deals with 19 throws (instances/divided-world/ui/tune-it-out/tuning.ts's `fresh`) after every throw the page made before it, and how
 * many those were is not fixed: runs of this take have dealt from 62 to 66 throws down the stream, and earlier takes from 59 or from 78, one set's
 * worth more. No seed deals the cartoons at every depth. `pile-up-646` does at 60 to 64, 66 and 79 to 81 throws, found by dealing each seed offline
 * at each depth; the take asserts the deal, so a run dealt otherwise fails and is shot again.
 */
export const stage = { look: LOOKS[0][0], mode: LOOKS[0][1], chance: 'pile-up-646' };
/** The sheet names no post for this take: it films the stage's own thread (tools/deck/segments.test.mjs). */
export const posts = [];
/**
 * The scrubbing hand. `energies` are [share of the scrub's expected length, energy of tools/hype/pointer.mjs's `buzz`], past 1 for a wider and
 * faster stroke than its desperate one: it warms up, works hardest, then tires. `tempo` runs the hand's own clock slower, so the wide stroke is not
 * also a blur. A splat is worked in rows `rowPx` apart, at `row` px a second, until less than `tail` of its paint is left; then the hand goes where the
 * flecks are thickest (the most paint in a `cell`-px square), and presses there when it lifts, for rows swept over a wall that is mostly clean pass the
 * last flecks at full speed: they lie along the splat's edges and between the rows. `stroke` is how many seconds the button is held before the hand lifts
 * (the card judges a layer clean when a stroke ends).
 */
export const SCRUB = { energies: [[0, 1.5], [0.08, 2.15], [0.2, 2.7], [0.6, 2.4], [0.8, 1.95]], tempo: 0.764, row: 900, rowPx: 100, tail: 0.2, cell: 90, stroke: 3.25 };
/**
 * A wall is marks, not a sheet: a hand goes back along them as they were sprayed (`path`, the take's tag's scribbles, then its M's strokes), `row` px a
 * second, wide enough to take a mark's width as it goes, and holds the button longer; what is left after that it goes after speck by speck.
 * `WALL_SECONDS` is how long the scrub is expected to take.
 */
export const WALL_HAND = { ...SCRUB, energies: [[0, 1.6], [0.08, 2.2], [0.2, 2.6], [0.6, 2.4], [0.8, 2.0]], tempo: 1, row: 620, stroke: 8 };
export const WALL_SECONDS = 12;
/**
 * The pile-up's thread, the owner's choice of canvas: Hotel Mario opens it, and that opening post is where every card lands; Snuckles answers under it.
 * The take writes it on the fake before the film, each poster wearing the Front Door's own pictures (instances/divided-world/ui/front-door.ts), so it
 * can move to a shared world of real posts later without a reshoot, the words, names and pictures being the same. Each poster has posted once before,
 * in a thread of its own days earlier, so neither post here is a first post that makes an entrance (no debut band over either).
 */
export const THREAD = {
  title: 'Finally, no more fangames!',
  opening: { name: 'Hotel Mario', body: "Every day I hear da same thing. Fangame dis, fangame dat. I'm sick of it! When are we gonna play some REAL games, quality licensed stuff, like Hotel Mario?! Everyone fuggetsabout Hotel Mario! I'm done with it. I'm gonna write a lettah" },
  reply: { seat: 'snuckles', name: 'Snuckles', body: "You can't think of [b]any[/b] reason why someone might appreciate fangames?" },
};
/**
 * Whose screen each card's cast is filmed on: seven players, each signed in for their own cast, with a character, Aura and a hand (`ready`), who
 * play it too, save where `HANDS` names another. The film's cast has five seats; the take seats the other two itself (`ADDED`). The first caster, Reply Guy (`tweener`), comes back to do the clean-up (`CLEANER`). A caster sees
 * the effects as any reader does: an effect asks only whether its reader wrote the post (`reader.author`), and Hotel Mario, who did, is no seat.
 */
export const CASTERS = { 'feelin-fab': 'tweener', autocorrect: 'accountant', graffiti: 'snuckles', whoops: 'wholesome', 'its-curtains': 'roboto', 'tune-it-out': 'potato', 'below-the-fold': 'pixel' };
/** Who plays a card in the place of the one whose screen is filmed: the game sprays a wall on only for a reader who did not draw it. */
export const HANDS = { graffiti: 'pixel' };
/** The players the take seats beside the deck's five, by seat and character. */
export const ADDED = { potato: 'Couch Potato', pixel: 'Pixel Pusher' };
export const CLEANER = 'tweener';
/** The opening post's number in its thread. */
const SEQ = 1;
/**
 * The owner's cartoons, the only wrong channels this film's set shows (instances/divided-world/ui/tune-it-out/clips/clips.json): the reader's deal comes
 * from the screens' own dice, which `stage.chance` seeds, and the seed is one whose deal is these alone. The game's pool is not changed.
 */
const HOTEL_MARIO = ['border-1', 'border-2', 'border-3', 'island-1', 'island-2'];
/** Whether a clip's URL is one of the owner's cartoons (the build may add a hash to its name: `border-1-AbC123.webm`). @param {string} src */
const isOurs = (src) => HOTEL_MARIO.some((k) => src.split('/').at(-1).startsWith(`${k}-`) || src.split('/').at(-1).startsWith(`${k}.`));
/** The order the take clears the layers in, outermost first: AdFlock, standing in for Tune It Out, is cleared after the curtain. @param {boolean} flocked */
const CLEARS = (flocked) => (flocked ? ['below-the-fold', 'its-curtains', 'adflock', 'whoops', 'graffiti', 'autocorrect'] : ['below-the-fold', 'tune-it-out', 'its-curtains', 'whoops', 'graffiti', 'autocorrect']);
/**
 * Autocorrect's correction, the post's phrase and the tape's words over it: one place to change it when the post does. The card matches whole words
 * in any case and tapes every occurrence (cards/autocorrect/match.ts), so "Fangame dis, fangame dat" reads "spaghetti dis, spaghetti dat": the tape
 * shows its words as written, so the first is lowercase too. "fangames" further on is another word, and keeps its own.
 */
const CORRECTION = { phrase: 'fangame', replacement: 'spaghetti' };
/** How long the strip is held on the foil, seconds, before the wall lands. */
const STRIP_HOLD = 1.3;
/** The clean-up's one look: a single reader, from the fold's reopening to the end. */
const CLEANUP = /** @type {[string, string]} */ (['house', 'dark']);
/** Whoops!'s ink: a purple the wall has no line in, so the two are told apart as the ink comes off. */
const INK = '#8a3ffc';
const POST = `document.getElementById('post-${SEQ}')`;
/** The post's article, which holds its row and the fold's bar (tools/deck/take.mjs's `ARTICLE`). */
const ARTICLE = `${POST}.closest('article')`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * How much of a rectangle of a filmed frame is the curtain's red: the share of its pixels whose red is strong and well over their green and blue. A
 * frame is the camera's JPEG at any scale; `rect` is in the page's CSS pixels and `css` the page's size, so the frame is first scaled to that. It is
 * what says Tune It Out's picture of the post shows the curtain under the set, as the curtain itself does once the set is gone. The decode is
 * ffmpeg's; what it reads is `onPage` and `redOf`, which are tested without it (a build runner has no ffmpeg).
 * @param {Buffer} jpeg @param {{ x: number, y: number, w: number, h: number }} rect @param {{ width: number, height: number }} css
 */
export function redShare(jpeg, rect, css) {
  const r = onPage(rect, css);
  const out = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'image2pipe', '-i', 'pipe:0', '-vf', `scale=${css.width}:${css.height},crop=${r.w}:${r.h}:${r.x}:${r.y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: jpeg, maxBuffer: 64 * 1024 * 1024 });
  if (out.status !== 0 || out.stdout.length !== r.w * r.h * 3) throw new Error(`redShare: ffmpeg could not read the frame (${out.stderr?.toString().trim() || `${out.stdout.length} bytes`})`);
  return redOf(out.stdout);
}

/**
 * A rectangle of the page in whole CSS pixels, clamped to the page; it throws when nothing of it is on the page.
 * @param {{ x: number, y: number, w: number, h: number }} rect @param {{ width: number, height: number }} css
 */
export function onPage(rect, css) {
  const x = Math.max(0, Math.round(rect.x)), y = Math.max(0, Math.round(rect.y));
  const r = { x, y, w: Math.min(css.width - x, Math.round(rect.w)), h: Math.min(css.height - y, Math.round(rect.h)) };
  if (r.w <= 0 || r.h <= 0) throw new Error(`redShare: the rectangle ${JSON.stringify(rect)} is not on the ${css.width}×${css.height} page`);
  return r;
}

/** The share of an rgb24 buffer's pixels that are the curtain's red: red strong, and well over both green and blue (magenta is not). @param {Uint8Array} rgb */
export function redOf(rgb) {
  const n = Math.floor(rgb.length / 3);
  if (n === 0) return 0;
  let red = 0;
  for (let i = 0; i < n * 3; i += 3) { const [R, G, B] = [rgb[i], rgb[i + 1], rgb[i + 2]]; if (R >= 110 && R >= 1.8 * G && R >= 1.8 * B) red++; }
  return red / n;
}

/**
 * The take's tag: the owner's M, the painted M of Super Mario Sunshine (the stencil pack's `sunshine`, instances/divided-world/cards/graffiti/stencils.ts),
 * sprayed red in the middle of the post, where a reader sees it once Whoops!'s ink is scrubbed off, and around it four scribbles, each by another hand: a
 * quick cyan scrawl up on the left, a lopsided lime tangle low on the right that starts under the M's leg, a short fat yellow slash at the top
 * right, and a skinny pink curl low on the left (sprayed in that order). Their points are written out by hand, so nothing in them repeats evenly; most of the post stays bare.
 * A draw is groups or a stencil, never both, so the M is sprayed freehand from the stencil's strokes, in the tag's one group, larger than a stencil is
 * placed, and last, so it lies over what it crosses. The stock and fat lines run (instances/divided-world/cards/graffiti/drips.ts); the skinny one does not.
 * No mark leaves the post: a group that reaches past its box is moved back inside it (`placementOf`, instances/divided-world/cards/graffiti.ts).
 * `em` is the drawer's box in ems; the points are ems from its middle, as one box-attached group at the middle draws them. It returns the `draw`, and
 * the `hand`: the lines a hand scrubbing the wall goes back along, in ems as the draw's points are, the scribbles first and the M's strokes last.
 * `stencils` is the pack the M is read from.
 * @param {{ w: number, h: number }} em @param {Record<string, { strokes: readonly { cap: string, points: readonly (readonly [number, number])[] }[] }>} [stencils]
 */
export function tagOf(em, stencils = STENCILS) {
  if (!stencils.sunshine) throw new Error("the stencil pack has no `sunshine` (the owner's M, PR #2399): the pile-up's tag is sprayed around it");
  const r2 = (n) => Math.round(n * 100) / 100;
  /** A drawing of the stencil pack, `size` ems across, its middle at (x, y) in shares of the box. */
  const drawn = (key, can, x, y, size) => stencils[key].strokes.map((s) => ({
    can, cap: s.cap === 'skinny' ? 'skinny' : 'stock',
    points: s.points.map(([u, v]) => [r2((x - 0.5) * em.w + (u - 0.5) * size), r2((y - 0.5) * em.h + (v - 0.5) * size)]),
  }));
  const scribbles = [
    /* A quick back-and-forth scrawl, shading on the left under the first line of words, which it leaves clear: each pass a different length, leaning down to the right. */
    { can: 'cyan', cap: 'stock', points: [[-30.2, -5.9], [-27.7, -6.3], [-24.1, -6.9], [-21.4, -7.3], [-19.9, -7.3], [-19.1, -7.0], [-19.6, -6.6], [-22.1, -5.8], [-25.9, -4.9], [-28.7, -4.1], [-30.0, -3.6], [-30.3, -3.3], [-29.3, -3.2], [-26.1, -3.6], [-21.5, -4.4], [-18.1, -4.8], [-16.6, -4.7], [-16.3, -4.4], [-17.2, -3.9], [-20.0, -3.1], [-23.9, -2.2], [-26.9, -1.4], [-28.2, -0.9], [-28.4, -0.6], [-27.8, -0.5], [-25.8, -0.9], [-22.9, -1.6], [-20.3, -1.9], [-18.4, -1.5], [-16.9, -0.7], [-15.8, -0.1]] },
    /* A lopsided tangle: from under the M's right leg, a loose loop, a tighter one leaning the other way, and a tail flicked up. */
    { can: 'lime', cap: 'stock', points: [[3.2, 9.4], [3.8, 9.4], [4.5, 9.4], [5.5, 9.3], [6.5, 9.3], [7.5, 9.2], [8.5, 9.0], [9.5, 8.8], [10.4, 8.5], [11.5, 8.0], [12.5, 7.5], [13.5, 7.0], [14.4, 6.4], [15.2, 5.8], [15.8, 5.2], [16.3, 4.6], [16.6, 3.9], [16.9, 3.2], [17.0, 2.5], [17.1, 1.9], [17.0, 1.3], [16.9, 0.8], [16.6, 0.4], [16.1, 0.0], [15.6, -0.3], [14.9, -0.5], [14.2, -0.6], [13.6, -0.7], [13.1, -0.6], [12.6, -0.4], [12.1, 0.0], [11.6, 0.6], [11.1, 1.1], [10.7, 1.8], [10.5, 2.4], [10.4, 2.9], [10.5, 3.4], [10.8, 4.0], [11.2, 4.6], [11.7, 5.2], [12.3, 5.7], [12.9, 6.1], [13.6, 6.4], [14.4, 6.6], [15.2, 6.7], [16.2, 6.7], [17.2, 6.6], [18.2, 6.5], [19.1, 6.2], [19.8, 5.9], [20.4, 5.5], [21.0, 4.9], [21.5, 4.2], [21.9, 3.4], [22.3, 2.7], [22.6, 2.0], [22.7, 1.4], [22.7, 0.9], [22.6, 0.4], [22.4, -0.1], [22.1, -0.6], [21.7, -0.9], [21.4, -1.2], [21.1, -1.3], [20.8, -1.2], [20.4, -1.0], [19.9, -0.7], [19.5, -0.3], [19.2, 0.1], [19.0, 0.5], [18.9, 0.9], [19.0, 1.3], [19.2, 1.8], [19.6, 2.3], [20.0, 2.8], [20.5, 3.3], [21.0, 3.6], [21.6, 3.8], [22.2, 3.8], [23.0, 3.8], [23.8, 3.6], [24.7, 3.3], [25.5, 3.0], [26.2, 2.6], [26.8, 2.2], [27.3, 1.7], [27.7, 1.0], [28.1, 0.2], [28.4, -0.6], [28.6, -1.3], [28.8, -2.0], [29.0, -2.4]] },
    /* A short fat slash, a little bowed, high on the right. */
    { can: 'yellow', cap: 'fat', points: [[17.6, -9.4], [19.1, -8.8], [20.9, -7.9], [22.4, -7.0], [23.6, -6.1], [24.5, -5.2], [25.1, -4.6]] },
    /* A skinny curl low on the left, wound out from its middle and let go. */
    { can: 'pink', cap: 'skinny', points: [[-21.0, 7.0], [-20.8, 6.9], [-20.6, 6.7], [-20.3, 6.5], [-20.0, 6.3], [-19.7, 6.2], [-19.5, 6.2], [-19.4, 6.3], [-19.2, 6.6], [-19.1, 6.9], [-19.1, 7.2], [-19.1, 7.5], [-19.2, 7.8], [-19.4, 8.0], [-19.7, 8.3], [-20.0, 8.5], [-20.4, 8.7], [-20.7, 8.9], [-21.1, 8.9], [-21.5, 8.8], [-21.9, 8.7], [-22.4, 8.5], [-22.8, 8.2], [-23.2, 7.9], [-23.4, 7.6], [-23.5, 7.2], [-23.6, 6.8], [-23.5, 6.3], [-23.4, 5.8], [-23.2, 5.3], [-22.9, 5.0], [-22.5, 4.7], [-21.9, 4.5], [-21.3, 4.3], [-20.6, 4.2], [-20.0, 4.1], [-19.4, 4.2], [-18.9, 4.4], [-18.3, 4.7], [-17.8, 5.0], [-17.3, 5.4], [-16.9, 5.9], [-16.6, 6.3], [-16.5, 6.8], [-16.5, 7.3], [-16.6, 7.8], [-16.7, 8.3], [-16.8, 8.8], [-16.9, 9.1]] },
  ];
  const m = drawn('sunshine', 'red', 0.5, 0.5, 19);
  /** Whether every point of a line lies within 1.6 ems of a point of another line. */
  const beside = (a, b) => a.every(([x, y]) => b.some(([u, v]) => Math.hypot(u - x, v - y) <= 1.6));
  return {
    draw: { box: em, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: [...scribbles, ...m] }] },
    /* The scribbles, round the post from the top left (the scrawl, the curl, the tangle, the slash), then the M's own strokes: the M is the last thing
       a scrubbing hand reaches, as it was the last thing sprayed. A stroke laid beside one before it (the stencil lays each arch twice, for the width of
       the brush) is gone along once: the hand's sponge takes both. */
    hand: [scribbles[0], scribbles[3], scribbles[1], scribbles[2], ...m.filter((st, i) => i === 0 || !beside(st.points, m[i - 1].points))].map((st) => st.points),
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
export const READINGS = `(() => {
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
    /** The middle of the paint in the \`cell\`-px square that holds the most of it: where a patch of flecks is thickest. */
    densest(sel, cell) {
      const cells = new Map();
      for (const [px, py] of painted(sel)) { const k = Math.floor(px / cell) + ',' + Math.floor(py / cell); const c = cells.get(k) ?? { n: 0, x: 0, y: 0 }; c.n++; c.x += px; c.y += py; cells.set(k, c); }
      let best = null;
      for (const c of cells.values()) if (!best || c.n > best.n) best = c;
      return best ? { x: best.x / best.n, y: best.y / best.n } : null;
    },
    nearest(sel, x, y, skip = 0) {
      const all = painted(sel).filter(([px, py]) => Math.hypot(px - x, py - y) >= skip);
      let best = null, d = Infinity;
      for (const [px, py] of all) { const q = Math.hypot(px - x, py - y); if (q < d) { d = q; best = { x: px, y: py }; } }
      return best;
    },
    /*
     * Autocorrect's pieces and the words they cover, in the post's content box: each piece's box, and the box of each line of each whole-word,
     * any-case occurrence of \`phrase\` in the post's own words (cards/autocorrect/match.ts), the tape's own words, its anchors and the set's picture
     * of the post left out. Both are in reading order, so the first piece is on the first word.
     */
    strips(phrase) {
      const main = post().querySelector('.kb-act-main'), o = main.getBoundingClientRect();
      const rel = (r) => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
      const order = (a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x);
      const strips = [...post().querySelectorAll('.dw-ac-piece')].filter((e) => !e.closest('.dw-tune')).map((e) => rel(e.getBoundingClientRect())).sort(order);
      const re = new RegExp('(?<![\\\\p{L}\\\\p{N}])' + phrase + '(?![\\\\p{L}\\\\p{N}])', 'giu');
      const words = [], walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (n.parentElement.closest('.dw-ac-tape, .dw-ac-piece, .dw-tune, .kb-visually-hidden')) continue;
        for (const m of n.data.matchAll(re)) {
          const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) words.push(rel(q));
        }
      }
      return { strips, words: words.sort(order) };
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

/**
 * Whether Autocorrect's strips cover their words as they did on the foil: as many pieces as words, each piece the size it was on the foil within
 * `slack` px, and covering at least `share` of its word's box. `foil` and `now` are `__pileUp.strips` read then and now. Returns `ok` and the numbers.
 * @param {{ strips: Box[], words: Box[] }} foil @param {{ strips: Box[], words: Box[] }} now
 * @typedef {{ x: number, y: number, w: number, h: number }} Box
 */
export function stripsHold(foil, now, slack = 3, share = 0.9) {
  const cover = (a, b) => (Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) / (b.w * b.h || 1);
  const each = now.strips.map((s, i) => {
    const was = foil.strips[i], word = now.words[i];
    const covered = word ? cover(s, word) : 0;
    return { ok: Boolean(was && word) && Math.abs(s.w - was.w) <= slack && Math.abs(s.h - was.h) <= slack && covered >= share,
      says: `${Math.round(s.w)}×${Math.round(s.h)} px${was ? ` (on the foil ${Math.round(was.w)}×${Math.round(was.h)})` : ''}, covering ${Math.round(covered * 100)}% of its word` };
  });
  const counted = now.strips.length === foil.strips.length && now.strips.length === now.words.length && now.strips.length > 0;
  return { ok: counted && each.every((e) => e.ok), says: `${now.strips.length} piece(s) on ${now.words.length} word(s): ${each.map((e) => e.says).join('; ')}` };
}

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
 * The lines a hand goes back along, joined into one: each in turn, from whichever of its ends is nearer where the hand is by then.
 * @param {{ x: number, y: number }[][]} lines @param {{ x: number, y: number }} from
 */
export function wallPath(lines, from) {
  const out = [];
  let at = from;
  for (const line of lines) {
    const ahead = Math.hypot(line[0].x - at.x, line[0].y - at.y) <= Math.hypot(line.at(-1).x - at.x, line.at(-1).y - at.y);
    const way = ahead ? line : [...line].reverse();
    out.push(...way);
    at = way.at(-1);
  }
  return out;
}

/**
 * Scrubs a surface's paint off with a mouse held down: the hand goes to paint, presses and works over it, its energy rising and then tiring, until
 * `gone` says so. With `rows` (a splat, which covers its box) it goes back and forth down what is still painted, row by row; without
 * (a wall's lines), and for the last specks of a splat, it goes after the nearest paint. A hand given a `path` goes along it first. It lifts and presses again
 * every few seconds, as a hand does (a stroke is counted when it ends). The pointer starts at `from`; `reach(to, seconds)` glides it, and `p` is
 * where it ends. `seconds` is how long this scrub is expected to take: the hand's energy rises and falls over that length. `gone` is asked after
 * every filmed frame, so the scrub ends on the frame the layer clears.
 */
export async function scrubOff({ deck, sel, gone, seed, from, reach, seconds, rows: byRows = false, with: SC = SCRUB }) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (expr) => cam.evaluate(expr);
  const at = (x, y, skip = 0) => ev(`window.__pileUp.nearest(${JSON.stringify(sel)}, ${x}, ${y}, ${skip})`);
  const thickest = () => ev(`window.__pileUp.densest(${JSON.stringify(sel)}, ${SC.cell})`);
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
      const next = SC.cell && byRows ? await thickest() : (await at(p.x, p.y, 40)) ?? (await at(p.x, p.y));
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
    /* The hand lifts after `stroke` seconds (a stroke is counted when it ends), and after two with nothing coming off, and presses on paint somewhere
       else: a press that falls on a drip or a fleck starts no stroke. */
    if (++stroke >= SC.stroke * F || still >= 10) {
      await cam.release();
      await deck.frame();
      /* The stroke that just ended may be the one that clears the layer. */
      done = await ev(gone);
      if (done) break;
      /* The rows are drawn over what is still painted. */
      if (byRows) { box = (await ev(`window.__pileUp.box(${JSON.stringify(sel)})`)) ?? box; rows = Math.max(1, Math.ceil(box.h / SC.rowPx)); }
      const thick = SC.cell && byRows && left <= full * SC.tail ? await thickest() : null;
      const again = thick ? await at(thick.x, thick.y) : await ev(`window.__pileUp.any(${JSON.stringify(sel)}, ${rnd()})`);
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
  deck.note.seats = [];

  /* Whether the page wears a look: the stage's `look` sets the player's own preference, and the page draws it with a frame. */
  const worn = (/** @type {[string, string?]} */ [key, mode]) => `(() => {
    const root = document.documentElement, link = document.querySelector('link#kb-theme');
    return root.getAttribute('data-kb-theme') === ${JSON.stringify(key)}${mode ? ` && root.getAttribute('data-kb-mode') === ${JSON.stringify(mode)}` : ''}
      && Boolean(link?.sheet) && link.sheet.href.endsWith(link.getAttribute('href'));
  })()`;
  const putOn = (/** @type {[string, string?]} */ [key, mode]) => ev(`(() => { void window.__kbDeck.look(${JSON.stringify(key)}${mode ? `, ${JSON.stringify(mode)}` : ''}); })()`);
  /** A player's hand and Aura, set before they are signed in: the HUD shows a player in the middle of a game. @param {string} key @param {Record<string, number>} hand @param {number} aura */
  const ready = (key, hand, aura) => ev(`(() => { const s = window.__kbDeck.seats[${JSON.stringify(key)}]; window.__kbDeck.fake.seed.cards(s.account, ${JSON.stringify(hand)}); window.__kbDeck.fake.seed.wallet(s.account, ${aura}); })()`);
  const HUD = `(document.querySelector('section[aria-label="Game HUD"]')?.textContent ?? '')`;
  /* A cut to another player's screen: their look put on, the player signed in (tools/deck/take.mjs's \`seatAs\`, which nothing of the redraw films), and
     the post brought back where it was. */
  const cut = async (/** @type {[string, string?]} */ to, key, label) => {
    await putOn(to);
    /* The page is drawn afresh, and the film is held for longer than a drawing takes: whether one was sprayed again is noted as it happens. */
    await ev(`(() => { const seen = window.__pileUpSprayed = { again: false }; seen.watch = new MutationObserver((all) => { seen.again ||= all.some((m) => m.target.hasAttribute('data-kb-spraying')); }); seen.watch.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-kb-spraying'] }); })()`);
    await seatAs(deck, key);
    deck.assert(`${label}: nothing already shown is sprayed again`, !(await ev(`(() => { const s = window.__pileUpSprayed; s.watch.disconnect(); return s.again || document.querySelector('[data-kb-spraying]') !== null; })()`)));
    await ev(`(() => { document.scrollingElement.scrollTop += ${POST}.getBoundingClientRect().top - 90; })()`);
    const name = await ev(`(async () => (await window.__kbDeck.fake.myCharacters())[0]?.name ?? null)()`);
    const hud = await ev(HUD);
    deck.note.seats.push({ seat: key, name, look: to.join(' '), t: Number(deck.t.toFixed(3)) });
    deck.assert(`${label}: ${name} is signed in, the HUD naming them with a hand, in the look ${to.join(' ')}`, (await ev(worn(to))) && name !== null && hud.includes(name) && !hud.includes('Make a character') && !/Hand\s*0\b/.test(hud));
  };
  /** A layer a reader has cleared, in the order cleared. */
  const cleared = (card) => { deck.note.order.cleared.push(card); deck.note.clearedFrom ??= Number(deck.t.toFixed(3)); say(`${card} cleared`); };

  /* ---- the thread, written before the film ----------------------------------------------------------------------------------------------------- */
  const written = await ev(`(() => {
    const d = window.__kbDeck, seed = d.fake.seed, now = d.fake.clock.now(), DAY = 86400000, MIN = 60000;
    const t = ${JSON.stringify(THREAD)};
    const face = (name) => { const f = d.faces[name]; if (!f || !f.square) throw new Error('the Front Door has no picture of ' + name); return f; };
    const mario = seed.character(seed.account('deck-pile-up-hotel-mario', { seasoned: true }), t.opening.name, 'jabroni', { at: now - 30 * DAY });
    seed.avatar(mario, face(t.opening.name));
    const snuckles = d.seats[t.reply.seat].character;
    seed.avatar(snuckles, face(t.reply.name));
    /* Each poster's first post, days before, in a thread of its own: neither post of the pile-up's thread is an entrance. */
    const earlier = seed.thread('general', mario, 'Hotel Mario', 'Hello.', { at: now - 9 * DAY });
    seed.post(earlier.thread, snuckles, 'Hello.', { at: now - 9 * DAY + 5 * MIN });
    const made = seed.thread('general', mario, t.title, t.opening.body, { at: now - 50 * MIN });
    seed.post(made.thread, snuckles, t.reply.body, { at: now - 20 * MIN });
    d.show('thread:' + made.thread);
    return { thread: made.thread, post: made.act };
  })()`);
  for (let i = 0; i < 500 && !(await ev(`document.getElementById('post-${SEQ + 1}') !== null`)); i++) await sleep(20);
  deck.assert(`the thread is "${THREAD.title}", Hotel Mario's post the first and Snuckles's under it`, await ev(`(() => {
    const words = (seq) => document.getElementById('post-' + seq)?.textContent ?? '';
    return document.body.textContent.includes(${JSON.stringify(THREAD.title)}) && words(${SEQ}).includes('fuggetsabout') && words(${SEQ + 1}).includes('appreciate fangames');
  })()`));
  deck.assert('no debut band is drawn in the thread', !(await ev(`document.querySelector('[data-kb-debut]') !== null`)));

  for (const [key, name] of Object.entries(ADDED)) await ev(`(() => { window.__kbDeck.addSeat(${JSON.stringify(key)}, ${JSON.stringify(name)}); })()`);
  /* Each caster holds their card and the two after it on the sheet. */
  const cards = deck.entry.cards;
  for (const [i, card] of cards.entries()) await ready(CASTERS[card], { [card]: 1, [cards[(i + 1) % cards.length]]: 1, [cards[(i + 2) % cards.length]]: 2 }, 500);

  await ev(READINGS);
  /* Every look's sheet and pictures are fetched once before the film, so a change in the film is not a load. */
  for (const l of [...LOOKS.slice(1), LOOKS[0]]) {
    await putOn(l);
    let ok = false;
    for (let i = 0; i < 500 && !(ok = await ev(worn(l))); i++) await sleep(20);
    if (!ok) throw new Error(`the look ${l.join(' ')} was not put on`);
  }
  /* The first cast's player is signed in before the film. The page is scrolled by assigning `scrollTop` (a `scrollTo` awaited under the camera's frozen
     time never answers). */
  await cut(LOOKS[0], CASTERS[cards[0]], `${cards[0]} is cast`);
  await deck.start();
  /* The page's sound is locked until its first gesture, and every landing would be silent. */
  await gesture(deck);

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
  await deck.run(0.5);
  deck.still('the post, before the first card');

  /* ---- the landings ----------------------------------------------------------------------------------------------------------------------------------- */
  /* Tune It Out's channels hold a still copy of the post, which can carry a landing card caught mid-flight, so what is inside the set is not counted. */
  const LANDING = `[...document.querySelectorAll('.kb-landing-layer, .kb-landing-flood')].some((e) => !e.closest('.dw-tune'))`;
  const SHUT_FOLD = `${ARTICLE}.querySelector('.kb-fold-toggle[aria-expanded="false"]') !== null`;
  const ROW_HIDDEN = `${ARTICLE}.querySelector('[data-kb-post-row]')?.hidden === true`;
  const band = (sel) => `(${POST}.querySelector(${JSON.stringify(sel)})?.closest('div[data-kb-band]')?.getAttribute('data-kb-band') ?? null)`;
  const z = (sel) => `Number(${POST}.querySelector(${JSON.stringify(sel)})?.closest('[data-kb-row-layer]')?.style.zIndex ?? NaN)`;
  const land = async (wanted, spec, settle = 0.5) => {
    let card = wanted, id;
    deck.assert(`no landing is under way before ${card} is played`, !(await ev(LANDING)));
    deck.assert(`the post is not folded shut before ${card} is played`, !(await ev(SHUT_FOLD)));
    try { id = await deck.play({ card, post: written.post, ...spec }); } catch (e) {
      const alt = alternateFor(deck.entry, wanted, e);
      if (!alt) throw e;
      say(`${wanted} was refused; ${alt.card} is landed in its place`);
      deck.note.alternates.push(alt);
      card = alt.card;
      id = await deck.play({ card, post: written.post, seat: spec.seat });
    }
    deck.assert(`${card}'s landing is drawn`, await until(LANDING, 3));
    deck.assert(`${card}'s landing is over`, await until(`!(${LANDING})`, 8));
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
  const tag = tagOf(em);
  const ADS = `${POST}.querySelectorAll('.dw-ad').length`;
  let zs = [], curtainZ = 0, flocked = false, tuneZ = 0;
  /** Autocorrect's pieces and their words as they were on the foil, which the strips are held to later (\`stripsHold\`). */
  let foil = { strips: [], words: [] };
  /* Each strip still covers its word as it did on the foil: a fold swinging over the post must leave the tape as it was. */
  const stripsStill = async (when) => {
    const held = stripsHold(foil, await ev(`window.__pileUp.strips(${JSON.stringify(CORRECTION.phrase)})`));
    deck.assert(`${when}, each strip covers its word as it did on the foil (${held.says})`, held.ok);
  };
  /* The clips the set showed while it was tuned: only a shown channel's clip goes to the mixer (instances/divided-world/ui/tune-it-out/Cover.tsx). */
  const shown = new Set();
  /* Each of the sheet's cards: who lands it, and what the page then shows. */
  const LANDINGS = {
    graffiti: async () => {
      /* No settle: the wall is sprayed on as soon as the landing is over, and is filmed from there. */
      await land('graffiti', { seat: HANDS.graffiti, first: tag.draw }, 0);
      deck.note.sprayed = [await sprayed(deck, SEQ, { mid: 'the wall going on, the can on it' })];
      await layer("Graffiti's wall", '.kb-graffiti-ink', 'surface');
      deck.assert('the wall has paint on it', (await ev(`window.__pileUp.paint('.kb-graffiti-ink')`)) > 100);
      await deck.run(0.5);
      deck.still('the wall, sprayed on');
    },
    whoops: async () => {
      await land('whoops', { seat: CASTERS.whoops, config: { color: INK } }, 0.5);
      await layer("Whoops!'s ink", '.kb-whoops-ink', 'surface');
      deck.assert('the ink is over the wall: its slot in the band comes after the wall\'s', await ev(`Boolean(${POST}.querySelector('.kb-graffiti-ink').compareDocumentPosition(${POST}.querySelector('.kb-whoops-ink')) & Node.DOCUMENT_POSITION_FOLLOWING)`));
    },
    'feelin-fab': async () => {
      await land('feelin-fab', { seat: CASTERS['feelin-fab'] });
      await layer("Feelin' Fab's foil", '.dw-fab-foil', 'ground');
    },
    autocorrect: async () => {
      await land('autocorrect', { seat: CASTERS.autocorrect, config: CORRECTION });
      deck.assert('the tape is in the line with the words, in no band', (await ev(`${POST}.querySelector('.dw-ac-piece') !== null`)) && (await ev(band('.dw-ac-piece'))) === null);
      deck.assert(`the tape is on the screen, its words "${CORRECTION.replacement}" in frame`, await ev(`(() => { const r = ${POST}.querySelector('.dw-ac-piece').getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })()`));
      /* A beat for the strip on the foil, before the wall goes up over the post. */
      await deck.run(STRIP_HOLD);
      deck.still('the strip on the foil');
      foil = await ev(`window.__pileUp.strips(${JSON.stringify(CORRECTION.phrase)})`);
      deck.note.strips = { foil };
      const there = stripsHold(foil, foil);
      deck.assert(`each strip covers its word on the foil (${there.says})`, there.ok);
    },
    'its-curtains': async () => {
      zs = await ev(`['ground', 'surface'].map((b) => Number(getComputedStyle(${POST}.querySelector('div[data-kb-band="' + b + '"]')).zIndex))`);
      deck.assert(`the bands stack ground under surface (z ${zs.join(', ')})`, zs[0] < zs[1]);
      await land('its-curtains', { seat: CASTERS['its-curtains'], config: { fabric: 'red' } });
      curtainZ = await ev(z('.kb-row-cover .dw-curtain'));
      deck.assert(`the curtain hangs over the bands (z ${curtainZ} over ${zs[1]})`, curtainZ > zs[1]);
    },
    'tune-it-out': async () => {
      flocked = (await land('tune-it-out', { seat: CASTERS['tune-it-out'] }, 0.6)).card === 'adflock';
      if (flocked) {
        deck.assert('no pop-up is drawn while the cover over the post is shut', (await ev(ADS)) === 0);
      } else {
        tuneZ = await ev(z('.kb-row-cover .dw-tune'));
        /* The curtain stays on the page under the set, shut, as the next cover (`kb-row-under`, engine/ui/thread/cover.tsx), so the set's picture of
           the post shows it and the set fades onto it; any other curtain is in that picture (instances/divided-world/ui/tune-it-out/row-picture.ts). */
        deck.assert(`the set is over the curtain (z ${tuneZ} over ${curtainZ}), the curtain shut under it and in its picture`, tuneZ > curtainZ
          && (await ev(`${POST}.querySelector('.kb-row-under .dw-curtain') !== null`))
          && (await ev(`${POST}.querySelector('.dw-tune .dw-curtain') !== null`))
          && (await ev(`[...${POST}.querySelectorAll('.dw-curtain')].every((e) => e.closest('.dw-tune') || e.closest('.kb-row-under'))`)));
      }
    },
    /* The cap on the pile: the row held open through the landing, then slammed shut into a bar, which is outside every layer (segments/10-below-the-fold.mjs). */
    'below-the-fold': async () => {
      await land('below-the-fold', { seat: CASTERS['below-the-fold'] }, 0);
      deck.assert('Below the Fold has slammed the post shut into its bar, the row hidden under it', await until(`${SHUT_FOLD} && ${ROW_HIDDEN}`, 4));
    },
  };
  /* Each cast is seen by another player, in their own look: the take cuts to the next of the sheet's looks before each card is played. */
  for (const [i, card] of deck.entry.cards.entries()) {
    if (!Object.hasOwn(LANDINGS, card)) throw new Error(`the take has no landing for the sheet's card "${card}"`);
    if (i > 0) await cut(LOOKS[i], CASTERS[card], `${card} is cast on another player's screen`);
    deck.note.looks.push({ look: LOOKS[i].join(' '), cast: card, t: Number(deck.t.toFixed(3)) });
    await LANDINGS[card]();
  }
  /* The bar holds for a beat: the pile, slammed shut. */
  await deck.run(1.3);
  deck.still('all seven landed: the post slammed shut');

  /* A press of the hand at the middle of what `expr` finds. */
  const tap = async (expr, seconds) => {
    const to = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await reach(to, seconds);
    await cam.press();
    await deck.run(0.08);
    await cam.release();
  };

  /* ---- the clean-up: one reader, in one look, from the fold's reopening to the end -------------------------------------------------------------------- */
  /* Reply Guy comes back with another hand, three of the sheet's cards, and less Aura than he cast with: dealt here, as he had his first until now. */
  await ready(CLEANER, { [cards[2]]: 1, [cards[3]]: 1, [cards[4]]: 1 }, 340);
  await cut(CLEANUP, CLEANER, 'the reader starts the clean-up');
  deck.note.cleanup = { look: CLEANUP.join(' '), t: Number(deck.t.toFixed(3)) };
  await deck.run(0.4);

  /* ---- Below the Fold: its bar, outside every layer, reopened ----------------------------------------------------------------------------------------- */
  await tap(`${ARTICLE}.querySelector('.kb-fold-toggle')`, 0.9);
  deck.assert('the post has unfolded', await until(`!(${SHUT_FOLD}) && !(${ROW_HIDDEN})`, 3));
  cleared('below-the-fold');
  await deck.run(1.2);
  deck.still(flocked ? 'unfolded: the pile under it' : 'unfolded: the set over the row');

  /* ---- Tune It Out: the two dials, by keys ------------------------------------------------------------------------------------------------------------ */
  if (!flocked) {
    const DIAL = (name) => `document.querySelector('.dw-tune [role=slider][aria-label="${name}"]')`;
    const read = (name) => ev(`(() => { const d = ${DIAL(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
    const press = (name, key) => ev(`(() => { const d = ${DIAL(name)}; if (!d) return; d.focus({ preventScroll: true }); d.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); })()`);
    const KEPT = `(() => { try { for (const k of Object.keys(localStorage)) { if (!k.startsWith('kb-reader:')) continue; const v = JSON.parse(localStorage.getItem(k)); if (v?.station) return v; } return null; } catch { return null; } })()`;
    const kept = await ev(KEPT);
    deck.assert('the set kept its station for the reader', kept?.station);
    /* The film's wrong channels are the owner's own cartoons alone (`HOTEL_MARIO`), dealt by the screens' dice from `stage.chance`. */
    const ours = (deal) => Array.isArray(deal) && deal.length > 0 && deal.every((k) => HOTEL_MARIO.includes(k));
    deck.note.set = { station: kept.station, channels: kept.channels, deal: kept.deal };
    deck.assert(`every channel the set was dealt is one of the owner's cartoons (${kept.deal?.join(', ')})`, ours(kept.deal));
    const SHOWN = `(() => { const v = document.querySelector('.dw-tune video.dw-tune-clip'); return v && !v.hidden ? v.currentSrc : ''; })()`;
    const dialBox = await ev(`(() => { const r = ${DIAL('Fine tuning')}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await reach(dialBox, 0.8);
    const STEP = 0.008;
    /* The keys come at a hand's uneven pace: 3 to 6 frames apart. */
    const beat = seeded(71);
    /* The set's last frame held on the station before it fades (its `degauss`, Cover.tsx), and where its screen is: its picture of the post then is
       held against the curtain itself once the set is gone. */
    let held = null;
    const SCREEN = `(() => { const t = ${POST}.querySelector('.kb-row-cover .dw-tune'); const s = t?.querySelector('.dw-tune-screen'); if (!s) return null; const r = s.getBoundingClientRect(); return { phase: t.getAttribute('data-phase'), x: r.left, y: r.top, w: r.width, h: r.height }; })()`;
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
      const buf = await deck.frame();
      const c = await ev(SHOWN);
      if (c) shown.add(c);
      const screen = await ev(SCREEN);
      if (screen?.phase === 'degauss') held = { buf, screen, t: deck.t };
    }
    deck.assert('the set showed a channel\'s clip as it was tuned', shown.size > 0);
    deck.note.set.shown = [...shown].map((c) => c.split('/').at(-1));
    deck.assert(`every clip the set showed is one of the owner's cartoons (${deck.note.set.shown.join(', ')})`, [...shown].every(isOurs));
    const after = await ev(KEPT);
    deck.note.set.dealt = after?.deal ?? null;
    deck.assert(`no station was dealt another clip while it was tuned (${after?.deal?.join(', ')})`, after === null || ours(after.deal));
    deck.assert('the set has tuned in and gone', await ev(`${POST}.querySelector('.kb-row-cover .dw-tune') === null`));
    cleared('tune-it-out');
    deck.assert('the curtain is what hides the post now', await until(`${POST}.querySelector('.kb-row-cover .dw-curtain-button') !== null`, 3));
    await deck.run(1.0);
    /* The reveal has no jump: what the set showed of the post as it held on the station, inside its glass, is the curtain the reader then sees there. */
    deck.assert('the set held on its station before it faded', held !== null);
    if (held) {
      const { x, y, w, h } = held.screen, inner = { x: x + w * 0.15, y: y + h * 0.2, w: w * 0.7, h: h * 0.6 };
      const pic = redShare(held.buf, inner, deck.css), now = redShare(await deck.frame(), inner, deck.css);
      deck.note.set.reveal = { at: Number(held.t.toFixed(3)), picture: Number(pic.toFixed(3)), curtain: Number(now.toFixed(3)) };
      deck.assert(`the set's picture of the post, held at ${held.t.toFixed(2)}s, is the curtain under it (${(pic * 100).toFixed(0)}% of it the curtain's red, against ${(now * 100).toFixed(0)}% once the set is gone)`, now > 0.15 && pic >= now * 0.6);
    }
  }

  /* ---- It's Curtains: a press ------------------------------------------------------------------------------------------------------------------------- */
  {
    const face = await ev(`(() => { const r = ${POST}.querySelector('.kb-row-cover .dw-curtain-button').getBoundingClientRect(); return { x: r.left + r.width * 0.52, y: r.top + r.height * 0.55 }; })()`);
    await reach(face, 0.9);
    await deck.run(0.8);
    await cam.press();
    await deck.run(0.1);
    await cam.release();
    deck.assert('the curtain has opened', await until(`${POST}.querySelector('.kb-row-cover') === null`, 8));
    cleared('its-curtains');
    await deck.run(1.0);
    deck.still('the curtain open: the pile under it');
    await stripsStill('the curtain open');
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
    cleared('adflock');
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
  let began = deck.t;
  deck.assert("Whoops!'s ink is scrubbed away", await scrub('.kb-whoops-ink', INK_GONE, 31, 14, true));
  deck.note.scrubs = { whoops: Number((deck.t - began).toFixed(2)) };
  cleared('whoops');
  await deck.run(0.8);
  deck.still('the ink scrubbed off: the wall under it');

  /* Where the hand's lines lie on the screen: their points are ems from the middle of the post's words box. They are gone along in the order they were
     sprayed (the scribbles, then the M), each from whichever of its ends is nearer the hand, so it never crosses the post to start the next. */
  const mid = await ev(`(() => { const b = ${POST}.querySelector('.kb-act-main'), r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, f: parseFloat(getComputedStyle(b).fontSize) }; })()`);
  const marked = wallPath(tag.hand.map((line) => line.map(([x, y]) => ({ x: mid.x + x * mid.f, y: mid.y + y * mid.f }))), p);
  const walled = await ev(`window.__pileUp.paint('.kb-graffiti-ink')`);
  deck.assert(`the wall's paint is still there (${walled} samples)`, walled > 100);
  /* The wall's canvas must be there to be clean: a wall that vanished (redrawn at a look change) has no paint either. */
  const WALL_GONE = `[...${POST}.querySelectorAll('.kb-graffiti-ink')].some((c) => c.width > 0 && c.height > 0) && window.__pileUp.paint('.kb-graffiti-ink') <= ${Math.floor(walled * 0.02)}`;
  began = deck.t;
  deck.assert("Graffiti's paint is scrubbed away", await scrub('.kb-graffiti-ink', WALL_GONE, 41, WALL_SECONDS, false, { ...WALL_HAND, path: marked, length: lengthOf(marked) }));
  deck.note.scrubs.graffiti = Number((deck.t - began).toFixed(2));
  deck.note.paint = { before: walled, after: await ev(`window.__pileUp.paint('.kb-graffiti-ink')`) };
  cleared('graffiti');
  await deck.run(0.8);

  /* ---- Autocorrect: a peek ---------------------------------------------------------------------------------------------------------------------------- */
  await stripsStill('just before the peek');
  const hit = await ev(`(() => { const r = ${POST}.querySelector('.dw-ac-piece .dw-ac-hit').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })()`);
  /* How far the tape is lifted from its end, as a share of the piece: its body's mask is clear that far (e2e/autocorrect.spec.ts reads the same). */
  const LIFT = `(() => { const piece = ${POST}.querySelector('.dw-ac-piece'), body = piece.querySelector('.dw-ac-body'); const m = /linear-gradient\\(90deg, transparent 0px, transparent ([\\d.]+)px/.exec(body.style.cssText); return m ? Number(m[1]) / body.offsetWidth : 0; })()`;
  /* The tape is taken by its right end and pulled back over itself. */
  await reach({ x: hit.x + hit.w - 4, y: hit.y }, 0.8);
  await cam.press();
  const pull = glide(p, { x: hit.x - 12, y: hit.y + 4 }, 1.4, { seed: 51, settle: false });
  let lifted = 0;
  for (let i = 0; i < 1.4 * F; i++) {
    p = pull.at((i + 1) / F);
    await cam.move(p.x, p.y);
    await deck.frame();
    lifted = await ev(LIFT);
  }
  await deck.run(1);
  lifted = await ev(LIFT);
  deck.assert(`the tape is peeked: ${Math.round(lifted * 100)}% of the piece is lifted`, lifted >= 0.6);
  cleared('autocorrect');
  deck.still('the tape peeked: the words under it');
  await cam.release();
  await deck.run(1.0);

  /* ---- what is left ----------------------------------------------------------------------------------------------------------------------------------- */
  const clips = await ev(`Object.values(window.__deckScore().media).map((m) => m.src)`);
  /* Tune It Out's set plays its channel through the mixer; AdFlock, standing in for it, has no clip of its own. */
  if (!flocked) deck.assert('a clip the set showed is in the score', clips.some((c) => shown.has(c)));
  deck.assert('every clip in the score has its source', clips.every(Boolean));
  deck.assert('the covers are still gone, the ink and the wall still clean', (await ev(`${POST}.querySelector('.kb-row-cover') === null`)) && (await ev(INK_GONE)) && (await ev(WALL_GONE)));
  deck.assert('the foil, which a reader cannot clear, is still on the post', await ev(`${POST}.querySelector('.dw-fab-foil') !== null`));
  deck.assert(`the post is open: its bar says so and its row is shown`, !(await ev(SHUT_FOLD)) && !(await ev(ROW_HIDDEN)));
  deck.assert(`the cards were cleared in the order a reader meets them (${deck.note.order.cleared.join(', ')})`, deck.note.order.cleared.join(' ') === CLEARS(flocked).join(' '));
  deck.assert(`each of the seven casts was seen in the next of the sheet's seven looks (${deck.note.looks.map((l) => `${l.cast}: ${l.look}`).join(', ')})`,
    LOOKS.length === 7 && deck.note.looks.length === 7 && deck.note.looks.every((l, i) => l.look === LOOKS[i].join(' ')));
  deck.assert(`the clean-up was all in one look, ${CLEANUP.join(' ')}, from before the fold was opened to the end`, deck.note.cleanup.t < deck.note.clearedFrom && (await ev(worn(CLEANUP))));
  deck.still('the end: what a reader cannot clear');
}

/** Every cast is heard: its landing's sting, on a page whose sound the first gesture unlocked. The can sounds with the wall, and once. */
export async function after(deck, { score, wav }) {
  const casts = [...deck.note.looks, { cast: 'the clean-up', t: deck.note.cleanup.t }];
  for (const [i, { cast, t }] of deck.note.looks.entries()) {
    const loud = wav.rms(t, casts[i + 1].t);
    deck.assert(`${cast}'s landing is heard (RMS ${loud.toFixed(4)})`, loud > 0.005);
  }
  spraysHeard(deck, score, deck.note.sprayed);
}
