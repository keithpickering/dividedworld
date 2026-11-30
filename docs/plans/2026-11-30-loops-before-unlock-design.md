# A loop asked for before the first gesture waits for it; Tune It Out's hiss follows the drawn static: design

Record, written 2026-11-30. A design session with the owner, in two questions. It changes the mixer's rule for loops in
`engine/ui/audio/mixer.ts` (the header's "Nothing is queued") and Tune It Out's mix in
`docs/plans/2026-11-27-season-two-cards-design.md`, section 4.3 ("Sound"), and
`docs/plans/2026-11-29-tune-it-out-clips-design.md`, section 0. Those records are left as written. Its plan is
`docs/plans/2026-11-30-loops-before-unlock-plan.md`.

The owner's words that started it: "it seems the static sound is not playing anymore when tuned between stations",
then "we should mix some white noise audio in according to the visible static".

## 0. Where it starts

- The mixer has no audio context until the page's first gesture unlocks it (`unlock()`, `open()`). Before that,
  `ready(slot)` returns null, so `mixer.loop` resolves null, and the handle `useSound().loop` gave back stays silent for
  good. The header says so on purpose: "Nothing is queued: a call before `unlock()` … is skipped". That is right for a
  one-shot, which would be wrong to play late, but wrong for a loop, which is a state that should hold for as long as its
  owner keeps it.
- A media element (`mixer.element`) already works before the unlock: its handle keeps the latest gain, and the
  element is attached at the unlock (`unattached`).
- Tune It Out asks for its hiss once, when the post starts to show (`showing` in `Cover.tsx`). A reader who scrolls to
  the post and then turns a dial asks for the hiss before the unlock, so it never plays. Whether it plays turns on which
  comes first, the view or the gesture. Probes in a browser saw both outcomes with the same code. It is not new with the
  channel roll (#1370), and main has it.
- The hiss is mixed at `share in view × sig.snow`, and a channel's sound at `share in view × (1 − sig.snow) × (1 − 0.6 ×
  roll)`. The snow that is drawn is `snowShown`: `0.08 + 1.02 × snow` capped at 1, full during a slip's surge, and 0
  once the set is past tuning. So the hiss does not surge with a slip, and it falls to nothing while a faint snow is
  still drawn.

## 1. A loop asked for before the unlock waits for it

**Decided** (the owner chose the recommendation: fix it in the engine).

- **`mixer.loop` waits for the unlock** when its bus is on and the mixer is still locked, then makes the loop as it
  would have, unless the caller's `cancelled()` is true by then. `useSound().loop` needs no change: its handle already
  keeps the latest gain until the mixer answers, applies it then, and makes nothing for a handle stopped meanwhile.
- **A one-shot is still dropped** before the unlock (`play`), as today: a sound that marks a moment is never played late.
- **A bus that is off** still answers null at once, as today, so a game loop stays captioned by its gain (the
  captions-with-sound-off path). A bus turned off while a loop waits answers null at the unlock (`ready` reads the bus).
- **What waits is bounded by what is live.** The waiting loops are held in one set until the unlock empties it. Each
  new request before the unlock first drops the waiters whose `cancelled()` is now true, so a reader who scrolls past
  many posts without a gesture holds only the loops still wanted, which are the sets near the view.
- **Weighed:** an "unlocked" signal from the engine that each card re-asks on. It is smaller in the engine, but every
  later card with a loop would have to remember it, and the hiss bug is exactly a card that did not.

## 2. Tune It Out's hiss follows the drawn static

**Decided** (the owner chose the recommendation: the drawn static).

- **The hiss is the visible snow:** `share in view × snowShown`. It surges to full with a slip, keeps the faint floor
  while the picture is clear, and is silent once the lock is past (the set stops the hiss there already).
- **A channel's sound is mixed against the same value:** `share in view × (1 − snowShown) × (1 − 0.6 × roll)`, so a
  surge drowns the channel under the noise, as a set losing its signal does. It applies to a drawn channel's loop and a
  clip's element alike, as now.
- **One value feeds the picture and both gains,** worked out once in the render, so the sound cannot drift from what is
  drawn.
- **Weighed:** the drawn static with no floor (silence while a faint snow is drawn); the computed snow as now (no surge).

## 3. What this does not change

- **Ways out, the masks, the layers.** No state is added. Nothing is sent: the mixer and the set are the reader's own
  browser. Section 1 is the engine's and names no card. Section 2 is the instance's.
- **The accessible path.** The hiss's caption follows its gain as before ("[static hiss]" above `HELD_FROM`), so a
  reader with sound off reads the noise as one with sound on hears it.
- **Scale.** Waiting loops are bounded by the live ones (section 1). The set adds no work at a frame.

## 4. Open

Nothing.
