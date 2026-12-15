Record, written 2026-12-15.

# Divided World's reaction grid, and retiring a used reaction kind: plan

Carries out `docs/plans/2026-12-15-reaction-grid-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-15-reaction-grid-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-15-reaction-grid-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the code it changes: `node --experimental-strip-types --test <file>` for node tests, `npx vitest run <file>`
for the screens, and `node tools/test-sql.mjs` for Task 2's SQL. Run `npm run typecheck` and `npm run build` once
after the last task, and put the tail of each in the PR. The migration is tested against Postgres on localhost. No
deployed database, bucket or connector is touched, and applying the migration to an instance stays the owner's
go-ahead.

**Release order.** It is one release.
- A release applies migrations before it deploys functions and writes the seed after them
  (`docs/plans/2026-11-27-release-order-design.md`).
- Task 2's migration adds a column with a default. Its `seed_instance` reads `retired` as false when a payload leaves
  it out, so the release before this one still seeds correctly against it.
- No settings row changes shape.
- One short window remains. From the functions' deploy until the seed runs, the new code offers `red-flag` before
  `reaction_kinds` holds it, so a press of 🚩 in that window is refused with "there is no reaction". That harms no
  player, and the seed closes it about a minute later. The review focus names it.

**The layers.**
- Tasks 1 to 4 are engine code, under `engine/`, `supabase/`, `tools/rehearse/` and `e2e/`. Task 5 is Divided World's
  content under `instances/divided-world/`.
- The engine reads the `retired` flag and never a kind's key.

**The masks.** A refusal of a retired kind reads only the kind. A retired chip's count is the public tally it already
was. Nothing new is computed from who reacted or who owns a character.

**Ways out.** No state is added that a player, a character or a post can be put in. A post holding a retired kind is
read, and reacted to with every offered kind, as before.

## Task 1. A kind can be retired: the flag, the offered list, the checks and the refusal

Model: sonnet

**Files:**
- `engine/rules/types.ts`: `ReactionKind` gains `readonly retired?: true`, with a doc comment: a retired kind is no
  longer offered, and the Acts that hold it keep it.
- `engine/rules/instance.ts`:
  - a new exported `offeredReactions(instance: Pick<Instance, 'reactions'>): readonly ReactionKind[]`;
  - `instanceProblems` checks `retired`;
  - the earn check reads `retired`. It is the `e.kind === 'earn'` branch, whose `reactionKeys` it is given.
- `engine/rules/actions.ts`: `ACTIONS.react` refuses a retired kind.
- The tests beside each: `engine/rules/instance.test.ts`, `engine/rules/actions.test.ts`, and a case in
  `engine/rules/settle.test.ts`.

What each piece does:
- `offeredReactions` returns the kinds whose `retired` is not `true`, in list order.
- `instanceProblems`:
  - For each kind whose `retired` is present and is not `true`, it pushes
    `reaction "<key>" has retired <JSON.stringify(value)>; retired is true or left out`.
  - A retired kind is still checked like any other: its key and emoji are unique across the whole list, its quadrant
    is one of the four, and its key is not a local key.
- The earn check: an earn naming a retired kind's key pushes
  `${who} has an earn naming the reaction "<key>", which is retired`. The list of keys an earn may name stays every
  kind, so the existing "which the instance does not have" line is unchanged.
- `ACTIONS.react`: a `kind` naming a retired instance kind throws `new Refused('kind', \`the reaction
  ${JSON.stringify(kind)} is retired\`)`. A local `x-` key is untouched.
- `settle.ts` is unchanged, because it already reads every kind. The builder's `settle.test.ts` case shows a reaction
  of a retired kind still scoring in its quadrant.

Boundary: engine/rules/instance.ts, engine/rules/actions.ts, engine/rules/types.ts

Spec: `I` is a valid `Instance` from the repository's own test instances, with its `reactions` replaced by
`[A, B, R]`:
- `A = { key: 'up', emoji: '⬆️', quadrant: 'excitedPositive' }`
- `B = { key: 'boo', emoji: '👻', quadrant: 'excitedNegative' }`
- `R = { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative', retired: true }`

A request is `{ action: 'react', act: <uuid>, character: <uuid>, kind }`, with well-formed UUIDs.

| case | expected |
| --- | --- |
| `offeredReactions(I)` | `[A, B]`, in that order, with `A` and `B` the same objects |
| `offeredReactions({ reactions: [R] })` | `[]` |
| `offeredReactions({ reactions: [A, B] })` `[holds]` | `[A, B]` |
| `instanceProblems(I)` `[holds]` | holds no line that mentions `old-hat` |
| `instanceProblems` with `R`'s `retired` as `'yes'` | holds `reaction "old-hat" has retired "yes"; retired is true or left out` |
| `instanceProblems` with `R`'s `retired` as `false` | holds `reaction "old-hat" has retired false; retired is true or left out` |
| `instanceProblems` with `R`'s emoji `'⬆️'` (A's) `[holds]` | holds `reaction emoji "⬆️" is used twice` |
| `decide({ …, kind: 'old-hat' }, I)` | `{ ok: false, field: 'kind', why: 'the reaction "old-hat" is retired' }` |
| `decide({ …, kind: 'up' }, I)` `[holds]` | `ok: true`, `rpc: 'react'`, `args.reaction` is `'up'` |
| `decide({ …, kind: 'x-1f600' }, I)` `[holds]` | `ok: true` (a local key is the database's to judge) |

Acceptance: `engine/rules/reactions-retired.acceptance.test.ts`

## Task 2. The database holds a retired kind, refuses it everywhere, and the seed sends the flag

Model: sonnet

**Files:**
- A new `supabase/migrations/0489_retired_reactions.sql`. If main has gained an 0489 by the time of the build,
  renumber it above main's newest.
- `supabase/functions/_shared/seed.ts` (`instanceSeed`) and `supabase/functions/_shared/seed.test.ts`.
- The SQL suite's case for the builder, beside `supabase/tests/0093-seed-reaction-kinds.sql`.

The migration's header names each part, as the copied migrations do:
1. `alter table reaction_kinds add column retired boolean not null default false;`
2. `seed_instance`, copied whole from `0483_trading_post.sql`. Only its reaction block changes:
   - The insert writes `retired` from `coalesce((e ->> 'retired')::boolean, false)`.
   - The on-conflict update sets `retired = excluded.retired` beside the emoji and the quadrant it already updates.
   - The refusal of a dropped kind that is in use keeps its SQLSTATE and its list of kinds, and its words end
     `; a used kind is never removed: mark it retired instead` in place of `(#216)`.
3. `react`, copied whole from its newest definition (`0395_polls.sql`). After its "there is no reaction" check, it
   refuses a retired kind:
   `raise exception 'the reaction "%" is retired', reaction using hint = 'kayfabb.refusal', errcode = '22023';`
4. `reaction_kind_known`, copied from `0359_post_reactions.sql`. Before it accepts an instance kind, it refuses one
   whose `retired` is true: `raise exception 'the reaction "%" is retired', new.kind using errcode = '22023';`
   - The triggers on `reactions` and `reaction_tallies` already call it, and are unchanged.
   - A local `x-` kind is unaffected.
   - The grants are as the copied definitions state them.

`instanceSeed`: each reaction is `{ key, emoji, quadrant }`, plus `retired: true` when the kind has it. The field is
left out otherwise, so a payload for an instance with nothing retired is byte-for-byte what it was.

Check `tools/import-instance.mjs`'s own kind check (the `reaction_kind_known` rule restated for a replica's write). A
retired kind is one of the instance's kinds, so it is accepted, and the builder's test shows an export holding a
retired kind and its reactions imports again. `reaction_kinds` is exported with every column, so `retired`
round-trips. The test shows that too.

