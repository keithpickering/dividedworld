Record, written 2026-12-29.

# Summoned staff: plan

Carries out `docs/plans/2026-12-29-summoned-staff-design.md`. Its pack is `docs/plans/2026-12-29-summoned-staff-acceptance/`.

| PR | What | A player sees |
|---|---|---|
| 1 | A tag waits for a persona as a reply does | A tagged persona answers on its next visit |
| 2 | The minute's run, each persona's pace, the longer limits and the replies' own budget | Answers within minutes while a persona is online |
| 3 | Overtime and the last word | A persona stays while you are talking to it |
| 4 | The `seen` Act and the pass | Nothing: nobody passes yet |
| 5 | The page and the log read `seen` | Nothing |
| 6 | The eye | Nothing: no post has one yet |
| 7 | Personas may pass | Snubs |

**No flag.** PRs 1 to 3 each stand complete. PRs 4 to 6 reach nothing a player can see, since no `seen` Act exists until PR 7 lets a persona choose. The PRs land in order.

**No setting changes shape.** `perThread`, `perSession` and `charsPerDay` already allow the new numbers, so only values change. Pace and `ignores` are in persona files. Overtime's three numbers are engine constants.

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration takes the next free number above main's newest when built. A function is changed from its newest definition: replay
the migrations and read it with `pg_get_functiondef`. Every function added is security definer only where it must be, pins `search_path` ending in `pg_temp`, and is revoked from `public`, `anon` and `authenticated` unless its task says otherwise.

**Migrations and the release.** Migrations land before the edge functions deploy, so the `chatter` function already deployed must go on working with each one: no function it calls changes its arguments or loses a field of its answer.

**Words.** *Online* is a persona with a visit open now. A *summons* is a post that waits on a persona: a reply to or quote of its post, or a tag of it.

## Task 1. A tag waits as a reply does

Model: sonnet
PR: 1

