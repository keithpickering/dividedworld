Record, written 2026-12-21.

# Loser Leaves Town, brought up to date: plan

Carries out `docs/plans/2026-12-21-loser-leaves-town-design.md`, and supersedes
`docs/plans/2026-11-13-loser-leaves-town-plan.md` whole. Twelve PRs from `main`, one task each. Its acceptance pack is
`docs/plans/2026-12-21-loser-leaves-town-acceptance/`; each PR lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-21-loser-leaves-town-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code; the SQL suite runs against Postgres on localhost. After the task run `npm run typecheck`
and `npm run build` once, with the tails in the PR. No deployed database, bucket or connector is touched, and no build
session calls a model.

**Every SQL task takes the newest text of what it replaces from a replayed database** (`pg_get_functiondef`,
`pg_get_viewdef` after every migration on `main` is applied), never from a file named here, and changes only what the
task says, its lock order kept. `tools/check-qualified-writes.mjs`, `tools/check-refusal-lines.mjs` and
`tools/check-web-reads.mjs` hold each migration. A new table goes into the export (`tools/instance-files.mjs`,
`supabase/tests/e2e/0003-export.ts`) in the PR that adds it. Every refusal a player can meet carries
`hint = 'kayfabb.refusal'`, and every time in one is said with `refusal_time`.

**No flag.** Nothing reaches the new code until a card whose rules have a `duel` is in the instance's list, and PR 12
adds the only one. Until then the new tables are empty, the new functions have no caller that answers anything, and the
new branches of the replaced functions are never taken.

**Release order.** One release for each PR, and no setting changes shape. PR 2's `duel` is a key the seed's payload
gains, which its migration takes with or without it; a release applies its migrations, then writes its seed, then
deploys its functions. PR 12 adds two keys to `copy`, which PR 5's functions do not read and PR 5's SQL does.

**Migrations** are numbered above main's newest when a build begins. The pack names them `0507` to `0513`,
after #1978's two and the one of #2239's plan, which merge first. If main has
moved past one, the build renumbers it and lays its test under the new number by an amendment, and the PR waits on the
owner for it. PRs 2 to 8 follow one another so that their numbers do.

**The owner's answers** of 2026-12-21 are the design's section 3: the staff member who would hear the appeal posts the
Banlist entry (Task 5), the card can be set face down (Task 7), Ultra Happy Heart's new line (Task 12), and the card
cannot be played on a mask waiting in the Pound ("Where this meets the Pound").

**The layers.** The engine names no card. It gains a **duel** (`CardRules.duel`), the SQL that carries it, and its words
for a play, a log row and an alert. Loser Leaves Town, its numbers, words, mark, art and Banlist lines are Divided
World's. The interfaces that carry them in are `CardRules`, `CardUi` and `Instance.copy`.

**The world** (`docs/plans/2026-10-29-two-worlds-design.md`). No screen or flow is added. On the board the card is a
mark on two postbits, as any play on a character is on one. The Lens, the log, the alert and the card's own words are
the glass's: plain, true and never in character. The Banlist entry is a staff post, in character under a line of fact.

**Words used below.** `A` is the character that played the card, `B` the one it landed on. A **duel card** is a card
kind whose `duel` is set, a **duel play** a landed play of one. Its **window** runs from `opens` to `closes`. A
side's **sum** is `coalesce(sum(amount), 0)` over its `ledger` rows of the settlement, in hundredths of an Aura.

## Task 1. The rules: a duel

Model: sonnet
PR: 1

**Files:** `engine/rules/cards.ts` (`CardRules.duel`, beside `scoresAs`; `staffOffers`), `engine/rules/instance.ts`
(`playProblems`, beside `scoresAs`; the duel's own check names whatever stands beside it, so the lists a discipline
and a cut hold apart from stay as they are), and the tests beside them.

Boundary: engine/rules/cards.ts, engine/rules/instance.ts

Spec:

```ts
/** on CardRules */ readonly duel?: { readonly banDays: number; readonly restDays: number };
```

- `staffOffers(card)` is false for a card with a `duel`.
- `instanceProblems(instance)` gives one problem for each of these on a card with a `duel`, each holding the card's key
  in quotes and the word `duel`; and none about a well-formed one:

| the card | the problem says |
| --- | --- |
| `play: 'use'` (or any play but cast) | only a cast card has a duel |
| `reaches` left out, or anything but `['character']` | a duel reaches a character alone |
| `banDays` 0, 1.5, 366, `'3'` or missing | `banDays` is a whole number from 1 to 365 |
| `restDays` 0, 1.5, 366 or missing | `restDays` is a whole number from 1 to 365 |
| `duel` null, `true` or a list | a duel is an object of `banDays` and `restDays` |
| a `stack` above 1 | a duel has a stack of 1 |
| `scoresAs`, `skim`, a `gimmick`, a `discipline`, `cuts`, `writes`, `replies`, `keeps` or `needsMessage` beside it | a duel has no other effect, naming the other |

