Record, written 2026-12-18.

# A move lands where it was sparked: plan

Carries out `docs/plans/2026-12-18-move-places-design.md`. Five PRs from `main`. Its acceptance pack is
`docs/plans/2026-12-18-move-places-acceptance/`; each PR's build lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-move-places-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code; the SQL suite runs against Postgres on localhost (`npm run test:sql`, or the file alone as
`tools/test-sql.mjs` allows). After the last task of a PR run `npm run typecheck` and `npm run build` once, with the
tails in the PR. No deployed database, bucket or connector is touched.

Flags: none. PR 1 adds a column and service-role functions no client can call, and nothing passes a place until PR 3.
PR 2 and PR 4 change pure engine modules whose places nothing forwards to the database until PR 3 and PR 5. PR 3 makes
the Boss's moves land in threads and brings the Guide's line with it, so the Guide is true from the PR that makes it
so. PR 5 adds the Mods' and the requests' places, which the Guide's line does not contradict. No PR adds a state.

**Release order.** One release per PR, none reshaping a setting. The migration takes a move's `place` key, and the old
functions ignore a key they do not read, so PR 3's and PR 5's functions may deploy before or after PR 1's migration is
applied: a place sent to the old functions is ignored and the move lands on the staff board. The migration is numbered
above main's newest when its build begins (the pack names it `0496`; if main has moved past it, the build renumbers the
migration and lays its test under the new number by an amendment, and the PR waits on the owner for it).

**The layers.** All engine: the migration, `engine/system/meeting.ts`, `engine/system/judgment.ts`,
`engine/system/chatter.ts`, `supabase/functions/meet/core.ts`, `supabase/functions/chatter/core.ts`,
`supabase/functions/staff/core.ts`, `supabase/functions/staff/report.ts`. Divided World: the Strategy Guide's one line
(`instances/divided-world/guide/strategy-guide.md`). No interface is added: a place is a thread, and no instance content
names one.

**The masks.** Added payload keys: a move's `place` (to `apply_meeting`, `boss_move_queue`, `apply_mod_move`,
`rule_request`), a bundle's `place`, and the queued row's `place` and `place_dropped`. All are service-side. The landing
writes the move's Act in a public thread; whether a place held is computed from the thread and its board alone. Nothing
reads who owns a character, a class or who reacted, and no timing depends on one.

**Ways out.** No state is added that a player, a character or a post can be put in. A move announced in a player
thread ends as every move does, and its end is written there.

## Task 1. The queue keeps a place, and the tick lands the move in it

Model: sonnet
PR: 1, after none

**Files:** `supabase/migrations/0496_move_places.sql` (new), `supabase/tests/0496-move-places.sql` (the builder's
tests). Latest definitions to copy whole, each changed only as the Spec says: `apply_meeting`
(`0495_staff_pitches.sql`), `boss_move_queue` and `apply_mod_move` (`0445_persona_lines.sql`), `system_tick`
(`0493_move_bands.sql`; the move's thread is chosen around its line 746). The header names the design's sections 1 to 5
and lists every function it copies, as the repository's migrations do.

Boundary: supabase/migrations/0496_move_places.sql

Spec:

```sql
alter table queued_moves add column place uuid references threads (id);
alter table queued_moves add column place_dropped text check (place_dropped is null or char_length(place_dropped) between 1 and 300);
alter table queued_moves add constraint queued_moves_place_once check (place is null or place_dropped is null);

-- Null when the thread takes a move now; else plain words. Stable, security definer, service_role only.
create function move_place_refusal(in_thread uuid) returns text;
```

`move_place_refusal(t)`:

| the thread | answer |
| --- | --- |
| null, or no row in `threads` | `'that thread does not exist'` |
| its board now (`thread_place(t)`) is The System's (`boards.is_system`) | `'that thread is on the staff''s board'` |
| its board now is not open (`board_is_open`) | `'that thread''s board is closed'` |
| otherwise | null |

A move's jsonb, wherever a function takes one (`apply_meeting`'s `moves[]` and each request's `move`,
`boss_move_queue`'s and `apply_mod_move`'s `move`), may carry `place`, a thread's id as text. `apply_meeting`'s
`bundles[]` entry may carry `place`, which applies to every part of that bundle. At the insert:

