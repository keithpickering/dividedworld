Record, written 2026-12-16.

# Pane sounds: design

The owner, 2026-12-16:

> Can we design a slightly different UI noise for panes that aren't alert dialogs? There's a distinct thunk to the
> current one, which works great for an actual confirm dialog etc - for the panes (React, Lens, Hand) we could use
> something a bit closer to the "enter pause menu" sound, but less grand

The bench is `docs/research/2026-12-16-pane-sounds/bench.html`: four candidates beside the dialog's and the menu's
sounds. The owner on it: "Soft landing, yes to the Hand (desktop version too I'd say, though that might deserve its own
audio design later for flicking through cards etc), play form stays a dialog".

The plan is `docs/plans/2026-12-16-pane-sounds-plan.md`. It changes
`docs/plans/2026-12-14-glass-sounds-design.md`, section 5 ("A dialog"), and the owner's word of 2026-12-15 that the
Lens sound "the same as pressing the 'React' button", which still holds: both change together.

## 0. What is there today

- The React picker is an `Overlay` (`engine/ui/reactions/Picker.tsx`), so it plays `dialog.open` and `dialog.close`
  as every `Overlay` does (`engine/ui/glass/useDialogCues.ts`), after the press's own `picker.open` or `picker.close`.
- The Lens plays the same pairs from the presses that open and close it (`useLensCue`, `engine/ui/cards/Lens.tsx`).
- The Hand's drawer (`engine/ui/frame/Hud.tsx`) plays nothing, on the Phone board's sheet and the Main board's arc
  alike.
- The thunk is the dialog's seat: a 0.16s thump, the latch's two clicks and a struck low D, after 0.26s of air.

## 1. What is decided

1. **A pane is not a dialog.** A dialog asks something and ends in a commit or a refusal; it keeps its seat. A pane
   is a place the player opens to look or to pick: it gets a sound with nothing struck in it. The owner's.
2. **The sound is the bench's Soft landing.** Opening: air rising from 400 to 2000 Hz over 0.34s, and under it a sine
   falling from 110 to 48 Hz over 0.45s that swells in over 60ms and never strikes. Closing: the air falling over
   0.3s and a shorter, quieter sub from 80 to 44 Hz. Both stand in the event band's room (its two delays) at a send
   of 0.55 against the menu's 1. Its opening peaks about 3 dB under the dialog's and 7 dB under the menu's. The
   owner's, over: Small landing (the sub strikes), the dialog's air with the menu's landing, and Soft landing with a
   glint of glass.
3. **Three panes take it: the React picker, the Lens, and the Hand's drawer on both boards.** The owner's. The Hand
   gains a sound where it had none. A card's play form stays a dialog (the owner's: it ends in a commit), and so does
   every other `Overlay`.
4. **Two cues, `pane.open` and `pane.close`,** beside `pane.screen` and `pane.strip`. `pane.open` is in the hand
   voice and `pane.close` in the pane voice, as the dialog's two are, so the stacking rule of the sounds design
   (decision 6) holds unchanged: an arriving pane takes over from the press that caused it, and a leaving pane layers
   under whatever dismissed it (a card picked from the Hand whose play form then opens is the pane leaving under the
   dialog arriving). Neither is captioned: each answers the player's own press. Weighed: a second, smaller table beside
   `GLASS_CUES`, as the fill has, which would spare an amendment (section 3); left, because these are cues of the same
   kind as the dialog's and one list that must agree with itself is one list.
5. **By feel, as a dialog.** Smooth is the bench's. Snappy is the same sound with every time times 0.7 at the same
   pitches. With motion off or reduced only the sub is heard, opening and closing: the air belongs to the movement.
6. **The press's own tap is unchanged.** React and the Lens keep `picker.open` before the pane's opening and
   `picker.close` before its closing, as today. The Hand's drawer sounds `pane.open` and `pane.close` alone, from its
   open state changing, by whatever path (the hand button, Esc, the HUD's key, a card picked), and nothing when a page
   mounts with it already open.
7. **Flicking through the Hand's cards is a design of its own.** The owner's. Nothing here sounds a card coming under
   the pointer or to the sheet's middle.
8. **The files are the set's.** `instances/divided-world/ui/sounds/glass/make.mjs` renders six more files
   (`pane-open-` and `pane-close-`, each `smooth`, `snappy` and `still`), mono, by its own voices, compressor and one
   constant. None is the loudest of the set, so no other file's bytes change. They are on the interface bus at the
   set's level.

## 2. The rules this touches

- **KayfaBB never knows which instance it runs.** The engine holds the two cue names, their voices and which surfaces
  ask for them. The files, the room and the level are Divided World's, through `InstanceUi.glassSounds` and
  `InstanceUi.sounds`. An instance that names nothing for `pane.open` has silent panes; it does not fall back to its
  dialog's sound.
- **A response never proves a private fact.** Nothing is a response: each cue is local to the player whose press
  caused it.
- **No player is ever stuck.** No state is added.
- **The fiction may lie; the log never does.** The sounds say nothing.
- **An accessible path costs what the obstacle costs.** No sound carries anything the screen does not show. Reduced
  motion drops the air with the movement.
- **Weigh a design at the scale of a busy instance.** Six small files, each fetched when first wanted. The Lens warms
  its cues once for a page, not once per post, as today.

## 3. Other people's tests

The interface sounds' pack (`docs/plans/2026-12-14-glass-sounds-acceptance/`) lays
`engine/ui/glass/cues.acceptance.test.ts`, which holds `GLASS_CUES` to its twenty-four names. This plan adds two, so
its build writes that pack's first amendment and its PR waits on the owner ("Built means the plan's tests pass").

## 4. Open

- **The level** of the pane against the dialog and the menu, in the app and on the owner's own speakers: by ear, in
  the build's PR. The bench was built without anyone hearing it first.
- **The Snappy and still renders** were not in the bench. The owner hears them first in the build's Cues story.
- **The tap before the pane.** `picker.open` is cut by the pane's opening within 40ms, as it is by the dialog's today;
  under a sound that swells in, what is left of it may read differently. And the Hand has no tap at all. The owner
  hears both in the build and says whether either changes.
- **The Hand's cards** (decision 7) wait for their own design.