- A card with no `duel` gives the problems it gives today `[holds]`.

Acceptance: `engine/rules/duel.acceptance.test.ts`

## Task 2. The catalog

Model: sonnet
PR: 2, after 1

**Files:** `supabase/migrations/0506_duel_catalog.sql` (new: `card_kinds.duel jsonb`, its check, `card_kinds_problem`,
`seed_instance`), `supabase/functions/_shared/seed.ts` (each card sends its `duel`), `supabase/tests/0506-duel-catalog.sql`
and the test beside the seed.

Boundary: supabase/migrations/0506_duel_catalog.sql

Spec:

- `card_kinds.duel` is null, or an object of exactly `banDays` and `restDays`, whole numbers from 1 to 365, on a kind
  whose `play` is `cast` and whose `reaches` are `{character}`. A check constraint named `card_kinds_duel` holds it, so
  a row that breaks it is refused with `23514`.
- `seed_instance(payload)` writes a card's `duel` to its row. A card with no `duel` key, or a null one, has a null
  column, and a reseed that drops the key clears it.
- A payload with a malformed duel is refused before anything is written, in the words of Task 1's rule: a duel on a use
  card, a duel that does not reach a character alone, a `banDays` or `restDays` out of bounds, a stack above 1, a duel
  beside `scoresAs`. Each refusal names the card's key and `duel`.

Acceptance: `supabase/tests/0506-duel-catalog.acceptance.sql`

## Task 3. A ban that names a play, off the ladder

Model: sonnet
PR: 3, after 2

A ban today is written only by `infract` and names the infraction that filled the bar.

**Files:** `supabase/migrations/0507_play_bans.sql` (new: the constraint `acts_ban_payload`, `acts_warn_guard`,
`play_ban`, `ban_from_bar`, `live_infractions`, `punishment_running`, `infract`, `my_infractions`, `my_bans`,
`alert_line_refs`), `supabase/tests/0507-play-bans.sql`. The build greps every reader of `kind = 'ban'` and of
`infraction_act` and says in the PR what each does with a play's ban; `tools/rehearse/collect.ts` is one.

Boundary: supabase/migrations/0507_play_bans.sql

Spec:

`play_ban(who uuid, play uuid, days integer, caster_amount integer, target_amount integer) returns jsonb`, which no API
role may execute (`anon`, `authenticated` and `service_role` are each refused):

- writes one `ban` Act with a null `character`, in the play's thread, with the payload
  `{ character: who, days, until, season, play_act: play, duel: { card, caster, target, caster_amount, target_amount } }`,
  where `card`, `caster` and `target` are read from the play, `until` is the ban's own time plus `days`, and `season` is
  the number `infract` would write. It has no `infraction_act`.
- answers `{ "ban": <id>, "until": <time> }`.
- writes the player of `who` one alert, kind `ruling`, sub `ban`, about the ban.
- refuses, and writes nothing: a play that is no card Act or whose kind has no `duel`; a `who` that is neither side of
  the play; a staff `who`; `days` below 1.

The Act itself: a ban names exactly one of `infraction_act` and `play_act`. A row with both, with neither, with
`play_act` and no `duel`, or with `infraction_act` and a `duel` is refused. A ban with `play_act` whose `duel` names
another card or other characters than the play's, or whose thread is not the play's, is refused. A ban `infract` writes
is as it was `[holds]`.

Off the ladder. For a character with 6 live warn points on a bar of 10 (or as the fixtures set the bar: below its size):

| then | the result |
| --- | --- |
| a play's ban lands | `warn_points` still answers 6, and each infraction is still running (`punishment_running`) |
| after a play's ban, infractions fill the bar | the ban `infract` writes has the ladder's first step in days |
| after one ladder ban and one play's ban this season, the bar fills again | the ladder's second step, not its third |
| a ladder ban of 1 day and a play's ban of 3 days, both running | `banned_until` answers the later end |
| an unban (a `ban_lifts` row by a play of an `unban` card) of a play's ban | `banned_until` answers null |

The caller's own reads, as the signed-in player:

- `my_bans` answers a play's ban with `infraction` and `rule` null, and new columns `play`, `card` (the card's key),
  `against` and `against_name` (the other side and its public name), `own_amount` and `against_amount`, from the banned
  character's side whichever side it was. All six are null for a ladder ban. Another player's ban is never a row.
