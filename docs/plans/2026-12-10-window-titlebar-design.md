Record, written 2026-12-10.

# The board's window: the title bar, page titles and the scrollbar: design

Designed with the owner on 2026-12-10. The plan is `docs/plans/2026-12-10-window-titlebar-plan.md`. It continues
`docs/plans/2026-12-06-browser-toolbar-design.md`, whose sections it names by number.

## 0. Where it starts, and the three plans

The owner proposed an in-game browser: a Windows 95/98 title bar over the board's toolbar, whose Restore collapses the
board into a draggable window on a teal desktop, with several boards open at once sharing one HUD, hand and Lens. The
owner then split it in three:

1. **This plan: the board looks like a window.** The owner, 2026-12-10: "the main issue with the bar right now is it
   doesn't look like the top of a window: the titlebar alone, with that win95/98 gradient, would do a lot, and the
   window management becomes a nice-to-have." So this plan adds the title bar, the page's `<title>` (which nothing
   sets today: every page, board and glass, reads `Divided World` from `web/index.html`), a Windows-style scrollbar on
   board pages, and the title bar's colors in Settings. It is mostly how things look; the page titles are the part that
   changes behavior.
2. **Window management, one window.** Restore collapses the board into a window on the Desktop, which can be dragged,
   resized and minimized, its place kept in the browser's storage; the Desktop's shortcut; the Desktop color setting;
   the Lens held fixed on screen with a title of its own. The biggest risk there is that the page stops scrolling the
   browser's window and scrolls inside the board's window, so every card effect that measures the viewport or uses
   `position: fixed` is checked against the window's box.
3. **Many windows.** A router per window, which window owns the address and Back, the HUD, hand, armed card and Lens
   shared across windows, and ghost Marks in each.

This plan is the first step of that design (CLAUDE.md, "Nobody is waiting on a hotfix"). It names, in section 12, what
it must not assume so that plans 2 and 3 add to it rather than undo it.

## 1. Where it is

