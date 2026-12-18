Record, written 2026-12-18.

# Smaller PRs, and the mutation check's limits: plan

Carries out `docs/plans/2026-12-18-smaller-prs-design.md`. It lands in six PRs, as its own `PR:` lines say, the first
plan to. PRs 1 and 3 build at once from `main`. PRs 2 and 5 follow PR 1, PR 4 follows PR 3, and PR 6 follows all five.
It names no flag: no PR of it reaches a player. The
acceptance pack is `docs/plans/2026-12-18-smaller-prs-acceptance/`. Until Task 2 lands, a build lays its PR's tests by
hand: it copies each `files/` entry of its own tasks to its target and applies its stub patches with `git apply`. From
PR 2 on, it uses `node tools/acceptance.mjs lay docs/plans/2026-12-18-smaller-prs-acceptance --pr <n>`. Each build lays
its own PR's tests as its first commit.

The builder writes its own failing test first and shows the red run before writing the code. During a task, run only
the task's own `tools/test-*.mjs` and its acceptance tests
(`node --experimental-strip-types --no-warnings=ExperimentalWarning --test tools/<file>.acceptance.test.ts`). Run
`npm run build -- --without-ui` once at the end, and put its tail in the PR. No database, bucket or connector is touched.

**Release order.** Tools, skills, CLAUDE.md, and Task 5's flag modules, whose registries are empty, so nothing a
player sees changes. Nothing ships to a database. One release each.

**The layers.** Task 5 adds `engine/flags.ts` and `engine/ui/where.ts` to the engine and names no instance in them.
It adds `instances/divided-world/flags.ts`, the instance's own registry made with the engine's factory. It adds
`supabase/functions/_shared/where.ts` at the edge. Everything else is tools.

**The masks, ways out, screens, copy.** None: no player sees or reaches anything this changes. `where` is a fact about
the build, never about a player.

**Closes.** PR 3 closes #1853 and #1795. #1810 is already closed; PR 3 says it settles its sampling half.

## Task 1. A plan's `PR:` lines

Model: sonnet
PR: 1

**Files:** `tools/acceptance.mjs` (`planPrs`, new and exported), `tools/check-acceptance.mjs` (`checkPlan` reports
`planPrs`'s problems; the header's list of what it holds gains a fifth item), `tools/test-acceptance.mjs` (builder's
cases).

`planPrs(text)` reads a plan's text. Its tasks are its `## Task` sections, and a task's id is what `checkPlan` already
takes from the heading (`## Task 3. A title` is `"3"`). It reads each task's `PR:` line, the first line of its body that
starts with `PR:`.

Poison for the new rule in `checkAcceptance`, in `tools/test-acceptance.mjs`: a plan under a scratch root whose second
task lacks its `PR:` line must give a problem naming the plan and the task. Make the check pass on it by deleting the
`planPrs` call in `checkPlan`, record that it goes green (the poison), and restore the call.

Boundary: tools/acceptance.mjs, tools/check-acceptance.mjs

Spec:
- `planPrs(text: string): { prs: { pr: number, after: number[], tasks: string[] }[], problems: string[] }`.
- A plan with no `PR:` line in any task gives `{ prs: [{ pr: 1, after: [], tasks: [every task id, in order] }], problems: [] }`.
  A plan with no `## Task` section gives `{ prs: [], problems: [] }`.
- The line's forms, after `PR:` and any spaces: `<n>`, `<n>, after none`, `<n>, after <m>`, and `<n>, after <m>, <k>`
  (any number of numbers, comma-separated). `n` and each number are positive integers written without a sign or
  leading zero. `after` and `none` are lowercase. Spaces around a comma and between `after` and its list are free
  (`1,after none` and `3 , after 1 ,2` are valid). Anything else is a problem that holds the task id and the whole line.
- A `PR:` line counts only at the start of a line of the task's body, never indented or in a bullet. A task with two
  is a problem holding its id. A `## Task` heading with no id (`## Task` alone) is a problem, and that section is not a
  task for `prs`.
- `after` for `<n>` alone is `[n - 1]` when n > 1 and `[]` when n is 1. For `after none` it is `[]`. Otherwise it is the
  numbers named, sorted ascending with duplicates dropped.
