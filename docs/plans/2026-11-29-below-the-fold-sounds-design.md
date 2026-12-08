Record, written 2026-11-29.

# Below the Fold sounds and the slam's jolt: design

Decided with the owner in a design session on 2026-11-29. The plan is `docs/plans/2026-11-29-below-the-fold-sounds-plan.md`.
It adds sound and a page jolt to Below the Fold as it is drawn today (`docs/plans/2026-11-13-fold-the-row-design.md`); the
card's rules, price, rarity and look are unchanged. The owner's takes, the cuts and the tuning bench are in
`docs/research/2026-11-29-below-the-fold-sounds/`.

## Why

The owner supplied two ElevenLabs takes of a heavy metal door: one swinging open, one creaking shut and ending in a slam.
The row's fold already moves like a door on a hinge: it swings open in 560 ms and swings shut in 380 ms on an ease-in that
accelerates into the stop (`engine/ui/thread/fold.tsx`, `useFoldMotion`). The slam in the close take starts about 420 ms
in, so it lands as the row shuts. The owner asked for the page to shake on the slam as well.

## What was decided

1. **Three sounds, all from the owner's two takes.**
   - **Open:** the swing take, cut at its start (180 ms of near-silence removed, with a 10 ms fade-in), the way It's
     Curtains' whoosh was cut (`docs/research/2026-11-23-its-curtains/README.md`). Played on every press that opens
     the fold.
   - **Close:** the close take whole: the creak, then the slam about 420 ms in. Played at the press that shuts a row
     that animates, so its slam lands as the row shuts.
   - **Slam:** the close take cut at the slam (from 410 ms, with an 8 ms fade-in). Played at the press that shuts a
     fold that does not animate: the in-words bar (the ORIGIN box, a moment, History) and the row when the feel is Off
     or the browser cannot animate. The slam then lands on the press, where the full take would slam 0.4 s late.
     *Weighed:* the same full take everywhere (simpler, but the slam would come late after an instant close); sound
     on the row only (leaves the ORIGIN box, moments and History silent). The owner chose the slam-only cut.
2. **Loudness is the game's.** Each file gets a `sounds.json` entry measured by `tools/measure-sounds.mjs`, and
   `gainOf` brings it to −18 LUFS with its peak at most −1 dBFS like every other sound. Measured on the cuts: open
   −18.1 LUFS (peak −9.4), close −31.2 (peak −16.5, so about +13 dB), slam −30.4 (peak −16.4). No `level` is set on
   top: the owner heard them at the game's gain beside Steel Chair's hit and It's Curtains' ta-da on the bench and
   approved the defaults.
3. **Captions,** in the card's alignment's ink (`var(--kb-salty)`): open "A heavy metal door creaks open"; close and
   slam "A heavy metal door slams shut". *Weighed:* shorter ("A door slams") and onomatopoeia ("SLAM!").
4. **A reopen silences a slam still to come.** The three play in one group with one voice (`voices: 1`), so a press
   that reopens the row before its slam fades the close take out (the mixer fades the oldest voice to make room,
   `engine/ui/audio/sound.ts`) and the slam is never heard over a door swinging open. A second close fades out a
   swing still sounding.
5. **The page jolts on the slam.** The board shakes: the banner, the nav, the page's main column and the footer. The
   glass does not: the HUD, the Lens, the captions, popovers, the vignette and every other fixed or portaled piece of
   the game's interface hold still. The owner: "Whole Page but let's leave the Glass (HUD, Lens etc) out of it."
   *Weighed:* the post alone (contained, but not a screen shake); the thread column without the banner and footer.
   - **The look** is the bench's defaults, approved by the owner: a vertical jolt of 5 px with a quarter of that
     sideways, four bounces decaying to rest, 260 ms in all, linear between keyframes.
   - **When:** 410 ms after the press on an animated row (the close take's slam), at the press on an instant one.
   - **Reduced motion:** no jolt where the feel is Off (the reader's setting, or the device's under Follow my device;
     `currentFeel`, `engine/ui/glass/motion.ts`), and no jolt where the browser cannot animate. The sound still plays.
   - **Nothing is left at rest.** A transform on an ancestor makes it the containing block of every fixed element
     inside it, so the jolt runs as Web Animations with no fill and removes nothing it did not add. A second jolt
     cancels the first and starts again.
   - **A reopen before the slam cancels its jolt,** as it silences its sound.
6. **The jolt is the engine's.** `jolt()` in a new `engine/ui/frame/jolt.ts` shakes the parts the frame marks
   `data-kb-jolt`; the frame marks its banner, nav, main and footer. It takes no arguments: the look is the engine's,
   so a card can ask for a jolt but cannot choose one that shakes the page further. An instance's effect imports it as it
   imports `useSound`. The engine names no card.
7. **The row tells the card whether it will move.** `EffectProps.fold` gains `moves`: true when a change of `open`
   runs the row's motion (the feel is not Off and the browser can animate). The effect reads it at the press to choose
   the close take or the slam, and when to jolt. Without `fold` (the in-words bar) the close is always instant.
8. **The new-posts bar leaves the board.** `.kb-new-bar` is fixed above the HUD but drawn inside the thread, so a jolt
   of the main column would pull it to the column's box for 260 ms. It is glass in all but its mount, so it is drawn
   through a portal outside the jolted parts. An end-to-end test holds that no fixed element is inside a jolted part
   while a jolt runs, so a later one cannot slip back in unnoticed.
9. **Every press, everywhere.** The thread's row, the ORIGIN box, a moment (which "runs as it runs on a live post, taking
   input, moving and sounding", `engine/ui/cards/Moment.tsx`) and History each play the sounds and jolt the page on a
   press. A fold's first drawing, a play landing, and an admin's ending of the fold make no sound and no jolt: only a
   reader's press does.

## Rules held

- **The masks.** The sounds and the jolt follow one reader's own press on their own screen; nothing is saved, sent,
  broadcast or counted, and nothing reads who wrote the post or who played the card.
- **No player is ever stuck.** The jolt ends by itself in 260 ms; the sounds end by themselves in under 1.5 s. Neither
  is a state a post or a reader is left in.
- **An accessible path costs what the obstacle costs.** The jolt and the sounds are flavor, not an obstacle: the fold's
  press, its way out, is unchanged. Under reduced motion the jolt is dropped and the sound plays; every sound is
  captioned.
- **The layers.** The engine gains `jolt()`, the frame's marks, `fold.moves` and the new-posts bar's portal; Divided
  World gains the files, their slots and the effect's playing. The engine names no card or instance.

## Open

Nothing.
