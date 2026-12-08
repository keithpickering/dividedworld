Record, written 2026-12-06.

# Deterministic e2e: plan

The design is `docs/plans/2026-12-06-deterministic-e2e-design.md`; read it whole first. Section numbers below are its.
This plan changes tests and the engine's contracts. It changes no rule of play, no copy a player reads and no
database schema.

**Layers.** Tasks 1, 4 and 5 are the engine's. Tasks 2 and 6 touch both the engine and Divided World's effects.
Everything else is test code, tools or CI. Paths are from the repository root.

**Order.** Chance comes first (Tasks 1 to 3), because the settled tests and the axe passes run at a fixed seed. Then
settling (Tasks 4 to 6), then the three single flakes (Tasks 7 to 9), axe (Task 10), budgets (Task 11) and the build
shards (Task 12). Tasks 11 and 12 depend on nothing before them and may run in parallel with the rest.

**Every flake fix starts red.** A task that fixes a named issue first reproduces its failure: with CPU throttling
(`page.context().newCDPSession(page)` and `Emulation.setCPUThrottlingRate`, rate 4 to 6), at a pinned seed, with
`--repeat-each`. It records the red run in the PR. A fix whose red run could not be made says so, and gives the
closest evidence there is. No test is loosened, skipped or retried.

## Task 1: the engine's chance source

Model: sonnet

Files:
- `engine/ui/chance.ts` (new) and `engine/ui/chance.test.ts` (new);
- `engine/ui/shine/seeded.ts`: its `seededRng` moves to `chance.ts`, and `seeded.ts` re-exports it so its importers
  keep working, or they are updated;
- `engine/ui/context.tsx`: `Kayfa.random?` becomes `Kayfa.chance: Chance`, which is required;
- `engine/ui/test-world.tsx`: a seeded chance by default, and `options.chance` overrides it (replacing
  `options.random`);
- `web/src/App.tsx`: `FIXED_CHANCE` gives way to the e2e source below;
- `web/src/main.tsx` where it builds the root's `Kayfa`;
- every storybook or test that builds a `Kayfa` by hand (find them with `grep -rn "random:" engine web instances`).

Design section 2.

1. Tests first (`chance.test.ts`):
   - `cryptoChance()`'s `seed()` returns the value `crypto.getRandomValues` wrote; stub it to show that.
   - Its `random()` is in [0, 1).
   - `seededChance('x')` gives the same sequence twice, and a different one for `'y'`.
   - `seededChance('x', [7, 9])` gives `seed()` 7, then 9, then the generator's values.
   - `fromAddress(search)`:
     - with no parameter, gives the fixed default seed `'kb-e2e'`;
     - with `?seed=abc`, gives the same sequence as `seededChance('abc')`;
     - with `?seeds=1,2`, lists those values;
     - with a malformed `?seeds=1,x`, throws an error that names the parameter (a test fixture is wrong, and that is
       said loudly).
   - The board fixture (`?fixture=boards`) gives `random()` 0.
   Run them, and see them fail.
2. Write `chance.ts`: `interface Chance { random(): number; seed(): number }`, `cryptoChance()`,
   `seededChance(seed: string, seeds?: readonly number[])`, `zeroChance` and `fromAddress(search: string)`. A header
   comment says this file is the only one in UI code that may read `Math.random` or `crypto.getRandomValues`.
3. Wire the root. In e2e mode (`import.meta.env.MODE === 'e2e'`) it calls `fromAddress(location.search)`, read once at
   load as `FIXED_CHANCE` is now. Otherwise it calls `cryptoChance()`.
4. Change `Vending.tsx`'s `random ?? Math.random` and AdFlock's `given ?? Math.random` to read `chance.random`. Every
   other draw is Task 2's.
5. `npm run typecheck` and `npm run test:ui` pass.

## Task 2: every draw reads the source

Model: sonnet

