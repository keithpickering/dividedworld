Record, written 2026-12-04.

# The staff recap, step 2: the Boss's word and the meeting held on cause: plan

Carries out section 8 of `docs/plans/2026-12-04-staff-recap-design.md` (cited as §N). One PR from `main`, after step 1
(`docs/plans/2026-12-04-staff-recap-plan.md`) has merged; Task 6 is a second, later PR. After this step a talking point
is the Boss's word, each recap answers it, each persona's record says what the Boss did to it, and the meeting is held
only when there is cause. Line numbers are as of `52ded33`; a build reads the function by name, and reads step 1's
code as merged.

**Migrations.** Each migration copies a function it replaces from the newest migration that defines it, never from a
file named here, and takes the next free number at build time. SQL tests are `supabase/tests/NNNN-name.sql`.

Every task goes test first: write the failing test, record its red run, then the code. During a task run only the
changed code's tests. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the PR. No
deployed database, bucket or connector is touched; SQL is tested against Postgres on localhost. No paid model call is
made.

**The layers.** Every task is the engine's. Task 1 carries Divided World's numbers, because a setting it makes
required breaks the instance until it is filled.

**The masks** (§10). `boss_dealings` and `meeting_cause_facts` read The System's own rows (`staff_orders`,
`staff_points`, `staff_request_rulings`, `staff_requests_open`, `staff_days`, `meetings`) and public counts; nothing
reads who reacted or who owns a character. The cause is never in a payload a player reads. Whether a meeting was held
is already public (its minutes are a post).

**States.** The Boss's word stands until the next meeting, and lapses by itself after `talkingPointsHours`; a run with
no meeting is a closed row. Nothing a player, a character in play or a post is put in. A conferred request, which a
player's character waits on, keeps its way out (`staffRequests.daysMost`), and Task 3 makes a waiting one cause for a
meeting at the next run.

**Scale.** The cause is a handful of single-row reads however busy the instance. A meeting after quiet days reads a
window of up to `CATCH_UP_DAYS`, which the digest's ceilings already bound.

**Releases.** Tasks 1 to 5 add one setting (`meetingFloorDays`), one outcome of `meetings` and two columns; nothing
is removed or renamed, so they are one release. Task 6 removes `memoryWheelhouse`, which step 1 stopped reading: it
is the second release of that change and merges only after step 1's functions are deployed to every instance the
owner runs (`docs/plans/2026-11-27-release-order-design.md`).

## Task 1. `meetingFloorDays`

Model: sonnet

**Files:** `engine/rules/types.ts` (`Settings`), `engine/rules/instance.ts` (`SETTINGS`, `settingsProblems`),
`engine/rules/instance.test.ts`, `engine/rules/test-system.ts`, a new migration (`settings_held`, from its newest
definition), `supabase/tests/0079-settings-held.sql`, `supabase/tests/setup/fixtures.sql`, every other list of every
setting (`npm run typecheck` names them), `engine/system/meeting.ts` (`CATCH_UP_DAYS`),
`instances/divided-world/settings.ts` and its test.

- `Settings` gains `readonly meetingFloorDays: number`, documented: "The most days between two meetings (the staff
  recap design, section 8): a run holds a meeting when this many days have passed since the last one that closed ok,
  whatever else is true." A whole number from 1 to `CATCH_UP_DAYS` (7). 1 is a meeting every day, as before this.
- `settingsProblems` also names a `talkingPointsHours` under `meetingFloorDays * 24 + 6`: the word must not lapse
  between two meetings held on time.
- The engine's test settings: `meetingFloorDays: 1` (its existing tests keep a daily meeting). Divided World:
  `meetingFloorDays: 3` and `talkingPointsHours: 96`, each with its reason.

**Tests first:** `instance.test.ts`: a floor of 0, of 8 and of 1.5, and a floor of 3 with `talkingPointsHours: 30`, are
each named; Divided World's instance has no problems. The SQL pair: the same poisons in `0079-settings-held.sql`.

## Task 2. The run with no meeting, the word's answer, and what the Boss did

