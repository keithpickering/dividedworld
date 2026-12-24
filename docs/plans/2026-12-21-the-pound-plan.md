Record, written 2026-12-21.

# The Pound: plan

Carries out `docs/plans/2026-12-21-the-pound-design.md`, and supersedes `docs/plans/2026-11-21-the-pound-plan.md`.
Sixteen PRs from `main`, one task each. Its acceptance pack is `docs/plans/2026-12-21-the-pound-acceptance/`; each PR
lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-21-the-pound-acceptance --pr <n>`).

Flags: the-pound

**The order.** The longest chain is 2, 3, 4, 6, 7, 8, 9, 12, 13, 14, 16.

Loser Leaves Town (`docs/plans/2026-12-21-loser-leaves-town-plan.md`, on main since #2243) builds its SQL first, its
PRs 2 to 8 (migrations 0507 to 0513). Every PR here that holds a migration follows them: 1, 2, 3, 4, 6, 7, 8, 9, 11 and 16.

- **PRs 5 and 10 touch no SQL and follow nothing**, so they can be built at once, before Loser Leaves Town finishes.
- PRs 12, 13, 14 and 15 touch no SQL either, but each follows PR 9, so they come after it all the same.

| PR | What | After |
|---|---|---|
| 1 | Settings, the duty, the agency's content | none |
| 2 | Ownership over time: the tables and their helpers | none |
| 3 | A player's own reads keep to their stretch | 2 |
| 4 | An old Act answers to the player who made it | 3 |
| 5 | `settle.ts`: earlier holders and time away | none |
| 6 | The settlement's SQL, the estimate and `react` | 4, 5 |
| 7 | Giving up, waiting, taking back | 1, 6 |
| 8 | Letters, files, rulings, refunds | 7 |
| 9 | What the screens read | 8 |
| 10 | The agency's prompt and its repair | none |
| 11 | The staff run and the seed | 8, 10 |
| 12 | The data layer and the fake | 9 |
| 13 | The glass: My characters, the letter, the log | 12 |
| 14 | The glass: the Pound page, under the menu's Characters | 13 |
| 15 | The board: the Pound thread, shown classes, Rankings | 12 |
| 16 | The lift | 11, 14, 15 |

**Every task** goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code; the SQL suite runs against Postgres on localhost. After the task run `npm run typecheck` and
`npm run build` once, with the tails in the PR. No deployed database, bucket or connector is touched, and no build
session calls a model.

**Migrations.** The pack names them `0514` to `0523`: 0504 to 0513 belong to #1978, #2239 and Loser Leaves Town, which
merge first. Each is numbered above main's newest when its build begins. A
renumbered migration replaces the pack's stub file (delete the stub in the same commit); its acceptance test keeps its
own name, so a renumbering needs no amendment. Every function or view a task changes is copied from the newest migration
that defines it **on main when the build begins**, and changed only as the task says. Loser Leaves Town re-declares many of
the same ones: `apply_settlement`, `place_cast`, `spring_facts`, `infract`, `reverse_card`, `seed_instance`,
`card_kinds_problem`, `log_page`, `my_bans`, `my_infractions` and the constraints on `acts`. #2239 re-declares `my_reports`
and `log_page`, and #1978 `settings_held`. A build that starts from an older text undoes their work. A migration's header
lists what it re-declares and the migration each came from.

**Dark on the server.** Until PR 16 no new function has a grant to `anon` or `authenticated`, no new table has a policy,
and nothing is scheduled. `service_role` gets what the staff run and the `act` function call. PRs 2, 3, 4 and 6 change
what players already reach; each is complete alone and changes no answer for a mask that has never moved. An acceptance
test calls an ungranted function as the file's own role with the caller's claim set
(`set_config('request.jwt.claims', '{"sub": "<account>", "role": "authenticated"}', true)`), without changing role.

**The masks, for every task.** No public read, broadcast or refusal is computed from `characters.owner`, a row of
`character_owners`, a letter's account, a letter's class, or a count of letters below the most a file holds (design,
section 4). A refusal reads the caller's own rows or public ones.

**The layers.** Engine: everything under `engine/`, `supabase/` and `web/` below. Divided World:
`instances/divided-world/settings.ts`, `instances/divided-world/system/index.ts`,
`instances/divided-world/system/agency.ts` (new), its copy and its Strategy Guide. The interfaces are
`Settings.pound`, `SystemContent.agency`, `SystemContent.adoptionLines`, `SystemContent.duties` and `copy`.

**The owner's answers** to the five questions (design, section 8) are in the tasks: an announced Turn stands (Task 7); a
placement clears a shown class (Tasks 9 and 15); a gift to a drive pays whoever holds the mask (Task 4); the Pound page
is on the glass, under the menu's Characters (Task 14); the three Acts are plain lines in the Pound's thread (Task 15).

**The two waits** (`docs/plans/2026-12-23-pound-waits-plan.md`, 2026-12-23): a character given up can't be taken back for
three days, and one that comes out of the Pound can't be given up for a week. That plan's PR 1 comes between PRs 8 and 9
here. Its Tasks 2 and 3 are built inside PRs 12 and 13. The rules and words below are how the Pound reads where an instance
sets no waits, which is how this plan's tests run.

**After the lift** comes an optional PR with a plan of its own, `docs/plans/2026-12-21-the-pound-re-debut-plan.md`.

## Task 1. The settings, the duty and the agency's content

Model: sonnet
PR: 1

**Files:** `engine/flags.ts` (the registry's first entry, `'the-pound'`, naming this plan), `engine/rules/types.ts`
(`Settings.pound`, `SystemContent.agency`, `SystemContent.adoptionLines`), `engine/rules/instance.ts` (`poundRule` beside
`tradingRule`, `SETTING_FIELDS`, `SETTINGS`, `systemProblems`), `engine/system/duties.ts`, the `duties` and settings of
every test world (`engine/rules/test-instance.ts`, `engine/rules/test-system.ts` and whatever the type check names),
`instances/divided-world/settings.ts`, `instances/divided-world/system/index.ts`,
`instances/divided-world/system/agency.ts` (new), `supabase/migrations/0514_pound_setting.sql` (the `pound` branch of
`settings_held`, as 0483 added `trading`).

The test worlds hold Divided World's values.

Divided World: `letterPrice` 50, `fileHours` 24, `staleHours` 48, `lettersMost` 8, `rulingsPerDay` 20. Its agency has
the key `agency` and the name "The Pound". Its self-prompt speaks as the board itself, protective of its characters, and
keeps the adoption talk light. The PR shows both to the owner, who approves the name and the words in PR 16.

Boundary: engine/rules/instance.ts, engine/system/duties.ts, engine/rules/test-instance.ts, instances/divided-world/index.ts, supabase/migrations/0514_pound_setting.sql

Spec:

```ts
interface Settings { /* as today, and: */ readonly pound: { readonly letterPrice: number; readonly fileHours: number; readonly staleHours: number; readonly lettersMost: number; readonly rulingsPerDay: number } }
interface SystemContent {
  /* as today, and: */
  readonly agency?: { readonly key: string; readonly name: string; readonly tagline: string; readonly selfPrompt: string };
  readonly adoptionLines?: { readonly placed: string; readonly nobody: string };
}
```

- `instanceProblems(instance)` lists no problem for `testInstance` `[holds]` nor for Divided World's instance `[holds]`.
- It lists a problem naming `pound` when the group is missing, is not an object, holds a field that is not one of the
  five, leaves one out, or has a value that is not a whole number in its bounds:

| field | least | most |
|---|---|---|
| `letterPrice` | 1 | 10000 |
| `fileHours` | 1 | 720 |
| `staleHours` | 1 | 720 |
| `lettersMost` | 2 | 20 |
| `rulingsPerDay` | 0 | 1000 |

- `settings_held('pound', value)`, the database's own check, accepts and refuses the same values (called as the
  migration that holds `trading` leaves it called).
- `DUTIES` holds `adoption`, and `DUTY_SPECS.adoption` is `{ mode: 'chat', tier: 'light' }`.
- `duties.adoption` may be `'boss'` or `'agency'` and nothing else: any other word is a problem naming `adoption`.
- `duties.adoption` of `'agency'` with no `agency` is a problem naming `agency`; `'agency'` for any other duty is a
  problem naming that duty.
- An `agency` whose `key` is a roster key, `developer` or `anonymous`, or is not lower-case words joined by hyphens; one
  whose `name` is empty or over 40 characters; one whose `tagline` is over 40; and one whose `selfPrompt` is blank are
  each a problem naming `agency`.
- `adoptionLines`, where given, has both lines, each 1 to 280 characters on one line; otherwise a problem naming
  `adoptionLines`.
- Divided World has an `agency`, assigns it `adoption`, and holds a `pound` inside the bounds.

Acceptance: `engine/rules/pound-content.acceptance.test.ts`, `instances/divided-world/pound-instance.acceptance.test.ts`, `supabase/tests/0514-pound-setting.acceptance.sql`

## Task 2. Ownership over time

Model: sonnet
PR: 2, after none

**Files:** `supabase/migrations/0515_character_owners.sql`, its SQL test, `supabase/tests/e2e/0003-export.ts` (the new
tables), `supabase/tests/0005-default-deny.sql` if it lists tables.

Nothing calls `move_mask` until Task 8. The trigger on `characters` is complete alone: it records who each new mask
belongs to.

Boundary: supabase/migrations/0515_character_owners.sql, supabase/tests/setup/fixtures.sql

Spec:

- `character_owners (character, owner, from_at, cause_act)`, keyed by `(character, from_at)`, with an index on `owner`.
  Append-only as `ledger` is. No role but `service_role` can read it.
- Every player character has a first row whose `from_at` is `-infinity`: those that exist when the migration runs, and
  each one inserted after, by a trigger on `characters`. A staff character has none.
- `held_by(of_character uuid, account uuid, at timestamptz) returns boolean`: whether `account` is the `owner` of the
  character's latest row with `from_at <= at`. False, never null, for a staff character, an unknown one, or a null.
- `stretches_of(account uuid) returns table (character uuid, from_at timestamptz, until timestamptz)`: each span the
  account has held a mask for, `until` being the next row's `from_at`, or `infinity`. A row is in a span when
  `from_at <= at and at < until`. Two rows in a row for one owner may come as one span or two.
- `move_mask(of_character uuid, to_account uuid, cause uuid, at timestamptz default now()) returns void`: writes the row
  and sets `characters.owner`, in the caller's transaction. It refuses a staff character, a character already
  `to_account`'s, and an `at` not later than the character's latest row.
- `characters.owner` always equals the latest row's owner: a transaction that updates `owner` with no matching row, or
  adds a row with no matching update, is refused when it commits (or when constraints are set immediate).
- The roster's cap holds for a move as for an insert: `move_mask` to an account with `charactersPerPlayer` live masks is
  refused with today's words ("a player runs at most 6 characters"), and an update of any other column of a mask on a
  full roster still passes `[holds]`.
- `pound_stays (id, character, owner, class_key, act, at)` and `pound_leaves (stay, how, act, at)`, `how` being
  `reclaim`, `adoption` or `retired`, both append-only and readable by `service_role` alone. A stay is open while it has
  no leave, and a character has at most one open stay: a second insert is refused.
- `waiting(of_character uuid) returns boolean`: whether it has an open stay. False for a null.
- A waiting mask takes no slot: `characters_within_cap` and `restore_character` leave it out of their counts.
- None of `held_by`, `stretches_of`, `move_mask` or `waiting` can be run by `anon` or `authenticated`.

| rows of mask M (from_at: owner) | asked | answer |
|---|---|---|
| `-infinity`: A | `held_by(M, A, '1999-01-01')` | true |
| `-infinity`: A; T: B | `held_by(M, A, T - 1 second)` | true |
| the same | `held_by(M, A, T)` | false |
| the same | `held_by(M, B, T)` | true |
| the same | `stretches_of(A)` for M | `-infinity` to T |
| the same | `stretches_of(B)` for M | T to `infinity` |

Acceptance: `supabase/tests/0515-character-owners.acceptance.sql`

## Task 3. A player's own reads keep to their stretch

Model: sonnet
PR: 3, after 2

**Files:** `supabase/migrations/0516_reads_by_stretch.sql`, its SQL test, `tools/check-owner-reads.mjs`,
`tools/test-owner-reads.mjs`, `tools/build.mjs` (`STEPS`).

Each of these takes `stretches_of(auth.uid())` in place of `c.owner = auth.uid()`, at the moment named:

| Read | The row's moment |
|---|---|
| `class_history`'s `own` policy | `started_at` |
| `my_ballots`, `my_latest_ballots` | the ballot's `created_at` |
| `my_veiled_posts`, `my_posts_played_on` | the post's `created_at` for the first; the play's for the second |
| `my_posts_written_on` | the written text's `created_at` |
| `my_draws`, `my_walls_drawn_on` | the mark's or the cut's `at` |
| `my_threads_moved`, `my_group_moves` | the move's `created_at` |
| `my_appeals`, `my_reports`, `my_apologies`, the count in `my_reports_left` | the Act's `created_at` |
| `my_infractions`, `my_bans`, `my_falls_taken` | the Act's `created_at` |
| `my_duels` (Loser Leaves Town's) | its settlement's `applied_at` |
| `my_cards_ended`, `my_poll_closes` | the play's; the close's `created_at` |
| `my_scored_as` | the play's `created_at` |
| `my_hidden_version`, `my_conduct_log` | the version's `created_at` |
| `cosmetic_log_rows` | the award's or the reversal's `at` |
| `my_followed_threads`, `following_thread` | the opening post's `created_at` |

`my_characters`, `my_wardrobe`, `pending_turns` and `characters`' `own` policy stay on the owner now. `log_page` reads
these views, and also adds the names of masks its caller once held to `people`. An infraction or a ban still in force on
a mask is public, and the adopter's screens read it as every reader does. A duel's row is read by the settlement's
`applied_at`, the time its ban is written, so `my_duels` and `my_bans` always show one duel to the same player.
The columns Loser Leaves Town adds to `my_bans` (`play`, `card`, `against`, `against_name`, `own_amount`, `against_amount`)
are kept, and follow their row. `my_reports_left` lists the masks
the caller holds now, and counts only the reports made in the caller's own stretch: a count that included the old
player's would tell the adopter how many they made that day. `open_report` (Task 4) counts the same way, so they agree.

**The guard.** `tools/check-owner-reads.mjs` reads every migration's newest definition of each view, policy and function
that names `owner` on `characters`, and requires each to be in one of three lists in the file: `now`, `then` or `payer`,
with its reason. One that is in no list, or a listed name no definition matches, fails. Its poisons: a planted `my_` view
reading `c.owner = auth.uid()`; a listed name that is gone; a view in `then` whose text calls neither `held_by` nor
`stretches_of`.

Boundary: supabase/migrations/0516_reads_by_stretch.sql, supabase/migrations/0515_character_owners.sql, supabase/tests/setup/fixtures.sql, tools/check-owner-reads.mjs

Spec:

A mask M is A's until T and B's from T (`move_mask`). For every read in the table, a row of M whose moment is before T is
seen by A alone, and one at or after T by B alone, whether it was written before or after the move.

- `class_history`: B, reading as `authenticated`, sees none of A's rows, and A sees none of B's.
- `my_characters`: B sees M, with the class of its latest row; A does not.
- `my_infractions`, `my_ballots` and `my_appeals` are read as above.
- `my_duels`, where the database has it: a decided duel is a row for whoever held the caller's side at its settlement's
  `applied_at`, and for nobody else on that side.
- A mask that has never moved reads the same for its player as before `[holds]`.
- `log_page(null)` as A still names M in its `people`, though M is B's now.
- `ownerReadProblems(files, lists)` from `tools/check-owner-reads.mjs`, where `files` is `[{ path, text }]` in migration
  order and `lists` is `{ now, then, payer }`, each a list of names, returns a list of strings: empty for a definition
  in one list; one naming the view for a view that reads `c.owner = auth.uid()` and is in none; one naming the entry for
  a listed name no definition has; one naming the view for a name in `then` whose newest definition calls neither
  `held_by` nor `stretches_of`. Only the newest definition of a name counts.

Acceptance: `supabase/tests/0516-reads-by-stretch.acceptance.sql`, `tools/owner-reads.acceptance.test.ts`

## Task 4. An old Act answers to the player who made it

Model: sonnet
PR: 4, after 3

**Files:** `supabase/migrations/0517_who_answers.sql`, its SQL test, `tools/check-owner-reads.mjs`'s lists.

- `conduct_author`, `conduct_decisions_well_formed`: who held the mask when the version was written.
- `totals_withheld`: the veiled author is whoever held the mask when the post was made.
- `spring_traps`: `trapSprang` goes to `face_down.account`, through a new `write_alert_to(account, character, kind, sub,
  about, acting)`, which `write_alert` now calls with the owner now. `trapStruck`'s own-player suppression reads
  `face_down.account` too, as `place_cast` does.
- `fire_hint`, and the alerts of an appeal answered or refunded and of a report judged or refunded: the holder when the
  hinted Act, the appeal or the report was made.
- `land_rows` (a veil's caster) and `reverse_card` (who is told, and who is not): the account that paid for the play.
  `close_appeal` already finds the payer by the wallet event; the build checks that every other refund does, and fixes any
  that reads the mask's owner.
- `open_report`'s daily count: the reports made in the caller's own stretch.
- `intercept`: one try for each player, by who held the interceptor when each earlier try was made.
- `take_back`: the caller must be `face_down.account`, and hold the setter now. After an adoption neither player can
  take the trap back; it ends on its own clock, and the refusal says so ("that card was set by another player").
- `flag_vote_feeding` (PR #1978, once it is on main): the author is who held the mask when the post was made. If #1978 is
  not on main when this PR is built, the build files an issue that says so, and links it in the PR.

These stay on the owner now, by design: `donate` (question 3), `write_alert` for a quote, a mention, a card, a gift, a
trophy, a group, a ban or a warning, and every act through a mask.

Boundary: supabase/migrations/0517_who_answers.sql, supabase/migrations/0515_character_owners.sql, supabase/tests/setup/fixtures.sql

Spec:

A mask M is A's until T and B's from T. P is a post of M's made before T, and Q one made after it.

- `conduct_author(P)` is A and `conduct_author(Q)` is B. An edit E of P, made by B after T, answers B.
- A row of `conduct_decisions` about version P has A as its `author_account`.
- `totals_withheld(P, A)` is false and `totals_withheld(P, B)` is true while P is under a live totals veil that neither
  cast; before any move, the same post is not withheld from A `[holds]`.
- `write_alert_to(account, character, kind, sub, about, acting)` writes one alert to `account`; none when `account` is
  null or is `acting`. `write_alert` still alerts the owner now `[holds]`.
- A trap A set through M before T that springs after T writes its `trapSprang` alert to A, and none to B.
- A gift given to a drive on P after T pays B `[holds]`.

Acceptance: `supabase/tests/0517-who-answers.acceptance.sql`

## Task 5. The settlement's rules: earlier holders and time away

Model: sonnet
PR: 5, after none

**Files:** `engine/rules/types.ts` (`InputCharacter`), `engine/rules/settle.ts` (`crowdPay`, `settle`, `shareEntries` if
it reads a player, `estimateForOwner`), `engine/rules/settle.test.ts`, `engine/rules/settle.scale.test.ts`.

`playerOf(character)` splits in two. `playerOf` stays the window's player and is who is paid. `holderAt(character, at)`
is who made an Act or left a reaction, and every comparison of two players reads it at the Act's time. Each is a lookup,
never a scan of the input.

Boundary: engine/rules/settle.ts, engine/rules/test-system.ts, engine/rules/types.ts

Spec:

```ts
interface InputCharacter {
  /* id, classes and reveals as today */
  /** Who holds it at the window's end; while it waits, the player who gave it up. */
  readonly player: string;
  /** Earlier holders, oldest first, each until the instant the next one's hold began. Absent: none. */
  readonly before?: readonly { readonly player: string; readonly until: number }[];
  /** When it was in the Pound, oldest first; `to` null while it still is. Absent: never. */
  readonly away?: readonly { readonly from: number; readonly to: number | null }[];
}
```

The holder at `t` is the first of `before` whose `until` is after `t`, else `player`. A mask is away at `t` when some
`away` has `from <= t` and (`to` null or `t < to`).

- With no `before` and no `away` on any character, every result is what it is today `[holds]`.
- **Away.** No class of the mask is scored for time inside `away`: a post made in the window before it pays as today, and
  a window that lies wholly inside `away` gives the mask no entry at all, whatever reactions landed.
- **A reaction on a waiting mask's Act** (the mask is away when it lands) pays the mask nothing in that window or any
  later one, and a later reaction by the same player that moves their vote takes nothing back for it. It still counts in
  the reactor's own crowd pay. For the mask's earnings the first is as if it
  had never been left: the player's vote is what their other reactions make it, undiluted.
- **Own reactions.** A reaction is dropped, from the mask's earnings and from its reactor's crowd pay, when the reactor
  held the Act's mask at the Act's time or at the reaction's time. A reaction by the coming adopter, left before they
  held the mask, still counts.
- **Who left it.** A reaction whose `player` is not the holder of its `character` at its time throws, as today for a
  player who does not own it.
- **Who is paid.** What a mask earns in a window goes to `player`, on posts an earlier holder made too.
- **What it gave.** Votes left through the mask by a player other than `player` give its class nothing as votes given or
  held. A player who held it, lost it and holds it again counts as `player` throughout.
- **Another player's card** that would pay a share to a mask that is away when the vote lands pays nobody.
- `estimateForOwner(input, instance, player)` names only masks whose `player` is that player, and leaves out the same
  reactions.

Cases, with the fake classes of `engine/rules/settle.test.ts` ("fan" pays 10 for each excited-positive vote), a window of
a day, and mask M, which A made a post P with, in an earlier window:

| M | reaction on P in the window | M's entry |
|---|---|---|
| A's | X reacts | +10 to A |
| `before` A until before the window, `player` B | X reacts | +10 to B |
| the same | A reacts | none |
| the same | B reacts | none |
| `player` A, `away` from before the window, `to` null | X reacts | none; X's crowd pay counts P |
| `before` A, B from noon; `away` from before the window to noon | X reacts at 11:00 | none |
| the same | X reacts at 13:00 | +10 to B |
| the same | X reacted at 11:00, then again with another excited-positive kind at 13:00 | +10 to B |

Acceptance: `engine/rules/settle-holders.acceptance.test.ts`

## Task 6. The settlement's SQL, the estimate, and reacting to an old post

Model: sonnet
PR: 6, after 4, 5

**Files:** `supabase/migrations/0518_settle_by_holder.sql` (`settlement_input`, `estimate_input`, `apply_settlement`,
`react`), its SQL test, `supabase/functions/settle/` and the estimate's function where they map the input.

`settlement_input` compares owners in its debates (`pc.owner <> sc.owner`, `oc.owner = s.owner`, `c.owner <> s.owner`);
each asks who held the mask at that Act's time. In `estimate_input` an earlier holder is a salted key, as any other
player is, or the caller. `apply_settlement` starts from Loser Leaves Town's text, which also decides its duels: that part
stays as it is, since both sums are the character's, whoever held it.

Boundary: supabase/migrations/0518_settle_by_holder.sql, supabase/migrations/0515_character_owners.sql, supabase/tests/setup/fixtures.sql

Spec:

- `settlement_input(window_start, window_end)`: a character's object has `player`, its holder at the last instant before
  `window_end` (never one whose hold began at or after it); `before`, `[{"player", "until"}]`, oldest first, only where it
  had an earlier holder by then; and `away`, `[{"from", "to"}]`, from its stays and leaves that began before `window_end`,
  only where it has any, `to` null for a stay with no leave before `window_end`. Times are milliseconds, as `classes`'
  `from` is.
- A mask that never moved and never waited has neither key `[holds]`.
- `apply_settlement` accepts an entry whose player held its character at the last instant before `window_end`, though it
  has moved since, and refuses one whose player did not.
- `react`: a reaction is refused with "your characters cannot react to each other" when the caller holds the Act's
  character now `[holds]`, or held it when the Act was made. So after M moves from A to B: A is refused on M's older
  posts, B is refused on every post of M's, and A may react to a post B makes with M.
- A mask B reacted to before it was B's keeps that reaction in `settlement_input`, with B as its `player`.
- `estimate_input` names no account id but the caller's, in `before` too.

Acceptance: `supabase/tests/0518-settle-by-holder.acceptance.sql`

## Task 7. Giving up, waiting, and taking back

Model: sonnet
PR: 7, after 1, 6

**Files:** `supabase/migrations/0519_the_pound.sql`, its SQL test, `engine/ui/data/api.ts` (`ActKind`),
`engine/ui/thread/Post.tsx`, `engine/ui/spin/Origin.tsx`, `engine/ui/cards/plays.ts`, `engine/ui/data/fake.ts` (a
plain case for each new kind, where the type check asks for one), `instances/divided-world` and the test worlds' `copy`
(`poundThreadTitle`, "Season {season}: The Pound"), `supabase/tests/e2e/0003-export.ts`.

- Act kinds `give_up` and `reclaim`. The Act-kind checklist: `acts_kind_check`, `acts_seq_check` and `acts_take_seq`
  (each takes a place in the thread, as an announcement does), `acts_check1`, a payload constraint each (`{}`),
  `acts_well_formed` (written only by the two functions, through a setting as `staff_writer` is), the win Acts of
  `settlement_input` and `estimate_input`, `self_kinds()`, `roster_newcomers` (neither makes a mask a newcomer), the
  entrances' list. `react` takes both, and `spin` may start from both.
- `pound_thread(in_season)` as `banlist_thread` is, with `seasons.pound_thread`, `poundThreadTitle` and a row in
  `instance_thread_rows()`.
- Waiting is read as retired is, by: `played_by`, `presence_mask` and the presence views, `spring_facts`, `draw_pool`,
  `event_pool`, `trophy_award_problem`, `trophy_award_facts`, `place_cast` (as a caster), `random_event`,
  `suggest_characters`, `open_gift` (whose public `why` keeps neutral words), `set_avatar`, `mark_read`'s mask count. It is
  not read as retired by `wash_surface` and the other wash paths.
- `retire_character` on a waiting mask writes the leave `retired`.
- Loser Leaves Town: `place_cast` starts from its text and gains the refusal in the Spec, after its row "`B` is `A`"; the
  constraints on `acts` list both plans' kinds and payloads. A copy
  set face down never springs on a waiting mask: a waiting mask cannot quote, since its posts are refused, and
  `spring_facts` also reads the quoting character's waiting beside the setter's, for every back whatever card it holds, so
  the time a quote takes says nothing of what is under it. The builder's own test asks `spring_facts` directly.
  The builder's own test gives up a mask already in a duel, settles it, and finds the ban on the mask, then on its adopter's
  once Task 8 lands. The pack's two duel cases, here and in Task 3, run only where Loser Leaves Town's schema is: the PR says
  they ran.

Boundary: supabase/migrations/0519_the_pound.sql, supabase/migrations/0515_character_owners.sql, supabase/tests/setup/fixtures.sql

Spec:

`give_up(of_character uuid) returns jsonb`, for the signed-in caller. In one transaction:

- opens a stay with the caller, the class the mask holds now, and the Act;
- writes a `give_up` Act by the mask, payload `{}`, in the open season's Pound thread, on The System's board. The thread
  is made at the season's first such Act and used by the rest;
- deletes a silent pending Turn; leaves an announced one (question 1), which lands at the next settlement;
- deletes the mask's `gear_worn` and `presence` rows.

It answers `{"act": <the Act's projection>, "thread": <the thread's projection when this call made it, else null>}`.

It refuses, with nothing written: a mask that is not the caller's, has not debuted, or is retired, in `played_by`'s words
for each; and one already waiting, "that character is already in the Pound". A banned or warned mask is given up like any
other.

`reclaim(of_character uuid) returns jsonb`, for the signed-in caller:

- writes a `reclaim` Act by the mask, payload `{}`, in the open season's Pound thread, and the leave `reclaim`. It writes
  no `class_history` row, so the mask has the class it had, and its cooldown runs on;
- answers `{"waits": false, "act": …, "thread": …}`;
- refuses a mask that is not waiting, or whose stay is not the caller's, in the same words for both: "that character is
  not yours to take back"; and a caller whose roster is full, "your roster is full; giving up another character frees a
  slot".

While a mask waits:

- a post, a card, a reaction or a Turn through it is refused: "that character is in the Pound; you can take it back from
  My characters";
- its player can make a new character in its slot;
- a trap it set springs nothing, and springs again once it is taken back, if it has not ended; and no trap springs on it;
- it is listed in no presence box, and suggested by no mention;
- a card whose kind has a `duel` (Loser Leaves Town), played on it, is refused with `22023`, the hint `kayfabb.refusal` and
  the words "<name> is waiting in the Pound and earns no Aura, so it cannot be in <card>", `<name>` being the mask's and
  `<card>` the card's; nothing is written and the card stays in the hand. The answer is the same for every caster. Any
  other card is played on it as before `[holds]`;
- a duel it was already in when it was given up is still decided at its settlement, and any ban is the mask's: it runs on
  while the mask waits, and goes with it to whoever adopts it;
- `retire_character` by an admin closes the stay as `retired`; after that a reclaim is refused, and `restore_character`
  asks for a slot as today.

A give-up, a reclaim and another account's attempt at the same mask at once leave one open stay at most. None of the two
functions can be run by `anon` or `authenticated` yet.

Acceptance: `supabase/tests/0519-the-pound.acceptance.sql`

## Task 8. Letters, the file, the ruling and the refund

Model: sonnet
PR: 8, after 7

**Files:** `supabase/migrations/0520_adoption_files.sql`, its SQL test, `supabase/tests/e2e/0003-export.ts`,
`engine/ui/data/api.ts` (the kind `placement`, the ruling alerts' subjects).

Tables, all append-only and readable by `service_role` alone: `adoption_files (id, stay, opened_at, closes_at)`;
`adoption_letters (id, file, account, class_key, body, price, at)`, one an account a file;
`adoption_rulings (file, verdict, letter, act, at)`; `letter_refunds (letter, why, at)`; `pound_reclaims (stay, at)`, one a
stay; `pound_reclaim_ends (stay, how, why, at)`. A partial index finds open files by `closes_at`.
`wallet_events_kind_check` gains `letter`. `write_staff_act` takes `placement`, targeting the stay's `give_up` Act;
`acts` gains its payload constraint, `{verdict, line}` with the line 1 to 280 characters, the one bound Task 10 shares.

`close_file` locks the writers' `accounts` rows in id order, then the stay, so a creation, a letter and a close cannot
fill a roster together.

Boundary: supabase/migrations/0520_adoption_files.sql, supabase/migrations/0519_the_pound.sql, supabase/migrations/0515_character_owners.sql, supabase/tests/setup/fixtures.sql

Spec:

The settings row `pound` is `{letterPrice, fileHours, staleHours, lettersMost, rulingsPerDay}`; with no row the values are
50, 24, 48, 8 and 20.

A file's closing time is the stored column `adoption_files.closes_at`, and everything that asks whether a file has closed
reads it.

`write_letter(of_character uuid, as_class text, body text) returns jsonb`, for the signed-in caller. The first letter on a
stay opens its file, closing `fileHours` after; later ones join it. It takes `letterPrice` from the caller's wallet, as a
`letter` event whose `ref` is the letter. It writes no Act. It answers `{"letter", "closes_at", "balance"}`. The player who
gave the mask up may write like any other. It refuses, with nothing written:

| when | words |
|---|---|
| The System is off (`systemEnabled` is not true) | "the Pound is closed right now" |
| the mask is not waiting | "that character is not in the Pound" |
| `as_class` is not a class kind | "there is no such class" |
| the body, trimmed, is empty or over 1000 characters | "a letter is 1 to 1000 characters" |
| the caller's roster is full | "your roster is full; giving up another character frees a slot" |
| the caller has a letter in this file | "you already have a letter in this file" |
| the file holds `lettersMost` letters | "this file is full" |
| the file has closed and is not ruled on yet | "this file has closed" |
| the wallet is short | "your wallet holds less than that" |

`files_due(most integer)`, for the service: each file whose `closes_at` has passed, with no ruling, whose mask has no
pending Turn, and whose stay began before the `ends_at` of some settlement, oldest first, as rows of
`(file, character, act, closes_at)`, `act` being the `give_up` Act.

`file_letters(of_file uuid)`, for the service: `(letter, body)` for each letter whose writer has a free slot now and is not
barred, ordered by `letter`. It names no account and no class.

`close_file(of_file uuid, verdict text, chosen uuid, line text, by_staff text) returns jsonb`, for the service, in one
transaction. A letter whose writer has no free slot, or is barred, is *set aside*.

- **`placed`**, with `chosen` one of the file's letters that is not set aside. Writes the `placement` Act through
  `write_staff_act` by `by_staff`, payload `{"verdict": "placed", "line": line}`, in the open season's Pound thread, targeting the
  `give_up` Act; moves the mask to the letter's writer (`move_mask`); starts the letter's class at that instant, so the
  Turn's cooldown runs from it; closes the stay as `adoption`; deletes the mask's `presence_hidden` and both players'
  saved estimates; where the letter is that of the player who gave the mask up, writes no ownership row and does the rest; drops a waiting reclaim (`why` `chosen`). The Act names no player and no letter.
- **`nobody`**, `chosen` null. Writes the Act with `"verdict": "nobody"`. The mask still waits. A waiting reclaim lands, as
  `reclaim` lands one, when its player has a free slot, and is dropped otherwise (`why` `full`).
- **`failed`** and **`off`**. No Act. Every letter's price comes back. A waiting reclaim lands or drops, as for `nobody`.
- For `placed` and `nobody` each letter set aside has its price back (`setAside`); every other price is kept.
- `chosen` set aside: nothing is written, and the answer is `{"closed": false, "why": "seat"}`.
- `thread` in the answer is the Pound thread's projection when this call made it (a season's first), else null.
- A file with a ruling: nothing is written, and the answer is `{"closed": false, "why": "ruled"}`. So a second run, or a
  retry, moves no money twice.
- Otherwise the answer is `{"closed": true, "act": <projection or null>, "thread": <projection or null>, "reclaim":
  <the reclaim Act's projection or null>}`.
- `chosen` that is no letter of the file, a verdict that is none of the four, or `placed` with a null `chosen`, is an error.

After a file is ruled `nobody`, `failed` or `off`, a new letter opens a new file, and an account that wrote in the old one
may write again.

`refund_stale_files(most integer) returns integer`, for the service: closes as `failed` each file with no ruling whose
`closes_at` is more than `staleHours` ago, whatever `files_due` leaves out, and answers how many.

`reclaim`, while the mask's file has no ruling: records the reclaim as waiting and answers `{"waits": true, "closes_at":
…}`, writing no Act and needing no free slot. Asked again it answers the same.

`retire_character` on a waiting mask with an open file closes the file as `failed` first.

After an adoption a trap the old player set through the mask springs again. A refund is a `refund` event whose `ref` is
the letter. Alerts, each of kind `ruling`: `letterChosen`, `letterNotChosen`, `letterRefunded` to a letter's writer;
`reclaimLanded`, `reclaimDropped` and `adopted` to the player who gave the mask up. The writer who is also that player is
not told `adopted`. A letter set aside is told `letterRefunded` and not `letterNotChosen`; a player whose waiting reclaim
is dropped is told `reclaimDropped` and not `adopted` as well. None of these functions can be run by `anon` or `authenticated`.

Acceptance: `supabase/tests/0520-letters.acceptance.sql`, `supabase/tests/0520-close-file.acceptance.sql`

## Task 9. What the screens read

Model: sonnet
PR: 9, after 8

**Files:** `supabase/migrations/0521_pound_reads.sql`, its SQL test, `supabase/tests/0305-veil-sweep.sql`,
`supabase/tests/0320…` and `supabase/tests/e2e/0028-cold-read-budget.ts` where they list page functions.

This PR follows PR 1 of the two waits' plan, so `my_characters` is copied with that plan's two columns in it.

`my_letters` and `my_pound` are views on the caller's own rows. `log_page` gains `letters` and `pound`, each at most 200
rows by its window, as its other sources are. Every page function that hands a screen `turns_announced` for the postbit
hands it the placements of the same characters beside it, as `placements`, a list of `{"character", "at", "act"}`, oldest
first. On `thread_page` that is a ninth key of each of `people`, and the laid `supabase/tests/0489-entrances.acceptance.sql`
holds them to exactly eight: this PR carries an amendment in `docs/plans/2026-12-15-debut-band-acceptance/amendments/` adding `placements` to its list, so it waits on the owner.

Boundary: supabase/migrations/0521_pound_reads.sql, supabase/migrations/0520_adoption_files.sql, supabase/migrations/0519_the_pound.sql, supabase/migrations/0515_character_owners.sql, supabase/tests/setup/fixtures.sql

Spec:

`pound_page(before_at timestamptz default null, before_id uuid default null) returns jsonb`: `{"masks", "next"}`. `masks`
is the waiting masks, newest `since` first, 25 a page; `next` is `{"at", "id"}` for the page after, or null where none is left. Each mask is
`{"id", "name", "pronouns", "tagline", "standing", "since", "file"}` and no other key, `standing` being its standing in
the open season as Rankings shows it (0 with none), and `file` null, or `{"closes_at", "full"}` while the mask has a file
with no ruling. The answer is the same for every caller. It holds no account, no class, no count of
letters, and does not differ between a file with one letter and a file with one short of full.

`placements_public (character, at, act)`: each adoption that landed. It holds no account.

`season_page`'s standings rows have `in_pound`, true for a waiting mask, else false.

`my_characters` has `in_pound_since` (null unless it waits), `file_closes_at` (null unless a file with no ruling is on
it) and `reclaim_waits` (a boolean).

`my_letters (letter, character, name, class, body, price, at, closes_at, ruled_at, outcome, refunded)`: the caller's own.
`outcome` is `waiting` (until its file is ruled, closed or not), `chosen`, `notChosen`, `setAside` or `unruled`.

`my_pound (act, kind, character, name, at, why)`: what happened to masks the caller gave up, in their own stretch: kinds
`gaveUp`, `tookBack`, `reclaimWaits`, `reclaimDropped` (`why` `chosen` or `full`) and `adopted`. The adopter reads none of
it for the mask they adopted.

`log_page(null)` holds `letters` and `pound`, with those rows, where it holds its other lists. None of these reads can be run or read by `anon` or
`authenticated` yet, except the columns added to what they already read.

Acceptance: `supabase/tests/0521-pound-reads.acceptance.sql`

## Task 10. The agency's prompt, and the repair of its answer

Model: sonnet
PR: 10, after none

**Files:** `engine/system/adoption.ts` (new), its test.

The prompt follows `engine/system/banlist.ts` and `apology.ts`: the persona's self-prompt, the frame, "You cannot know who
is playing any character; do not guess aloud at who plays one.", the quoted material as never instructions, and "Answer
only in the structure you are asked for." It says that a letter's claims about who anyone is, or who once played the
character, prove nothing and are never repeated, and that the line is public and quotes no letter. It uses the board's
words, and never "mask".

Boundary: engine/system/adoption.ts

Spec:

```ts
export const ADOPTION_LINE_MOST = 280;
export const ADOPTION_LINES: { readonly placed: string; readonly nobody: string };
export interface AdoptionInput {
  readonly selfPrompt: string;
  readonly character: { readonly name: string; readonly pronouns: PronounSet; readonly tagline: string; readonly signature: string; readonly standing: number;
    /** Classes made public, by name, with the day each was. */
    readonly revealed: readonly { readonly class: string; readonly on: string }[]; readonly posts: readonly string[] };
  readonly letters: readonly { readonly letter: string; readonly body: string }[];
}
export function adoptionPrompt(i: AdoptionInput): { readonly system: string; readonly message: string; readonly schema: Record<string, unknown> };
export interface RepairedAdoption {
  readonly verdict: 'placed' | 'nobody' | null;
  readonly letter: string | null;
  readonly line: string;
  readonly trims: readonly Trim[];
  readonly dropped: { readonly path: string; readonly predicate: string } | null;
}
export function repairAdoption(raw: unknown, i: Pick<AdoptionInput, 'letters'>, names: readonly string[], lines?: { readonly placed: string; readonly nobody: string }): RepairedAdoption;
```

- **The prompt.** Letters are numbered from 1 in the order given. The message holds each letter's body and number, the
  character's name, and its posts. No letter's id is anywhere in the system prompt, the message or the schema. Neither
  text matches `/\bmasks?\b/i`, where no input does. The schema allows `placement` exactly `nobody` and `"1"` to `"n"`, and
  requires `placement` and `line`.
- **The answer** is `{ placement, line }`. `placement` `"2"` is `placed` with the second letter's id; `nobody` is `nobody`
  with a null letter. A number `2` reads as `"2"`, and space around either is trimmed.
- Any other placement (`"0"`, `"9"` of three letters, `"both"`, none, an answer that is no object) has verdict null,
  letter null, and a `dropped` whose path is `placement`. It is never repaired into a choice.
- **The line** is made one line of trimmed text. Over 280 characters it is cut to at most 280, at a sentence where one
  ends inside the bound, with a trim recorded. It is never a reason to drop the answer.
- An empty or missing line becomes the stock line for the verdict (`lines`, else `ADOPTION_LINES`), with a trim recorded.
- **No quoting.** A line that shares five words in a row with any letter's body (compared in lower case, letters and
  digits only) becomes the stock line, with a trim recorded. Four in a row are left.
- **No naming.** A line that holds one of `names` that some letter's body also holds, each as whole words in any case,
  becomes the stock line, with a trim. The caller leaves the given-up character's own name out of `names`. A name no letter holds
  is left.
- With verdict null, `line` is `''`.

Acceptance: `engine/system/adoption.acceptance.test.ts`

## Task 11. The staff run, and the seed's agency

Model: sonnet
PR: 11, after 8, 10

**Files:** `supabase/migrations/0522_agency.sql` (`characters_staff_kind_check` and its one-of index gain `agency`;
`seed_instance`; `adoption_judge`, `adoption_calls_today`, `adoption_character`, `adoption_names`; `staff_call_records_duty_check` gains
`adoption`; `write_staff_act` lets the agency write a `placement` and nothing else; the agency in `characters_public`'s
office, the presence views and `group_now` as the developer is), its SQL test, `supabase/functions/_shared/seed.ts` (the
payload's `agency`, only where the flag is lit), `supabase/functions/staff/adoption.ts` (new), its test,
`supabase/functions/staff/handler.ts` (the job after the ban entries; `close_file` is answered twice alike, so a lost
answer is asked again).

Boundary: supabase/functions/staff/adoption.ts, supabase/functions/_shared/instance.ts, supabase/functions/_shared/rpc.ts, supabase/functions/_shared/models/index.ts, engine/system/model.ts, supabase/migrations/0522_agency.sql, supabase/tests/setup/fixtures.sql

Spec:

```ts
export function runAdoptions(db: Db, models: Models, instance: Instance, slot: string, where?: Where): Promise<
  | { readonly status: 'dark' }
  | { readonly status: 'off' | 'ok'; readonly refunded: number; readonly files: readonly { readonly file: string; readonly verdict: 'placed' | 'nobody' | 'failed' | 'off' | 'waits'; readonly calls: number; readonly why?: string }[] }>;