Files:
- `instances/divided-world/ui/steel-chair/Effect.tsx`: `freshSeed` becomes `chance.seed()`;
- `instances/divided-world/ui/glitter-bomb/Effect.tsx`: `loadSeed` becomes `chance.seed().toString(36)`;
- `instances/divided-world/ui/tune-it-out/Cover.tsx`: the four `Math.random` calls;
- `instances/divided-world/cards/whoops/cursor.ts` and `suds.ts`: the generator becomes a parameter, and their effect
  passes `chance.random`;
- `engine/ui/player.tsx` and `engine/ui/alerts/useAlertFeed.ts`: the reach spread;
- `instances/divided-world/ui/present-for-you/ConfigForm.tsx`;
- each file's existing test.

Design section 2.

1. Tests first. For each file whose tests build its effect or hook: with a seeded chance, two mounts draw the same
   (the same flock, the same seed handed to `body.ts`, the same dealt stations, the same drip positions). Before the
   change, these fail.
2. Make the change. Behavior with `cryptoChance` is the same as before.
3. `grep -rn "Math.random\|getRandomValues" engine/ui instances --include=*.ts --include=*.tsx` lists only
   `engine/ui/chance.ts`, test files and comments that say "never Math.random". Paste the output in the PR.

## Task 3: the guard on chance

Model: sonnet

Files:
- `tools/check-chance.mjs` (new) and `tools/test-chance.mjs` (new);
- `tools/build.mjs` (`STEPS`).

Design section 2. The guard's shape follows `tools/check-engine-boundary.mjs` and `tools/test-engine-boundary.mjs`.

1. `test-chance.mjs` first. It writes a throwaway tree with:
   - a component calling `Math.random()`;
   - a module calling `crypto.getRandomValues(...)`;
   - a `globalThis.crypto.getRandomValues` read under an alias (`const c = globalThis.crypto; c.getRandomValues(...)`,
     the shape `freshSeed` had);
   - an allowed `chance.ts`;
   - a test file that calls `Math.random`;
   - a comment that says "never Math.random".
   It asserts that the check fails, naming exactly the three bad files, and passes once they are removed. Run it, and
   see it fail with no check yet.
2. Write `check-chance.mjs` over `engine/ui/**`, `instances/*/ui/**` and `instances/*/cards/**`. It skips
   `*.test.*`, `*.stories.*` and comments, and refuses `Math.random` and any `getRandomValues` outside
   `engine/ui/chance.ts`. Its message names the file and line, and says to read `useKayfa().chance` instead.
3. Add the pair to `STEPS` as the header of `tools/build.mjs` says. `npm run build:ci` passes on the tree after
   Task 2.

## Task 4: the engine's settling contract

Model: sonnet

Files:
- `engine/ui/cards/settling.ts` (new) and `engine/ui/cards/settling.test.ts` (new): the store for each post;
- `engine/ui/cards/types.ts`: `EffectProps.settling`, documented as the design says, and the `data-kb-obstacle` marker
  documented beside it (Task 10 uses it);
- `engine/ui/cards/Effects.tsx`: `PostEffects` creates the store as it creates `covering`. `BoundEffect`,
  `MomentEffect` and `StillEffect` bind `settling` per card, as `useObscure` binds `obscure`, and clear the card's mark
  on unmount;
- the content areas, each setting `data-kb-settling` on its own bordered element while the store has any card busy:
  - `engine/ui/thread/Post.tsx`, the post's body;
  - `engine/ui/spin/Origin.tsx`, the ORIGIN box's area;
  - `engine/ui/cards/Moment.tsx`;
  - `engine/ui/front-door/FrontDoor.tsx`;
  - `engine/ui/cards/play.tsx`, wherever it draws a post with a content area;
- `engine/ui/cards/Effects.test.tsx`.

Design section 1.

1. Tests first:
   - a store with no card busy has no mark;
   - one card busy marks the area, and two cards busy then one done keep it marked;
   - an effect that unmounts while busy clears its mark;
   - `settling` is stable across renders for the same post and card;
   - in a moment and a still view the mark works as it does live;
   - the mark is on the bordered content area's element, not the words' box (assert by the element's class in
     `Post.tsx` and `Origin.tsx`).
   Run them, and see them fail.
