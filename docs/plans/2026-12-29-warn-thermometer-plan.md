Record, written 2026-12-29.

# The warn thermometer, drawn like the member bars: plan

Carries out `docs/plans/2026-12-29-warn-thermometer-design.md` (§N below). Two tasks, two PRs. The acceptance pack is
`docs/plans/2026-12-29-warn-thermometer-acceptance/`; each build lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-29-warn-thermometer-acceptance --pr <n>`).

Each task goes test first: the builder's own failing test, its red run, then the code. No deployed database is touched.
No setting changes shape. No flag: PR 1 shows a player nothing, and PR 2 is the whole change. **The layers, the ways
out and the masks:** the design's sections of those names. **The world:** the board.

## Task 1. The page knows when a full bar's ban ends

Model: sonnet
PR: 1

**Files:**

- `supabase/migrations/0850_bar_full_until.sql` (new; the next free number if main has taken it):
  - `bar_full_until(who uuid) returns timestamptz`: `banned_until`'s latest body with `and ban_from_bar(b.payload)`
    added, and the same volatility, `security definer`, `search_path`, `plan_cache_mode` and `jit` settings. Revoked
    from public and anon, granted to authenticated and service_role, as `banned_until` is: `thread_page` runs as its
    reader.
  - `thread_page`, copied whole from its latest definition on main (taken from a replayed database), with one change:
    each head's `character` object gains
    `'bar_full_until', case when c.banned_until is not null then bar_full_until(c.id) end` beside `'banned_until'`.
- `engine/ui/data/api.ts`, `Character`: `readonly barFullUntil?: string`, absent while no ban from a full bar runs. Its
  comment says that a ban a card laid leaves it absent.
- `web/src/data/supabase.ts`, `toCharacter`: reads `bar_full_until` as it reads `banned_until` (a string, and still
  ahead).
- `engine/ui/data/fake.ts`: `barFullUntilOf`, as `bannedUntilOf` with only the bans `banFromBar` answers for (the two
  share one walk); `publicCharacter` carries it.

Boundary: supabase/migrations/0850_bar_full_until.sql, engine/ui/data/fake.ts, engine/ui/data/api.ts, web/src/data/supabase.ts

Spec:

In the database:

1. `bar_full_until(character)` is null for a character with no ban.
2. After `infract` fills the bar (it answers a `ban`), it is that ban's end, equal to `banned_until(character)`.
3. After `play_ban` alone, it is null while `banned_until` is not.
4. With both kinds running, `banned_until` is the later end and `bar_full_until` is the bar's ban's end, whichever of
   the two ends later.
5. After `unban` lifts the bar's ban, after an appeal's ruling ends it, or once its end has passed, it is null.
6. `thread_page(thread, …)`, read by a signed-in player: the head of a character banned from the bar has
   `character.bar_full_until` equal to its `banned_until`; the head of one banned by a play, and of one not banned, has
   the key with null.
7. anon may not execute `bar_full_until`; authenticated may.

In the fake (`createFake`), read through `threadPage`'s people:

8. A character banned with `seed.ban(character, until, { infraction })` has `barFullUntil` equal to its `bannedUntil`.
9. A character with no ban has no `barFullUntil`. `[holds]`
10. Once the clock passes the ban's end, neither is there.
11. A character banned by a settled duel has `bannedUntil` and no `barFullUntil`. `[holds]`

In the backend (`web/src/data/supabase.ts`), a thread page read from a stubbed answer of `thread_page`:

12. A person whose character has `bar_full_until` still ahead has `barFullUntil`, the same text.
13. With `bar_full_until` past, null or not in the answer (an older database), it has no `barFullUntil`. `[holds]`

Acceptance: `supabase/tests/0850-bar-full-until.acceptance.sql`, `engine/ui/data/bar-full.acceptance.test.tsx`,
`web/src/data/bar-full-read.acceptance.test.tsx`

## Task 2. The thermometer in three styles, and the burst

Model: sonnet
PR: 2

**Files:**

- `engine/ui/postbit/art/` (new): the nine files of `docs/research/2026-12-29-warn-thermometer/art/`, copied
  unchanged. Any license list or check that asks about new art in `engine/` is met with the engine's own terms.
- `engine/ui/postbit/WarnMeter.tsx`: `WarnMeter({ points, size, full })`. The root stays
  `span.kb-postbit-warn[role=img]` with the words as its name and as its visible text: `Warnings: <points>/<size>`, or
  `Warnings: full` where `full`. Under the words, in place of the SVG, one empty `span.kb-postbit-thermo`, `aria-hidden`,
  with the inline property `--kb-warn-share` (points over size, held to 0 to 1, and 0 where the size is not above 0),
  or `data-kb-burst` and no share where `full`. The component never reads the bar style. Its head comment is rewritten.
- `engine/ui/postbit/postbit.css`, the thermometer's rules: 144 by 26, `max-width: 100%`, the empty picture as its
  background from the left, and `::before` the full picture, as tall, its width `24px + 115px * share` in gel and flat
  and `40px + 100px * share` in pixel, rounded to 2px there (`round()`, over the plain `calc` for a browser without
  it). `data-kb-burst`: the burst picture and no `::before`; 144 by 36 in pixel, which is `image-rendering: pixelated`.
  The style comes from `:root[data-kb-bars]` as the group bar's does, gel where there is no mark. Under
  `prefers-contrast: more`, gel takes the flat pictures.
- `engine/ui/postbit/Postbit.tsx`: with `c.barFullUntil` still ahead (`useAhead`) and no points, the meter is drawn
  `full`; with points above 0, as today; else none. Neither for a staff character or the stand-in, as today. BANNED
  reads `useAhead(c.bannedUntil)` too, so the word and the burst go together when the ban ends on an open page.
- `engine/ui/tokens.css`: the three `--kb-warn-*` tokens go.
- `engine/ui/postbit/Postbit.stories.tsx`: `FullBar` becomes the burst (`barFullUntil` and `bannedUntil`, no points);
  each of `BarsGel`, `BarsFlat` and `BarsPixel` also shows 2 and 9 points and the burst.
- `engine/ui/postbit/Postbit.test.tsx`: the tests of the 84 by 16 SVG are rewritten to the new drawing and listed in
  the PR.

The builder's own tests cover the stylesheet: each style names its own three pictures and its own reach, every picture
named exists, and more contrast takes the flat ones.

Boundary: engine/ui/postbit/Postbit.tsx, engine/ui/postbit/WarnMeter.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts

Spec: `<Postbit>` in the test world, whose warn bar is 10. "The meter" is the element with role `img` whose name starts
with "Warnings". "The thermometer" is `.kb-postbit-thermo` in it.

1. 6 points: the meter is named "Warnings: 6/10" and shows those words. The thermometer has `--kb-warn-share` 0.6, no
   `data-kb-burst`, and is hidden from a screen reader.
2. The share is the points over the size: 1 is 0.1, 9 is 0.9. Past the size it is 1. `WarnMeter` with a size of 0 has 0.
3. `barFullUntil` and `bannedUntil` ahead, no points: the meter is named "Warnings: full" and shows those words, and
   the thermometer has `data-kb-burst` and no `--kb-warn-share`. BANNED is there. The same with `warnPoints` 0.
4. `bannedUntil` ahead and no `barFullUntil`, no points: no meter. BANNED is there. `[holds]`
5. `bannedUntil` ahead and no `barFullUntil`, 4 points: "Warnings: 4/10", no `data-kb-burst`. `[holds]`
6. `barFullUntil` ahead and 2 points: "Warnings: 2/10", no `data-kb-burst`. `[holds]`
7. `barFullUntil` in the past, no points: no meter. `[holds]`
8. A page left open: when the clock passes `barFullUntil` and `bannedUntil`, the meter and BANNED both go, with no
   new read.
9. A staff character, and the stand-in (office `anonymous`), with `barFullUntil` ahead: no meter. `[holds]`
10. No points and no ban: no meter. `[holds]`

Acceptance: `engine/ui/postbit/WarnMeter.acceptance.test.tsx`

The owner also looks at it: the stories `BarsGel`, `BarsFlat` and `BarsPixel`, and a warned post in each theme, against
`docs/research/2026-12-29-warn-thermometer/01-styles.png`. The PR carries those shots.

## Review focus

- `thread_page` is copied whole from main's latest: a later migration's change to it dropped in the copy.
- `bar_full_until` asked for each head of a long thread, and whether the `case` keeps it to banned characters.
- An unban or an appeal that ends the bar's ban while a card's ban still runs: BANNED stays and the burst goes.
- A pixel fill on a bar whose size is not 10, where a point is not a whole number of art pixels.
- The postbit's column at 144px on a phone and in the stacked band, now that the thermometer is as wide as the bar.
