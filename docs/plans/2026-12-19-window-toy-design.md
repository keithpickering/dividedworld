Record, written 2026-12-19.

# The board's window as a toy: design

Designed with the owner on 2026-12-18 and 2026-12-19. The plan is `docs/plans/2026-12-19-window-toy-plan.md`. It
continues `docs/plans/2026-12-10-window-titlebar-design.md` and `docs/plans/2026-12-15-board-window-design.md`, whose
sections it names by number, and it was tried first in a bench, `docs/research/2026-12-18-window-toy/`.

## 0. Where it starts

The titlebar design split an in-game browser in three: the board looks like a window (built), window management, and
many windows. Real window management stays a stretch goal. The owner, 2026-12-18: the Minimize and Close buttons "are
basically useless, even for toy purposes. Worse is sometimes the x button is not shown at all, which breaks the
illusion. We need all three buttons all the time, and we should make the window management a toy. Press minimize and
the window shrinks down to a taskbar-style item. Press close and it is gone. Underneath the minimized/closed window is
a desktop icon labeled Divided World which simply opens it back up." And of the bar's look: "make it more like the
memory of win98 than the objective truth", a little taller on a phone with bigger touch targets, "though 44px will be
overkill, it's still a toy". On 2026-12-19: "the 'multi window' icon that shows up when you Maximize is a little bugged".

Why the X goes missing today: the titlebar design's section 3 decided that "every control does something true on this
site, or it is not drawn". Close is drawn only signed in, Maximize only where the browser has full screen, and Minimize
is always disabled, so a signed-out visitor on an iPhone sees one gray button. This design reverses that sentence for
the three caption buttons: all three are always drawn, and each is either true or plainly disabled.

It is a toy and not window management: one window, which is open, minimized or closed. Nothing drags or resizes.

## 1. The title bar's look

**Decided** (the owner chose each from the bench).

- **The three buttons touch**, at every width. Weighed: even 2px gaps; and as built, Close 2px off the pair, which is
  what Windows 98 drew.
- **On a desktop the bar stays 18px** (1.125rem), its buttons 16 by 14.
- **On a phone (560px and narrower) the bar is 26px** (1.625rem): buttons 24 by 22, glyphs 20, the icon 22, the words
  13px. Weighed: 22px and 30px. The bar is in the page's flow there (titlebar design, section 1), so its height moves
  nothing but the page under it, and `--kb-toolbar-height` is unchanged.
- **A finger's target reaches 7px past each button's drawing, above and below**, wherever the pointer is coarse, at any
  width. The drawing stays Windows'. At the page's top the screen's edge cuts the reach above, so on a phone a button
  takes a press about 31px tall by 24px wide. The reach below lies over the toolbar's top 5px, where nothing is
  pressed at the bar's right end (the meter and the throbber).
- **The Restore glyph is redrawn**: two windows, each an outline with a two-unit title strip, the back one showing
  above and to the right of the front one. The built path hollowed the back window's strip and filled its body.
- **Maximize is always drawn.** Where the browser has no full screen it is disabled, as Minimize is today: a gray
  glyph, `aria-disabled`, skipped by the arrow keys. Weighed: a toy meaning of its own on a phone, which is a new state
  to design; and a button that sinks and does nothing, which lies.
- The first-load splash's copy of the bar and the Settings preview follow. The splash gains the phone's height, which
  it has never needed before.

## 2. Minimize and Close

**Decided.**

- **Minimize** takes the window away and leaves a taskbar item, which brings back the same page, the same scroll and
  whatever was being typed.
- **Close quits the browser.** The address moves to the Index when Close is pressed, and the window is gone with no
  item; the desktop icon opens it at the Index. The move goes through the router's guard, so a card play that holds
  work asks its own question first and Close does nothing until that is answered. A half-typed reply needs no
  question: it is kept on the device for its thread already (`engine/ui/composer/draft.ts`). The owner first chose a
  question before Close, and on learning of the draft and the guard chose this. Weighed: Close keeping the page as
  Minimize does; and a Windows 98 box of the board's own asking "are you sure", a new modal for little.
- **Close no longer opens the pause menu.** The HUD's Menu and Esc do, as before. Close is drawn signed out too.
- **The desktop icon** is the instance's site name under the document's icon. It stands under the window's top left
  corner, and is drawn only while the window is away, so nothing on the desktop can be reached under an open window.
  A mouse selects it with one click (the label goes navy) and opens it with two; a touch, a pen and the keyboard open
  it at once, so nobody has to double anything without a mouse. Weighed: the screen's corner, where a wide screen
  would show it beside the open window; and one click to open.
- **The taskbar item** is a raised Windows button holding the icon and the page's title, at the screen's left just
  above the HUD's band.
- **Nothing is kept.** A reload, a new tab, a later visit and a return from the pause menu all show the window open.
  Weighed: kept for the tab, and kept on the device, which would greet a returning player with an empty desktop.

## 3. While the window is away

**Decided.**