Boundary: supabase/functions/_shared/seed.ts, instances/divided-world/index.ts

Spec:

The SQL: one file, one case, through `seed_instance`, `react` and plain inserts, and never reading the new column. Use the pattern of `supabase/tests/0093-seed-reaction-kinds.sql`: a savepoint, `pg_temp.payload`,
`pg_temp.kind`, and the `tests.*` fixtures for accounts, characters, a thread, posts and `tests.become`.
- Seed a list in which `meh` (`😑`, `boredNegative`) is offered. As one player, react to another's post with `meh`. It
  goes through, and the post's `reaction_tallies` row for `meh` is 1.
- Seed the same list with `meh` carrying `"retired": true`. The seed returns without error, and the tally row for
  `meh` is still 1.
- As a third player, `react` with `meh` on the same post. It is refused, and the message is
  `the reaction "meh" is retired`.
- As the service role or the superuser, `insert into reaction_tallies (act, kind, count)` for `meh` on a different
  post. It raises an error whose message contains `is retired`.
- An insert into `reactions` naming `meh` raises the same.
- Seed a list that leaves `meh` out entirely. It raises an error whose message contains `mark it retired instead`.
- Seed the list again with `meh` and no `retired`. The third player's `react` with `meh` now goes through.

The seed: `instanceSeed({ ...instance, reactions: [A, R] }, { version: 1, sections: [] }).reactions`, with
`instance` Divided World's (`instances/divided-world/index.ts`) and `A` and `R` as in Task 1, is
`[{ key: 'up', emoji: '⬆️', quadrant: 'excitedPositive' }, { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative',
retired: true }]`. The first entry has no `retired` key (`'retired' in entry` is false).

