/**
 * The board button's glyphs. Each is one SVG in a 16 by 16 viewBox, drawn about the box's center (8, 8) so it sits in the middle of a disc
 * at any size, in `currentColor`, and sized by `--kb-button-glyph-size` (base.css) as a share of the button's `.kb-button-glyph` box, so it sits well inside a disc's ring. Strokes are 1.5 wide with round caps and
 * joins, or filled shapes, so arrows, the check and the cross keep open counters at 10 to 12 pixels. Each drawing's ink (stroke included) is centered on (8, 8), and drawn at the default glyph size no ink reaches
 * past 0.45 of the disc's width from its center (e2e/chrome-button-glyphs.spec.ts). A theme decides whether a glyph shows at all (`--kb-button-glyph`).
 * `start`, `send`, `quote`, `spin` and `edit` are the boards' own drawings (docs/research/2026-12-04-period-themes/gen.mjs, `GLYPH`).
 */
import type { ReactNode } from 'react';

const line = (d: string): ReactNode => <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />;
const solid = (d: string): ReactNode => <path d={d} fill="currentColor" />;

export const GLYPH_NAMES = [
  'quote', 'spin', 'edit', 'history', 'report', 'send', 'save', 'cancel', 'preview', 'start', 'refresh',
  'down', 'follow', 'unfollow', 'search', 'boards', 'play', 'appeal', 'vote', 'embed', 'go', 'sound',
] as const;
export type GlyphName = (typeof GLYPH_NAMES)[number];

const SHAPES: Readonly<Record<GlyphName, ReactNode>> = {
  start: line('M8 3.5v9M3.5 8h9'),
  send: line('M6.5 4L3 7.5 6.5 11M3 7.5h6a4 4 0 0 1 4 4v1'),
  quote: solid('M2.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4zM9.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4z'),
  spin: line('M12.5 8.75a4.5 4.5 0 1 1-1.4-3.3M11.5 2.75v3h-3'),
  edit: solid('M3 13l.7-3.2 6.6-6.6 2.5 2.5-6.6 6.6z'),
  /* A clock face: a ring and two hands. */
  history: line('M13 8A5 5 0 1 1 3 8a5 5 0 0 1 10 0zM8 5v3.2l2 1.3'),
  /* A flag on a pole. */
  report: <>{line('M4.5 13V3')}{solid('M5 3h7.5l-2 3 2 3H5z')}</>,
  /* A check mark. */
  save: line('M3 8.5l3.5 3.5L13 4.5'),
  /* A cross. */
  cancel: line('M4 4l8 8M12 4l-8 8'),
  /* An eye: lid outline around a pupil. */
  preview: <>{line('M2.5 8C3.8 5.5 5.6 4.2 8 4.2S12.2 5.5 13.5 8C12.2 10.5 10.4 11.8 8 11.8S3.8 10.5 2.5 8z')}{solid('M8 6.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z')}</>,
  /* Two arrows chasing round a circle. */
  refresh: line('M13 7a5 5 0 0 0-9-2M3 2.5V5.2h2.7M3 9a5 5 0 0 0 9 2M13 13.5V10.8h-2.7'),
  down: line('M8 3v9M4 8.5l4 4 4-4'),
  /* A bell. */
  follow: <>{solid('M8 2.5c-2.4 0-3.8 1.8-3.8 4v2.2L3 10.2v1.2h10v-1.2l-1.2-1.5V6.5c0-2.2-1.4-4-3.8-4z')}{solid('M6.4 12.2h3.2a1.6 1.6 0 0 1-3.2 0z')}</>,
  /* The bell, struck through. */
  unfollow: <>{line('M8 2.8c-2 0-3.2 1.5-3.2 3.4v2.4L3.6 10.6V12h8.8')}{line('M12.2 8.6V6.2c0-1.9-1.2-3.4-3.2-3.4')}{line('M3 3l10 10')}</>,
  /* A magnifier centered on the box. */
  search: line('M11.2 7.2a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM10.1 10.1L12.8 12.8'),
  /* A grid of four boards. */
  boards: solid('M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9H7v4.5H2.5zM9 9h4.5v4.5H9z'),
  /* A play triangle, centered by its weight. */
  play: <path d="M4.3 3.5v9l7.3-4.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />,
  /* A speech bubble with a question mark. */
  appeal: <>{line('M3 3h10v7H8.5L5.5 13v-3H3z')}{line('M6.8 5.6a1.2 1.2 0 1 1 1.7 1.1c-.4.2-.5.5-.5.8')}{solid('M7.2 8.3h1.6v1.2H7.2z')}</>,
  /* A ballot box with a slot. */
  vote: <>{line('M2.5 7.5h11V13h-11z')}{line('M5.5 7.5V3.5M10.5 7.5V3.5M5.5 3.5h5')}</>,
  /* Angle brackets. */
  embed: line('M5.8 4.8L2.6 8l3.2 3.2M10.2 4.8L13.4 8l-3.2 3.2'),
  /* An arrow pointing right. */
  go: line('M3 8h9.5M8.5 4l4 4-4 4'),
  /* A speaker with waves. */
  sound: <>{solid('M2 6h2.6L8 3v10L4.6 10H2z')}{line('M10.5 5.8a3.2 3.2 0 0 1 0 4.4M12 4a6 6 0 0 1 0 8')}</>,
};

/** Each glyph's SVG, ready to sit in a box of any size. */
export const GLYPHS: Readonly<Record<GlyphName, ReactNode>> = Object.fromEntries(
  GLYPH_NAMES.map((name) => [name, (
    <svg viewBox="0 0 16 16" width="100%" height="100%" focusable="false" aria-hidden="true">{SHAPES[name]}</svg>
  )]),
) as Record<GlyphName, ReactNode>;
