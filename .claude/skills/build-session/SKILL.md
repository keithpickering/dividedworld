---
name: build-session
description: Use when a session is started to carry out a written plan, builds it, reviews it, opens the PR, or answers that PR's review rounds
---

# Build session

## Overview

A build session starts fresh from one plan file, so it never re-reads the design conversation. It builds one PR of the
plan, the one it was started on, or the whole plan when the plan has no `PR:` lines. It builds, tests, reviews, opens
the PR and owns it while it lives: review rounds and CI are its own work. The owner merges, or the coordinating session
does where CLAUDE.md's "Merging" allows.

**Background:** CLAUDE.md, whole. The plan is carried out task by task, in its order, by implementer subagents the
main loop briefs, or inline where a task's `Model:` line says (see "Working"). Each step goes test first: the failing test and its red run, then the code that makes it
pass. A claim of done, for a task, a check or the PR, is shown with the output of the command that proves it, never
asserted. A bug or a red run gets its root cause found before a fix. These are the practices CLAUDE.md's "How a task
starts here" lists; a build reads no process skill for them.

**Not for:** designing or merging. Designing is a design session's (`.claude/skills/design-session/SKILL.md`); merging
is the owner's. Carried from currents' build-session skill with its cockpit, merger, light lane and UI gate left behind
(`docs/plans/port-manifest.md`).

## Reading

Read the plan and its design before starting (CLAUDE.md is already in your context, so it is not read
again), then the slice of each file you need. Touch only the files of
your own PR's tasks. Where the plan is wrong, stop and ask the owner rather than investigate around it. A gap found while building
(a file or function the plan missed, a task that cannot be done as written) is also listed in the PR under `Plan gaps`,
with the task it touched, so that gaps can be counted.

## Working

- **The main loop orchestrates; subagents implement** (`docs/plans/2026-11-03-thin-orchestrator-design.md`). Every
  model call re-reads the main loop's whole context, so a file read, an edit or a test run there is paid for again on
  every later call, at the main loop's price. The main loop reads the plan, briefs each task's implementer, reads its
  report, runs the reviews, makes the judgment calls and owns the PR. The code is written in implementer subagents,
  whose contexts are discarded when they report.
- Each plan task names its implementer on a `Model:` line, chosen by the design session: `haiku`, `sonnet`, or
  `inline` (the main loop does it itself). A task with no `Model:` line, as in plans written before this rule, goes to
  a Sonnet implementer, unless it is a few lines in one or two files, which the main loop does inline. A task an
  implementer could not finish (its red run stays red, or it cannot follow the task as written) goes once more to the
  next model up (Haiku to Sonnet) with the first report; only after that does the main loop take it over. A plan gap
  is still a stop, whoever meets it.
- An implementer subagent's prompt holds the task's text from the plan, the files and functions it names, what the
  task depends on, the tests to write first, and what to report back (what changed, the red and green runs, any plan
  gap), in a few lines: the report lands in the main loop's context, the diff does not need to.
- Reading that would bring a large file, log or search result into the main loop's context goes to a subagent that
  returns what the main loop needs (Haiku, where the question is only where something is or what a file says).
  Command output in the main loop is cut to its tail or grepped.
- Models: the main loop runs on the model the owner started it with (Opus); implementer subagents as each task's
  `Model:` line says; task reviewers and a fix round's re-review Sonnet; the final branch review and each delta review
  Opus.
- During tasks, run only the tests for the code changed. Once after all tasks, and again on any head after the
  final review, run `npm run build -- --without-ui`: the type check and every step but the unit tests, the list
  CI's `build` job runs, in about five minutes. The full build is CI's. It runs the unit tests in shards, the SQL
  suite, the rehearsal and the e2e flows on every push to a ready PR, so a session never runs `npm run build`
  whole to wait on what CI is already running (`docs/plans/2026-12-10-build-wait-design.md`).
