Record, written 2026-12-27.

# The Aura multiplier: plan

Carries out `docs/plans/2026-12-27-aura-multiplier-design.md`. Its pack is `docs/plans/2026-12-27-aura-multiplier-acceptance/`.

| PR | What | A player sees |
|---|---|---|
| 1 | The setting | Nothing: nothing reads it |
| 2 | The settlement's rule | Nothing: no input carries a multiplier |
| 3 | The screens | Nothing: no payload carries one |
| 4 | The database, the functions and the web's last read, which switch it on, with the Guide | All of it |

**No flag.** PRs 1 to 3 reach nobody until PR 4, which lands whole.

**One release or several.** Nothing changes shape. Migrations deploy first, then the seed, the functions and the web. Until the seed there is
no setting, so no multiplier is set. Until the functions, an old `settle` sends none: that window is recorded as counted without one, and the log says nothing of it.

**After My log's faster read.** PRs 3 and 4 touch what `docs/plans/2026-12-27-log-page-reads-plan.md` rewrites. Each is built once PR 3 of that plan is on main. PRs 1 and 2 wait for nothing.

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration takes the next free number above main's
newest when built. A function or view is copied whole from its newest definition, with only the change named; replay the migrations and
read it with `pg_get_functiondef` or `pg_get_viewdef`.

**The masks.** Design, section 5. **Ways out.** No state is added.

## Task 1. The setting

Model: sonnet
PR: 1

**Files:** `engine/rules/types.ts` (`Settings.auraMultiplier`, an `AuraMultiplier` interface); `engine/rules/instance.ts` (`auraMultiplierRule`
beside `poundWaitsRule`; `SETTING_FIELDS`, `SETTINGS`, `OPTIONAL_SETTINGS`); `engine/rules/instance.test.ts` where it lists the optional settings;
`instances/divided-world/settings.ts`; `supabase/migrations/0688_aura_multiplier_setting.sql` (`settings_held`, copied whole, with one branch); its SQL test.

`screen_settings` does not gain it: no screen reads the numbers.

Boundary: engine/rules/instance.ts, engine/rules/test-instance.ts, instances/divided-world/index.ts, supabase/migrations/0688_aura_multiplier_setting.sql, supabase/tests/setup/fixtures.sql

Spec:

```ts
interface Settings { /* as today, and: */ readonly auraMultiplier?: AuraMultiplier }
interface AuraMultiplier {
  readonly reactionsPerPost: number; // the average at which the multiplier is 1
  readonly days: number;             // how many days are averaged
  readonly typicalPosts: number;     // how many posts at that average are mixed in
  readonly least: number;
  readonly most: number;
}
```

- `auraMultiplier` may be left out, and the test instance has none `[holds]`.
- When given, all five fields are there and no other.
- `reactionsPerPost` is a number above 0 and at most 100. A fraction is taken.
- `days` is a whole number from 1 to 90. `typicalPosts` is a whole number from 1 to 1000.
- `least` is a multiple of 0.05 from 0.05 to 1. `most` is a multiple of 0.05 from 1 to 10. Both may be 1.
- Anything else is a problem naming `auraMultiplier`: no object, a missing or extra field, a string, 0, a negative, a fraction where a whole number is asked, a `least` or `most` such as 0.33, or a value past its bound.
- The database takes and refuses the same values in the settings row `auraMultiplier` (its trigger, `settings_held`), and refuses with SQLSTATE 23514, naming the key, as for the other settings.
- Divided World has `{ reactionsPerPost: 4, days: 7, typicalPosts: 10, least: 0.25, most: 3 }`, and `instanceProblems` lists nothing for it.

Acceptance: `engine/rules/aura-multiplier-setting.acceptance.test.ts`, `instances/divided-world/aura-multiplier-numbers.acceptance.test.ts`, `supabase/tests/0688-aura-multiplier-setting.acceptance.sql`

## Task 2. The settlement counts by it

Model: sonnet
PR: 2, after none