2. Build it. The mark is an attribute set from the store's subscription, so a busy change re-renders no effect.
3. `npm run typecheck` (every effect component now receives the prop) and `npm run test:ui` pass.

## Task 5: the settled helper, and its poisoned self-test

Model: sonnet

Files:
- `e2e/settled.ts`;
- `e2e/late-room.tsx` (new), a test-only effect, and its registration in the e2e build's story table, found through
  `storyFromAddress` in `web/src/main.tsx`. It is served only in e2e mode;
- `e2e/settled.spec.ts` (new).

Design section 1.

1. `LateRoom` says `settling(true)` at mount, grows its content area by 120 px after 600 ms, then says
   `settling(false)`.
2. Tests first (`settled.spec.ts`):
   - after `settled(page)`, the content area's height is the grown height;
   - a poisoned helper (the same function with the `[data-kb-settling]` condition removed, built by a flag `settled`
     takes for the self-test alone) returns before the growth on the same page, and the measured height is the
     ungrown one.
   The second assertion is the red run: write it so it fails with the real helper standing in for the poisoned one,
   and show that in the PR.
3. Add the `[data-kb-settling]` condition to `settled()` and drop its `[data-kb-fold-moving]` condition once Task 6 has
   moved the fold. Add `settledPost(page, locator)`, which waits on one content area alone, for specs that must not
   wait on the whole page (a page with a looping effect elsewhere).

## Task 6: the effects say when they settle, and the specs wait on it

Model: sonnet

Files (each effect, its unit test, and the spec cases that guessed):
- `engine/ui/thread/fold.tsx`: `data-kb-fold-moving` becomes `settling`. Its perspective style moves to a class, or
  stays as the fold's private attribute, after reading its CSS (design section 6). `e2e/fold.spec.ts` is updated to
  match;
- `instances/divided-world/cards/autocorrect/Effect.tsx`: `data-kb-ac-drawn` becomes `settling`, and
  `e2e/autocorrect.spec.ts` with it;
- `instances/divided-world/ui/steel-chair/Effect.tsx`: busy from mount until the floor's room is made and every body
  is asleep. `data-rest` stays only if `steel-chair` CSS reads it. `atRest` in `e2e/steel-chair.spec.ts` waits on the
  content area's `data-kb-settling` and then counts the groups;
- `instances/divided-world/ui/tune-it-out/Cover.tsx`: busy until the cover has taken its place;
- `instances/divided-world/ui/hot-box/Effect.tsx`: busy until its canvas has its first size;
- every other effect whose spec polls a size or position to wait for rest. Find them with `expect.poll` over a box or
  canvas size in `e2e/*.spec.ts`, and list in the PR each one found and what it now waits on;
