# The board's window at a capped width: a mockup

Record, written 2026-12-15. Pictures of the owner's idea of 2026-12-15: the board's window (the title bar and toolbar of
`docs/plans/2026-12-10-window-titlebar-design.md`) takes a largest width, about a 1024 by 768 screen's, so that on a
wide display it stands as a window on a desktop rather than stretching edge to edge; the Windows scrollbar moves from the
document to the window's own right edge, inside a Windows 98 sizing frame on the left and right; and the desktop behind
is teal or the glass's haze, darkened. It is that design's plan 2 without the window management.

Nothing here is product code, and no design or plan has been written from it. `mock.cjs` photographs the demo app
(`npm run dev:web`) with `mock.css` laid over it; it moves the banner, the links, the page and the footer into a
scrolling box of the window's width, which is the change a build would make in `engine/ui/frame/`. The haze in the
pictures is a photograph of a glass page's smoke under a flat 45% veil, not the live field.

- `00-today-2560.png`: the board as it stands, at 2560 by 1440.
- `01-teal-2560.png`: a 1024px window on Windows' teal.
- `02-haze-2560.png`: the same on the darkened haze.
- `03-haze-index-1920.png`: the Index at 1920 by 1080, on the haze.
- `04-haze-1280-wide-2560.png`: a 1280px window, which keeps the board's 1200px column.
- `05-teal-at-1024.png`: a screen no wider than the window: maximized, no frame, as today.

What the pictures decide that the idea did not say, each open:
- The window ends where the HUD's band begins, as a window ends at a taskbar, so the scrollbar's lower arrow is in
  reach. Today the page runs under the HUD.
- At 1024px the board's column is about 960px, down from 1200px.
- The page scrolls inside the window's box, not the browser's window. The titlebar design names this as plan 2's
  biggest risk: every effect that measures the viewport or uses `position: fixed` is checked against that box.