**Files:** `engine/rules/types.ts` (`SettlementInput`, `ClassInput`, `Standing`, `SparkedDebate`'s comments); `engine/rules/settle.ts`; `engine/rules/votes.ts` if a vote's multiplier is best kept there; `instances/divided-world/classes/tweener.ts`; their tests.

How it is meant to be built:

- **One place multiplies.** Every contribution is multiplied by the window's multiplier once, after the boost, perk, cushion, floor, payout and flat passes and before the sums round. So a class's rules go on speaking in the amounts of a multiplier of 1.
- **A vote first paid in an earlier window**, as the reading that pays has it (its own character's, or the card's player's: `ownOf`, `seenBy`, `settledOf`), is handed on at its own multiplier over the window's: in `ReceivedReaction.votes`, in the shares a card's payout and a flat earn read, and in each `Standing`. `Standing` also says that ratio
  (absent is 1), so the Tweener can tell a vote's size from its price.
- **What is compared stays unmultiplied.** `drawOf`, an outdraw, a lean, `readsAs`, `endsUp`, `targetAfter`, ranks and counts of players use shares as now, and so do `held` and `given`.
- **Books of what was paid stay in what was paid.** `floored` and `tallied` hold the hundredths that moved. The crowd floor and `tweener.outvoted` turn them into the window's terms where they subtract.
- `ClassInput` gains the window's multiplier (absent is 1), which `tweener.outvoted` needs for that and to round down to a whole hundredth of what is really paid.
- `shareEntries` and `estimateForOwner` need nothing of their own: they run `settle`.

Boundary: engine/rules/settle.ts, engine/rules/types.ts, engine/rules/test-system.ts, instances/divided-world/classes/tweener.ts

Spec:

```ts
interface SettlementInput { /* as today, and: */
  /** What this window counts by. Absent: 1. */
  readonly multiplier?: number;
  /** The earlier settled windows that counted at anything but 1, oldest first and apart, in epoch milliseconds. Absent: none. */
  readonly multipliers?: readonly { readonly from: number; readonly to: number; readonly multiplier: number }[];
}
```

**With neither field**, or with `multiplier` 1 and no `multipliers`, `settle`, `shareEntries` and `estimateForOwner` answer as they do today `[holds]`.

**A window at `m` whose votes are all first paid in it.** Each entry is its unrounded amount today times `m`, rounded once, half away from zero: an unrounded 5.25 at 2 is 10.5 and pays 11, never 2 × round(5.25) = 10.

- It holds for gains and losses, for an amount per vote and a set amount (a class that pays 7 a post pays 14 at 2), and for `crowd.floor`, `card.boost` (`by` and `flat`), `reveal.perk`, `card.cushion`, `card.skim` and `card.ride`.
- `standings`, `byClass`, `tallied`, `details` and `shareEntries` are of those amounts. Details and shares still add up to their entries.
- An amount that rounds to 0 makes no entry.
- `crowd`, the pay for reacting, does not change. In `paid`, `weight` and `shares` do not change, and `floored` is what was really paid.
- What a class is told of who outdrew whom, how a post leans and how many reacted does not change.

**A vote first paid earlier** keeps the multiplier of the settlement that first paid it. That is the one in `multipliers` whose span (`from` up to but not at `to`) holds the vote's first counted reaction, else 1. A vote no earlier window paid is new, and is paid at the window's.

- "Counted" is as `settle` reads that vote today, for whoever the line pays: not one left in a span no window settled (`unsettled`), nor one that landed while the character paid was in the Pound. So one vote can be new to a post's author and old to the player of a card on it.
- A player leaves hype on a post whose character is in the Pound, in a window at 2, and adds another hype after the character has a player again, in a window at 3: the post's author is paid 30. In a third window, at 0.5, they add groan. What the author loses is at 3, though the first reaction was in the window at 2.

- With a class that pays 10 for each hype vote and charges 10 for each groan vote. A player leaves hype in a window at 2: +20. In the next, at 0.5, they add groan: the hype line is −10 and the groan line is −10, both at 2. Another player's new hype in that window pays 5.
- The same move after a window at 1 (none in `multipliers`), in a window at 3: −5 and −5.
- A third reaction in a later window still moves at the first one's multiplier.
- A vote that leaves a quadrant takes back exactly what it was paid there, whatever the two multipliers: over the windows, a hype vote that moves wholly to another quadrant's share sums to what its share is worth at the first multiplier.
- The same for a skim, a ride and a flat earn. A boost by a share, the reveal perk and a cushion are shares of a line, so they follow the line they are taken from. Which lines those are does not change: a loss given back is a gain, and is perked as today.
- A held vote (an early call) is paid once, as today in the window another player reaches the post, and at that window's, though the vote itself was cast earlier.
- With `crowdFloor` 2, a vote floored at 3 is paid 6, and half of it moving away in a window at 0.5 takes back 3.
- A first reaction in a span no window settled (`unsettled`) is paid by the window that first settles the vote, and keeps that one's.

**The Tweener**, over windows at different multipliers:

- `tweener.splitTheRoom`: over any run of windows, what it paid on a post sums to `2 × vote` times the smaller side as it stands at the end. Each side is the sum of its votes, each times its own multiplier, and the smaller is the one with the smaller sum. A window that moves no vote pays nothing, though its multiplier is new.
- `tweener.outvoted`: the refund standing is `(1 − cushioned) × ½ × vote` times the shrugs cancelled, rounded down to a whole hundredth. Each other player in the debate cancels one vote's worth of the standing calm and bored votes, at their weights, those with the highest multiplier first. Each is cancelled at its own multiplier.
  A window pays the refund standing less what was already paid.
  - Three players debate and three shrugged at 3: the refund is 45. In the next window, at 0.5, a fourth player's post joins the debate and nothing else moves: 0 more, and nothing is taken back.
  - In that window a fourth player also shrugs, at 0.5: they are charged 2.5 (rounded 3), and with four debating the refund rises by 2 (47.5 rounded down, less 45).
  - Four shrugged, three of them at 3 and one at 0.5, with three debating: the refund is 45.
  - Once the debate is no longer followed, the refund only falls, as today.
- `tweener.litTheFuse` and `tweener.stirredThePot` pay at the window's.

**The estimate** of an open window at `m` is the estimate today times `m`, line by line, rounded as settle rounds. Its lines add up to its entries.

**Amended 2026-12-27, the coordinating session's ruling as PR 2 was built (#2726).** Everything in the open window is today times `m`. A
reaction still standing on a post from an earlier window, which only the Tweener's `splitTheRoom` and `outvoted` read, counts at the
multiplier of the window it landed in, by its own public time and never by whether its player had reacted before. The literal line would
have shown -15 on a refund whose settlement pays 0 (three shrugs charged at 3, in an open window at 0.5), and 40 where the settlement pays
20 (hype paid at 1, new heat at 2). Where a vote moved, the estimate can still differ from the settlement, as `estimateForOwner` says.

Acceptance: `engine/rules/settle-multiplier.acceptance.test.ts`, `instances/divided-world/classes/tweener-multiplier.acceptance.test.ts`

## Task 3. My log and the summary

Model: sonnet
PR: 3, after none

Built once PR 3 of `docs/plans/2026-12-27-log-page-reads-plan.md` is on main.

**Files:** `engine/ui/data/api.ts` (`Boot.auraMultiplier`, `LogSettlement.multiplier`); `engine/ui/data/log-page.ts` (`LedgerRow`); `engine/ui/data/fake.ts` (`seed.settle`, `boot`, the log); `web/src/data/supabase.ts` (`boot`, `toLogRead`);
`engine/ui/log/lines.ts`, `useLog.ts`, `Log.tsx`, `Settlement.tsx`, `log.css`; the log's stories; their tests.

- The readout is the one in `docs/research/2026-12-27-aura-multiplier/`. On the main layout it stands at the right of the lead, which keeps its place and its width. On the phone it is under the lead. An edge line in the neon, the label over the figure in the display face, then the sentence.
  Steps, colors and sizes are the glass's own (`spec` of the mock: columns 680px and the rest, 72px figure, 48px on the phone, the sentence at most 300px wide). It enters as the lead does, in a `CalmRegion`.
- The lead's margin is moved to the row that holds both, so that the lead does not shift.
- A settlement whose rows carry only crowd pay has no line of its own, so says nothing.

Boundary: engine/ui/loaded.tsx, engine/ui/log/Settlement.tsx, engine/ui/log/lines.ts, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/player.tsx, engine/rules/pronouns.ts, engine/ui/test-world.tsx, web/src/data/supabase.ts

Spec:

```ts
interface Boot { /* as today, and: */ readonly auraMultiplier?: number | null }          // what the open window counts by
interface LogSettlement { /* as today, and: */ readonly multiplier?: number | null }     // what that settlement counted by
// The fake's seed.settle takes two more, each optional:
//   multiplier      what this settlement counted by
//   nextMultiplier  what it set for the next, which boot() answers from then on (null before any, and after a settlement seeded without one)
```

A multiplier is said with no trailing zero and "×": 1.85×, 1.5×, 1×, 0.6×.

**The readout.** With a number in `auraMultiplier`, the log has a region named "Aura multiplier", on every tab, with or without lines, holding "Aura pays", the figure, and one sentence:

- above 1: "Reactions were scarce lately, so everything your characters earn or lose at a settlement counts 1.85 times. The next settlement sets a new multiplier."
- below 1: "Reactions were plentiful lately, so everything your characters earn or lose at a settlement counts 0.6 times. The next settlement sets a new multiplier."
- exactly 1: "Aura pays its normal amount right now. The next settlement sets a new multiplier."

With null, or a payload with no such field, there is no readout.

**Noted 2026-12-28, the coordinating session's ruling as PR 3 was built (#2781).** The app reads `boot` once for each load of the page, so a log opened after a settlement would
have shown the window before's figure. This departs from "the log has a region" above:

- `Boot` gains `auraMultiplierUntil?: string | null`: when the window that `auraMultiplier` counts for is due to close, null where that is not known (a season's first window). The web
  client answers it from the payload's `auraMultiplierUntil`, and leaves it out where the payload has none; `nextSettlementAt` then stands in for it.
- When My log is read (opened, or read again while open) with a figure whose window was due to close by then, or with a settlement in it that ended after the `boot`'s `lastSettledAt`, `boot` is read again, and there is no readout until it answers. The answer
  is the readout's alone: nothing else on the page is drawn from it. It is kept for the next time the log is opened. Where the end is null, `boot` is read again each time the log is read.
- An answer whose own window was already due to close is a settlement not yet applied. There is no readout, and the next read of the log asks again. A read that fails is the same.
- A `boot` with no figure is never read again.

**A settlement's row.**

- On a character's tab: "Scored as a Heel for Oct 29, at 1.5×: …", and with no class to name, "Scored for Oct 29, at 1.5×: …".
- On All: "Scored for Oct 29, at 1.5×."
- At exactly 1 it says "at 1×". With no multiplier the words are today's `[holds]`.

**Its breakdown** ends, after what a share is, with "A vote that moves after it was paid is taken back, and paid again, at the multiplier it was first paid at." on every settlement with a multiplier, and on none without. It says so whatever the settlement's lines are.

**The summary's** heading of the reasons is "Why, in plain words · scored as a Heel · at 1.5×", and with no multiplier today's. With no class to name it is "Why, in plain words · at 1.5×". The summary has no readout.

**The web client.** `boot()` answers `auraMultiplier` from the payload's `auraMultiplier`, null where it is missing. A row of `log_page`'s `ledger` with a `multiplier` gives it to its settlement, and one with none, or null, makes a settlement with none. Anything but a number is read as none. The client's other read, of the view `my_ledger`, is unchanged until Task 6: it names its columns, and the view has no such column until PR 4.

Acceptance: `engine/ui/log/aura-multiplier-log.acceptance.test.tsx`, `web/src/data/aura-multiplier-payload.acceptance.test.tsx`

## Task 4. The database sets it, and the settlement uses it

Model: sonnet
PR: 4, after 1, 2, 3

**Files:** `supabase/migrations/0705_aura_multiplier.sql`; its SQL test; `supabase/functions/settle/core.ts`; `supabase/tests/e2e/0001-settlement.ts` and `0005-estimate.ts` (a window at another multiplier, whole); `supabase/tests/e2e/0003-export.ts` (a settlement with both columns); `supabase/tests/0005-default-deny.sql`.

- `settlements` gains `multiplier numeric` (what the window counted by; null: none) and `next_multiplier numeric` (what it set; null: none). Both are above 0. They are written with the row and never changed.
- `settlement_multiplier(at)` is the formula, granted to nobody. It multiplies before it divides (R × (posts + T) ÷ (reactions + R × T)), so that a half step is exact. It reads the totals' veils as `reaction_tallies_open` does, and reactions by their own time. A partial index on spun threads by time is added if its plan needs one.
- `multiplier_in_force(at)` is what a window opening at `at` counts by. `boot` runs as the caller, so `authenticated` may call it; the fact is public.
- `apply_settlement` takes `multiplier numeric default null` as its last argument (the function is dropped and made again, with its grants) and writes both columns. It works out `next_multiplier` at the window's end inside the same transaction.
- `settlement_input` and `estimate_input` send `multiplier` and `multipliers`.
- `my_ledger` gains `multiplier` as its last column, and every `log_page` on main hands it on in `ledger`. `boot` gains `auraMultiplier`.
- `runSettlement` passes the input's `multiplier` to `apply_settlement`, and leaves it out where the input has none.

Boundary: supabase/migrations/0688_aura_multiplier_setting.sql, supabase/migrations/0705_aura_multiplier.sql, supabase/tests/setup/fixtures.sql, supabase/functions/settle/core.ts, supabase/functions/_shared/rpc.ts, instances/divided-world/index.ts

Spec:

```sql
function settlement_multiplier(at timestamptz) returns numeric   -- null where the setting is missing
function multiplier_in_force(at timestamptz) returns numeric
function apply_settlement(window_start, window_end, entries, class_totals, paid, shares, crowd, tallied, multiplier numeric default null) returns jsonb
```

**`settlement_multiplier(at)`**, with the setting's `reactionsPerPost` R, `days`, `typicalPosts` T, `least` and `most`: R ÷ ((reactions + R × T) ÷ (posts + T)), to the nearest 0.05 (half up), then held between `least` and `most`.

- `posts` is the `post` and `spin` Acts by characters that are not staff, made at or after `at` less `days` days and before `at`. `reactions` is the reactions on them made before `at`.
- With Divided World's numbers: no posts gives 1. 30 posts and no reactions gives 3 (4 as worked out, held). 10 posts and no reactions gives 2. 10 posts with 40 reactions gives 1. 10 posts with 120 gives 0.5. 20 posts with 24 gives 1.9 (1.875 to the nearest step).
- Staff posts and the reactions on them, cards, a card's reactions, a post older than the days and a reaction on it, and a post or reaction made at `at` or later: none of them count.
- A post with a live totals veil counts neither as a post nor with its reactions. Once the veil's time has passed, or an admin has ended its card, it counts. Whether a veil is live is asked when the function runs, as `reaction_tallies_open` asks it.
- A post under any other card (shredded, covered, an author's veil) counts as it did.
- It does not differ with who left the reactions: ten by one player on ten posts and ten by ten players give the same.

**`multiplier_in_force(at)`** is the `next_multiplier` of the latest settlement that ended at or before `at`. Where there is none, or it set none, it is 1 with the setting and null without. A gap between seasons changes nothing.

**`apply_settlement`.**

- The settlement's row has `next_multiplier` = `settlement_multiplier(window_end)`, and `multiplier` as given (null where it is left out).
- A `multiplier` that is not the one in force at `window_start` (1 where none is) is refused, and nothing is written.
- A window already settled answers as it does today and changes neither column.
- With no setting, `next_multiplier` is null and the settlement is applied.
- With no `multiplier` given, everything else is as today `[holds]`.

**The inputs.** `settlement_input` has `multiplier`, the one in force at its start, and `multipliers`: `{from, to, multiplier}` for each settlement that ended by then with a `multiplier` that is neither null nor 1, oldest first, in whole epoch milliseconds. `estimate_input` has the same two for the open window. Where none is in force, `multiplier` is null or left out. Where there is nothing to list, `multipliers` is empty or left out. The times are rounded as `unsettled`'s are.

**The reads.** `my_ledger.multiplier` is the row's settlement's. `log_page(null)`'s ledger rows have it. `boot()` has `auraMultiplier`, the one in force for the open window (null where there is none), the same for every player. `anon`, `authenticated` and `service_role` cannot call `settlement_multiplier`. `authenticated` may call `multiplier_in_force`, and `anon` may not.

**Noted 2026-12-28, as PR 3 was built (#2781).** `boot()` also has `auraMultiplierUntil`: `next_settlement_at((select max(ends_at) from settlements))`, which is when the window
opened by the last settlement is due to close (null where `next_settlement_at` says null). `nextSettlementAt` cannot say it: from a settlement's due time until the run that applies it, it
already names the window after, beside the old window's figure. The builder's own SQL test holds it at a due and unapplied settlement: it is past, and `nextSettlementAt` is not.

**Noted 2026-12-28, the coordinating session's ruling as PR 4 was built (#2787).** A call that leaves `multiplier` out is refused (22023, nothing written) where the one in force at
`window_start` is neither null nor 1. This departs from "`multiplier` as given (null where it is left out)" and "With no `multiplier` given, everything else is as today" above, from
"Until the functions, an old `settle` sends none: that window is recorded as counted without one" at the top, and from the words "though 1 or any other is in force" of a comment in
`0705-aura-multiplier-applied.acceptance.sql`, whose cases all hold as they are.

- Those lines took it that a `settle` which sends none counts at 1. The one deployed when this was built does not: it has PR 2's rules and the setting, so it counts by the input's `multiplier` and never says so to
  `apply_settlement`. A second window it settled during the release would have been paid at, say, 2 and recorded as none, and its votes later taken back at 1.
- The first window after the migration has 1 in force, so the old function settles it as before. A later one waits for the new function, whose next run settles every missed window in order.

**`runSettlement`** sends `apply_settlement` the input's `multiplier`, and the entries it sends are at that multiplier. With none in the input, or null, it sends none or null.

Acceptance: `supabase/tests/0705-aura-multiplier.acceptance.sql`, `supabase/tests/0705-aura-multiplier-applied.acceptance.sql`, `supabase/functions/settle/settle-sends-multiplier.acceptance.test.ts`

## Task 5. The Strategy Guide

Model: inline
PR: 4, after 1, 2, 3

**Files:** `instances/divided-world/guide/strategy-guide.md`, at the end of "The settlement"; the builder's own test. The words are the owner's, of 2026-12-27, and are not changed:

> The settlement also sets an Aura multiplier for each received Reaction based on the last week of board activity. A light week will make each Reaction worth more, and a crowded week will make each one worth less. This applies to Aura both gained and lost. You can always find the current multiplier in your log.

"The last week" is `auraMultiplier.days` at 7. The builder's own test holds the two together, so that a change of the setting in the code finds the sentence.

Boundary: instances/divided-world/index.ts

Spec:

- The owner's paragraph above stands, word for word, between the headings "### The settlement" and "### Your log", as the last paragraph there.
- Divided World's `auraMultiplier.days` is 7.

Acceptance: `instances/divided-world/guide/aura-multiplier-paragraph.acceptance.test.ts`

## Task 6. The web asks the view for it

Model: inline
PR: 4, after 1, 2, 3

**Files:** `web/src/data/supabase.ts` (the columns `log()` selects from `my_ledger`); its test. It is here and not in Task 3 because a web build that names a column the database lacks has its read refused, and the web deploys daily. Within a release the migrations go first.

Boundary: web/src/data/supabase.ts, engine/ui/data/api.ts

Spec:

- `log()` names `multiplier` among the columns it selects from `my_ledger`, and each settlement of its answer has its rows' `multiplier`. A row with null makes a settlement with none.

Acceptance: `web/src/data/aura-multiplier-ledger.acceptance.test.tsx`

## Review focus

- **Votes an instance already holds.** Every settlement before this has no `multiplier`, so its votes move at 1. Look for a path where a vote with a `paid` row finds the window's multiplier instead of its own, or one with none finds an old one.
- **Rounding.** Multiplying after a round, or rounding a take-back alone, makes a hundredth from nothing. Look for any amount rounded before the one multiplication.
- **The Pound.** One vote can be read two ways at once: by the post's character, without what landed while it was away, and by the player of a card on it, whole. Each reading must find the multiplier it was itself paid at, with a character that changed hands and one that came back.
- **A late run.** Two missed windows settled together: the second counts by what the first has just set, from the first's own week. A run repeated after a crash changes neither.
- **The masks.** Nothing may say that a given vote was first paid at another time: no line, share, detail or estimate carries a vote's own multiplier.
- **A vote's first counted reaction, on a busy post.** It must be looked up, never found by a scan for each vote; `engine/rules/settle.scale.test.ts` holds the settlement's growth.
- **What compares amounts.** Duels, ranks, trophies, the season review and any alert that reads a ledger amount against a fixed number now see multiplied ones. Each should be meant to.
- **A busy instance.** The count's plan with a hundred thousand posts in the week, and whether `multipliers` stays small beside the rest of the input.
