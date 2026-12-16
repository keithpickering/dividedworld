Record, written 2026-12-15.

# The board's window on a desktop: design

Designed with the owner on 2026-12-15. The plan is `docs/plans/2026-12-15-board-window-plan.md`. It continues
`docs/plans/2026-12-10-window-titlebar-design.md`, whose sections it names by number, and it is drawn in
`docs/research/2026-12-15-board-window/` (the pictures there are of a 1024px and a 1280px window; this design builds
the 1280px one on the haze).

## 0. Where it starts

The titlebar design split an in-game browser in three: the board looks like a window (built), window management, and
many windows. The owner, 2026-12-15: on a very wide display at full screen the title bar and toolbar stretch edge to
edge, which reads as an anachronism and makes the two bars hard to use, and "a max-width completes the look". The
proposal was the window-management plan "without the actual window management": the window takes a largest width, the
Windows scrollbar moves to the window's own edge inside a Windows 98 frame, and a desktop shows behind.

This design is that. It is a step between the titlebar design's plans 1 and 2: it adds the desktop and the window's
box, and leaves Restore, dragging, resizing and Minimize to plan 2 (section 12).

## 1. The window's width

**Decided** (the owner chose 1280px, "so a bit of the forum theme backgrounds can still show through").

- A browser window wider than 1280px shows the board as a window 1280px wide. This is **windowed**. A token,
  `--kb-window-max`, beside `--kb-board-max`.
- Inside it the board's column keeps its 1200px (`--kb-board-max`), with about 28px of the theme's page ground at each
  side: 1280 less the frame's 4px each side and the scrollbar's 16px is 1256px.
- At 1280px and narrower the board is **maximized**: no frame, no desktop, the browser's own scrollbar, exactly as it
  stands today. Phones (560px and narrower) are untouched.
- The width is in px, as the board's column is, whatever the player's text size.
- There is no setting to turn it off. Nobody loses reading width: the column was already 1200px at most.

Weighed: 1024px, the first mockup's, which narrows the column to about 960px and wraps the boards' links to a second
row.

## 2. The window's box

**Decided.**

- The window is centered in the browser window (section 6 says when it is not).
- It is flush with the top of the screen and runs down behind the HUD. It has no frame along its top or its foot.
- Left and right it wears Windows 98's sizing frame: 4px of the gray face, with the light and white lines on the left
  and the shadow and dark lines on the right, from the top of the screen to its foot. The title bar and the toolbar
  stand inside the frame's two edges.
- The theme's page ground (`--kb-page-bg`: a plain color, or Minimal Green's grid, or Fan Site's star field) is the
  window's ground and scrolls with the page, as it does today.
- What a post's effect hangs past the board's column (Autocorrect's flap, Kick Me, Present For You, the event band's
  reach) is cut at the window's frame, as it is cut at the screen's edge today.

## 3. Scrolling, and the scrollbar

**Decided by the session**, on the owner's word that the technique is free "as long as it looks like this and acts as
expected on desk/mobile".

**The document keeps scrolling.** The window is a layout, not a scrolling box.

Weighed: the page scrolling inside the window's box, which is the only way to put the browser's own scrollbar on the
window's edge, and which the titlebar design names as plan 2's biggest risk. The audit of 2026-12-15 counted what it
would change: about twenty effects and thread features that watch a post against the browser's viewport (none names a
root), the router's and the glass's keeping of a page's place, `scroll-padding` on the root and the two functions that
read it back, three effects that scroll the window themselves, and 57 end-to-end specs. Keeping the document's scroll
changes none of them.

**The scrollbar on the window's edge is drawn.** While windowed:
- the browser's own scrollbar is not drawn (`scrollbar-width: none`);
- a Windows 98 bar is drawn inside the window's right frame, 16px wide, from under the toolbar to the top of the
  HUD's band: an arrow button at each end, the dithered track, and the raised thumb, in the colors and bevels
  `engine/ui/frame/scrollbar.css` draws today;
- it works as a scrollbar does: the thumb drags; a press on the track pages toward the pointer and repeats while held
  until the thumb reaches it; an arrow steps a line and repeats while held; a button or the thumb sinks while pressed;
- a page that does not scroll shows the track and gray arrows and no thumb, as the document's bar is always shown today;
- a page is the height a reader can see between the toolbar and the HUD's band, less a line, so nothing is skipped
  under the HUD.

The wheel, a touch, the keyboard, Find and a screen reader scroll the document as they always have. So the wheel
scrolls the page with the pointer over the desktop too, which is kept: it costs nothing and helps.

Maximized, the scrollbar is the browser's own, drawn as today. Firefox, which can only color its own scrollbar, gets
the whole Windows bar while windowed.

## 4. The desktop

