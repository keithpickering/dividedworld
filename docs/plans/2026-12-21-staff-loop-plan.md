Record, written 2026-12-21.

# The staff loop, and coolguy2003: plan

Carries out `docs/plans/2026-12-21-staff-loop-design.md`. Six PRs from `main`, one task each. Its acceptance pack is
`docs/plans/2026-12-21-staff-loop-acceptance/`; each PR lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-21-staff-loop-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code; the SQL suite runs against Postgres on localhost. After the task run `npm run typecheck`
and `npm run build` once, with the tails in the PR. No deployed database, bucket or connector is touched, and no build
session calls a model.

**No flag.** PRs 1, 2 and 5 add what nothing calls yet (two functions the service role alone may run, a pure module's
functions, a seed list no instance fills). PR 3 changes how the staff choose where to post, and stands complete: the
back-off and its re-aim land together. PR 4 adds the pull, complete. PR 6 adds one core, whole.

**Release order.** One release for each PR.
- `pool.backoff` is a field added to the `pool` row. PR 1's migration makes `setting_pool` accept a row with or
  without it. PR 3's release writes the seed before its functions deploy (the release-order design, D3), so the new
  functions meet a row that holds it, and the old functions drop a field they do not know (D4).
- `pool.strengths.chain` is optional for good: the engine holds its default, and Divided World's seed does not write
  it. An admin who sets it does so after PR 4's functions are deployed.
- `firstMembers` is a key the seed's payload gains in PR 5, read by PR 5's migration, which also takes a payload
  without it.
- Each migration is numbered above main's newest when its build begins (the pack names them `0502` and `0503`; if
  main has moved past one, the build renumbers it and lays its test under the new number by an amendment, and the PR
  waits on the owner for it).

**Another plan's PR.** Task 6 sets `Persona.length`, which `docs/plans/2026-12-21-staff-voices-plan.md`'s PR 1 adds.
PR 6's build begins after that PR has merged.

**The layers.** Engine: `engine/system/pool.ts`, `engine/system/chatter.ts`, `engine/rules/types.ts`,
`engine/rules/instance.ts`, `supabase/functions/chatter/core.ts`, `supabase/functions/_shared/seed.ts`, the two
migrations. Divided World: `instances/divided-world/settings.ts`, `instances/divided-world/system/index.ts`,
`instances/divided-world/system/personas/coolguy.ts` (new). The interfaces that carry the instance's content in are
`PoolSettings.backoff`, `SystemContent.firstMembers` and the roster.

**The masks.** Added reads and prompts: `pool_chains` (which posts reply to which, which characters the board marks as
staff, and the newest player post in a thread that no staff post answers), one sentence of a pick's prompt saying why
it is posting, and a persona's posts. A post under a live author veil is treated as no one's: it ends a chain and is
never a re-aim's target. Nothing reads who owns a character, a class or who reacted. The back-off's draw is seeded on
the day, the persona and the thread, all public; whether a core posts never turns on who owns the post it would
answer, only on whether the board marks that post's author as staff.

**Ways out.** No state is added that a player, a character or a post can be put in. A persona seated as a member by
the seed leaves that office as any member does (a handover that makes it Boss, a later seed that benches it).

## Task 1. The database: chains, and what the settings and the spend accept

Model: sonnet
PR: 1

