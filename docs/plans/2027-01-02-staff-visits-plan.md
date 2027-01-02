Record, written 2027-01-02.

# Staff visits: a persona browses the board, and may react: plan

Carries out `docs/plans/2027-01-02-staff-visits-design.md`. Its pack is `docs/plans/2027-01-02-staff-visits-acceptance/`.

| PR | What | A player sees |
|---|---|---|
| 1 | The settlement can count a staff voter | Nothing |
| 2 | Where staff reactions are kept, and what counts them | Nothing: there are none |
| 3 | What staff may react to, and reactions waiting to land | Nothing |
| 4 | The minute's run lands them | Nothing |
| 5 | Reactions in a persona's answer | Nothing |
| 6 | The index, and the answer in an opened thread | Nothing |
| 7 | The reads of a visit, and its record | Nothing |
| 8 | The setting, and reactions from a summoned reply | Nothing: the setting is off |
| 9 | A visit, start to end | Nothing: nobody calls it |
| 10 | The persona lines and the rehearsal | Nothing |
| 11 | The round runs visits, the setting turns on, the Guide says so | Staff browse, react and choose where they post |

**No flag** (design, section 8). PRs 3, 5 to 7, 9 and 10 add what nothing in a deployed instance calls. PRs 1, 2 and 4 change what already runs (the settlement, what it reads, the minute's run), and with no staff reaction stored or waiting each
gives what it gives now. PR 8 is finished behind a setting that is absent, and absent is off.

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration takes the next free number above main's newest when built; the numbers here start above
those other plans have taken (1110 is the highest, in `docs/plans/2027-01-02-staff-drawings-plan.md`). A function is changed from its newest definition: replay the migrations and read it with `pg_get_functiondef`. Every function added is `security definer` only where it must be, pins `search_path`
ending in `pg_temp`, is revoked from `public`, `anon` and `authenticated`, and is granted to `service_role` alone. Every table added has row level security on, with no policy and no grant to `anon` or `authenticated`.

**Migrations and the release.** Migrations land before the edge functions deploy, so the functions already deployed must go on working with each one.

**Words.** A *visit* is a row of `staff_sessions`. A *post to spend* is a kept pick (`pool_kept_picks`) with no spend on its day. A *feeling* is one of the instance's reaction kinds that is not retired. A persona
*holds a posting office* when it is Boss, Mod or member.

**Beside the staff drawings plan** (`docs/plans/2027-01-02-staff-drawings-plan.md`). Both change `onePick` and a summoned turn. Whichever lands second takes the other's as it finds it:

- Where drawings is on main first, the writing half Task 9 takes out of `onePick` keeps the drawing with the post, and the visit's thread call offers a picture as a pick does. `runVisit` then takes the `Studio` as an optional part of its input.
- Where Task 11 lands first, drawings' PR 7 offers a picture in the visit too.
- Its `pool-drawing` acceptance test gives FanGaME an open visit beside a kept pick, as `pool-length` does, so whichever lands second amends it in the same way (Task 11).
- Run one after the other: drawings' PR 7 and this plan's Tasks 8, 9 and 11 are not built at once.

## Task 1. The settlement counts a staff voter

Model: sonnet
PR: 1, after none

**Files:** `engine/rules/types.ts` (`InputReaction`, the `paid` rows of `SettlementInput`), `engine/rules/votes.ts` (`PaidVote`), `engine/rules/settle.ts`, `engine/rules/settle.test.ts`.

- `InputReaction` and `PaidVote` gain `staff?: true`. A staff reaction's `player` and `character` are both the persona's character id, and that character is in no `characters` row of the input.
- The check that a reaction's character belongs to its player is skipped for a staff reaction, and for no other.
- A staff vote is given by no character: it makes no `HeldVote`, no given reaction and no crowd pay. Everything that reads a received vote counts it as anyone's.
- `held`: `rank` counts only players among those before. `othersBefore`, `othersNow`, `endsUp` and `at` count staff. This holds with the shared vote off too, where the input marks the reaction.
- A `paid` row of a staff voter carries `staff: true`.

Boundary: engine/rules/settle.ts, engine/rules/types.ts, instances/divided-world/index.ts

Spec: `settle(input, instance)` on Divided World's instance. "A staff reaction" is `{ act, kind, at, player: P, character: P, staff: true }` with `P` in no `characters` row.

- A post by a character, with one reaction from another player: the character's entries are the same when that reaction is a staff reaction of the same kind and time.
- Three kinds from one staff voter on one post earn the character what three kinds from one player would. So does one staff voter on two posts by the same character (the halving).
- A staff voter is in no `crowd` row, in no entry and in no standing.
- The `paid` row of a staff voter has `player: P` and `staff: true`. A player's has no `staff` key.
- A later window whose input holds the earlier reaction and that `paid` row pays nothing more for a second staff reaction of the same quadrant on the post.
- A Lurker (class `lurker`) whose player reacts after three staff voters and before one player, all in one quadrant: they are paid the reasons and amounts they would be if all four others had been players reacting after them.
- A Lurker whose player reacts after three players is not paid as early, with or without staff reactions.
- A Lurker whose player reacts first, and then three staff voters do: they are paid as when those three were players.
- [holds] A reaction with no `staff` whose character is not in the input throws.
- [holds] An input with no staff reaction gives a `paid` list with no `staff` key.

Acceptance: `instances/divided-world/staff-votes.acceptance.test.ts`

## Task 2. Where staff reactions are kept, and what counts them

Model: sonnet
PR: 2, after 1

**Files:** `supabase/migrations/1120_staff_reactions.sql`; `supabase/tests/1120-staff-reactions.sql`; `supabase/tests/0005-default-deny.sql`; `tools/import-instance.mjs` and its test, where the export's tables are listed.

- `staff_reactions (id, act, character, kind, slot, created_at)`: unique on (act, character, kind) and on (act, character, slot), with the indexes `reactions` has for a window. It has `reactions`' trigger
  `reaction_kind_known`, and is append-only.
- `staff_paid_votes (character, act, weight, shares, floored, settlement)`, as `paid_votes` is, keyed by (character, act).
- A view `votes_given`, for the definer functions alone: `act`, `voter`, `character`, `kind`, `created_at`, `staff`, from both reaction tables with `union all`. A read by act must still probe each table's index.
- `write_staff_reaction(staff_key, act, kind)` writes the row in the lowest free slot and adds to `reaction_tallies`, under an advisory lock on the persona and the Act, as `react` does. It answers `react`'s `{ act, thread, tally }`.
- From `votes_given` now: `act_window_counts`, `settlement_multiplier`, `estimate_input`, `settlement_input`. Read each whole first. In `settlement_input` the Acts a reaction reached (`win_reactions`, `reacted`,
  `earlier_reactions`, `paid_sparks`) must include those only staff reached. A staff reaction skips the join to `holds`, is sent with `staff: true`, and adds nobody to `named`.
- `estimate_input` sends a staff reaction as it sends any other player's, with nothing to say it is staff.
- `settlement_input`'s `paid` holds both tables' rows. `apply_settlement` takes a `paid` row with `staff: true` to `staff_paid_votes`, and refuses one whose `player` is not a persona.
- Left alone: `react`, `my_reactions`, `flag_vote_feeding`, `crowd_paid`. `supabase/tests/0086-staff-never-react.sql` still passes as it is: nobody reacts through a staff character with `react`.

The builder's own tests also cover: two writes at once; the plan of each changed read on a table of many reactions; the export and the import of both tables; `flag_vote_feeding` blind to staff reactions; a settlement run
end to end with the engine.

Boundary: supabase/migrations/1120_staff_reactions.sql, supabase/tests/setup/fixtures.sql

Spec: a persona is a `characters` row with `staff`, `staff_kind` `'persona'` and `debuted_at`. Every function here is called as the service role, except `settlement_multiplier`, which no role may execute.

- `write_staff_reaction(staff_key text, act uuid, kind text)` on a player's post adds 1 to that kind in `reaction_tallies`, and answers `{ act, thread, tally }` with its whole tally.
- It raises, and writes nothing, for: a key that is no persona; a post by a staff character; a kind that is no reaction; a retired kind; the same kind twice by one persona on one Act; a kind past `reactionCap` by one persona on one Act.
- Two personas may leave the same kind on the same Act.
- `settlement_input` over the window lists the reaction with `staff: true`, and `player` and `character` both the persona's character id. That id is in no row of its `characters`. The post is among its `acts` even when no player reacted to it.
- `estimate_input` of the post's own player lists one reaction more after it, and no object anywhere in the answer has a key `staff` that it did not have before.
- `act_window_counts` counts it in its quadrant.
- With the `auraMultiplier` setting on, `settlement_multiplier` after a staff reaction equals what it is after a player's reaction on the same post.
- `apply_settlement` with a `paid` row `{ player: <persona's character id>, act, weight: 1, shares, staff: true }` keeps it in `staff_paid_votes` and adds nothing to `paid_votes`. The same row for a player's character id, with `staff: true`, raises.
- The next `settlement_input` that the Act is in lists that row in `paid` with `staff: true`.
- `anon` and `authenticated` can neither read `staff_reactions`, `staff_paid_votes` and `votes_given` nor execute `write_staff_reaction`.
- [holds] `react` through a staff character, by a signed-in player, is refused.

Acceptance: `supabase/tests/1120-staff-reactions.acceptance.sql`, `supabase/tests/1120-staff-reactions.holds.acceptance.sql`

## Task 3. What staff may react to, and reactions waiting to land

Model: sonnet
PR: 3

**Files:** `supabase/migrations/1130_staff_reactions_due.sql`; `supabase/tests/1130-staff-reactions-due.sql`; `supabase/tests/0005-default-deny.sql`; the export's table list.

- `staff_may_react(staff_key, acts)` is the one gate: it answers those of `acts` the persona may react to now. An Act passes when all of these hold: the staff are switched on (`systemEnabled`) and the persona holds a
  posting office; the Act is a `post`, a `spin` or a `card` play, shown to everyone, by a character that is not staff; it is under no live author veil; its board is open and is not The System's; its
  character is in no live duel (`duel_of`); and it counts toward no live demand on reactions.
- A live demand on reactions is a move in `open_moves` whose `demand` is `quadrantOnBoard` (then: a post on that board since the move landed) or `crossQuote` (then: a post by either named character since the move landed).
- `staff_reactions_due (id, character, act, kind, due_at, session)`, unique on (character, act, kind), indexed by `due_at`. A row goes when it lands or is dropped.
- `queue_staff_reactions(staff_key, in_session, rows)` keeps what the gate passes, and drops in silence what it does not, a kind already left or waiting, and what would pass the cap counting both.
- `land_staff_reaction(due)` deletes the row, asks the gate again, and calls `write_staff_reaction`. It answers null where the row is gone, late or refused. Two calls for one row land it once.

Boundary: supabase/migrations/1120_staff_reactions.sql, supabase/migrations/1130_staff_reactions_due.sql, supabase/tests/setup/fixtures.sql

Spec: a persona holds an office by a `staff_offices` row. The functions are called as the service role.

- `staff_may_react(staff_key text, acts uuid[]) returns uuid[]` answers a player's post, a player's opening post and a player's card play. It leaves out: a staff post; a hidden post; a post under a live author veil; a post on a closed board; any Act
  of a character in a live duel; and an id that is no Act.
- While a live move demands a quadrant on a board, it leaves out a post made on that board after the move landed, and answers one made there before, and one made on another board.
- It answers nothing for a persona that is benched or waiting, or while `systemEnabled` is false.
- `queue_staff_reactions(staff_key text, in_session bigint, rows jsonb) returns integer`, with `rows` a list of `{ act, kind, at }` (`at` a time): answers how many it kept. A row for an Act the gate leaves out, an unknown kind, or one already left or waiting by that persona, is not kept and raises nothing. At most `reactionCap` are kept for one persona on one Act, counting those it has already left. A time already past is kept.
- Queuing changes no `reaction_tallies` row.
- `staff_reactions_soon(until timestamptz) returns jsonb` lists `{ id, at }` for each row due before `until`, soonest first.
- `land_staff_reaction(due bigint) returns jsonb` adds the reaction to the tally and answers `{ act, thread, tally }`. A second call for the same `due` answers null and adds nothing.
- It answers null, adds nothing and removes the row when: the post was hidden since; the persona was benched since; `systemEnabled` is false; the character entered a live duel since; or the row is more than 6 hours late.
- `left_by_staff(staff_key text, in_thread uuid) returns jsonb` lists `{ act, kind }` for each of the persona's reactions in the thread, landed or waiting, and nobody else's.
- `anon` and `authenticated` can execute none of these and cannot read `staff_reactions_due`.

Acceptance: `supabase/tests/1130-staff-reactions-due.acceptance.sql`

## Task 4. The minute's run lands them

Model: sonnet
PR: 4

**Files:** `supabase/migrations/1140_summons_lands_reactions.sql` (`summons_tick`); `supabase/tests/1140-summons-lands-reactions.sql`; `supabase/functions/_shared/hints.ts` (moved from `supabase/functions/act/core.ts`: `fireHints` and its settings cache);
`supabase/functions/act/core.ts`; `supabase/functions/summons/reactions.ts`, `core.ts`, `handler.ts`, and their tests.

- `summons_tick()` also answers true where a reaction is due within the next minute. It asks this right after `run_overtime()`, before it looks for visits. No new job: `kayfabb-summons` runs every minute already.
- `landReactions` runs beside the turns, never before them, and neither stops the other. A failure is logged and the run goes on.
- It waits for each reaction's own second. Landing them all as the minute turns would tell a watcher which were staff's.
- Each that lands is sent as a player's is (the `tally` event on its thread) and then checked for a hint.
- `handler.ts` adds `land_staff_reaction` to the calls that are not sent again.
- A run that the worker's time limit cuts off leaves its rows, and the next minute lands them.

Boundary: supabase/functions/summons/reactions.ts, supabase/functions/_shared/rpc.ts, supabase/migrations/1130_staff_reactions_due.sql, supabase/migrations/1140_summons_lands_reactions.sql, supabase/tests/setup/fixtures.sql, instances/divided-world/index.ts

Spec:

`landReactions(db, instance, slot, { clock, wait, publish }): Promise<{ landed: number; dropped: number }>`. `db` has `rpc(fn, args)`; `slot` is an ISO time; `clock()` is a time in ms; `wait(ms)` is a promise; `publish` takes a list of `{ topic, event, payload }`.

- It calls `staff_reactions_soon` once with `{ until }` 60 seconds after `slot`. With an empty list it calls nothing else and answers 0 and 0.
- It lands each with `land_staff_reaction({ due: id })`, not before the clock, moved on by what `wait` was asked for, has reached its `at`. One already due is landed with no wait.
- For one answered `{ act, thread, tally }` it publishes `{ topic: 'thread:<thread>', event: 'tally', payload: { act, tally } }`, and then reads `act_window_counts` for that Act.
- One answered null is counted as dropped, publishes nothing and reads no counts.
- One whose `tally` or `thread` is null publishes nothing, and is counted as landed.
- One that throws (a `DatabaseError`) does not stop the ones after it, and is counted as neither.

`summons_tick()`, called as the scheduler calls it (no role may execute it), with nobody waiting and no visit open: true where a row of `staff_reactions_due` is due in 30 seconds or is overdue; false where the only row is due in 5 minutes.

Acceptance: `supabase/functions/summons/land-reactions.acceptance.test.ts`, `supabase/tests/1140-summons-lands-reactions.acceptance.sql`

## Task 5. Reactions in a persona's answer

Model: sonnet
PR: 5, after none

**Files:** `engine/system/reactions.ts`, `engine/system/reactions.test.ts`; `engine/rules/types.ts` (`Persona.reacts`); `engine/rules/instance.ts` (beside `ignores`, line 1895).

- Pure code: the part of a prompt that offers reactions, the part of a schema that takes them, the repair of what comes back, and the times they land.
- A post is named by its number, as a quote names it. A card play on it is named by the number and a letter: `12a`, `12b`, in the order they were played.
- The words name each feeling by its emoji and its key, say which posts and plays may be reacted to, what the persona already left, its own line, and that its posts never mention its reactions. They say nothing of Aura, classes, quadrants or who reacted.
- The schema gives no list length, since a provider cannot be asked for one. The repair trims, and never rejects an answer over a reaction.
- `Persona.reacts` is optional: a line of at most 300 characters.

Boundary: engine/system/reactions.ts, engine/rules/types.ts, engine/ui/test-world.tsx

Spec:

```ts
export const VISIT_REACTIONS_MOST = 6;
export const LINGER_MINUTES = 60;
export interface Feeling { readonly key: string; readonly emoji: string }
/** `name` is what the prompt calls it: '12' for a post, '12a' for a play on it. `about` describes a play. */
export interface Reactable { readonly act: string; readonly name: string; readonly about?: string }
export interface Chosen { readonly act: string; readonly kind: string }
export interface OfferedReactions { readonly on: readonly Reactable[]; readonly feelings: readonly Feeling[]; readonly cap: number; readonly left: readonly Chosen[]; readonly line?: string }
export function feelingsOf(kinds: readonly ReactionKind[]): Feeling[];
export function reactionsSchema(o: OfferedReactions): Record<string, unknown>;
export function reactionWords(o: OfferedReactions): string;
export function repairReactions(raw: unknown, o: OfferedReactions): { readonly reactions: readonly Chosen[]; readonly trims: readonly Trim[] };
export function scatter(n: number, from: number, endsAt: number, rng: () => number): number[];
```

- `feelingsOf` keeps the order and leaves out the retired.
- `reactionsSchema` is an array of objects with exactly `on` (a string) and `feeling` (one of the keys offered), both required, with no other property allowed. It has no `maxItems`.
- `reactionWords` holds every feeling's key and emoji, every reactable's `name` with `#` before it, each play's `about`, the persona's line where there is one, and for each reaction left the name of its post and its key. It does not hold the words "Aura", "class", "Hype", "Heat", "Calm" or "Groan".
- `repairReactions`, where `raw` is the answer's `reactions`:

| `raw` | Kept |
|---|---|
| `[{ on: '12', feeling: 'fire' }]`, 12 offered | that post's `act`, `fire` |
| `on` of `'#12'`, `' 12 '`, `'12A'` for `12a`, or the number `12` | the same as written plainly |
| an `on` not offered, a feeling not offered, an item that is no object | not that item; the rest stand |
| the same post and feeling twice, or one already in `left` | once, or not at all |
| more than `cap` on one post, counting `left` | the first up to the cap |
| more than `VISIT_REACTIONS_MOST` in all | the first 6 kept |
| absent, null, not an array | none |

- It never throws, and every item it drops has a trim.
- `scatter(n, from, endsAt, rng)` gives `n` times, sorted, each at least `from` and below `endsAt` plus `LINGER_MINUTES`. Where `endsAt` is before `from`, each is below `from` plus `LINGER_MINUTES`. Each takes one `rng()`, and the same draws give the same times. They are not rounded to the minute.

Acceptance: `engine/system/reactions.acceptance.test.ts`

## Task 6. The index, and the answer in an opened thread

Model: sonnet
PR: 6, after 5

**Files:** `engine/system/browse.ts`, `engine/system/visit.ts` and their tests; `engine/system/chatter.ts` (`chatterSchema`, `chatterPrompt`, `ChatterInput`, a `VISIT_PREMISE`, `REASONS`); `engine/system/duties.ts` (`browse`); `instances/divided-world/system/index.ts` and `engine/rules/test-system.ts` (who `browse` is assigned to; an instance that assigns a duty to nobody is refused).

- **Duty `browse`**, chat, light tier, so the ledger prices the index apart from the posts.
- **The index prompt** sets the persona in its office's frame as `chatterPrompt` does, with its memory and diary, and no thread's words. One line a thread, numbered from 1.
- **Marks** are plain words that code makes from the persona's own `candidates` in a thread, from whether it started the thread, and from whether anything new there has no reaction yet.
- **The thread call** uses `chatterPrompt` with two additions: `visit` (the persona opened this thread itself; whether it may post) and `reactions` (`OfferedReactions`). `chatterSchema` takes them the same way. Without them both give what they give now, to the character.
- Where the persona may post, `choice` is `reply` or `quiet` and comes first, as `mayPass` puts it. `to` is the number of the post a reply answers.
- A reply's own rules (length, title, card, note, quotes) are `repairChatter`'s. A reply that cannot be repaired loses the reply and keeps the reactions.
- `keepsReply` is the staff loop's back-off for a thread a persona opened itself: `keepOdds(depth, keep)` against one draw seeded by the day, the persona and the thread.

Boundary: engine/system/browse.ts, engine/system/visit.ts, engine/system/reactions.ts, engine/system/duties.ts, engine/system/schema.ts, engine/rules/types.ts, engine/ui/test-world.tsx

Spec:

```ts
// browse.ts
export const OPENS_MOST = 3;
export const INDEX_MOST = 30;
export interface IndexThread {
  readonly thread: string; readonly title: string; readonly board: string; readonly starter: string | null;
  readonly posts: number; readonly fresh: number; readonly lastBy: string | null; readonly lastAt: number;
  readonly reactions: number; readonly marks: readonly string[]; readonly reactOnly: boolean;
}
/** The one post the persona may write today: why it was given, and the thread it could start instead (null: none). */
export interface PostToSpend { readonly reason: string; readonly mayStart: string | null }
export interface IndexInput { readonly threads: readonly IndexThread[]; readonly post: PostToSpend | null; readonly reacts: boolean; readonly now: number }
export function indexLines(i: IndexInput): string;
export function browseSchema(i: IndexInput): Record<string, unknown>;
export function repairBrowse(raw: unknown, i: IndexInput): { readonly ok: true; readonly open: readonly string[]; readonly start: boolean; readonly trims: readonly Trim[] } | { readonly ok: false; readonly why: string };
export function keepsReply(depth: number, keep: number, day: string, staff: string, thread: string): boolean;
// visit.ts
export interface VisitFacts {
  readonly mayPost: boolean; readonly posts: readonly { readonly act: string; readonly seq: number }[];
  readonly reactions: OfferedReactions | null; readonly limits: { readonly postMaxLength: number; readonly wordsMost?: number };
}
export function visitSchema(f: VisitFacts): Record<string, unknown>;
export function repairVisit(raw: unknown, f: VisitFacts): { readonly reply: { readonly words: string; readonly to: string | null; readonly note?: string } | null; readonly reactions: readonly Chosen[]; readonly trims: readonly Trim[]; readonly why?: string };
```

- `indexLines` has, for each thread in the order given, one line that starts with its number from 1 and holds its title, its board, each of its marks, and its `fresh` and `reactions` counts. A title of more than one line is one line.
- With `post`, it holds the post's `reason`, and `mayStart` where it is not null. It says of each `reactOnly` thread, and of no other, that the persona cannot post there. With `post` null it says the persona has no post to write today, and says `reactOnly` of none.
- `browseSchema` has `open`, a required array of whole numbers with no `maxItems`. It has `start`, a boolean, only where `post.mayStart` is not null.
- `repairBrowse` turns `open`'s numbers into thread ids, in the order given. It drops with a trim a number with no thread, a repeat, and any after the third. `open: []` is an answer. A whole number given as text is read. An answer with no `open` list is not ok and says why. `start` is true only where it was offered and answered true.
- `keepsReply` is true at depth 0 and at keep 1, false at keep 0 and depth 1 or more, and gives the same answer for the same arguments. Over 2,000 days at depth 1 and keep 0.5 it is true 45% to 55% of the time.
- `visitSchema` with `mayPost` requires `choice` (`reply` or `quiet`) as its first property and has `words` and `to`. Without it, it has none of the three. It has `reactions` exactly where `reactions` is not null, and it is then required.
- `repairVisit` with `choice: 'reply'` and words gives them, `to` the Act of the numbered post, or null where the number is absent or not shown. Words with no `choice` are a reply. `quiet` gives no reply, whatever `words` says. Without `mayPost`, no answer gives a reply. Words too long are cut as `repairChatter` cuts them, and a `note` that is text is kept with its reply.
- An answer whose reply is empty gives `reply` null, a `why`, and the reactions.
- `repairVisit` never throws, and gives no reactions where none were offered.
- `schemaProblems` (`engine/system/schema.ts`) finds none in `browseSchema` and `visitSchema`, with everything offered: 30 threads, 16 feelings, `mayPost`.
- `DUTY_SPECS.browse` is `{ mode: 'chat', tier: 'light' }`.

Acceptance: `engine/system/browse.acceptance.test.ts`, `engine/system/visit.acceptance.test.ts`

## Task 7. The reads of a visit, and its record

Model: sonnet
PR: 7, after 3

**Files:** `supabase/migrations/1150_staff_visits.sql`; `supabase/tests/1150-staff-visits.sql`; `supabase/tests/0005-default-deny.sql`; the export's table list.

- `staff_visits (session, staff, at, finished_at, opened, post, chars, record)`, keyed by the session. A claim is the row; finishing fills the rest, once. A visit whose run died stays unfinished and is not tried again: the persona's next visit is its next look.
- `staff_index` reads only what every reader sees: `thread_list` and the public views. It reads threads on open boards that are not The System's and not in `boards_shut_to_staff`, with a post in the last 7 days, the newest first.
- `fresh` counts players' posts since the persona's newest finished visit began, or in the last 24 hours where it has none. The visit now running is claimed and not finished, so it does not hide what is new.
- `reactions` is the public count over the thread's posts of the last 7 days (`reaction_tallies_open`, so a totals veil counts none).
- `closed` is true where a post by the persona would be refused: it is locked out of the thread, or the thread takes no posts.
- The cost is the threads it lists and never the board's history. Check its plan on a busy board and with stale statistics.

Boundary: supabase/migrations/1150_staff_visits.sql, supabase/tests/setup/fixtures.sql

Spec: a visit is a `staff_sessions` row. The functions are called as the service role.

- `claim_staff_visit(in_session bigint) returns boolean`: true the first time for a visit open now of a persona holding a posting office; false the second time, before the visit opens, after it ends, and for a benched persona.
- `finish_staff_visit(in_session bigint, in_opened uuid[], in_post uuid, in_chars integer, in_record jsonb) returns void` fills the claimed row. For a visit never claimed it raises.
- `staff_index(staff_key text, most integer) returns jsonb` lists at most `most` threads, the newest last post first, each with exactly `thread`, `title`, `board` (the board's name), `starter` (a character's name or null), `yours`, `posts`, `fresh`, `lastBy`, `lastAt` (ms), `lastAct`, `reactions`, `unreacted`, `closed`.
- `lastBy` is a character's name, and `posts` counts the thread's posts.
- It leaves out a thread on The System's board, on a closed board, one that `thread_list` does not hold, and one whose last post is more than 7 days old.
- `yours` is true only in a thread the persona started.
- `fresh` counts a player's post made after the persona's newest finished visit began, and neither one made before it nor the persona's own. With no finished visit, and so also during its first, it counts the last 24 hours.
- `reactions` is the sum of the posts' public counts. `unreacted` is true where a post that `fresh` counts has no reaction.
- `closed` is true in a thread the persona is locked out of, and false in the same thread for another persona.
- `anon` and `authenticated` can execute none of these and cannot read `staff_visits`.

Acceptance: `supabase/tests/1150-staff-visits.acceptance.sql`

## Task 8. The setting, and reactions from a summoned reply

Model: sonnet
PR: 8, after 4, 6

**Files:** `supabase/migrations/1160_pool_reactions_setting.sql` (`setting_pool`); `supabase/tests/1160-pool-reactions-setting.sql`; `engine/rules/types.ts` (`PoolSettings`), `engine/rules/instance.ts` (`poolRule`); `supabase/functions/_shared/staff-reactions.ts`; `supabase/functions/summons/core.ts` and its tests.

- `pool.reactions`, a boolean, optional in the row, the setting's rule and the type. Absent is off. Divided World does not set it until Task 11.
- `_shared/staff-reactions.ts` holds what a turn and a visit share: `offerReactions` (from a thread's read, `staff_may_react` and `left_by_staff`, to an `OfferedReactions` or null) and `leaveReactions` (the scattered times and `queue_staff_reactions`).
- A turn by a persona on the chat voice, with the setting on, is offered reactions to the posts and plays its read shows. Where the gate's read fails, whatever it threw, or passes nothing, the turn is as it is today. The laid summons tests read Divided World's own settings, so from Task 11 they run with the setting on.
- Reactions are queued after the post or the pass is written. A failure to queue is on the turn's record and changes nothing else. A turn that passes may still react.
- Their times run to an hour past the visit's end as the run read it.

Boundary: supabase/functions/summons/core.ts, supabase/functions/_shared/rpc.ts, engine/rules/instance.ts, engine/rules/types.ts, instances/divided-world/index.ts, supabase/migrations/1160_pool_reactions_setting.sql, supabase/tests/setup/fixtures.sql

Spec: `runSummons(db, models, instance, slot, clock)` with a fake `db` and fake `models`, as `supabase/functions/chatter/pool-length.acceptance.test.ts` runs a turn. The settings come from `instance_settings`.

With `pool.reactions` true, FanGaME answering one reply, `staff_may_react` answering that reply's Act and `left_by_staff` answering `[]`:

- The call's schema has a `reactions` property, and its system prompt holds `#` and the reply's number.
- An answer `{ words, reactions: [{ on: <the reply's number>, feeling: 'fire' }] }` writes the turn, and then calls `queue_staff_reactions` once with `staff_key` `'fangame'`, `in_session` the visit, and one row with that Act, `fire` and an `at` between the clock and an hour past the visit's end.
- An answer with no `reactions` writes the turn and queues nothing.
- `queue_staff_reactions` throwing a `DatabaseError` leaves the turn's status `taken`.
- `staff_may_react` throwing a `DatabaseError`, or answering `[]`: the schema has no `reactions`, and the turn is taken.

With `pool.reactions` false, and with it absent: neither `staff_may_react` nor `queue_staff_reactions` is called, and the schema has no `reactions`.

- `setting_pool` answers null for a `pool` row with `reactions` true, with it false, and [holds] with none. It answers a problem for `reactions` of `"yes"` or 1.
- `instanceProblems` has none for Divided World with `settings.pool.reactions` true, and one for `"yes"`.

Acceptance: `supabase/functions/summons/turn-reactions.acceptance.test.ts`, `instances/divided-world/pool-reactions.acceptance.test.ts`, `supabase/tests/1160-pool-reactions-setting.acceptance.sql`

## Task 9. A visit, start to end

Model: sonnet
PR: 9, after 7, 8

**Files:** `supabase/functions/chatter/visit.ts` and `visit.test.ts`; `supabase/functions/chatter/core.ts` (`onePick`, whose writing half becomes a function the visit shares).

- **First a move with no change:** the half of `onePick` from the written post to its spend (the card, the note, the spend) becomes a function of its own. Every test of today passes as it stands.
- **The visit,** in order:
  1. With reactions off and no post to spend, it is skipped, with no claim and no call. So is a persona on the old voice.
  2. It is skipped where the run or the visit has no room for a call. Then `claim_staff_visit`; where that answers false it is skipped.
  3. `staff_index`, `pool_signals` of the last 24 hours with `candidates` for this persona's marks, and, with a post to spend, `pool_chains` of each thread's last Act. A thread is `reactOnly` where it is `closed` or `keepsReply` is false.
  4. With nothing in the index and no thread to start, it finishes with no call.
  5. The index call (duty `browse`). A failed or rejected one ends the visit; a post to spend stays for the persona's next visit of the day.
  6. Where it chose to start a thread, `onePick` on its pick with `startThread` true. The threads it opens after that are for reacting.
  7. Each opened thread in the order chosen: `pool_read`, `offerReactions`, and the thread call (duty `chatter`) where there is something to offer. At most one reply in a visit, and none once the post is spent.
  8. `finish_staff_visit`, whatever happened after the claim.
- **A reply** answers the post it names, else the newest shown that is not its own. It is written with the day's marker (`{ pool: day }`), so a crash before the spend is adopted as now, and its spend is under the pick's trigger.
- **A card** is offered with the reply where the pick has a card slot and the day has room, as now. It is cast on the post the reply answers.
- **The thread limit:** a start takes the week's thread at once, so a second persona in the same round is not offered one.
- Every model call is in the ledger. The visit's characters are on its row, and are not charged to `charsPerDay`.

Boundary: supabase/functions/chatter/visit.ts, supabase/functions/chatter/core.ts, supabase/functions/_shared/rpc.ts, engine/system/pool.ts, engine/rules/types.ts, instances/divided-world/index.ts

Spec:

```ts
export interface VisitInput {
  readonly db: Db; readonly models: Models; readonly instance: Instance; readonly context: Context;
  readonly staff: string; readonly session: { readonly id: number; readonly startsAt: string; readonly endsAt: string };
  readonly day: string; readonly clock: () => number; readonly room: () => boolean;
  readonly pick: PoolPick | null; readonly threadsLeft: number; readonly cardRoom: boolean;
  readonly publish?: (messages: readonly { topic: string; event: string; payload: unknown }[]) => void;
}
export interface VisitRecord {
  readonly staff: string; readonly session: number; readonly status: 'visited' | 'skipped' | 'rejected' | 'failed';
  readonly why?: string; readonly opened: readonly string[]; readonly reacted: number; readonly post?: string; readonly startedThread?: boolean;
}
export async function runVisit(v: VisitInput): Promise<VisitRecord>;
```

`instance` has its settings already read, with `settings.pool.reactions` true unless a case says otherwise. `db` and `models` are fakes. Two threads, T1 and T2, are in the index in that order, each with a player's newest post.

- No post to spend, and the index answer `{ open: [2] }`: it calls `claim_staff_visit`, then one `browse` call, then one `chatter` call; reads `pool_read` of T2 and not of T1; `opened` is `[T2]`; and `finish_staff_visit` is called once.
- The `chatter` answer `{ reactions: [{ on: <number>, feeling: 'fire' }] }`: `queue_staff_reactions` is called with that post, `reacted` is 1, and nothing is posted.
- With no post to spend, an answer that has `choice: 'reply'` and words posts nothing.
- A post to spend whose reason is in T1, and the persona opens T2 and replies there: one `write_staff_act` of kind `post` in T2, whose payload has the words and `pool: <day>`, and one `record_pool_spend` with the pick's trigger and that post.
- It replies in both T1 and T2: only the first is written. The second's reactions are still queued.
- It opens two threads and is quiet in both: no post, no spend, status `visited`.
- It opens `[]`: no `chatter` call, and the visit is finished.
- `claim_staff_visit` answers false: `skipped`, with no model call.
- Reactions off and no post to spend: `skipped`, with no claim and no model call.
- Reactions off and a post to spend: the visit runs, no call's schema has `reactions`, and nothing is queued.
- The `browse` answer has no `open` list: `rejected`, no post, no spend, and the visit is finished.
- The `chatter` call for T1 fails: T2 is still read and asked.
- `queue_staff_reactions` throws a `DatabaseError`: the post stands and is spent.
- `start: true` offered and chosen, with a pick that has an Act and a thread: one `write_staff_spin`, its spend has `started: true`, and no reply is written in a thread opened after it.
- A post to spend, and the thread it opens has `closed` true in the index: its `chatter` schema has `reactions` and no `choice`, and nothing is posted.
- `threadsLeft` 0: the `browse` schema has no `start`.
- A persona on the old voice: `skipped`, with no model call.

Acceptance: `supabase/functions/chatter/run-visit.acceptance.test.ts`

## Task 10. The persona lines and the rehearsal

Model: sonnet
PR: 10, after 9

**Files:** `instances/divided-world/system/personas/*.ts` (`reacts`); `instances/divided-world/rehearsal/visit-cases.ts` and its test; `tools/rehearse/visits.ts` and its test; `package.json` (`visits`).

- Each persona's `reacts` is its row of the design's section 6, written in the second person as its `ignores` is, with both ways in it. The owner edits them in this PR.
- `npm run visits` runs `runVisit` on the rehearsal's database and situations, for each persona, several times over, with a post to spend and without. It writes a page the owner can read: for each visit, what it opened, what it reacted to beside the post's words, and what it posted.
- The page opens with the counts the owner asked for: each persona's reactions by feeling and by quadrant; any persona that used only one side, liking or disliking; any quadrant nobody used; and the share of visits with a post to spend that spent it.
- It runs against localhost with the owner's key, as the other rehearsals do, and its stub runs in CI.
- If the counts show a persona that never dislikes, never likes or seldom posts, its line or `VISIT_PREMISE` changes here, and never by code that forces a choice.

Acceptance: by eye: each persona's line; on the rehearsal's page, that every persona uses both sides, that no quadrant goes unused, and that personas with a post to spend spend it often enough.

## Task 11. The round runs visits, and staff react

Model: sonnet
PR: 11

**Files:** `supabase/functions/chatter/core.ts` (`runRound`, `ChatterOutcome`), `handler.ts` and tests; `instances/divided-world/settings.ts` (`pool.reactions: true`); `instances/divided-world/guide/strategy-guide.md`; `docs/plans/2026-12-21-staff-voices-acceptance/amendments/`.

- **Visits run in the round,** after the day's picks are kept and before the pitches: each visit open now that has not been claimed, the one that ends soonest first, while the round has room. One that finds no room is taken by the next round.
- **A kept pick is a post to spend.** The round hands it to its persona's visit and no longer writes it, for a persona on the chat voice that keeps a visit on the day. The pick is otherwise written by code as now: for the old voice, and for a persona with no visit that day.
- **A post not spent by the day's last visit** is not written and not carried over. The week's allowance counts only what was spent, so it goes back by itself. A pick carried from the day before is written only where its persona had no visit that day.
- **One visit failing** is on the round's record (`visits`) and stops neither the other visits, nor the pitches. This holds whatever it threw, and not for a `DatabaseError` alone: the laid `pool-pitch` and `pitch-source-line` tests run rounds with
  a visit open, on fakes that throw a plain `Error` for a call they do not know. What stops a run today (`writePitches` names it) still stops it.
- `handler.ts` adds `claim_staff_visit`, `finish_staff_visit` and `queue_staff_reactions` to the calls that are not sent again.
- **The setting** is `true` in Divided World's settings, so the release writes it to the seed's `pool` row. The database already takes it (Task 8), and the functions deployed before this one drop a field they do not know.
- **The Strategy Guide.** Two places, in Gabe's voice, for the owner to edit. Each holds only where staff are switched on (`kayfabb:if system-on`).
  - After "Reactions are anonymous" in Reactions: "The staff leave reactions too. They're as anonymous as anybody's, so that tomato may have come from a robot."
  - In Mod Bots, the paragraph on Cores with no office ends: "Cores in every role read the board and react to posts, and they don't get paid for it. Please don't tell them."
- **An amendment.** `supabase/functions/chatter/pool-length.acceptance.test.ts` gives FanGaME an open visit beside a kept pick and expects code to write the pick. For its three modes that hold a pick (`reply`, `start`, `spin`) its `sessions_day` answers `[]`, so the pick is written as the case expects. Nothing it checks changes. The owner merges it.
- **Before this merges**, the owner has answered Task 10's check.

Boundary: supabase/functions/chatter/core.ts, supabase/functions/_shared/rpc.ts, instances/divided-world/index.ts

Spec: `runChatter(db, models, instance, slot, clock)` with fakes, as `supabase/functions/chatter/pool-pitch.acceptance.test.ts` runs a round, on a day already started.

- FanGaME has a visit open at the slot and no kept pick: `claim_staff_visit` is called with that visit, and there is one `browse` call.
- FanGaME has a visit open and a kept pick, and the `browse` answer opens nothing: nothing is posted and nothing is spent.
- The same, and it opens a thread the pick does not name and replies: the one post of the round is in that thread, and it is spent on the day.
- Its visit opens later in the day: no model call, no post.
- Its visits of the day are all over, with a kept pick unspent: no model call, no post.
- `claim_staff_visit` throws a database error: the round's status is `ok`, and an open pitch of another persona with a visit open is still written.
- [holds] A kept pick of a persona with no visit on the day is written in the pick's own thread.
- [holds] A kept pick of a persona on the old voice, with a visit open, is written in the pick's own thread.
- Divided World's `settings.pool.reactions` is true.

Acceptance: `supabase/functions/chatter/round-visits.acceptance.test.ts`, `instances/divided-world/pool-reactions-on.acceptance.test.ts`

## Review focus

- **Masks.** No page, payload, live update, hint, estimate or second of the minute may tell a staff reaction from a player's. Read `estimate_input`'s answer and the log's shares for one. The hint must follow a staff reaction as it follows a player's.
- **The settlement.** A disagreement between `settlement_input` and the engine stops every settlement after it. Run one end to end where staff are a post's only reactors, where a staff vote moves between windows, and on a card's ride, skim and outdraw.
- **Lurkers.** A rank that counts staff, or a crowd that does not.
- **Reads that grow.** `votes_given` must probe by act on both tables. `staff_index` must cost the threads it lists. `summons_tick` runs every minute on every instance.
- **Twice.** Two rounds on one visit, two runs on one waiting reaction, and a worker that dies between a reply and its spend, after a start, or between a claim and its finish.
- **The release.** The deployed `chatter` and `settle` run against each migration until they deploy.
- **The crowd's decisions.** A demand or a duel that opens between the choosing and the landing.
- **What is posted less.** A persona that never spends its post; a day whose visits are all missed while the round is down.
- **The accounts' checks.** Linked accounts, pay for reacting and a player's own reactions must not see a staff reaction.
