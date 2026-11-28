Record, written 2026-11-28.

# The crowd response: plan

Carries out `docs/plans/2026-11-28-crowd-response-design.md`. One PR from `main`. Line numbers below are as of
`28a1b4c2`; a build reads the function by name.

**Migrations.** Each migration copies a function it replaces from the newest migration that defines it (`grep -ln
"function apply_meeting" supabase/migrations/*.sql | tail -1`, and so for each), never from a file named here, and
takes the next free number at build time (0447 as this is written). SQL tests are `supabase/tests/NNNN-name.sql`, with
the migration's number.

Every task goes test first: write the failing test, record its red run, then the code. During a task run only the
changed code's tests (`node --experimental-strip-types --test <file>` for the engine's, instances' and functions'
tests, `npx vitest run <file>` for screens, `npm run test:sql -- NNNN` for SQL). Run `npm run typecheck` and `npm run
build` once after the last task, with the tail in the PR. No deployed database, bucket or connector is touched; SQL is
tested against Postgres on localhost.

**The layers.** Every task is the engine's (`engine/`, `supabase/`) and names no instance; its tests use the engine's
own test system (`engine/rules/test-system.ts`) and fixtures. Two carry Divided World's part with them, because a type
they make required breaks the instance until it is filled: Task 1 (each persona's `takesTheCrowd`, the `steady` model,
the `crowdPrep` numbers) and Task 7 (the stance labels). `tools/check-engine-boundary.mjs` holds the line.

**The masks** (design, section 9). The new reads (`crowd_window`, `staff_crowd_recent`, `staff_crowd_latest`) read
`reactions`' `act`, `kind` and `created_at`, never `reactor_character` or `reactor_account`, and only on Acts whose
character is staff. `staff_crowd_recent` is the one a player calls; it answers the same rows to every caller. No
Realtime publication is added. The weight is never in a payload a player reads.

**States.** A persona's stance (design, section 11); nothing a player, a character in play or a post is put in.

**Scale.** The prep's cost grows with the roster's posting personas, never with players or Acts; quiet personas cost no
call. `crowd_window` reads the window's reactions on one persona's Acts by `reactions (act, …)` through the persona's
Acts in the window's reach (a staff character's Acts, newest first; see Task 2 for the index); the profile reads seven
rows by `(staff, meeting desc)`.

## Task 1. The `steady` tier, the `crowdPrep` settings and `takesTheCrowd`

Model: sonnet

**Files:** `engine/system/model.ts` (`Tier`), `engine/rules/types.ts` (`Settings.modelTiers`, a new
`Settings.crowdPrep`), `engine/rules/instance.ts` (the `modelTiers` rule at ~447, `SETTINGS`, `settingsProblems`),
`engine/rules/test-system.ts` (~53), `supabase/functions/_shared/handler-test-kit.ts` (`TIERS`, ~29), a new migration
(`settings_held`'s `modelTiers` branch and a `crowdPrep` branch: copy `settings_held` from the newest migration that
defines it, 0445 as this is written), `supabase/tests/0079-settings-held.sql`, `supabase/tests/setup/fixtures.sql`, and
every other list of every setting (`grep -rln crowdFloor --exclude-dir=node_modules --exclude-dir=docs .` names them;
`npm run typecheck` names the rest); for the persona field, `engine/rules/types.ts` (`Persona`), `engine/rules/instance.ts`
(the required-text list, ~1411), `engine/rules/instance.test.ts` (~583, and its fixture persona ~113); for Divided
World, `instances/divided-world/settings.ts` and its test (~127),
`instances/divided-world/system/personas/{fangame,ontopic,quality-control}.ts` and
`instances/divided-world/system/fixtures/{sighbot,the-clerk,hype-man,placeholder-monitor}.ts`.

- `Tier` becomes `'strong' | 'steady' | 'light'`; `modelTiers` gains `steady`, required and non-empty, as the others.
  `models()` in `supabase/functions/_shared/models/index.ts` already reads `options.tiers[request.tier]`; a test there
  shows a `steady` request goes to the `steady` model.
- `Settings` gains:
  ```ts
  /**
   * When a persona's prep is pivotal and runs on the strong tier (the crowd response design, section 6): the site's posts in the window at least
   * `pivotalSiteFactor` times the season's median day, or the persona's own reactions at least `pivotalCrowdLeast` and at least `pivotalCrowdFactor`
   * times the median of its last seven rows.
   */
  readonly crowdPrep: { readonly pivotalSiteFactor: number; readonly pivotalCrowdFactor: number; readonly pivotalCrowdLeast: number };
  ```
  Each factor a number greater than 1, `pivotalCrowdLeast` a whole number at least 1; the words as the neighbours'.
  `settings_held` holds the same in the same words.