- `place` absent, null or blank: `place` and `place_dropped` stay null.
- `place` not a string, or not a uuid in any case: `place` null, `place_dropped` `'that is not a thread'`. A uuid in
  capitals is the same thread.
- a part of a bundle carrying a `place` of its own: ignored; the bundle's `place` is the one kept.
- a request's `move` on a reject: not queued, as now, so its place is never read.
- `move_place_refusal(place)` not null: `place` null, `place_dropped` its words.
- a `nameSuccessor` move, or a part of a bundle with a beat (`bundles[].beat` not null), with any place: `place` null,
  `place_dropped` `'this move is announced on the staff''s board'`.
- otherwise `place` is the thread and `place_dropped` null.

A dropped place never refuses the move: everything else is queued and answered exactly as before. No function's answer
changes shape.

`system_tick`, choosing a landing move's thread, in this order:

1. its bundle's arc announcement thread, as 0493 does, with 0493's fallback;
2. its bundle's earliest landed part's thread, as 0493 does;
3. its own `place`, when not null: the move's Act is written there by `write_staff_act` when `move_place_refusal(place)`
   is null and the write succeeds. When either fails, it opens a staff thread of its own
   (`open_staff_thread(due.staff, move_thread_title(...))`) and writes the Act there, and the row's `failed_at` is set
   and its `failure` is `'landed in a thread of its own: its chosen thread would not take it (' || <why> || ')'`, cut to
   500, where `<why>` is the refusal's words or the error's message cut to 300;
4. otherwise a staff thread of its own, as today.

Every other part of the landing (the alerts, dependencies, the trophy, the describe, the end of a spent move) is
unchanged. A move landed in a player thread is a `move` Act there like any other: its keep, end, memo, appeals and
rulings follow it as they already follow its Act.

Error states: none new. `move_place_refusal` raises nothing.

Acceptance: `supabase/tests/0496-move-places.acceptance.sql`

## Task 2. The meeting names a place for each move, its bundle and each request

Model: sonnet
PR: 2, after none

