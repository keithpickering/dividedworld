# How many of our tests are useful

Surveyed 2026-12-13 at main `4fcbc592`: every test file in the repository, and the first fourteen of a random draw of them
under mutation. This is a record, left as written.

The question came from a remark in another session: nobody could tell from counts how many tests guard behavior that
no longer exists, and every test that imports a file makes each mutant of that file more expensive, so a test that
detects nothing still costs something on every PR that touches its subject.

"Useful" is not one thing, so the study asks four questions, cheapest first.

| Question | Measure | Answer |
| --- | --- | --- |
| Does the test run at all? | Matched by a runner, a build step or a workflow | 1 file of about 950 runs by hand only |
| Is its subject shipped? | Reached by the web build, an edge function or a tool | Yes for every file |
| Does it guard behavior that still exists? | Exports used only by tests; negative assertions on text gone from the product | 4 orphaned exports, 1 test of a twin, 36 tombstone assertions |
| Does it detect anything another test does not? | Per-case mutant kills with Stryker's bail off | 95% of cases detect something; 34% detect something no other case does; 40% are needed to keep every detection |

The suite is not carrying dead weight in the ordinary sense: almost nothing tests dead code, and almost every case
fails when its subject is broken. What it carries is overlap. About three in five cases detect nothing that some other
case does not also detect, and most of a subject's importers never detect a change to it.

## The suite

19,242 test cases (`it(` and `test(`; parameterized cases count once) in 1,020 tracked files, plus 365 SQL test files:

| Runner | Files |
| --- | --- |
| `node --test` (`npm run test:engine` and the database suites) | 330 |
| Vitest (`npm run test:ui`) | 431 |
| Playwright (`npm run test:e2e`) | 130 |
| Build steps (`tools/test-*.mjs`) | 62 |
| Acceptance packs under `docs/plans/` (their laid copies are what run) | 53 |
| Fixtures the guards' self-tests read | 13 |

Three cases are `test.skip`.

## 1. Tests that never run

`scripts/orphans.mjs` matched each file against every runner's globs, `tools/build.mjs`'s `STEPS` and the workflows.
`tools/hype/*.test.mjs` run through `tools/test-hype.mjs`'s glob, and the fixtures are inputs, not tests. One file runs
nowhere automatically: `tools/make-haze-motion.test.mjs`, whose header says to run it by hand with `node --test`. It
tests the haze loop's encoder, which needs a browser the build does not have.

## 2. Tests of dead code

`scripts/reach-web.mjs` collected every module the production Vite build of `web/` takes in, `scripts/reach-esb.mjs`
every module the edge functions and the tools reach, and `scripts/dead.mjs` classed each test by its direct subjects.
707 test files have a subject the web app or a function ships, 84 have a subject only a tool uses, and 132 import no
product module (Playwright specs drive the running app; a few read stylesheets). The other 36 import nothing shipped.
Read one by one, every one of those subjects is in use: a test harness (`test-world.tsx`, `fake.ts`), a build plugin
(`splash/markup.ts`, used by `tools/splash.mjs`), an asset bake (`haze-classes.ts`), a guard that reads the code
(`voice.ts`), the email templates `supabase/templates/` commits (`_shared/mail/auth.ts`), or the TypeScript twin of
SQL the in-memory backend uses (`engine/rules/names.ts`, beside `0011_names.sql`). No test file guards a dead module.

## 3. Tests of behavior that no longer exists

A live module can still carry dead behavior, so `scripts/testonly.mjs` looked one level down: exported values that no
non-test file names (comments stripped), not even inside their own module. Of 929 product modules, 84 exports qualify.
5 are used by nothing at all (`isRoleName`, `recentNotes`, `TOP_ACTS`, `tradingAt`, `installForecast`), and 79 are
used only by tests (`data/test-only-exports.txt`). Most of the 79 are what they should be: test seams (`resetSound`,
`forgetWalk`, `__stopConfetti`), fixtures, statistical samplers, problem finders that tests call, and TypeScript
models of what SQL does (`applyCap`). The rest are these:

**Orphaned: the caller went, the tests stayed.** The full history (`git log -S`) shows each lost its last product
caller in a named commit:

| Export | Lost its caller | Cases that still guard it |
| --- | --- | --- |
| `useInView` (`engine/ui/shine/inView.ts`) | 2f414896d, 2026-11-06, "Feelin' Fab on the foil" | 9, all of `inView.test.tsx`; `watchInView` beside it is live |
| `dentsOverlap` (`instances/divided-world/ui/steel-chair/dent.ts`) | 479b395df, 2026-11-16; its own comment says "The effect no longer uses it to decide anything" | 3, the `dentsOverlap` describe in `dent.test.ts` |
| `primeSpun` (`engine/ui/spin/spun.ts`) | 30c9a2f5b, 2026-11-14, "The ORIGIN box draws from the page: no reads of its own" | 1 in `spun.test.tsx`, and 1 more that calls it to set up a test of `useSpunInto` |
| `utcDate` (`engine/ui/cards/marks.ts`) | 9fda5d772, 2026-11-06, "the Lens's words" | none: `marks.test.ts` wraps it in a helper, `day`, that no case calls |