- Push to the designated branch after every task's commit, so a container restart loses only the task in progress.
- **The plan's acceptance tests** (CLAUDE.md, "Built means the plan's tests pass"). Lay the pack in as the first commit:
  `node tools/acceptance.mjs lay <pack> --pr <n>`, or `--task <id>[,<id>]` for a PR you split (the whole pack, with
  neither, where the plan has no `PR:` lines). A stub patch whose context an earlier PR moved is laid 3-way; one that
  conflicts is refused naming its target. That is a plan gap, listed under `Plan gaps`, and you lay that stub by hand.
  The red proof is per PR: `node tools/acceptance.mjs select --base <ref>` prints a JSON object whose `laid` field lists
  `<pack>:<task>,...`, and `tools/check-acceptance-red.mjs` judges only those tasks on the merge base. Never edit an
  acceptance test. One found wrong gets an amendment (`amendments/<NN>-<test file's base name>`, its README line) and
  the build goes on; list each in the PR under `Acceptance amendments`, since the PR then waits on the owner
  (one that only renumbers a migration does not: say so on its line). Before
  marking the PR ready run `npm run mutate`, and answer each survivor under `## Equivalent mutants` in the PR
  description, one line `path:line:column mutator: reason` each, unless a new test kills it. A static pick (code that
  runs only as its file loads) is listed as static and needs no answer. A survivor whose file had importers left out by
  the test budget is killed by a test nearer to the code, or answered. A pick the 30-minute cap leaves is reported
  `untested`, not as a survivor, and the check stays red. Split the PR along the plan's tasks: keep the first tasks,
  re-lay the first PR with `--task <kept ids>` so it holds only those tasks' tests, and move the later tasks' commits to
  a second PR that you open from main once the first merges, laid with `--task <their ids>`, and own both, saying so in
  each. Only a one-task PR that still runs past the cap is a question to the owner, and only the owner may merge it red.
  The owner may answer it by raising that PR's limit, to 45 minutes at most: a line in the PR description, exactly
  `Mutation limit: <N> minutes (<reason>)`, whose reason cites the issue or PR where the owner approved it (#2087). A
  session writes the line only with that approval, and before the push it is for: an edit to a head with a saved result
  runs only the answers, so a push after adding the line starts the full run under the new limit. The check logs the
  limit it used first, with the line's reason, or quotes a line it could not read.
  An edit to the PR description is checked in seconds against the survivors saved by the last full run on the same head,
  with no rerun; where none was saved (that run was cancelled, failed or has not finished), the edit runs the check in
  full.
- **A dark PR** (one whose plan's flag still covers what it changes, as CLAUDE.md's Merging says; a plan's lifting
  PR is not one) reads its plan's flags through the registry, `lit(name, WHERE)` from the
  registry made with `engine/flags.ts`'s factory, never around it, and leaves out what the design's section 2.3 lists: no
  grant to `anon` or `authenticated`, no policy, no trigger on an existing table, no cron schedule, and a new
  edge-function path that refuses while its flag is dark. A deployed build is dark, and tests, stories, the dev server
  and the e2e build are lit; an edge function reads `dev` under Node's test runner or with `KAYFABB_WHERE=dev`
  (`supabase/functions/_shared/where.ts`).
- Never merge, and touch no deployed database, bucket or connector.

## Review, inside this session

1. Per task: a spec reviewer (does the code do what the plan's task says, no less and no more?) and a quality reviewer
   (is it correct, tested, and written like the code around it, and does every string a player reads that it adds or
   changes pass `specs/player-copy.md`?). Each is a subagent, never the task's implementer, with a prompt you write for
   that task: the task's text, the diff, and what to report. The spec review passes before the quality review starts;
   each finding is fixed and that reviewer reads again until it reports none, for at most 3 re-reads; after the third,
   tell the owner what is still open.
2. Poisons: for each check, apply the defect it exists to catch, record the red run in the PR, then make it pass.
3. One final review of the whole branch by a fresh subagent on Opus, never the builder. It starts once the PR is ready
   and CI is green on the head it will read, so a CI fix never buys a second review. Its brief is the PR number, the
   head SHA and "The final review's charter" below, which it reads itself; it carries no account of the build. Its
   record names the head SHA it read and is in the PR with no open blocking finding, as one line
   `Final review read: <40-hex SHA>`. Before it, the PR lists every open design question, numbered, under
   `Design questions`; the reviewer answers none of them, and each goes to the owner.
4. The final review is the last full read of the branch. Any commit after it, a fix or a merge of main, gets a
   **delta review**, and CI green on the new head (`docs/plans/2026-11-03-delta-review-design.md`). The delta
   review is a fresh subagent on Opus, never the builder and never the earlier reviewer resumed: a subagent's cache
   lives five minutes, so a resumed reviewer would write its whole context again. Its brief is the PR number, the
   reviewed head's SHA, the new head's and a link to the review it extends; it carries no account of the fix. It reads
   what changed, not the branch again: each commit since the reviewed head that is not a merge of main
   (`git log -p --no-merges <old>..<new>`), each merge's remerge diff (`git show --remerge-diff <merge>`), the change in
   the PR's own diff between the two heads
   (`diff <(git diff $(git merge-base origin/main <old>) <old>) <(git diff $(git merge-base origin/main <new>) <new>)`),
   and the code each change touches. It checks that each blocking finding of the review it extends is fixed, and reads
   the change against every row of the charter it touches, not only the finding it fixed: a fix is new code. Fix code
   with no red run of its own gets charter item 1. Where the change reaches past what the full review covered (a new
   task, table, migration or job, or a rule changed rather than a defect fixed), the delta reviewer says so with its
   reason and asks for a full final review, which runs as step 3 says. Its record names both SHAs, links the review it
   extends and keeps the coverage table for the rows it read; once no blocking finding is open the
   `Final review read:` line moves to the new head.
5. A final review with no blocking finding ends the build: write its `Final review read:` line and the PR is done.
   Its non-blocking findings, and any earlier review's still unbuilt, are filed as follow-ups (below), never fixed in
   this PR, because each fix buys another review and the PR never lands. Only a blocking finding is fixed here,
   tests first, followed by a delta review of the new head (step 4).

**The final review's charter.** By the final review, the per-task reviewers have held each task to the plan and the
plan's tests have their red runs. The final review is for what neither of those proves. It covers these five, in
order:
1. **The red runs show what they claim.** It reads each recorded red run and asks two things: did the test fail on its
   assertion, not on a missing module, function or fixture; and does it assert the effect a player or a caller sees,
   not that a line of source is present. It reads the acceptance job's run and each line under `## Equivalent mutants`,
   asking of each whether the reason holds. Mutation testing does not reach SQL, so for SQL a changed function with no
   recorded red run is broken by hand in a scratch copy and the suite run; a test that stays green is a finding ("A
   guard that has never been red is not known to work").
2. **What is already there.** What the change does to the Acts, characters, boards and jobs an instance already holds
   when it ships, and on a re-run, a retry or two runs at once. Every state a player can reach this way has its way out
   ("No player is ever stuck").
3. **What the diff triggers.** For each line of this table the diff matches, the rule it brings. A line gains a check
   when one is written and driven red.

   | The diff adds | The rule | Its check |
   |---|---|---|
   | a security definer function | it pins `search_path`, ending in `pg_temp` | |
   | a table | row-level security, and the instance export round-trips it ("Portable by construction") | |
   | a response, payload, Realtime event, presence update or delay | computed from no private fact: not who owns a character, its class, who reacted, or whether an address has an account ("A response never proves a private fact") | |
   | a write to an Act | a new Act beside the old, never an `UPDATE` ("Append-only") | |
   | a way to destroy, hide or overwrite a post | the original survives and can come back ("The System acts; it never destroys what a player wrote") | |
   | a state a player, character or post can be put in | its way out ("No player is ever stuck") | |
   | an import between the engine and an instance | the engine never imports an instance ("KayfaBB never knows which instance it runs") | |
   | a game rule | decided on the server; the client only previews | |
   | a model call | a ledger row priced from the usage block ("Cost is a column, not a report"); its outcome is a choice the code defines | |
   | work done per player, character, thread, Act, reaction or viewer | its cost at a busy instance's scale ("Weigh a design at the scale of a busy instance") | |
   | a fallback, rescue or retry | it retries transport failures only ("Three unrelated timeouts are not a poison pill") | |
   | a validator on a model's output | it trims a bound overshot and rejects only what cannot be repaired ("A validator tighter than the schema") | |
   | an effect drawn on a post | it fills the content area the post is shown in border to border (the post's body in a thread, the ORIGIN box under its band), or leaves it on purpose; the words' box alone is never its container ("An effect fills the post, border to border") | |
   | a card or game effect meant to be tough to get through | its accessible path costs about what the effect costs; the forum around it meets the usual standards ("An accessible path costs what the obstacle costs") | |
   | words a player reads | in character they may bluff; in the player's own log and out of character they are true and plain ("The fiction may lie; the log never does"); words the developer persona speaks follow instances/divided-world/voice/gabe.md | |
4. **Across tasks.** Where one task's code calls or relies on another's, each holds to what the other assumes; each
   per-task reviewer read one task.
5. **The plan's `Review focus`.** Each line of it that concerns this PR, where the plan has any, and on the plan's last
   PR the lines about the whole feature. On a lifting PR (a task carries `Lifts:`) it also checks that the registry
   entry, every read of the flag and every server-side leave-out (grant, policy, trigger, schedule, refusal) are gone or
   granted.

The record opens with a coverage table: one row per item, per table line the diff matched and per `Review focus` line,
each saying what was read or run and its result, `clean` or the ids of its findings. `clean` is a complete answer: a
row with nothing found is never filled with a lesser finding. Findings outside the charter follow under
`Outside the charter`. What blocks: a security hole, a mask that slips (a private fact readable by anyone it is hidden
from), a player's words destroyed, a player left with no way out, and a cost that grows wrongly with a busy instance.
A finding that a check could have caught, of a kind a review has made before, is also proposed in the record as a
check with its poison.

**The round cap.** After two review rounds, a finding that is a question about behavior, not a defect, stops the loop.
Do not build round 3; put the question to the owner, and build the next round only after the answer.

## By eye

A PR with a by-eye or by-ear check shows its pictures or sounds when it opens, so the owner can look while it is fresh.
A dark PR merges once it is green without waiting on them, since nothing a player sees changes; fixes from the look go
to a later PR of the chain. The lifting PR lists every by-eye and by-ear check of the plan under `Design questions` and
waits until each is answered (design, section 2.6). A PR that is not dark, such as a one-PR plan or a plan's lifting PR, waits on its own checks.

## The PR

Open the PR **as a draft on your first push**, so the work is on GitHub from the start, and fill the description in as
the build goes. **Mark it ready before the final review**, once `npm run build -- --without-ui` is green and the
description holds everything but the final review, so CI runs on the head the review will read. Then subscribe to the
PR's events (`subscribe_pr_activity`), leave one check-in 40 minutes out in case an event is lost, and end the turn:
nothing polls and nothing sleeps. A failed job wakes the session: read that job's log, find the root cause, fix it
tests first and push, which starts CI again on the new head. A job cancelled at its time limit with no test failed is
re-run alone, once (`rerun-failed-jobs`); a second cancellation is filed as an issue. When every job is green on the
head, the final review starts. A session with no PR events (a terminal on the owner's machine) waits with a background
until-loop whose timeout is written out, never a foreground `sleep`.

The description opens with `**Owner:** the build session.`, then a line `Session: session_…` (your own id), and
records: each poison with its red run, one item per poison with the red run's output; the final review with the head
SHA it read, as the `Final review read:` line; `Design questions`, each with the owner's answer or its issue; and
`Plan gaps`. It lists a `Closes #N` line for every issue the PR settles. A non-blocking finding becomes a line under a
`Follow-ups` checklist on the plan's issue, or a new issue where there is none; a dead end and a question for the owner
always get their own issue.

The final report is the PR description, not a message: the head SHA, the red runs, the poisons, and what differed from
the plan stay there, where the owner reads them.
