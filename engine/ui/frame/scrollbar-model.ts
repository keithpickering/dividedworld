/** The thumb's shortest, the distance an arrow steps, and the hold before a held press repeats and between repeats. */
export const MIN_THUMB = 16;
export const LINE = 40;
export const REPEAT_DELAY_MS = 250;
export const REPEAT_EVERY_MS = 50;
export interface Bar {
  /** The track's length between the two arrow buttons, in px. */
  readonly track: number;
  /** The scrolling viewport's height and the content's whole height, in px: the range scrolled is `content - view`. */
  readonly view: number;
  readonly content: number;
  /** How far it is scrolled, in px. */
  readonly scroll: number;
  /** The height a reader sees clear of the chrome, in px: a page is this less a line. */
  readonly page: number;
}
export interface Thumb { readonly length: number; readonly offset: number }

function checkBar(bar: Bar): void {
  for (const [name, v] of [
    ['track', bar.track],
    ['view', bar.view],
    ['content', bar.content],
    ['scroll', bar.scroll],
    ['page', bar.page],
  ] as const) {
    if (!Number.isFinite(v) || v < 0) throw new RangeError(`scrollbar ${name} must be a finite number of 0 or more`);
  }
}

function checkFinite(name: string, v: number): void {
  if (!Number.isFinite(v)) throw new RangeError(`scrollbar ${name} must be a finite number`);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** The scroll range: how far the content can move past the view. */
function range(bar: Bar): number {
  return Math.max(0, bar.content - bar.view);
}

/** The thumb's length and its offset from the track's start; null where there is nothing to scroll or no room for a thumb. */
export function thumb(bar: Bar): Thumb | null {
  checkBar(bar);
  const max = range(bar);
  if (max === 0 || bar.track < MIN_THUMB) return null;
  const at = clamp(bar.scroll, 0, max);
  const length = Math.min(bar.track, Math.max(MIN_THUMB, Math.round((bar.track * bar.view) / bar.content)));
  const offset = Math.round(((bar.track - length) * at) / max);
  return { length, offset };
}

/** The scroll that puts the thumb's start `offset` px along the track. */
export function scrollAt(bar: Bar, offset: number): number {
  checkBar(bar);
  checkFinite('offset', offset);
  const t = thumb(bar);
  if (t === null) return 0;
  const room = bar.track - t.length;
  if (room === 0) return 0;
  const max = range(bar);
  return Math.round((max * clamp(offset, 0, room)) / room);
}

/** The scroll after one step of a line or a page, up (-1) or down (1). */
export function step(bar: Bar, kind: 'line' | 'page', dir: -1 | 1): number {
  checkBar(bar);
  const max = range(bar);
  if (max === 0) return 0;
  const amount = kind === 'line' ? LINE : Math.max(LINE, bar.page - LINE);
  return clamp(bar.scroll + dir * amount, 0, max);
}

/** Where a point `at` px along the track is: before the thumb (-1), on it (0) or after it (1); 0 where there is no thumb. */
export function trackSide(bar: Bar, at: number): -1 | 0 | 1 {
  checkBar(bar);
  checkFinite('at', at);
  const t = thumb(bar);
  if (t === null) return 0;
  if (at < t.offset) return -1;
  if (at >= t.offset + t.length) return 1;
  return 0;
}