- `prs` holds one entry for each distinct PR number, ascending, its `tasks` in plan order.
- Problems, each a string holding the task id it concerns:
  - a plan where some task has a `PR:` line and a task has none (one problem for each task without one)
  - a first task whose PR is not 1
  - a task whose PR is neither the previous task's nor one more than it (which also catches the tasks of one PR not
    being contiguous)
  - a task of a PR whose line text, after `PR:` and trimmed, differs from the first task of that PR
  - an `after` that names a number not less than its own PR's
- `planPrs` never throws on text. With any problem, `prs` is still returned for what parsed. A task without a `PR:`
  line in a plan that has others, or with a malformed one, is in no entry of `prs`. Every other check still runs on the
  tasks that parsed.
- `checkAcceptance(root)` includes, for every plan file `docs/plans/<date>-*-plan.md` dated on or after
  `ACCEPTANCE_FROM`, each of `planPrs`'s problems, prefixed with the plan's path (`docs/plans/<file>: `). A plan with
  no `PR:` line adds none, so every plan on main today passes.

Acceptance: tools/acceptance-plan-prs.acceptance.test.ts

## Task 2. Laying, and proving red, one PR's tasks

Model: sonnet
PR: 2

**Files:** `tools/acceptance.mjs` (`layPack`'s `opts.tasks`; `packsFor`'s `laid` entries; the CLI's `lay` options
`--pr <n>` and `--task <id>[,<id>]`; the usage line), `tools/check-acceptance-red.mjs` (`parseArgs` and `checkRed` take
`<pack>:<tasks>`; `layAmended` takes the tasks; `checkRed`'s `tests` holds only the given tasks' tests), and
`.github/workflows/acceptance.yml`. The workflow's `laid.txt` now holds the `<pack>:<tasks>` strings `select` prints,
and its header comment says a laid pack is proved red for the tasks this PR lays. Builder's cases go in
`tools/test-acceptance-lay.mjs` and `tools/test-acceptance-red.mjs`.

`tools/test-acceptance-red.mjs` already holds the workflow's shape (no paths-ignore, a full checkout, the removal step).
Its cases still pass.

Boundary: tools/acceptance.mjs, tools/check-acceptance-red.mjs

Spec:
- `layPack(dir, destRoot, packRoot, opts)` with `opts.tasks: string[]` lays only the manifest entries whose `task` is in
  the list (tests, stubs and stub patches alike), and returns their targets in manifest order. The existing-target
  refusal and the patch check read only those entries. An entry of another task is never read or written.
  `opts.tasks` that names a task with no entry is an Error that names the task, and an empty `opts.tasks` is an Error.
  Without `opts.tasks`, `layPack` is as today.
- With `opts.tasks`, a stub patch that does not apply strictly is tried 3-way, as `opts.threeWay` does today. A patch
  that conflicts throws, naming its target and the word "conflicts", and nothing is written.
- `packsFor(changed, packs, read).laid` holds, for each pack whose test targets the change adds, the string
  `<dir>:<ids>`. `<ids>` is the comma-joined task ids of those added tests, each once, in the order the manifest first
  names them. `planned`, `amended` and `removed` are as today.
- The CLI. `node tools/acceptance.mjs lay <pack> --pr <n>` lays the tasks `planPrs` gives PR n of the pack's plan. A
  plan with no `PR:` lines is PR 1. A PR the plan does not have exits 1, naming n. Of the PR's tasks, those with no
  manifest entry (a by-eye task) are skipped. A PR none of whose tasks has an entry lays nothing, prints that it lays
  nothing, and exits 0. `--task <id>[,<id>]` lays those tasks (an unknown one exits 1, naming it). `lay <pack>` alone
  lays the whole pack, as today. Any other form exits 2 and prints the usage line, which names both options:
  `--pr` and `--task` together, a missing value, an `n` that is not a positive integer, or an unknown option.
- `check-acceptance-red.mjs`'s `parseArgs` takes each pack argument as `<pack>` or `<pack>:<id>[,<id>]`. Its result's
  `packs` holds `{ dir, tasks }`, with `tasks` null for a bare pack. An empty task list (`<pack>:`) is an Error.
  `checkRed` also accepts a plain string in `packs`, which is a bare pack.
