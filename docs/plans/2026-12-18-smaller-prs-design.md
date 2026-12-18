Record, written 2026-12-18.

# Smaller PRs, and the mutation check's limits: design

A plan's tasks land in several PRs, each green on its own. The mutation check gets limits that hold on a PR of any size:
sweeps are never a nearest test, a hub file is held to its nearest few tests, the dev and test doubles are not mutated,
the sample is dealt across files, and the node half always runs. A partial feature stays dark behind a build-time flag
until its plan's last PR lifts it. Designed with the owner on 2026-12-18, through the
coordinating session; the plan is `docs/plans/2026-12-18-smaller-prs-plan.md`. It settles #1853, #1795 and the
sampling half of #1810 (closed, the debut band's red merge).

## 1. The problem

`tools/check-mutants.mjs` samples at most 50 mutants of a PR's changed lines and runs them under a 30-minute cap, in four
vitest groups at once and then a node half. Five PRs could not finish inside the cap and were merged red by the owner,
each hand-checked: #1784 the debut band (#1810), #1816 the play landing, #1847 the sweep settle, #1875 card info and
#1892 the move band. Their "Mutation" sections show one cause, in three shapes:

- **A hub file brings a suite.** The sample is bounded, but the tests are not: each changed file brings every test that
  imports it, within a budget of 120 vitest files for the whole check. `Thread.tsx` brought 16 (#1784), and
  `engine/ui/data/fake.ts`, about 7,400 lines, brought about 80 (#1892, #1795). Those groups ran under perTest coverage,
  four at once on one runner, and ran past the cap.
- **A sweep is a nearest test.** `web/a11y-stories.tsx`'s direct importer is the 903-story sweep `web/a11y.test.tsx`,
  which does not run reliably under Stryker on CI's shared CPUs (#1853).
- **The node half starts last.** It runs after the vitest groups end, so on a capped PR it never starts. #1892's ten
  node "survivors" had never run; each was killed by hand.

On a PR that large, the remedy the build-session skill named, "split the PR or merge it red", was an owner question each
time, and the owner always chose to merge red. In #1853 the owner pointed the other way: "maybe we just need to trend
toward smaller PRs if we keep running into this. Plans are split up into tasks already, so we could just start merging
partial features behind feature flags." Today's words: "One idea I had was feature flags + PRs for every task (or a few
tasks) instead of one giant one."

## 2. Decisions

The owner's first answer to all ten questions: "Go with all the recommendations. We can skip feature flags for now but
let's leave the idea open, when we have real users it could become useful for other reasons." The session then asked
whether, without flags, a PR with a by-eye check should wait on the owner's look, since every merged PR reaches dw.gripe
in the next daily release. The owner reversed the skip: "if the recommendations were made around the idea of including
flags, then we can go ahead and include them anyway. The case you mention is reason enough to have them". So every
answer, Q1 to Q10, is the recommended one, Q8 being A and B together.

### 2.1 A plan marks its PRs (Q1: A)

Every task of a plan that lands in more than one PR carries a `PR:` line beside its `Model:` line:

```
PR: 2
PR: 3, after 1
PR: 4, after none
```

- `PR: <n>` alone follows PR n−1 (PR 1 follows nothing). `after <list>` names the PRs it follows instead, and
  `after none` none, so PRs that do not touch each other build at once.
- The tasks of one PR are contiguous and carry the same line. PRs are numbered from 1 in task order, each the same as
  the task before or one more. `after` names only lower numbers.
- A plan with no `PR:` line is one PR, as every plan before this one is. A plan with any `PR:` line has one on every
  task. `tools/check-acceptance.mjs` holds these.

Default: one task a PR. Tasks are grouped only where one cannot stand on main without the other (a migration and the
function that is its only caller; a stub and the code that replaces it in the same file).

Alternatives weighed: always one task a PR (B), which forces a split where a task cannot stand alone; the build deciding
the split (C), which leaves the coordinating session without a plan to dispatch from.

### 2.2 A half-built feature is dark (Q2: A)

A plan that lands in more than one PR, where an earlier PR would put something a player can reach on main, names a
build-time flag. What the flag covers stays dark until the plan's last PR lifts it. Main deploys daily, so without the
flag each merged PR of a chain would reach dw.gripe half-built.

- **The factory.** `engine/flags.ts` exports `flags(defs)`. `defs` maps each flag's name to `{ plan }`, the plan whose
  last PR lifts it. The factory returns a typed reader: `lit(name, where)`, where `where` is `'deployed'` or `'dev'`.
  Every flag in a registry is dark, so `lit` is true only where `'dev'`. A registry holds a flag only until its lift.
- **Two kinds of registry.** The engine keeps its own for engine features (`engine/flags.ts`'s `engineFlags`). Each
  instance keeps one for its content (`instances/divided-world/flags.ts`), made with the same factory. The engine never
  sees an instance's flag names ("KayfaBB never knows which instance it runs"). The instance's code reads its own
  registry, and the engine's code reads the engine's.
- **Where.** Each runtime decides `where` once, at its edge. The web build is `'deployed'` when Vite builds for
  production and not for e2e (`engine/ui/where.ts`, from `import.meta.env`). The edge functions are `'deployed'` unless
  their environment says `KAYFABB_WHERE=dev` (`supabase/functions/_shared/where.ts`). Tests, stories, the dev server,
  the e2e build and the fake are `'dev'`, so a dark feature is built, tested and looked at everywhere but a deployed
  instance.
- **No database, no setting.** Nothing is stored and no settings shape changes. Admins cannot light a flag on a running
  instance (alternatives B and C, weighed and left: a settings row under the two-release shape rule, a database read and
  an admin screen).

### 2.3 The server stays dark by what it leaves out (Q3: A)

Until the lifting PR, nothing gives a player a way to reach new server code. That means no grant to `anon` or
`authenticated`, no policy, no trigger on an existing table, and no cron schedule. Execute is already revoked by default
(`0001_core.sql`'s default privileges), so a new function is out of reach until a migration grants it. The SQL suite
runs as `postgres`, so an ungranted function is still tested.

A new path in an edge function refuses while its flag is dark in a deployed build. The refusal is plain and out of
character, since it is an error, which the glass speaks plainly. A change to something players already reach either
stands complete on its own (a new nullable column, a function's new optional argument) or waits for the lifting PR.

Alternative weighed: a flags table seeded from the registries, with SQL functions calling a guard the lift removes (B).
It costs a second reader of the registries and a migration to take each guard out.

### 2.4 Lifting a flag (Q4: A)

- **The plan names its flags.** A line near its top reads `Flags: <name>[, <name>]`.
- **The last PR lifts them.** One task of the plan's last PR carries `Lifts: <name>`.
- **The type check removes the reads.** Lifting deletes the registry entry. `lit`'s name is typed from the registry,
  so every read left behind fails the type check, and no dead branch survives the lift.
- **The lifting task's acceptance test is the proof.** It renders or calls the feature with `where` `'deployed'` and
  sees it reachable, so it is red until the lift.
- **`tools/check-flags.mjs` holds the rest**, driven red on its poisons. It reads every registry and fails when a
  flag's plan does not exist, when the plan has no `Flags:` line naming the flag, when no task of the plan's last PR
  (`planPrs`) carries `Lifts:` for it, or when two registries hold one name.
- **What the lift brings.** Guide, welcome, tip and log copy about the feature lands in the lifting PR. Whatever the
  developer persona says about what is switched on is always true ("The fiction may lie; the log never does"). So do
  the grants, policies, triggers and schedules of section 2.3.

Alternative weighed: the coordinating session tracking lifts by hand (B).

### 2.5 Where a plan may cut

A cut between PRs never puts a state in one PR and its way out in a later one ("No player is ever stuck"), even behind
a flag, since a test instance or the dev server shows the state. A plan's design says, for each cut, what its flag
covers. A PR that reaches nothing a player can see (tools, a pure rules module nothing calls yet, an ungranted function)
needs no flag.

### 2.6 By-eye and by-ear checks (Q5: A)

A PR shows its pictures or sounds when it opens, so the owner can look while it is fresh. A dark PR merges once it is
green without waiting on that look, since nothing a player sees changes. Fixes from the look go into a later PR of the
chain. The lifting PR waits until every by-eye and by-ear answer of its plan is in. CLAUDE.md's Merging bullet says
so. A PR that is not dark, such as a one-PR plan or a plan's lifting PR, waits on its own checks, as today.

### 2.7 One build session per PR (Q6: A)

The coordinating session dispatches one build session for each PR ("build PR n of plan X"). It starts from main once the
PRs its `after` names have merged. Independent PRs build in parallel. The coordinating session merges each under
CLAUDE.md's Merging bullet, as it does today.

- **Acceptance per PR.** The build's first commit lays only its PR's tasks:
  `node tools/acceptance.mjs lay <pack> --pr <n>`, or `--task <id>[,<id>]` for a PR the build split (section 2.11).
  A stub patch whose context an earlier PR of the plan moved is laid 3-way. One that conflicts is refused, naming its
  target, and the build lays that stub by hand; it is a plan gap.
- **Red per PR.** `select` lists a laid pack as `<pack>:<task>,<task>`, the tasks whose tests this PR adds.
  `tools/check-acceptance-red.mjs` takes that form and lays, type-checks and judges only those tasks' entries on the
  merge base. The tests an earlier PR laid are already there and are not judged. A bare `<pack>` stays the whole pack,
  as the planned-pack proof on a plan PR is today.
- **A case already green.** A case written for task 5 that went green when PR 1 merged fails the red proof of the PR that
  lays it. It is an ordinary amendment, which waits on the owner. The test-writer is told the plan's PR lines, so that
  each case belongs to the task that turns it green.
- **Reviews.** Per-task, final and delta reviews run as they do today, on each PR. Each PR's final review is smaller.
  The plan's `Review focus` lines are read by the final review of the PR they concern; a line about the whole feature is
  read on the plan's last PR.

Alternative weighed: one session building the plan as a stack of PRs, each based on the one before (B). That is faster,
but a review fix low in the stack ripples through every PR above it.

### 2.8 Sweeps are never a nearest test (Q7: A)

`SWEEPS` in `tools/check-mutants.mjs` lists the tests that render every story or screen: `web/a11y.test.tsx` and
`web/a11y-screens.test.tsx`. `testsFor` never returns one, whether it imports the file directly or is the PR's own.
A file whose only nearest test was a sweep is held to its other direct importers and the PR's own tests (for
`web/a11y-stories.tsx`, its settle tests). With none, its picks run under the command that tests nothing, so each
survives and is named, to be killed by a new direct test or answered. A sampled line is still held to a test that
notices it changing. An entry in `SWEEPS` that names no file fails the check's self-test, so the list cannot go stale
quietly.

Alternative weighed: detecting a sweep by how many modules it imports (B), which a refactor could move without anyone
seeing.

### 2.9 A hub file is held to its nearest few (Q8: A and B)

**The nearest few.** `budgetTests` takes for each changed file the tests the PR adds or changes that reach it, then at
most `NEAREST_PER_FILE` (6) more from the head of its ranked list (`rankTests`: its namesake, then the nearest folders,
then path order). It takes the first always and the rest round-robin while the whole check's budget lasts. The budgets
(120 vitest, 40 node) stay as the ceiling. A PR's own tests are never cut, so a builder who writes a direct test for a
hub file is held to it. This is one bound for every file, never one per test.

**The doubles.** The dev and test doubles are no longer production code to the check. These are the fake data layer
(`engine/ui/data/fake.ts`), the demo seed (`web/src/demo.ts`), the web fixtures (`web/src/data/fixtures/`), and files
named `*.fixture(s).ts(x)` or `test-*.ts(x)`. They are listed in one `DOUBLES` constant and left out of
`changedLines` beside the test files. None reaches a player's build: a production build with no Supabase project refuses
to start (`web/src/data/backend.ts`'s `createBackend`). Each double is held by its own tests, and by every test that
runs on it. CLAUDE.md's sentence on what is held to no test gains them. A `DOUBLES` entry that matches no file fails the
self-test.

Alternative weighed: only lowering the global budget (C). That leaves a one-file PR's whole budget to one hub.

### 2.10 The sample is dealt across files (Q9: A)

`sampleMutants` still picks one candidate a line, the lowest `sampleRank`. When more lines than the limit have a pick,
it deals instead of taking the lowest ranks overall. Files are taken in path order, and each file's lines in rank order,
one line a file a round, until the limit. A file with fewer lines than its share leaves its rounds to the others. A pick
still does not move when a line is inserted above it, since ranks within a file do not change. No file takes more than
its share while another has lines left.

### 2.11 The cap, and what it leaves (Q10: A)

- **The cap stays 30 minutes.**
- **The node half runs beside the vitest groups,** started with them. It takes one slot of the pool of test processes,
  and the groups share the rest (at least one each).
- **A pick the cap leaves untested is reported as untested.** It is not a survivor. `checkMutants` returns
  `untested`: the picks whose only runs were ended or not started. Each is logged as `untested  <id>  <why>`. The run's
  problem stays, so the check is red, but the survivors list holds only picks that some run tested.
- **A capped PR is split by its build, along its tasks.** The build keeps the first tasks in its PR. It moves the later
  tasks' commits to a second PR, which it opens from main once the first merges, laying their tests with `--task`. It
  owns both and says so in each. Only a single-task PR that still caps is a question for the owner, whose alone it is
  to merge red. The problem's text says this, and no longer offers merging red.

Alternatives weighed: keeping the owner question on every capped PR (B); a higher cap (C), which only moves the line.

## 3. Open

1. **`NEAREST_PER_FILE`'s value.** Six is a starting point. Task 4's build records the minutes of a full run on its own
   PR, and the coordinating session watches the first chains' runs. A change to the value is a tools PR.
2. **A flag that lights on a running instance.** Not built (section 2.2). The owner left room for it once the game has
   real users ("it could become useful for other reasons"), for a staged rollout or for switching off a card that
   misbehaves. That would be a design of its own.

## 4. The layers, the masks, ways out

- **The layers.** `engine/flags.ts` (the factory and the engine's registry) and `engine/ui/where.ts` are engine. They
  name no instance. `instances/divided-world/flags.ts` is the instance's registry, made with the engine's factory and
  read only by the instance's own code. `supabase/functions/_shared/where.ts` sits at the edge, beside the composition
  root. Both registries start empty: this plan builds the machinery, and the next plan that lands in several PRs is the
  first to name a flag.
- **The masks.** `where` is a fact about the build, and a flag's state is the same for every player, so nothing is
  computed from a private fact. A dark edge-function path refuses every caller alike.
- **Ways out.** A dark feature puts no player in any state: nothing of it is reachable in a deployed build. Section 2.5
  keeps "No player is ever stuck" across a chain's PRs.

## 5. CLAUDE.md

Task 6 changes CLAUDE.md, so its PR waits on the owner. These are its words:

- **"How a task starts here".** It reads "the plan carried out task by task by a build session, in the PRs the plan
  marks (one build session for each)".
- **A new rule, after "Built means the plan's tests pass":**

  > ## A half-built feature is dark
  >
  > **A plan that lands in several PRs keeps what a player could reach dark behind a build-time flag until its last PR
  > lifts it, so a deployed instance never shows half a feature.**
  >
  > A flag lives in the engine's registry (`engine/flags.ts`) or in an instance's own, made with the engine's factory,
  > so the engine never learns an instance's flag names. It is lit in tests, stories, the dev server and the e2e build,
  > and dark in every deployed build. The server stays dark by what a PR leaves out: no grant, policy, trigger on an
  > existing table or schedule reaches new code before the lift, and a new edge-function path refuses while its flag is
  > dark. A plan names its flags on a `Flags:` line, and one task of its last PR carries `Lifts:` for each. That task
  > deletes the flag's registry entry, so the type check finds every read left behind. Its acceptance test sees the
  > feature reachable as deployed, and it brings the feature's Guide, tip and welcome copy and its grants.
  > `tools/check-flags.mjs` fails on a flag whose plan does not lift it. A cut between PRs never separates a state from
  > its way out, flag or no flag. Flags are build-time only: lighting one on a running instance is a design of its own.

- **"Built means the plan's tests pass" gains a paragraph:** "A plan lands in the PRs it marks: each task's `PR:` line
  names its PR, and the build of a PR lays only its own tasks' tests, proved red on its merge base."
- **The mutation paragraph** reads "against the nearest few of the tests that import it directly, never a sweep". The
  sentence on what is held to no test adds "and the dev and test doubles a player's build never runs". It gains: "A pick
  the cap leaves untested is reported so, and the build splits its PR along the plan's tasks; only a one-task PR that
  still runs past the cap is the owner's question."
- **The Merging bullet** gains: "A dark PR, one whose plan's flag still covers what it changes, merges without waiting
  on its by-eye or by-ear checks; its plan's lifting PR waits until every such check of the plan is answered."
- **The records.** `docs/working-rules/a-half-built-feature-is-dark.md` is new, with this incident and the owner's
  words. `docs/working-rules/built-means-the-plan-s-tests-pass.md` and `docs/working-rules/merging.md` gain them.
