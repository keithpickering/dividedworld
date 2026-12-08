import type { BoardManifest, Landmark } from './board-match.ts';

/**
 * What a step of the glass's scales (docs/plans/2026-12-03-glass-language-design.md section 10) moved a landmark by, as a manifest says it: a box's
 * place and size in px (added to the landmark's `buildShift`, so what an earlier decision shifted stays), the font size the build holds to
 * (`buildSize`), the weight it holds to (`buildType.weight`) and its letter-spacing. Each table that gives these says the cause of each move above it.
 */
export interface Move {
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly size?: number;
  readonly weight?: number;
  /** The letter-spacing in px the build is held to (`buildType.letterSpacing`). */
  readonly letterSpacing?: number;
}

/** Moves by landmark id. */
export type Moves = Readonly<Record<string, Move>>;

const add = (a: number | undefined, b: number | undefined): number | undefined => {
  if (b === undefined) return a;
  return Math.round(((a ?? 0) + b) * 100) / 100;
};

/**
 * The landmarks with each move applied: a box move is added to the landmark's own `buildShift`, a size is its `buildSize` and a weight its
 * `buildType.weight`. An id the landmarks do not hold throws, so a table cannot outlive the landmark it moves.
 */
export function moveLandmarks(landmarks: readonly Landmark[], moves: Moves): Landmark[] {
  const missing = Object.keys(moves).filter((id) => !landmarks.some((l) => l.id === id));
  if (missing.length) throw new Error(`a move names ${missing.join(', ')}, which no landmark of the manifest is`);
  return landmarks.map((l) => {
    const m = moves[l.id];
    if (m === undefined) return l;
    const shift = { ...l.buildShift };
    const next: { x?: number; y?: number; height?: number; width?: number } = {};
    for (const k of ['x', 'y', 'height', 'width'] as const) {
      const v = add(shift[k], m[k]);
      if (v !== undefined) next[k] = v;
    }
    return {
      ...l,
      ...(Object.keys(next).length ? { buildShift: next } : {}),
      ...(m.size !== undefined ? { buildSize: m.size } : {}),
      ...(m.weight !== undefined || m.letterSpacing !== undefined
        ? { buildType: { ...l.buildType, ...(m.weight !== undefined ? { weight: m.weight } : {}), ...(m.letterSpacing !== undefined ? { letterSpacing: m.letterSpacing } : {}) } }
        : {}),
    };
  });
}

/**
 * The manifest with the moves applied to its landmarks, and `sides` (by the side's name) to each further build side's. A side the manifest does
 * not have throws, as an id the landmarks do not hold does.
 */
export function withMoves(manifest: BoardManifest, moves: Moves, sides: Readonly<Record<string, Moves>> = {}): BoardManifest {
  const unknown = Object.keys(sides).filter((name) => !manifest.also?.some((s) => s.name === name));
  if (unknown.length) throw new Error(`a move names the side ${unknown.join(', ')}, which the manifest does not have`);
  return {
    ...manifest,
    landmarks: moveLandmarks(manifest.landmarks, moves),
    ...(manifest.also ? { also: manifest.also.map((s) => (sides[s.name] ? { ...s, landmarks: moveLandmarks(s.landmarks, sides[s.name]!) } : s)) } : {}),
  };
}
