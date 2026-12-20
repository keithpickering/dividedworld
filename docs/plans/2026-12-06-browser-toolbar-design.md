Record, written 2026-12-06.

# The board wears a browser: design

Designed with the owner on 2026-12-06, from the mock in `docs/research/2026-12-06-browser-toolbar/`. The plan is
`docs/plans/2026-12-06-browser-toolbar-plan.md`.

## 0. Where it starts

The forum-load design put a 2003 progress meter beside the banner's address (`docs/plans/2026-11-05-forum-load-design.md`,
section 7; `engine/ui/frame/Loading.tsx`). The owner, on 2026-12-06: the meter "is a good touch, but a bit out of place
right on the forum header UI. Also inaccessible when scrolled down. In reality, period accurate, it would be its own
browser toolbar." The mock moved it into a toolbar fixed to the window's top, and the owner took the direction further:
"It encourages a full screen browser, ditch the modern default UI and immerse in an older one."

So the board is shown inside a 2003 browser's chrome. A player who puts their own browser in full screen sees only the
old one.

## 1. Where it is

**Decided** (the owner chose board pages only). A toolbar fixed to the top of the window on every board page: the
index, boards, threads, profiles, search and the other screens the `Frame` draws (`web/src/App.tsx`, the `board`
world). The glass (`docs/plans/2026-10-29-two-worlds-design.md`) does not show it. A glass screen covers the board as it
does today, so crossing into the glass reads as the game pausing the browser.

The banner loses its address and meter (`.kb-banner-side`'s `Loading`). It keeps the name, the tagline and the search
box.

Weighed: every page, as the window the whole site lives in, which puts settings and the Vending Machine under 2003
chrome and blurs the line the two-worlds design draws. Also weighed: every page with the toolbar dimmed under the glass,
one continuous frame at the cost of chrome nobody can use on half the screens.

## 2. Its look

The mock's: Windows Classic gray, one 30px row. From the left:
- a grip, and the flat buttons (section 3), whose icons are gray until pointed at or focused, and raised on hover and
  pressed on press;
- an Address well with a ▾ and Go;
- a status pane holding the progress well;
- a zone pane;
- the throbber's corner.

Every color is a token the theme already sets: the meter's `--kb-meter-*` for the face and the bevels, `--kb-bg` and
`--kb-fg` for the Address well and the words, so the dark mode and every theme carry it (`engine/ui/tokens.css`). The
type is 11px Tahoma, falling back to Verdana, the board's own face.

**Changed by the owner's word** (2026-12-06, after seeing it built): the toolbar keeps the classic gray in every theme.
"I think the background color pulls most of the weight for period accuracy." The dark mode's darker bar did not read
at once as an old browser. So the face, its bevels and the meter's navy fill are Windows Classic's in light and dark
alike, with a white Address well, white panes and black words, and the page under it keeps its theme. An IE4/5-style
monochrome set was mocked (`docs/research/2026-12-06-browser-toolbar/icons/`) and set aside.

**Changed by the owner's word** (2026-12-20): the icons are redrawn in IE5's manner, still SVG and in color: a dark
edge, a flat fill and a light edge at the top left; Stop a red octagon, Refresh a page with curled arrows, Home a
house whose gable shows under its red roof, Search a magnifier with a glint. Back, Forward and Go keep IE6's round and tiled green, the buttons
the owner remembers from IE6. They stay gray at rest and take their color when pointed at or focused, as IE5's did. The
Address's ▼ is drawn, a solid 7 by 4 triangle in rem, so it is the same size on every device; the ▾ character was
tiny on some. **Changed by the owner's word** (2026-12-20, round 2): the Browser group's icons are
20px, larger than the title bar's, as IE5's were; Go's stays 16. On a phone the title bar is 20px with 18 by 16
buttons, held to no target size (CLAUDE.md, "An accessible path costs what the obstacle costs", #2099).

As the window narrows:
- at 1100px the buttons lose their words;
- at 860px the zone pane, Stop, Search and the status pane's words go;
- at 560px Forward, Refresh, Home, Go and the grip go.

A phone keeps Back, the Address, the meter and the throbber.

## 3. The controls

**Decided.** Every control does something true on this site, or it is not drawn.

- **Back, Forward**: the browser's history (`history.back()`, `history.forward()`), so the router's popstate handling
  and its guard (`setGuard`) apply as they do to the browser's own buttons. Where the Navigation API answers
  (`navigation.canGoBack`, `canGoForward`), the ends are disabled; elsewhere both are always enabled.
- **Stop**: cancels the load that is out, through the router's own cancel (Escape already does this,
  `engine/ui/router.tsx`). It is enabled only while a click's load is out (`pending`, not `silent`).
- **Refresh**: the router's `retry`, a re-read of the page shown, with the meter running. It is not a full reload.
- **Home**: the index. **Search**: `/search`.
- **Full Screen**: section 6.
- **Address**: holds the page's full address (`http://` or `https://` as the page is, the host, the path and the
  query). It can be typed in. Enter or Go opens a path on this site through the router, and a path no route matches
  gets the not-found page the router already draws. A typed address on another host is not followed: the field puts
  the page's address back and the status pane says `Only dw.gripe can be opened here`, with the instance's host.
