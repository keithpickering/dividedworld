Record, written 2026-12-23.

# The Pound's two waits: plan

Carries out `docs/plans/2026-12-23-pound-waits-design.md`. Its pack is `docs/plans/2026-12-23-pound-waits-acceptance/`.

Three tasks. The first is a PR of its own. The other two are built inside two PRs of the Pound's plan
(`docs/plans/2026-12-21-the-pound-plan.md`), so that its screens are built once with the waits in them.

| This plan's PR | What | Built |
|---|---|---|
| 1 | The settings and the waits in SQL | On its own, after the Pound's PR 8 is on main and before its PR 9 begins |
| 2 | The data layer and the fake | In the same pull request as the Pound's PR 12 |
| 3 | The glass | In the same pull request as the Pound's PR 13 |

A build of the Pound's PR 12 or 13 lays both packs in its first commit:
`node tools/acceptance.mjs lay docs/plans/2026-12-21-the-pound-acceptance --pr 12` and then
`node tools/acceptance.mjs lay docs/plans/2026-12-23-pound-waits-acceptance --pr 2`; for PR 13, `--pr 13` and `--pr 3`.
Tasks 2 and 3 here lay tests and no stub, so the two never patch one file.

**Dark.** The flag is the Pound's own, `the-pound`, which its plan lights and lifts; this plan adds none. No grant, policy
or schedule is added. Two views that players already read gain a field each way: `my_characters` two columns that are null
until a character has been in the Pound, and `screen_settings` the lengths.

**The masks.** A wait is told only to the character's own player: in a refusal that comes after `reclaim` and `give_up`
have refused everyone else in today's words, and in `my_characters`. No function that takes a character and answers a wait
is granted to anybody: Postgres checks a function named in a view against the reader, so the view writes the two reads
itself, as `presence_listed` does.

**Ways out.** Design, section 6.

**The laid tests of the Pound** run with no `poundWaits`, and pass unchanged. No amendment is needed.

**Every task** goes test first, as the Pound's plan says. No deployed database, bucket or connector is touched.

## Task 1. The settings, and the waits in SQL

Model: sonnet
PR: 1

**Files:** `engine/rules/types.ts` (`Settings.poundWaits`, a `PoundWaits` interface), `engine/rules/instance.ts`
(`poundWaitsRule` beside `poundRule`, `SETTING_FIELDS`, `SETTINGS`, `OPTIONAL_SETTINGS`), `engine/rules/instance.test.ts`
where it lists the optional settings, `instances/divided-world/settings.ts` (`poundWaits`: `takeBack` 3 days, `giveUp` 7
days), `supabase/migrations/0550_pound_waits.sql`, its SQL test.

The migration, numbered above main's newest when built (the number is confirmed with the coordinating session), changes
these, each copied whole from its newest definition on main:

