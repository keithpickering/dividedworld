import type { BoardManifest, Landmark } from './board-match.ts';

/**
 * What a step of the glass's scales (docs/plans/2026-12-03-glass-language-design.md section 10) moved a landmark by, as a manifest says it: a box's
 * place and size in px (added to the landmark's `buildShift`, so what an earlier decision shifted stays), the font size the build holds to
 * (`buildSize`), the weight it holds to (`buildType.weight`), its letter-spacing and its color. Each table that gives these says the cause of each move above it.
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
  /** The opaque color the build is held to (`buildType.color`), where a token the instance moved for contrast sets the landmark's ink. */
  readonly color?: string;
}

/** Moves by landmark id. */
export type Moves = Readonly<Record<string, Move>>;

const add = (a: number | undefined, b: number | undefined): number | undefined => {
  if (b === undefined) return a;
  return Math.round(((a ?? 0) + b) * 100) / 100;
};

/**
 * The landmarks with each move applied: a box move is added to the landmark's own `buildShift`, a size is its `buildSize`, and a weight, a
 * letter-spacing and a color its `buildType`'s. An id the landmarks do not hold throws, so a table cannot outlive the landmark it moves.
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
      ...(m.weight !== undefined || m.letterSpacing !== undefined || m.color !== undefined
        ? {
            buildType: {
              ...l.buildType,
              ...(m.weight !== undefined ? { weight: m.weight } : {}),
              ...(m.letterSpacing !== undefined ? { letterSpacing: m.letterSpacing } : {}),
              ...(m.color !== undefined ? { color: m.color } : {}),
            },
          }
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

/**
 * The dark ink on a cyan fill (`--kb-glass-ink-neon`, instances/divided-world/ui/glass.json's standard key), where the boards draw #03141a: the
 * Lens writes it on an open tab filled in a card's own color, and under Pepperoni's and It's Curtains' reds #03141a stood at 4.25:1 and 4.21:1, so
 * the glass look made it #00080a (4.58:1 and 4.53:1; docs/plans/2026-12-03-glass-language-design.md section 12, body text at 4.5:1, and section 8,
 * the lit fill's dark ink). A board's landmark written in that ink records it as a `color` move. A literal and not glass.json's value, so a later
 * change to the token is a board finding again and not followed in silence.
 */
export const NEON_INK = '#00080a';

/**
 * The neon text color (`--kb-glass-neon-text`, instances/divided-world/ui/glass.json) a primary button's label is drawn in, where the boards draw it in
 * dark ink on a cyan fill: the glass look's decided departure, a primary at rest is the neon as a border and the neon text color, with no fill
 * (docs/plans/2026-12-03-glass-language-design.md section 8; the fill and the dark ink come back lit). A board's landmark that is a primary button records it as a
 * `color` move. A literal and not glass.json's value, so a later change to the token is a board finding again and not followed in silence.
 */
export const NEON_TEXT = '#9ef4ff';

/**
 * The high text color (`--kb-glass-text-hi`, instances/divided-world/ui/glass.json's standard key) a page's title is drawn in, where the boards draw it in the body text color: the title lockup
 * (docs/plans/2026-12-03-glass-language-design.md section 3) sets it in white on its slab. A board's title landmark records it as a `color` move. A literal and not glass.json's value, so a later
 * change to the token is a board finding again and not followed in silence.
 */
export const TEXT_HI = '#ffffff';

/**
 * Back to the board as the active board theme's Chrome button (docs/plans/2026-12-12-themed-back-design.md), where the boards draw it in the
 * glass's own lettering: the link is still the bar's target, so its box is held as the board draws it, but the words inside it are a board
 * button's, in the theme's font, size, weight, case, tracking and ink. So its type is not the board's to hold; e2e/glass-back-face.spec.ts
 * holds it to a board button's under the same theme. A landmark that is not Back throws, so the helper cannot carry the departure elsewhere.
 */
export function themedBack(landmark: Landmark): Landmark {
  if (landmark.id !== 'menu-back') throw new Error(`themedBack is Back's departure, and ${landmark.id} is not Back`);
  return { ...landmark, type: false };
}
