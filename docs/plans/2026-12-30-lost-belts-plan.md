Record, written 2026-12-30.

# A lost belt looks lost: plan

Carries out `docs/plans/2026-12-30-lost-belts-design.md` (§N below), for #2926. Two tasks, one PR, no flag. The PR says
`Closes #2926`. The acceptance pack is `docs/plans/2026-12-30-lost-belts-acceptance/`; the build lays it as its first
commit (`node tools/acceptance.mjs lay docs/plans/2026-12-30-lost-belts-acceptance`).

Each task goes test first: the builder's own failing test, its red run, then the code. No deployed database is touched.
No setting changes shape. **The layers, the ways out and the masks:** §6. **The world:** the board, and one line of the
wardrobe on the glass.

A belt's **reign end** is the instant of the next standing award of the same belt, by (`at`, `id`); null where there is
none, or where the trophy is no belt.

## Task 1. An award says when its reign ended, and a lost belt is on no shelf

Model: sonnet

**Files:**

- `supabase/migrations/0900_past_reigns.sql` (new; the next free number if main has taken it):
  - `reign_end(a trophy_awards) returns timestamptz`: the reign end, by the probe `belt_lineage` makes for its `ended`.
    Written with the settings `trophy_item` has (`stable security definer`, `search_path`, `plan_cache_mode`, `jit`).
    Revoked from public, anon and authenticated, as `trophy_item` is.
  - `trophy_item`, copied whole from `0492_sprite_trophies.sql`: calls `reign_end` once; gains `'ended'`; `held` is null
    for no belt, else whether `ended` is null; `line` is the award's own, else the kind's while `ended` is null; `shown`
    is false where `ended` is not null. It is only ever given a standing award, and its comment says so.
  - `trophy_shelf`, copied whole from `0466_screen_helpers_keep_plans.sql`: neither branch keeps an award with a reign
    end.
  - `show_trophies`, copied whole from `0206_trophies.sql`: after the "taken back" refusal, refuses an award with a reign
    end, `a belt is shown only while it is held` (hint and errcode as its neighbors).
  - Before copying, each function's latest definition is read from a replayed database, so no later change is dropped.
    Grants are as they were.
- `engine/ui/data/api.ts`, `TrophyItem`: `readonly ended: string | null`, with a comment; `line`'s and `shown`'s comments
  say what a past reign does.
- `web/src/data/supabase.ts`, `toTrophyItem`: `ended: str(t['ended'])`.
- `engine/ui/data/fake.ts`: one `reignEnd(a)` that `heldNow` and `beltLineage` both read; `trophiesOf`, `shelf` and
  `showTrophies` as the database. `beltHolder` (`engine/rules/cosmetics.ts`) goes with its tests if nothing else uses it.
- The existing tests that name a whole `TrophyItem` gain `ended`. In the database `held` is null for a trophy that is no
  belt; the page's `ShownTrophy` says false, as today.

Boundary: supabase/migrations/0900_past_reigns.sql, engine/ui/data/fake.ts, engine/ui/data/api.ts, web/src/data/supabase.ts

Spec:

In the database. A and B are characters; the belt kind has the line "One at a time."

1. Belt to A: A's award in `trophies_of(A)` has the key `ended`, null, with `held` true.
2. Then belt to B: A's award has `ended` equal to the `at` of B's award and to `ended` of A's reign in `belt_lineage`,
   and `held` false. B's has `ended` null.
3. A trophy that is no belt has the key `ended`, null, and `held` null, also after another character is given it.
4. Awards A, B, A in turn: A's first award ends at B's `at`, and A's second has no end.
5. A given the belt while A holds it: the first award ends as the second begins.
6. After an admin takes B's award back: with no later award, A's `ended` is null and `held` true; with a later award to
   C, A's `ended` is C's `at`.
7. Two awards of a belt at one instant: the one with the lower id ends at that instant, and the other is held.
8. `line`: A's lost award given with its own words keeps them; one given with none has null. While held, one given with
   none has the kind's line.
9. A had the held belt in its saved choice (`show_trophies` takes a held belt `[holds]`), with a pet after it. After the
   belt passes to B, `profile_projection(A)`'s `trophies` is the pet alone, and `shown` in `trophies_of(A)` is false for
   the belt and true for the pet. After B's award is taken back, the belt is in A's `trophies` again, `held` true, and
   its `shown` is true.
10. `show_trophies` with a lost belt is refused with `a belt is shown only while it is held`, and the saved choice is as
    it was. An award both of a lost belt and taken back is refused with `that trophy has been taken back` `[holds]`.
11. A lineage longer than a page: with 30 reigns, the oldest award still has its `ended`.
12. No player may execute `reign_end` (anon, authenticated).

In the fake (`createFake`, or `buildWorld` of the test world): 1, 2, 4, 6, 8, 9 (through `characters([A])[0].trophies`
and `trophies(A)`) and 10, with the same words. `ended` is an ISO text, and null for a trophy that is no belt.

In the backend (`web/src/data/supabase.ts`), `trophies` read from a stubbed `trophies_of`:

13. `ended` is passed on as the same text; null, or absent (an older database), is null.

Acceptance: `supabase/tests/0900-past-reigns.acceptance.sql`, `supabase/tests/0900-past-reigns.holds.acceptance.sql`,
`engine/ui/data/past-reigns.acceptance.test.tsx`, `web/src/data/past-reigns-read.acceptance.test.tsx`