- `checkRed` with a pack's `tasks` lays only those tasks' entries (as amended under `--amended`) on the base, and judges
  only those tasks' tests. An earlier PR's tests of the same pack already on the base are neither laid again nor judged,
  and their presence is not a refusal. With `tasks` null, `checkRed` lays and judges the whole pack, as today. A task id
  with no manifest entry is a problem naming it. Tasks that hold no test give today's problem: the packs lay no
  acceptance test.
- `layAmended(pack, wt, root, tasks?)` lays the given tasks' entries, each test as its newest amendment (an empty newest
  amendment removes it), and returns the targets it left in place.

Acceptance: tools/acceptance-lay-pr.acceptance.test.ts

## Task 3. What the mutation check samples, and which tests it holds a file to

Model: sonnet
PR: 3, after none

**Files:** `tools/check-mutants.mjs` (`SWEEPS`, `DOUBLES` and `NEAREST_PER_FILE`, new and exported; `changedLines`
leaves out a double; `testsFor` never returns a sweep; `budgetTests` caps each file at `NEAREST_PER_FILE` beyond the PR's
own tests; `sampleMutants` deals by file; the header's paragraphs on the sample, the tests and the budget say so),
`tools/test-mutants.mjs` (builder's cases and the two self-tests below).

Self-tests in `tools/test-mutants.mjs`, each driven red once:
- Every `SWEEPS` entry is a file of the repository. Poison: add `web/no-such-sweep.test.tsx` to the list; red.
- Every `DOUBLES` pattern matches at least one file `git ls-files` lists. Poison: add a pattern for
  `^engine/ui/data/no-such-fake\.ts$`; red.

Before writing `DOUBLES`, the builder checks each file the patterns match on main (`git ls-files` filtered by them). It
confirms that none is loaded by a production build's code path at run time, by reading each one's importers. Any it
cannot show is a plan gap, never a guess. The design names `engine/ui/data/fake.ts`, `web/src/demo.ts`,
`web/src/data/fixtures/`, `*.fixture.ts(x)`, `*.fixtures.ts(x)` and `test-*.ts(x)`.

Boundary: tools/check-mutants.mjs

Spec:
- `SWEEPS` is a frozen array of repository paths, exactly `['web/a11y-screens.test.tsx', 'web/a11y.test.tsx']`.
- `NEAREST_PER_FILE` is 6.
- `DOUBLES` is a frozen array of RegExps over repository paths. A path is a double when any matches it.
  - These are doubles: `engine/ui/data/fake.ts`, `web/src/demo.ts`, `web/src/data/fixtures/boards.ts`,
    `engine/bbcode/phrase.fixtures.ts`, `engine/ui/bbcode/cover-off.fixture.tsx`, `engine/ui/test-world.tsx`,
    `instances/divided-world/cards/test-kit.ts`.
  - These are not: `engine/ui/data/api.ts`, `engine/ui/data/moves.ts`, `engine/ui/thread/Thread.tsx`,
    `web/src/data/backend.ts`, `engine/ui/router.tsx`, `engine/rules/instance.ts`,
    `instances/divided-world/system/fixtures/hype-man.ts` (a folder named `fixtures` outside `web/src/data/` is not
    one).
- `changedLines(diff)` leaves out every file that is a double, as it leaves out a test file. It is otherwise unchanged.
- `testsFor(file, testFiles, read, prTests)` never returns a path in `SWEEPS`, whether the sweep imports `file` directly
  or is among `prTests` and reaches it. It is otherwise unchanged.
- `budgetTests(lists, prTests, budget)` chooses, for each file:
  - the PR's tests in its list (all of them, past every bound), then
  - its first ranked test, whether or not it is one of the PR's (past the budget, as today), then
  - round-robin over the files in path order while the whole budget lasts, as today.
  The round-robin never takes a file's ranked test that is further than `NEAREST_PER_FILE` positions into its ranked
  list, counting only tests that are not the PR's. A test chosen for one file is listed for every file whose first
  `NEAREST_PER_FILE` such tests include it (as the round-robin shares a test today). Results are in rank order, and
  stay independent of the order of the lists, of each list's tests and of `prTests`. With every list holding at most
  `NEAREST_PER_FILE` tests, the result is exactly today's.
- `sampleMutants(candidates, read, limit)` picks one candidate on each line, the lowest `sampleRank`, as today. It then
  keeps at most `limit` lines by dealing:
  - the files in JavaScript string order, each file's lines in ascending rank of their picks;
  - each round takes the next line of each file that has one left;
  - the deal stops at `limit`.
  It returns the kept picks sorted as `enumerateMutants` sorts. With one file, or with no more lines than `limit`, the
  result is exactly today's. Inserting a line above a file's changed lines moves no pick. Its handling of `limit`
  (floored; under 1 or NaN is 1) is unchanged.

Acceptance: tools/check-mutants-nearest.acceptance.test.ts

## Task 4. The node half runs beside the vitest groups, and a capped pick is untested

Model: sonnet
PR: 4

**Files:** `tools/check-mutants.mjs`:
- `checkMutants` starts the node run with the vitest groups, and gives the groups the pool less one slot when a node run
  exists.
- A run's problem at the cap names the split, not merging red.
- `untested` is new in the result, and is logged.
- The header's paragraphs on the runners and on the cap say so.

Also `tools/mutation-answers.mjs`, if `report` is where the untested lines print. In `.github/workflows/mutation.yml`,
the comment line "A refused run's way out: split the PR, or the owner merges it with this check red." becomes "A run
the cap ends leaves its picks untested: the build splits the PR along its plan's tasks; a one-task PR that still runs
past the cap is the owner's question." The builder's cases go in `tools/test-mutants.mjs`.

**The amendment.** One laid test changes:
- The case "a file with node tests only is mutated in one command run, after every vitest run has ended, with no
  concurrency" in `tools/check-mutants-run.acceptance.test.ts` (laid by
  `docs/plans/2026-12-13-mutation-sample-acceptance/`, its Task 2) asserts the order this task reverses.
- The build writes amendment `01-check-mutants-run.acceptance.test.ts` in that pack's `amendments/`. It is the test's
  whole text with that one case changed: the command run starts before any vitest run has ended (the two overlap, as
  the case "workers 2 ..." checks with `overlap`), and each vitest run's `concurrency` is
  `Math.max(1, Math.floor((testProcesses(cores, memoryBytes) - 1) / 2))`. Every other case is unchanged.
- Its README line is
  `01 tools/check-mutants-run.acceptance.test.ts (Task 2): the node run starts beside the vitest groups and takes one slot of the pool (docs/plans/2026-12-18-smaller-prs-design.md, section 2.8; the owner's answer to Q10).`
- The PR lists the amendment, so it waits on the owner.

Boundary: tools/check-mutants.mjs

Spec:
- When a check has both vitest runs and a node run, the node run's Stryker process starts before any vitest run's
  process has exited. Each vitest run's `concurrency` is `Math.max(1, Math.floor((testProcesses(cores, memoryBytes) - 1) / groups))`.
  With no node run, it is `Math.max(1, Math.floor(testProcesses(cores, memoryBytes) / groups))`, as today.
- `checkMutants` returns `untested: string[]`, sorted. These are the ids of picks for which every run that was to test
  them ended with a problem of its own (ended at the limit, not started, or left no report), so no run reported them.
  An untested pick is never in `survivors` and never in `static`, and needs no answer; an answer naming it is stale.
  A pick that one run listed as static while another run of its file ended is untested. Where only some runs ended,
  the picks those runs alone were to test are untested, and the rest are judged as today.
  Each is logged on a line starting `  untested  ` with its id.
- A run ended at the limit, or not started for it, is still a problem, so `ok` is false. Its text names the run and the
  limit, holds the words "split the PR along its plan's tasks", and does not contain "merge".
- A pick some run did test is judged by the runs that tested it, as today, even when another run of its file was ended.
- Every result shape `checkMutants` returns, including an early refusal, has `untested` (`[]` where nothing ran).

Acceptance: tools/check-mutants-untested.acceptance.test.ts

## Task 5. Build-time flags

Model: sonnet
PR: 5, after 1

**Files:**
- `engine/flags.ts` (new: `flags`, `Where`, `WHERES`, `engineFlags`, and the header saying what a dark flag is and how
  it is lifted, citing the design's sections 2.2 to 2.4)
- `engine/ui/where.ts` (new: `whereOf`, `WHERE`)
- `instances/divided-world/flags.ts` (new: `dividedWorldFlags = flags({})`)
- `supabase/functions/_shared/where.ts` (new: `whereOfEnv`, and `WHERE` read once from `Deno.env` where `Deno` exists)
- `tools/check-flags.mjs` and `tools/test-flags.mjs` (new; the pair, "A guard that has never been red is not known to
  work")
- `tools/build.mjs` (`STEPS` gains `node tools/check-flags.mjs` and its test, beside `check-acceptance`)
- the builder's own tests beside each module

Nothing reads a flag yet: both registries are empty. Nothing in the web build or the functions imports `where.ts` until
a plan names a flag, and that plan wires its reads.

Poisons in `tools/test-flags.mjs`, each run red and recorded in the PR, on a scratch root holding a registry and plans:
- a flag whose plan file is missing;
- a plan with no `Flags:` line naming the flag;
- a `Lifts:` line in a task of the plan's second-to-last PR instead of its last;
- one name in the engine's registry and an instance's.

Boundary: engine/flags.ts, engine/ui/where.ts, supabase/functions/_shared/where.ts, tools/check-flags.mjs

Spec:
- **`flags`.** `flags<N extends string>(defs: Record<N, { plan: string }>)` returns a frozen
  `{ names: readonly N[], planOf(name: N): string, lit(name: N, where: Where): boolean }`.
  - `names` is sorted in JavaScript string order.
  - `lit` is true exactly when `where` is `'dev'`: every flag in a registry is dark.
  - A name that is not lowercase words of letters and digits joined by single hyphens (`/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/`)
    throws an Error holding the name.
  - A plan that is not `docs/plans/YYYY-MM-DD-<slug>-plan.md` (`/^docs\/plans\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+-plan\.md$/`)
    throws an Error holding the name and the plan.
  - `lit` or `planOf` given a name the registry lacks (reached past the types) throws an Error holding the name.
  - `lit` given a `where` other than the two throws.
- **`Where`.** `type Where = 'deployed' | 'dev'`. `WHERES` is the frozen array `['deployed', 'dev']`.
- **`engineFlags`.** It is `flags({})`, and its `names` is `[]`.
- **`whereOf`.** `whereOf(env: { PROD?: boolean, MODE?: string } | undefined): Where` is `'deployed'` exactly when
  `env?.PROD === true` and `env.MODE !== 'e2e'`, and `'dev'` otherwise (`undefined` included). `WHERE` is
  `whereOf(import.meta.env)`, and loading the module under Node, where `import.meta.env` is undefined, does not throw.
- **`whereOfEnv`.** `whereOfEnv(get: (key: string) => string | undefined): Where` is `'dev'` exactly when
  `get('KAYFABB_WHERE') === 'dev'`, and `'deployed'` otherwise. Every other value, and none, is `'deployed'`, so a
  deployed function that sets nothing is dark.
- **`checkFlags`.** `checkFlags(root: string): string[]` returns problems, each holding the flag's name.
  - **The registries** are `engine/flags.ts` and every `instances/<name>/flags.ts` under `root`. In each, every call
    `flags({...})` is read with the TypeScript parser.
  - **A malformed registry.** An argument that is not an object literal is a problem naming the file. So is an entry
    whose key is not a string or identifier, or whose `plan` is not a string literal.
  - **For each flag:**
    - its plan must exist under `root`;
    - the plan must have a line starting `Flags:` whose comma-separated list (trimmed) holds the name;
    - some task of the plan's highest-numbered PR (`planPrs` from `tools/acceptance.mjs`) must have a body line starting
      `Lifts:` whose comma-separated list holds the name. For a plan with no `PR:` lines, that is any task.
  - **No name in two registries.** Each repeat is a problem holding the name and both files.
  - **Empty is clean.** A root whose registries are empty gives `[]`, and so does the repository on main once this task
    lands.
- **The CLI.** `node tools/check-flags.mjs` reads the repository root its own file sits under, prints each problem, and
  exits 1 when any exists, else 0.
- **Decided, and held by the builder's own tests.**
  - `Where` and `WHERES` live in `engine/flags.ts`.
  - A missing plan gives one problem, with no `Flags:` or `Lifts:` problems after it.
  - A registry file with no `flags(` call holds no flag.
  - Only a call to an identifier named `flags` is read.
  - A spread, a shorthand entry or an entry with no `plan` is a malformed-registry problem naming the file.
  - A name in two registries gives the repeat problem and, for each registry, its own per-flag problems.

Acceptance: tools/flags.acceptance.test.ts

## Task 6. The rules and the skills

Model: sonnet
PR: 6, after 1, 2, 3, 4, 5

**Files:** `CLAUDE.md`, `docs/working-rules/a-half-built-feature-is-dark.md` (new),
`docs/working-rules/built-means-the-plan-s-tests-pass.md`, `docs/working-rules/merging.md`,
`.claude/skills/design-session/SKILL.md`, `.claude/skills/build-session/SKILL.md`.

CLAUDE.md's words are the design's section 5, new rule included. Each record gains the incident (the five red merges,
#1853's note) and the owner's words, which are quoted in the design's sections 1 and 2.
`node tools/check-working-rules.mjs` must pass: the new heading has its bold sentence and its record.

The design-session skill:
- **What it writes.** It gains:
  - the `PR:` line: its forms, the default of one task a PR, and the grouping test (design, section 2.1);
  - the `Flags:` and `Lifts:` lines, and when a plan needs a flag (section 2.2);
  - what a dark PR leaves out on the server (section 2.3);
  - where a plan may cut (section 2.5). The design says, for each cut, what its flag covers.
- **The test-writer** is briefed with the `PR:` lines too, so each case belongs to the task that turns it green. The
  lifting task's case runs with `where` `'deployed'`.
- **The PR.** The last paragraph: the owner, or the coordinating session under Merging, merges the plan. The
  coordinating session then dispatches one build session for each PR, in its `after` order.

The build-session skill:
- **Overview.** A build session builds one PR of a plan: the one it was started on, or the whole plan when the plan has
  no `PR:` lines.
- **Reading.** It touches only its own PR's tasks.
- **Working.**
  - It lays its PR with `lay <pack> --pr <n>`. A stub patch that conflicts is a plan gap, and the build lays that stub
    by hand.
  - A dark PR reads its plan's flags through the registry, never around it, and leaves out what section 2.3 lists.
  - The mutation bullet loses "the owner either has the PR split, or merges it with the mutation check red". It gains
    the split of the design's section 2.11: the build moves the later tasks' commits to a second PR from main, laid with
    `--task`. Only a one-task PR that still caps is the owner's question.
- **Review.** The final review reads the plan's `Review focus` lines that concern its PR, and the plan's last PR reads
  the lines about the whole feature. On a lifting PR it also checks that the registry entry, every read and every
  server-side leave-out are gone or granted.
- **By eye.** A dark PR shows its pictures or sounds and merges without waiting on them. The lifting PR lists every
  by-eye and by-ear check of the plan under `Design questions`, and waits until each is answered (design, section 2.6).

Acceptance: by eye: the owner reads the CLAUDE.md diff, the new record, and the two skills' diffs against the design's
sections 2 and 5.

## Review focus

- PR 2's red proof on a later PR of a plan. A test an earlier PR laid is on the merge base, and the proof must neither
  lay it again (the target-exists refusal) nor judge it. Read `checkRed` with a `:tasks` pack against a base that holds
  an earlier task's test and stub.
- Main must stay green between PRs 1 and 2. `planPrs`'s rule is live from PR 1, and this plan carries `PR:` lines that
  must pass it. `lay --pr` does not exist until PR 2, which is why this plan lays its PRs 1 and 2 by hand.
- `DOUBLES` must reach no player-reachable file. A pattern too wide (`test-` inside a production file's name, a
  `fixtures` folder a production build loads) takes production lines out of mutation silently. Read the patterns against
  `git ls-files`.
- `budgetTests`'s cap must cut only the round-robin's reach, never a PR's own test or a file's first. Check it with a PR
  that adds a direct test for a hub file.
- Task 5's `where` must never read as `'dev'` in a deployed build. Read `whereOf` against Vite's production and e2e
  modes and `whereOfEnv` against a function deployed with no variables set. A flag lit on dw.gripe is the failure this
  machinery exists to prevent.
- The node run beside the vitest groups must stay cancellable: on a signal or the limit, every process group is ended,
  and the scratch directory is removed only after every run has ended, node included.