- **The ▾ on the Address**: **decided** (the owner chose recent pages). It lists the last ten board pages opened on
  this device, newest first, and choosing one opens it. They are kept in the browser's own storage under `kb-recent`,
  never sent, and cleared at sign-out (section 8).
- **The status pane**:
  - `Opening page http://dw.gripe/t/3f2a9c1e…` while a click's load is out, shortened as the meter's address is today
    (`engine/ui/frame/address.ts`);
  - `Waiting for http://dw.gripe/b/general…` while a screen's own read is out (`tracking`);
  - `Done` at rest.
  - **Decided** (the owner chose link hover): pointing at a link on the board, or focusing it, shows its address the
    same way until the pointer or focus leaves. A load that is out takes precedence.
- **The zone pane**: `Internet zone`, and `Working Offline` while the device says it is offline (`navigator.onLine` and
  its `online` and `offline` events). The words are true either way. **Changed by the owner's word** (2026-12-20): it said
  `Internet` and now says `Internet zone`, as IE5's did.
- **The throbber**: still at rest, turning while a load or a tracked read is out (section 5).

The meter itself is unchanged from the forum-load design (its trickle, its landing, its reduced-motion steps). It is
moved, not redesigned.

Weighed and set aside for now, by the owner's word: the period's menu bar (File, Edit, View, Favorites, Tools, Help),
whose every item could do something real (section 11).

## 4. Loading before the app

**Decided** (the owner chose the toolbar splash on board paths). The first-load splash
(`docs/plans/2026-11-27-first-load-splash-design.md`) draws the toolbar, with its meter running and `Opening page …` in
its status pane, over the blank page, when both of these hold:
- the address is a board path, which the splash tells from the glass paths the composition root lists, written into
  it at build;
- this device last drew the board signed in (a flag the toolbar sets when it mounts and sign-out clears).

Then the real toolbar takes over in the same place and nothing moves. Anywhere else (a glass path, a first visit, or
the front door shown to a visitor at `/`), the splash is the centered meter it is today.

The hand-off is the splash design's, moved to the toolbar's meter: it mounts full, holds 250 ms and empties. The
splash's saved colors gain `--kb-bg`, which the Address well draws with. A saved record without it fails
`parseStored`, so the first load after the change uses the fallback colors once and saves the new record.

The splash's throbber shows its first frame, served from the site's origin as the splash stylesheet is, so the page's
Content-Security-Policy is unchanged.

Weighed: the toolbar splash always, which shows the toolbar and then drops it on every fresh load of a glass page. Also
weighed: keeping the centered splash, which hands off across the screen.

## 5. The throbber: an instance's mark

**Decided** (the owner chose Divided World's coin, from the card back's render, circle-cropped, with its glow). The
engine draws the corner and steps through frames. The picture is the instance's, through a new `throbber` field on the
instance's UI (`engine/ui/types.ts`, beside `cardBack`): `{ strip: string; frames: number }`, a URL the bundler
resolved for one image of `frames` square frames side by side. The engine shows frame 0 at rest. While busy it steps
through the frames once a second (`steps(frames)`), the way a 2003 throbber stepped through its frames. Reduced motion
holds frame 0 and brightens it while busy.

An instance with no `throbber` gets the engine's own: a plain globe and ring drawn as SVG, as in the mock's first
version, turning in steps. It names no instance.

Divided World's strip is the coin's flip in ten frames (`instances/divided-world/ui/throbber/`). Each frame squashes
the coin to its width at that point in the turn and draws the render's cyan glow from that frame's own outline, so the
glow narrows with the coin. The owner saw a glow cropped with the coin go flat edge-on, and a still glow around a
turning coin look odd. `crop.py` renders it from `instances/divided-world/ui/card-back/art.webp`.

## 6. Full Screen

**Decided** (the owner chose the button with Keyboard Lock). A Full Screen button, IE's own:
- It calls `document.documentElement.requestFullscreen()` and, where the browser has it,
  `navigator.keyboard.lock(['Escape'])`.
