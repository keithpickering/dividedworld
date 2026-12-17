# Pane sounds: a bench

Record, written 2026-12-16.

The owner, 2026-12-16: "Can we design a slightly different UI noise for panes that aren't alert dialogs? There's a
distinct thunk to the current one, which works great for an actual confirm dialog etc - for the panes (React, Lens,
Hand) we could use something a bit closer to the 'enter pause menu' sound, but less grand".

## What is there today

- The React picker is an `Overlay`, so it plays `dialog.open` and `dialog.close` as every dialog does
  (`engine/ui/glass/useDialogCues.ts`).
- The Lens plays the same two from the presses that open and close it (`useLensCue` in `engine/ui/cards/Lens.tsx`), on
  the owner's word of 2026-12-15 that it sound "the same as pressing the 'React' button".
- The Hand's drawer (`engine/ui/frame/Hud.tsx`) plays no cue.
- The thunk is the dialog's seat: a 0.16s thump, the latch's two clicks and a struck low D, after 0.26s of air
  (`dialogOpen` in `instances/divided-world/ui/sounds/glass/make.mjs`).
- The menu's opening is the event band's: a sine falling from 120 to 36 Hz over 0.8s under air rising from 300 to
  2400 Hz, in the band's room, with nothing struck.

## The bench

`bench.html` opens in a browser by itself. `build.mjs` writes it: it sets the lines of `candidates.mjs` into a scratch
copy of the glass set's script, so each candidate is rendered by the set's own voices, compressor and one constant, and
it refuses if a candidate would move that constant. The dialog's and the menu's sounds beside them are the committed
files. Every candidate uses the band's room at a lower send (0.55 against the menu's 1), has nothing struck at its seat,
and peaks about 2 to 3 dB under the dialog's opening and 6 to 7 dB under the menu's.

- **A. Small landing**: the menu's opening at about a third of its size (a sub from 130 to 50 Hz in 0.4s, 0.3s of air).
- **B. Soft landing**: as A, lower, with the sub swelling in over 60ms so that nothing strikes.
- **C. The dialog's air, the menu's landing**: the dialog's own two bands of air, then a soft sub where the thump, the
  latch and the D were. Its close is the dialog's leaving air without the latch.
- **D. Soft landing with a glint**: B, and one faint D5 of the set's glass as the pane comes to rest.

"Then a dialog" plays a candidate's opening and the dialog's opening 1.1s later, to hear the two apart.

## What it does not settle

Which surfaces are panes (the Hand's drawer is silent today; a card's play form is an `Overlay` too), the Snappy and
still renders, and the level by ear: the design session's. The bench was checked for running without an error in
Chromium; nobody has listened to it.

## The owner's hearing, 2026-12-16

"Soft landing, yes to the Hand (desktop version too I'd say, though that might deserve its own audio design later for
flicking through cards etc), play form stays a dialog". The design is
`docs/plans/2026-12-16-pane-sounds-design.md`.