**A test of a twin.** `boardLayout` in `engine/ui/glass/board.ts` is tested by 5 cases in `board.test.tsx`, and nothing
ships it: `engine/ui/glass/useBoard.ts` writes the same rule again inline in its `read` (lines 43-49), reading
`FOLD_FROM_TEXT_SIZE` and `MAIN_BOARD_WIDTH` itself. A change to the shipped copy fails none of those cases. This is the
worst kind found, because the test is green and reads as if it guards the board's layout.

**Written, never wired.** `beefCoach`, the BEEF COACH persona drafted for the owner on 2026-11-24 (018f8b4be), is
tested in `system.test.ts` and absent from the roster in `instances/divided-world/system/index.ts`. That may be
deliberate.

**Tombstones.** `scripts/ghosts.mjs` read 2,019 negative assertions on a literal (`not.toContain`, `doesNotMatch`,
`queryByText(...)` expected absent and the like). 66 assert the absence of text that no product file holds and that
the test file holds nowhere else. 30 of those are compositions of the test's own fixture values (`"Pipewrench Test
Cores"`, `"+0.85 past the cap"`) and can fail. The other 36 are tombstones: text the product once held, deleted in a
commit the history names, and held deleted since. Seven are the Strategy Guide's copy cut on 2026-11-28 (c882a2fc2), in
`instances/divided-world/ui/index.test.tsx`; another is "Loading the origin" in `Thread.test.tsx`, removed with
`primeSpun`'s caller. A tombstone fails only if someone types the old words back in (`data/negative-literals.tsv`
lists all 66, each tombstone with the commit that removed its text). They cost almost nothing to run, since they sit
inside files that run anyway.

## 4. Tests that detect nothing another test does not

The decisive measure is mutation: change the subject one operator at a time and see which cases fail. A case that
fails for some change no other case notices holds a unique kill. A case whose every kill another case also makes could
be removed without losing detection, though not every such case at once.

**Method.** `scripts/sample.mjs` drew test files from the 723 eligible ones (unit tests under `engine/`, `instances/`,
`supabase/functions/` and `web/src/`) in an order fixed by a SHA-256 of each path, so the draw can be repeated. For
each file, the subjects mutated are its direct product imports, less type-only modules, test harnesses and hubs (a
module more than 20 test files import directly), plus the file's namesake (`off-day.test.ts` reaches `off-day.ts` only
through the card registry). The tests run are every test file that imports one of those subjects directly, which is
`tools/check-mutants.mjs`'s own rule. `scripts/drive.mjs` ran Vitest's half through Stryker with per-test coverage and
`disableBail`, so each mutant lists every case that kills it. It ran the `node --test` half by taking Stryker's
instrumented sandbox from a dry run and running every mutant through every file with a reporter that names each
failing case (`scripts/reporter.mjs`). `scripts/analyze.mjs` computes the numbers.

Each Stryker run had 30 minutes. Static mutants (module-level code) were left out of the Vitest half, because the first
large item spent 60% of its time on the 8% of its mutants that were static. The study stopped after about three hours
of running, with 14 of the drawn files reached: 11 measured, 2 over the cap (`cheap-shot/ui.test.tsx`, whose subjects
hold 5,299 mutants, and `whodunnit/Effect.test.tsx`, stopped at 56 minutes before static mutants were left out), and 1
that never got a mutation run (`credits.test.tsx`, which failed on `import.meta.glob` until
the driver dropped those lines, and was not reached again). One more, `gift-live.test.tsx`, was passed over at the draw
because each of its subjects is a hub. The draw order makes the 11 a random sample of the eligible files with small
subjects, not of all files. A file whose subjects are big or shared is likelier to be missing.

**Results.** 3,038 mutants, 74% detected by some case. The 11 sampled files hold 243 cases of their own:

| | Sampled files' own cases | Every case in the runs |
| --- | --- | --- |
| Cases | 243 | 3,113 |
| Kill at least one mutant | 231 (95%) | 1,017 (33%) |
| Hold a unique kill | 83 (34%) | 133 (4%) |
| In a smallest set that keeps every kill (greedy) | 97 (40%) | 184 (6%) |

The left column is the measure of a test: nearly every case catches something, and three in five catch nothing another
case misses. The right column is the measure of the mutation check's cost. A run's other cases are mostly there for
other subjects and import this one in passing, so their low numbers say nothing against them. But under
`check-mutants.mjs`'s rule every one of them runs against this subject's mutants: 53 test files ran in the 11 runs, 34
held no unique kill on the subject, and 7 killed nothing at all. In run 2, for example, 12 files with 531 cases imported
`discipline.ts` and `format.ts`, and 8 cases kept every kill. In run 6, `instances/divided-world/ui/index.test.tsx`'s
202 cases ran against every mutant of `off-day.ts` and killed none. On Vitest, Stryker's per-test coverage runs only
the cases that reach a mutant, but a case that reaches it and cannot fail still runs. On `node --test`, coverage is
off, so every importer runs whole for every mutant.

Per sampled file (own cases; kill, unique, needed for the cover):