- `my_infractions.emptied_at` is null for an infraction with only a play's ban after it, and is the ladder ban's time
  where one follows.

Acceptance: `supabase/tests/0507-play-bans.acceptance.sql`

## Task 4. The appeal of a play's ban

Model: sonnet
PR: 4, after 3

**Files:** `supabase/migrations/0508_play_ban_appeals.sql` (new: `open_appeal`, `spin_answer_place`),
`engine/system/judgment.ts` (`AppealPunishment.duel`, `appealPrompt`), `supabase/functions/staff/appeal.ts` (the opened
appeal's `details`; a ban with a duel is judged with no post read), and the tests beside them. `close_appeal` and
`appeal_hearer` are not changed.

Boundary: supabase/migrations/0508_play_ban_appeals.sql, engine/system/judgment.ts

Spec:

`open_appeal` on a play's ban, by the banned character, answers as for any ban, with `post` null and `details`
`{ kind: 'ban', filed_at, days, until, card, against, amount, against_amount, tied }`: `card` is the card's name,
`against` the other side's public name, `amount` the appellant's sum, `tied` whether the two sums are equal. It has no
`band`, `points`, `rule` or `filed_by`. Its price, budget, lock and once-only rule are as they were. The hearer is the
season's Boss. The other side cannot appeal it (`that is not a punishment of this character`).

`close_appeal` moves a play's ban as it moves a ladder ban: overturned ends it at once and refunds, upheld changes
nothing, reduced halves it, increased runs it half as long again. After any of the four, `warn_points` and the next
ladder ban's length are as if the play's ban had never been.

`spin_answer_place` of an appeal of a play's ban answers `on` as the post the play was played from.

`appealPrompt(input)` with `punishment.duel`:

```ts
/** on AppealPunishment, with kind 'ban' */ readonly duel?: { readonly card: string; readonly against: string; readonly own: number; readonly theirs: number; readonly tied: boolean };
```

- `own` and `theirs` are in hundredths. The message says the ban's length, the card's name, the other side's name and
  both sums as Aura with two decimals (`120` reads `1.20`, `-40` reads `-0.40`), whether it was a loss or a tie, and that
  the card laid the ban and no rule was broken.
- The message has no `band`, no `points`, no `The post it is about`, and no `warn` or `bar`; the system prompt still
  says the four rulings of a ban and where the ruling is posted.
- With no `duel`, the system prompt and the message are what they were, word for word `[holds]`.

Acceptance: `supabase/tests/0508-play-ban-appeals.acceptance.sql`, `engine/system/appeal-duel.acceptance.test.ts`

## Task 5. The Banlist entry

Model: sonnet
PR: 5, after 4

**Files:** `supabase/migrations/0509_play_ban_entries.sql` (new: `play_ban` owes an entry, `ban_entry_head`,
`pending_ban_entries`, `post_ban_entry`), `engine/system/banlist.ts` (`BanEntryInput.duel`, the prompt and the old
voice's document), `supabase/functions/staff/banlist.ts` (an entry with a duel: no thread read, and its poster may be the
Boss), `engine/rules/types.ts` and `engine/rules/instance.ts` (the two keys of `copy`), and the tests beside them.

Boundary: supabase/migrations/0509_play_ban_entries.sql, engine/system/banlist.ts, engine/rules/instance.ts

Spec:

**The copy.** `Instance.copy` may hold `banlistDuelLost` and `banlistDuelTied`. `instanceProblems` gives a problem,
naming the key, when: an instance with `banlistEntry` and a card with a `duel` lacks either; either is there and blank;
either uses a token but `{character}`, `{days}`, `{card}`, `{against}`, `{amount}`, `{againstAmount}` and `{post}`; or
either does not hold `{post}` exactly once, inside a `[url=...]`. An instance with no duel card needs neither `[holds]`.

**What a play's ban owes.** `play_ban` writes a `bans_owed` row with `staff` as `appeal_hearer(ban)` and the ban's
season. Where that is null, no row is written and the ban stands.

`ban_entry_head(ban)` of a play's ban is `copy.banlistDuelTied` where its two amounts are equal and `copy.banlistDuelLost`
where they are not, filled from the banned character's side: its name, the days, the card's name, the other side's
name, both sums with two decimals (`1.20`, `-0.40`, `0.00`), and the address of the post the play was played from,
`/t/<thread>#post-<seq>`. A ladder ban's head is as it was `[holds]`.

`pending_ban_entries(most)` lists a play's ban as it lists any, with `rule` null and one more column, `duel`:
`{ card, against, amount, against_amount, tied }`, `card` and `against` being names. It is null for a ladder ban. `post_act` is the post the play was
played from.

`post_ban_entry(ban, line, source)` of a play's ban posts in the season's Banlist, by the staff member who owes it: the
head, then the line under it when `source` is `model`. With `source` `stock` it posts the head alone, since every stock
line says the bar was full. With no head to post (an
instance without the copy) it does what it does for a ladder ban with none. The entry quotes no post. A second call answers `existing` and posts nothing. A tie that
bans both sides posts two entries, one for each ban.

**The line.**

```ts
/** on BanEntryInput and on the input of banEntryCompletion; `rule` may be left out when it is given */
readonly duel?: { readonly card: string; readonly against: string; readonly own: number; readonly theirs: number; readonly tied: boolean };
```

`banEntryPrompt` with a `duel` and a null `read`: the message names the banned character, the days, the card, the other
side and both sums with two decimals, and that the card laid the ban. Neither the system prompt nor the message says
that an infraction filled a bar, names a rule or refers to a post that tipped one. `banEntryCompletion` with a `duel`
ends its note in the card's name and the other side, with no `under`; with a null `read` beside the `duel` it is the
note and the opening of the poster's line, with no post, and does not throw. With no `duel` both are what they were, word for
word `[holds]`.

Acceptance: `supabase/tests/0509-play-ban-entries.acceptance.sql`, `engine/system/banlist-duel.acceptance.test.ts`, `engine/rules/duel-copy.acceptance.test.ts`

## Task 6. The cast

Model: sonnet
PR: 6, after 5

**Files:** `supabase/migrations/0511_duel_cast.sql` (new: `duel_sides`, `duel_of`, `duel_rest_until`, `place_cast`,
`reach_effects`, `effects_above`), `supabase/tests/0511-duel-cast.sql`, `tools/instance-files.mjs`,
`supabase/tests/e2e/0003-export.ts`.

Boundary: supabase/migrations/0511_duel_cast.sql

Spec:

`duel_sides (play uuid, character uuid, opens timestamptz, closes timestamptz, primary key (play, character))`: two rows
for each duel play, insert only (an update and a delete are refused), row security on, no policy and no grant to an API
role. `duel_of(who uuid) returns uuid` answers the play of the character's duel whose `closes` is ahead and which no
admin ended, else null. `duel_rest_until(who uuid) returns timestamptz` answers the latest `closes` among the
character's duels that no admin ended, plus that card's `restDays`, where that time is ahead and `closes` is not; else
null. No API role may execute either.

**A cast that lands.** `play_card` of a duel card on `B`, from one of `B`'s posts, writes the card Act with `starts` and
`ends` the window `scored_as_window(now())` answers, one `play_reach` row on `B` that ends at `closes`, and both
`duel_sides` rows. The card's own `lasts` is not read.

**The mark.** `reach_effects('character', x)` holds the play for `x` = `A` and for `x` = `B`, and for no third
character; each such effect carries `starts`. `effects_above(characters, thread, board)` answers a row for each of the
two among `characters`, `target` being that character. Both leave it out once an admin ended it or its window closed.

**Refused, with nothing written and the card still in the hand**, checked in this order; of the last
two, both are asked of `A` and then both of `B`, so a resting `A` is named before a `B` in a duel. Every one but the first
carries the hint `kayfabb.refusal`:

| the case | code | the words |
| --- | --- | --- |
| `A` is staff | `42501` | `a staff character cannot play <card>` (no hint: no player meets it) |
| `B` is staff | `22023` | `<card> lands on a player's character` |
| `B` is `A` | `22023` | `a character cannot play <card> on itself` |
| `B` is banned | `55000` | `<B> is banned until <time>, and a banned character cannot be in <card>` |
| no window can be named | `55000` | what `scored_as_window` says |
| a side is in a duel | `23505` | `<name> is already in <that card> until <time>` |
| a side is resting | `55000` | `<name> was in <that card> and rests until <time>` |

A banned `A` is refused as every card refuses it `[holds]`. A Ward on `B` turns the card away as it turns away any.

- After a rest has ended, or once an admin ended the play before its window closed, both sides are free at once.
- The two characters' rows are locked in id order, after the post's: of two crossing casts, `A` on `B` and `B` on `A`,
  exactly one lands.
- Whether one player owns both characters changes no refusal, no row and no answer. Neither does a retired side.

Acceptance: `supabase/tests/0511-duel-cast.acceptance.sql`

## Task 7. Set face down

Model: sonnet
PR: 7, after 6

**Files:** `supabase/migrations/0512_duel_face_down.sql` (new: `spring_facts` and its type, the function that decides
whether a back springs, `lay_sprung`), `supabase/tests/0512-duel-face-down.sql`.

Boundary: supabase/migrations/0512_duel_face_down.sql

Spec:

A duel card set face down springs on a quote as any Move does, on the character that quoted, when a cast by the setter's
character on that character would land. Then it writes what Task 6's cast writes: the Act's `starts` and `ends`, the
`play_reach` row and both `duel_sides` rows. Otherwise nothing springs and the back stays set, as a Move that cannot land
does, and a later quote may still spring it. It stays set when: no window can be named; the setter's or the quoting
character is in a duel, resting or banned; either is staff; they are the same character; or an author veil is live on
the post it is set on, whoever set it.

Every one of those reads is made for every back, whatever card it holds, so how long a quote takes says nothing of what
is under it. A back holding any other card springs as it did `[holds]`.

Acceptance: `supabase/tests/0512-duel-face-down.acceptance.sql`

## Task 8. The settlement decides it

Model: sonnet
PR: 8, after 7

`settle()` (`engine/rules/settle.ts`) is not changed: a duel's result reads no class, vote or owner.

**Files:** `supabase/migrations/0513_duel_settled.sql` (new: `duel_plays`, `duel_results`, `apply_settlement`,
`my_duels`, `log_page`, `alert_line_refs` if Task 3 left it a name short), `supabase/tests/0513-duel-settled.sql`,
`supabase/tests/e2e/0001-settlement.ts`, `tools/instance-files.mjs`, `supabase/tests/e2e/0003-export.ts`,
`tools/check-web-reads.mjs` (its list of the caller's own views), `supabase/tests/0005-default-deny.sql` (the views an
API role may read).

Boundary: supabase/migrations/0513_duel_settled.sql

Spec:

`apply_settlement`, in the transaction that writes the ledger and after it, decides every duel play made in the window
settled just before this one (as `scored_as_plays` finds an Off Day's) that no admin ended before this window's end, in
play order. The side with the lower sum is banned through `play_ban` for the card's `banDays`; equal sums ban both. It
writes one row for each to `duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban,
target_ban, primary key (settlement, play))`, a ban's id null where there is none. The table is insert only, with row
security on, no policy and no grant.

| the two sums, `A` and `B` | banned |
| --- | --- |
| 100, 250 | `A` |
| 250, 100 | `B` |
| no entry, 100 | `A` |
| no entry, no entry | both |
| 100, 100 | both |
| -50, no entry | `A` |
| 100 from posts, 100 from posts and 30 from a card's payout | `A` |

- A play made in the window being settled is not decided by it; the next settlement decides it.
- Two missed windows settled in turn decide a duel once. The same window applied again answers `already settled` and
  writes no second ban and no second row.
- An admin's end before the window closed: no ban, no row, no rest.
- A side banned from its warn bar during the window is still decided, and both bans run.
- A side that retired during the window is decided like any other.
- Each duel is decided in a block of its own: one that fails writes no ban and no row, raises a warning, and leaves the
  settlement and every other duel standing.

`my_duels`, read by a signed-in player: one row for each of the caller's own characters on a side of a decided duel, with
`settlement`, `starts_at`, `ends_at`, `play`, `card`, `character`, `against`, `against_name`, `amount`, `against_amount`,
`ban`, `ban_until`, `against_ban_until` (each null where that side was not banned). A player with neither side reads
none. `card` is the card's key.
`log_page` answers them as `sources.duels`, beside `sources.bans`, whose rows are named column by column; its `bans` rows gain Task 3's new columns of `my_bans`.

Acceptance: `supabase/tests/0513-duel-settled.acceptance.sql`

## Task 9. The data layer and the fake backend

Model: sonnet
PR: 9, after 8

**Files:** `engine/ui/data/api.ts` (`LogBan`, `LogDuel`, `Log.duels`), `web/src/data/supabase.ts` (the log's parse),
`engine/ui/data/fake.ts` (the cast, the settlement, the bar), `supabase/functions/act/core.test.ts` (Task 6's refusals
come back in their own words), and the tests beside them.

Boundary: engine/ui/data/api.ts, engine/ui/data/fake.ts

Spec:

```ts
export interface DuelFacts { readonly play: Id; readonly card: string; readonly against: Id; readonly againstName: string; readonly own: number; readonly theirs: number }
/** LogBan.infraction becomes `Id | null`, and LogBan gains: */ readonly duel?: DuelFacts;
export interface LogDuel extends DuelFacts {
  readonly settlement: number; readonly startsAt: string; readonly endsAt: string; readonly character: Id;
  readonly ban: Id | null; readonly until: string | null; readonly againstUntil: string | null;
}
/** Log gains: */ readonly duels?: readonly LogDuel[];
```

The fake backend, given an instance with a duel card, plays Tasks 3, 6 and 8's rules:

- A cast lands with `starts` and `ends`, and the card target of each side holds it among its effects.
- Each of Task 6's refusals, in the same words: itself, a side in a duel, a side resting, a banned `B`.
- Its settlement bans the lower side for `banDays`, both on a tie, and neither where an admin ended the play first.
- The banned character is refused a post until the ban ends (the fake refuses no banned character today, so this is new
  to it, for a ban of either kind), and its warn points are what they were.
- The banned side's log holds the ban with `infraction` null and its `duel`, and both sides' logs hold a `duels` row,
  each from its own side.

Acceptance: `engine/ui/data/fake-duel.acceptance.test.tsx`

## Task 10. The words for a duel

Model: sonnet
PR: 10, after 9

**Files:** `engine/ui/cards/duel.ts` (new), `engine/ui/cards/plays.ts` (`homesOf`, and the store files a duel play
under both characters), `engine/ui/cards/Lens.tsx` (the row's note, beside the discipline's), `engine/ui/log/lines.ts`,
`engine/ui/alerts/words.ts`, the appeal's form and the appeal's log row where either words a ban's rule, a story beside
`engine/ui/cards/Discipline.board.stories.tsx` with the mark on two postbits, and the tests beside them.

Boundary: engine/ui/cards/duel.ts, engine/ui/cards/plays.ts, engine/ui/log/lines.ts, engine/ui/alerts/words.ts, engine/ui/data/api.ts

Spec:

`homesOf(play, duels: ReadonlySet<string>): readonly Id[]` in `plays.ts`: the character it landed on and its caster for a
play on a character whose card is in `duels`, in that order; else `[homeOf(play)]`.

`duelNote(duel: { banDays: number; restDays: number }, play: { starts?: string; ends?: string }, names: { caster: string; target: string }, now: number): string | null`,
its times said with `dayAndTime`, "1 day" in the singular:

| now | the note |
| --- | --- |
| before `starts` | `<A> against <B>, from the settlement of <starts> to the settlement of <ends>. Whichever earns less Aura in that window is banned for 3 days. A tie bans both.` |
| from `starts` until `ends` | `<A> against <B>, until the settlement of <ends>. Whichever earns less Aura in this window is banned for 3 days. A tie bans both.` |
| from `ends`, or with a time missing | null |

`logRows`, a row of its own for each `duels` entry, kind `duel`, key `duel:<settlement>:<character>:<play>`, at `endsAt`,
`what` `<card>: <own name> against <other>`, `aura` 0, `wallet` null, `characters` the own character alone, so it is in
that character's tab. Its details, sums said by `plain` and times by `utcWhen`:

| the result, for the reader's character `X` against `Y` | the details, joined |
| --- | --- |
| `X` lost | `X settled at 1.00 Aura in this window and Y at 2.50, so X was banned until <until> UTC. The ban is on X only. It did not change the warn bar, and it does not make a later ban longer.` |
| `X` won | `X settled at 2.50 Aura in this window and Y at 1.00, so Y was banned until <until> UTC. X was not banned.` |
| a tie | `X and Y both settled at 1.00 Aura in this window. A tie bans both, until <until> UTC. The ban is on X only. It did not change the warn bar, and it does not make a later ban longer.` |

`logRows`, the row of a ban with a `duel`: its first sentence is `X lost <card> to Y, 1.00 Aura to 2.50, and was banned
for 3 days.` (`1 day` in the singular), or on a tie `X tied <card> with Y at 1.00 Aura, and was banned for 3 days.`; what the character can still
do, how the ban ended or ends and `The ban is on X only` follow as they do for any ban; nothing in it says the warn bar
filled or was emptied. It offers the appeal as any running ban does. A ban with no `duel` reads as it did `[holds]`.

`wordsFor`, an alert of kind `ruling`, sub `ban`, whose Act has a `duel`: the line is as it was; the detail is
`It settled lower than <Y> in <card>. The ban ends by itself; you can appeal it to the Boss.`, or on a tie
`It tied with <Y> in <card>, which bans both. The ban ends by itself; you can appeal it to the Boss.` A name the page
does not hold is `the other character`. Any other ban's alert is as it was `[holds]`.

Acceptance: `engine/ui/cards/duel-note.acceptance.test.ts`, `engine/ui/log/duel-lines.acceptance.test.tsx`, `engine/ui/alerts/duel-words.acceptance.test.tsx`

## Task 11. The art

Model: inline
PR: 11, after none

**Files:** `instances/divided-world/ui/cards/loser-leaves-town/` with `scene.py`, `art.webp`, `mark.svg` and `art.json`,
as `instances/divided-world/ui/cards/off-day/` holds them (`instances/divided-world/ui/cards/README.md`,
`specs/card-art.md`). No card is registered, so nothing shows it yet, as with `necro-bump`'s folder. If the art copies'
plan (`docs/plans/2026-12-19-art-copies-plan.md`) has been built, make the copies its way.

- `scene.py`, built on the shared rig: a battered suitcase standing in the road at a town-limits sign, the town's lights
  behind it, in the upper half, with the top corners quiet. No words on the sign.
- `mark.svg`: a suitcase, one square silhouette that reads at 18 pixels.
- `art.json`: `off-day`'s credit, as its own scene has it.

`node tools/check-card-art.mjs` is red on the folder with the mark alone, then green.

Acceptance: by eye: the picture and the mark, shown in the PR at the card's size and at 18 pixels: does it read as someone leaving town, and is it Salty's look?

## Task 12. The card

Model: sonnet
PR: 12, after 10, 11

**Files:** `instances/divided-world/cards/loser-leaves-town.ts` and `loser-leaves-town.test.ts` (new),
`instances/divided-world/ui/cards/loser-leaves-town/ui.ts` (new), one line in each sorted run of
`instances/divided-world/cards/index.ts` and `instances/divided-world/ui/cards.ts`,
`instances/divided-world/index.ts` (`copy`), `instances/divided-world/ui/cards/ultra-happy-heart/ui.ts`,
`instances/divided-world/guide/strategy-guide.md`, `supabase/tests/e2e/0003-export.ts` (a duel play, its sides, its
result and a play's ban cross and answer the same), a browser spec beside `e2e/fold.spec.ts` on Task 10's story (the
mark on both postbits is reached by keyboard, its Lens names both characters and both times, axe finds nothing).

Boundary: instances/divided-world/index.ts, instances/divided-world/cards/loser-leaves-town.ts, instances/divided-world/ui/cards.ts, engine/rules/instance.ts, engine/rules/cards.ts

Spec:

`loserLeavesTown` is in `instance.cards`: key `loser-leaves-town`, name `Loser Leaves Town`, `salty`, `legendary`, a
cast card reaching `['character']`, `duel: { banDays: 3, restDays: 7 }`, `lasts` 2 days (only the bound a play on a
character needs; its end is its window's), a play price of 0, configuration `{}` whatever it is given, no `faceUpOnly`.
It lands on a character and not on a post. Its file exports `price` 500. The Vending Machine holds it hidden.
`instanceProblems` of the instance is empty, and `staffOffers` is false for it.

`copy.banlistDuelLost`:
`Banned: {character}, {days} days, for losing {card} to {against}, {amount} Aura to {againstAmount}. [url={post}]The post it was played on.[/url]`

`copy.banlistDuelTied`:
`Banned: {character}, {days} days, for tying {card} with {against} at {amount} Aura. [url={post}]The post it was played on.[/url]`

A status asked with no play, or with a play of no `starts`, is `Matched next window`; `logPlay` with either time missing
is undefined.

Its `CardUi`, Salty's color `#ff3d7f` and ink `#14030a`, no form, every number read from the card's rules:

| | |
|---|---|
| tagline | `One of you is leaving.` |
| `summary` | `Your character faces another for one settlement window. Whichever earns less Aura is banned for 3 days.` |
| `status` | `Matched next window` before the play's `starts`, `Matched now` from then |
| `effect` | `Matches your character with another, from the next settlement to the one after. Whichever earns less Aura in that window is banned for 3 days, and a tie bans both. The ban doesn't touch the warn bar or make a later ban longer, and it can be appealed. After a match, a character can't be in another for 7 days.` |
| `lasts` | `One settlement window` |
| `max` | `1 at a time per character` |
| `logPlay` | `From the settlement of <starts> UTC to the settlement of <ends> UTC, the two characters are matched. Whichever earns less Aura in that window is banned for 3 days; a tie bans both.` |

Ultra Happy Heart's `effect` becomes `Ends a character's ban at once. A ban from a full warn bar still counts toward the
length of their next ban this season.`

The Strategy Guide, a paragraph after the one that ends "carry on as if nothing happened", in Gabe's voice, held to
`instances/divided-world/voice/gabe.md`: `There is one card that skips all of that. **Loser Leaves Town** matches two
characters for a settlement window, and whichever one earns less Aura gets banned, full warn bar or not. If you come out
even, you're both banned, so agreeing to lie low together isn't the genius plan it sounds like.` The Guide's card list
picks the card up by itself.

A comment on #315 says that a ban may name `play_act` in place of `infraction_act`, and that the reversal it designs
reads both.

Acceptance: `instances/divided-world/cards/loser-leaves-town.acceptance.test.ts`, `instances/divided-world/ui/loser-leaves-town.acceptance.test.tsx`

This PR also amends a laid test, `instances/divided-world/ui/cards.card-info.acceptance.test.tsx`, which counts the
instance's cards and quotes Ultra Happy Heart's old line; the amendment changes those two alone.

The owner also checks by eye, in this PR: the mark on both postbits and its Lens row, the card's large face and info
screen, the Guide's paragraph and Ultra Happy Heart's line.

## Ways out

- **Matched, before the window closes:** by itself at the settlement that closes it, at a time the Lens and both logs
  state; or an admin ends the play, and then nothing is compared, nobody is banned and neither side rests.
- **A window that is never settled** (a season cut short): the play ends at its own `ends`, and nobody is banned.
- **Resting:** by itself `restDays` after the window closed, at a time the refusal states.
- **Banned by the card:** by itself after `banDays`; by an Ultra Happy Heart; or by an appeal to the Boss. Tasks 3 and 4
  build all three before Task 8 can write such a ban. An admin's reversal of any ban is #315.
- **A refused play** writes nothing, and the refusal says what is in the way and until when.
- **A face-down one that cannot land** stays set, and returns to the hand when a set card's time is up, as any does.
- **No Boss and no Mod on the beat:** an appeal is refused in today's words, and the ban ends by its clock.

## The masks

- **The cast's refusals** read bans, duels, staff flags and settlement times. All are public, and the same for every
  caster. Task 6's test asks each case twice, with the two characters under one account and under two.
- **The alert** to the target's player is today's for a play on a character, so a play on one's own other mask tells
  nobody. The ban's alert goes to the banned character's own player.
- **The result** is worked out inside the settlement and shows two sums, each what a public standing moved by. No
  estimate and no "who is ahead" is shown anywhere.
- **Retirement** is read nowhere: a retired side is matched, decided and banned like any other.
- **A veiled writer.** A back does not spring from a post under a live author veil, since its mark would name the
  writer. That it stays set is what any Move that cannot land does.
- **A back's timing.** Every read Task 7 adds is made for every back.
- **`my_duels`** holds the caller's own characters. Where a player holds both sides it answers two rows, to them alone.

## A busy instance

- **A cast** reads two characters' bans and duels, each by an index on the character.
- **A thread's page** reads `duel_sides` once by the page's characters, in the one statement that reads the plays above
  its posts.
- **A quote** of a post with a back on it adds the same probes for two characters.
- **A settlement** reads the plays of one window by the index on a card's time and, for each duel, the ledger of that
  settlement for two characters. A character is in one duel at a time and rests a week, so duels grow with characters
  and never with Acts.

## Where this meets the Pound

The design's section 5. This plan's SQL PRs all merge before the Pound's first one, so nothing here waits on it or adds
to it. The Pound's plan takes the newest text of each function both replace, carries the refusal to play the card on a
mask waiting in the Pound (and keeps that mask from being matched by a face-down one), and adds `my_duels` to its list of
owner reads.

## Review focus

- **Bans an instance already holds.** The payload's check is replaced over existing Acts: does every ban `infract` wrote
  still pass, and does an export with ladder bans import under it?
- **Every reader of a ban.** Search `kind = 'ban'` and `infraction_act` in SQL and TypeScript: does any count a play's
  ban as a rung, empty a bar on it, or fail on its missing infraction?
- **A late or repeated run.** Two missed windows, a retry and two overlapping runs each decide a duel once.
- **A retuned settlement length** between the cast and its window: the play's times were written at the cast, and the
  settlement finds it by the window it was cast in. What do the Lens, the mark and the rest then say?
- **A season's edge.** A window that is its season's last, a reveal between, and a ban that runs into the next season.
- **Crossing casts.** `A` on `B` with `B` on `A`; `A` on `B` with `C` on `A`; a cast against a filing on either side; a
  cast against a spring. No deadlock, and no character in two duels.
- **A mask slipping.** The time a cast takes on one's own character and on a stranger's; a retired side; a post veiled
  before, between and after a set and its spring; what the Banlist entry and the alert name.
- **What a page that is open learns.** The settlement bans a character while its player is posting: the refusal, the
  HUD and the postbits, without a reload, as after a filing.
- **The staff run.** An entry whose poster is the Boss, a Boss who changed between the ban and the entry, a persona in
  the old voice, and the day's budget spent: each posts the line of fact at least.
- **The prompts.** That a ladder ban's appeal and entry are word for word what they were.
- **A busy settlement.** A thousand duels in one window: explain the reads, and time the writes of the bans.
