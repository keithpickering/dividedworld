/**
 * Console Slog's monitor, as numbers (docs/plans/2026-12-13-console-slog-monitor-design.md): the case's measures the art and the page share, the
 * padding that keeps the terminal's words clear of the case, and how long the drive lamp stays lit after a press. Pure: no DOM, no React, no import.
 */

/** The case, CSS px: the bezel's widths; where its picture is cut in nine (each corner piece holds its curve, and the foot's right one the button and
 *  the lamps; the badge is its own picture, `BADGE`); the room the words keep from the bezel; the screen's corner radius; and the drive lamp's middle, from the area's right and bottom borders,
 *  with its width. */
export const MONITOR = {
  edge: { top: 16, side: 16, foot: 30 },
  cut: { top: 40, side: 72, foot: 56 },
  inset: { top: 6, side: 10, foot: 8 },
  radius: 9,
  drive: { right: 58, bottom: 13, size: 5 },
} as const;

/** The badge ("DW-286"), CSS px: its own picture (art/badge.webp, drawn at twice the density) laid over the bezel at the foot's middle, so it keeps its size at every
 *  width and the bezel's nine-slice is unchanged. `w` and `h` are the picture's size (the plate is 44 by 13, the rest is the room of its shadow); its middle is on the
 *  area's width centered, and `bottom` is its middle's distance from the area's bottom border (13, as the drive lamp's, a little under the foot's middle, MONITOR.edge.foot / 2 = 15,
 *  where the render shows the plate sits in the case's flat). It lies clear of the engine's "+ React" chip at the area's bottom-left. */
export const BADGE = { w: 56, h: 24, bottom: 13 } as const;

/** How long the drive lamp stays lit after a press, ms: a flicker, and the hold under reduced motion. */
export const DRIVE_MS = { flicker: 90, hold: 400 } as const;

export interface Box { readonly left: number; readonly top: number; readonly w: number; readonly h: number }
export interface Pads { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }

const two = (n: number): number => Math.round(n * 100) / 100;
const need = (wanted: number, gap: number): number => two(Math.max(0, wanted - gap));

/** The padding the terminal needs so its words clear the case: `area` is the content area's box measured from the terminal's own top-left corner
 *  (`bodyBox`'s), `host` the terminal's own size. The terminal already sits inside the area by a gap on each side; each pad is what is still needed
 *  to reach the bezel's width plus the inset, never less than 0. */
export function screenPads(area: Box, host: { readonly w: number; readonly h: number }): Pads {
  const { edge, inset } = MONITOR;
  return {
    top: need(edge.top + inset.top, -area.top),
    right: need(edge.side + inset.side, area.left + area.w - host.w),
    bottom: need(edge.foot + inset.foot, area.top + area.h - host.h),
    left: need(edge.side + inset.side, -area.left),
  };
}

/** Whether the drive lamp is lit at `now`: `pressAt` is when the last press was (null: none yet), both in ms on one clock. */
export function driveLit(pressAt: number | null, now: number, reduced: boolean): boolean {
  if (pressAt === null) return false;
  const age = now - pressAt;
  return age >= 0 && age < (reduced ? DRIVE_MS.hold : DRIVE_MS.flicker);
}