- **The desktop shows at every width.** Today it is drawn only while windowed (board-window design, section 4). Away,
  it is drawn on a phone and a narrow window too, in the same recipe, and the body's ground is the glass's.
- **The page stays loaded and is not laid out.** The survey of 2026-12-19 found that every watcher of a post (reads,
  the bottom sentinel, the start of a card's effect and its sound, the staff badge's tip) judges geometry alone, so a
  page hidden but laid out would go on marking posts read and playing effects unseen. Not laid out, they see nothing:
  no post is marked read, no effect starts, and a live post waits behind the "new posts" bar.
  Weighed: unmounting the page, as a move to the glass does. It is the most certain to be quiet, and it loses what a
  page holds that is not a draft (an open edit, older pages read in, a play being composed), so Minimize would have to
  ask before it took anything, which a minimize never does.
- **Presence goes on.** A minimized window still counts as reading its thread, as a minimized browser would. It is a
  clue the game allows, computed from what a character does in public.
- **The Lens closes** when the window goes: it is anchored to a post.
- **Pieces in flight.** A piece that read its post's box once and then flies free (confetti, a drip) finishes over
  the desktop, as it already spills there (board-window design, section 5). A layer that follows a post's box while it
  runs (glitter that clings, Whoops!'s cursor) is not drawn while the window is away and goes on when it is back.
- **The HUD works.** Toasts and alerts keep arriving. The HUD's Menu and Esc open the glass.

## 4. Ways back

Open, minimized and closed are states a player is put in, by their own press. Each way out is on the screen where the
state shows, and none is in a later PR than the state (the plan, PR 3):

- the taskbar item (minimized) and the desktop icon (minimized or closed);
- any move to a board page: a toast's link, the browser's Back or Forward, a link the HUD holds;
- arming a card from the hand, since the posts to play it on are in the window;
- a reload, and a return from the glass, which mount the frame afresh.

## 5. Motion

**Decided** (the owner kept the bench's).

- Minimize, the item's restore and the icon's open send the caption alone, the bar's gradient with no words, from one
  box to the other in eight steps over about 230ms, as Windows' zoom did. The window is gone, or back, when it lands.
- Close is instant.
- Reduced motion, by the device or by the player's Motion setting: nothing travels.

## 6. Accessibility

- The taskbar item and the icon are buttons, named by the page's title and by the site's name. Focus goes to the item
  on Minimize and to the icon on Close, and back to the caption button that was pressed when the window returns.
- A status line, hidden from sight, says "Window minimized." or "Window closed." in plain words.
- While the window is away its parts are not in the accessibility tree (they are not laid out), and the HUD is.
- The caption buttons keep their group, their one tab stop and their arrow keys (titlebar design, section 9). With
  Minimize enabled, the first tab stop is Minimize.
- The icon's words are white on the desktop with a hard black shadow, and navy with a dotted ring when selected or
  focused; the item is black on the gray face. Under forced colors both take the system's button colors.
- The caption buttons on a desktop are 16 by 14, under WCAG 2.5.8's 24px, as built. They are a toy's controls, every
  one has another way (the HUD's Menu, F11 or the browser's own full screen, a reload), and the forum's own controls
  are unchanged.

## 7. The rules

- **The masks.** Nothing is sent, and nothing is computed from a private fact. The window's state lives in the browser.
  Presence is as it was.
- **The log and the glass.** Nothing here speaks. The toy is not in the Guide, the tips or the welcome page, which
  CLAUDE.md allows of a hidden thing; nothing they say is made false. No Guide, tip or welcome copy names the caption
  buttons today.
- **The layers.** Everything is the engine's, under `engine/ui/frame/`. The icon's words are `copy.siteName` and its
  picture is the document's own icon, as the title bar's is. No `InstanceUi` field is added. An instance's effect
  layer that follows a post hides by reading the root's `data-kb-window`, an attribute the engine sets.
- **The world.** The bar, the icon and the item are the board's chrome, in Windows Classic's colors in every theme
  (toolbar design, section 2); the desktop they stand on is the glass's.

## 8. How it lands

Four PRs, none behind a flag, because each stands whole on main:

1. The bar's look: spacing, the phone's height, the Restore glyph, Maximize always drawn. Minimize stays disabled and
   Close stays the pause menu's, so no button does nothing.
2. The window's state as a pure module that nothing calls yet.
3. The toy: Minimize and Close, the desktop at every width, the icon, the item and every way back. The state and its
   ways out are one PR.
4. The motion.

The session first proposed three PRs with the toy behind a flag. Read against the code, the toy cuts no smaller than
PR 3 without parting a state from its way out, and PR 3 is whole without the motion, so no flag is needed.

## 9. Open

- **Sounds** for minimize, restore and close. Not designed.
- **Whether the desktop ever holds anything else** (a second icon, a wallpaper).
- **A taller bar for a finger on a wide screen** (a tablet). The bar's height follows width; the finger's reach
  follows the pointer.
- **Window management**: Restore as a size, dragging, resizing, the system menu and many windows remain the titlebar
  design's plans 2 and 3. This design's state module, the icon and the item are what they would build on.