- `e2e/origin-effects.spec.ts`:
  - case 33 (`curtains-over-chair`): the shut box's height is read after `settledPost` on the ORIGIN box, replacing
    the 100 ms agreement poll (#1421);
  - case 29 (`tune-it-out`): the row is read after `settledPost` (#1425).

Design section 1.

1. For #1421 and #1425, the red run first: under CPU throttling, with the old poll, the case fails. Show it.
2. For each effect, a unit test first: busy while its layout moves, not busy at rest, cleared on unmount. Then the
   change.
3. Each changed spec passes 20 of 20 under CPU throttling (`--repeat-each 20`, throttle rate 4). Paste the counts.
4. `grep -rn "data-kb-fold-moving\|data-kb-ac-drawn" engine instances e2e` finds nothing.

## Task 7: the chair that never sleeps (#1331)

Model: sonnet

Files: `instances/divided-world/ui/steel-chair/body.ts`, `Effect.tsx`, their tests and `e2e/steel-chair.spec.ts`.

Design section 1.3.

1. Reproduce first. Run `extinguisher-in-flight` (`e2e/steel-chair.spec.ts`) at its pinned seed under CPU throttling,
   with the step loop logging the accumulator and the bodies' sleep counters, and find why the body does not sleep.
   Candidates, none yet shown: a cap on steps per frame that drops time, the room arriving late and waking the body,
   or a sleep threshold measured per frame instead of per step.
2. Write a unit test in `body.test.ts` that drives the same seed with frame times like those of the throttled run and
   fails as the e2e run did.
3. Fix the cause so that a seeded throw rests in the same pose on every frame timing. The unit test asserts that:
   the same seed with frames of 16 ms and of 70 ms gives the same rest. Raising a timeout is not a fix.

## Task 8: the hand says it armed (#1079)

Model: sonnet

Files: `e2e/focus.ts` (`armCard`); `engine/ui/cards/Hand.tsx` only if the cause is there; `e2e/a11y.spec.ts:222`'s
case.

Design section 1.1.

1. Red run first: the a11y case at the phone layout, CPU throttling, `--repeat-each 20`. Read the failing page to see
   why the press did not arm: a press during the sheet's opening, or the row's ease.
2. If the hand moves without saying so, it says so (`data-kb-dealing` is the model), with a unit test in
   `Hand.test.tsx`.
3. `armCard` waits, before its last click, on whatever the hand says while it moves, and after it, for the card's
   `aria-pressed="true"` or the post's Play button. It never re-clicks blindly.
4. 20 of 20 under throttling.

## Task 9: the puff is read in one moment (#1361)

Model: inline

Files: `e2e/steel-chair.spec.ts` (`puffAlphasAt` and the sweep case at line 1450).

Design section 1.2.

1. `puffAlphasAt` takes two points and reads both from the same canvas in one `evaluate`. It returns `null` when no
   puff covers them.
2. The sweep case reads the swept point and an unswept control point after the sweep. If either is null, it fails
   with "the puff ended before the sweep could be judged: rerun under less load", which says plainly that the run was
   inconclusive. The claim itself is that the swept point is clearer than the control by the case's margin.
3. The `noclear` poison still fails. Show its red run. A null reading only says the run cannot be judged; it never
   counts as a pass, so the poison cannot pass through it.

## Task 10: axe in two passes (#1428, #1479)

Model: sonnet

Files:
- `e2e/axe.ts`: `pageViolations` hides `[data-kb-obstacle]` with `visibility: hidden`. The new `obstacleViolations`
  judges only the obstacles. `CARD_OBSTACLES` goes;
- `instances/divided-world/ui/adflock/Effect.tsx`: each ad's root gets `data-kb-obstacle`;
- the effect that draws `.dw-hwr-head`: its root gets `data-kb-obstacle`;
- every spec that imports `CARD_OBSTACLES` (`grep -rn CARD_OBSTACLES e2e`), and
  `e2e/season-two-cards.spec.ts`'s AdFlock axe case, which now runs both passes;
- `e2e/axe.spec.ts` (new, or extend the existing self-test for `axe.ts` if there is one), with a test-only story.

Design section 3.

1. Tests first, in the self-test:
   - a story with a 16 px button 4 px beside a forum permalink, unmarked: pass 1 fails on target size;
   - the same story, marked: pass 1 is clean;
   - marked, with no accessible name: pass 2 fails;
   - marked and named: pass 2 is clean.
   Run them, and see them fail.
2. Write it. Pass 2 runs axe with `include: [['[data-kb-obstacle]']]` and target size off.
3. The AdFlock case runs at the e2e default seed and at five more seeds (`?seed=a` to `?seed=e`), and is clean on all
   six. Show it.

## Task 11: calibrated budgets (#1310, #1383)

Model: sonnet

Files:
- `e2e/budget.ts` (new) and `e2e/budget.test.ts` (new);
- `supabase/tests/helpers` or the shared SQL test setup the SQL tests already load (find it from
  `tools/test-sql*.mjs`): a function `test_budget(nominal interval, ref_nominal interval)` that times a fixed
  `generate_series` aggregate and returns the scaled budget, or raises `TRIPWIRE: ...`. Add it as a migration only if
  the test helpers live in migrations; otherwise in the test setup. Follow "Record every schema change as a migration"
  if it is one;
- `e2e/effect-tiles.spec.ts`, `e2e/shine.spec.ts`, `e2e/hot-box.spec.ts`;
- `supabase/tests/0393-forged-quotes-scale.sql`, `supabase/tests/0393-forged-quotes-clock.sql`;
- `supabase/tests/e2e/0028-cold-read-budget.ts`;
- any other wall-clock budget found by `grep -rln "BUDGET\|budget of" e2e supabase/tests`. List them in the PR.

Design section 4.

1. Tests first (`budget.test.ts`, and the SQL function's own test):
   - at a reference equal to the nominal one, the budget is the nominal budget;
   - at half (a faster runner), it is still the nominal budget (the floor);
   - at 2×, it is twice;
   - at 2.6×, it throws `TRIPWIRE`;
   - a poisoned helper with no floor fails the half case, and one with no cap fails the 2.6× case.
2. Measure each budget's nominal reference on an idle machine (`--workers 1`, nothing else running), five runs, the
   median. Write it next to the budget with the date and the machine's description.
3. Each spec times the reference between its measured runs (the median of the references taken in the test) and
   judges against the scaled budget. Each budget's own poison (`PoisonSlow` in effect-tiles, the slow query in 0393)
   still fails. Show it.
4. Under CPU throttling at rate 2, each e2e budget case passes 10 of 10. Paste the scaled budgets it logged.

## Task 12: test:ui in shards (#1441)

Model: sonnet

Files: `tools/build.mjs` and its self-test; `.github/workflows/build.yml`; `package.json` only if a script is needed;
`tools/check-release-workflows.mjs` if it reads the Build job's shape.

Design section 5.

1. Tests first, in `build.mjs`'s self-test (`problems()`):
   - `--without-ui` removes exactly the `npm run test:ui` step and changes nothing else;
   - `--check --without-ui` is that list with the type check prepended.
   Then a test over vitest's `--shard` (`vitest list --shard i/n --json`, or the file list vitest reports) that the
   shards' files, taken together, are the full run's files, each exactly once.
2. In `build.yml`, add a `ui` job with a matrix of shards (`strategy.job-total` is the count, as `web.yml` does), each
   running `npx vitest run --shard ${{ matrix.shard }}/${{ strategy.job-total }}`. The Build job runs
   `npm run build:ci -- --without-ui`. Choose the shard count from the last ten runs' `test:ui` times, so each shard's
   time is under half its limit. Write the reasoning in the workflow comment, as `web.yml` does for e2e.
3. If the release workflow calls Build and needs every job green, check that it sees the `ui` job
   (`tools/check-release-workflows.mjs`).

## Review focus

- A content area that stays marked `data-kb-settling` forever (an effect that says busy and never done) would hang
  every test on that page. Check that each adopting effect reaches `settling(false)` on every path, including a cover
  that shuts while it is busy, reduced motion and a moment.
- Wherever the engine sets `data-kb-settling`, a change to busy should re-render nothing but the attribute; a busy
  instance with many posts on a page should not cost a render per post.
- `chance` becoming required in `Kayfa` touches every composition root and story. Check that no root still falls back
  to `Math.random` by a path the check does not see (a dynamic `globalThis['Math']`, a third-party module).
- The e2e seed parameters must be read only in the e2e build. Check that a production bundle has no
  `fromAddress(location.search)` path, so no player can fix their chance by the address.
- `visibility: hidden` on `[data-kb-obstacle]` must not change layout or focus order in a way that hides a forum
  failure pass 1 should see. Check that an obstacle that pushes forum content aside (not only overlays it) is still
  judged with the push in place.
- A calibrated budget can hide a real regression on a slow runner within the 2.5× cap. Check that each budget's poison
  is still red at the cap.
- The `test:ui` shards must run every file. Check that a newly added test file lands in exactly one shard without any
  list being edited.