**Decided** (the owner chose the haze: it "sells the idea of a dedicated browser pane within the glass world, which is
already what the pause menu leans into").

- Behind the window is the glass's haze: the same field the HUD and the pause menu draw, so the three line up, in a
  darker recipe of its own.
- **It moves as the HUD's does** (the owner chose it): the loop plays where the device can play it, under the player's
  Smoke and Motion settings, like every glass surface. Weighed: a still desktop, which shows a seam where it meets the
  HUD's moving band.
- Smoke Off: the glass's plain ground. Smoke Low: a third, as elsewhere. High contrast: the plain ground. Reduced
  motion: still, as the HUD's is.
- Under a modal it is held as a glass page's haze is (#1505): bare ground for as long as the modal stands.
- It is drawn only while windowed, so a maximized board pays nothing for it.
- It says nothing to a screen reader and takes no press.

The corner glow (`.kb-vignette`) was drawn for gutters inside the page. While windowed it is not drawn: the haze is
there instead. Maximized, it is as today.

Weighed: Windows' teal, which fights the HUD's purple; and the titlebar design's Desktop color setting, which this
supersedes (section 12).

## 5. What stands where

**Decided.**

With the window, moving when it moves:
- the title bar and the toolbar, inside the frame;
- the drawn scrollbar;
- the "new posts" bar above the HUD;
- Graffiti's dock, which already follows the posts' column.

With the screen, as glass over the desktop:
- the HUD, the hand and its peek;
- toasts, captions, tips and their spotlight, modals and overlays;
- the crossing to and from the pause menu.

**Effects that fly free of a post spill onto the desktop** (the owner chose it). Its Curtains' confetti, Whoops!'s
drips and cursor, Feelin' Fab's loose glitter and Autocorrect's falling words are drawn on layers the size of the
screen today and fall over the toolbar on purpose; they stay so, and now leave the browser window too. Leaving the
frame is the joke (CLAUDE.md, "An effect fills the post, border to border"), taken one frame further. Weighed: cutting
each at the window's frame, and choosing per effect.

## 6. The Lens

**Decided** (the owner chose it). Docked, the Lens stands on the desktop beside the window, 16px from its right edge,
and the window slides left only as far as it must:
- where the desktop at the window's right holds the Lens, nothing moves (a 2560px screen);
- where it does not, the window slides left and keeps its width (about 170px at 1920px);
- where the screen cannot hold both (under about 1772px with a 460px Lens), the window is at the screen's left edge and
  gives up width, down to today's behavior at 1280px.

The rule is one pure function (the plan's Task 1), which the Lens asks and the page's styles follow. The window moves
at once, as the page's column narrows at once today.

A sheet (1024px and narrower) is never beside a windowed board, and is as today.

Weighed: re-centering the window in the room left of the Lens, which moves the window on every open and close; and the
Lens taking its room from inside the window, which leaves posts under 800px on every screen.

## 7. The title bar's buttons

Unchanged. Maximize is still full screen, and a board in full screen on a wide display is windowed: the look the owner
described at the start. Minimize stays disabled and Close opens the glass.

## 8. Before the app

The first-load splash's board layout draws the same window: the two bars at the window's width, centered, the frame's
edges, an empty scrollbar track, the page ground inside and the glass's plain ground outside. So nothing moves at the
hand-off, and the haze comes in over the ground once the app is up. The splash has no Lens, so its window is always
centered. Its saved record gains the glass's ground; a record without it draws the fallback once.

## 9. Accessibility

- **The drawn scrollbar is for a pointer and is hidden from the accessibility tree.** It has no tab stop. Scrolling by
  keyboard and by a screen reader is the browser's, untouched; hiding the browser's own bar takes no way of scrolling
  from anyone.
- Its colors are the classic ones the document's bar has today; its glyphs are black on the gray face. Under forced
  colors it is drawn in the system's button colors.
- Reduced motion changes nothing about it: it does not animate.
- The desktop is decoration. Text is never drawn on it by this design; the Lens, toasts and captions that stand over it
  have grounds of their own.
- Anchors and focus still scroll clear of the fixed chrome: `--kb-toolbar-height` and the root's `scroll-padding-top`
  are unchanged.

## 10. Ways out

No state is added that a player, a character or a post can be put in.
- The window slid aside by the Lens goes back when the Lens closes.
- The browser's own scrollbar comes back when the browser window is 1280px or narrower.

## 11. The masks

Nothing here adds a response, a payload, a Realtime event or a timing. The window's place is computed in the browser
from the browser window's width and whether the Lens is docked.

## 12. Layers, and what plan 2 needs from this one

The cap, the frame, the scrollbar, the window's place and the desktop are the engine's, under `engine/ui/frame/`. The
engine names no instance: the desktop's haze is a new named glass surface, `desktop`, in `GlassSurface`, and each
instance's glass names the recipe it draws (`GlassTheme.smoke.surfaces.desktop`). Divided World's is a darker cut of
its page's recipe.

So that the titlebar design's plan 2 adds to this rather than undoes it:
- **The window's place is two custom properties on the root** (`--kb-window-left`, `--kb-window-width`) that every
  part reads. A window the player drags or resizes sets the same two.
- **The drawn scrollbar reads the document's scroll through one small interface** (the plan's Task 3), so a window that
  comes to scroll its own box gives it a different source and keeps the bar.
- **The desktop is a component of its own** (`Desktop`), under the frame, so plan 2's shortcuts are drawn on it.

Superseded: the titlebar design's "Desktop color setting" (its sections 0 and 6). The desktop is the haze.

## 13. Open

- **Whether a player ever chooses their desktop** (a color, a picture). Not designed.
- **Restore, dragging, resizing, Minimize, the system menu and many windows** are the titlebar design's plans 2 and 3.
- **A smooth slide** when the Lens moves the window. It moves at once here.
- **Button motion and shine on the HUD.** The owner, 2026-12-15: "I've actually been meaning to enable the button
  motion and shine on the HUD too, since it doesn't make much sense to calm the shine if there's animated haze
  regardless. The motion setting already covers people who want it to hold still." A separate change, for a session of
  its own.
