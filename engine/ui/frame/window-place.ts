/** The window's widest, in px. */
export const WINDOW_MAX = 1280;
/** The room kept between the window and a docked float, and between that float and the screen's right edge, in px. */
export const DOCK_GAP = 16;
export interface WindowPlace {
  /** True where the browser window is wider than WINDOW_MAX. */
  readonly windowed: boolean;
  /** The window's left edge and its width, in px from the browser window's left. */
  readonly left: number;
  readonly width: number;
  /** A docked float's left edge, in px from the browser window's left; null where none is docked. */
  readonly dockLeft: number | null;
  /** The room the float takes, in px from the browser window's right edge: what the page inside a maximized window gives up, and where a windowed one ends. 0 where none is docked and the window is maximized. */
  readonly room: number;
}

/**
 * Where the board's window sits in the browser window. `viewport` is the browser window's width in px. `dock` is a
 * docked float's width in px, or null where none is docked. Pure: equal arguments give equal results.
 */
export function windowPlace(viewport: number, dock: number | null): WindowPlace {
  if (!Number.isFinite(viewport) || viewport <= 0) {
    throw new RangeError(`viewport must be a finite number above 0, got ${viewport}`);
  }
  if (dock !== null && (!Number.isFinite(dock) || dock < 0)) {
    throw new RangeError(`dock must be null or a finite number at least 0, got ${dock}`);
  }

  if (viewport <= WINDOW_MAX) {
    if (dock === null) return { windowed: false, left: 0, width: viewport, dockLeft: null, room: 0 };
    return {
      windowed: false,
      left: 0,
      width: viewport,
      dockLeft: viewport - DOCK_GAP - dock,
      room: dock + 2 * DOCK_GAP,
    };
  }

  const centered = Math.floor((viewport - WINDOW_MAX) / 2);
  if (dock === null) {
    const left = centered;
    return { windowed: true, left, width: WINDOW_MAX, dockLeft: null, room: viewport - left - WINDOW_MAX };
  }

  const free = viewport - dock - 2 * DOCK_GAP;
  const width = Math.max(0, Math.min(WINDOW_MAX, free));
  const left = Math.max(0, Math.min(centered, free - width));
  return {
    windowed: true,
    left,
    width,
    dockLeft: left + width + DOCK_GAP,
    room: viewport - left - width,
  };
}
