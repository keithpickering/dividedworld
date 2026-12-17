Record, written 2026-12-17.

# When a story is settled: design

Issue #1834: `web/a11y.test.tsx > stories > Boards/26 Origin effects / HeadsWillRoll` fails some of the time with
`expected 0 to be greater than or equal to 100` from `settled()` (`web/a11y-stories.tsx`). It failed CI `ui (1/3)` on
PRs that changed nothing near it (#1830, #1832, `claude/sharp-faraday-62m6v5`). The plan is
`docs/plans/2026-12-17-sweep-settle-plan.md`.

## 1. The root cause

Reproduced on main (5ea587cb): `npx vitest run web/a11y.test.tsx -t "Origin effects / HeadsWillRoll"` failed 2 of 4
runs. The story's markup was sampled every 10 ms for 9 s and the sweep's own check was replayed with a log at every
call. The test has two outcomes, and both are wrong.

**When it fails.** Heads Will Roll's effect (`instances/divided-world/ui/heads-will-roll/Effect.tsx`) runs one orbit
step on every animation frame while the post is in view, uncovered and not still, and each step writes each head's
inline `transform` (and the emoji's `rotate`). Under jsdom both gates are open, and neither by the game's design:

- jsdom has no `IntersectionObserver`, and `watchInView` (`engine/ui/shine/inView.ts`) counts a post as in view where
  there is none, so the frames start;
- jsdom lays nothing out, so the content area measures 0 by 0. The orbit still steps in that box: the heads' transforms
  creep by a thousandth of a pixel a frame (`translate(-9.199…px, -9.025…px) scale(0.7233…)`, then `-9.200…`), which
  changes the markup on every frame and shows nothing.

The orbit never rests by design, so once the heads mount the story's `innerHTML` changes about every 12 to 25 ms for as
long as it is up (191 changes in 4 s, 495 in 9 s). The check needs 100 ms with no change, so it times out after 5 s.

**When it passes.** The sweep's check asks for nothing loading (`[aria-busy="true"]`), enough text, and 100 ms with no
change. It does not ask whether a post's card is still loading its code. The story spins a thread and opens it; Heads
Will Roll's effect is a lazy chunk, and while it loads the engine draws `Loading` (`engine/ui/cards/Loading.tsx`) and
the page holds still. When that load leaves 100 ms with no change, the check passes there: the log at the passing call
read `data-kb-settling` on the box, no `.dw-hwr` and no heads. Then axe reads a page with no heads on it. So a run that
passes has checked nothing about the effect the story exists to show, and whether it passes depends on how long a chunk
takes to load on the machine.

The issue's hypothesis (the effect keeps animating) is the failing half. The passing half is the settle check reading a
page before its card has loaded.

**What changed.** The story is from 2026-12-11 (13c902f1). The gravity orbit (2026-12-13, 5e9d3273 and the commits
after it) made the heads move on every frame for as long as they are up. The card's own stories hit the same thing that
day and were patched story by story: `HeadsWillRoll.board.stories.tsx` passes `still` where there is no
`IntersectionObserver` (ee2fe74e, "at rest where there is no IntersectionObserver, so the a11y sweep sees a settled
page"). The ORIGIN story renders the real thread, so it could not be patched that way. 07411140 (2026-12-16) touched
only the card stories' deck and is not part of the cause.

## 2. The same pattern elsewhere

Every story was rendered and watched for 1.5 s after a 2 s wait, eight parts at once. Then each one that changed was
run alone for 9 s:

- **Heads Will Roll** (the ORIGIN story, and the card's own stories behind their `atRest` patch) is the only story that
  changes on every frame.
- **Toolbar / Opening** changes every 120 ms for about 20 s: the loading meter creeps toward 90 by
  `90 - (90 - p) * 0.82` and writes its width each tick (`engine/ui/frame/meter.ts`). The story is a load that never
  answers, so the meter is mid-load by design. It passes reliably because 120 ms is longer than the 100 ms window: both
  constants would have to change for it to fail. That is not this issue, and nothing here changes it.
- **You Were Saying** typing stories stop changing within 5 s, and the many 1-or-2 changes in the loaded run were
  ordinary loads that settle by about 0.6 s when run alone.

The pattern this design covers is wider than one story in two ways. First, **an effect that steps frames in a content
area with no area.** Heads Will Roll is the one effect that does, and its card stories carry the per-story patch for
it. Second, **a settle that reads a page before its cards have loaded.** Every story with a lazy card is exposed to
this, and it shows up as a pass, never as a failure, so nothing has reported it.

## 3. What was decided

### 3.1 The orbit steps only in a box with area (the effect)

Heads Will Roll steps its orbit, and lets its stars drift, only while its content area has area (width and height above
0), as well as in view, uncovered and not calm. A box with no area shows nothing, so a frame there is cost with
nothing to show. This is the same kind of rule as "nothing steps while the post is off screen" in the effect's header,
which gets a line for it. A box that gains area (the `ResizeObserver` the effect already holds fires) starts the
frames, and one that loses it stops them. While the frames are stopped the heads stand where the last `place()` put
them, as they do off screen. Reduced motion and History's still are unchanged: under reduced motion the set-down timer
still runs, since a set-down is a cut, not a frame.

In a browser, a content area with no area is a hidden place or a not-yet-laid-out one, and the change costs a reader
nothing. In jsdom every box has no area, so the heads rest and the sweep reads their live markup (buttons, labels, the
status line) as it stands. The e2e spec that holds the moving post in a browser (`e2e/season-two-cards.spec.ts`) is
unchanged.

The card's own stories then need no patch: `atRest` goes, and they render the live effect (not History's still) in
jsdom as in a browser.

*Weighed:*
- **Count no `IntersectionObserver` as out of view, in `watchInView` or by a stub in the sweep.** Rejected. That
  fallback is shared by the Fab loop, the bands and the landing (`engine/ui/shine/`), and a dozen other modules have
  their own no-observer path, each with its own meaning (Tune It Out treats it as near, the thread treats it as at the
  bottom). Changing it changes what many stories show, to fix one effect's cost.
- **Patch the ORIGIN story too (render it still or reduced).** Rejected. It is the per-story patch the card stories
  already carry. It would also hide the live markup from the sweep, and the ORIGIN story renders the engine's real
  thread, which has no knob for it.
- **Bring the heads to rest after a while.** Rejected. The orbit never resting is the card's design (the bench, design
  sections 5 to 8), and this is a question of cost, not of play.

### 3.2 A content area says when a card's code is still loading (the engine)

The engine already marks a content area `data-kb-settling` while any card on the post is busy, and a lazy card is busy
from the commit that draws its `Loading` fallback until a frame after its real effect replaces it. That mark also covers
an effect's own motion in a laid-out page: Hot Box is busy until its canvas has a first size, Steel Chair until its
bodies sleep, the fold while it unfolds. jsdom lays nothing out, so some of those never end there. Waiting on
`data-kb-settling` in the sweep was tried: more than twenty stories then never settle (Hot Box's own, every board that
draws a Hot Box, Tune It Out in the ORIGIN box, the Hype stage), each with the mark still on its content area after 5 s.

So the store says the narrower fact apart. A busy key that begins with `load:` (the prefix `Loading`'s ids already
carry, in `engine/ui/cards/Effects.tsx` and `engine/ui/thread/cover.tsx`) is a card whose code is still loading.
`Settling.loading()` says whether any is busy, and the content area carries `data-kb-loading` while any store marking
it is loading, beside `data-kb-settling`. Nothing in play reads it, as nothing reads the settling mark.

*Weighed:*
- **Wait on `data-kb-settling` and make Hot Box say it is done in a box with no area.** Rejected. Hot Box waits on an
  empty box on purpose ("a box not laid out yet, or hidden, gets it from the layer's observer"), the e2e specs read
  that wait (`e2e/origin-effects.spec.ts`), and in a browser an empty box is often just not laid out yet. Changing a
  card's behavior in a browser to suit a page with no layout is the wrong way round.
- **Load every card's chunk before the sweep renders.** Rejected. `React.lazy` suspends once on its first render even
  when the module is cached, so a lull still opens, only shorter, and reaching each card's lazy component means reading
  React's internals.

### 3.3 The sweep's settle (`web/a11y-stories.tsx`)

`settled()` keeps every condition it has and adds two:

- **no `[data-kb-loading]`** in the container: every card the page draws has its code and has drawn its effect;
- **the quiet window spans at least 3 animation frames** as well as 100 ms. A page that changes on every frame then
  never settles, however the machine stalls. Under a stall, the 100 ms can pass between two frames with no frame run,
  which is how a stalled machine could pass a mover today: a story that writes its markup every frame, on a thread
  stalled 150 ms every 300 ms, passes main's check 6 runs of 6 and fails the new one 6 of 6. On an idle machine 3
  frames take about 50 ms, inside the 100 ms already waited, so the sweep takes no longer.

So a story that never holds still now fails on every run, in the PR that adds it, instead of some of the time on PRs
that did not touch it. Nothing in the check is loosened. It does not wait on `data-kb-settling`, for the reason in
3.2, and the plan holds that with a `[holds]` case.

## 4. What it does not change

No Act, payload, Realtime event, response or timing another player sees: the masks are untouched. No state a player
can be put in. Reduced motion behaves as the card designs it. The e2e `settled()` (`e2e/settled.ts`) is unchanged. It
still waits on `data-kb-settling`, which a laid-out page clears.

## 5. Open

Nothing waits on the owner. The answer did not turn on game design: a box with no area shows nothing whatever the
heads do there.