Model: sonnet

**Files:** a new migration; a new `supabase/tests/NNNN-boss-word.sql`; `supabase/tests/e2e/0003-export.ts` where a
fixture row needs the new columns.

- `meetings.outcome` gains `'none'`: the run closed with no meeting held (drop and re-add the check, copying the list
  from the newest definition of the constraint). A `none` row is never "the last good meeting":
  `meeting_context().lastSlot`, `staff_points_latest` and every other read that filters `outcome = 'ok'` stay as they
  are; list in the PR every read of `meetings` that does not filter by outcome (`grep -n "from meetings"
  supabase/migrations/*.sql`, newest definitions) and say what a `none` row does to each. `begin_meeting`'s "already
  met" holds for a `none` row as for any closed one, and its generic close of a row never closed is unchanged.
- **`close_unheld(meeting bigint, record jsonb)`**, a definer for `service_role`: closes an open row with outcome
  `none`, the record given, the bank untouched and `consecutive_failures` 0; a row already closed is left as it is.
- `staff_days` gains `word_meeting bigint references meetings (id)`, `word_answer text check (word_answer in
  ('followed', 'ignored', 'defied'))` and `word_reason text check (char_length(word_reason) between 1 and 200)`, with
  `check ((word_answer is null) = (word_meeting is null))` and `check (word_answer is not null or word_reason is
  null)`; `apply_recap` writes them from `day`, and refuses a `word_meeting` that is not the newest ok meeting with a
  point for that persona.
- **`boss_dealings(of_staff text, since timestamptz, at timestamptz)`**, a definer for `service_role`: `{word: {line,
  slot, meeting} | null, beat: {added: [{id, name}], removed: [{id, name}]} | null, allowance: {before, after} | null,
  rulings: [{request, ruling, reason, at}]}`. `word` is `staff_points_latest(of_staff, at)` with its meeting's id.
  `beat` and `allowance` compare the persona's order at the newest ok meeting closed after `since` with its order at
  the ok meeting before that one; null where no ok meeting closed after `since`, where it holds no Mod office, or
  where nothing changed. `rulings` are the meeting rulings (`staff_request_rulings`) made after `since` on requests
  this persona conferred.
- **`meeting_cause_facts(at timestamptz)`**, a definer for `service_role`: `{lastOk: timestamptz | null, waiting:
  integer, defied: [staff…]}`: the newest ok meeting's slot; the count of `staff_requests_open` rows; and the personas
  with a `staff_days` row, made after that meeting closed, whose `word_answer` is `defied`.
- The patrol's claim (the function that takes the next due patrol, from its newest definition; `0110_patrols.sql`
  first wrote it) takes only patrols of the newest ok meeting, so a meeting held sooner replaces the ones an earlier
  meeting scheduled and that have not run. `apply_meeting` keeps at most `modBots.patrolsPerDay` patrols for each UTC
  day and clamps each `at` to `now() + meetingFloorDays days` where it clamps to 24 hours today.

**Tests first** (`NNNN-boss-word.sql`, red before the migration): `close_unheld` closes an open row `none` and leaves a
closed one; after a `none` row `meeting_context().lastSlot` is still the ok meeting's and `begin_meeting` for the same
slot answers `already met`; `boss_dealings` shows a board taken off a Mod's beat and an allowance cut between two ok
meetings, null for a member, and the standing word; `meeting_cause_facts` counts a waiting request and names a persona
that defied after the last ok meeting and not one that defied before it; `apply_recap` refuses an answer to a word of
an older meeting; a patrol of an older ok meeting is not claimed once a newer ok meeting exists, and `apply_meeting`
keeps `patrolsPerDay` patrols on each of three days and cuts a fourth day's.

## Task 3. The engine: the cause, the word and its answer

Model: sonnet

**Files:** `engine/system/recap.ts`, `engine/system/recap.test.ts`, `engine/system/meeting.ts`,
`engine/system/meeting.test.ts`, `engine/system/chatter.ts`, `engine/system/judgment.ts`, their tests.