**Decided.** On every board page the `Frame` draws (the toolbar design's section 1), at every width. The glass does
not show it, as it does not show the toolbar.

- **Wider than 560px**: the title bar is fixed to the window's top, and the toolbar is fixed directly under it. The two
  are one block of chrome; the page is padded by both.
- **560px and narrower** (the toolbar's phone width): the owner's word, "we can probably keep it unsticky on mobile
  (only appears when actually scrolled to the top of the screen)". The title bar sits in the page's flow at the very
  top and scrolls away with the page. The toolbar is sticky at the top instead of fixed, so it sits under the title bar
  at the top of the page and holds at the window's top once the title bar has scrolled off. The toolbar's slide-away
  (toolbar design, section 7) works as before.

Weighed: from 861px up only, or from 1101px up only, leaving phones without it.

## 2. Its look

Windows 98's active title bar, original drawing:
- one row 1.125rem tall (18px at the default text size, growing with the player's text size as the toolbar does), on
  the toolbar's gray face with its bevel above and to the sides, as a window's frame;
- a left-to-right gradient between the player's two colors (section 6), Win98's navy `#000080` to `#1084D0` by default;
- at the left, the site's icon at 16 by 16, read from the document's own `link[rel~="icon"]` (the instance's
  favicon), with `image-rendering: pixelated`;
- then the page's title (section 5) in the chrome face (`--kb-font-chrome`), bold, white, cut with an ellipsis;
- at the right, three Win98 caption buttons on the gray face with the raised bevel, each about 16 by 14 px: Minimize
  and Maximize side by side, then a 2px gap, then Close.

Pressed, a caption button sinks as the toolbar's buttons do. The glyphs are drawn in SVG, black, on a 16-unit grid.

## 3. The buttons

**Decided** (the owner chose these). The toolbar design's rule holds: every control does something true on this site,
or it is not drawn.

- **Maximize / Restore**: the toolbar's Full Screen moves here, and the toolbar loses its Full Screen button. Out of
  full screen the button is Maximize (the one-box glyph) and enters full screen; in full screen it is Restore (the
  two-box glyph) and leaves it. It is `useFullScreen` as it stands (`engine/ui/frame/fullscreen.ts`), Keyboard Lock and
  all (toolbar design, section 6). It is not drawn where `document.fullscreenEnabled` is false (an iPhone).
  Double-clicking the title bar's empty part does the same, as on a real window; the button is the keyboard's way.
- **Close**: does what the HUD's Menu does: it opens the glass at My characters (the same navigation and the same
  return state, `engine/ui/frame/Hud.tsx`), so closing the browser reads as pausing the game. It is drawn only where
  the HUD's Menu is (signed in). Weighed: `window.close()`, which browsers ignore in a tab the player opened, so it
  would do nothing on nearly every visit.
- **Minimize**: drawn and disabled, as on a Win98 window that cannot minimize. Plan 2 gives it, Close and Restore
  their window meanings.

## 4. Inactive

**Decided** (the owner chose it). The title bar goes to Win98's inactive gray (`#808080` to `#C0C0C0`, words
`#C0C0C0`) while the board is not the window in front:
- while the document has no focus (the browser tab or window is in the background, or focus is in another app),
  from `focus` and `blur` on `window` and `document.hasFocus()` when it mounts;
- while a modal (`engine/ui/modal.tsx`) is open over the board.

It is not a setting. In plan 3 it is also how a window that is not focused looks.

## 5. The page's title

**Decided** (the owner chose page then site). Every page, board and glass, sets `document.title` to
`<page> - <site>`, the site being the instance's `copy.siteName`. The Index is the site's name alone. The title bar
shows the same words. This also fills WCAG 2.4.2 (Page Titled) for the glass, which no page meets today.

What `<page>` is: the words of the screen's own main heading as a reader sees them. So:
- a board: its name;
- a thread: its title as shown;
- a character: its name, and its record `<name> - Record`;
- Search: `Search`, and with a query `Search: <query>`;
- a glass screen: its tab's name (`My characters`, `Settings`, `My log` and the rest);
- the not-found page and the cannot-display page: their headings;
- a page that is loading: the title it had, until the new page lands.

## 6. The colors in Settings

**Decided** (the owner chose the account). Settings › The board gains a row, **Title bar**, with two color fields
(**Left** and **Right**), a preview strip that draws the bar as it will look, and **Use the default colors**. Changes save
as the row's neighbors do (`Changes save as you make them.`).

They are saved to the account in `account_preferences`, beside the theme and mode, so they follow the player to every
device:
- two nullable columns, `titlebar_from` and `titlebar_to`, each `#rrggbb` in lowercase or null, which means the
  default;
- `set_preferences` gains them and a `titlebar_default` flag that puts both back to null, as `toasts_default` does;
- `preferences_answer` and `boot()` read them.

The page applies them as custom properties on the root (`--kb-titlebar-from`, `--kb-titlebar-to`) through the CSSOM,
as `applyAppearance` applies the theme, so the policy's `style-src 'self'` is unchanged.

**Left for plan 2**: the Desktop's color. In this plan nothing shows a desktop, so a setting for it would change
nothing the player could see.

## 7. The scrollbar

**Decided** (the owner chose CSS). On board pages the document's scrollbar, and every scrolling box inside the frame,
is drawn as Windows 95's:
- in Chromium and Safari with `::-webkit-scrollbar`: a 16px bar, the gray face, a raised beveled thumb, the dithered
  track (a checker of the face and white), and arrow buttons at each end with their triangles (SVG `data:` images, which
  the policy's `img-src` allows);
- in Firefox, which can set only colors, `scrollbar-color` with the face gray thumb on the light track, and no width
  change.

`scrollbar-color` is set only for browsers without `::-webkit-scrollbar` (`@supports not selector(::-webkit-scrollbar)`),
because Chromium ignores the `::-webkit-scrollbar` rules on any element that has `scrollbar-color`. Scrolling itself,
keyboard scrolling and the accessibility tree are the browser's, untouched. The glass keeps the browser's default
scrollbar. The colors are the classic gray in every theme, as the toolbar's are.

## 8. Before the app

The first-load splash's toolbar layout (toolbar design, section 4) gains the title bar above it in the same place and
size, so nothing moves at the hand-off:
- it shows the document's title as it stands then (`Divided World`);
- it uses the player's two colors, which the splash's saved record gains;
- its buttons are spans, like the splash toolbar's.

A saved record without the colors fails `parseStored`, so the first load after the change draws the fallback colors once
and saves the new record, as the toolbar's change did.

## 9. Accessibility

- **The words' contrast.** **Decided by the owner's word** (2026-12-10). The title bar's words are decorative text,
  held to no contrast ratio, like the masthead's name and tagline, and any pair of colors is allowed. The bar repeats
  the document's title, which the browser's tab and a screen reader already give. Win98's own default puts white at
  about 4.0:1 at the light end. CLAUDE.md's rule "An accessible path costs what the obstacle costs" gains this
  exemption in this design's PR, with its record (`docs/working-rules/an-accessible-path-costs-what-the-obstacle-costs.md`),
  so the PR waits on the owner. The caption buttons are not exempt: their glyphs are black on the gray face (well over
  3:1), and their focus ring holds as the toolbar's does.
- **The words are `aria-hidden`.** They say what `document.title` already says. The bar is not a landmark.
- **The buttons** are one group (`role="group"`, labelled `Window`), with one tab stop before the toolbar's. The arrow
  keys, Home and End move between them, skipping the disabled Minimize, as the toolbar's group does. Their names are
  `Minimize` (with `aria-disabled`), `Maximize` or `Restore`, and `Close`.
- **The page under it**: anchors and focus scroll clear of the fixed chrome, and anything sticky on a board page sticks
  under it. `--kb-toolbar-height` becomes the height of all of the fixed chrome: on a wide window the title bar plus
  the toolbar, on a phone the toolbar alone. So `scroll-padding-top`, `toolbarHeight()` (`engine/ui/glass/place.ts`)
  and the floats placed under it (`engine/ui/glass/Float.tsx`) are right without changes of their own.
- **Layering**: the title bar stands where the toolbar stands (`z-index` 25), under the HUD and the glass. The effects
  that fall over the toolbar on purpose (toolbar design, section 8) fall over the title bar too, pressing nothing.

## 10. Ways out

- **Full screen**: Restore, Esc held (in Chromium), F11 or the browser's own exit, as before.
- **The glass that Close opened**: Back to the board, as from the Menu.
- **Inactive gray**: focusing the page, or closing the modal.
- **A pair of colors the player dislikes**: **Use the default colors**.
- **The title bar scrolled away on a phone**: scrolling to the top.

## 11. The masks

The title is the page's own heading, which the reader already sees: no new response, payload, Realtime event or timing.
A thread's title shown is the title the page shows, never a hidden original under a layer. The two colors are the
account's own preferences, read by that account alone like the rest of `account_preferences`. On a shared computer
the splash's saved colors are the device's, as its theme colors already are.

## 12. Layers, and what plans 2 and 3 need from this one

Everything here is the engine's, under `engine/ui/`. It names no instance:
- the icon is the document's own;
- the site's name comes through `copy.siteName`;
- the defaults are Windows' colors, not Divided World's.

No `InstanceUi` field is added.

So that plans 2 and 3 add to this rather than undo it:
- **The bar is a component of its own** (`TitleBar`), with its title, its active state and its three actions as
  props from the frame, not read from globals inside it. A window in plan 2 draws the same component.
- **The title is kept as a value the frame can read**, not only written to `document.title`, so a window can show
  its own page's title while the document shows the focused one's.
- **Close and Minimize are named actions**, so plan 2 can replace them without touching the bar.

## 13. Open

- **The Desktop color**, the window manager and the Lens's title are plan 2's; many windows are plan 3's.
- **The system menu**: on a real window, clicking the icon opened Restore, Move, Size, Minimize, Maximize and Close.
  It is not drawn here; plan 2 may add it when each item can be real.