Acceptance: `supabase/tests/0489-retired-reactions.acceptance.sql`, `supabase/functions/_shared/seed.retired.acceptance.test.ts`

## Task 3. The screens offer only offered kinds, draw a retired chip, and lay the picker out 4×4

Model: sonnet

**Files:**
- `engine/ui/reactions/Picker.tsx`:
  - `KIND_COLUMNS.popover` becomes 2.
  - `kindsOf` lists `offeredReactions(instance)` in place of `instance.reactions`.
  - The header comment describes the 4×4 on every screen and the outer corners.
- `engine/ui/reactions/Reactions.tsx`, `chipOf`:
  - A known kind with `retired` is `open: false`.
  - The closed chip's visually hidden words gain `, retired` at their end: `Old hat, 2, retired`; with the reader's
    own, `Old hat, 2, including yours, retired`; with the totals hidden, `Old hat, yours, retired`.
  - The `Chip` type gains `retired: boolean`, so the words come from it and not from a second lookup.
- `engine/ui/guide/markers.tsx` (`ReactionGrid`): offered kinds only.
- `engine/ui/board/move-world.ts` (`kindIn`): offered kinds only.
- `tools/rehearse/run.ts`: `reactions: offeredReactions(instance)`.
- `engine/ui/tips/problems.ts` (`frontDoorProblems`): a front-door post whose `reactions` names a retired kind pushes
  `front door post ${i} has a reaction "${key}", which is retired`.
- The tests beside each: `Reactions.test.tsx`, `Picker` cases in it or their own file, `problems.test.ts`, and a
  `fake.ts` case showing `react` with a retired kind refused with Task 1's words. The fake reads requests through
  `decide`, so that one needs no code.

`MoveNotice.tsx`, `kick-me`, the hype forecast, `diary-reads.ts` and `pool-read.ts` keep reading every kind. Each
draws or counts reactions that already exist.

Boundary: engine/ui/reactions/Picker.tsx, engine/ui/reactions/Reactions.tsx, engine/ui/guide/markers.tsx, engine/ui/test-world.tsx, engine/ui/data/fake.ts, engine/rules/instance.ts

Spec: `I` is `testInstance` (`engine/ui/test-world.tsx`) with `{ key: 'old-hat', emoji: '🎩', quadrant:
'boredNegative', retired: true }` added to its `reactions`. Each screen case is built with `buildWorld(undefined, I)`
and `renderIn(fake, …, { instance: I })`, on a post another character wrote that the reader can react to.

