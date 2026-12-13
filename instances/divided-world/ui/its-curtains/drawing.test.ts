/**
 * The curtain's drawing, as numbers (the plan's Task 6): a row of swags with a tassel where two meet, how the halves' pictures are laid, the
 * fabric's lag as keyframes that are a pure function of the pleat and the open, and where a spotlight is at a moment of its lap.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DRAPE, drapeSections, fabricFrames, NOISE_URI, pleatSlice, spotPose, swagArt } from './drawing.ts';
import { TUNING } from './tuning.ts';

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

describe('the swags', () => {
  const art = swagArt(600, TUNING.shape.swags, TUNING.shape.swagHeightPx);

  test('one trim spans the width, and the art is as wide as the box; the swags\' fill and beads are pictures now', () => {
    assert.equal(art.width, 600);
    assert.ok(art.trim.startsWith('M0,'));
    assert.equal(art.trim.match(/M/gu)?.length, TUNING.shape.swags);
    assert.equal('shape' in art, false);
    assert.equal('beads' in art, false);
  });

  test('a tassel hangs at each join and at each end, centered on it, with a speck on its head', () => {
    const a = swagArt(600, 6, 64);
    assert.equal(a.tassels.length, 7);
    assert.equal(a.specks.length, 7);
    assert.deepEqual(a.tassels[1], { x: 92, y: 11.8, w: 16, h: 32 });
    assert.deepEqual(a.specks[2], { x: 199.1, y: 15.8, r: 1.3 });
    assert.equal(a.tassels[0]!.x + a.tassels[0]!.w / 2, 0);
    assert.equal(a.tassels[6]!.x + a.tassels[6]!.w / 2, 600);
    assert.equal(a.height, 78);
  });
});

describe('how the halves\' pictures are laid', () => {
  test('DRAPE and the sections it allows', () => {
    assert.deepEqual({ ...DRAPE }, { pleats: 12, top: 168, hem: 136, topShare: 0.44, hemShare: 0.34 });
    assert.deepEqual(drapeSections(100), { top: 44, hem: 34 });
    assert.deepEqual(drapeSections(500), { top: 168, hem: 136 });
    assert.deepEqual(drapeSections(Number.NaN), { top: 0, hem: 0 });
    assert.deepEqual(drapeSections(-5), { top: 0, hem: 0 });
  });

  test('each pleat finds its twelfth of the pictures', () => {
    assert.equal(pleatSlice(0, false, 6), 0);
    close(pleatSlice(5, true, 6), 100);
    close(pleatSlice(0, true, 6), (6 / 11) * 100);
  });
});

describe('the fabric\'s lag', () => {
  const frames = (i = 0) => fabricFrames(i, 6, 306, 200, 500, 0.6, -1, TUNING.openEase);

  test('is the same keyframes for the same pleat, and starts and ends at rest', () => {
    assert.deepEqual(frames(), frames());
    const f = frames();
    assert.ok(f.length > 10);
    assert.equal(f[0]!.offset, 0);
    assert.equal(f.at(-1)!.offset, 1);
    assert.match(f[0]!.transform, /^translateX\(-?0\.00px\) skewX\(-?0\.000deg\) scaleX\(1\.0000\)$/u);
    assert.match(f.at(-1)!.transform, /^translateX\(-?0\.00px\) skewX\(-?[\d.]+deg\) scaleX\(1\.0000\)$/u);
  });

  test('bunches the middle of the open and differs from one pleat to the next', () => {
    assert.notDeepEqual(frames(0), frames(3));
    assert.notEqual(frames(3)[15]!.transform, frames(3)[0]!.transform);
  });

  test('no lag is no keyframes', () => {
    assert.deepEqual(fabricFrames(0, 6, 306, 200, 500, 0, -1, TUNING.openEase), []);
  });
});

describe('the spotlights', () => {
  const box = { w: 600, h: 300, top: 0, span: 300 };

  test('at rest the two sit still and dim, either side of the middle', () => {
    const a = spotPose(0, 0, box, 0, 0), b = spotPose(0, 1, box, 0, 0);
    close(a.x, 600 * TUNING.spot.restLeft);
    close(b.x, 600 * TUNING.spot.restRight);
    close(a.opacity, TUNING.spot.rest);
    assert.deepEqual(spotPose(2, 0, box, 0, 0), a);
  });

  test('while the drumroll plays they brighten and trace a figure 8, out of phase with each other', () => {
    const lit = spotPose(1, 0, box, 1, 1);
    close(lit.opacity, TUNING.spot.bright);
    assert.ok(Math.abs(spotPose(1, 1, box, 1, 1).x - lit.x) > 1e-3);
    assert.ok(Math.abs(spotPose(2, 0, box, 1, 1).x - lit.x) > 1e-3);
    /* a whole lap later, it is back where it was */
    close(spotPose(1 + 2 * Math.PI, 0, box, 1, 1).x, lit.x);
  });

  test('stands still but still brightens when it cannot move (reduced motion)', () => {
    const still = spotPose(1, 0, box, 1, 0);
    close(still.x, 600 * TUNING.spot.restLeft);
    close(still.opacity, TUNING.spot.bright);
  });
});

describe('the velvet', () => {
  test('is one generated tile that paints with plain alpha, as no effect may blend', () => {
    assert.ok(NOISE_URI.startsWith('data:image/svg+xml,'), 'it is an SVG data URI');
    assert.ok(decodeURIComponent(NOISE_URI).includes('feTurbulence'));
  });
});
