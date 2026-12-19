// The board's window as a toy: whether it is open, minimized to the taskbar, or closed to the desktop
// (docs/plans/2026-12-19-window-toy-design.md). Pure, with no React and no DOM: the frame keeps the state in the
// browser's memory and nothing is stored, sent or kept across a reload, so a reload always opens the window.
//
// Close is not an event of its own. It asks the router for the Index, and the window closes when that move lands
// (`moved` with `closes: true`), so a move a guard holds back closes nothing. Every other landed move, the taskbar
// item, the desktop icon and arming a card all open it: each is a way back from minimized or closed.

export type WindowState = 'open' | 'minimized' | 'closed';

export type WindowEvent =
  /** The Minimize button. */
  | { readonly type: 'minimize' }
  /** The taskbar item, the desktop icon. */
  | { readonly type: 'open' }
  /** A card was armed from the hand. */
  | { readonly type: 'armed' }
  /** A move to a board page landed; `closes` is true for the move Close made. */
  | { readonly type: 'moved'; readonly closes: boolean };

export function nextWindow(state: WindowState, event: WindowEvent): WindowState {
  switch (event.type) {
    case 'minimize':
      // A closed window has nothing on the taskbar to minimize to.
      return state === 'closed' ? 'closed' : 'minimized';
    case 'open':
    case 'armed':
      return 'open';
    case 'moved':
      return event.closes ? 'closed' : 'open';
    default:
      throw new TypeError(`nextWindow: unknown window event ${JSON.stringify((event as { type?: unknown }).type)}`);
  }
}

/** True while the window is not shown. */
export function isAway(state: WindowState): boolean {
  return state !== 'open';
}