| case | expected |
| --- | --- |
| `KIND_COLUMNS` | `{ popover: 2, sheet: 2 }` |
| `cells([4, 4, 4, 4], 2)` `[holds]` | quadrant 0: (0,0) (0,1) (1,0) (1,1); quadrant 1: (0,2) (0,3) (1,2) (1,3); quadrant 2: (2,0) (2,1) (3,0) (3,1); quadrant 3: (2,2) (2,3) (3,2) (3,3), each as `{ row, col }` |
| `cells([5, 4, 4, 4], 2)` `[holds]` | quadrant 0's fifth is (2,0), and quadrant 2's first is (3,0) |
| the post's tally holds `old-hat: 2`; the row | the text `Old hat, 2, retired` is in the row; no button's accessible name starts with `Old hat` |
| the post's tally holds `old-hat: 2` and `fire: 1`; the row `[holds]` | a button named starting `Fire, 1` is in the row |
| the picker opened from the row's React button | no button's accessible name starts with `Old hat`; a button named `Fire, Hype` (or as the instance labels the quadrant) is there for each of the four offered kinds |
| `<ReactionGrid />` | no element with the accessible name `Old hat`; one with `Fire` |

Acceptance: `engine/ui/reactions/retired.acceptance.test.tsx`

## Task 4. The popover pushes each quadrant's kinds to its outer side, and the React board lists the departure

Model: sonnet

**Files:**
- `engine/ui/reactions/reactions.css`:
  - The popover's `.kb-picker-kinds` lays out `var(--kb-picker-columns, 2)` columns of 52px.
  - The kinds of the two left quadrants (`excitedNegative`, `boredNegative`) sit at their quadrant's left, and those
    of the two right quadrants (`excitedPositive`, `calmPositive`) at its right (`justify-content: start` / `end` on
    the kinds grid).
  - Each quadrant's label keeps its corner.
  - The popover's 540px width, the rows' one height and the cross are unchanged.
  - The sheet already lays out two columns, and its kinds take the same outer sides.
- `engine/ui/reactions/Picker.board.stories.tsx` and `Reactions.stories.tsx`: the stories open the 4×4 in the popover
  and on the sheet.
- `e2e/boards/03-react.ts`:
  - The board's 8×2 is listed as a departure by decision, under "Where the build differs by a decision", naming this
    design.
  - `KINDS` maps the board's sixteen buttons to the build's by quadrant, and drops the kinds the build no longer has.
  - The kinds' places are compared as the departure allows: by quadrant group, not by slot.
  - The rest of the comparison is unchanged: the dialog, its name, its heading and count, the four groups, the hint,
    the axis words and Groan's label.

Acceptance: by eye: the owner opens the picker's board stories in the popover and on the sheet, and checks that the grid is 4×4, that 🤬, 🔥, 🥱 and 🫡 stand in the outer corners, that the middle is open around the cross, and that a kind a card added sits on a third row of its quadrant.

## Task 5. Divided World's sixteen, in reading order, with 🦗 retired

Model: haiku

**Files:**
- `instances/divided-world/reactions.ts`:
  - The list below, in this order.
  - The header comment points at this design for the grid, and says each quadrant is listed in reading order, left
    to right and then down, so that its strongest kind stands in the grid's outer corner.
- `instances/divided-world/reactions.test.ts`: its table becomes the list below, and its count of four per quadrant
  reads `offeredReactions`.

```ts
export const reactions: readonly ReactionKind[] = Object.freeze([
  { key: 'laughing', emoji: '😂', quadrant: 'excitedPositive' },
  { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
  { key: 'hundred-points', emoji: '💯', quadrant: 'excitedPositive' },
  { key: 'heart', emoji: '❤️', quadrant: 'excitedPositive' },
  { key: 'cursing', emoji: '🤬', quadrant: 'excitedNegative' },
  { key: 'tomato', emoji: '🍅', quadrant: 'excitedNegative' },
  { key: 'vomiting', emoji: '🤮', quadrant: 'excitedNegative' },
  { key: 'red-flag', emoji: '🚩', quadrant: 'excitedNegative' },
  { key: 'thumbs-up', emoji: '👍', quadrant: 'calmPositive' },
  { key: 'folded-hands', emoji: '🙏', quadrant: 'calmPositive' },
  { key: 'light-bulb', emoji: '💡', quadrant: 'calmPositive' },
  { key: 'salute', emoji: '🫡', quadrant: 'calmPositive' },
  { key: 'facepalm', emoji: '🤦', quadrant: 'boredNegative' },
  { key: 'thumbs-down', emoji: '👎', quadrant: 'boredNegative' },
  { key: 'yawn', emoji: '🥱', quadrant: 'boredNegative' },
  { key: 'eye-roll', emoji: '🙄', quadrant: 'boredNegative' },
  { key: 'crickets', emoji: '🦗', quadrant: 'boredNegative', retired: true },
]);
```

