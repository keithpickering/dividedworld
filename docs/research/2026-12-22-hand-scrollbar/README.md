# The phone hand's scrollbar, before and after

Record, written 2026-12-22, for issue #2405.

The owner, 2026-12-22: "The mobile hand shows a win98 scrollbar when tall enough to scroll. Should use the native one for
this view if straightforward."

Each picture is the demo's General board with the hand open and its sheet scrolled 40px, in a 390 by 480 window (short, so
the sheet scrolls), drawn at two device pixels to one, in Chromium with its scrollbars shown.

- `before.png` and `after.png`: a phone (Playwright's Pixel 7, with touch). Before, the sheet has the board's 16px bar,
  its track and its arrows. After, it has the phone's own thin bar, laid over the sheet's edge and taking no room.
- `before-narrow-window.png` and `after-narrow-window.png`: a desktop browser's window made as narrow. After, the sheet has
  that browser's own 15px bar, light where the system's scheme is light. The bar at the window's edge is the board page's,
  which keeps the board's look.
