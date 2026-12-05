/**
 * The board button's glyphs. Each is one SVG in a 16 by 16 viewBox, drawn about the box's center (8, 8) so it sits in the middle of a disc
 * at any size, in `currentColor`, and sized to fill its box (the button's `.kb-button-glyph`). Strokes are 2 wide with round caps and
 * joins, or filled shapes, so each reads at 10 to 12 pixels. A theme decides whether a glyph shows at all (`--kb-button-glyph`).
 * `start`, `send`, `quote`, `spin` and `edit` are the boards' own drawings (docs/research/2026-12-04-period-themes/gen.mjs, `GLYPH`).
 */
import type { ReactNode } from 'react';

const line = (d: string): ReactNode => <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;
const solid = (d: string): ReactNode => <path d={d} fill="currentColor" />;

export const GLYPH_NAMES = [
  'quote', 'spin', 'edit', 'history', 'report', 'send', 'save', 'cancel', 'preview', 'start', 'refresh',
  'down', 'follow', 'unfollow', 'search', 'boards', 'play', 'appeal', 'vote', 'embed', 'go', 'sound',
] as const;
export type GlyphName = (typeof GLYPH_NAMES)[number];

const SHAPES: Readonly<Record<GlyphName, ReactNode>> = {
  start: line('M8 3v10M3 8h10'),
  send: line('M6.5 4L3 7.5 6.5 11M3 7.5h6a4 4 0 0 1 4 4v1'),
  quote: solid('M2.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4zM9.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4z'),
  spin: line('M12.5 8a4.5 4.5 0 1 1-1.4-3.3M11.5 2v3h-3'),
  edit: solid('M3 13l.7-3.2 6.6-6.6 2.5 2.5-6.6 6.6z'),
  /* A clock face: a ring and two hands. */
  history: line('M13 8A5 5 0 1 1 3 8a5 5 0 0 1 10 0zM8 5v3.2l2 1.3'),
  /* A flag on a pole. */
  report: <>{line('M4 14V2.5')}{solid('M4.5 3h8l-2 3 2 3h-8z')}</>,
  /* A check mark. */
  save: line('M3 8.5l3.5 3.5L13 4.5'),
  /* A cross. */
  cancel: line('M4 4l8 8M12 4l-8 8'),
  /* An eye: lid outline around a pupil. */
  preview: <>{line('M1.5 8C3 5 5.3 3.7 8 3.7S13 5 14.5 8C13 11 10.7 12.3 8 12.3S3 11 1.5 8z')}{solid('M8 5.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z')}</>,
  /* Two arrows chasing round a circle. */
  refresh: line('M13 7a5 5 0 0 0-9-2M3 2.5V5.2h2.7M3 9a5 5 0 0 0 9 2M13 13.5V10.8h-2.7'),
  down: line('M8 3v9M4 8.5l4 4 4-4'),
  /* A bell. */
  follow: <>{solid('M8 2.2c-2.4 0-3.8 1.8-3.8 4v2.4L3 10.6V12h10v-1.4l-1.2-2V6.2c0-2.2-1.4-4-3.8-4z')}{solid('M6.4 13h3.2a1.6 1.6 0 0 1-3.2 0z')}</>,
  /* The bell, struck through. */
  unfollow: <>{line('M8 2.8c-2 0-3.2 1.5-3.2 3.4v2.4L3.6 10.6V12h8.8')}{line('M12.2 8.6V6.2c0-1.9-1.2-3.4-3.2-3.4')}{line('M3 3l10 10')}</>,
  /* A magnifier centered on the box. */
  search: line('M12.2 7a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 0 1 8.4 0zM10.2 10.2L13.5 13.5'),
  /* A grid of four boards. */
  boards: solid('M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9H7v4.5H2.5zM9 9h4.5v4.5H9z'),
  /* A play triangle, centered by its weight. */
  play: <path d="M5.5 3.5v9l7-4.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />,
  /* A speech bubble with a question mark. */
  appeal: <>{line('M3 3h10v7H8.5L5.5 13v-3H3z')}{line('M6.8 5.6a1.2 1.2 0 1 1 1.7 1.1c-.4.2-.5.5-.5.8')}{solid('M7.2 8.3h1.6v1.2H7.2z')}</>,
  /* A ballot box with a slot. */
  vote: <>{line('M2.5 7.5h11V13h-11z')}{line('M5.5 7.5V3.5M10.5 7.5V3.5M5.5 3.5h5')}</>,
  /* Angle brackets. */
  embed: line('M5.5 4L1.8 8l3.7 4M10.5 4L14.2 8l-3.7 4'),
  /* An arrow pointing right. */
  go: line('M3 8h9.5M8.5 4l4 4-4 4'),
  /* A speaker with waves. */
  sound: <>{solid('M2.5 6h2.6L8.5 3v10L5.1 10H2.5z')}{line('M11 5.8a3.2 3.2 0 0 1 0 4.4M12.6 3.8a6 6 0 0 1 0 8.4')}</>,
};

/** Each glyph's SVG, ready to sit in a box of any size. */
export const GLYPHS: Readonly<Record<GlyphName, ReactNode>> = Object.fromEntries(
  GLYPH_NAMES.map((name) => [name, (
    <svg viewBox="0 0 16 16" width="100%" height="100%" focusable="false" aria-hidden="true">{SHAPES[name]}</svg>
  )]),
) as Record<GlyphName, ReactNode>;