`❤️` is `❤️`, as it is today. `instanceProblems` and `instanceUiProblems` stay empty for Divided World: the
front door's `thumbs-down` tally is an offered kind. No copy changes:
- The Strategy Guide's grid draws itself from the offered kinds.
- The polite-shrugs hint still names "a thumbs up, a thank-you".
- `ontopic.ts`'s line about a thumbs-down reads the same whichever quadrant 👎 is in.

Boundary: instances/divided-world/reactions.ts, engine/rules/instance.ts

Spec: the seventeen rows, in order, as `[key, emoji, quadrant, retired]`: `laughing 😂 excitedPositive`, `fire 🔥
excitedPositive`, `hundred-points 💯 excitedPositive`, `heart ❤️ excitedPositive`, `cursing 🤬 excitedNegative`,
`tomato 🍅 excitedNegative`, `vomiting 🤮 excitedNegative`, `red-flag 🚩 excitedNegative`, `thumbs-up 👍 calmPositive`,
`folded-hands 🙏 calmPositive`, `light-bulb 💡 calmPositive`, `salute 🫡 calmPositive`, `facepalm 🤦 boredNegative`,
`thumbs-down 👎 boredNegative`, `yawn 🥱 boredNegative`, `eye-roll 🙄 boredNegative`, each with `retired` false, then
`crickets 🦗 boredNegative` with `retired` true. `❤️` is `\u2764\uFE0F`.

| case | expected |
| --- | --- |
| `reactions` as `[key, emoji, quadrant, retired === true]` rows | exactly the seventeen listed under Files, in that order |
| `offeredReactions({ reactions })`, kinds per quadrant `[holds]` | four in each of the four quadrants |
| `offeredReactions({ reactions })`, keys of `boredNegative` | `['facepalm', 'thumbs-down', 'yawn', 'eye-roll']` |
| `offeredReactions({ reactions })`, keys of `excitedNegative` | `['cursing', 'tomato', 'vomiting', 'red-flag']` |
| `reactions.some((r) => r.key === 'crickets' && r.retired === true)` | true |

Acceptance: `instances/divided-world/reaction-grid.acceptance.test.ts`

## Review focus

- **Acts an instance already holds.** A deployed instance's 🦗 reactions keep their tallies and chips, and its 👎
  reactions in the open window settle as Groan (design section 4). Check that nothing still reads 👎 as Heat:
  - a stored quadrant on a play's own data, such as a card's earn or a Kick Me boo list;
  - a test fixture standing in for Divided World.
- **Every path that adds a reaction.** The trigger is the one gate for The System's reactions, card plays, polls,
  drives and face-down moves. Confirm that each inserts into `reaction_tallies` through `insert … on conflict`, which
  fires the before-insert trigger even when the row exists. Confirm also that none raises a tally by a plain `update`,
  which would pass a retired kind.
- **The import.** A replica's write skips the trigger. Check that `tools/import-instance.mjs`'s own kind check accepts
  a retired kind, and that the export carries `reaction_kinds.retired`.
- **The release window** in which the code offers `red-flag` before the seed writes it (plan header). Check that the
  refusal in that window is a plain refusal, not an error report.
- **Readers of the list that should offer and do not.** Any reader of `instance.reactions` this plan leaves on every
  kind that in fact offers a kind to a player or to a model would offer 🦗 again. Grep for `instance.reactions` and
  `.reactions.map` once more against main.
- **A local kind with a retired emoji.** A card such as Overreaction can add 🦗 to one post as `x-1f997`. That is a
  local kind and is not refused. Confirm it is drawn as the card's, not as the retired instance kind.
