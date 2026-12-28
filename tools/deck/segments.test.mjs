/**
 * Every take's module exists, exports `take`, and names only posts of its run-sheet entry (docs/plans/2026-12-21-effects-deck-plan.md, Tasks 11 to
 * 15). A segment module says which posts it films in `export const posts`, and writes no other post's id or key into its source. A PR that adds
 * takes appends their ids to SEGMENTS.
 *
 * A module filmed on the real posts (the stage it opens has `world: 'snapshot'`) never names the film's own Snuckles: his HUD shows a class made up for
 * the film, beside the real Snuckles's posts (docs/plans/2026-12-23-deck-real-posts-plan.md, "The two Snuckles"; #2417). The run sheet's own seat
 * is held by run-sheet.test.ts.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import * as pileUp from './segments/pile-up.mjs';
import { ADDED, alternateFor, CASTERS, CLEANER, onPage, redOf, stripsHold, tagOf, wallPath } from './segments/pile-up.mjs';
import { readSheet, segmentFile, stageOf } from './shoot.mjs';

const SEGMENTS = [
  '01-whoops', '02-kick-me', '03-autocorrect', '04-feelin-fab', '05-feelin-glam', '06-steel-chair', '07-whodunnit', '08-tune-it-out',
  '09-laugh-track', '10-below-the-fold', '11-hot-box', '12-blind-study', '13-glitter-bomb', '14-this', '15-adflock', '16-time-machine',
  '17-console-slog', '18-present-for-you', '19-you-were-saying', '20-heads-will-roll', '21-jimmy-wails', '22-graffiti', '23-its-curtains',
  '24-stick-around', 'pile-up', 'end',
];

/** Post keys as a module's source writes them: a snapshot Act id, or a post a take writes itself (`autocorrect-own-1`). */
const WRITTEN = /(['"`])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z-]+-own-\d+)\1/g;

/** The film's Snuckles named as a seat in a module's source: the key, in small letters, however it is written. `author:Snuckles`, the real one, has a capital. */
const SNUCKLES = /\bsnuckles\b/;

/** What is wrong with how a module filmed as `stage` seats the film's Snuckles. @param {string} id @param {{ world?: string, as?: string }} stage @param {string} source */
function snucklesFaults(id, stage, source) {
  if (stage.world !== 'snapshot') return [];
  return [
    ...(stage.as === 'snuckles' ? [`${id}: its stage opens as the film's Snuckles, on the real posts`] : []),
    ...(SNUCKLES.test(source) ? [`${id}: its module names the film's Snuckles, on the real posts: use another seat, or 'author:Snuckles'`] : []),
  ];
}

const sheet = readSheet();
for (const id of SEGMENTS) {
  test(`${id}: its module exists, exports take, and names only posts of its run-sheet entry`, async () => {
    const entry = sheet.find((e) => e.id === id);
    assert.ok(entry, `the run sheet holds ${id}`);
    const file = segmentFile(id);
    assert.ok(existsSync(file), `${file} is missing`);
    const mod = await import(pathToFileURL(file).href);
    assert.equal(typeof mod.take, 'function', `${file} exports take`);
    assert.ok(Array.isArray(mod.posts), `${file} exports posts, an array`);
    /* The pile-up and the end card film the stage's own thread and name no post in the sheet. */
    const allowed = new Set((entry.posts ?? []).map((p) => p.post));
    for (const post of mod.posts) assert.ok(allowed.has(post), `${file} exports the post ${post}, which ${id}'s entry does not hold`);
    for (const [, , written] of readFileSync(file, 'utf8').matchAll(WRITTEN)) assert.ok(allowed.has(written), `${file} writes the post ${written}, which ${id}'s entry does not hold`);
  });
}

test('no module filmed on the real posts seats the film\'s Snuckles', async () => {
  const faults = [];
  for (const entry of sheet) {
    const file = segmentFile(entry.id);
    if (existsSync(file)) faults.push(...snucklesFaults(entry.id, stageOf(entry, await import(pathToFileURL(file).href)), readFileSync(file, 'utf8')));
  }
  assert.deepEqual(faults, []);
});

test('the film\'s Snuckles in a made-up module on the real posts is caught, however it is named, and the real one is not', () => {
  const real = { world: 'snapshot' };
  for (const source of ["await seatAs(deck, 'snuckles');", 'deck.play({ seat: "snuckles" })', "const casters = ['tweener', `snuckles`];", 'd.seats.snuckles.account', "d.seats['snuckles']", 'const LEFT = { snuckles: [1, 2] };', 'const { snuckles } = d.seats;']) {
    assert.match(snucklesFaults('99-made-up', real, source).join(), /names the film's Snuckles/, source);
    assert.deepEqual(snucklesFaults('99-made-up', {}, source), [], `on the sample: ${source}`);
  }
  assert.match(snucklesFaults('99-made-up', { ...real, as: 'snuckles' }, '').join(), /opens as the film's Snuckles/);
  assert.deepEqual(snucklesFaults('99-made-up', { ...real, as: 'author:Snuckles' }, "await seatAs(deck, 'author:Snuckles'); /* Snuckles's post */"), []);
});

test('pile-up: it seats nobody by a name the Front Door\'s cast has, and its cleaner is seated (#2486)', () => {
  /* Read as text: plain Node cannot load the module, which imports its pictures. The deck's seats hold these names already (deck-world.ts). */
  const names = [...readFileSync('instances/divided-world/ui/front-door.ts', 'utf8').matchAll(/key: '[a-z]+', name: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(names.includes('Reply Guy'), names.join(', '));
  for (const name of Object.values(ADDED)) assert.ok(!names.includes(name), `the take adds a second ${name}`);
  assert.ok(Object.values(CASTERS).includes(CLEANER) || Object.hasOwn(ADDED, CLEANER), `${CLEANER} is no seat`);
});

/* The game shows a reader their own drawing whole at once, so a wall played by the screen's own player is never sprayed on in the film. */
test('pile-up: whoever plays Graffiti is seated, and is not the player whose screen films it', () => {
  const hand = pileUp.HANDS?.graffiti ?? CASTERS.graffiti;
  assert.notEqual(hand, CASTERS.graffiti, `${hand} plays Graffiti and films it`);
  assert.ok(Object.hasOwn(ADDED, hand) || Object.values(CASTERS).includes(hand), `${hand} is no seat`);
});

test('pile-up: a refused card is replaced by the sheet\'s alternate for it, and any other failure is not', () => {
  const entry = sheet.find((e) => e.id === 'pile-up');
  const refused = new Error("accountant's tune-it-out on post 2 was refused: not now");
  assert.deepEqual(alternateFor(entry, 'tune-it-out', refused), { card: 'adflock', replaces: 'tune-it-out', reason: refused.message });
  assert.equal(alternateFor(entry, 'its-curtains', refused), null);
  assert.equal(alternateFor(entry, 'whoops', refused), null);
  assert.equal(alternateFor(entry, 'tune-it-out', new Error('the thread has no post 2')), null);
});

test('pile-up: the tag is the owner\'s M in red in the middle, sprayed last over four scribbles, and a hand reaches the M last', () => {
  const em = { w: 60, h: 20 };
  const { draw, hand } = tagOf(em);
  assert.equal(draw.groups.length, 1, 'one group: a draw is groups or a stencil, never both');
  const strokes = draw.groups[0].strokes;
  const reds = strokes.map((s, i) => (s.can === 'red' ? i : -1)).filter((i) => i >= 0);
  assert.ok(reds.length > 0, 'the M is sprayed');
  assert.equal(reds[0], strokes.length - reds.length, 'the M\'s strokes are the last sprayed');
  assert.deepEqual([...new Set(strokes.slice(0, reds[0]).map((s) => s.can))].sort(), ['cyan', 'lime', 'pink', 'yellow']);
  const ms = strokes.slice(reds[0]).flatMap((s) => s.points);
  const mx = (Math.min(...ms.map(([x]) => x)) + Math.max(...ms.map(([x]) => x))) / 2, my = (Math.min(...ms.map(([, y]) => y)) + Math.max(...ms.map(([, y]) => y))) / 2;
  assert.ok(Math.abs(mx) < 3 && Math.abs(my) < 3, `the M is in the middle of the post (${mx}, ${my})`);
  assert.ok(Math.max(...ms.map(([x]) => x)) - Math.min(...ms.map(([x]) => x)) > 10, 'the M is drawn large');
  /* The hand's first four lines are the scribbles; every line after them is one of the M's strokes. */
  const mLines = new Set(strokes.slice(reds[0]).map((s) => JSON.stringify(s.points)));
  assert.ok(hand.slice(0, 4).every((l) => !mLines.has(JSON.stringify(l))), 'the scribbles come first');
  assert.ok(hand.length > 4 && hand.slice(4).every((l) => mLines.has(JSON.stringify(l))), 'the M comes last');
  assert.throws(() => tagOf(em, {}), /no `sunshine`/, 'a pack without the owner\'s M is refused, never sprayed without it');
});

test('pile-up: the wall\'s hand goes along each line from whichever end is nearer', () => {
  const a = [{ x: 0, y: 0 }, { x: 10, y: 0 }], b = [{ x: 30, y: 0 }, { x: 12, y: 0 }];
  assert.deepEqual(wallPath([a, b], { x: -1, y: 0 }), [a[0], a[1], b[1], b[0]]);
  assert.deepEqual(wallPath([a], { x: 11, y: 0 }), [a[1], a[0]]);
});

/** An rgb24 buffer of `n` pixels of one color. @param {number} n @param {number[]} rgb */
const pixels = (n, [r, g, b]) => Uint8Array.from({ length: n * 3 }, (_, i) => [r, g, b][i % 3]);
const RED = [0xc8, 0x1e, 0x1e];

test('pile-up: redOf counts the share of pixels that are the curtain\'s red', () => {
  assert.equal(redOf(pixels(40, RED)), 1, 'all red is all curtain');
  assert.equal(redOf(pixels(40, [0, 0, 0])), 0, 'black is no curtain');
  assert.equal(redOf(Uint8Array.from([...pixels(20, RED), ...pixels(20, [0, 0, 0])])), 0.5, 'half and half is half curtain');
  /* Magenta has the curtain's red and as much blue: it is Graffiti's paint or a look's, not the curtain. */
  assert.equal(redOf(pixels(40, [0xd0, 0x20, 0xd0])), 0, 'magenta is no curtain');
});

test('pile-up: stripsHold says whether Autocorrect\'s pieces still cover their words as they did on the foil', () => {
  const word = { x: 100, y: 10, w: 60, h: 18 }, piece = { x: 96, y: 8, w: 70, h: 22 };
  const foil = { strips: [piece, { ...piece, x: 200 }], words: [word, { ...word, x: 204 }] };
  assert.equal(stripsHold(foil, foil).ok, true, 'as on the foil');
  /* Squashed to a sliver above its word, as a fold's swing left it (#2435). */
  const squashed = { strips: [{ ...piece, y: 2, h: 3 }, foil.strips[1]], words: foil.words };
  const said = stripsHold(foil, squashed);
  assert.equal(said.ok, false);
  assert.match(said.says, /70×3 px \(on the foil 70×22\), covering 0% of its word/);
  /* The right size, slid off its word. */
  assert.equal(stripsHold(foil, { strips: [{ ...piece, x: 140 }, foil.strips[1]], words: foil.words }).ok, false);
  assert.equal(stripsHold(foil, { strips: [piece], words: foil.words }).ok, false, 'a piece gone');
  /* Grown over its word: it still covers it, but it is not the strip it was. */
  assert.equal(stripsHold(foil, { strips: [{ ...piece, y: 0, h: 40 }, foil.strips[1]], words: foil.words }).ok, false, 'a piece twice its height');
  assert.equal(stripsHold(foil, { strips: [{ ...piece, x: 60, w: 140 }, foil.strips[1]], words: foil.words }).ok, false, 'a piece twice its width');
  assert.equal(stripsHold(foil, { strips: [piece], words: [word] }).ok, false, 'one piece and its word, where the foil had two');
  assert.equal(stripsHold({ strips: [], words: [] }, { strips: [], words: [] }).ok, false, 'no pieces at all is no strip holding');
});

test('pile-up: onPage clamps a rectangle to the page, and refuses one off it', () => {
  const css = { width: 160, height: 90 };
  assert.deepEqual(onPage({ x: -5.2, y: 10.4, w: 80, h: 200 }, css), { x: 0, y: 10, w: 80, h: 80 });
  assert.throws(() => onPage({ x: 200, y: 0, w: 10, h: 10 }, css), /not on the 160×90 page/);
});
