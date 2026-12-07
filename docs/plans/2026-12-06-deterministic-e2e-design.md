Record, written 2026-12-06.

# Deterministic e2e: an effect says when it is done, chance is seeded, budgets fit the runner

This design was made with the owner in a design session. Each decision below is the owner's answer to a question put
to them. The plan is `docs/plans/2026-12-06-deterministic-e2e-plan.md`.

The subject is the e2e suite's post-effect tests. They should fail only when an effect is wrong, never because a CI
runner is slow or a random draw lands badly. A triage session grouped the open flake issues by cause. It is building
the one-off fixes itself (#1460, #1187, #1448, #1408), and they are not part of this design. This design covers three
causes, plus the CI limit that goes with the third.

Settled before the session began: no global Playwright retries, and no test is skipped, quarantined or loosened past
what its claim means. The forum's target-size floor stays where it is.

## 1. An effect says when it has settled

**The problem.** Tests guess when an effect has stopped moving:

- "two readings 100 ms apart agree" (`e2e/origin-effects.spec.ts`, the shut box in case 33: #1421; the row in case 29:
  #1425);
- "the first canvas is attached";
- "width within 0.01 px".

On a loaded runner a pause in layout passes for a settled box. A few effects already say it themselves, each in its own
way: `data-kb-fold-moving` (`engine/ui/thread/fold.tsx`), `data-kb-ac-drawn` (Autocorrect), the chair group's
`data-rest` (Steel Chair) and `data-kb-slog-rest` (Console Slog). `e2e/settled.ts` already knows one of them by name.

**Decision: one engine contract** (chosen over a signal for each effect, and over tighter time heuristics).

- `EffectProps` gains `settling: (busy: boolean) => void`. The engine binds it to the post and the card, as it binds
  `obscure` and `holdScreen` (`engine/ui/cards/Effects.tsx`, `BoundEffect`). It is stable for that pair, and the engine
  clears it when the effect is gone, so an effect that unmounts while busy leaves nothing stuck.
- A store for each post (`engine/ui/cards/settling.ts`, shaped like `obscure.ts`) holds which cards are busy. While any
  card is busy, the post's **content area**, the bordered box CLAUDE.md's "An effect fills the post, border to border"
  names, carries `data-kb-settling`. That is the thread post's body (`engine/ui/thread/Post.tsx`) and the spun thread's
  ORIGIN box (`engine/ui/spin/Origin.tsx`), and also any other place `PostEffects` draws a post with a content area
  (the front door, a moment). A moment's and a still effect's `settling` work as they do live, because a moment's
  layout settles too.
- **What "busy" means.** Anything that still moves the effect's layout or the words: room the effect is still making
  (Steel Chair's floor), a canvas not yet given its first size, a physics body not yet asleep, an unfold, Autocorrect's
  first draw, a cover not yet in its place. A decoration that loops for as long as it is up (smoke drifting, a ring
  pulsing) says it is not busy once its layout is final. The loop is decoration, not an entrance, as `settled()`
  already treats a Web Animation with infinite iterations.
- **Not covered.** A timed life, like a puff that ends on its own, is not settling. A test of one reads what it needs
  in a single moment (section 1.2).
- The old one-off flags fold into the contract. `data-kb-fold-moving` and `data-kb-ac-drawn` go. The chair's
  `data-rest` stays only where the chair's own CSS reads it, and tests wait on `data-kb-settling`. The fold's own
  perspective style moves to a class or stays as the fold's private attribute. The plan reads its CSS to decide which.
- `e2e/settled.ts` waits for no `[data-kb-settling]` anywhere, beside its existing conditions, and drops its knowledge
  of the fold. Specs that poll geometry until it holds (the cases above, `atRest` in `e2e/steel-chair.spec.ts`) wait
  on the content area's `data-kb-settling` instead.
- **The guard's self-test.** A test-only effect, `LateRoom` (test code under `e2e/`, served only in e2e mode), grows
  its content area 600 ms after it mounts and says busy until then. With the real helper, the test measures the grown
  box. With the helper poisoned to ignore `data-kb-settling`, the same test reads the ungrown height and fails. Each
  effect that adopts the contract gets a unit test: it is busy while its layout moves, not busy once at rest, and its
  mark is cleared on unmount.

**Ways out.** A busy mark is never a state a player can see or be stuck in. Nothing in play reads it, and the engine
clears it when the effect goes. If an effect never says it is done, the tests that wait on it time out. That is a true
failure of the effect, and it names the post.

**The masks.** Whether a post is settling is computed from the post's public plays and the reader's own screen. No
private fact enters it, and nothing is sent.

**Layers.** The contract, the store and the mark are the engine's. Each card's effect calls `settling` from instance
code. The engine names no card.

### 1.1 The hand says a card is armed (#1079)

`armCard` (`e2e/focus.ts`) returns after its click without knowing whether the card armed. It ends by waiting for the
state the hand already shows: the card's `aria-pressed="true"` (`engine/ui/cards/Hand.tsx`), or, where arming closes
the sheet, the post's Play button. Why the click sometimes fails to arm is found first, with a red run under a slowed
animation (CPU throttling). The wait does not paper over the cause. If the press lands while the sheet moves, the hand
should say it is moving (`data-kb-dealing` already does for the deal), and the helper waits on that.

### 1.2 The puff is read in one moment (#1361)

The sweep test reads the swept point and an unswept point of the same puff in one `puffAlphasAt` call. Both are read
from the same canvas, so a puff that ends during the sweep shows as "no canvas" for both, and the run is reported as
inconclusive instead of NaN. The `noclear` poison must still fail: the swept point clears sooner than the unswept one
only when the pointer clears it.

### 1.3 The chair that never sleeps (#1331)

The root cause comes before any fix. `body.ts` steps by a fixed `STEP` from accumulated real time, so a seeded throw
should rest the same way on every runner. If it does not rest under a loaded CPU, something in the time accumulation
(a cap on steps per frame, a dropped remainder) or the floor's room arriving late, which makes the body re-wake, makes
a slow runner's run differ. The red run reproduces it with CPU throttling at a pinned seed. The fix makes the rest
independent of frame timing. Raising the timeout is not a fix.

## 2. One source of chance

**The problem.** Draws on the live path read `Math.random` or `crypto.getRandomValues` directly:

- AdFlock's flock (`instances/divided-world/ui/adflock/Effect.tsx`, which half-uses the context's `random`);
- Steel Chair's and Glitter Bomb's seeds (`freshSeed`, `loadSeed`);
- Tune It Out's stations (`tune-it-out/Cover.tsx`);
- Whoops' drips and suds (`cards/whoops/cursor.ts`, `suds.ts`);
- the reach spread's timing (`engine/ui/player.tsx`, `engine/ui/alerts/useAlertFeed.ts`).

So a test can land on a bad layout (#1428, #1479). The engine's context already has an optional `random`
(`engine/ui/context.tsx`), which the board fixture fixes to `() => 0` (`web/src/App.tsx`, `FIXED_CHANCE`).

**Decision: one engine source** (chosen over patching `Math.random` and `crypto` in each spec's init script, which is
what `e2e/steel-chair.spec.ts` does today).

- `engine/ui/chance.ts` defines `Chance`: `random(): number` (0 up to, never including, 1) and `seed(): number` (a
  uint32). The `Kayfa` context carries `chance: Chance` as a required field, replacing the optional `random`.
- The composition root (`web/src/App.tsx`) gives players a source backed by `crypto.getRandomValues`, falling back to
  `Math.random` only where crypto is absent. That source lives in `chance.ts` and nowhere else.
- In e2e mode (`import.meta.env.MODE === 'e2e'`) the root gives a seeded source built on `seededRng`
  (`engine/ui/shine/seeded.ts`, moved to `engine/ui/chance.ts` or re-exported from it):
  - by default, a fixed seed, so every e2e page is deterministic unless a test asks otherwise;
  - `?seed=<string>` names another seed;
  - `?seeds=1,2,3` lists the uint32 values `seed()` returns in order, before the generator takes over, so the chair
    spec's pinned throws keep their numbers.
  The board fixture's `random: () => 0` becomes a source whose `random()` is 0.
- A storybook or unit test gets a seeded source from `engine/ui/test-world.tsx`.
- Module code that is not a component (`cursor.ts`, `suds.ts`) is handed a `() => number` by its effect, which reads it
  from the context.
- **The guard:** `tools/check-chance.mjs` refuses any `Math.random` or `crypto.getRandomValues` in `engine/ui/**`,
  `instances/*/ui/**` and `instances/*/cards/**` outside `engine/ui/chance.ts`. It does not apply to test files.
  `tools/test-chance.mjs` plants a call in a throwaway tree and watches the check fail. The pair goes into `STEPS`
  (`tools/build.mjs`).

**Players.** A player's screen still gets real chance. The e2e seed exists only in the e2e build.

**The masks.** A draw is the reader's own screen's, computed from nothing about who anyone is. The seed parameters are
read only in e2e mode.

**Layers.** The source and the guard are the engine's. Effects read `chance` from the context.

## 3. Axe judges the forum, and an obstacle on its own terms

**The problem (#1428, #1479).** An AdFlock ad's small close button landed beside post #3's permalink. Axe's
target-size rule then flagged the *permalink*, which the hand-written allowance list `CARD_OBSTACLES` (`e2e/axe.ts`)
does not cover.

**Decision: two passes** (chosen over making ads avoid forum controls, which would change how the card plays, and over
seeding a layout where no ad lands near a link).

An ad crowding a forum link is a game obstacle. CLAUDE.md's "An accessible path costs what the obstacle costs" governs
it, and the forum's standard does not.

- **The marker.** An effect marks the root of anything it draws over the forum that holds controls of its own with
  `data-kb-obstacle`: AdFlock's ads, and the head now listed as `.dw-hwr-head`. The engine documents the marker on
  `EffectProps`. The engine names no card.
- **Pass 1, the forum.** `pageViolations` adds a style that gives every `[data-kb-obstacle]` `visibility: hidden`, so
  the layout stays as it was and axe skips the obstacle. Then it judges the page with every rule. The forum's target
  floor is unchanged.
- **Pass 2, the obstacles.** `obstacleViolations` judges only inside `[data-kb-obstacle]`, at the fixed e2e seed (section
  2), with every rule except target size. Names, labels, roles and keyboard reach hold there. Target size is let go
  because a small close button is the obstacle's cost, which the card's own accessible path answers for.
- `CARD_OBSTACLES` and its selector list go. A spec that passes no allowance gets both passes.
- **The guard's self-test.** A test-only story draws a small control beside a forum link:
  - unmarked, pass 1 fails on it;
  - marked, pass 1 is clean, and pass 2 still fails if the control has no accessible name.

## 4. Time budgets fit the runner they run on

**The problem.** Absolute wall-clock budgets read red on a slow shared runner. Hot Box's tile loop missed 8 ms by
0.1 ms (#1310), and the forged-quotes SQL missed 250 ms by 1 ms (#1383).

**Decision: calibrated, and still blocking** (chosen over a separate non-blocking performance job, which would let a
regression land first, and over taking more samples, which a slow enough runner still fails).

- A **reference workload** is timed on the same runner, interleaved with the measured runs:
  - in the browser, the fixed arithmetic loop that `e2e/shine.spec.ts` already calls `calibrate`;
  - in Postgres, a fixed `generate_series` aggregate.
- Each budget is written as it is today, its **nominal** figure, beside the reference's **nominal** time on the
  machine where the budget was set. The live budget is `nominal × max(1, reference ÷ nominal reference)`. It is never
  tighter than today's figure and grows only as far as the runner is measurably slower.
- **A tripwire.** Past a slowdown of 2.5× the runner is too slow to judge, and the test stops with a `TRIPWIRE:`
  message that says so, not a missed budget (the shape `MIN_LOOP_FRAMES` already uses in `e2e/effect-tiles.spec.ts`).
  2.5 keeps every poison red: the 25 ms poison layer still misses an 8 ms budget scaled to 20 ms.
- One helper for each side holds the formula: `e2e/budget.ts`, and a SQL test function the SQL tests share. Each has a
  unit test, including a poison: a helper that scales the budget without the floor of 1, or without the cap, fails it.
- **Scope:**
  - `e2e/effect-tiles.spec.ts`, `e2e/shine.spec.ts` and `e2e/hot-box.spec.ts`;
  - `supabase/tests/0393-forged-quotes-scale.sql` and `supabase/tests/0393-forged-quotes-clock.sql`;
  - `supabase/tests/e2e/0028-cold-read-budget.ts`;
  - any other wall-clock budget the build's inventory finds.

  Each budget's own poison (a deliberately slow layer or query) must still fail after the change.

## 5. The build job's limit (#1441)

**The problem.** The Build job runs 24 to 25 of its 30 minutes, and a slow runner reached the limit with everything
green (`test:ui` took 1526 s).

**Decision: shard `test:ui`** (chosen over raising the limit, which lets a hang run longer and wears away again as the
suite grows).

- `test:ui` moves into its own sharded job with vitest's `--shard`, as the SQL and e2e suites already run. Each shard
  has a limit that still ends a hang.
- `STEPS` (`tools/build.mjs`) stays the one list. `npm run build` locally still runs the whole of `test:ui`. CI's
  `build:ci` leaves that one step to the sharded job through a flag that `build.mjs` defines. A self-test asserts that
  the flag removes exactly that step and nothing else, and that the shards together run every vitest file exactly once.

## 6. What is open

- How the fold's perspective style is carried once `data-kb-fold-moving` goes, a class or a private attribute, is
  decided in the build after reading `engine/ui/thread/fold.tsx`'s CSS.
- The number of `test:ui` shards is set from the measured times, so each stays under half its job's limit.