## Task 2. The case, the postbit and the wardrobe

Model: sonnet

**Files:**

- `engine/ui/postbit/dates.ts`: `daySpan(from, to, nowMs)`, beside `shortDate` and using `sameYear`.
- `engine/ui/profile/TrophyCase.tsx`: a row whose award has `ended` is marked `data-kb-past` on its `tr` and says
  `· champion {daySpan(at, ended, api.now())}` after the award's own words. The head comment says so.
- `engine/ui/profile/profile.css`: `.kb-trophies tr[data-kb-past] img.kb-trophy { opacity: 0.45; filter: grayscale(1); }`.
  `img`, because a belt with no art is a `span` of words, which stay at full strength.
- `engine/ui/postbit/Trophy.tsx`, `postbitTrophies`: a belt is kept only while held, and never uses a place.
- `engine/ui/wardrobe/Wardrobe.tsx`: no belt is among `choices` or put into `chosen`, held or lost; the note's new words
  (§3). The head comment says so.
- `engine/ui/profile/TrophyCase.board.stories.tsx`: a story of a case with a held belt, a past reign and a past reign
  given with its own words. The board the cosmetics comparison measures is left as it is.
- `engine/ui/wardrobe/Wardrobe.test.tsx`: the assertion of the old note takes the new one.
- `engine/ui/postbit/Postbit.test.tsx`: the test named "a belt no longer held is only a trophy" is renamed to what it
  checks.

The builder's own tests cover the stylesheet's rule, and that a belt with no art is not faded.

Boundary: engine/ui/postbit/dates.ts, engine/ui/postbit/Trophy.tsx, engine/ui/profile/TrophyCase.tsx, engine/ui/wardrobe/Wardrobe.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts

Spec:

`daySpan(from: string, to: string, nowMs: number): string`, in the reader's zone (the tests use noon UTC):

| from | to | now | result |
|---|---|---|---|
| 2026-10-18 | 2026-10-24 | 2026-12 | `Oct 18 – Oct 24` |
| 2026-10-18 | 2026-10-18, two hours later | 2026-12 | `Oct 18` |
| 2026-10-18 | 2026-10-18, two hours later | 2027-02 | `Oct 18, 2026` |
| 2026-10-18 | 2026-10-24 | 2027-02 | `Oct 18 – Oct 24, 2026` |
| 2026-12-28 | 2027-01-03 | 2027-02 | `Dec 28, 2026 – Jan 3` |
| 2026-12-28 | 2027-01-03 | 2028-02 | `Dec 28, 2026 – Jan 3, 2027` |
| 2026-10-18 | 2027-10-18 | 2027-12 | `Oct 18, 2026 – Oct 18` |
| either unreadable | | | the empty text |

The dash is an en dash with a space on each side. For a reader in New York, from 02:00 UTC on 2026-10-18 to that noon is
`Oct 17 – Oct 18`.

`<TrophyCase>` over the fake, its clock in the year of the awards. A row is found by its `.kb-trophy-name` and its place.

1. A past reign's row says `champion Oct 18 – Oct 24`, not "champion since", not the kind's line, and its
   `td.kb-trophy-shown` is empty. Its `tr` has `data-kb-past`. Its picture still has the belt's name.
2. Given with its own words, it shows them in “ ” before the dates.
3. The held belt's row says `champion since Nov 2` with the kind's line, is marked "On posts", and has no
   `data-kb-past`. `[holds]`
4. A trophy that is no belt has no "champion" and no `data-kb-past`. `[holds]`
5. A character with two past reigns and one now has three rows, newest first, each with its own dates.
6. The lineage under the case reads as before: `Oct 18 – Oct 24`, and `Nov 2 – now`. `[holds]`

`postbitTrophies(list, shownMost)`:

7. A belt not held is left out, and uses no place: a lost belt first, then three trophies, with a most of 3, gives the
   three.
8. A held belt is kept beside three trophies and uses no place. `[holds]`

The wardrobe screen over the fake, in the group "Shown on posts":

9. A lost belt is no checkbox; the character's other trophies are.
10. A belt chosen while it was held, then lost: with it and two other trophies saved, the page says `2 of 3 checked`,
    and a third trophy can be checked and saved. The save sends no belt.
11. The note reads `2 of 3 checked. A belt shows on its own while it is held, and is not a choice.`
12. A held belt is no checkbox and is named on "Always shown". `[holds]`

Acceptance: `engine/ui/postbit/day-span.acceptance.test.ts`, `engine/ui/postbit/lost-belt.acceptance.test.tsx`,
`engine/ui/profile/past-reigns-case.acceptance.test.tsx`, `engine/ui/wardrobe/lost-belt-choices.acceptance.test.tsx`

The PR carries a shot of the new story in light and dark. The owner approved this look from the mockup, so the PR does
not wait on it.

## Review focus

- The three functions are copied whole: a change a later migration made to one of them, dropped in the copy.
- `reign_end` is called for each of a character's belt awards on every head of a thread page: its cost for a character
  with hundreds of reigns, and whether its plan is the index probe on a table of many awards.
- The cold-read budgets (`supabase/tests/e2e/0028-cold-read-budget.ts`), now that the shelf calls one more function.
- A save made as the belt passes: it can commit a choice of a belt just lost, which the shelf then leaves out.
- `trophies_shown` rows of lost belts already saved in an instance, which the migration leaves as they are.
- An export with such a row imports again.
