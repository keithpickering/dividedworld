/**
 * Every take's module exists, exports `take`, and names only posts of its run-sheet entry (docs/plans/2026-12-21-effects-deck-plan.md, Tasks 11 to
 * 15). A segment module says which posts it films in `export const posts`, and writes no other post's id or key into its source. A PR that adds
 * takes appends their ids to SEGMENTS.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { alternateFor, redShare, tagOf, wallPath } from './segments/pile-up.mjs';
import { readSheet, segmentFile } from './shoot.mjs';

const SEGMENTS = [
  '01-whoops', '02-kick-me', '03-autocorrect', '04-feelin-fab', '05-feelin-glam', '06-steel-chair', '07-whodunnit', '08-tune-it-out',
  '09-laugh-track', '10-below-the-fold', '11-hot-box', '12-blind-study', '13-glitter-bomb', '14-this', '15-adflock', '16-time-machine',
  '17-console-slog', '18-present-for-you', '19-you-were-saying', '20-heads-will-roll', '21-jimmy-wails', '22-graffiti', '23-its-curtains',
  '24-stick-around', 'pile-up', 'end',
];

/** Post keys as a module's source writes them: a snapshot Act id, or a post a take writes itself (`autocorrect-own-1`). */
const WRITTEN = /(['"`])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z-]+-own-\d+)\1/g;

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

test('pile-up: redShare reads how much of a frame\'s rectangle is the curtain\'s red, at any scale of the frame', () => {
  /* A 320×180 JPEG, twice a 160×90 page: its left half black, its right half the curtain's red. */
  const made = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xC81E1E:s=160x180,format=rgb24', '-f', 'lavfi', '-i', 'color=c=black:s=160x180',
    '-filter_complex', '[1][0]hstack=2', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'], { maxBuffer: 1 << 24 });
  assert.equal(made.status, 0, String(made.stderr));
  const css = { width: 160, height: 90 };
  assert.ok(redShare(made.stdout, { x: 0, y: 0, w: 80, h: 90 }, css) < 0.02, 'the black half is no curtain');
  assert.ok(redShare(made.stdout, { x: 80, y: 0, w: 80, h: 90 }, css) > 0.98, 'the red half is all curtain');
  const half = redShare(made.stdout, { x: 40, y: 10, w: 80, h: 70 }, css);
  assert.ok(Math.abs(half - 0.5) < 0.05, `a rectangle across both is half curtain (${half})`);
  assert.throws(() => redShare(made.stdout, { x: 200, y: 0, w: 10, h: 10 }, css), /not on the 160×90 page/);
  /* Magenta has the curtain's red and as much blue: it is Graffiti's paint or a look's, not the curtain. */
  const pink = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xD020D0:s=40x40', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'], { maxBuffer: 1 << 24 });
  assert.ok(redShare(pink.stdout, { x: 0, y: 0, w: 40, h: 40 }, { width: 40, height: 40 }) < 0.02, 'magenta is no curtain');
});
