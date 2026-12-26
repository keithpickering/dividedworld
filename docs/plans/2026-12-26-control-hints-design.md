Record, written 2026-12-26.

# Control hints (design)

The React menu ends in a line, "Arrow keys move, Enter reacts. Outlined: yours." It shows on a phone, which has no keyboard. The
owner asked for three things: hide it on touch devices, drop "Outlined: yours.", and draw the controls as a game does, as keys
labeled MOVE and REACT, in a pattern other screens can use. The owner gave two reference pictures (arrow keys in an
inverted T; a notched Enter key with its word and its arrow) and asked for a prototype first.

## 1. The look

Three looks were drawn in the real picker (`docs/mockups/2026-12-26-control-hints-directions.png`):

- **A, outline.** Thin square keys, in the references' shapes. It matches the ESC key on the HUD's Menu.
- **B, solid keycaps.** Filled and raised, sinking as pressed. The brightest thing at the picker's foot.
- **C, one line, slanted.** One row of leaning keys, about 30px shorter, and the furthest from the references.

The owner chose **A** (2026-12-26). `docs/mockups/2026-12-26-control-hints-a-picker.png` is the look to build;
`docs/mockups/2026-12-26-control-hints-a-pressed-and-other-screens.png` shows a pressed key and keys other screens may need.

It is the glass's part and in the glass's look: the pale line and ink, the body face, square corners, no fill. A pressed key
fills with the neon and its ink turns dark, as the glass's lit things are.

## 2. When it shows

The hint shows unless the device's main pointer is a finger (`(pointer: coarse)`). A screen that cannot be asked, or that has no pointer,
shows it. On a touch device it appears at the first arrow key pressed while the screen is open, and stays for the rest of
the visit, on every screen that has hints: a tablet with a keyboard is found by its use, since no browser
says whether a keyboard is attached. Only an arrow key counts: a phone's on-screen keyboard sends Enter, and has no arrows.

Weighed and turned down: hiding by the window's width (a narrow window on a desktop has a keyboard), and by `any-pointer: fine`
(a phone with a stylus has no keyboard).

Where it does not show, nothing stands in its place, and the picker is shorter
(`docs/mockups/2026-12-26-control-hints-touch.png`).

## 3. The keys light

A drawn key is lit while the real one is held. It mirrors the key and does nothing else: it answers no press, prevents nothing, and is
not a button. A key let go while the window is elsewhere is never heard, so leaving the window clears every lit key. The change
is instant, so reduced motion changes nothing.

## 4. What is read out

The drawing is hidden from a screen reader, which reads a plain line built from the same list: "Arrow keys: Move. Enter: React."
One list makes both, so they cannot disagree.

## 5. "Outlined: yours."

Dropped, with nothing in its place. The outline stays, the emoji inside is dimmed, a press on it says "Reactions can't be taken back.", and
its name for a screen reader still ends "your reaction".

## 6. The pattern

One engine part, `ControlHints`, takes a list of keys and labels. The arrows and Enter have drawings of their own; any
other key is a cap with its word. The engine draws it and no instance supplies anything. Only the React menu uses it now.

Left alone: the avatar cropper's "Arrow keys move it, plus and minus resize it.", which is the likeliest next use and is
its own change, and the HUD's ESC key, which is part of a button.

## 7. The rules

- **Ways out.** No state is added that a player, a character or a post can be put in.
- **The masks.** Nothing is requested, sent or stored. The hint is computed from the device and the keys pressed on it.
- **Scale.** One pair of key listeners while a hint is on screen; no cost grows with the instance.

## 8. Settled by the session

The test-writer found cases the spec did not decide. The session settled them, since none changes what the owner chose; they are in the plan's
Spec, "The edges". The one a player could notice: a shortcut (Alt, Ctrl or Command with a key) lights nothing and shows nothing.

## Open

Nothing.