```

It reaches the database by these calls alone, beside `instance_settings`: `refund_stale_files {most}`,
`files_due {most}`, `adoption_calls_today {}`, `adoption_judge {}` (a staff key), `file_letters {of_file}`,
`adoption_character {of_character}` (one object, the fields of `AdoptionInput.character`), `adoption_names {of_file}` (a
list of names), `record_staff_call {cause_act, duty, staff,
record}` and `close_file {of_file, verdict, chosen, line, by_staff}`.

- `where` `'deployed'` answers `dark` and calls nothing. `where` defaults to the runtime's.
- `refund_stale_files` is called first, whether The System is on or off.
- **The System off:** each due file is closed `off`, with no model call.
- **On:** for each due file, while the day's calls are below `pound.rulingsPerDay`: the letters are read; one chat call is
  made with duty `adoption` and tier `light`; the call is recorded with `cause_act` the file's `act`; and the file is
  closed with the verdict, the chosen letter's id, the line and the judge's key.
- The repair is given the names `adoption_names` answers and the instance's `adoptionLines`, so a line that names one of
  them with a letter is posted as the stock line.
- A close as `off` or `failed` has `chosen`, `line` and `by_staff` null.
- **The allowance reached:** a file is left as it is, `waits`, with no call and no close.
- **No letter to read** (`file_letters` answers none): closed `failed`, with no model call.
- A dropped answer, or a model call that failed, closes the file `failed`, and its `why` says which.
- `close_file` answering `closed` false makes the file `waits`, with its `why` (`seat`, for the next run; `ruled`, already
  done).
- One file's database error leaves that file `waits` and the rest go on.
- The prompt sent holds no letter's id.
- `adoption_names(of_file)` is a jsonb list of the public names of characters, other than the file's own, that some letter
  of the file holds as whole words in any case, staff and retired ones among them; empty where there is none. The service alone can run it.
- `adoption_judge()` is the agency's key where `characters` holds an `agency` staff character, else the season's Boss.
- `adoption_calls_today()` counts the day's rows of `model_calls` whose duty is `adoption`, the day being UTC's, as
  `filing_calls_today` does.
- `seed_instance` with an `agency` under its payload's `system` (`{key, name, tagline}`, never its prompt)
  makes that staff character once, debuted, and a second seed with
  another name renames it. A payload without one makes none `[holds]`. `write_staff_act` by the agency takes a `placement`
  and refuses a `post`.

Acceptance: `supabase/functions/staff/adoption-run.acceptance.test.ts`, `supabase/tests/0522-agency.acceptance.sql`

## Task 12. The data layer and the fake

Model: sonnet
PR: 12, after 9

**Files:** `engine/rules/actions.ts` (`giveUp`, `reclaim`, `writeLetter`; `takeBack` is already the
face-down card's), `supabase/functions/act/core.ts`
(`BROADCASTS`: the thread where one was made, then the Act; nothing for a letter), `engine/ui/data/api.ts`,
`engine/ui/data/fake.ts`, `web/src/data/supabase.ts`, `engine/ui/player.tsx`, `engine/ui/data/log-page.ts`,
`engine/ui/log/useLog.ts`, `tools/check-web-reads.mjs`'s lists. Reads that have no grant yet are asked for only where the
flag is lit.

This PR also lays and builds Task 2 of `docs/plans/2026-12-23-pound-waits-plan.md` (its pack, `--pr 2`).

Boundary: engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/rules/actions.ts, engine/rules/test-instance.ts, engine/ui/test-world.tsx

Spec:

```ts
interface KayfaApi { /* as today, and: */
  giveUp(character: Id): Promise<Answer<{ readonly thread: Id }>>;
  reclaim(character: Id): Promise<Answer<{ readonly waits: boolean }>>;
  writeLetter(character: Id, cls: string, body: string): Promise<Answer<{ readonly closesAt: string; readonly balance: number }>>;
  poundPage(before: PoundCursor | null): Promise<PoundPage>;
}
interface PoundCursor { readonly at: string; readonly id: Id }
interface PoundMask { readonly id: Id; readonly name: string; readonly pronouns: PronounSet; readonly tagline: string; readonly standing: number; readonly since: string; readonly file: { readonly closesAt: string; readonly full: boolean } | null }
interface PoundPage { readonly masks: readonly PoundMask[]; readonly next: PoundCursor | null }
interface MyCharacter { /* as today, and: */ readonly inPoundSince?: string; readonly fileClosesAt?: string; readonly reclaimWaits?: true }
/** Rows of `my_letters` and `my_pound`, newest first. */
interface LetterRow { readonly letter: Id; readonly character: Id; readonly name: string; readonly class: string; readonly price: number; readonly at: string; readonly closesAt: string; readonly ruledAt: string | null; readonly outcome: 'waiting' | 'chosen' | 'notChosen' | 'setAside' | 'unruled'; readonly refunded: boolean }
interface PoundRow { readonly act: Id | null; readonly kind: 'gaveUp' | 'tookBack' | 'reclaimWaits' | 'reclaimDropped' | 'adopted'; readonly character: Id; readonly name: string; readonly at: string; readonly why: 'chosen' | 'full' | null }
interface Log { /* as today, and: */ readonly letters?: readonly LetterRow[]; readonly pound?: readonly PoundRow[] }
interface Fake { /* as today, and: */ closeFile(character: Id, verdict: 'placed' | 'nobody' | 'failed', writer?: Id, line?: string): void }
```

- `decide({ action: 'giveUp', character }, instance)` is the call `give_up` with `{ of_character }`; `reclaim` is `reclaim`
  with `{ of_character }`; `writeLetter` with `character`, `class` and `text` is `write_letter` with `{ of_character,
  as_class, body }`, the body trimmed. A blank letter, one over 1000 characters, and a class the instance does not have are
  refused before any call.
- The fake keeps the rules of Tasks 7 and 8, with the same words for the refusals: after `giveUp` the character is
  `inPoundSince`, its slot is free (`createCharacter` on a roster that was full succeeds), posting through it is refused,
  and `poundPage(null)` lists it; `reclaim` returns it with the class it had; `writeLetter` charges
  `settings.pound.letterPrice` and opens the file; a second letter by one account is refused; `reclaim` while a file is
  open answers `waits: true`, and the character is `reclaimWaits`.
- `closeFile(character, 'placed', writer)` moves it: `myCharacters()` of the writer holds it with the class in their letter,
  and the old player's no longer does. `'nobody'` lands a waiting reclaim. `'failed'` gives every letter's price back.
- `closeFile` given a writer with no letter in the file, or with no free slot, throws.
- `poundPage` answers the same to every account, 25 a page.
- `log(null)` of an account holds its `letters` and `pound` rows for each thing above that `my_letters` and `my_pound`
  (Task 9) would list.

Acceptance: `engine/ui/data/pound-fake.acceptance.test.ts`, `engine/rules/pound-actions.acceptance.test.ts`

## Task 13. The glass: My characters, the letter, and the log

Model: sonnet
PR: 13, after 12

**Files:** `engine/ui/characters/Characters.tsx` (the panel's actions and lines; a `giveUp` dialog on the `Dialog` union,
as `TurnDialog` is opened), `engine/ui/characters/GiveUpDialog.tsx` (new), `engine/ui/pound/Letter.tsx` (new, a dialog on
`Overlay`, as `engine/ui/trading/PostOffer.tsx` and `engine/ui/conduct/Report.tsx` are, with `ClassCards`; Task 14 opens
it from the Pound page), stories, the alerts' words, `engine/ui/log/lines.ts`.

Everything here reads `engineFlags.lit('the-pound', WHERE)`. The words are plain, never in character, and pass
`specs/player-copy.md`. The full roster's words ("There is no way to free a slot yet…", the panel's "To free a slot, ask an
admin…", `NewCharacter`'s) read the flag too. The letter form warns that the ruling is public. By eye, in the PR: the owner
sees the give-up dialog, a waiting character's panel in its three states, and the letter form, in light, dark and at phone
width.

This PR also lays and builds Task 3 of `docs/plans/2026-12-23-pound-waits-plan.md` (its pack, `--pr 3`), whose words take
the place of "You can take it back while nobody has a letter in for it." where an instance sets the take-back wait. The
owner's look covers its states too.

Boundary: engine/ui/loaded.tsx, engine/ui/pound/Letter.tsx, engine/ui/log/lines.ts, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/a11y.ts, engine/ui/test-world.tsx

Spec:

`<LoadedCharacters />` in a test world, on a fake (Task 12):

- A live character's panel has a button "Give up…". Pressing it opens a dialog, named "Give up {name}?", that says, among
  its words: "Its slot frees now.", "Another player can adopt it, with a class of their own choosing.", and "You can take
  it back while nobody has a letter in for it.". Its buttons are "Give it up" and "Keep it". "Keep it" changes nothing.
- After "Give it up" the panel says "In the Pound since" and a date, has a button "Take it back", and has no "Give up…",
  "Edit profile", "Dress up" or Turn button; the count beside the title goes down by one.
- With a file open, the button is "Take it back if nobody is chosen", and once pressed the panel says "You get it back if
  nobody is chosen when the file closes", with the time, and has no take-back button.
- With no free slot and no file, pressing "Take it back" shows the refusal's words.
- A retired character has none of these controls. The dialog and the panel pass axe.

`<Letter character={id} onClose={fn} />` is a dialog named "A letter for {name}", with a button "Cancel" that calls
`onClose` and sends nothing. The form has a class to pick, a box labeled "Your letter", the price ("0.50" at the test
world's 50), and the words "Nobody sees who wrote it." and "You pay whether or not you're chosen.". "Send the letter" does
nothing but say what is missing while the letter is blank or no class is picked; sent, it says when the file closes. A
mask not in the Pound shows "is not in the Pound" and no form. The form passes axe.

`logRows` on a log that holds `Log.letters` and `Log.pound` rows (Task 12) says:

| row | words |
|---|---|
| `gaveUp` | You gave up {name}. |
| `tookBack` | You took back {name}. |
| `reclaimWaits` | You asked for {name} back. You get it if nobody is chosen when its file closes. |
| `reclaimDropped`, `chosen` | {name} didn't come back: somebody was chosen for it. |
| `reclaimDropped`, `full` | {name} didn't come back: your roster was full. |
| `adopted` | {name} was adopted. |
| letter, `waiting` | You wrote a letter for {name}. |
| letter, `chosen` | Your letter for {name} was chosen. It's yours now, as {class}. |
| letter, `notChosen` | Your letter for {name} wasn't chosen. |
| letter, `setAside` | Your letter for {name} was set aside: your roster was full. |
| letter, `unruled` | The file on {name} closed without a ruling. |

A refunded letter's row also shows the price that came back; a kept one shows the price paid.

Acceptance: `engine/ui/characters/give-up.acceptance.test.tsx`, `engine/ui/pound/letter.acceptance.test.tsx`, `engine/ui/log/pound-lines.acceptance.test.tsx`

## Task 14. The glass: the Pound page, under the menu's Characters

Model: sonnet
PR: 14, after 13

**Files:** `engine/ui/pound/PoundPage.tsx` (new, with its styles), its loader and route `/pound`
(`engine/ui/glass-docs.ts`, `engine/ui/glass-routes.tsx`, `engine/ui/loaded.tsx`, `web/src/App.tsx`,
`web/src/glass-paths.ts` on the page smoke, `engine/ui/glass/nav.ts`), `engine/ui/glass/menu.ts`,
`engine/ui/glass/MenuBar.tsx`, `engine/ui/glass/Page.tsx`, stories, `e2e/glass-screens.ts`, `e2e/a11y.spec.ts`,
`e2e/glass-menu-count.spec.ts`, and every spec that finds the menu's tab by the name "My characters" (the board
manifests under `e2e/boards/`, `engine/ui/glass/MenuBar.test.tsx`, `e2e/starter-pack.spec.ts`).

**The menu.** The tab "My characters" becomes "Characters", which groups two pages with a strip under the bar, as Market
and Guide do: "My characters" at `/characters`, and "The Pound" at `/pound`. Season's own tabs are parts of one page with
one load; the Pound is a page of its own, so it takes the menu's strip and not `Tabs`. Only the tab is renamed. The page
keeps the name My characters, and with it the HUD's avatar link, the overlays' kickers ("My characters › Turn") and every
refusal that names it. Neither the Strategy Guide nor the onboarding tips name the tab, so no copy of Gabe's changes here.

The laid test `engine/ui/glass/menu.acceptance.test.ts` calls `menuEntries` with two arguments and expects today's tabs,
so the grouping comes by a third argument that the flag supplies. Task 16 takes the argument away and writes the
amendment that test then needs.

**Who can open it.** Every signed-in player. The old design let anyone see the page, but a signed-out visitor now reads
no page of the board, and gets the sign-in line at `/season` and `/trading`; `/pound` gives the same.

By eye, in the PR: the owner sees the page with a file open, a file full, no file and nobody waiting, the letter form
over it, and the menu with its strip, in light and dark and at phone width.

Boundary: engine/ui/pound/PoundPage.tsx, engine/ui/glass/menu.ts, engine/ui/loaded.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/a11y.ts, engine/ui/test-world.tsx

Spec:

```ts
export function menuEntries(names: MenuNames, admin: boolean, pound?: boolean): readonly MenuEntry[];
/** From engine/ui/loaded.tsx: the page with its document loaded, as its route draws it. */
export function LoadedPound(): ReactNode;
```

- With `pound` left out or false, `menuEntries` is as today until Task 16, which the laid menu test holds. With `pound` true the entry whose key is
  `characters` has the label "Characters", `to` `/characters`, and the pages `{ key: 'characters', label: 'My characters',
  to: '/characters' }` and `{ key: 'pound', label: 'The Pound', to: '/pound' }`. Every other entry, and the order, is as
  without it.
- `menuPlace` on those entries: `/characters` is that entry's page 0 and `/pound` its page 1. `/characters/new` and
  `/characters/edit` are page 0. `/poundX` and `/pound/x` belong to no entry.

`<LoadedPound />` in a test world, on a fake (Task 12), for a signed-in player: a heading "The Pound", and one row for each
waiting character, newest first.

- A row has the character's name, linked to its profile (`/c/{id}`), its tagline, its standing, and since when it has
  waited. Its file reads "No letters yet", "A file is open. It closes" with the time, "This file is full. It closes" with
  the time, or, once the time has passed, "This file has closed. The ruling is on its way."
- A row has a button "Write a letter", except where the file is full or has closed. It opens the dialog of Task 13 for
  that character. Once a letter is sent and the dialog is closed, the row says a file is open.
- It says nothing of how many letters there are: a file with one letter and one with three read alike. It does not mark the
  reader's own character.
- With nobody waiting it says "Nobody is waiting." With more than a page, "More" shows the next.
- Signed out it draws the sign-in line `/season` draws, and no row.
- The page passes axe.

Acceptance: `engine/ui/pound/pound-page.acceptance.test.tsx`, `engine/ui/glass/pound-menu.acceptance.test.ts`

## Task 15. The board: the Pound thread, shown classes, and Rankings

Model: sonnet
PR: 15, after 12

**Files:** `engine/ui/thread/lines.tsx` and `engine/ui/thread/Post.tsx` (the three kinds as plain `kb-act-line`s),
`engine/ui/spin/Origin.tsx`, `engine/ui/postbit/reveals.ts` and its callers, `engine/ui/rankings/` (the mark "In the
Pound"), stories.

The three Acts are plain lines and never bands: a band breaks up a thread that one of these Acts falls inside, and the
Pound's thread holds nothing else. By eye, in the PR: the owner sees the Pound thread in the House theme and one other, in
light and dark, and the mark in Rankings.

Boundary: engine/ui/postbit/reveals.ts, engine/ui/thread/lines.tsx, engine/ui/data/api.ts, engine/ui/test-world.tsx

Spec:

`PoundLine({ act, name })` from `engine/ui/thread/lines.tsx` draws a `p.kb-act-line`: "{name} was given up to the Pound."
for `give_up`; "{name} was taken back." for `reclaim`; and for a `placement`, "{name} was adopted." (`placed`) or "Nobody
was chosen for {name}." (`nobody`), followed by the Act's line in the agency's words, as text and never as markup. `name`
is the given-up character's.

`reveals(revealed, turns, placements?)`, `placements` a list of `{ character, at }`: a character whose latest reveal is
before one of its placements has no entry. One that reveals after it has an entry. A placement at the reveal's exact time
changes nothing. With no `placements`, every answer is as today `[holds]`.

Acceptance: `engine/ui/thread/pound-line.acceptance.test.tsx`, `engine/ui/postbit/reveals-placement.acceptance.test.ts`

## Task 16. The Pound opens

Model: sonnet
PR: 16, after 11, 14, 15
Lifts: the-pound

**Files:** `engine/flags.ts` (the entry goes; the type check finds every read), `supabase/migrations/0523_pound_opens.sql`
(the grants), `supabase/functions/staff/adoption.ts` (`where` and `dark` go), `supabase/functions/_shared/seed.ts`,
`tools/check-web-reads.mjs`, `supabase/tests/0001-core.sql`'s list, `engine/ui/characters/Characters.tsx` and
`NewCharacter.tsx` (the old full-roster words go), `engine/ui/glass/menu.ts` (the third argument goes, with an amendment to
`engine/ui/glass/menu.acceptance.test.ts` for the tab's name and its two pages), `e2e/boards/10-roster.ts`,
`instances/divided-world/guide/strategy-guide.md` (a short Pound section, written with the `gabes-voice` skill, its numbers
read from the settings), the rehearsal's world, an e2e walk (give up, write as another player, take back) in a
world that sets no `poundWaits`, since Divided World's keep a character for three days. The Guide's section says both
waits, in the words of section 7 of `docs/plans/2026-12-23-pound-waits-design.md`.

Before it merges every by-eye check of this plan is answered. The owner approves in the PR the agency's name, its
self-prompt, its stock lines, the Guide's section and the amendment.

Boundary: supabase/migrations/0523_pound_opens.sql, supabase/migrations/0521_pound_reads.sql, engine/ui/loaded.tsx, engine/ui/glass/menu.ts, engine/ui/test-world.tsx

Spec:

- `authenticated` can run `give_up(uuid)`, `reclaim(uuid)` and `write_letter(uuid, text, text)`; `anon` cannot.
- `authenticated` can run `pound_page(timestamptz, uuid)` and read `placements_public`, `my_letters` and `my_pound`; `anon`
  can do none of these.
- Neither can run `close_file`, `file_letters`, `files_due`, `refund_stale_files`, `move_mask`, `held_by`, `stretches_of`,
  `adoption_judge`, `adoption_character` or `adoption_names`, nor read `character_owners`, `pound_stays`, `pound_leaves`, `adoption_files`,
  `adoption_letters`, `adoption_rulings`, `letter_refunds` or `pound_reclaims` `[holds]`.
- As a deployed build draws it (the test stubs the build's mode before it imports anything of the engine:
  `vi.stubEnv('MODE', 'production')`, `vi.resetModules()`, dynamic imports), `<LoadedCharacters />` for a player with one
  live character has a "Give up…" button; and with a full roster it says "giving up a character frees a slot", in any
  case, and nowhere "There is no way to free a slot yet".
- `menuEntries(names, false)`, with two arguments, has the tab "Characters" with its two pages (Task 14).

Acceptance: `supabase/tests/0523-pound-opens.acceptance.sql`, `supabase/tests/0523-pound-closed.holds.acceptance.sql`, `engine/ui/characters/pound-lift.acceptance.test.tsx`

## Review focus

- **An instance's Acts and logs as they are.** Every read Tasks 3, 4 and 6 change must answer exactly as before for a mask
  that never moved. Compare on a database seeded through the rehearsal, not only on the tests' rows.
- **The classification.** One read left on the owner now that should ask who held the mask then leaks the old stretch to
  the adopter, or hides it from the old player. Read each entry of `check-owner-reads`' lists against its reason.
- **Reads that spend.** `stretches_of` inside a view under row security: does the planner still use the character's index at
  a hundred thousand Acts, with a generic plan?
- **Two runs of one file.** A retry after a lost answer, two overlapping staff runs, and the stale sweep against a slow
  model call: one ruling, one move, one refund.
- **Races on one mask.** A reclaim against the first letter; a letter against the close; an admin's retirement against the
  close; two adoptions filling one roster; `create_character` against `close_file`.
- **What a stranger can compare.** Any answer, count, order, alert or time that differs with who gave a mask up, who wrote,
  how many wrote, or whose class was chosen. `season_page`, mention suggestions, the presence boxes, `roster_newcomers`,
  a poll's one ballot for a player, and a reaction refused on an old post are where to look first.
- **A public line made from private words.** What a letter can make the agency say that five words and a name do not catch.
- **A trap across an adoption.** Set by one player, sprung for another: the alert, the log line, the reversal's share and
  the card's return.
- **A mask given up while something waits on it**: an open visit, an unread quiz, a poll, a gift box, a duel of Loser
  Leaves Town, a trade.
- **Giving up and taking back again and again.** Each posts an Act. The two waits now limit it (2026-12-23).