- `settings_held`: the `poundWaits` branch, beside `pound`'s.
- `screen_settings`: the key `poundWaits`.
- `reclaim` (PR 8's text): the refusal inside the take-back wait. It is asked once the locks are held and the caller's
  open stay is found, before the file and the roster are read.
- `give_up` (0540): the refusal inside the give-up wait. It is asked after the locks and after `played_by`.
- `played_by` (0540): its words for a waiting character inside the take-back wait. The wait is read only where it is about
  to raise.
- `my_characters`: two columns at its end. `my_characters_page` hands on the view's whole row; its plan is checked to do
  so, and the function is made again only if it does not.

The two moments are `pound_stays.at` of the open stay, and `pound_leaves.at` of the character's latest stay where `how` is
`reclaim` or `adoption`. The functions compare with `clock_timestamp()`. `span_interval` of a missing setting is null, and
a null wait is none.

`close_file`, `write_letter`, `refund_stale_files`, `retire_character` and `restore_character` are not changed.

A time in a refusal is said as `not_banned` (0104) says one: `YYYY-MM-DD HH24:MI` in UTC, rounded up to the minute, then
" UTC". It is `<time>` below.

The builder's own tests also cover: two sessions racing a `give_up` against a `reclaim` with both waits set, and a
`reclaim` against the first letter at the moment the wait ends; and `tools/check-owner-reads.mjs`'s lists still holding.

Boundary: engine/rules/instance.ts, engine/rules/test-instance.ts, instances/divided-world/index.ts, supabase/migrations/0550_pound_waits.sql, supabase/tests/setup/fixtures.sql

Spec:

```ts
interface Settings { /* as today, and: */ readonly poundWaits?: PoundWaits }
/** How long the Pound holds a character, and how long after it comes out before it can go in again. A wait left out is none. */
interface PoundWaits { readonly takeBack?: Span; readonly giveUp?: Span }
```

**The setting.**

- `instanceProblems(testInstance)` lists no problem, and the test instance has no `poundWaits` `[holds]`.
- `poundWaits` may be left out `[holds]`. It may be `{}`, or hold either wait or both.
- A wait is `{ unit, count }` with a unit of `hour`, `day` or `week` and a whole count of at least 1. The most is 1000 hours
  (every span's own limit), 60 days or 8 weeks, so no wait is over 60 days.
- Anything else is a problem naming `poundWaits`: a group that is no object, a field that is neither wait, a unit of
  `minute` or `month`, a count of 0, a fraction or a string, or a count over its unit's most.
- The database refuses and accepts the same values in the settings row `poundWaits` (its trigger, `settings_held`).
- Divided World's instance has `poundWaits` of `{ takeBack: { unit: 'day', count: 3 }, giveUp: { unit: 'day', count: 7 } }`,
  and `instanceProblems` lists nothing for it. Its playtest instance keeps the same two.
- `screen_settings.settings` holds `poundWaits` as its row does, and has no such key with no row.

**No waits.** With no `poundWaits` row, or a wait left out of it, `reclaim`, `give_up` and `played_by` answer as they do
without this task, and the two columns are null.

**The take-back wait**, with `takeBack` set. It ends at the open stay's `at` plus the span.

- Before it ends, `reclaim` by the player who gave the character up is refused with "you can take that character back from
  <time>, unless somebody adopts it first", with or without a file open on it, and whether or not the roster is full.
  Nothing is written: no Act, no leave, no waiting reclaim.
- From the moment it ends, `reclaim` answers as it does with no waits: it lands at once with no unruled file, and answers
  `{"waits": true, …}` with one, opened before or after the wait ended.
- Any other account's `reclaim` is refused with "that character is not yours to take back", before and after.
- A post, a card, a reaction or a Turn through the character is refused to its player with "that character is in the Pound;
  you can take it back from <time>, unless somebody adopts it first" before the wait ends, and with "that character is in
  the Pound; you can take it back from My characters" after. Another account is told "you do not play that character".
- During the wait a letter opens a file, the player who gave the character up may write one, and `close_file` places the
  character or answers `nobody` as it does with no waits. After a `nobody` inside the wait, `reclaim` is still refused
  until the wait ends.
- A reclaim that waits on a file lands at its close though `takeBack` was made longer since. Until then the longer wait
  reads as any other does: `reclaim` asked again is refused with its time, `take_back_opens_at` holds it, and the reclaim
  already waiting stands.

**The give-up wait**, with `giveUp` set. It ends at the `at` of the latest stay's leave plus the span, where that leave's
`how` is `reclaim` or `adoption`.

- Before it ends, `give_up` by the character's player is refused with "that character came out of the Pound too recently;
  you can give it up from <time>", and nothing is written. From the moment it ends, `give_up` is taken.
- It follows a reclaim that landed at once, one that landed when a file closed, and an adoption, whether the writer chosen
  is another player or the one who gave the character up.
- It holds that character alone: the player's others are given up as usual.
- A character that has never been in the Pound has none, on the day it debuts too.
- Another account's `give_up` is refused with "you do not play that character", before and after.

**An admin.** `retire_character` on a character inside either wait is taken. After `restore_character`, a character whose
stay ended as `retired` is its player's to play and to give up at once. One retired while it was out of the Pound has the
give-up wait of its latest stay as before.

**The refusals** of both waits have the hint `kayfabb.refusal`, as every refusal a player is shown has.

**`my_characters`** has `take_back_opens_at` and `give_up_opens_at`, each the exact time its wait ends while that is
ahead, else null. The first is never set on a character that is not waiting, nor the second on one that is.
`my_characters_page()` answers both on each of its `characters`. No other account reads them.

Acceptance: `engine/rules/pound-waits.acceptance.test.ts`, `instances/divided-world/pound-waits-instance.acceptance.test.ts`, `supabase/tests/0550-pound-waits-setting.acceptance.sql`, `supabase/tests/0550-pound-waits.acceptance.sql`

## Task 2. The data layer and the fake

Model: sonnet
PR: 2

Built in the pull request of the Pound's PR 12, with its Task 12.

**Files:** `engine/ui/data/api.ts` (`MyCharacter`, `ScreenSettings`), `engine/ui/data/fake.ts`,
`web/src/data/supabase.ts` (`toMyCharacter`, the setting), `engine/ui/guide/markdown.ts` (`poundWaits` among the settings
a path may go into, each of its two a span).

Boundary: engine/ui/data/fake.ts, engine/ui/guide/markdown.ts, engine/rules/test-instance.ts

Spec:

```ts
interface MyCharacter { /* as the Pound's Task 12, and: */
  /** While it waits in the Pound and can't be taken back yet: when it can. */
  readonly takeBackOpensAt?: string;
  /** While it can't be given up yet: when it can. */
  readonly giveUpOpensAt?: string;
}
interface ScreenSettings { /* as today, and: */ readonly poundWaits?: PoundWaits }
```

The fake keeps Task 1's rules on its own clock, by the `poundWaits` of its instance's settings, with the refusals' words
from Task 1 and `<time>` as `refusalTime` says it, rounded up to the minute. A card, a reaction and a Turn go through
the same check as a post there; the tests hold the post.

- With no `poundWaits`, giving up, taking back at once and giving up again are all taken, and neither field is ever there.
- With `takeBack` of 3 days: after `giveUp`, the character's `takeBackOpensAt` is 3 days on. `reclaim` is refused until
  then, in Task 1's words, with or without a letter in. At exactly that time it is taken, the field is gone, and with a
  file open it answers `waits: true`.
- A post through the character is refused with Task 1's words for before and for after the wait's end.
- With `giveUp` of 7 days: after a `reclaim` the character's `giveUpOpensAt` is 7 days on, and `giveUp` is refused until
  then and taken at that time. The same follows `closeFile(character, 'placed', writer)`, on the writer's character, and
  `closeFile(character, 'nobody')` that lands a waiting reclaim.
- Another account's `reclaim` is refused with "that character is not yours to take back", and the Pound page is the same
  for every account and has no key it did not have.
- `settings()` answers the instance's `poundWaits`.
- `settingText('poundWaits.takeBack', settings)`, from `engine/ui/guide/markdown.ts`, with 3 days is "three days", and
  `poundWaits.giveUp` with 7 is "seven days".

Acceptance: `engine/ui/data/pound-waits-fake.acceptance.test.ts`

## Task 3. The glass: the dialog, the panel and the letter

Model: sonnet
PR: 3

Built in the pull request of the Pound's PR 13, with its Task 13.

**Files:** `engine/ui/characters/GiveUpDialog.tsx`, `engine/ui/characters/Characters.tsx`, `engine/ui/pound/Letter.tsx`,
their stories.

The two disabled buttons are drawn as the Turn's is while its cooldown runs (`turnCell`): the date on the button, how far
off it is in its description, the line under it. Each opens by itself when its time comes on a page left open, as a ban
ends there (`useAhead`); the builder's own test holds it. Lengths are said by `spanWords` of
`engine/ui/characters/format.ts`, dates by `shortDate`, times by `dayAndTime`. With no `poundWaits` every word is the
Pound's Task 13's.

Boundary: engine/ui/loaded.tsx, engine/ui/pound/Letter.tsx, engine/ui/data/fake.ts, engine/rules/test-instance.ts, engine/ui/a11y.ts, engine/ui/test-world.tsx

Spec:

`<LoadedCharacters />` on a fake whose instance sets `takeBack` to 3 days and `giveUp` to 7:

- The dialog "Give up {name}?" says "Its slot frees now.", "Another player can adopt it, with a class of their own
  choosing.", "You can't take it back for 3 days." and "After that you can, unless somebody has adopted it.", and not "You
  can take it back while nobody has a letter in for it."
- Inside the take-back wait the panel says "In the Pound since", has a disabled button whose text begins "Take it back ·
  opens", and says "You can take {name} back from" with the date and time, then "unless somebody adopts it first." This is
  the same with a file open.
- Once the wait has ended the button is "Take it back", or with a file open "Take it back if nobody is chosen", and is
  enabled. The panel says "Once it's back, you can't give it up again for 7 days."
- Inside the give-up wait the panel has a disabled button whose text begins "Give up · opens", and says "{name} came out of
  the Pound less than 7 days ago. You can give it up from" with the date and time. Its other controls are a live
  character's. Another character of the player's beside it has an enabled "Give up…".
- With `takeBack` alone set, the panel does not say "Once it's back". With `giveUp` alone set, the dialog has the Pound's
  own sentence, "You can take it back while nobody has a letter in for it."
- The dialog and each panel pass axe.

`<Letter character={id} onClose={fn} />` says "If you're chosen, you can't give it up for 7 days." with `giveUp` set, and
nothing of it with none.

Acceptance: `engine/ui/characters/pound-waits.acceptance.test.tsx`, and by eye, with the Pound's Task 13: the dialog, a waiting character's panel before and after its wait ends, a returned character's panel, and the letter form

## Review focus

- **The functions copied.** `reclaim` is PR 8's and `my_characters`, `settings_held` and `screen_settings` move often. One
  copied from an older text undoes another plan's work.
- **What a stranger can compare.** The words, the code and the time of a stranger's `reclaim` and `give_up`, on a character
  inside its wait, past it, and never in the Pound.
- **`played_by` is on every write.** The wait must cost nothing for a character that is not waiting.
- **A leave and a stay in one instant.** `pound_leaves.at` and the next `pound_stays.at` are both the clock's; the latest
  stay must be the right one.
- **A wait read against a retune**: `poundWaits` removed, shortened or lengthened while characters wait, and a page open.
- **Letters without end.** With the staff run ruling `nobody` each day and a friend writing each time, one reclaim after
  the wait must land at the next close.
