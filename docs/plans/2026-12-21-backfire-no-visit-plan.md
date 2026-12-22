Record, written 2026-12-21.

# A backfire that opens no visit says so: plan

Carries out `docs/plans/2026-12-21-backfire-no-visit-design.md`, for issue #846. Three PRs from `main`, one task each.
The acceptance pack is `docs/plans/2026-12-21-backfire-no-visit-acceptance/`; each PR lays its own task's tests as its
first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-21-backfire-no-visit-acceptance --pr <n>`). PR 3 closes
#846.

Every task goes test first: the builder's own failing test, its red run, then the code. No deployed database, bucket or
connector is touched.

**No flag.** Each PR stands complete on its own. PR 1 makes the form true from an answer it already gets. PR 2 adds
columns no screen reads for its words, and it brings back the log's "Spin thread" button (design, section 5). PR 3 makes
the log true.

**Release order.** PR 3's web build selects a column PR 2's migration adds, and a release applies its migrations before
it publishes the web build, so the two may share a release. A web build from before PR 3 ignores the new keys. No
setting changes.

**Numbers.** The migration is `0506`. Main's newest is `0503_first_members.sql`, and open PR #1978 holds 0504 and 0505,
so PR 2's build starts after #1978 has merged. PRs 1 and 3 add no migration, and PR 1 may start at once. If main has
passed 0505 when PR 2's build begins, the build renumbers the migration above main's newest and lays its tests under the
new number by an amendment, and that PR waits on the owner.

**Renumbered, 2026-12-22.** #1978 is held, and it touches nothing Task 2 re-declares, so PR 2 no longer waits for it. The
migration is `0505`, above main's newest, `0504_list_faces.sql`; the paths below say so, and #1978 renumbers above it.

**The layers.** All engine, with the web client's read. **The masks.** One added value, `visit_opened`, read from a
public Act; nothing says why a visit did not open (design, section 4). **Ways out.** No state is added.

## Task 1. The report form says no visit opened

Model: sonnet
PR: 1

**Files:** `engine/ui/cards/Forms.tsx` (`ReportForm`: its `result` state keeps whether the answer named a visit),
`engine/ui/cards/forms.test.tsx`, `engine/ui/data/fake.ts` (`fileReport`), `engine/ui/data/fake.test.tsx`.

The fake opens no visit on any backfire today, so it has to follow `close_report` first. Otherwise the form's existing
backfire test, which expects a visit, would fail.

Boundary: engine/ui/cards/Forms.tsx, engine/ui/data/fake.ts

Spec:

- The fake's `fileReport(through, post, reason)`, judged `backfire`, starts a visit on the newest `post` or `spin` by
  `through`, in any thread, with one charge: `cause` `backfire`, `rule` `wasting the staff's time`, `ruleNumber` null,
  `band` `minor`. The answer's `visit` is that visit's id, and the verdict's payload names it as `visit_act`.
- It opens none, answers `visit: null` and writes no `visit_act`, in each of these cases:
  - `through` has no post or spin;
  - that post's author is hidden by a live author veil;
  - an ended visit of that post, whose outcome is not `reversed`, carried a `backfire` charge, and no visit of it is open.
- Where that post has an open visit, on any charge and whatever ended visits it has, the answer's `visit` is the open
  visit, the verdict names it, and no second visit is written. (`start_visit` also joins a new charge to that visit; the
  fake does not model a joined charge.) A hidden author still opens none.
- A backfire's `refund` is null in every case, and its price stays spent `[holds]`.
- The form's status after a backfire, for a mask named Pipewrench at a price of 0.25 Aura:

| answer's `visit` | the form says |
| --- | --- |
| an id | "Your report backfired: a visit is on its way to Pipewrench's latest post, for wasting the staff's time. Your 0.25 Aura is spent." `[holds]` |
| null | "Your report backfired, but no visit opened. Your 0.25 Aura is spent." |

- The Mod's line follows either sentence, quoted, as today. The form's words for `visit` and `dismissed` verdicts are
  unchanged `[holds]`.

Acceptance: `engine/ui/cards/report-backfire.acceptance.test.tsx`

## Task 2. The log's read carries whether a visit opened

Model: sonnet
PR: 2, after none