| Sampled file | Mutants, detected | Cases | Kill | Unique | Cover |
| --- | --- | --- | --- | --- | --- |
| `instances/divided-world/ui/kick-me/sheets.test.ts` | 504, 39% | 18 | 18 | 12 | 13 |
| `engine/ui/cards/discipline.test.ts` | 135, 75% | 4 | 4 | 3 | 3 |
| `instances/divided-world/cards/you-were-saying/Effect.test.tsx` | 777, 79% | 87 | 82 | 32 | 37 |
| `engine/ui/frame/splash/remember.test.tsx` | 167, 77% | 11 | 10 | 3 | 4 |
| `instances/divided-world/cards/off-day.test.ts` | 34, 79% | 1 | 1 | 1 | 1 |
| `engine/ui/frame/meter.test.tsx` | 449, 76% | 25 | 20 | 5 | 6 |
| `supabase/functions/_shared/settings.test.ts` | 28, 79% | 6 | 6 | 1 | 3 |
| `engine/ui/glass/BanStamp.test.tsx` | 97, 73% | 14 | 14 | 6 | 8 |
| `engine/ui/glass/field.test.tsx` | 260, 80% | 25 | 25 | 11 | 12 |
| `engine/ui/glass/border-contrast.acceptance.test.tsx` | 198, 95% | 28 | 28 | 0 | 0 |
| `engine/rules/surface.test.ts` | 389, 86% | 24 | 23 | 9 | 10 |

Three things the sample showed along the way:

- **An acceptance pack duplicates its build's tests.** Each of `border-contrast.acceptance.test.tsx`'s 28 cases kills
  mutants, and the builder's own `border-contrast.test.tsx` kills every one of them too. That is the rule working as
  written ("Built means the plan's tests pass": the acceptance tests and the builder's own are written apart), and
  it means a laid pack's cost on the mutation check is paid twice.
- **A test can import its subject and never run it.** `kick-me/Effect.test.tsx` imports `sheets.ts` and replaces it
  with `vi.mock`, so none of its 31 cases can fail when `sheets.ts` changes. `check-mutants.mjs` already leaves such
  a test out (`standsIn`).
- **A wall-clock bound cannot be mutation-tested.** `surface.test.ts`'s "the worst draw … is cheap" fails under
  instrumentation, so the driver set it aside, and any mutation run that includes it must too.

**How far to trust the numbers.** Eleven files of 723, and each file's cases share a subject, so the sample is smaller
than 243 cases suggests. The per-file shares of cases with a unique kill run from 0% to 100%. Take "about a third
unique, about two in five needed" as a rough estimate, not as a figure to two places. The cover is a greedy one, so
the smallest real cover may be a little smaller. Kills are counted only against direct subjects, so a case that guards
a module it reaches through another counts here as killing nothing. And mutation measures detection only: a case can
earn its place as the spec's own words even where another case catches the same change.

## What this suggests

These are suggestions for the owner, not decisions; nothing here has been changed.

1. **The test of a twin is a bug in the test, not just waste.** Having `useBoard.ts` call `boardLayout` (or
   testing what `useBoard.ts` ships) makes `board.test.tsx`'s 5 layout cases guard the board again.
2. **The four orphans' tests can go with the exports**, or the exports can go back to work: `useInView`'s 9 cases,
   `dentsOverlap`'s 3, `primeSpun`'s 1, and `utcDate`'s unused helper. Thirteen cases of 19,242 is not where the cost is; it is the
   evidence that nothing notices when a caller goes. A guard could: an exported value no product file names fails the
   build unless it is marked as a test seam. `scripts/testonly.mjs` is a start on its check.
3. **The mutation check's cost is in its choice of tests, not in the suite's size.** Most of a subject's direct
   importers detect nothing in it that a few of its own cases do not. Two ways to pay for fewer: run the node half with
   per-test coverage, as the Vitest half does, so a mutant runs only the cases that reach it; or choose a subject's
   tests by its namesake test and the PR's own tests before its other importers. Either is a design question for the
   mutation check, not something to settle here.
4. **Redundant cases are not worth hunting.** Three in five cases detect nothing new, but deleting them one by one
   would cost review time, lose readable statements of the spec, and save little: the redundancy that costs is the
   cross-file kind in item 3.
5. **The tombstones are the owner's call.** The 36 hold the owner's copy decisions in place. They cost next to
   nothing, but each can fail only if the exact old words come back.
6. **`tools/make-haze-motion.test.mjs` runs only by hand**, as its header says. If that is not meant, it is one line
   in a workflow that has a browser.

## Files

- `scripts/`: the method, run from the repository's root, with `STUDY_WORK` naming a scratch directory
  (`orphans.mjs`, `reach-web.mjs`, `reach-esb.mjs`, `dead.mjs`, `testonly.mjs`, `ghosts.mjs`; then `sample.mjs`,
  `drive.mjs <index>` once for each item, and `analyze.mjs` from the scratch directory).
- `data/sample.json`: the draw; `data/result-<index>.json`: each item's kill matrix, with mutant ids and every case's
  kills; `data/test-only-exports.txt`; `data/negative-literals.tsv`.