**Files:** `engine/system/meeting.ts`, `engine/system/beats.ts` (`PlannedBundle`), `engine/system/meeting.test.ts`
(the builder's tests; `DESIGN_PROPERTIES` becomes `{ moves: 39, bundle: 40, staff: 33, self: 14 }` and `OPTIONAL` as
the schema now counts, each within the provider's rules).

Boundary: engine/system/meeting.ts

Spec:

```ts
// engine/system/meeting.ts
export const MOVE_PLACE_WORDS: string;   // exactly the text below
export interface PlannedMove { /* as now, and */ readonly place: string | null }       // a lowercase thread id
export interface PlannedRequest { /* as now, and */ readonly place: string | null }    // the request's thread, lowercase
// engine/system/beats.ts
export interface PlannedBundle { /* as now, and */ readonly place: string | null }     // lowercase thread id
```

`MOVE_PLACE_WORDS`:

> Each move lands as a post. Say where in "place": the id of a thread you were given, when the move answers something
> said in that thread, or "staff" for a thread of its own on the staff board, when it reaches beyond one thread. Your
> bundle lands in one place, which you name in "bundle_place" with your staff. For a request you fulfill, "here" lands
> its move in the request's thread and "staff" on the staff board.

The schema (`partSchema`): each item of `moves` gains `place: { type: 'string', maxLength: 64 }`, required in the asked
form and optional in the rule. The staff part gains `bundle_place: { type: 'string', maxLength: 64 }`, optional in both
forms, and each item of `requests` gains `place: { type: 'string', enum: ['here', 'staff'] }`, optional in both forms.
Every part passes `schemaProblems` and has at most 40 properties. The staff part's ask names `bundle_place`.
`meetingSystemPrompt` includes `MOVE_PLACE_WORDS` once, wherever it lists the moves.

`repairAnswer` (`t` below is the value trimmed, compared case-insensitively):

| field | value | planned | trim |
| --- | --- | --- | --- |
| `moves[i].place` | absent, blank or `staff` | `place: null` | none |
| `moves[i].place` | a uuid in `c.threads` | `place: t` lowercased | none |
| `moves[i].place` | anything else | `place: null` | `{ path: 'moves[<i>].place', predicate: 'isShownThread', before: 1, after: 0 }` |
| `bundle_place` | as `moves[i].place`, the same rule | the Boss's own bundle's `place` | path `'bundle_place'` |
| `bundle_place` | any, with no own bundle answered | nothing | none |
| `requests[i].place` | `here`, ruling `fulfill` | `place`: that request's `thread` from `c.requests.shown`, lowercased | none |
| `requests[i].place` | absent, blank, `staff`, or a reject | `place: null` | none |
| `requests[i].place` | anything else | `place: null` | `{ path: 'requests[<i>].place', predicate: 'isPlace', before: 1, after: 0 }` |

A beat's bundle always has `place: null`. A place never drops a move, a bundle or a ruling: every other field repairs
exactly as before. `<i>` is the item's index in the answer as given, before any item is dropped, written in brackets as
the meeting's other trims are.

Acceptance: `engine/system/meeting-place.acceptance.test.ts`

## Task 3. The meeting's places reach the queue, and the Guide says so

Model: sonnet
PR: 3, after 1, 2

**Files:** `supabase/functions/meet/core.ts` (the `apply_meeting` payload, around its line 652),
`supabase/functions/meet/core.test.ts` or the nearest test of that call (the builder's tests),
`instances/divided-world/guide/strategy-guide.md` (one line).

Boundary: supabase/functions/meet/core.ts, engine/system/meeting.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec:

- Each of the payload's `moves[]` carries `place` when the planned move's `place` is not null, and has no `place` key
  otherwise.
- Each of the payload's `bundles[]` carries `place` when the planned bundle's is not null, and no key otherwise.
- Each of the payload's `requests[]` with a `move` carries `place` inside that `move` when the planned request's
  `place` is not null, and no key otherwise.
- Nothing else in the payload changes.
- The Strategy Guide's line "These moves are announced in [Staff Announcements](/b/announcements)." becomes "These
  moves are announced in [Staff Announcements](/b/announcements), or right in the thread that gave the Boss the
  idea." The rest of that paragraph is unchanged.

Acceptance: `supabase/functions/meet/meet-place.acceptance.test.ts`, and by eye: the owner reads the Guide's line in
Gabe's voice.

## Task 4. A Mod's judgment and a staff turn's request name `here` or `staff`

Model: sonnet
PR: 4, after none

**Files:** `engine/system/judgment.ts` (`ModMove`, `ModMoveContext`, `repairModMove`, and the prompt text that
describes the move to a judgment), `engine/system/chatter.ts` (`RulingFacts`, `requestSchema`, `repairRuling`),
`engine/system/judgment.test.ts` and `engine/system/chatter.test.ts` (the builder's tests).

Boundary: engine/system/judgment.ts, engine/system/chatter.ts

Spec:

```ts
// engine/system/judgment.ts
export const MOD_PLACE_WORDS: string;   // exactly the text below
export interface ModMove { /* as now, and */ readonly place?: string | null }       // a lowercase thread id
export interface ModMoveContext { /* as now, and */ readonly here?: string }        // the thread the call read, any case
// engine/system/chatter.ts
export interface RulingFacts { /* as now, and */ readonly thread?: string }         // the turn's thread, any case
```

`MOD_PLACE_WORDS`:

> Your move lands as a post. Say where in "place": "here" lands it in this thread, when it answers something said here,
> and "staff" in a thread of its own on the staff board, when it reaches beyond this thread.

`repairModMove(raw, ctx)`, for a move it keeps (a dropped move is dropped as now, with no place):

| `raw.place` | `ctx.here` | `move.place` | trim |
| --- | --- | --- | --- |
| absent, blank or `staff` | any | `null` | none |
| `here` | set | `ctx.here` lowercased | none |
| `here` | absent | `null` | `{ path: 'move.place', predicate: 'hasHere', before: 1, after: 0 }` |
| anything else | any | `null` | `{ path: 'move.place', predicate: 'isPlace', before: 1, after: 0 }` |

`here` and `staff` are compared trimmed and case-insensitively, as in Task 2. A place never drops the move. A judgment's
prompt includes `MOD_PLACE_WORDS` once, where the move is described, when its input names the thread it read
(`ModPromptInput.thread`); one without includes nothing new.

`requestSchema`: the `move` object gains `place: { type: 'string', enum: ['here', 'staff'] }`, not required; the request
block still passes `schemaProblems`. The prompt words that offer a request block include `MOD_PLACE_WORDS` once.
`repairRuling(raw, ruling)`: for a fulfill whose move it keeps, `move.place` follows the table above with `ruling.thread`
in `ctx.here`'s place, for the Boss's office and the Mod's alike. A reject or a confer has no place.

Acceptance: `engine/system/judgment-place.acceptance.test.ts`, `engine/system/chatter-place.acceptance.test.ts`

## Task 5. The Mods' and the turns' places reach the queue

Model: sonnet
PR: 5, after 1, 4

**Files:** `supabase/functions/staff/core.ts` (the visit's context, around its line 280, and the `apply_mod_move`
call), `supabase/functions/staff/report.ts` (around its line 131, and its `apply_mod_move` call),
`supabase/functions/chatter/core.ts` (`readRuling`, around its line 568: the facts gain the turn's thread), and their
tests (the builder's).

Boundary: supabase/functions/staff/core.ts, supabase/functions/staff/report.ts, supabase/functions/chatter/core.ts, supabase/functions/summons/core.ts, engine/system/judgment.ts, engine/system/chatter.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec:

- A visit's judgment context has `here` set to the visited thread; a report's verdict context has `here` set to the
  reported post's thread. A patrol's context has no `here`.
- The move each sends to `apply_mod_move` carries `place` when the repaired move's `place` is not null, and no `place`
  key otherwise.
- `readRuling`'s facts have `thread` set to the turn's thread, for the Boss's office and the Mod's. The ruling handed to
  `write_staff_turn` carries `place` inside its `move` when the repaired move's `place` is not null, and no key
  otherwise.
- Nothing else in what they send changes.

Acceptance: `supabase/functions/staff/staff-place.acceptance.test.ts`, `supabase/functions/chatter/chatter-turn-place.acceptance.test.ts`

## Review focus

- Acts an instance already holds: a queued row from before the migration has a null place and must land exactly as
  0493 lands it; a bundle part's thread must still follow its earliest landed part when that part landed in a place.
- The landing's fallback runs inside the move's own block: a failed write in the place must not take the move's other
  effects with it, nor leave an empty staff thread behind when the place succeeds.
- A thread moved to The System's board, or its board closed, in the day a structural move waits: the landing must
  fall back, and the row must say why in plain words.
- A move in a player thread is a post-like Act among players' posts: check that nothing on a player board (thread
  lists, unread counts, the reader's catch-up, quotes, spins, the band's live turnover) assumed a `move` Act lives on
  the staff board.
- A retried meeting or turn must not queue a move twice with two different places.
- The prompt's added words, at every meeting, turn and judgment, at a busy instance's call volume.
