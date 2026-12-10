/**
 * The moves a scale step makes to a manifest (e2e/board-moves.ts), driven on plain data: a box move is added to the shift an earlier decision made,
 * a size and a weight become the build's own, and a table that names what the manifest does not have throws, so it cannot go stale in silence.
 * A move that did not reach the comparator would leave a board red or, worse, quiet, so the last case runs a moved landmark through `compareBoard`.
 */
import { describe, expect, test } from 'vitest';
import { moveLandmarks, withMoves } from './board-moves.ts';
import { compareBoard, type BoardManifest, type Landmark, type Shot, type Snapshot, type TypeRead } from './board-match.ts';

const lm = (id: string, extra: Partial<Landmark> = {}): Landmark => ({ id, role: 'banner', name: id, ...extra });
const TYPE: TypeRead = { family: 'Barlow Condensed', size: 21, weight: 700, color: 'rgb(228, 222, 247)', letterSpacing: 0 };
const shot = (id: string, y: number, type: TypeRead = TYPE): Shot => ({ id, found: true, box: { x: 0, y, width: 100, height: 20 }, type });
const snap = (...shots: Shot[]): Snapshot => ({ shots });

describe('moveLandmarks', () => {
  test('adds a box move to the shift a landmark already has, and to none where it has none', () => {
    const out = moveLandmarks([lm('a', { buildShift: { x: 8, y: -4 } }), lm('b'), lm('c')], { a: { x: 2, y: -3, width: 6.2 }, b: { y: 4 } });
    expect(out[0]!.buildShift).toEqual({ x: 10, y: -7, width: 6.2 });
    expect(out[1]!.buildShift).toEqual({ y: 4 });
    expect(out[2]).toEqual(lm('c'));
  });

  test('sets the size and the weight the build is held to, keeping the rest of its type decision', () => {
    const out = moveLandmarks([lm('a', { buildType: { color: 'rgb(1, 2, 3)' } }), lm('b')], { a: { size: 52, weight: 800 }, b: { letterSpacing: 0.65 } });
    expect(out[0]!.buildSize).toBe(52);
    expect(out[0]!.buildType).toEqual({ color: 'rgb(1, 2, 3)', weight: 800 });
    expect(out[1]!.buildType).toEqual({ letterSpacing: 0.65 });
  });

  test('sets the color the build is held to, keeping the weight an earlier table set, and a later weight keeps the color', () => {
    const inked = moveLandmarks(moveLandmarks([lm('a')], { a: { weight: 800 } }), { a: { color: '#00080a' } });
    expect(inked[0]!.buildType).toEqual({ weight: 800, color: '#00080a' });
    expect(moveLandmarks(inked, { a: { letterSpacing: 1 } })[0]!.buildType).toEqual({ weight: 800, color: '#00080a', letterSpacing: 1 });
  });

  test('throws on an id the landmarks do not hold', () => {
    expect(() => moveLandmarks([lm('a')], { gone: { y: 1 } })).toThrow('gone');
  });

  test('a moved landmark is held to its new place by the comparator, and a move too small fails again', () => {
    const manifest: BoardManifest = { board: '01-main', size: { width: 1440, height: 900 }, build: { moment: 'x' }, landmarks: [lm('a')] };
    const board = snap(shot('a', 100));
    const build = snap(shot('a', 120));
    expect(compareBoard(board, build, manifest).map((m) => m.field)).toEqual(['y']);
    expect(compareBoard(board, build, withMoves(manifest, { a: { y: 20 } }))).toEqual([]);
    expect(compareBoard(board, build, withMoves(manifest, { a: { y: 5 } })).map((m) => m.field)).toEqual(['y']);
  });
});

describe('withMoves', () => {
  const manifest: BoardManifest = {
    board: '01-main', size: { width: 1440, height: 900 }, build: { moment: 'x' }, landmarks: [lm('a')],
    also: [{ name: 'Side', build: { moment: 'y' }, landmarks: [lm('a')] }],
  };

  test('moves a further side by its name and leaves the first side alone', () => {
    const out = withMoves(manifest, {}, { Side: { a: { y: 9 } } });
    expect(out.landmarks[0]!.buildShift).toBeUndefined();
    expect(out.also![0]!.landmarks[0]!.buildShift).toEqual({ y: 9 });
  });

  test('throws on a side the manifest does not have', () => {
    expect(() => withMoves(manifest, {}, { Other: { a: { y: 1 } } })).toThrow('Other');
  });
});
