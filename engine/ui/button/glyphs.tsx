/**
 * The board button's glyphs. Each is one SVG in a 16 by 16 viewBox, in `currentColor`, sized by `--kb-button-glyph-size`
 * (engine/ui/tokens.css) as a share of the button's `.kb-button-glyph` box. The drawings are Phosphor's Bold weight
 * (docs/plans/2026-12-06-phosphor-glyphs-design.md), scaled from their 256-unit frame onto the 16-unit box. Each is placed so its ink is
 * centered on (8, 8), `play` by its weight, and so that at the default glyph size no ink reaches past 0.45 of the disc's width from its center
 * (both measured by e2e/chrome-button-glyphs.spec.ts). `search` and `send` are drawn at 97% about the center to fit, and `send` is moved
 * half a unit left (scaled with it), which centers its box. A theme decides whether a glyph shows at all (`--kb-button-glyph`).
 */
import type { ReactNode } from 'react';
import { PHOSPHOR_BOLD, type PhosphorName } from './phosphor/paths.ts';

export const GLYPH_NAMES = [
  'quote', 'spin', 'edit', 'history', 'report', 'send', 'save', 'cancel', 'preview', 'start', 'refresh',
  'down', 'follow', 'unfollow', 'search', 'boards', 'play', 'appeal', 'vote', 'embed', 'go', 'sound',
] as const;
export type GlyphName = (typeof GLYPH_NAMES)[number];

const FIT = 'scale(.0625)';
const SHAPES: Readonly<Record<GlyphName, { readonly name: PhosphorName; readonly transform: string }>> = {
  start: { name: 'plus', transform: FIT },
  send: { name: 'paper-plane-right', transform: 'translate(-.245 .24) scale(.060625)' },
  quote: { name: 'quotes', transform: FIT },
  spin: { name: 'arrows-split', transform: FIT },
  edit: { name: 'pencil-simple', transform: FIT },
  history: { name: 'clock-counter-clockwise', transform: FIT },
  report: { name: 'flag', transform: FIT },
  save: { name: 'check', transform: FIT },
  cancel: { name: 'x', transform: FIT },
  preview: { name: 'eye', transform: FIT },
  refresh: { name: 'arrows-clockwise', transform: FIT },
  down: { name: 'arrow-down', transform: FIT },
  follow: { name: 'bell', transform: FIT },
  unfollow: { name: 'bell-slash', transform: FIT },
  search: { name: 'magnifying-glass', transform: 'translate(.24 .24) scale(.060625)' },
  boards: { name: 'squares-four', transform: FIT },
  play: { name: 'play', transform: FIT },
  appeal: { name: 'scales', transform: FIT },
  vote: { name: 'envelope-simple', transform: FIT },
  embed: { name: 'code', transform: FIT },
  go: { name: 'arrow-right', transform: FIT },
  sound: { name: 'speaker-high', transform: FIT },
};

/** Each glyph's SVG, ready to sit in a box of any size. */
export const GLYPHS: Readonly<Record<GlyphName, ReactNode>> = Object.fromEntries(
  GLYPH_NAMES.map((name) => [name, (
    <svg viewBox="0 0 16 16" width="100%" height="100%" focusable="false" aria-hidden="true">
      <path d={PHOSPHOR_BOLD[SHAPES[name].name]} transform={SHAPES[name].transform} fill="currentColor" />
    </svg>
  )]),
) as Record<GlyphName, ReactNode>;