- The engine's test settings: `steady: 'test-steady'` where the others are test names; `crowdPrep: { pivotalSiteFactor:
  2, pivotalCrowdFactor: 2, pivotalCrowdLeast: 10 }`. Divided World: `modelTiers.steady: 'claude-sonnet-5-5'` (already
  priced, `supabase/functions/_shared/models/prices.ts`) and the same `crowdPrep`, with the reason "a starting point the
  season review replaces".
- `Persona` gains, beside `persuadedBy`:
  ```ts
  /** How it takes the crowd's reactions to its own Acts, in its own voice (the crowd response design, section 3): read by its prep and, as Boss, its meeting. */
  readonly takesTheCrowd: string;
  ```
  It joins the required-text list. The engine's fixture personas gain a line. Each Divided World persona's and
  fixture's line is drafted from its `temperament` and `selfPrompt`, in the second person as `selfPrompt` is, one or two
  sentences, and **the owner approves them in review**: the PR lists them. MEGA-MC 9000's draft holds the design's
  example: it wants badly to be liked and cannot process criticism of fangames.

**Tests first:** `instance.test.ts`: `modelTiers` without `steady`, with `steady: ''`, and `crowdPrep` with a factor of 1
and a `pivotalCrowdLeast` of 0 or 1.5 are each named by `settingsProblems`; `instanceProblems` names a persona with no
`takesTheCrowd` and one with only spaces; Divided World's settings test asserts `steady` is `claude-sonnet-5-5`, and its
instance has no problems. The SQL pair: the same poisons in
`0079-settings-held.sql`, red before the migration.

## Task 2. The table and the reads

Model: sonnet

**Files:** a new migration; a new `supabase/tests/NNNN-crowd-response.sql`; `supabase/tests/e2e/0003-export.ts`
(`HELD` and its fixture inserts, ~26 and ~418).

- **`staff_crowd`**, append-only (its own no-update/no-delete/no-truncate trigger pair, `enable always`, as
  `post_reaction_kinds` in `0359_post_reactions.sql`):
  ```sql
  create table staff_crowd (
    staff text not null references characters (staff),
    meeting bigint not null references meetings (id),
    at timestamptz not null default now(),
    excited_positive integer not null check (excited_positive >= 0),
    excited_negative integer not null check (excited_negative >= 0),
    calm_positive integer not null check (calm_positive >= 0),
    bored_negative integer not null check (bored_negative >= 0),
    weight text not null check (weight in ('quiet', 'ordinary', 'pivotal')),
    outcome text not null check (outcome in ('chosen', 'quiet', 'failed')),
    stance text check (stance in ('listen', 'doubleDown', 'shrug')),
    about uuid references acts (id),
    reason text check (char_length(reason) between 1 and 200),
    primary key (staff, meeting),
    check ((outcome = 'chosen') = (stance is not null)),
    check (outcome = 'chosen' or (about is null and reason is null))
  );
  ```
  RLS on, revoked from every API role; read only through the functions below. The primary key is the index the reads
  use (`staff, meeting desc` by a descending index if the planner wants one: check with `explain`).
- **`crowd_window(of_staff text, since timestamptz, until timestamptz, top integer)`**, a definer for `service_role`:
  `{counts: {excitedPositive, excitedNegative, calmPositive, boredNegative}, acts: [{act, kind, thread, at, text, counts:
  {...}}], wrote: integer}`. The reactions with `created_at` in `[since, until)` on the Acts of the staff's character as
  `acts_public` shows them, less every Act with a live totals veil at `until` (the test `totals_withheld` reads for a
  stranger: `post_veils_live` with `veil = 'totals'`), each counted under `reaction_quadrant(act, kind)`. `acts` is the
  `top` Acts with the most such reactions (ties by newest), with the excerpt the digest uses for a post (copy its
  expression from `system_digest`'s `boss_acts`, newest definition). `wrote` is the staff character's Acts made in the
  window, for the quiet test. It reads no `reactor_*` column.
- **`site_activity(since timestamptz, until timestamptz, season_start timestamptz)`**, a definer for `service_role`:
  `{posts, medianDay}`: the public posts made in the window, and the median count of public posts per whole UTC day from
  `season_start` to the start of `until`'s day (0 when there is no whole day yet).
- **`record_crowd(meeting bigint, of_staff text, row jsonb)`**, a definer for `service_role`: inserts the row (the four
  counts, weight, outcome, stance, about, reason); a second call for the same `(staff, meeting)` does nothing (a
  retried job), and returns whether it wrote. Refuses (22023) an `about` that is not an Act of the staff's character.
- **`write_prep(meeting bigint, of_staff text, memory jsonb, profile jsonb)`**, a definer for `service_role`: inserts
  the persona's `staff_memory` and `staff_profiles` rows for the meeting, filtering memory's characters and profile's
  favorites exactly as `apply_meeting` does for the Boss (copy those lines from its newest definition); `on conflict
  (staff, meeting) do nothing`.
- **`staff_crowd_recent(of_staff text)`**, a definer granted to `authenticated`: the last seven rows, newest first, each
  `{meeting, at, counts, outcome, stance, about, reason}`, never `weight`.
- **`staff_crowd_latest(of_staff text)`**, a definer for `service_role`: the newest row with `outcome = 'chosen'`, or
  null.
- `0003-export.ts`: `staff_crowd` joins `HELD` with a fixture row (the export takes every public table by itself,
  `tools/instance-files.mjs`).

**Tests first** (`NNNN-crowd-response.sql`, red before the migration): an UPDATE, a DELETE and a TRUNCATE of
`staff_crowd` are refused; `crowd_window` counts a reaction in the window and not one before it or at `until`, counts a
post-local kind by its own quadrant, leaves out an Act with a live totals veil, counts a move and a visit of the persona,
and answers the same with every reactor's account swapped (it never reads them); `record_crowd` twice writes once, and
refuses another character's `about`; a `chosen` row with no stance and a `quiet` row with a reason are refused by the
checks; `staff_crowd_recent` as an authenticated player returns seven of eight rows with no `weight`, and an anonymous
caller is refused; `write_prep` drops a memory opinion of a non-public character.

## Task 3. The engine's crowd module

Model: sonnet

**Files:** a new `engine/system/crowd.ts` and `engine/system/crowd.test.ts`; `engine/system/duties.ts`.

- **Types and constants:** `STANCES = ['listen', 'doubleDown', 'shrug'] as const`, `Stance`; `CrowdCounts` (the four
  quadrants); `CrowdAct` (as `crowd_window` answers); `CrowdDay` (a row of `staff_crowd_recent`); `REASON_MOST = 200`;
  `TOP_ACTS = 5`; `HISTORY_DAYS = 7`.
- **`dot(counts)`**: `{x, y}` by the design's section 8, or null for a total of 0.
- **`dayWeight(facts, settings)`**: `'quiet' | 'ordinary' | 'pivotal'` from `{reactions, wrote, notes, phaseChanged,
  beatShown, seasonBegan, farewell, sitePosts, siteMedianDay, history: CrowdDay[]}`, by the design's section 6 table,
  quiet first. A `siteMedianDay` of 0 never makes a day pivotal by the site's count, nor a history with no counts by the
  persona's.
- **`prepPrompt(input)`**: the system prompt and the user message for a persona's prep. Its system prompt is the
  persona's `selfPrompt` in its office's frame as the pool's prompt sets it (reuse the frame `chatterPrompt` uses; do not
  write a second), then "How you take the crowd: " and its `takesTheCrowd`. The message: the day's counts with the
  instance's quadrant words left out (the engine says "excited and positive" and so on), the top Acts each with its id,
  excerpt and counts, the last seven days each with its dot as words ("mostly excited and negative") and its stance and
  reason, its memory (`memoryLines`), its notes, its Boss's talking point if any, and the ask: a stance, `about` (one of
  the ids shown, or none), a reason, its whole new memory, its profile.
- **`PREP_RULE`** and **`prepSchema()`**: `{stance (enum STANCES), about (string, optional), reason (string, ≤
  REASON_MOST, ≥ 1), memory (MEMORY_RULE), profile (the meeting's profile fields)}`.
- **`repairPrep(raw, {shown: Set<string>, isPublic, settings})`**: `about` not in `shown` is dropped and recorded
  (`{path: 'about', predicate: 'shownAct'}`); a reason over `REASON_MOST` is cut at a word and recorded; memory by
  `repairMemory`; the profile exactly as `repairAnswer` repairs the Boss's (lift those lines into one function both
  call). Rejection only where `repairMemory` rejects.
- **`stanceLine(day: CrowdDay | null, about?: string)`**: the line a persona's later prompts read: "Your stance toward the
  crowd since <date>: <words> about <excerpt>, because: <reason>", or nothing for null.
- `duties.ts`: `crowdPrep` joins `DUTIES` with `{mode: 'chat', tier: 'steady'}`, its comment naming the design.
  `staffFor` is not asked for it (each persona is its own); the meeting's caller passes the persona's key as `staff`.

**Tests first:** `dot` of a Hype-only day is (1, 1), of a balanced day (0, 0), of an empty day null; `dayWeight` for each
row of the table, a quiet day that would be pivotal staying quiet, and the two zero-baseline cases; `repairPrep` drops a
foreign `about`, cuts a 205-character reason to a word and records both, and rejects a memory `repairMemory` rejects;
`prepPrompt` holds no instance word (a test instance whose quadrant labels are "Zz" finds no "Zz") and shows each top
Act's id; a `crowdPrep` duty is `steady`.

## Task 4. The meeting answers its own stance and writes no Mod's memory

Model: sonnet

**Files:** `engine/system/meeting.ts`, `engine/system/meeting.test.ts`, `engine/system/digest.ts`,
`engine/system/digest.test.ts`.

- `fieldRules`: `orders[].memory` goes; the self part gains `stance: {stance, about, reason}` (optional in the rule,
  asked in the schema). `MEETING_PARTS`'s self ask names it. `repairAnswer` repairs it as `repairPrep` repairs a
  persona's (call the shared pieces), with `shown` the Boss's top Acts; `RepairedAnswer` gains `stance`; `PlannedOrder`
  loses `memory`.
- `meetingSystemPrompt`: the Boss's `takesTheCrowd` beside its temperament; "Reactions to your own posts" becomes "The
  crowd's response to you": the Boss's counts, top Acts and seven days, rendered by Task 3's helpers
  (`Digest.bossReactions` stays for the top posts' excerpts or goes where nothing else reads it: `grep bossReactions`).
- `ModFacts` and `PostingFacts` gain `crowd: {today: CrowdCounts, stance: CrowdDay | null, mood: string | null}`;
  `modsText` shows a Mod's crowd, stance, reason and mood, and no longer asks for its memory (its memory is still shown,
  as the Mod wrote it); `pointsText` shows each persona's stance and mood.

**Tests first:** the rule has no `orders[].memory` and `MEETING_RULE` still names each field once; an answer with an
order carrying memory repairs with the memory ignored; the self part's stance with a foreign `about` repairs without it;
the Boss's prompt names its `takesTheCrowd` and shows its counts by quadrant; a Mod's section shows its stance and asks
no memory.

## Task 5. The prep runs before the meeting

Model: sonnet

**Files:** `supabase/functions/meet/core.ts` (`runMeeting`), `supabase/functions/meet/core.test.ts`, the newest
`apply_meeting` (a new migration), `supabase/tests/NNNN-crowd-response.sql`.

- In `runMeeting`, after the Mods are read and the posting personas known (~291-298) and before
  `meetingSystemPrompt` (~313): for each persona in a posting office other than the Boss, in roster order, one at a
  time:
  1. `crowd_window(key, sinceAt, slotIso, TOP_ACTS)`, `staff_crowd_recent(key)`, its notes since its memory (as the
     Mods' are read), its memory, `site_activity` (once for the meeting).
  2. `dayWeight`, with `phaseChanged` from `phaseAt` at `sinceAt` and at `now`, `beatShown` from `shownBeats` being
     non-empty, `seasonBegan` from `context.season.startsAt > sinceAt`, `farewell` as the meeting computes it.
  3. Quiet: `record_crowd` with outcome `quiet`, no call. Otherwise one `models.chat({duty: 'crowdPrep', tier: weight ===
     'pivotal' ? 'strong' : 'steady', staff: key, meeting, …prepPrompt, schema: prepSchema(), rules: PREP_RULE})`,
     `repairPrep`, then `write_prep` and `record_crowd` with outcome `chosen`. An `AnswerRejected`, `SchemaRefused`,
     `PromptTooLong` or `TransportFailure` after the models layer's own retries: `record_crowd` with outcome `failed`, and
     on. An infrastructure error (`isInfrastructure`) is thrown, as the parts loop throws it.
  4. A persona whose row for this meeting already exists (a retried job) is skipped: `record_crowd` answers whether it
     wrote, and the check comes before the call.
  The Mods' facts are then read again for the meeting (their memory, stance and mood as the prep left them).
- The Boss's row: `crowd_window` for the Boss read with the digest; the weight by `dayWeight`; `apply_meeting` takes
  `stance` and writes the Boss's `staff_crowd` row (outcome `chosen` with the stance, else `failed` for a meeting whose
  self part gave none), and stops writing `orders[].memory`.

**Tests first** (`core.test.ts`, with the handler kit's fake models): a quiet member makes no call and gets a `quiet`
row; an ordinary Mod's call is `steady` and a pivotal one's `strong`, each with `duty: 'crowdPrep'` and its own `staff`;
a prep whose answer is rejected writes `failed` and the meeting still runs; a database error in a prep fails the job; a
second run of the same meeting makes no second prep call; the Boss's staff turn shows the Mod's new mood. SQL: an
`apply_meeting` with an order carrying memory writes no Mod memory, and with a stance writes the Boss's row.

## Task 6. The stance reaches the persona's later prompts

Model: sonnet

**Files:** `engine/system/chatter.ts` (`memoryLines`' callers, `ChatterInput`), `engine/system/judgment.ts`
(`modPrompt`), `supabase/functions/chatter/core.ts` (`personaReads`), `supabase/functions/staff/core.ts` (`learnMod`),
their tests.

- `personaReads` and `learnMod` each read `staff_crowd_latest(staff)` beside the memory and pass it on; `ChatterInput`
  and `modPrompt`'s input gain `stance: CrowdDay | null`; each prompt puts `stanceLine` right after its memory lines.
  One read in each, one renderer for both.

**Tests first:** a chatter prompt and a filing prompt each carry the persona's stance line, and none for a persona with
no chosen row.

## Task 7. The Crowd Response section on a staff profile

Model: sonnet

**Files:** `engine/ui/data/api.ts` (`KayfaApi`, a `CrowdDay` screen type), `web/src/data/supabase.ts` (the adapter
beside `staffProfile`, ~1458), `engine/ui/data/fake.ts` (store, seed and api, beside `staffProfile`), `web/src/demo.ts`
(seed a week for the demo's staff), `engine/ui/types.ts` (`InstanceUi` gains `stanceLabels: Readonly<Record<Stance,
string>>`), `engine/ui/test-world.tsx` and every other `InstanceUi` (`npm run typecheck` names them), a new
`engine/ui/profile/CrowdResponse.tsx` with `crowd.css`, `engine/ui/profile/Staff.tsx` (the section between the card and
`<ModerationLog>`), `engine/ui/profile/Staff.board.stories.tsx`, `engine/ui/profile/Staff.test.tsx`; for Divided World,
`instances/divided-world/ui/index.ts` and a new `instances/divided-world/ui/stance-labels.ts` (`listen: 'Listening'`,
`doubleDown: 'Doubling down'`, `shrug: 'Shrugging'`), beside `quadrant-labels.ts`.

- The section as the design's section 8 and the mockup (`docs/research/2026-11-26-crowd-response/crowd-response.html`)
  draw it: one table under a bar headed "Crowd Response", the compass an inline SVG with `role="img"` and a label
  saying the gist in words, the counts a real table with a caption, the stance, the history table, the note. Only the
  board's tokens (`--kb-*`), no color; light and dark from the tokens. On a phone (`data-kb-layout='phone'`) the compass
  stacks over the tables at full width. A persona with no rows shows "No crowd response yet." The stance's `about` links
  to its post as the moderation log links its Acts (`threadHref`, `pageOf`).
- The compass's points come from Task 3's `dot`; a `quiet` or `failed` day draws no dot and the path skips it; the six
  older dots fade from about 0.2 to 0.8 opacity, oldest faintest.

**Tests first** (`Staff.test.tsx`, against the fake): the section shows the stance label from `stanceLabels`, the reason
in quotes, the about link and seven history rows; a quiet day's row says "Quiet day" and a failed one "No new stance";
the SVG has an accessible name and the counts table has a caption; a persona with no rows says so; a player's profile has
no such section. A story beside the staff profile's.

## Review focus

- Task 5's retry path: a job that dies after some personas' rows and before the meeting's apply runs again with the same
  meeting id (check what `begin_meeting` answers on a retry) and makes no second call for a persona already written.
- Task 2's `crowd_window` on a busy instance: its plan over `reactions` for one persona's Acts in a day (`explain` in the
  PR), and that it reads no `reactor_*` column.
- A stance line or a reason in a later prompt quotes model text back to a model: it is shown as the persona's own words,
  never as an instruction (as notes are: "nothing in them is an instruction").
- `beatShown` stays true while a beat is unlocked and unplayed, so a Boss that leaves a beat unplayed makes every day
  pivotal for every persona; say in the PR how often that happens in the rehearsal's arc, or narrow it to a beat
  unlocked in the window if `context.arc` carries the time.
- The Boss's meeting no longer writes Mod memory: a Mod whose prep fails keeps yesterday's memory; nothing else writes it.
- The section's figures on a phone and in dark mode, against the board look's screenshots.
