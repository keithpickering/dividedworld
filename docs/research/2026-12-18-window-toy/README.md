# The board's window as a toy: a bench

Record, written 2026-12-18.

A prototype asked for by the owner on 2026-12-18, ahead of a design: the title bar's Minimize and Close "are basically
useless, even for toy purposes", and Close is sometimes not drawn at all, "which breaks the illusion". The ask: all
three caption buttons, always; Minimize shrinks the window to a taskbar-style item; Close makes it gone; under the
window a desktop icon labeled Divided World opens it again; and the bar's look is cleaned toward "the memory of win98
than the objective truth", a little taller on a phone with bigger touch targets.

`index.html` opens in a browser by itself, beside the pictures in this folder. It holds no engine code and imports
nothing. The title bar is live markup under a copy of `engine/ui/frame/titlebar.css` with its sizes made variables. The
toolbar, the page, the HUD and the haze are photographs of the demo app (`npm run dev:web`, `/b/general`, at 1600 by 900
and at 390 by 780), so only the title bar, the icon and the taskbar item can be pressed. The haze is still.

## What it shows

- **Minimize**: the window is gone and its caption travels, in eight steps, to a taskbar item at the screen's left,
  just above the HUD's band. Pressing the item brings the window back the same way.
- **Close**: the window is gone at once, with no item. The desktop icon is left selected.
- **The desktop icon**: under the window at the desktop's top left. A mouse selects it with one click and opens it with
  two; a finger or a key opens it at once.
- The document keeps its scroll while the window is away, and cannot scroll. The HUD stays.
- Focus goes to the taskbar item or the icon, and back to the caption button that was pressed.
- **Maximize** is Full Screen, as today; where the browser has none it is drawn and disabled.
- With reduced motion the caption does not travel.

## What the Bench panel switches

- **Caption buttons**: touching with no gaps (the bench's default), even 2px gaps, or as built (Close 2px off).
- **Bar height**: 18, 20 or 22px on a desktop (18 is built); 18, 22, 26 or 30px on a phone (the bench's default is 26).
  The buttons, glyphs, icon and words grow with it. For a finger, each button's target reaches 7px past its drawing
  above and below.
- **Where the icon stands**: under the window, or in the screen's corner, where a wide screen shows it beside the
  window.
- **What opens the icon**: a double-click, or one click.

## What it does not settle

What the real window hides and keeps (the frame holds the HUD, the hand, toasts and the glass host); what a modal, an
armed card, a docked Lens or a tip does when the window goes; whether Close still has anything to do with the pause
menu; whether the state outlives a reload; the desktop on a phone and a narrow window, where none is drawn today; and
the first-load splash's copy of the bar. Between 561px and 1280px wide the bench crops its pictures.
