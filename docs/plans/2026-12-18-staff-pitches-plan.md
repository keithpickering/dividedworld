Record, written 2026-12-18.

# Staff-pitched threads: plan

Carries out `docs/plans/2026-12-18-staff-pitches-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-18-staff-pitches-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-staff-pitches-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code; the SQL suite runs against Postgres on localhost (`npm run test:sql` or the file alone, as
`tools/test-sql.mjs` allows). After the last task run `npm run typecheck` and `npm run build` once, with the tails in the
PR. No deployed database, bucket or connector is touched. Task 9 reads en.wikipedia.org and query.wikidata.org, public
pages, by hand; nothing in the build fetches.

**Release order.** One release. `pool.pitchesWeekly` is a field added to the `pool` row: the release writes the seed
before the functions deploy (the release-order design, D3), so the new functions meet a row that holds it, and the old
functions drop a field they do not know (D4). The migration's `apply_meeting` takes a payload with or without `pitch`,
so the minutes between the schema job and the functions job need nothing. The migration is numbered above main's newest
when the build begins (the pack names it `0494`; if main has moved past it, the build renumbers the migration and lays its test under the
new number by an amendment, as `docs/plans/2026-12-13-outbox-kick-acceptance/amendments/` did, and the PR waits on the
owner for it).

**The layers.** Engine: `engine/system/calendar.ts` (new), `engine/rules/types.ts` (`SystemContent.calendar`,
`PoolSettings.pitchesWeekly`), `engine/rules/instance.ts`, `engine/system/meeting.ts`, `engine/system/digest.ts`,
`engine/system/chatter.ts`, `supabase/functions/meet/`, `supabase/functions/chatter/`, `supabase/functions/_shared/`
as needed, the migration, and `tools/calendar/` (names no instance). Divided World: `instances/divided-world/settings.ts`,
`system/feeds.ts`, `system/real-world.ts`, `system/calendar.ts` and `system/calendar.json` (new), `system/index.ts`.
The interface that carries the instance's content in is `SystemContent.calendar` (optional: an instance with none is
shown no On this day section).

**The masks.** Added responses and payloads: the meeting's prompt (pitchable personas' hobbies and beats, the open
boards, the day's calendar, the week's pitches left), the digest's Pitches part (a thread's reply count and its public
reaction count), the pitch call's prompt, and the pitched thread itself. None reads who owns a character, a class or who
reacted: hobbies, beats and pitches are The System's own rows, a reaction count is the public tally summed, and the
calendar and feeds are outside the game. No timing depends on a private fact: a pitch is written when its persona's
session is open, which is drawn from the persona and the day.

**Ways out.** A pitch is staff state and ends by itself: written, passed, dropped, or lapsed when the next meeting is
applied. No state is added that a player, a character or a post can be put in; a pitched thread is a staff thread like
those the pool already writes.

## Task 1. The calendar: its shape, its day, its checks

Model: sonnet

**Files:** `engine/system/calendar.ts` (new: everything in the Spec, its header naming the design's sections 4, 5 and
7), `engine/system/calendar.test.ts` (the builder's tests), `engine/rules/types.ts` (`SystemContent` gains
`readonly calendar?: Calendar`, imported as a type from `engine/system/calendar.ts`; check first that the import keeps
the layer check green, else the types move into `types.ts` and `calendar.ts` imports them), `engine/rules/instance.ts`
(`instanceProblems`: when `system.calendar` is present, its `calendarProblems` are the instance's problems).

Boundary: engine/system/calendar.ts, engine/rules/instance.ts, instances/divided-world/index.ts

Spec:

```ts
// engine/system/calendar.ts
export const CALENDAR_KINDS = ['release', 'hardware', 'event', 'business', 'legal', 'memorial', 'birthday'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];
export interface CalendarEntry {
  readonly day: string;            // 'MM-DD'
  readonly year: number;
  readonly kind: CalendarKind;
  readonly names: readonly string[];
  readonly line: string;
  readonly source: string;          // the article or item the fact came from, e.g. 'Wikipedia: 2001 in video games'
}
export interface Calendar { readonly entries: readonly CalendarEntry[]; readonly memorialYears: number }
export const CALENDAR_LINE_MOST = 200;
export const CALENDAR_DAY_MOST = 12;
export function calendarDay(calendar: Calendar, at: number, most?: number): CalendarEntry[];
export function calendarProblems(calendar: unknown): string[];
```

`calendarDay(calendar, at, most = CALENDAR_DAY_MOST)`, with `at` a time in milliseconds and its UTC date's month-day
and year `Y`:

- An entry is the day's when its `day` is that month-day. On February 28 of a year that is not a leap year, entries
  of `'02-29'` are the day's too.
- An entry whose `year` is above `Y` is never the day's.
- A `memorial` is the day's only when `Y - year >= calendar.memorialYears`.
- The day's entries are taken round-robin by kind in `CALENDAR_KINDS` order: the oldest of each kind that has one (by
  `year`, then `line` in code-point order), then the second of each, and so on, until `most` are taken or none is left.
  They are returned in that order.
- `most` of 0 or less returns `[]`. The result is a new array; the calendar is not changed.

| calendar (day's entries) | at | result |
| --- | --- | --- |
| release 1990, release 1985, event 2001 on 12-18 | 2026-12-18 | release 1985, event 2001, release 1990 |
| hardware 2001 on 12-18 | 2026-12-17T23:59:59Z | `[]` |
| memorial 2015 on 12-18, memorialYears 10 | 2026-12-18 | `[]` |
| memorial 2016 on 12-18, memorialYears 10 | 2026-12-18 | the memorial |
| memorial 2016 on 12-18, memorialYears 0 | 2026-12-18 | the memorial |
| release 2027 on 12-18 | 2026-12-18 | `[]` |
| event 2000 on 02-29 | 2027-02-28 | the event |
| event 2000 on 02-29 | 2028-02-28 | `[]` |
| event 2000 on 02-29 | 2028-02-29 | the event |
| 20 releases on 12-18 | 2026-12-18, most 12 | the 12 oldest |
| 3 entries on 12-18 | 2026-12-18, most 0 | `[]` |

`calendarProblems(calendar)` returns `[]` for a well-formed calendar, else one string for each problem. A problem about
an entry names it as `calendar entry <i>` (its index from 0). The problems:

- not an object, or `entries` not an array: one problem, and nothing else is checked;
- `memorialYears` not a whole number from 0 to 100;
- an entry not an object;
- `day` not `MM-DD` naming a real month-day (`'02-29'` is real; `'02-30'`, `'13-01'`, `'1-01'` are not);
- `year` not a whole number from 1900 to 2100;
- `kind` not one of `CALENDAR_KINDS`;
- `names` not an array of strings each non-blank after trimming, or empty;
- `line` blank after trimming, longer than `CALENDAR_LINE_MOST` characters, or holding a line break;
- `source` blank after trimming;
- a second entry with the same `day`, `year` and `line` as an earlier one (the later one is named).

`instanceProblems(instance)` holds `calendarProblems(instance.system.calendar)` among its own when `system.calendar`
is not `undefined`; an instance with no calendar has no problem for it `[holds]`.

Acceptance: `engine/system/calendar.acceptance.test.ts`, `instances/divided-world/instance-calendar.acceptance.test.ts`

## Task 2. The setting: `pool.pitchesWeekly`

Model: inline

**Files:** `engine/rules/types.ts` (`PoolSettings.pitchesWeekly: number`, with a doc line naming the design's section 2),
`engine/rules/instance.ts` (`POOL_WHOLE` and the pool rule: a whole number from 0 to 7; its shape words name it),
`instances/divided-world/settings.ts` (`pitchesWeekly: 2`, its comment naming the design), the settings tests that list
the pool's fields (`engine/rules/settings-held.test.ts` and any fixture that builds a whole `pool`). The SQL side is
Task 3's.

Boundary: engine/rules/instance.ts, instances/divided-world/index.ts

Spec: `settingsProblems(settings)` with Divided World's settings, `pool.pitchesWeekly` set to each value:

| `pitchesWeekly` | problems |
| --- | --- |
| 2 | none `[holds]` after the build (Divided World's own value) |
| 0 | none |
| 7 | none |
| 8 | one, naming `pitchesWeekly` |
| -1 | one, naming `pitchesWeekly` |
| 1.5 | one, naming `pitchesWeekly` |
| absent | one, naming `pitchesWeekly` |

Acceptance: `instances/divided-world/pitches-weekly.acceptance.test.ts`

## Task 3. The database: pitches, their threads, their passes and the digest's part

Model: sonnet

**Files:** `supabase/migrations/0495_staff_pitches.sql` (new; its header lists what it adds, its masks and its ways out,
as 0477's does), `supabase/tests/0495-staff-pitches.sql` (the builder's tests). Everything in the Spec. `apply_meeting`
is redefined from 0477's text with the pitch added and nothing else changed; `staff_notes_recent` from 0085's;
`setting_pool` from 0421's. `DIGEST_PARTS` (`engine/system/digest.ts`) gains `{ key: 'pitches', fn: 'digest_pitches' }`
in Task 4, so the part's SQL is here and its reading there.

Boundary: supabase/migrations/0495_staff_pitches.sql

Spec:

**The table.** `staff_pitches`: `id bigint` identity primary key; `meeting bigint not null unique references meetings`;
`staff text not null references characters (staff)`; `board text not null` (a slug, or `''` for "the beats decide");
`subject text not null` (1 to 200 characters after trimming); `interest text not null default ''` (at most 120);
`source_kind text` (`'feed'` or `'day'`) and `source_text text` (1 to 300), both null or both set; `state text not null
default 'open'` (`open`, `written`, `passed`, `lapsed`, `dropped`); `why text` (at most 280); `thread uuid references
threads`, `post uuid references acts`, both set exactly when `state = 'written'`; `at timestamptz not null default now()`;
`ended_at timestamptz`, set exactly when `state <> 'open'`. Row level security on. Its one policy, `digest_reads`, lets
`kayfabb_digest` select (with a column grant), as `staff_requests` does (0424), so `digest_pitches` reads it; no
client role reads or writes it, and only `security definer` functions write it. A row's `state` changes once, from `open`; no other column changes after insert.

**The week.** A pitch's week is the UTC week, Monday to Sunday, of its `ended_at` (as `pool_week` counts days).
`pitches_left(at timestamptz) returns integer`: `pool.pitchesWeekly` (0 when the row lacks it) less the pitches
`written` with `ended_at` in `at`'s week, less the pitches `open` now; never below 0.

**`pitch_boards() returns jsonb`:** `[{slug, name}]` of the boards a thread may be started on now (`not is_system and
board_is_open(id)`), by name, then slug.

**`apply_meeting`** reads `payload -> 'pitch'`: an object `{staff, board, subject, interest, source_kind, source_text}`,
or absent, or null. Before reading it, every `open` pitch of another meeting becomes `lapsed`, `why` "the next
meeting came before it was written", `ended_at` now. Then the pitch is stored for this meeting when all hold: `staff`
is a persona whose office now (`staff_office_now`) is `boss`, `mod` or `member`; `subject` is non-blank; and
`pitches_left(now())` is above 0. `subject`, `interest` and `source_text` are cut to their bounds; a `board` that is not
a slug `pitch_boards()` lists is stored as `''`; a `source_kind` outside the two, or a blank `source_text`, stores
neither. Its result gains `pitch`: `'stored'`, `'none'` (no pitch in the payload) or `'refused: <why>'` (which check
failed, in plain words). An already applied meeting returns as today, writing and lapsing nothing.

**`open_pitches() returns jsonb`:** the `open` pitches, oldest first:
`[{id, meeting, staff, board, subject, interest, source_kind, source_text, at}]`.

**`write_pitch_thread(pitch bigint, title text, body text, fallback text default null) returns jsonb`:** takes the
pitch's row for update. Not `open`: raises `55000` "that pitch is no longer open". Its persona not in a posting office
now: the pitch becomes `dropped`, `why` "the persona is no longer on staff", and it returns `{status: 'dropped', why}`.
`title` and `body` are held by `within` as `write_staff_thread` holds them (raising, the pitch left open). The board is
the pitch's when it is non-blank, exists, is not The System's and `board_is_open`; else `fallback`, on the same terms;
the chosen board is taken with `lock_board_start` and checked again after it. When neither takes it, the pitch becomes
`dropped`, `why` "no board would take the thread", and it returns `{status: 'dropped', why}`. Else the thread and its
first post are written as `write_staff_thread` writes them, the post's payload marked `{"pitch": <id>}`; the pitch becomes
`written` with `thread`, `post` and `ended_at`; it returns `{status: 'written', board: <slug>, thread: <projection>,
act: <projection>}`. One transaction: a thread is never written for a pitch left open, and a pitch is never written
twice.

**`pass_pitch(pitch bigint, reason text) returns jsonb`:** not `open`: raises `55000` "that pitch is no longer open".
Else `passed`, `why` the reason trimmed and cut to 280 (blank: "no reason given"), `ended_at` now; returns
`{status: 'passed'}`.

**`drop_pitch(pitch bigint, why text) returns jsonb`:** as `pass_pitch`, to `dropped`.

**`staff_notes_recent(of_staff, since, most)`:** its list also holds the persona's passes ended after `since` (all when
`since` is null), each as `I passed on a thread about "<subject>": <why>`, placed by `ended_at` among the notes by
`at`; `most` counts both, newest kept, returned oldest first.

**`digest_pitches(since timestamptz, until timestamptz)`**, the digest's part (called, owned and granted as the other parts are, `DIGEST_PARTS`, 0464):
the pitches whose `at` is within seven days before `until`, newest first, at most 20:
`[{id, staff, subject, board, state, why, at, thread: {id, title} | null, replies: <posts after the first> | null,
reactions: <public reactions on the thread's posts> | null}]`; `thread`, `replies` and `reactions` are null unless
`written`. It reads no reactor, owner or class.

**`setting_pool`** accepts `pitchesWeekly`, a whole number from 0 to 7, and still accepts a row without it.

Every new function is `security definer`, revoked from `public, anon, authenticated` and granted to `service_role`.

| Case | Result |
| --- | --- |
| `apply_meeting` with a pitch for a member persona, `pitchesWeekly` 2, none this week | `pitch: 'stored'`; `open_pitches()` lists it |
| the same, the staff key a benched persona | `pitch: 'refused: …'`; nothing stored |
| the same, `pitchesWeekly` 0 | refused |
| two written this week, `pitchesWeekly` 2 | refused |
| one passed, one lapsed and one dropped this week, `pitchesWeekly` 2 | stored |
| `pitches_left(now())` with one written this week and one open, `pitchesWeekly` 2 | 0 |
| a written pitch whose `ended_at` is last Sunday 23:59 UTC, applied Monday | stored (`pitchesWeekly` 1) |
| a board slug that is not listed | stored with `board = ''` |
| `source_kind` `'feed'`, `source_text` `'  '` | stored with neither |
| a second meeting applied while the first's pitch is open | the first `lapsed`, with its `why` |
| the same meeting applied again | `already applied`; the earlier pitch not lapsed again, nothing stored again |
| `write_pitch_thread` on an open pitch with an open board | `written`; the thread on that board; the post's payload has `pitch` |
| … whose board is The System's board, a fallback that is open | `written` on the fallback |
| … whose board is closed and no fallback | `dropped`, "no board would take the thread"; no thread written |
| … called twice | the second raises `55000`; one thread |
| … the persona benched since | `dropped`, "the persona is no longer on staff" |
| … a title over `titleMaxLength` | raises; the pitch still `open` |
| `pass_pitch` with `''` | `passed`, `why` "no reason given" |
| `staff_notes_recent` after a pass and two notes | three lines in time order, the pass's in the stated words |
| `digest_pitches` | a written pitch with its thread's title, replies and reactions; a passed one with its `why` and nulls |
| `setting_pool` with `pitchesWeekly` 7, 8, absent | null, a problem naming it, null |

Acceptance: `supabase/tests/0495-staff-pitches.acceptance.sql`

## Task 4. The meeting asks for a pitch, and the digest shows its material

Model: sonnet

**Files:** `engine/system/meeting.ts` (the staff part's fields gain `pitch`; `MEETING_RULE`'s `pitch`; `PostingFacts`
gains `hobby` and `beats` and `pitchable`; `PromptFacts` gains `pitchesLeft`, `pitchBoards`, `sources`; a `pitchText`
in the staff part's prompt; the repair; `RepairedAnswer.pitch`), `engine/system/digest.ts` (`DIGEST_PARTS` gains
`pitches`; `Digest.pitches`; `renderDigest` numbers Outside, shows On this day and Pitches), their tests.

Boundary: engine/system/meeting.ts, engine/system/digest.ts, engine/system/calendar.ts

Spec:

```ts
// engine/system/meeting.ts
export const PITCH_SUBJECT_MOST = 200;
export const PITCH_INTEREST_MOST = 120;
export interface PlannedPitch { readonly staff: string; readonly board: string; readonly subject: string; readonly interest: string; readonly source: string | null }
// RepairedAnswer (repairAnswer's answer) gains: readonly pitch: PlannedPitch | null;
// PostingFacts gains: readonly hobby: string | null; readonly beats: readonly string[]; readonly pitchable: boolean;
// PromptFacts gains: readonly pitchesLeft: number; readonly pitchBoards: readonly { readonly slug: string; readonly name: string }[]; readonly sources: readonly string[];  // the ids shown, e.g. 'f1', 'd2'
// RepairContext (repairAnswer's facts) gains: readonly pitchable?: ReadonlySet<string>; readonly pitchBoards?: ReadonlySet<string>; readonly sources?: ReadonlySet<string>; readonly pitchesLeft?: number;

// engine/system/digest.ts
export interface DigestPitch { readonly id: number; readonly staff: string; readonly subject: string; readonly board: string; readonly state: 'open' | 'written' | 'passed' | 'lapsed' | 'dropped'; readonly why: string | null; readonly at: string; readonly thread: { readonly id: string; readonly title: string } | null; readonly replies: number | null; readonly reactions: number | null }
// Digest gains: readonly pitches?: readonly DigestPitch[];
export function renderDigest(digest: Digest, memory: Memory | null, feed: readonly string[], limits?: RequestLimits, words?: DigestWords, days?: readonly CalendarEntry[]): string;
```

**The staff part.** `MEETING_PARTS`' staff part answers `orders, patrols, points, requests, pitch`, and the part's
schema stays within the provider's 40 properties (the existing test that counts them holds it). `pitch` is optional in
the rule and asked as one object `{staff, board, subject, interest, source}`, every field a string, `source` blank for
none.

**The prompt.** The staff part's text gains the pitch section:

- `pitchesLeft` 0, or no posting persona `pitchable`: one line telling the meeting not to answer with a pitch.
- Else: the meeting may pitch at most one thread for a persona to start in its next session; how many the week has
  left; that it pitches only a subject that falls in the persona's own interests (its temperament, its hobby, its beats)
  and that the persona could speak about in its own voice without making light of what deserves care; that it pitches
  nothing when no persona fits; that the persona may decline; `board` is one slug of the list, `interest` is which of
  the persona's interests the subject comes from, `source` is the id of an Outside or On this day item when the pitch
  is about one. It lists each `pitchable` persona as `- <key>: <name>. Hobby: <hobby or "none yet">. Beats: <beats
  or "none">` and each pitch board as `- <slug>: <name>`.

**The repair** (in the same pass that repairs the points, each failure recorded as the others are, never a reason to
reject the answer):

| `pitch` answered | `RepairedAnswer.pitch` | recorded |
| --- | --- | --- |
| absent, null, or every field blank | null | nothing |
| `pitchesLeft` 0 | null | `pitch`, `weekHasRoom` |
| `staff` not in `pitchable` | null | `pitch.staff`, `pitchablePersona` |
| `subject` blank | null | `pitch.subject`, `nonBlank` |
| `subject` of 230 characters | kept, `subject` cut at a word to at most 200 | a trim on `pitch.subject` |
| `interest` of 150 characters | kept, cut at a word to at most 120 | a trim on `pitch.interest` |
| `board` not in `pitchBoards` | kept, `board: ''` | `pitch.board`, `shownBoard` |
| `source` `'f2'`, shown | kept, `source: 'f2'` | nothing |
| `source` `'f9'`, not shown | kept, `source: null` | `pitch.source`, `shownSource` |
| `source` `''` | kept, `source: null` | nothing |
| every field good | kept as answered, trimmed of outer whitespace | nothing |

**The digest.** `renderDigest`:

- The Outside section's items are numbered in the order shown: `- [f1] <title>`, `- [f2] …`.
- When `days` is given and non-empty, an **On this day** section follows Outside: `- [d1] <year> (<kind>): <line>`,
  in the order given. Empty or absent: the section reads "Nothing on this day." when the instance has a calendar, and is
  left out when `days` is `undefined`.
- When `digest.pitches` is given, a **Pitches** section: one line each, `- <staff>: "<subject>" (<state>)` followed by,
  for `written`, the thread's title, `<replies> replies` and `<reactions> reactions`; for `passed`, `lapsed` and
  `dropped`, the `why`. None: "No pitches in the last seven days." Absent (a database before the part): left out, and a
  part in `missing` says it could not be read, as other parts do.
- Every clip and cap the digest holds today holds for the new lines (a subject, a title, a calendar line and a why each
  clipped to one line of at most 200 characters).

Acceptance: `engine/system/meeting-pitch.acceptance.test.ts`, `engine/system/digest-pitches.acceptance.test.ts`

## Task 5. The meeting's run reads the material and keeps the pitch

Model: sonnet

**Files:** `supabase/functions/meet/core.ts` (`runMeeting`: the facts and the payload below; `MeetingOutcome`'s `ok`
gains `pitch`), `supabase/functions/meet/core.test.ts` (the builder's tests).

Boundary: supabase/functions/meet/core.ts, engine/system/meeting.ts, engine/system/calendar.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec: in a meeting that is held (`status: 'ok'`):

- **The facts.** Each posting persona's `hobby` is its newest memory's `hobby.name` (`staff_memory_latest`), null where
  it has none; its `beats` are its roster entry's; it is `pitchable` when its `voice` is `'chat'`. `pitchesLeft` is
  `pitches_left({at: <slot>})`; `pitchBoards` is `pitch_boards()`. `days` is
  `calendarDay(tuned.system.calendar, slotAt)` when the instance has a calendar, else `undefined`; the ids `d1…` name
  them in order, and the feed's titles are `f1…` in the order the digest shows them.
- **The payload.** A repaired `pitch` is sent to `apply_meeting` as `pitch: {staff, board, subject, interest,
  source_kind, source_text}`: a source `fN` is `'feed'` with that title as shown, a source `dN` is `'day'` with
  `<year>: <line>`, no source is both null. No pitch: `pitch` is left out of the payload.
- **The outcome.** `ok` gains `pitch: 'stored' | 'none' | string` as `apply_meeting` returned it (`'none'` where the
  database said nothing, a database before 0494).
- A read of `pitches_left` or `pitch_boards` that fails costs the meeting its pitch only: `pitchesLeft` 0, a note on
  the outcome's `notes` naming the read; the meeting goes on. A transport failure stops the run as everywhere.

| Case | Observed |
| --- | --- |
| `pitches_left` 0 | the staff part's system prompt says not to pitch; no `pitch` in `apply_meeting`'s payload whatever the model answers |
| `pitches_left` 2, the model pitches `fangame` on `video-games`, `source: 'f1'` | the payload's `pitch` names `fangame`, `video-games`, `source_kind: 'feed'`, `source_text` the first title |
| `source: 'd1'` on 2026-12-18 with a calendar entry 1985 on 12-18 | `source_kind: 'day'`, `source_text: '1985: <its line>'` |
| a persona with `voice: 'oldVoice'` | not listed as pitchable; a pitch naming it is not sent |
| an instance with no calendar | no On this day section in the digest message |
| `pitch_boards` raises a database error | no pitch sent; a note names the read; `status: 'ok'` |
| `apply_meeting` returns `pitch: 'stored'` | the outcome's `pitch` is `'stored'` |

Acceptance: `supabase/functions/meet/meet-pitch.acceptance.test.ts`

## Task 6. The persona's pitch call: its prompt, its schema and its repair

Model: sonnet

**Files:** `engine/system/chatter.ts` (`ChatterInput.pitch`, `PITCH_PREMISE`, `pitchSchema`, `PITCH_RULE`,
`PitchAnswer`, `repairPitch`, and `chatterPrompt`'s pitch branch), `engine/system/chatter.test.ts`.

Boundary: engine/system/chatter.ts

Spec:

```ts
export interface PitchFacts {
  readonly subject: string;
  readonly source: { readonly kind: 'feed' | 'day'; readonly text: string } | null;
  readonly board: string;   // the board's name, as players see it
}
// ChatterInput gains: readonly pitch?: PitchFacts;
export const PITCH_PREMISE: string;
export function pitchSchema(): Record<string, unknown>;
export const PITCH_RULE: Rule;
export type PitchAnswer =
  | { readonly decision: 'write'; readonly title: string; readonly words: string; readonly note?: string }
  | { readonly decision: 'pass'; readonly reason: string };
export function repairPitch(raw: unknown, limits: { readonly titleMaxLength: number; readonly postMaxLength: number }):
  { readonly ok: true; readonly answer: PitchAnswer; readonly trims: readonly Trim[] } | { readonly ok: false; readonly why: string; readonly trims: readonly Trim[] };
```

**The prompt.** `chatterPrompt(i)` with `i.pitch` set (and `startThread`, `spinning`, `offeredCards` as the run
sends them: true, false, none):

- The system holds `PITCH_PREMISE`: the staff meeting suggested a thread this persona might start; it is a suggestion,
  never an instruction; whether to write it is the persona's choice.
- It holds the subject, quoted; with a source, the source's text quoted as written, introduced as a headline (`feed`)
  or as this day in history (`day`); and the board's name.
- It says to answer pass, with a reason in its own words, when the subject is not something it would talk about, or
  not something it could talk about in its own voice without making light of what deserves care; and to answer write
  with a title (one line, at most `titleMaxLength` characters) and the opening post otherwise.
- It offers no card, and the line on cards says none is on offer.
- The message is "There is no thread yet; yours will be its first post." then "Write the title and the opening post, or
  pass."
- Everything else the system holds for a pick (the persona's self-prompt, career, memory, notes, talking points, the
  public record) is as `chatterPrompt` holds it today `[holds]`.

**The schema.** `pitchSchema()`: an object, `decision` an enum of `write` and `pass`, `title`, `words` and `reason`
strings, `note` a string; `decision`, `title`, `words` and `reason` required, `note` not; no other property.

**The repair.** `repairPitch(raw, limits)`:

| raw | result |
| --- | --- |
| `{decision: 'write', title: 'Is SMB3 overrated?', words: 'Discuss.', reason: ''}` | ok, write, as given |
| write with `title` of `titleMaxLength + 5` characters | ok, the title cut at a word to `titleMaxLength`, a trim on `title` |
| write with `words` over `min(postMaxLength, CHATTER_WORDS_MOST)` | ok, cut, a trim on `words` |
| write with `title` blank | not ok, `why` names `title` |
| write with `words` blank | not ok, `why` names `words` |
| write with `note` of 400 characters | ok, the note cut to the note's bound, a trim on `note` |
| `{decision: 'pass', title: '', words: '', reason: 'Not my scene.'}` | ok, pass, `reason: 'Not my scene.'` |
| pass with `reason` blank | ok, pass, `reason: ''` |
| pass with `reason` of 400 characters | ok, cut to 280, a trim on `reason` |
| `decision` missing or `'maybe'` | not ok, `why` names `decision` |
| not an object | not ok |

Acceptance: `engine/system/chatter-pitch.acceptance.test.ts`

## Task 7. The pool writes a pitch in its persona's session

Model: sonnet

**Files:** `supabase/functions/chatter/core.ts` (`runChatter` writes the open pitches after the picks and before the
turns; a new `onePitch`; `ChatterOutcome`'s `ok` gains `pitches: readonly PitchRecord[]`), its tests.

Boundary: supabase/functions/chatter/core.ts, engine/system/chatter.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec:

```ts
export interface PitchRecord {
  readonly pitch: number;
  readonly staff: string;
  readonly status: 'written' | 'passed' | 'dropped' | 'waiting' | 'already' | 'failed' | 'rejected';
  readonly why?: string;
  readonly post?: string;
  readonly board?: string;
}
```

In every round that reaches the picks (`status: 'ok'`), each of `open_pitches()`, oldest first:

- Its persona not in the roster: `drop_pitch(id, 'the persona is not in the roster')`, record `dropped`.
- Its persona's voice is not `chat`: `drop_pitch(id, 'its voice cannot write a title')`, record `dropped`.
- No session of its persona open at the round's slot (`sessions_day`), whether one is still to come today or none
  is: record `waiting`, no call (an unwritten pitch lapses at the next meeting).
- Its board is blank and the persona has no fallback board (below): `drop_pitch(id, 'no board would take the
  thread')`, record `dropped`, no call.
- Else one chat call, duty `chatter`, the light tier, `chatterPrompt` with the persona's reads as `onePick` gathers
  them (`personaReads`, its talking points, the public record) and `pitch: {subject, source, board}` where `board` is
  the name of the pitch's board as `pitch_boards()` lists it (read once in a round that has an open pitch; the slug
  where it is not listed; a blank board is named by the fallback below), schema `pitchSchema()`, rules `PITCH_RULE`; then `repairPitch`.
  - The call fails or is refused by the model layer: record `failed` or `rejected`; the pitch stays open for a later
    round.
  - `write`: `write_pitch_thread(id, title, words, fallback)`, `fallback` a board of the persona's beats chosen as
    `beatsBoard` chooses (seeded from the day, the persona and the pitch's id), or null where it has none. `written`:
    record `written` with `post` and `board`; then the answer's note, if any, by `write_staff_note` on that post (a
    failure there loses the note only). `dropped`: record `dropped` with the database's `why`.
  - `pass`: `pass_pitch(id, reason)`, record `passed`.
  - A `55000` refusal from either ("no longer open": another round took it): record `already`.
- A pitch's call and its writes take nothing from `pool.weekly`, the day's allowance, `already` or the characters a day.

| Case | Observed |
| --- | --- |
| one open pitch, its persona in session, the model writes | one `write_pitch_thread` with the answer's title and words; record `written` |
| the model passes with "Not my thing." | `pass_pitch(id, 'Not my thing.')`; record `passed`; no thread written |
| the persona's session opens later today | record `waiting`; no model call |
| the persona is `oldVoice` | `drop_pitch`; record `dropped`; no model call |
| `write_pitch_thread` raises `55000` | record `already` |
| the model's answer is not repairable | record `rejected`; the pitch neither written nor passed |
| the prompt sent | holds the pitch's subject, its source text and its board's name |
| two open pitches, both personas in session | two calls, oldest pitch first |
| the round has no picks to write | the pitches are still written |

Acceptance: `supabase/functions/chatter/pool-pitch.acceptance.test.ts`

## Task 8. Divided World: the feeds, the real-world line and the calendar's place

Model: inline

**Files:** `instances/divided-world/system/feeds.ts` (two entries: `{ name: 'itch.io: new fangames', url:
'https://itch.io/games/newest/tag-fangame.xml' }` and `{ name: 'itch.io: new Mario games', url:
'https://itch.io/games/newest/tag-mario.xml' }`; the header's "checked to answer on" adds 2026-12-18),
`instances/divided-world/system/real-world.ts` (the line `'real tragedies, deaths and illnesses, including any among
the community'` becomes `'real tragedies, deaths and illnesses among the community, or recent ones'`; the header says
why, naming the design's section 5), `instances/divided-world/system/calendar.ts` (new: imports `calendar.json` and
exports `calendar: Calendar` with `memorialYears: 10`; its header says the facts were drawn from Wikipedia's "YYYY in
video games" articles and from Wikidata, written in the calendar's own words, and that `tools/calendar/` extracts
them), `instances/divided-world/system/calendar.json` (new: `[]` until Task 10), `instances/divided-world/system/index.ts`
(`calendar` in the system content).

Boundary: instances/divided-world/index.ts, instances/divided-world/server.ts, engine/system/calendar.ts, engine/rules/instance.ts

Spec:

| Read | Value |
| --- | --- |
| the instance's `system.feeds` | the three of today, then `{ name: 'itch.io: new fangames', url: 'https://itch.io/games/newest/tag-fangame.xml' }` and `{ name: 'itch.io: new Mario games', url: 'https://itch.io/games/newest/tag-mario.xml' }`, in that order |
| the instance's `system.realWorld` | holds `'real tragedies, deaths and illnesses among the community, or recent ones'` and not `'real tragedies, deaths and illnesses, including any among the community'`; its other nine lines unchanged, in their order |
| the instance's `system.calendar.memorialYears` | 10 |
| `system.calendar.entries` | an array; `calendarProblems(system.calendar)` is `[]` |
| `instanceProblems` of the instance | `[]` `[holds]` after the build |

Acceptance: `instances/divided-world/system/pitch-content.acceptance.test.ts`

## Task 9. The calendar's extraction script

Model: sonnet

**Files:** `tools/calendar/parse.ts` (pure: the Spec's functions), `tools/calendar/extract.ts` (the hand-run
tool, run with `node --experimental-strip-types`: fetches, caches and writes facts), `tools/calendar/parse.test.ts` (the
builder's tests), `package.json` (`test:engine` gains `"tools/calendar/*.test.ts"`), `tools/calendar/README.md` (how to run it, its pace, where it caches, that its output is facts and is
never committed). Its header names the design's sections 4, 5 and 7 and names no instance.

Boundary: tools/calendar/parse.ts

Spec:

```js
// tools/calendar/parse.ts
export function cleanWikitext(text);              // string → plain text
export function yearFacts(wikitext, year);        // → Fact[]
export function wikidataFacts(json, kind);        // kind 'business' (foundings) or 'birthday' → Fact[]
export function firstReleases(facts);             // Fact[] → Fact[]
export function longestSharedRun(a, b);           // number of words in the longest run of consecutive words both share
// Fact: { day: 'MM-DD', year, kind, names: string[], text: string, source: string }
```

- `cleanWikitext`: `[[A|B]]` → `B`, `[[A]]` → `A`; `''x''` and `'''x'''` → `x`; `<ref …>…</ref>` and `<ref … />` removed;
  `{{…}}` templates removed, except `{{Abbr|X|…}}` → `X`; HTML tags removed; whitespace collapsed; trimmed.
- `yearFacts(wikitext, year)` reads the sections by their headings, at any heading level. A table is MediaWiki's
  `{| … |}`: rows split by `|-`, cells either one to a line (a line starting `|`) or several on a line split by `||`; a
  cell's attributes before a single `|` (`rowspan="2" | June`) are dropped, and a `rowspan` carries the cell's value to
  the rows under it. Header cells (`!`) are not rows. A table's columns are found by its header cells' words (Month,
  Day, Date, Console or Hardware, Title or Game, Platform, Event), never by position. A dated bullet is
  `* <Month> <D> – <text>` or `* <Month> <D>–<D> – <text>` (en dash or hyphen in the range; en dash, em dash or hyphen
  before the text):
  - "Hardware releases": the table's rows (Month and Day cells, a `rowspan` month carried to the rows under it, the
    console cell cleaned) → `hardware`, `names` the console's link target or text.
  - "Major events": the table's rows (a "Month D" date cell and an event cell) → `event`, or `business` when the
    event's text says acquired, acquires, merged, founded, closed, defunct or bankrupt.
  - "Events": bullets starting "Month D –" or "Month D-D –" (the first day kept) → `event`.
  - "Business": bullets with such a date → `business`; undated bullets are not kept.
  - "Lawsuits" or "Legal": dated bullets → `legal`.
  - "Deaths": dated bullets → `memorial`, `names` the person's link target.
  - Release tables (a heading naming releases or "Games released"): rows with a month and a day → `release`, `names`
    the game's link target, the platform cell kept in `text`.
  - Any other section, and any line dated only by month, season or year, gives nothing.
  - `source` is `Wikipedia: <year> in video games`; `text` is the cleaned row or bullet, never written to the calendar.
- `wikidataFacts(json, kind)`: SPARQL JSON results binding `?x` (the item's URI, ending in its Q id), `?xLabel` and a
  day-precision `?d` (the queries in `extract.ts` bind these names) → a fact each, `names`
  `[xLabel]`, `source` `Wikidata: <the item's Q id>`; a label that is only a Q id is not kept.
- `firstReleases(facts)`: for each `release` name, only its earliest dated fact is kept; other kinds pass as they are.
- `longestSharedRun(a, b)`: words compared lower-cased with punctuation stripped; `('Sony acquires Naughty Dog.',
  'Naughty Dog is acquired by Sony')` is 2.

`extract.ts --from <year> --to <year> --cache <dir> --out <file> [--platforms <list>]` fetches
`https://en.wikipedia.org/w/index.php?title=<year>_in_video_games&action=raw` once per year (a cached page is not
fetched again), waits at least 3 seconds between requests and retries a 429 after 60 seconds at most 4 times; runs the
two Wikidata queries of the design's section 0 (foundings of studios and publishers, designers' birthdays, each at day
precision); keeps releases only on the platforms listed (case-insensitive match in the platform cell); and writes the
facts, sorted by day, year and kind, to `--out`. It sends a plain user agent naming the tool and no person.

Acceptance: `tools/calendar/parse.acceptance.test.ts`

## Task 10. Divided World's calendar, drafted and reviewed

Model: haiku

**Files:** `instances/divided-world/system/calendar.json` (the entries). Nothing else.

Boundary:

The build runs `node --experimental-strip-types tools/calendar/extract.ts --from 1972 --to 2025 --cache <scratch> --out <scratch>/facts.json
--platforms "NES,SNES,N64,GameCube,Wii,Wii U,Switch,Game Boy,GBA,DS,3DS,Virtual Boy,Master System,Genesis,Mega Drive,Saturn,Dreamcast,Game Gear,Arcade,PC,DOS,Windows"`,
the cache and the facts in the session's scratch, never the repository. Then one Haiku subagent per stretch of years,
each given the facts of its years and these rules alone, writes entries:

- One entry per fact kept: `day`, `year`, `kind` and `names` as the fact has them, `source` as the fact has it, and a
  `line` of at most 200 characters, present tense, plain and flat, one sentence: "Nintendo releases the Game Boy
  Advance in Japan." Templates: release "<Game> is released (<platform>)." when no region is known; hardware "<Console>
  launches<, in region>."; business founding "<Studio> is founded."; birthday "<Name>, <what they made>, is born."
  where the fact says what they made, else "<Name> is born."
- `event`, `business`, `legal` and `memorial` lines are written fresh from the fact's `text`, and
  `longestSharedRun(line, text)` is below 8 for every one (the subagent runs it, and the build runs it over the whole
  file once).
- Left out: a `legal` fact about a person's conduct (harassment, abuse, assault, discrimination or a crime), and any
  fact touching the instance's real-world list other than a `memorial`; a `memorial` whose `text` names suicide or a
  violent death. Each left-out fact is counted, by reason, in the PR.
- The file is held under 1.5 MB. Over it, releases are cut to the oldest per platform per day until it fits, and the PR
  says how many.

Acceptance: by eye: the owner reads `calendar.json` in review: a sample of lines across kinds and decades, every
`legal` and `memorial` entry, and the PR's counts of what was left out and why. `calendarProblems` holds the file in
Task 8's test.

## Review focus

- `apply_meeting` is redefined whole from 0477: a change outside the pitch (a line lost in the copy) breaks every
  meeting. Diff the function body against 0477's.
- A pitch written twice: two rounds of one slot, or a crash between `write_pitch_thread` and the record. The row lock
  and the state change in one transaction are the guard; check no path writes a thread outside it.
- The staff part's schema against the provider's 40 properties, with `requests` asked.
- A memorial pitched in a persona's voice despite the fit rules: read the pitch prompt and the meeting's pitch text
  together as the model will.
- The calendar's size in the meet function's bundle, and that nothing reads more than one day of it.
- `staff_notes_recent`'s pass lines reaching the meeting's notes read as well as the persona's: the meeting reads the
  Boss's notes with this function, and a Boss that passed sees its own pass, which is intended.