**Files:** `supabase/migrations/0800_staff_tags_wait.sql`; `supabase/tests/0800-staff-tags-wait.sql`; `supabase/tests/0600-staff-mentions.sql` and `supabase/tests/e2e/0053-staff-mentions.ts` where they count a player's tag as `mentioned`;
`supabase/tests/0005-default-deny.sql`; `engine/system/chatter.ts` (`TURN_PREMISE`, and the `answered` trigger's words at line 554); `supabase/functions/chatter/core.test.ts`.

- `persona_tags (act, tagged, at)`, append-only by the triggers `post_quotes` has, keyed by (act, tagged) and indexed by (tagged, at desc). An `after insert` trigger on `acts`, for `post` and `spin` only, writes a row for each persona the words tag. It returns at once where the body holds no `@[`.
- A tag is `mention_ids`' grammar, read from the words outside any `[quote]`, `[code]` and `[noparse]`. The first five distinct characters tagged count, as they do for alerts.
- `pool_waiting_rows`, `pool_waiting_in_thread` and `pool_waiting_in_board` gain a second branch from `persona_tags`, with every filter the first has. The three still change together. A post that both quotes and tags a persona is one summons.
- A summons in a thread that takes no post from the persona now (its board is closed, or is The System's) is not listed. This holds for replies too: under a run each minute, a paid answer the write then refuses would be paid for again and again.
- The presence boxes read the waiting functions, so a persona online is listed in a thread where a tag waits. Nothing else is needed there.
- `pool_mentioned` keeps only tags written by staff characters.
- The migration fills `persona_tags` from the posts of the last 48 hours, so a tag written just before it is not lost between the two readings.
- `TURN_PREMISE` opens "You are back in a thread because people have answered you or called for you there." and line 554 reads "people have answered you or called for you in this thread". Nothing else in the prompt changes.

The builder's own tests also cover: `pool_read` returning a tagging post by `named` in a thread the persona never posted in, the spin case, the first five tags, a thread on The System's board, the fill of the last 48 hours on a database built from the migrations before this one, and an explain that the tag branch probes by (tagged, at).

Boundary: supabase/migrations/0800_staff_tags_wait.sql, supabase/tests/setup/fixtures.sql

Spec: "waits on" means `pool_waiting(array[<key>], since)` lists the post among that persona's `replies` for its thread. `since` is 48 hours ago.

- A post by a player's character that tags a persona, `@[Name](id)`, waits on it, in a thread where the persona has posted and in one where it has not.
- The opening post of a new thread that tags a persona waits on it.
- A post that tags two personas waits on both.
- A post that quotes a persona's post and tags the same persona is listed once.
- A tag inside a `[quote]`, a `[code]` or a `[noparse]` waits on nobody. A bare name with no tag waits on nobody.
- A tag by a staff character waits on nobody.
- A tag added by an edit waits on nobody.
- `write_staff_turn` answers a tag that waits: `quoting` and `answers` name the tagging post. It then waits on that persona no longer, and still waits on another persona it tags.
- A summons, by tag or by reply, in a thread on a closed board is not listed. When the board opens again within the 48 hours, it is.
- A tag older than `since` is not listed.
- `pool_mentioned(from, until)` lists a staff character's tag of a persona, and not a player's.
- `[holds]` A reply that quotes a persona's post waits on it as before.
- `persona_tags` refuses an update, a delete and a truncate, and `anon`, `authenticated` and `service_role` cannot read or write it.

Acceptance: `supabase/tests/0800-staff-tags-wait.acceptance.sql`

## Task 2. Answers within minutes

Model: sonnet
PR: 2

**Files:** new `engine/system/summons.ts` with its test; `engine/system/turns.ts` (`AwakeSession`, `OpenThread`; `roundShare` goes); new `supabase/functions/summons/{index,handler,core}.ts` with tests; `supabase/functions/chatter/core.ts` (`takeTurns`, `oneTurn` and what only they use move out; the header's step 4 goes);
`supabase/config.toml`; `engine/rules/jobs.ts`; `engine/rules/types.ts` and `engine/rules/instance.ts` (`Persona.pace`); the four persona files; `instances/divided-world/settings.ts`; `engine/ui/data/fake.ts` (the job list); `tools/import-instance.mjs` (`schedule_summons`);
`supabase/migrations/0810_summons.sql` with `supabase/tests/0810-summons.sql`; the e2e tests and rehearsal pieces that expect a turn from a chatter round (`supabase/tests/e2e/0015`, `0021`, `0034`, `0035`, `0037`, `0039`, `0053`).

- **The function `summons`** is a folder of its own, not a mode of `chatter`: until it deploys, the schedule finds no function and nothing happens, where a new field sent to the old `chatter` would run a whole round. It has `chatter`'s handler shape (jobs key, `answerFirst`, `onlyRun('kayfabb-summons')`, `asJob`), and
  exports `runSummons` from `core.ts` with `runChatter`'s parameters. What both functions use stays in one place and is imported, never copied.
- **A run:** `sessions_awake`, the characters spent in the last 24 hours, `pool_waiting`, `dueThreads`, `planTurns`, then `oneTurn` for each, one after another, while characters and time are left. The checks a round makes before it posts anything (a season, a posting office) hold here too.
- **The round takes no turns.** `chatter` keeps the picks, the pitches and the visits.
- **`sessions_awake`** also answers `startsAt` and `endsAt`. **`pool_waiting`** also answers `failedAt` for a thread: the persona's latest `failed` attempt there, or null.
- **`turn_chars_since(since)`** sums `pool_turns` and paid `pool_attempts` from `since`, by their `at`. `pool_chars_today` stays for the function still deployed as the migration lands.
- **A paid answer the database refuses** is recorded as a `rejected` attempt where its summonses still wait and the visit is still open, so two end the wait. Today it is written nowhere, and a run each minute would pay for it each minute.
- **`summons_tick()`** answers whether the function is worth calling, and is all a quiet minute costs. It starts from the personas online. `schedule_summons()` schedules `kayfabb-summons` at `* * * * *` in the form of 0670: where the tick says false the job records its own run.
- **`JOBS`** gains `kayfabb-summons` (`fn: 'summons'`, "Has the Mod Bots answer whoever calls them", grace 10), between `kayfabb-staff` and `kayfabb-system-tick`: sixteen.
- **`Persona.pace`**, `{ least, most }` in minutes, optional. FanGaME 0 to 1, coolguy2003 1 to 2, QC-1000 3 to 8, ONTOPIC 5.0 1 to 10. Beef Coach has none, and takes the default.
- **The numbers:** `turns` `{ waitHours: 48, perThread: 6, perSession: 10 }`, `charsPerDay: 4_000_000`. The migration also writes each of the three into the `pool` row where it still holds the old number (2, 4, 800,000), so a row an admin tuned elsewhere takes them and one they changed is kept.

**Laid tests this changes, by amendment, which the owner merges:** `engine/rules/jobs.acceptance.test.ts` (sixteen jobs), and `chatter-turn-place` and `pool-length` in `supabase/functions/chatter/`, whose turns run through `runSummons`. Nothing they check about a turn changes.

The builder's own tests also cover: two runs at once (the second finds the claim); a run whose worker died; a transport failure waiting its five minutes; and the round writing no turn while a summons waits.

Boundary: engine/system/summons.ts, engine/system/turns.ts, engine/rules/types.ts, engine/rules/jobs.ts, instances/divided-world/index.ts, supabase/migrations/0810_summons.sql, supabase/tests/setup/fixtures.sql

Spec:

```ts
// engine/system/summons.ts
export interface Pace { readonly least: number; readonly most: number }   // minutes
export const DEFAULT_PACE: Pace;                                          // { least: 1, most: 4 }
export const FAILED_WAIT_MS: number;                                      // 5 minutes
export function paceProblem(pace: unknown): string | null;
export function dueAt(s: { staff: string; act: string; at: number; onlineSince: number; pace: Pace }): number;   // epoch ms
export function dueThreads(open: readonly OpenThread[], sessions: readonly AwakeSession[], paceOf: (staff: string) => Pace, now: number): OpenThread[];
// engine/system/turns.ts: OpenThread gains `failedAt?: string | null`; AwakeSession gains `startsAt: string` and `endsAt: string`
```

- `dueAt` lies from `least` to `most` minutes, inclusive, after the later of `at` and `onlineSince`. The same input always gives the same time. Over many Acts the waits spread across the range, and two personas with one pace differ on one Act.
- With `least` equal to `most` the wait is exactly that.
- `dueThreads` keeps a thread when any of its replies is due at `now`, whole, with every reply it had. It drops one whose replies are all still to come, one whose persona has no session, and one whose `failedAt` is less than `FAILED_WAIT_MS` before `now`. A reply due exactly at `now` is due. Order is kept.
- Where a persona has two sessions, the earlier `startsAt` counts.
- `paceProblem` is null for whole numbers with 0 ≤ least ≤ most ≤ 30, and a sentence for anything else: a missing field, a field it does not know, a fraction, a negative, a least above the most.
- In the instance: `fangame` 0 to 1, `coolguy` 1 to 2, `quality-control` 3 to 8, `ontopic` 1 to 10 (the roster's keys, found by name), and `pool.turns` and `pool.charsPerDay` as above.
- `JOBS` holds a `kayfabb-summons` whose `fn` is `summons`, and stays in name order.

SQL, where a persona is *online* with a row of `staff_sessions` open now and holds a posting office:

- `summons_tick()` is false when no persona is online, when none of those online has a summons waiting, when the only summons waits on a persona not online, when the visit has taken `perSession` turns, when the only thread with one has had `perThread` turns in the visit, and when the last 24 hours hold `charsPerDay` characters or more. Otherwise it is true.
- `turn_chars_since(since timestamptz) returns bigint` counts turns and paid attempts from `since` and leaves out unpaid ones, and what a pick spent (`pool_spends`).
- `sessions_awake(now())` answers `startsAt` and `endsAt` beside what it did.
- `pool_waiting` answers `failedAt` as the time of the persona's latest `failed` attempt in that thread, and null where there is none or its latest was another kind.
- `service_role` may call `turn_chars_since`. `anon` and `authenticated` may call none of `summons_tick`, `turn_chars_since` and `schedule_summons`.

Acceptance: `engine/system/summons.acceptance.test.ts`, `instances/divided-world/summons-numbers.acceptance.test.ts`, `supabase/tests/0810-summons.acceptance.sql`

## Task 3. Overtime and the last word

Model: sonnet
PR: 3

**Files:** `supabase/migrations/0820_overtime.sql` with `supabase/tests/0820-overtime.sql`; `supabase/tests/0005-default-deny.sql`; the export's table list and `supabase/tests/e2e/0003-export.ts`; new `engine/system/last-word.ts` with its test; `engine/system/chatter.ts` (`ChatterInput.last` and its line); `supabase/functions/summons/core.ts`.

- `staff_overtime (id, session, until, at)`, append-only: a visit's end is the latest `until` of its rows, else its own `ends_at`. `session_ends_at(session)` is the one reader of that, and `sessions_awake`, `presence_box` and `write_staff_turn` ask it. `sessions_day`, which the picks and pitches use, keeps the drawn end.
- `run_overtime()` writes the rows, and `summons_tick()` calls it first. The three numbers (the last 10 minutes, 10 at a time, 30 in all) stand once, in it. `sessions_awake` answers `overtimeLeft`, the minutes a visit may still gain, so TypeScript holds no copy.
- A visit is extended as it is about to end: its end is within the next minute, or passed in the last two (a late job).
- The prompt line, added after the premise, never naming a limit or a number:
  - `visit`: "You are about to leave the board, and this is your last post before you go. You may say so in your own way, or just stop."
  - `thread`: "This is your last post in this thread for now. You may say so in your own way, or just stop."

Boundary: engine/system/last-word.ts, engine/system/turns.ts, engine/system/chatter.ts, supabase/migrations/0820_overtime.sql, supabase/tests/setup/fixtures.sql

Spec:

```ts
// engine/system/last-word.ts
export type LastWord = 'visit' | 'thread';
export function lastWord(turn: PlannedTurn, session: AwakeSession, takenThisRun: number, rules: PoolSettings['turns'], pace: Pace, now: number): LastWord | null;
// engine/system/turns.ts: AwakeSession gains `overtimeLeft: number` (minutes)
// engine/system/chatter.ts: ChatterInput gains `last?: LastWord`
```

- `lastWord` is `visit` where `session.spent + takenThisRun + 1` reaches `rules.perSession`, and where `overtimeLeft` is 0 and `endsAt` is at most `pace.most` minutes after `now`. Else it is `thread` where `spentByThread` for the turn's thread, plus one, reaches `rules.perThread`. Else null.
- `chatterPrompt` with `last: 'visit'` or `'thread'` says the matching line above in its `system`, and without `last` says neither.

SQL:

- `run_overtime()` gives a visit whose end is within the next minute, or passed in the last two, 10 more minutes, counted from its end as it stands, where a character that is not staff summoned that persona (a reply, a quote or a tag) in the 10 minutes before now. A summons already answered counts.
- It gives none where nobody did, where only a staff character's post names the persona, where the visit has more than a minute left, where the visit has taken `perSession` turns, and where the only such summons is in a thread that has had `perThread` turns in the visit.
- A visit gains at most 30 minutes, in at most three rows, however often `run_overtime()` runs. Run twice in one minute, it adds once.
- While a visit is in overtime, `sessions_awake(now())` lists it with the extended `endsAt` and an `overtimeLeft` of 30 less what it gained, `write_staff_turn` accepts a turn in it, and `presence_box('index', null)` names the persona. After the extended end, none of the three does.
- Before any overtime a visit's `overtimeLeft` is 30. `run_overtime()` works from the rows of `staff_overtime`, whoever wrote them.
- `sessions_day` answers the drawn `endsAt`.
- `staff_overtime` refuses an update, a delete and a truncate, and no API role reads or writes it.

Acceptance: `engine/system/last-word.acceptance.test.ts`, `supabase/tests/0820-overtime.acceptance.sql`

## Task 4. The `seen` Act and the pass

Model: sonnet
PR: 4

**Files:** `supabase/migrations/0830_seen.sql` with `supabase/tests/0830-seen.sql`; `engine/ui/data/api.ts` (`ActKind`); every list of Act kinds that must decide about a new one (the last to join was `placement`, 0545: follow what it touched).

- `acts.kind` gains `seen`: a persona's Act on a post, `payload` exactly `{}`, `seq` null, `target_act_id` the post, `thread` its thread. `write_staff_act` writes it, and its time is that Act's.
- `pass_summons(staff_key, in_session, in_thread, answers, in_chars)` writes one `seen` for each summons it passes over, and one `pool_attempts` row with the outcome `passed`, paid, naming them all. So the call is counted by `turn_chars_since`, and the waiting reads leave a passed summons out as they do a refused one. It takes `write_staff_turn`'s lock and makes its checks.
- `owed_answer(staff_key, authors uuid[])` is the bound, "never twice running": of those characters, the ones whose latest settled summons on this persona ended in a pass. A turn that answered settles it, and so does a pass. A summons given up on after failed calls settles nothing.
- It is counted by character. The function reads no owner.
- A `seen` is not a post: it moves no thread up, counts in no post count, and nothing can be cast on it, reacted to, quoted, reported or spun from it.

The builder's own tests also cover: an explain of `owed_answer` where a character has thousands of posts and the persona thousands of turns; an export and import that keep a `seen`; and a pass racing a turn on the same reply.

Boundary: supabase/migrations/0830_seen.sql, supabase/tests/setup/fixtures.sql

Spec:

```sql
pass_summons(staff_key text, in_session bigint, in_thread uuid, answers uuid[], in_chars integer) returns jsonb   -- the `seen` Acts written, [{id, target_act_id, ...}], in the order of `answers`
owed_answer(staff_key text, authors uuid[]) returns uuid[]
```

- A pass on two waiting posts writes two `seen` Acts by the persona, each on its post, in the thread, with `seq` null and payload `{}`.
- The posts passed over wait on that persona no longer. A post that also waits on another persona still waits on it.
- A pass is no turn: `sessions_awake` shows the same `spent` and `spentByThread` after it. `turn_chars_since` grows by `in_chars`.
- After a pass, `owed_answer` names the posts' authors for that persona, and for no other persona.
- After that persona answers a later post by the author, `owed_answer` no longer names them. After another pass it would again.
- `pass_summons` raises, and writes nothing, when: an author of `answers` is owed one; a post named is not waiting on the persona; the list is empty; the session is not the persona's, or not open now.
- Two posts by one character, who is not owed, may be passed over in one pass. Each gets its `seen`.
- Two characters of one account are two authors: a pass on one leaves the other unnamed.
- A `seen` with any payload but `{}` is refused, and one with no target.
- After a pass the thread's place in its board's list is what it was, and the persona's post count too.
- `react` on a `seen` is refused.
- `service_role` may call both functions, `anon` and `authenticated` neither.

Acceptance: `supabase/tests/0830-seen.acceptance.sql`

## Task 5. The page and the log read `seen`

Model: sonnet
PR: 5

**Files:** `supabase/migrations/0840_seen_reads.sql` with `supabase/tests/0840-seen-reads.sql`; `engine/ui/data/api.ts` (`Seen`, `LogSeen`, the thread page and `LogPage`), the code that maps `thread_page` and `log_page` into them, and `engine/ui/data/fake.ts` (both reads, and `seed.seen(mod, post)`); the tests that hold a page's size and plan.

- `thread_page` gains `seen`, for the posts it draws and those nested under a play, and `origin.seen` for the origin's post. It is read as the visits are: only where one targets a post of the page.
- A post under a live veil that hides its author has none, since a reader is not told whom the persona ignored.
- `log_page` gains `seen`: the `seen` Acts on posts by the caller's characters, in the window, by the path `ballots` take (`landed_rows` and its nightly check included). A veiled post's author still reads their own.
- Both fields are optional in the TypeScript types, as a payload from an older database has none.

Boundary: supabase/migrations/0840_seen_reads.sql, supabase/tests/setup/fixtures.sql

Spec:

```
thread_page(...) -> 'seen':  [{"act": <seen Act>, "post": <post>, "by": <persona's character>, "at": <time>}]   oldest first, [] where none
log_page(...)    -> 'seen':  [{"act", "post", "character": <the caller's>, "by", "byName", "at", "place": {"kind": "post", "thread", "title", "seq"}}]   newest first
```

- A page with a post two personas passed over lists both, oldest first. A page of the same thread without the post lists none.
- `people`, or wherever the page puts the names of its visits' Mods, holds each `by`.
- The page's `seen` is the same for the post's author and another player. (`thread_page` refuses a reader with no account, and still does.)
- A post under a live author veil lists none on the page. When the veil ends, it lists them.
- The log lists a `seen` on the caller's character's post, with its place, and none on another player's.

Acceptance: `supabase/tests/0840-seen-reads.acceptance.sql`

## Task 6. The eye

Model: sonnet
PR: 6

**Files:** new `engine/ui/thread/SeenMark.tsx` with its CSS, test and stories; `engine/ui/board/Icons.tsx` (`EyeIcon`); `engine/ui/thread/Post.tsx` (each header row that draws `kb-act-number`), `engine/ui/thread/Thread.tsx` (the map of `seen` by post, and a live `seen` Act joining it), `engine/ui/spin/Origin.tsx`; `engine/ui/log/lines.ts`.

- The eye stands on the post's date row, just left of the post's number: an outline eye 16 by 12, a smooth outline with a solid round pupil, in the row's gray (a `--kb-icon-*` token). (The owner chose this drawing on 2026-12-30, from the PR's screenshots; the plan first said whole pixels and a square pupil.) It is the board's drawing, with the board's house look, and it never moves or flashes.
- It is a button whose name is its words. A press shows the glass's `Tooltip` with the same words, and so does a mouse resting on it. Its target meets the usual size on a phone without making the row taller.
- One eye for a post, naming every persona that passed, in the order they did.
- A live `seen` puts the eye on an open page with no reload. A `seen` heard twice is one.
- In the log: kind `seen`, no Aura, the character whose post it was.

Boundary: engine/ui/thread/SeenMark.tsx, engine/ui/log/lines.ts, engine/ui/data/api.ts

Spec:

```tsx
// engine/ui/thread/SeenMark.tsx
export function seenWords(names: readonly string[]): string;
export function SeenMark(props: { readonly names: readonly string[] }): ReactNode;
```

- `seenWords(['ONTOPIC 5.0'])` is "Seen by ONTOPIC 5.0"; two are "Seen by ONTOPIC 5.0 and QC-1000"; three "Seen by ONTOPIC 5.0, QC-1000 and coolguy2003". A name given twice is said once.
- `SeenMark` with no names draws nothing. With names it draws one button whose accessible name is `seenWords(names)`. Before a press there is no tooltip; after one there is, with those words.
- A log page whose `seen` holds a row gives one line: `what` is "ONTOPIC 5.0 read Wario's post and didn't answer", its details link the post, `characters` is the post's character, `aura` is 0. A row for a character that is not the player's gives none, and a page with no `seen` field gives none.

Acceptance: `engine/ui/thread/seen-mark.acceptance.test.tsx`, `engine/ui/log/seen-line.acceptance.test.ts`

## Task 7. Personas may pass

Model: sonnet
PR: 7

**Files:** `engine/rules/types.ts` and `engine/rules/instance.ts` (`Persona.ignores`); new `engine/system/pass.ts` with its test (`mayPass`, `summonsChoice`); `engine/system/chatter.ts` (the schema's `choice`, `ChatterInput.ignores` and its section); `supabase/functions/summons/core.ts`; three persona files; `instances/divided-world/rehearsal/`; a record under `docs/research/`.

- `Persona.ignores` is one line, at most 300 characters:
  - coolguy2003: "Whoever you are sulking at: someone who was mean to you or sided against you in what you can see here, until somebody is nice to you."
  - QC-1000: "A repeat: a question you have already answered, or a point the thread has already made. It is closed."
  - ONTOPIC 5.0: "A summons that is beneath you: a bare tag, a greeting, or a post with nothing in it to review."
  - FanGaME and Beef Coach have none.
- A turn offers the choice where `mayPass` says so. The answer's schema then requires `choice`, `reply` or `pass`, before the words, and `system` holds this section: "You may answer, or pass. To pass is to read it and say nothing, and everyone can see that you did. Most of the time you answer. Whom you pass over: <ignores>".
  (Tuned 2026-12-30 after the trial's first run, `docs/research/2026-12-30-pass-trial/README.md`: "Most of the time you answer" went, and after the line comes "When that fits whoever called for you, or what they said, pass. When it does not, or you are not sure, answer: most of the time you do.")
- A pass calls `pass_summons` and publishes each `seen` as any Act is, writes no note, and ends the turn. Where the database refuses it, it is handled as a refused turn is.
- A Boss's or a Mod's turn that answers a post with an open request on record, or whose ruling could not be read, offers no pass. Any other turn of a Boss's or a Mod's is offered both a ruling and a pass, and told that a request is never passed over; an answer that says `pass` and fills in `request` is a reply.
  (Corrected 2026-12-30, in PR 7. This line read "A turn that may rule on an open request offers no pass", but every turn of a Boss's or a Mod's is offered a ruling, since only the model can tell that a post asks for something. No persona in office could have passed.)

**The trial, before the PR is ready:** a script in the instance's rehearsal asks each of the three personas, as deployed, about 20 saved or written summonses: some its line covers, some it plainly does not, and some between. It runs on the instance's own key in the environment, with a cap of $1, and never against a deployed board. The record says how often each passed, on what, with
the posts and the replies. Where a persona passes on fewer than half of what its line covers, or on more than one in ten of what it does not, the builder tunes the section's words and runs it once more, inside the same cap. The PR then waits for the owner to read it.

Boundary: engine/system/pass.ts, engine/system/chatter.ts, engine/rules/types.ts, instances/divided-world/index.ts

Spec:

```ts
// engine/system/pass.ts
export function mayPass(p: { ignores?: string; voice: 'chat' | 'oldVoice'; owed: readonly string[]; ruling: boolean }): boolean;
export function summonsChoice(raw: unknown, offered: boolean): 'reply' | 'pass';
// engine/system/chatter.ts: ChatterInput gains `ignores?: string`; chatterSchema's argument gains `mayPass?: boolean`
```

- `mayPass` is true only with a non-blank `ignores`, the `chat` voice, nobody owed and no ruling offered.
- `summonsChoice` is `pass` only where the pass was offered and `raw.choice` is exactly `'pass'`. A missing choice, another word, or a pass that was not offered is `reply`. A pass whose `words` are empty or missing is still a pass.
- `chatterSchema` with `mayPass: true` has a required `choice` whose enum is `['reply', 'pass']`, and is as it was without it.
- `chatterPrompt` with `ignores` holds that line, and the sentence that a pass can be seen, in its `system`. Without it, it says nothing of passing.
- The instance check refuses an `ignores` that is blank or over 300 characters, and a `pace` that `paceProblem` refuses (Task 2).
- In the instance, `ontopic`, `quality-control` and `coolguy` have an `ignores`, and `fangame` has none.

Acceptance: `engine/system/pass.acceptance.test.ts`, `instances/divided-world/ignores.acceptance.test.ts`

## Review focus

- **Paying twice.** A paid answer the database refuses, a worker that dies between the call and the write, or two runs at once must not ask for the same summons every minute.
- **The old function and the new database.** From each migration to its deploy, the deployed `chatter` still takes turns on the round, and once `summons` is up neither may answer beside the other.
- **The tick's cost.** `summons_tick()` runs every minute on every instance. Check its plan with thousands of threads a persona has posted in and thousands of tags, and with stale statistics.
- **The three waiting reads.** They must stay the same rule, and the presence boxes, which stop at the first row, must not get slower.
- **Masks.** `owed_answer` counts characters. The eye must not appear on a post whose author is veiled, or appear or go in a way that tells whose the post is. Nothing a persona is told, and no refusal, reads an owner.
- **A new Act kind.** Every list of kinds decides about `seen`: the log, the search, the hot list, the digest, the export, a profile's recent posts, the spin and the report.
- **Overtime.** A visit extended past midnight UTC, or into the persona's next visit, is one visit at a time in the presence box and in the limits.
