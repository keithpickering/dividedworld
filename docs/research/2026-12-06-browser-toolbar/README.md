# A browser toolbar for the board pages: a mock

Record, written 2026-12-06. A mock for the owner to react to, not a plan: nothing in `engine/` or `web/` changed.

The loading meter now sits in the banner beside the address (`engine/ui/frame/Loading.tsx`, the forum-load spike's
placement B, `docs/research/2026-11-05-forum-load/`). It reads as a game piece dropped into the forum's own header,
and it scrolls away with the banner, so a load started below the fold shows nothing. A 2003 browser kept the
meter in its own chrome, outside the page. This mock puts it there: one toolbar fixed to the window's top, holding the
address, the meter and the rest of the chrome the period's browsers had.

## What is on it

From the left: a grip; Back, Forward, Stop (enabled only while a page opens), Refresh, Home and Search as flat
buttons whose icons are gray until pointed at or focused, as the period's toolbars were; an Address well holding
the real address, with Go; a status pane that says `Opening page http://dw.gripe/…` during a click's load, `Waiting
for …` while a screen's own read is out, and `Done` at rest, with the progress well beside it; an `Internet` zone pane;
and a throbber in the corner, an original globe and ring that turns while a page opens and is still at rest.

Every control is a real button or field. The Address field can be typed in, and Enter or Go opens that path on the
board. The meter keeps its role, label and `aria-valuenow`. Reduced motion stops the throbber, as it already steps
the meter's fill.

As the window narrows, the buttons lose their words (1100px), then the zone pane, the Stop and Search buttons and the
status words go (860px), then Forward, Refresh, Home, Go and the grip (560px). A phone keeps Back, the Address, the
meter and the throbber in one 30px row.

## How it works in the mock

`toolbar.js` is pasted into a running board page or injected by `shots.cjs`. It hides the banner's address and
meter and mirrors them. It reads the real meter's value and the real address line, so it shows exactly what the
app's own load says. Dark mode comes from the meter's existing tokens (`--kb-meter-*`, `engine/ui/tokens.css`).

To try it: `npm run dev:web`, open `http://localhost:5173/?latency=1500`, paste `toolbar.js` into the console and
click around. To retake the shots: `node docs/research/2026-12-06-browser-toolbar/shots.cjs` with the dev server up.

## Shots

- `01-desk-index-at-rest.png`: 1280 wide, at rest.
- `02-desk-hover-back.png`: Back pointed at, in color and raised.
- `03-desk-opening-a-board.png`: a board opening. The old page stays while the status pane and meter run.
- `04-desk-scrolled-thread-opening.png`: scrolled to the foot of a thread, a link clicked there; the meter is in view.
- `05-desk-dark-opening.png`: the dark mode.
- `06-tablet-opening.png`: 820 wide.
- `07-phone-opening.png`: 390 wide.

## Questions for a design session

- Its height: 30px of chrome at the top on top of the HUD at the foot. On a phone, should it hide on scroll down and
  return on scroll up, or always stay?
- Does the banner keep `dw.gripe` as its tagline once the Address shows it?
- Which buttons earn their place: Stop could cancel a click's load (the router's `outcome` already has a dropped
  load), and Search duplicates the boards bar's link.
- Is the glass (the front door, settings) also given the toolbar, or is it the board's alone?
- The throbber's corner is a place an instance could put its own mark, through an engine interface.