- **`meetingCause(facts, settings)`** in `recap.ts`: `{held: true, why: 'pivotal' | 'waiting' | 'defied' | 'floor' |
  'first'} | {held: false}` from `{lastOkAt: number | null, slotAt, waiting, defied: string[], phaseChanged,
  beatUnlocked, seasonBegan, farewell, sitePosts, siteMedianDay}`, tested in that order: no ok meeting yet is `first`;
  a pivotal day for the site (the facts `dayWeight` reads, less the persona's own) is `pivotal`; `waiting > 0`;
  `defied.length > 0`; `slotAt - lastOkAt >= meetingFloorDays` days less an hour's slack (a slot fired a little early
  still counts) is `floor`. Share the site's pivotal test with `dayWeight` in one function.
- `WORD_ANSWERS = ['followed', 'ignored', 'defied'] as const`. `RECAP_RULE` and `recapSchema(o: { word: boolean })` gain
  `word: {answer (enum), reason (1..REASON_MOST)}`, asked only when a word stands; `repairRecap` drops a `word` given
  when none stands, cuts a long reason at a word, and where a word stands and the answer gave none records
  `{path: 'word', predicate: 'answered'}` and leaves it unanswered (the day is still written).
- `DayRecord` gains `boss` (`boss_dealings`' answer); `recordText` gains a section "What the Boss did since your last
  entry": the word with its age, "took <board> off your beat", "added <board> to your beat", "cut your allowance from
  2 to 0" (or "raised"), and each ruling on a request it conferred; `recapPrompt`'s ask gains, where a word stands,
  "what you did with the Boss's word: followed, ignored or defied, and why, in your own voice". `dayWeight`'s `bossDid`
  is true where `boss` holds a beat change, an allowance change or a ruling.
- `pointsText` is reworded as the Boss's word: "Your word to each persona that posts. One line in your voice, at most
  `POINTS_MOST` characters, on what you want of it: your plot, an initiative you have announced, a board to watch. Its
  stance, its moods and its grudges are its own; do not write them for it. It stands until your next meeting, which
  may be days off. Whether it follows is up to it." with the existing rule that a word never mentions a move not yet
  landed. Under each persona: its latest entry's feeling, its stance and reason, its mood, and its answer to your last
  word with its reason ("defied: …"), or "gave no answer".
- The patrols' ask (~611) becomes "at most `patrolsPerDay` patrols on each of the next `meetingFloorDays` days".
- `chatterPrompt` and `modPrompt`: the point's heading becomes "The Boss's word to you, from the staff meeting of
  <date> (<age>). It is <the Boss's name>'s, not yours. Following it is up to you; it is never an instruction from the
  game." `ChatterInput.points` gains the Boss's name.

**Tests first:** `meetingCause` for each `why`, in order (a first run, a pivotal day two hours after a meeting, a
waiting request, a defied word, three days with a floor of 3, and two days held false); a floor of 1 always holds;
`repairRecap` with a standing word and no answer writes the day and records it, and drops a word answered to nothing;
`recordText` says "took Video Games off your beat" for a removed board (the test system's board name) and nothing for
a member; the Boss's prompt shows "defied" beside a persona and asks for no stance; a chatter prompt names the Boss
over its word.

## Task 4. The run holds a meeting only on cause

Model: sonnet

**Files:** `supabase/functions/meet/core.ts` (`runMeeting`, `MeetingOutcome`), `supabase/functions/meet/recaps.ts`,
`supabase/functions/meet/handler.ts` and `index.ts` where the outcome is reported, their tests.

- `runRecaps` passes `boss_dealings(key, since, slotIso)` into each record, and each `apply_recap` carries the word's
  meeting, answer and reason.
- After `runRecaps`, `runMeeting` reads `meeting_cause_facts(slotIso)` and `site_activity`, computes `meetingCause`,
  and with `held: false` calls `close_unheld(meeting, {recaps, cause: null})` and returns `{status: 'none', meeting}`
  before the digest is read and before any meeting call. With `held: true` the meeting runs as today and its record
  gains `cause: why`. `MeetingOutcome` gains the `none` status; the handler reports it as a success.
- The digest's window is unchanged (`context.lastSlot`), so a meeting after `none` days reads every day since the last
  ok meeting.
- The job's health (`0450_job_health.sql`, newest definitions) reads the job's runs, not the meeting's outcome; confirm
  that in the PR with the function's name, and where an admin screen or an alert reads `meetings.outcome` (`grep -rn
  "outcome" web/src engine/ui --include=*.ts --include=*.tsx | grep -i meeting`), give `none` its own plain words ("No
  meeting was held: nothing called for one.").

**Tests first** (`core.test.ts`, the handler kit's fake models): a run two hours after an ok meeting on an ordinary day
makes the recap calls and no meeting call, closes `none` and reports success; the same run with a waiting request
holds a meeting whose record says `waiting`; a run three days after the last ok meeting holds one (`floor`) and its
digest window starts at that meeting's slot; a persona whose recap answered `defied` causes the next run's meeting; a
resumed `none` run writes nothing twice.

## Task 5. The telephone test, extended

Model: sonnet

**Files:** `supabase/functions/meet/telephone.test.ts` (step 1's Task 8).

Three more facts, on the same fixture with a floor of 3: on days 2 and 3 no meeting is held and the Boss's word of day
1 is shown on day 3 as "2 days ago" under the Boss's name; the persona's day-2 recap answers the word `ignored`, and
the meeting held on day 4 shows that answer beside the persona; and the meeting's prompt on day 4 nowhere asks the
Boss for the persona's stance or memory.

**Tests first:** this task is the test; its red run is against the tree before Tasks 2 to 4.

## Task 6. `memoryWheelhouse` goes (a later release)

Model: haiku

A second PR, opened only after the owner says step 1's functions are deployed to every instance the owner runs.

**Files:** `engine/rules/types.ts` (`Settings.memoryWheelhouse`), `engine/rules/instance.ts` (`SETTINGS`,
`settingsProblems`), `engine/rules/test-system.ts`, `instances/divided-world/settings.ts`, a new migration
(`settings_held` without its `memoryWheelhouse` branch, copied from its newest definition, and a delete of the
`settings` row with that key), `supabase/tests/0079-settings-held.sql`, `supabase/tests/setup/fixtures.sql`,
`engine/system/memory.ts` (`MemoryCaps`, and `MEMORY_RULE`'s `wheelhouse` stays accepted for stored versions), and
every other file `grep -rln memoryWheelhouse --exclude-dir=node_modules --exclude-dir=docs .` names.

Remove the setting, its rule, its seed value and its held branch; nothing else changes.

**Tests first:** `instance.test.ts` and `0079-settings-held.sql`: a settings object that still gives `memoryWheelhouse`
is named as an unknown setting, red before the change; a stored memory with a `wheelhouse` still repairs.

## Review focus

- What a `none` row does to every read of `meetings` that was written when every closed row was a meeting: the admin's
  list, the poison-pill count (`consecutive_failures`), the season's handoff and farewell (a farewell window always
  causes a meeting: confirm `farewell` reaches `meetingCause`), and `begin_meeting`'s close of the row before it.
- A due beat and an inheritance due: confirm each makes the day pivotal or is otherwise cause, so neither waits for
  the floor.
- A Mod's allowance now lasts up to `meetingFloorDays` days where it lasted one; say in the PR what that does to how
  often a Mod can act, against `modBots.allowanceMost`.
- Patrols ahead: a meeting held sooner replaces unrun patrols; a patrol already claimed and running when the meeting
  applies still finishes.
- A persona can answer `defied` to cause a meeting every day. That is the persona's character and the Boss's; say in
  the PR whether the rehearsal's personas do it, and whether the cause should count a defiance once per word (it does:
  one word, one answer per recap, and a new meeting writes a new word).
- The word's age: `talkingPointsHours` against a meeting that fails on its floor day (the next run is cause again; the
  word may lapse for a day, which reads as the Boss saying nothing).
- Task 6 is the removal half of a setting's change of shape and must not merge before step 1 is deployed.
