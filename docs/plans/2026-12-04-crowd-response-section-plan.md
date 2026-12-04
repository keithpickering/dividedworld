Record, written 2026-12-04.

# The staff recap, step 3: the Crowd Response section on a staff profile: plan

Carries out section 9 of `docs/plans/2026-12-04-staff-recap-design.md` (cited as §N). One PR from `main`, after step 1
(`docs/plans/2026-12-04-staff-recap-plan.md`) has merged; it does not wait on step 2. It is Task 7 of #1282's plan,
read against step 1's table. The mockup is `docs/research/2026-11-26-crowd-response/crowd-response.html` (and `.png`).

Every task goes test first: write the failing test, record its red run, then the code. During a task run only the
changed code's tests (`npx vitest run <file>` for screens, `npm run test:sql -- NNNN` for SQL). Run `npm run
typecheck` and `npm run build` once after the last task, with the tail in the PR. No deployed database, bucket or
connector is touched.

**The world.** The board, in its house style: Verdana and Courier, black and white, no color. The section is a plain
record, like the moderation log beside it.

**The masks** (§10). `staff_days_crowd` reads `staff_days` alone and answers the same rows to every caller: the counts,
the outcome, the stance, `about` and the reason. It never answers the weight, the entry, the loose ends or the answer
to the Boss's word. The counts are sums of reactions by kind on a staff character's public Acts, which each Act's own
tallies already show.

**States.** None is added. **Scale.** Seven rows by `(staff, meeting)` on a profile view, whatever the instance's size.

**The layers.** The section and its read are the engine's. Divided World holds the stance labels; the quadrant labels
it already has (`instances/divided-world/ui/quadrant-labels.ts`). No setting changes shape.

**Copy** (`specs/player-copy.md`). The section's words are a record's: "Crowd Response", the quadrant labels, "Quiet
day", "No new stance", "No crowd response yet.", and the note "The counts and stances are a plain record. The quoted
words are <name> speaking, in character, and may bluff." They say what the record is and leave what a stance does for
the player to find.

## Task 1. The read

Model: sonnet

**Files:** a new migration; `supabase/tests/NNNN-crowd-section.sql`.

- **`staff_days_crowd(of_staff text)`**, a definer granted to `authenticated`: the persona's last seven `staff_days`
  rows, newest first, each `{slot, counts: {excitedPositive, excitedNegative, calmPositive, boredNegative}, outcome,
  stance, about: {act, thread, seq} | null, reason}`. `about` is resolved through `acts_public`, null where the Act is
  no longer public. Refused for `anon`, as the staff profile's other reads are (copy the grants of the read the staff
  profile's moderation log uses, from its newest definition).

**Tests first** (red before the migration): as an authenticated player it returns seven of eight rows and no `weight`,
`entry`, `loose` or `word_*` key; an anonymous caller is refused; two different players get the same rows; an `about`
whose Act was hidden since reads null.

## Task 2. The section

Model: sonnet

**Files:** `engine/ui/data/api.ts` (`KayfaApi`, a `CrowdDay` screen type), `web/src/data/supabase.ts` (the adapter
beside `staffProfile`), `engine/ui/data/fake.ts` (store, seed and api, beside `staffProfile`), `web/src/demo.ts` (a
week for the demo's staff), `engine/ui/types.ts` (`InstanceUi` gains `stanceLabels: Readonly<Record<Stance, string>>`),
`engine/ui/test-world.tsx` and every other `InstanceUi` (`npm run typecheck` names them), a new
`engine/ui/profile/CrowdResponse.tsx` with `crowd.css`, `engine/ui/profile/Staff.tsx` (the section between the card
and `<ModerationLog>`), `engine/ui/profile/Staff.board.stories.tsx`, `engine/ui/profile/Staff.test.tsx`; for Divided
World, `instances/divided-world/ui/index.ts` and a new `instances/divided-world/ui/stance-labels.ts` (`listen:
'Listening'`, `doubleDown: 'Doubling down'`, `shrug: 'Shrugging'`), beside `quadrant-labels.ts`.

- The section as §9 and the mockup draw it: one table under a bar headed "Crowd Response", the compass an inline SVG
  with `role="img"` and a label saying the gist in words, the counts a real table with a caption, the stance, the
  history table, the note. Only the board's tokens (`--kb-*`), no color; light and dark from the tokens. On a phone
  (`data-kb-layout='phone'`) the compass stacks over the tables at full width. A persona with no rows shows "No crowd
  response yet." The stance's `about` links to its post as the moderation log links its Acts (`threadHref`, `pageOf`).
- The compass's points come from `dot` (`engine/system/recap.ts`; import the pure function, or move it to a module the
  UI may import if `tools/check-engine-boundary.mjs` or the UI's own import rule refuses the path, and say which in the
  PR). A `quiet` or `failed` day draws no dot and the path skips it; the six older dots fade from about 0.2 to 0.8
  opacity, oldest faintest.
- The forum's accessibility standards hold (CLAUDE.md, "An accessible path costs what the obstacle costs": this is the
  forum, not an obstacle): the chart's facts are all in the tables, the link has a visible focus, and nothing is
  conveyed by position alone.

**Tests first** (`Staff.test.tsx`, against the fake): the section shows the stance label from `stanceLabels`, the
reason in quotes, the about link and seven history rows; a quiet day's row says "Quiet day" and a failed one "No new
stance"; the SVG has an accessible name and the counts table has a caption; a persona with no rows says so; a player's
profile has no such section. A story beside the staff profile's.

## Review focus

- The section's figures on a phone and in dark mode, against the board look's screenshots and the mockup.
- The reason is a persona's in-character words on a screen that is otherwise a plain record: the note under it must
  say so, and nothing in the section speaks as the glass (CLAUDE.md, "The fiction may lie; the log never does").
- `staff_days_crowd` answers no column beyond the ones named, for every caller.
- In a very quiet stretch a day's sum of reactions can be read as one reaction; that is what each Act's own tallies
  already show, and is accepted as #1282 accepted it.