- While in full screen it reads `Exit Full Screen` and leaves it.
- In Chromium, Keyboard Lock keeps Esc for the page, so Esc stays the HUD's Menu and holding Esc leaves full screen.
- In Firefox and Safari the first Esc leaves full screen, as those browsers require, and the next opens the Menu.
- F11, the browser's own full screen, needs nothing from the page and keeps Esc the page's in every browser.
- The button is not drawn where `document.fullscreenEnabled` is false (an iPhone).

Full screen is the document's, so it lasts across a crossing into the glass. The glass shows no button, and Esc (or
holding it), F11 or the browser's own exit leave it there.

Weighed: the plain Fullscreen API with no Keyboard Lock, which is the same everywhere and costs Chromium players a
second Esc for the Menu. Also weighed: no button and an onboarding tip suggesting F11.

## 7. On a phone

**Decided** (the owner chose that it slides away). Below 560px the toolbar slides up out of view as the page scrolls
down and back as it scrolls up. It always comes back while a load or a tracked read is out, so the meter is in view
whenever there is a load to watch. Reduced motion shows and hides it without the slide. Wider windows keep it fixed.

## 8. Accessibility, layering and the page under it

- **Keys**: the buttons are one toolbar (`role="toolbar"`, labelled `Browser`) with one tab stop and the arrow keys
  moving between them, the ARIA toolbar pattern. The Address is its own tab stop, outside the toolbar group, and so is
  the ▾ list.
- **Screen readers**: the meter keeps its `progressbar` role and value, and the polite `Page loaded` status stays.
  The status pane's words are not announced; they repeat what the status says. The throbber is `aria-hidden`.
- **Contrast**: the words and icons meet the board's contrast on the meter's face in every theme the instance ships,
  held by the theme contrast check (`engine/ui/contrast.ts`).
- **The page under it**: the board's top is padded by the toolbar's height (`--kb-toolbar-height`). Anchors and focus
  scroll clear of it (`scroll-padding-top`), and anything sticky on a board page (the lens bar,
  `engine/ui/cards/lens.css`) sticks below it.
- **Layering**: the toolbar stands above the page and every board effect drawn in it, so no card covers the controls
  (CLAUDE.md, "An obstacle blocks only what it sits on": the toolbar is no post's). It stands under the glass that shows
  over the board: the HUD, the hand, menus and modals (`z-index` 25, under the toasts' 29 and the HUD's 30).
  - **The exceptions, by the owner's word** (2026-12-06, asked while building): the card effects that already draw above
    the HUD on purpose (It's Curtains' confetti, Whoops!'s ink drips and cursor) fall over the toolbar too, as they fall
    over the HUD. They take no press (`pointer-events: none`), so every control still answers. Ink that passes over the
    meter is the effect escaping the page, which is the joke. A later effect that draws above the HUD does the same.
- **Masks and sign-out**: sign-out clears `kb-recent` and the splash's board flag, so a shared computer does not hand
  the next account the last player's pages.

## 9. Ways out

Each state this adds names its way out (CLAUDE.md, "No player is ever stuck"):
- **Full screen**: the Exit Full Screen button, Esc (held, in Chromium), F11, or the browser's own exit.
- **The toolbar slid away on a phone**: scrolling up, or any load.
- **Stop, Back or Forward disabled**: each enables itself when there is something to stop or go back or forward to.
- **An address on another host**: the field puts the page's address back, and the status pane says why.
- **The ▾ list**: Esc, a choice, or a press outside closes it.

## 10. The masks

The toolbar shows the address the reader opened or pointed at, and the state of their own loads: nothing computed
from a private fact, and no response, payload, Realtime event or timing is added. Recent pages and the board flag
never leave the device. The address can hold a character's page (`/c/…`), which is public. A shared computer is
covered by section 8's sign-out clearing.

## 11. Layers

The toolbar, its controls, the meter, the full-screen and recent-pages logic, the splash's toolbar and the default
throbber are the engine's, under `engine/ui/frame/`, and name no instance. The instance gives the `throbber` strip
through `InstanceUi`. The host the Address shows is the page's own (`location.host`), and the words name it from
there. The composition root (`web/src/`) owns which paths are glass, and hands that list to the splash plugin
(`tools/splash.mjs`) at build.

## 12. Open

- **The menu bar**: File, Edit, View, Favorites (followed threads), Tools (Options as settings), Help (the Strategy
  Guide), every item real. The owner said not now; it is recorded here as open.
- **The glass's own chrome**: whether the glass ever wears a frame of its own era is not asked here.
- **The throbber's back face**: past a quarter turn the coin shows its face mirrored, since the render has only a
  front. A drawn back face is the owner's call once they see it move in the app.