**Files:** `supabase/migrations/0505_report_visit_opened.sql` (new), `supabase/tests/0505-report-visit-opened.sql` (the
builder's tests), `supabase/tests/0124-log-page.sql` (it compares the page's reports and appeals with fixed column
lists), `supabase/tests/0305-veil-sweep.sql` and any other sweep that lists these columns.

`my_reports` is replaced in place from `0422_spin_answers.sql`, its new column last, so its grants stay. `log_page` is
copied whole from `0485_trade_reads.sql`, with only its `rp` and `ap` lists changed. The build first checks that no later
migration redefines either.

Boundary: supabase/migrations/0505_report_visit_opened.sql

Spec:

- `my_reports` gains a last column, `visit_opened boolean`. Its other columns, rows and grants are unchanged `[holds]`.

| the report | `visit_opened` |
| --- | --- |
| no verdict yet, or refunded with none | null |
| any verdict whose payload has the key `visit_act` | true |
| any verdict whose payload has no `visit_act` (a `dismissed` one included) | false |

- This holds for a verdict written before the migration, since the value is computed when read.
- `log_page(in_before)`'s `sources -> 'reports'` rows carry `visit_opened` and `verdict_act`, and its
  `sources -> 'appeals'` rows carry `ruling_act`, each equal to the view's value for that row, null included. Every other key of the page is
  unchanged `[holds]`.
- A player reads only their own characters' reports, and `anon` can read neither `my_reports` nor `log_page` `[holds]`.
- No key says why a visit did not open. `refund` is null for a backfire `[holds]`.

Acceptance: `supabase/tests/0505-report-visit-opened.acceptance.sql`, `supabase/tests/0505-report-visit-opened.holds.acceptance.sql`

## Task 3. The log says no visit opened

Model: sonnet
PR: 3, after 1, 2

**Files:** `engine/ui/data/api.ts` (`LogReport`), `engine/ui/data/fake.ts` (the log's `reports`), `engine/ui/log/lines.ts`
(the reports loop), `web/src/data/supabase.ts` (`reports:` in the log's mapping, and `readLogViews`' `my_reports`
select), and their tests (the `LogReport` literals in `engine/ui/log/lines.test.tsx` need the new field).

Boundary: engine/ui/log/lines.ts, engine/ui/data/api.ts, engine/ui/data/fake.ts, web/src/data/supabase.ts

Spec:

- `LogReport` gains `readonly visitOpened: boolean | null`: whether the verdict opened a visit, null until it is heard.
- The web client sets it from a row's `visit_opened`: `true` and `false` as they are, anything else (absent included)
  null. It does so for `logPage`, which reads `log_page`'s `sources`, and for `log`, which reads the view `my_reports`
  and names the column in its select.
- The fake's log sets it from the verdict's `visit_act`: true with one, false without, null with no verdict.
- The log's line for a report by Pipewrench, judged by The Clerk, whose 0.25 Aura price is among the wallet rows. The
  sentence after "The report is public." is:

| `verdict` | `refund` | `visitOpened` | the line says |
| --- | --- | --- | --- |
| `backfire` | null | false | "The Clerk judged it a backfire, but no visit opened. The 0.25 Aura was spent." |
| `backfire` | null | true or null | "The Clerk judged it a backfire: a visit went to Pipewrench's latest post. The 0.25 Aura was spent." `[holds]` |
| `visit` | null | false | "The Clerk judged it a visit, but no visit opened. The 0.25 Aura was spent." |
| `visit` | null | true or null | "The Clerk judged it and sent a visit." `[holds]` |
| `visit` | `veiled` or `visited` | false | as today: the reason, and that the Aura came back `[holds]` |
| `dismissed` | null | false | "The Clerk dismissed it. The 0.25 Aura was spent." `[holds]` |

- Where the price is not among the wallet rows, the "was spent" sentence is left out, as today.
- With no Mod's name, the line says "The Mod", as today.

Acceptance: `engine/ui/log/report-no-visit.acceptance.test.tsx`, `web/src/data/report-visit-opened.acceptance.test.tsx`

## Review focus

- `log_page` is copied whole. Diff the new text against 0485's: only the `rp` and `ap` lists may differ.
- The log now shows "Spin thread" on answered reports and appeals. Check it opens the spin form there.
- `log_page`'s plan memory against `supabase/tests/e2e/0028-cold-read-budget.ts`.
- No word, key or refusal added here says why a visit did not open.
- The fake now opens a visit on a backfire: check that no other test or story relied on it opening none.
