Record, written 2026-12-24.

# An apology nobody judged is handed back: plan

Carries out `docs/plans/2026-12-24-apology-return-design.md` (#2616; the PR says `Closes #2616`). Its pack is
`docs/plans/2026-12-24-apology-return-acceptance/`. One PR, no flag.

**The migration's number.** The pack says 0580. When 0580 is not above main's newest at the build, or another open PR holds
it, the build takes the next free number above and renames the two SQL tests with an amendment that changes only the number.

**Every task** goes test first with its red run shown. No deployed database, bucket or connector is touched.

## Task 1. The setting, the return and the tick

Model: sonnet

**Files:** `engine/rules/types.ts` (`ApologySettings.apologyStaleHours`, optional), `engine/rules/instance.ts`
(`apologyRule`, and `SETTING_FIELDS.apology`, so the functions' settings loader keeps the field and doesn't drop it as unknown), `engine/rules/instance.test.ts`,
`instances/divided-world/settings.ts` (48, and the comment above it) and its `settings.test.ts`,
`supabase/migrations/0580_apology_return.sql`, `supabase/tests/0079-settings-held.sql` (poisons and goods),
`supabase/tests/0127-bars-apologies.sql` (its two cases of a second ruling).

The migration replaces these, each copied whole from its newest definition on main (checked against a replayed database),
with only this changed:

- `setting_apology` (0130): the optional field and its bound. `settings_held` calls it and is not replaced.
- `apology_setting` (0130): 48 for `apologyStaleHours` where the row lacks it.
- `pending_apologies` (0130): leaves out an apology written `apologyStaleHours` or more ago.
- `rule_apology`: a settled row answers `{apology, state, ruling_act, already: true}` with what stands. On `returned` it
  writes the alert, `write_alert(character, 'ruling', 'apologyReturned', apology_act)`, where the move is still in
  `open_moves` and not past `move_expires_at`, `characters.owner` is `holder_at(character, created_at)`, `retired_at` is
  null and the character is not `waiting()`.
- `system_tick`: step 10, after the ban entries, whatever the switch says. It takes the `pending` rows written
  `apologyStaleHours` or more ago, oldest first, at most `cap`, `for update skip locked`, and none once the budget is
  spent. Each goes through `rule_apology(id, 'returned', '')` in a block of its own, whose failure is counted in `failed`
  and warned about. The answer gains `apologiesReturned`.

The builder's own tests also cover: one row whose return raises, with the rest of the pass still returned; and the plan of
the tick's read, which uses the partial index `apologies_one_pending` and never walks settled apologies.

Boundary: engine/rules/instance.ts, engine/rules/test-instance.ts, instances/divided-world/index.ts, supabase/migrations/0580_apology_return.sql, supabase/tests/setup/fixtures.sql

Spec:

```ts
interface ApologySettings { /* as today, and: */ readonly apologyStaleHours?: number }
```

**The setting.**

- `apologyStaleHours` may be left out of `apology` `[holds]`. `instanceProblems` takes a whole number from 1 to 720.
- 0, 721, 1.5, `"48"` and `null` are each a problem naming `apology` and `apologyStaleHours`.
- The database takes and refuses the same values in the settings row `apology` (its trigger raises 23514).
- Divided World's instance has `apologyStaleHours` of 48, and `instanceProblems` lists nothing for it.

**The return, by `system_tick()`.** An apology is written by `apologize(move, character, title, body)`. Its age is
`apologies.created_at` against `now()`.

- With no `apologyStaleHours` in the row, an apology 47 hours old stays `pending` through a tick, and one 48 hours old is
  `returned` by it. With the setting at 2, the line is at 2 hours.
- It is the same with `systemEnabled` false.
- The tick's answer counts the ones it returned in `apologiesReturned`, 0 when there are none.
- A return writes no Act. The apology's Act and thread are as they were, `ruling_act` stays null, and the move stays in
  force: the character is still `barred`.
- After it, `apologize` by the same character to the same move is taken at once and makes a new `pending` row, which the
  next tick leaves alone.
- An `accepted` or `rejected` apology of any age is never touched.

**The alert.** One row in `alerts`: the account that plays the character, kind `ruling`, sub `apologyReturned`, `act` the
apology's Act, `character` the character.

- It is written when the tick returns an apology, and when `rule_apology(id, 'returned', '')` does, once each. A second
  tick writes no other.
- None is written when the move has ended or is past its expiry, when the character is retired, when it waits in the Pound,
  or when another account plays it than when the apology was written. The row is `returned` in each case all the same.
- `accepted` and `rejected` write none of this sub.

**The judge's list.** `pending_apologies()` holds an apology younger than the line and leaves out one at or past it.

**A second ruling.** `rule_apology` on a row that is not `pending` raises nothing and changes nothing: no state, no post, no
alert. It answers `already` true and `state` as the row has it. The first ruling's answer has no `already`. An apology id
that does not exist, and a verdict outside the three on any row, still raise. A ruling with no words raises only on a `pending`
row.

**Races.** `system_tick()` and `rule_apology(id, 'accepted', 'Fine.')` at once on one apology past the line: neither
raises, and what is left is either `returned` with one alert and no ruling post, or `accepted` with one ruling post and no
such alert.

Acceptance: `engine/rules/apology-return.acceptance.test.ts`, `instances/divided-world/apology-return-instance.acceptance.test.ts`, `supabase/tests/0580-apology-return.acceptance.sql`, `supabase/tests/0580-apology-return-races.acceptance.sql`

## Task 2. The judge's run goes on

Model: inline

**Files:** `supabase/functions/staff/apology.ts` (`runApologies`), `supabase/functions/staff/apology.test.ts`.

`runApologies` reads what `rule_apology` answers. Where `already` is true, its record's `status` is the answer's `state` and
its `why` says the apology was already settled. This holds on the run's own returns too (a failed judgment, a judge not on
the roster). The builder's own tests cover those, and a settled row that stands `accepted`.

