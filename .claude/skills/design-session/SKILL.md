---
name: design-session
description: Use when the owner starts a session to design something with them (a feature, a slice of the game, a change to a rule) and the session should end in a committed design and plan, not code
---

# Design session

A design session designs one thing with the owner and ends in a committed design and plan under `docs/plans/`, which a
build session (`.claude/skills/build-session/SKILL.md`) carries out from the plan file alone. It writes no product code.
Carried from currents' "design session's instruction", which lives in its cockpit skill.

**Background:** CLAUDE.md, whole, and the designs under `docs/plans/` the subject touches. The repository's first
design is `docs/plans/2026-10-28-kit-step-1-design.md`; its section 8 lists questions the spec review left for the
sessions ahead, and a session that takes up one of those areas starts from them.

## How it plans

- **The form the change should keep.** No deadline or count of today's players scopes a design down, and the one thing
  that may go out smaller first is a hotfix for players being harmed now (CLAUDE.md, "A hotfix is for a player being
  harmed"). Nothing else is framed as urgent.
- **Socratically.** One question at a time, each with two or three alternatives and a recommendation. The design is
  confirmed with the owner in sections before the plan is written. A mockup where the question is visual. Scope drift
  is named as soon as it appears. "I don't know" is an answer: it is recorded in the design as open, and the session
  moves past it.
- **Inside the rules.** Where a rule followed to the letter would make the game worse, the session asks the owner
  (CLAUDE.md, "A rule that fights the product is asked about") rather than design around it.
- **Read the code first.** Before the plan is final it reads the code each task touches and names the files and
  functions, so a gap shows in planning and not in the build.
- **Ways out.** The plan names the way out of every state it adds that a player, a character or a post can be put in
  (CLAUDE.md, "No player is ever stuck").
- **The masks.** The plan names every response, payload, Realtime event and timing it adds that could be computed from a
  private fact, and how it is not (CLAUDE.md, "A response never proves a private fact").
- **The layers.** The plan says, for each part, whether it is engine or instance, and which interface carries an
  instance's content into the engine (CLAUDE.md, "KayfaBB never knows which instance it runs").
- **Screens.** A plan that adds a screen or a flow first says which world it is in
  (`docs/plans/2026-10-29-two-worlds-design.md`): the board, the arena, in the house style (a 2003 BBCode message
  board: Verdana and Courier, the House theme's sky blue, and black in dark, the game's own pieces in their own
  colors), or the glass, the game's own interface (its look is the reference board of `docs/research/2026-12-03-glass-language/`,
  `glass-look.html`; the boards in `docs/research/2026-10-29-two-worlds/` stay the reference for what each screen
  holds; plain and never in character, with text by the game rules of that design's section 4). It designs the screen with the owner in that
  world's look. Once impeccable is installed, its `shape` step runs with the owner, briefed on that look, and the
  confirmed brief goes into the plan.
- **Copy.** Words a plan writes for a player pass `specs/player-copy.md`: they prepare the player, and leave what
  doing the thing shows for the player to find.
- **A setting that changes shape lands over two releases.** A release writes its seed before its functions deploy
  (`docs/plans/2026-11-27-release-order-design.md`). Until the functions land, the old ones read the new rows and drop
  any field they do not know. They refuse anything else: a field removed or renamed, a bound widened, or a new value in
  a closed list such as `ALERT_KINDS`. So a plan that reshapes a setting splits it in two. The first release ships the
  functions that accept both the old shape and the new one. A later release writes the new shape and drops the old.
  The plan says which release each task belongs to. The owner chose this over a seed split in #1223.

## What it writes

A design (what was decided, each alternative weighed, and what is open) and a plan (tasks in order, each with its files
and functions, the tests to write first, and the poisons for any check it adds), committed under `docs/plans/` with
a name `YYYY-MM-DD-<slug>.md` and opening `Record, written YYYY-MM-DD.` Each task opens with a `Model:` line naming
who builds it (`docs/plans/2026-11-03-thin-orchestrator-design.md`):
- `haiku` where the plan holds the code or the exact strings, or the work is mechanical and voluminous (fixtures, test
  tables, renames, a copy pass), and the task reads only the files it names. Haiku costs a twentieth of Sonnet's price
  while a prompt stays under 100k tokens and a fifth above it, and a subagent starts at tens of thousands of tokens,
  so a Haiku task is kept narrow. It is never given a judgment the plan has not made.
- `sonnet` where the task needs judgment inside what the plan decided: most tasks.
- `inline` where briefing a subagent would cost more than the work: a few lines in one or two files.

A plan that lands in more than one PR marks them, and keeps what a player could reach dark until its last PR
(`docs/plans/2026-12-18-smaller-prs-design.md`; CLAUDE.md, "A half-built feature is dark"):
- A `PR:` line beside each task's `Model:` line: `PR: 2`, `PR: 3, after 1` or `PR: 4, after none`. `PR: <n>` alone
  follows PR n-1; `after` names the PRs it follows instead, and `after none` none, so PRs that do not touch each other
  build at once. The tasks of one PR are contiguous and carry the same line, PRs are numbered from 1 in task order, and
  `after` names only lower numbers. A plan with no `PR:` line is one PR; a plan with any has one on every task.
  `tools/check-acceptance.mjs` holds these.
- One task a PR is the default. Tasks are grouped only where one cannot stand on main without the other: a migration and
  the function that is its only caller, or a stub and the code that replaces it in the same file (design, section 2.1).
- A `Flags: <name>[, <name>]` line near the plan's top, and a `Lifts: <name>` line on one task of the plan's last PR for
  each. A plan needs a flag where an earlier PR would put something a player can reach on main, since main deploys
  daily. A flag lives in `engine/flags.ts`'s registry or an instance's own, and is lit only in tests, stories, the dev
  server and the e2e build; every deployed build is dark. The lifting task deletes the registry entry, so the type check
  finds each read left behind (design, sections 2.2 and 2.4).
- What a dark PR leaves out on the server: no grant to `anon` or `authenticated`, no policy, no trigger on an existing
  table and no cron schedule, so new code stays out of reach until the lift, and a new edge-function path refuses while
  its flag is dark. A change to something players already reach stands complete on its own, or waits for the lifting PR
  (design, section 2.3).
- Where the plan may cut. A cut between PRs never puts a state in one PR and its way out in a later one, even behind a
  flag, since a test instance or the dev server shows the state. The design says, for each cut, what its flag covers. A
  PR that reaches nothing a player can see (tools, a pure rules module nothing calls yet, an ungranted function) needs
  no flag (design, section 2.5).

Each task also carries its acceptance (`docs/plans/2026-12-09-acceptance-tests-design.md`; CLAUDE.md, "Built means the
plan's tests pass"), for every plan dated 2026-12-11 or later, one task to a `## Task` section:
- A `Boundary:` line and a `Spec:` block for a task with tests, settled with the owner: the modules the acceptance tests
  may reach, and what is public there (signatures, a table of inputs and outputs, invariants, error states). The
  `Boundary:` line equals the pack manifest's boundary list for the task.
- For a bug fix, a failing reproduction through the boundary where the bug is seen.
- An `Acceptance:` line on every task: the test files it lays, or `Acceptance: by eye: <what the owner checks>` for a
  visual task.
- The test-writer: a fresh Sonnet subagent briefed with the plan's `Boundary:` lines and `Spec:` blocks alone, the
  boundary's files as they stand on main, `[holds]` (a case that guards what already works, which passes on the base),
  the rules `tools/check-acceptance.mjs` holds (boundary imports only, no mock of a repository module), the plan's `PR:`
  lines, so that each case belongs to the task that turns it green (a case that went green when an earlier PR merged
  fails the red proof of the PR that lays it), and the pack's shape. The lifting task's case runs with `where`
  `'deployed'` and sees the feature reachable. It writes the tests and the stubs they import, and reports every case the spec does not decide. Those cases go
  to the owner and back into the spec, never into a guess.
- The pack, `docs/plans/<date>-<slug>-acceptance/`: `manifest.json`, the files under `files/` and an empty
  `amendments/`. The session reads the tests against the spec, shows the red run with
  `node tools/check-acceptance-red.mjs --base origin/main <pack>`, and commits the pack with the plan.

The plan's last section is `## Review focus`:
one line for each risk the design can name but its tests cannot settle before the code exists (what the change does
to Acts an instance already holds, a cost that grows with a busy instance, a path a second run, a retry or another
player could take, a way a mask could slip), for the final reviewer's charter in the build-session skill.

Its PR is the design and plan alone. The owner, or the coordinating session under CLAUDE.md's "Merging", merges it. The
coordinating session then dispatches one build session for each PR of the plan, in its `after` order; the owner may
start one instead.