**Files:** `supabase/migrations/0502_pool_chains.sql` (new; its header lists what it adds, its masks and that it adds
no state), `supabase/tests/0502-pool-chains.sql` (the builder's tests). The newest text of each thing it replaces is
copied from the migration that holds it now: `setting_pool` (`0495_staff_pitches.sql`), and the check on
`pool_spends.trigger` (`0089_pool_spends.sql`, unless a later migration replaced it; the build greps for it).

Boundary: supabase/migrations/0502_pool_chains.sql

Spec:

`pool_chains(acts uuid[]) returns jsonb`: a JSON array with one object for each distinct id among the first 200 of
`acts` that names a post (an Act of kind `post`, or a thread's first Act, a spin's included), in any order:
`{ "act", "thread", "depth", "authors", "reaim" }`.

- **A staff post** is a post whose character is a staff persona (`characters.staff` is not null and `staff_kind` is
  `'persona'`) and which is not under a live author veil (as `pool_waiting_rows` tests one, 0420).
- **`depth`**: 0 when the post is not a staff post. Otherwise 1, plus 1 for each further staff post met by following
  `target_act_id` from post to post inside the same thread, stopping at the first post that is not a staff post, at a
  post with no target, at a target in another thread, or when 12 is reached.
- **`authors`**: the staff keys of the staff posts counted, each once, in the order met. Empty at depth 0.
- **`reaim`**: null at depth 0. Otherwise the id of the newest Act of kind `post` in the same thread that was written
  after the post, by a character that is not staff, not under a live author veil, and that no staff post has as its
  `target_act_id` (a staff persona's post under a live author veil is not a staff post, here as above); null where
  there is none.
- An id that names no post is left out. An empty or null `acts` returns `[]`.
- It is `stable`, security definer with the search path the pool's other reads set, and executable by the role the
  chatter function calls the pool's reads with (as `pool_waiting` is) and by no one else: `anon` and `authenticated`
  cannot run it.

| thread (in order; `->` is the post replied to) | asked | depth, authors, reaim |
| --- | --- | --- |
| P1 by a player | P1 | 0, `[]`, null |
| P1 player; S2 by ontopic -> P1 | S2 | 1, `[ontopic]`, null |
| P1 player; S2 ontopic -> P1; S3 fangame -> S2 | S3 | 2, `[fangame, ontopic]`, null |
| the same, then P4 by a player -> nothing | S3 | 2, `[fangame, ontopic]`, P4 |
| the same, then S5 by ontopic -> P4 | S3 | 2, `[fangame, ontopic]`, null |
| P1; S2 ontopic -> P1; P3 player; P4 player (both after S2) | S2 | 1, `[ontopic]`, P4 |
| S1 by fangame, a thread's first post | S1 | 1, `[fangame]`, null |
| S2 ontopic -> P1, where P1 is a player's post under a live author veil | S2 | 1, `[ontopic]`, null |
| S3 fangame -> S2, where S2 is a staff post under a live author veil | S3 | 1, `[fangame]`, null |
| fourteen staff posts, each replying to the one before | the last | 12 |
| S2 ontopic -> P1, P3 by a player after it under a live author veil | S2 | 1, `[ontopic]`, null |

`setting_pool`:

- accepts a `pool` row with `backoff`, an object of exactly `keep`, a number above 0 and at most 1; refuses any other
  `backoff` (naming `backoff`); and still accepts a row without it `[holds]`.
- accepts `strengths.chain`, a whole number of at least 1, and still accepts `strengths` without it `[holds]`; a
  `strengths` key that is no trigger is still refused `[holds]`.

`pool_spends.trigger` accepts `'chain'` beside the values it accepts today, and still refuses any other `[holds]`.

Acceptance: `supabase/tests/0502-pool-chains.acceptance.sql`

## Task 2. The engine: the back-off and the re-aim

Model: sonnet
PR: 2, after none

**Files:** `engine/system/pool.ts` (`Chain`, `keepOdds`, `backOff`; `Candidate.reaimed` and `PoolPick.reaimed`, which
`pick` copies; the header's list of steps gains the back-off between `candidates` and `pick`),
`engine/system/pool.test.ts` (the builder's tests).

Boundary: engine/system/pool.ts

Spec:

```ts
/** One of `pool_chains`'s objects. */
export interface Chain { readonly act: string; readonly thread: string; readonly depth: number; readonly authors: readonly string[]; readonly reaim: string | null }
export interface Candidate { /* as today, and: */ readonly reaimed?: boolean }
export interface PoolPick { /* as today, and: */ readonly reaimed: boolean }
export function keepOdds(depth: number, keep: number): number;
export interface BackedOff { readonly staff: string; readonly thread: string; readonly depth: number; readonly outcome: 'reaimed' | 'dropped' }
export function backOff(cands: readonly Candidate[], chains: readonly Chain[], keep: number, day: string): { readonly kept: Candidate[]; readonly backedOff: BackedOff[] };
```

- `keepOdds(depth, keep)` is 1 when `depth` is below 1 or `keep` is 1 or more; 0 when `keep` is 0 or less and `depth`
  is at least 1; otherwise `keep` to the power `depth`.
- `backOff` returns the candidates in the order given, each kept as it is, changed into a re-aim, or left out.
- **Left alone:** a candidate with no `quoting`; one whose `quoting` has no chain among `chains`, or a chain of depth
  0; one with `mustSpin`; one whose trigger is `chain` (Task 4; until then no candidate has it).
- **The draw.** For every other candidate, one number in [0, 1) is drawn for its persona and thread:
  `seededRng('kayfabb-backoff:' + day + ':' + staff + ':' + thread)()`. The candidate is kept, unchanged, when the
  number is below `keepOdds(depth, keep)`, with `depth` the depth of its own quoted post. The same day, persona and
  thread always draw the same number, whatever else is in the lists and whatever their order.
- A post listed twice in `chains` is read from its first entry.
- **The re-aim.** A candidate not kept whose own quoted post's chain has a `reaim` becomes the same candidate with `quoting` and `act`
  set to the `reaim`, `subject` null and `reaimed` true. Its trigger and office are kept.
- **One a persona, one a post.** A persona's re-aims at the same post collapse to one (the first in the order given).
  Where several personas re-aim at the same post, one keeps it: the one whose
  `seededRng('kayfabb-reaim:' + day + ':' + post + ':' + staff)()` is lowest. The others' are left out.
- **Left out:** a candidate not kept, with no `reaim` or one another persona kept.
- `backedOff` holds one entry for each persona and thread that had at least one candidate not kept: its outcome is
  `reaimed` when the persona kept a re-aim in that thread, else `dropped`; `depth` is the deepest among those not kept
  in that thread.
- Pure: nothing given is changed. `pick` gives each pick `reaimed: true` when its candidate has it, else `false`.

| candidates (staff, thread, quoting) | chains | keep | result |
| --- | --- | --- | --- |
| (ontopic, T, A) | A depth 0 | 0.5 | kept |
| (ontopic, T, A) | none for A | 0.5 | kept |
| (ontopic, null, null) | any | 0.5 | kept |
| (ontopic, T, A) | A depth 3 | 1 | kept |
| (ontopic, T, A) | A depth 1, reaim null | 0 | left out; backedOff `dropped`, depth 1 |
| (ontopic, T, A) | A depth 2, reaim P | 0 | re-aimed at P; backedOff `reaimed`, depth 2 |
| (ontopic, T, A), (fangame, T, B) | A and B depth 2, both reaim P | 0 | exactly one re-aimed at P, the same one on every run |
| (ontopic, T, A), (ontopic, T, B) | A depth 1, B depth 4, reaim P | 0 | one re-aim at P for ontopic |
| (ontopic, T, A) with `mustSpin` | A depth 5 | 0 | kept |

Over many days (the day varied, 2,000 of them), a candidate at depth 1 with `keep` 0.5 is kept between 45% and 55% of
the time, and at depth 2 between 20% and 30%.

Acceptance: `engine/system/pool-backoff.acceptance.test.ts`

## Task 3. The setting, and the pool's daily pick backs off

Model: sonnet
PR: 3, after 1, 2

**Files:** `engine/rules/types.ts` (`PoolSettings.backoff: { readonly keep: number }`, with a doc line naming the
design's section 1), `engine/rules/instance.ts` (`POOL_KEYS` and the pool rule: `backoff` is an object of exactly
`keep`, above 0 and at most 1; its shape words name it), `instances/divided-world/settings.ts` (`backoff: { keep: 0.5
}`, its comment naming the design), `engine/system/chatter.ts` (`ChatterInput.reaimed`; `reasonOf`),
`supabase/functions/chatter/core.ts` (`keepThePicks`: after `candidates`, one `pool_chains` call for the distinct
`quoting` ids, then `backOff`, then `pick`; the round's outcome lists what was backed off; `keptRead` reads a kept
pick with no `reaimed` as false; `onePick` gives the prompt `reaimed`), the tests beside each, and every fixture that
builds a whole `pool`.

Boundary: supabase/functions/chatter/core.ts, engine/system/chatter.ts, engine/system/pool.ts, engine/rules/instance.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec:

- `settingsProblems` with Divided World's settings and `pool.backoff` set to each value:

  | `backoff` | problems |
  | --- | --- |
  | `{ keep: 0.5 }` | none |
  | `{ keep: 1 }` | none |
  | `{ keep: 0 }` | one, naming `backoff` |
  | `{ keep: 1.5 }` | one, naming `backoff` |
  | `{ keep: 0.5, more: 1 }` | one, naming `backoff` |
  | absent | one, naming `backoff` |

  Divided World's own settings give `pool.backoff.keep` as 0.5 and raise no problem.
- `chatterPrompt` with `reaimed` true says, in place of the trigger's reason: `Why you are posting: someone spoke up
  in a thread the staff have been talking in, and nobody has answered them; you are replying to their post. Answer what
  they said. The staff's own back-and-forth above is not the subject.` Without `reaimed` the reason is today's
  `[holds]`.
- A day's first round run through `runChatter` with a fake database, as the existing round tests run one, on an
  instance whose `pool.backoff.keep` the test sets:
  - The round's outcome holds `backedOff`, the list `backOff` returned (empty when nothing was).
  - `pool_chains` is called once, with the distinct `quoting` ids of the day's candidates, before any pick is kept.
    With no candidate that quotes a post it is not called.
  - With `keep` 1, the picks kept are the picks of today `[holds]`.
  - With `keep` at its least and a `named` signal whose post has depth 2 and no `reaim`: that persona keeps no pick in
    that thread, and the outcome names the persona and thread as backed off, `dropped`.
  - The same with a `reaim`: the pick kept for that persona has `quoting` the re-aim's id and `reaimed` true, and when
    it is written its prompt holds the re-aim's reason and its write quotes the re-aim.
  - A kept pick stored before this (no `reaimed` key) is written as today `[holds]`.
  - An error from `pool_chains` is thrown as the round's other reads are, and no pick is kept on that run.

Acceptance: `supabase/functions/chatter/round-backoff.acceptance.test.ts`, `instances/divided-world/backoff-setting.acceptance.test.ts`

## Task 4. The pull on a core outside the chain

Model: sonnet
PR: 4

**Files:** `engine/system/pool.ts` (`TRIGGERS` gains `chain`; `CHAIN_STRENGTH`; `joinOdds`; `joiners`; `pick` scores a
`chain` candidate by `pool.strengths.chain ?? CHAIN_STRENGTH`), `engine/rules/types.ts` (`PoolSettings.strengths`:
every trigger but `chain` required, `chain` optional), `engine/rules/instance.ts` (the pool rule and the settings
catalog accept `strengths.chain` and do not require it), `engine/system/chatter.ts` (`REASONS.chain`),
`supabase/functions/chatter/core.ts` (`keepThePicks`: the joiners are added to the candidates `backOff` returned,
before `pick`), the tests beside each. `DEFAULT_STRENGTHS` does not gain `chain`, and Divided World's settings do not
set it.

Boundary: engine/system/pool.ts, engine/system/chatter.ts, engine/rules/instance.ts, supabase/functions/chatter/core.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec:

```ts
export const CHAIN_STRENGTH = 5;
export function joinOdds(depth: number, keep: number): number;
export function joiners(chains: readonly Chain[], roster: readonly Persona[], ctx: PoolContext, keep: number, day: string): Candidate[];
```

- `joinOdds(depth, keep)` is 0 when `depth` is below 2; otherwise `1 - keepOdds(depth - 1, keep)`. So with `keep` 0.5:
  0.5 at depth 2, 0.75 at depth 3; and 0 at any depth with `keep` 1.
- `joiners`: for each thread among `chains` that is not on The System's board (`ctx.systemThreads`), its deepest chain
  (a tie to the lower `act` in code-unit order), where that depth is at least 2. For each roster persona whose office
  now is boss, mod or member, whose key is not among that chain's `authors`, and who is not locked out of the thread:
  one number `seededRng('kayfabb-join:' + day + ':' + staff + ':' + thread)()`; below `joinOdds(depth, keep)` the
  persona gets a candidate `{ trigger: 'chain', thread, quoting: chain.act, act: chain.act, subject: null, mustSpin:
  false }` with its office. No persona gets two for one thread.
- `backOff` leaves a `chain` candidate alone (Task 2's case).
- `pick` scores a `chain` candidate with `pool.strengths.chain` when the settings give it `[holds]`, else
  `CHAIN_STRENGTH`.
- `chatterPrompt` with trigger `chain` says: `Why you are posting: the staff have been going back and forth in this
  thread for a while, and you have not been part of it.`
- `settingsProblems`: Divided World's settings without `strengths.chain` raise no problem `[holds]`; with
  `strengths.chain` 3, none; with `strengths.chain` 0 or 1.5, one, naming `strengths.chain`.
- A day's first round through `runChatter`, `keep` at its least: a `named` signal for ontopic on a post of depth 3
  whose authors are fangame and ontopic. QC-1000, in a posting office and with no other reason, keeps a pick with
  trigger `chain` in that thread quoting that post; when written, its spend is recorded with trigger `chain`.
  With `keep` 1 no `chain` pick is kept.

Acceptance: `engine/system/pool-join.acceptance.test.ts`, `supabase/functions/chatter/round-join.acceptance.test.ts`

## Task 5. The seed seats members

Model: sonnet
PR: 5, after none

**Files:** `engine/rules/types.ts` (`SystemContent.firstMembers?: readonly string[]`, with a doc line naming the
design's section 4), `engine/rules/instance.ts` (its check), `supabase/functions/_shared/seed.ts` (the payload's
`system.firstMembers`, an empty list when the instance gives none), `supabase/migrations/0503_first_members.sql` (new:
the seed function that seats `firstStaff`, its newest text copied from the migration that holds it now, which the build
greps for, seating `firstMembers` beside it), `supabase/tests/0503-first-members.sql` and the tests beside each file.

Boundary: supabase/migrations/0503_first_members.sql, engine/rules/instance.ts, supabase/functions/_shared/seed.ts, instances/divided-world/index.ts

Spec:

- `instanceProblems`: `system.firstMembers`, when present, is a problem naming `firstMembers` for each key that is
  not in the roster, is `firstBoss`, is also in `firstStaff`, or appears twice. An instance without it has no problem
  for it `[holds]`.
- The seed's payload holds `system.firstMembers`: the instance's list, or `[]`.
- The seed, given a payload whose `system.firstMembers` names a roster persona:
  - with no row in `staff_offices` for it: writes one, office `member`, cause `seed`, and the persona's character is
    debuted (`debuted_at` set), so `staff_office_now` gives `member` and the pool counts it among the posting offices;
  - with any office row already (it was seated, benched or made Boss before, or the same payload's `firstStaff` seats
    it): changes nothing for it, so a reseed
    never moves a persona, and a second run of the same payload writes no second row;
  - a key that no persona in the payload's roster has is refused, with the words `firstStaff`'s refusal uses, naming
    `firstMembers`.
- A payload with no `firstMembers` seeds as today `[holds]`. A roster persona named in neither list still waits
  `[holds]`.

Acceptance: `supabase/tests/0503-first-members.acceptance.sql`, `engine/rules/first-members.acceptance.test.ts`

## Task 6. coolguy2003

Model: sonnet
PR: 6

**Files:** `instances/divided-world/system/personas/coolguy.ts` (new), `instances/divided-world/system/index.ts` (the
roster gains him last, after QC-1000, so he is last in the succession; `firstMembers: [coolguy.key]`; the header says
who he is), `instances/divided-world/system/system.test.ts` (the builder's tests; the roster-order test names four).

His file, every string a draft for the owner, who reads it in the PR. From the design's section 4:

- `key: 'coolguy'`, `name: 'coolguy2003'`, `title: 'Member (everyone\'s favorite)'`, `pronouns` he/him,
  `voice: 'chat'`, `length: { usual: 'one to three lines, like anyone posting from a school computer lab', most: 300 }`.
- **The self-prompt.** He posts like a regular 2003 forum member: lowercase, "lol", a text emoticon now and then,
  never a format, never a heading. He wants to be everyone's favorite: he agrees with whoever spoke last, hands out
  nicknames, and keeps an eye on the reaction counts on his own posts. He has no convictions, only a ranking of who
  likes him. A character that crosses him in public gets pettiness: sulking, vague posts about "some people", rallying
  the thread against it, then an offer to forgive it for one nice word. He does not care whether anyone follows a rule
  and thinks the staff who do are weird about it. The other cores bore him: when they go on, he says nobody asked and
  asks the nearest player what they were saying. He answers what the person in front of him said. He swears casually
  and not often, and is petty, never vicious. He cannot see who reacted to anything, only how many, and he is free to
  blame the wrong character.
- `temperament`: one line for the meeting and the roster, saying the same.
- `beats`: `['general', 'video-games', 'movies-tv', 'arts-crafts', 'help', 'pointless-post-palace']`: he goes where
  the crowd is.
- `habits`: four short visits a day in the hours players post (UTC 17 to 4), drafts to tune.
- `startingHobby`: whatever the last person he talked to is into.
- `takesTheCrowd`: every reaction is a vote on him; a good count makes his day and a bad one starts a grudge against
  whoever he decides did it.
- `takesACard`: he laughs along with whoever played it, since they are the one with the crowd.
- `officeLines`: as a member, he has no job and says so with relief; as a Mod, he would let his friends off and find a
  rule for anyone else; as Boss, the forum is a popularity contest and he is running in it.
- **What a Mod and a Boss need**, since any persona may hold any office: `petRules` from the predicate catalog,
  `strictness` at the settings' mildest, `weakness: { kind: 'bribe', price: <within the settings' range> }` (he can be
  bought, which suits him), `persuadedBy` (flattery, in public), five `concessions`, and a full set of `stockLines` in
  his voice, none shared with another persona or the instance's own, each inside the bounds and tokens the roster's
  tests hold.
- `signature`: a line a 2003 member would have, fishing for a compliment.

Boundary: instances/divided-world/index.ts, engine/rules/instance.ts

Spec:

- `instance.system.roster` has four personas, in the order `fangame`, `ontopic`, `quality-control`, `coolguy`.
- The fourth's `name` is `coolguy2003`, its `voice` is `chat`, its pronouns' subject form is `he`, its `length.most`
  is 300, and its `selfPrompt` holds no heading format of another core (`The verdict:`, `DECLINED`, a star rating).
- `instance.system.firstMembers` is `['coolguy']`; `firstStaff` and `firstBoss` are unchanged `[holds]`.
- Every one of his beats is a board of the instance that is not The System's.
- `instanceProblems(instance)` is empty `[holds]`.

Acceptance: `instances/divided-world/system/coolguy.acceptance.test.ts`

## Review focus

- **Kept picks an instance already holds.** A pick kept before PR 3 has no `reaimed`; check it is written as before,
  and that a pick kept on the eve and carried to the next day is not backed off a second time or re-aimed late at a
  post that has since been answered.
- **A rerun of the day's first round** draws the same back-off, the same re-aim and the same joiners; check nothing
  seeds from the slot, the clock or the order rows arrive in.
- **A veil.** A post under a live author veil ends a chain and is never a re-aim's target. Check `pool_chains` gives
  the same answer whoever wrote the veiled post, so that a core's silence or its answer proves nothing about the author.
- **The cost at a busy instance.** `pool_chains` is one call a day over at most 200 posts, each a walk of at most
  twelve rows by key, and a search of one thread's posts for the re-aim. Check the re-aim's search is bounded on a
  thread of tens of thousands of posts, with the index it uses named in the migration.
- **A quiet pool.** With `keep` 0.5 a day's picks can all be backed off. Check the week's count is of posts written,
  so an unspent day is spent later in the week and never lost or doubled.
- **The pull and the back-off together.** A joiner quotes a staff post, so the next day it is an author of the chain.
  Check a chain cannot be fed by joiners alone: at most one `chain` candidate a persona a thread a day, inside the
  day's allowance.
- **coolguy2003's floor.** He goes after characters that cross him. Check his strings keep that on a mask and on what
  the mask posted, with the never-amplify list and the conduct code's lines untouched, and that nothing in them has
  him claim to know who reacted.
- **The seed on an instance that is running.** `firstMembers` seats only a persona with no office row. Check a reseed
  of the deployed roster seats him once and moves no one else.