Boundary: supabase/functions/staff/apology.ts, supabase/functions/_shared/rpc.ts, supabase/functions/_shared/instance.ts, instances/divided-world/system/fixtures/index.ts

Spec:

- `runApologies(db, models, instance)` with two apologies pending, where `rule_apology` answers the first with
  `{ apology, state: 'returned', ruling_act: null, already: true }` and the second with its verdict: both are judged, the
  outcome's `status` is `ok`, the first record's `status` is `returned` with a `why`, and the second's is its verdict.
- Where nothing was already settled, each record's `status` is its verdict, with no `why` `[holds]`.
- Any database error from `rule_apology` is still thrown `[holds]`.

Acceptance: `supabase/functions/staff/apology-return-judge.acceptance.test.ts`

## Task 3. The alert's words

Model: inline

**Files:** `engine/rules/alerts.ts` (`RULING_SUBS`), its `alerts.test.ts`, `engine/ui/alerts/words.ts` (`rulingWords`),
`engine/ui/alerts/words.test.tsx`, `engine/ui/alerts/Alerts.board.stories.tsx` (one more row beside the appeal's).

Boundary: engine/rules/alerts.ts, engine/ui/alerts/words.ts, engine/ui/data/api.ts

Spec:

- `RULING_SUBS` holds `apologyReturned`.
- `wordsFor` a `ruling` alert with that sub, for a character named Pipewrench whose apology is post 1 of a thread titled
  "Sorry": the line is "Pipewrench's apology was not heard", the detail is "You can write another. In Sorry.", and the one
  way is "Go to the post", to that post.
- With no name the line is "Your apology was not heard". With no title the detail is "You can write another."
- With the Act not loaded the way is the thread's, as other alerts have it.

Acceptance: `engine/ui/alerts/apology-returned.acceptance.test.tsx`

## Review focus

- **The functions copied.** `system_tick` is long and moves often. A copy from an older text undoes another plan's work.
- **The tick's budget.** Step 10 is last. Whether earlier steps that spend the budget every tick could keep it from ever
  running, which is the fault this fixes.
- **What the tick holds.** By step 10 it may hold rows from earlier steps. Nothing it takes there may wait on a judge, a
  give-up or an apology being written.
- **The first tick after the release** returns every apology already past 48 hours, up to `cap` a tick, each with its alert.
- **A stale page.** A tab loaded before the release shows the new sub in the generic words, "A ruling landed on …".
