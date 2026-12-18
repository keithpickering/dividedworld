Record, written 2026-12-18.

# The move band's titles: plan

Carries out `docs/plans/2026-12-18-move-band-titles-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-18-move-band-titles-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-move-band-titles-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code (`npx vitest run <file>`, `node --test <file>`). Run `npm run typecheck` and `npm run build`
once after the last task, with the tail in the PR. No database is touched.

**One amendment to the move band's pack, and so the PR waits on the owner.** The move band's laid
`engine/ui/thread/MoveFace.acceptance.test.tsx` asserts that the headline says the card's label, which this design
changes on purpose. Task 2 writes `docs/plans/2026-12-17-move-band-acceptance/amendments/02-MoveFace.acceptance.test.tsx`
(the laid file with only the changes Task 2 names) and its README line, and lists it in the PR. Under CLAUDE.md's
Merging, a PR that adds an amendment waits on the owner.

**What the test-writer found the Spec left open, and how the plan settles it.** `MoveFace` draws `card.title` as
given, with no fallback to the label, and `--kb-event-word` keeps today's floor of 1 (`Math.max(1, ...)`); `moveTitle`
matches a kind exactly, as `moveLabel` does, with no trimming or case folding; the strips' tags ("Move ended", "Move
kept") are unchanged. None of these is a choice for a player; the pack tests none of them, and the builder's own tests
may.

**Release order.** No setting, seed, SQL or payload changes. One release.

**The layers.** Both tasks are engine. The titles are the engine's words in its catalog; no instance is named and no
interface is added.

**The masks.** Nothing new is read, sent or timed.

**Ways out.** No state is added.

**The PR shows** pictures of the band at 1440px and 390px, in force and ended, for `moveThread`, `renameBoard` and
`awardTrophy`, from the board stories (`engine/ui/thread/MoveBand.board.stories.tsx`) or by hand.

## Task 1. A title for each move kind

Model: inline

**Files:**
- `engine/system/moves.ts`: `MoveKind` gains `readonly title: string` beside `label`, its doc comment saying it is the
  band's headline, the thing and what was done to it, with no role (the titles design); each catalog entry gains its
  title from the Spec's table.
- `engine/ui/board/move-words.ts`: `moveTitle(kind)` beside `moveLabel`, its doc comment naming the band as its one
  reader.
- The builder's own tests: `engine/system/moves.test.ts` (every catalog kind has a title held to the Spec's
  invariants) and `engine/ui/board/move-words.test.ts`.

Boundary: `engine/system/moves.ts`, `engine/ui/board/move-words.ts`

Spec:
- `moveKind(key)!.title` for each catalog kind, and `moveTitle(key)`, are:

  | key | title |
  | --- | --- |
  | `renameBoard` | `Board renamed` |
  | `nameSuccessor` | `Successor named` |
  | `setRule` | `Rule set` |
  | `conferGroup` | `Member moved` |
  | `pullSlot` | `Card pulled` |
  | `repriceSlot` | `Slot repriced` |
  | `flashSale` | `Flash sale` |
  | `createBoard` | `Board created` |
  | `moveThread` | `Thread moved` |
  | `mergeBoard` | `Board merged` |
  | `awardTrophy` | `Trophy awarded` |

- `moveTitle(kind: string): string`: the catalog's title for a kind it holds; `Move made` for a kind it lacks
  (`'noSuchMoveKind'`, `''`).
- Invariants, for every kind the catalog holds (`MOVE_KINDS`, as `moves.ts` exports its list): the title is a
  non-empty string of at most three words split on spaces and at most 20 characters, holds no `{` or `}`, starts with
  a capital letter, and has no word after the first starting with a capital.
- Unchanged `[holds]`: `moveKind(key)!.label` and `moveLabel(key, role)` for every kind (`moveLabel('renameBoard',
  'The Boss')` is `The Boss renamed this board`; `moveLabel('moveThread', 'The Boss')` is `Moved a thread`).

Acceptance: `engine/system/move-titles.acceptance.test.ts`

## Task 2. The band's headline draws the title

Model: inline

**Files:**
- `engine/ui/thread/move-card.ts`: `MoveCard` gains `readonly title: string`; `moveCard` sets it to
  `moveTitle(move.kind)`. `label` and `said` are unchanged.
- `engine/ui/thread/MoveFace.tsx`: `.kb-event-name` draws `card.title`, and its `--kb-event-word` is the length of
  the title's longest word. Its header comment says the headline is the title.
- `engine/ui/thread/MoveFace.test.tsx`, `engine/ui/thread/MoveBand.tsx`'s tests and the board stories: any `MoveCard`
  they build gains a `title`.
- `docs/plans/2026-12-17-move-band-acceptance/amendments/02-MoveFace.acceptance.test.tsx`: the laid file with these
  changes and no others: the `force` and `ended` fixtures gain `title: 'Board renamed'`; the test "the name says the
  card's label and is hidden" becomes "the name says the card's title and is hidden", and asserts `Board renamed`, then
  `Board created` for `{ ...force, title: 'Board created' }`. Its README line: `02
  engine/ui/thread/MoveFace.acceptance.test.tsx (Task 5): the move band titles design (2026-12-18) draws the card's
  short title in the headline in place of its label.`

Boundary: `engine/ui/thread/move-card.ts`, `engine/ui/thread/MoveFace.tsx`

Spec:
- `moveCard(input).title` is `moveTitle(input.move.kind)`: `Board renamed` for `renameBoard`, `Thread moved` for
  `moveThread`, `Move made` for an unknown kind. It is the same whatever `role` is, whether the move is in force,
  ended (any `why`) or kept.
- `moveCard(input).label` and `.said` are as before `[holds]`: `label` for `renameBoard` with role `The Boss` is `The
  Boss renamed this board`, and `said` begins with it.
- `MoveFace` draws exactly one `.kb-event-name`, hidden from a screen reader (`aria-hidden="true"`), whose text is
  `card.title` and never `card.label`; its `--kb-event-word` style is the longest word of the title in characters (for
  `Trophy awarded`, 7). The visually hidden `.kb-event-said` still says `card.said` `[holds]`.

Acceptance: `engine/ui/thread/move-card-title.acceptance.test.ts`, `engine/ui/thread/MoveFace-title.acceptance.test.tsx`

## Review focus

- The amendment to the move band's pack changes only what Task 2 names, and nothing else in that laid file.
- Nothing that reads the label for a sentence (the board's notice, `Post.tsx`'s hidden link text, the band's `said`,
  the mod log) was switched to the title, so who moved is still said in words.
- The headline still fits at 390px for the longest title (`Successor named`, `Trophy awarded`).
