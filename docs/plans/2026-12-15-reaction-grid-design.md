Record, written 2026-12-15.

# Divided World's reaction grid, and retiring a used reaction kind: design

A design session with the owner. It began as a question about reorganizing the reaction set: retire 🦗, bring in 🚩,
and lay the sixteen out by intensity. Its plan is `docs/plans/2026-12-15-reaction-grid-plan.md`. It follows
`docs/plans/2026-11-05-reaction-set-design.md`, which stays as written. Where this design differs from that one, this
design holds.

## 0. Where it starts

- **The set.** `instances/divided-world/reactions.ts` holds 16 reactions, four per quadrant:
  - Hype: 🔥 ❤️ 😂 💯
  - Heat: 🍅 🤮 🤬 👎
  - Calm: 👍 🙏 🫡 💡
  - Groan: 🤦 🙄 🦗 🥱
- **The picker** (`engine/ui/reactions/Picker.tsx`) is a 2×2 of quadrants. How a quadrant lays out its own kinds
  depends on the window (`KIND_COLUMNS`):
  - In the 540px popover a quadrant's kinds are four across, so the whole grid is 8 wide and 2 tall.
  - On the phone's sheet they are two across, so the grid is 4×4.
- **Scoring reads the instance's list.** `engine/rules/settle.ts` maps each kind's key to its quadrant through
  `instance.reactions`. The row's chips (`Reactions.tsx`, `chipOf`) and the move notices (`MoveNotice.tsx`) draw a kind
  only if that list holds it.
- **Seeding refuses to drop a used kind.** `seed_instance` (latest in `supabase/migrations/0483_trading_post.sql`)
  deletes a kind the payload no longer lists when nothing uses it. When a reaction or a tally does use it, the seed
  fails with SQLSTATE 22023, naming #216. #216 was closed when the 2026-11-05 design merged, but the case it named
  never got a design: a kind that reactions already use cannot leave an instance's set.
- **Every insert of a reaction or a tally passes `reaction_kind_known`** (`0359_post_reactions.sql`): a before-insert
  trigger on `reactions` and on `reaction_tallies`. The import writes as a replica and skips triggers, so
  `tools/import-instance.mjs` checks the same rule itself.

## 1. The set and the grid

**Decided.** The sixteen are laid out as one 4×4 grid on every screen.
- Rows run from the most excited to the most low-key.
- Columns run from the outer negative to the outer positive.
- Each quadrant is a 2×2.
- Each quadrant's strongest kind sits in its corner of the whole grid.

| | Outer negative | Inner negative | Inner positive | Outer positive |
|---|---|---|---|---|
| **Most excited** | 🤬 Peak Heat | 🍅 Heckle | 😂 Hype Laugh | 🔥 Peak Hype |
| **Excited** | 🤮 Disgust | 🚩 Callout | 💯 Co-sign | ❤️ Love |
| **Low-key** | 🤦 Facepalm | 👎 Disagree | 👍 Agree | 🙏 Thanks |
| **Most low-key** | 🥱 Peak Groan | 🙄 Eye-roll | 💡 Insight | 🫡 Peak Calm |

- **🚩 joins Heat**, as "Callout". The 2026-11-05 design rejected 🚩 because it could look like a moderation tool. The
  owner overruled that: no other part of the glass uses a pictorial icon this way, and in a reaction picker it reads
  plainly as a reaction. "Red flag" as an everyday callout is now among the most-used reactions there are.
- **👎 moves from Heat to Groan**, as "Disagree". The 2026-11-05 design put the thumbs pair on the Heel–Technician foil
  line. The owner's reason for moving it: 👎 only earns the Heel what it is meant to when someone uses it snottily or
  dismissively, and most of the time people use it as plain, low-energy disagreement.
  - What it now does: 👎 pays the Jabroni and costs the Face.
  - What it stops doing: it no longer pays the Heel or costs the Technician.
  - The pair now mirrors across the valence axis in the same row: 👎 Disagree beside 👍 Agree.
- **🦗 is retired** (section 3). Without it, Groan reads as facepalm, disagree, boring and oh please.
- **Intensity is layout only.** Scoring still reads only a reaction's quadrant. The rows and columns order the picker,
  so that the outer corners are the biggest extremes. Weighting a corner more would be a design of its own.
- **The labels stay in this design.** "Heckle", "Callout", "Peak Heat" and the rest are the reasons each emoji sits
  in its cell. No screen shows them. Keys keep naming the picture, as the 2026-11-05 design decided (its section 2), so
  a screen reader user hears what a sighted player sees. 🚩's key is `red-flag`, read "Red flag, Heat".
  - *Rejected:* every player sees the labels, as the button's tooltip and name. That keeps parity, but it tells every
    player what each reaction means, which narrows how they use it, and it adds sixteen lines of glass copy.
  - *Rejected:* screen readers alone hear the labels. A screen reader user would be told a meaning that a sighted
    player only infers.
- **Order.** `reactions.ts` lists each quadrant's kinds in reading order: left to right, then down. The engine lays them
  out as listed and needs no mirroring logic. Hype is listed 😂 🔥 💯 ❤️, so 🔥 lands on the grid's outer edge.

## 2. The picker

**Decided: a 4×4 on every screen.** `KIND_COLUMNS.popover` goes from 4 to 2, matching the sheet. Kinds a card added to
a post still follow a quadrant's own kinds, on a third row. The arrow keys keep moving along the rows and columns of the
whole grid (`cells`, `target`).
- *Rejected:* the instance chooses the column count. No instance needs the 4-across layout today, and it would be a
  second layout to test.
- *Rejected:* keep 8×2 on desktop. Intensity would show only as left-to-right order, and the two screens would
  disagree about where the extremes are.

**Decided: the popover keeps its 540px, and each quadrant's kinds sit against its outer side.** The kinds of the left
quadrants sit at the left of their quadrant, and the kinds of the right quadrants at the right. The space left open in
the middle, around the cross, makes the corners read as the far ends of both axes. The popover's place by its post,
`POPOVER_WIDTH`, `POPOVER_ROOM` and the sheet's breakpoint are unchanged.
- *Rejected:* shrinking the popover to fit, about 300px. The grid packs tight, the axes lose their spread, and the
  sheet's breakpoint has to be worked out again.
- *Rejected:* larger tiles, about 72px, to fill the 540px. The popover grows taller, and its tiles no longer match the
  row's.

**The React board.** `docs/research/2026-10-29-two-worlds/03-react.html` is a record and stays as drawn.
`e2e/boards/03-react.ts` lists the 4×4 among its departures by decision, as it lists the 2026-11-05 set.

## 3. Retiring a used kind

**Decided: an instance retires a kind by flagging it in its one list, and the kind keeps working for the Acts that
already hold it.**

- **The flag.** `ReactionKind` gains an optional `retired: true`. Divided World keeps 🦗 in its list as
  `{ key: 'crickets', emoji: '🦗', quadrant: 'boredNegative', retired: true }`.
- **Two readings of the list:**
  - *Every kind*, which is `instance.reactions` as it stands. It is read by scoring (`settle.ts`), the live forecast,
    the chips, the move notices, Kick Me's boos, the diary's and the pool reader's emoji, and the instance checks.
  - *Offered kinds*, a new `offeredReactions(instance)`. It is read by the picker, the Strategy Guide's grid
    (`engine/ui/guide/markers.tsx`), the rehearsal's reactions (`tools/rehearse/run.ts`) and the move world's sample
    tally (`engine/ui/board/move-world.ts`).
- **The rules refuse a retired kind.** `decide` refuses a `react` naming one, with `the reaction "crickets" is
  retired`. So does the fake backend, which reads requests through `decide`.
- **The database refuses a retired kind.**
  - `reaction_kinds` gains `retired boolean not null default false`, and the seed writes it from the kind's flag.
  - `react` refuses a retired kind with the same words, as a refusal (`kayfabb.refusal`, 22023).
  - `reaction_kind_known` refuses one on every insert into `reactions` and `reaction_tallies`. That one trigger covers
    every path that adds a reaction, The System's and cards' included, because each of them inserts a tally or bumps
    one through an insert.
  - The import writes as a replica and copies the column like any other. A retired kind is still one of the
    instance's kinds, so the import's own kind check accepts its rows.
- **Old chips stay.** A post that already holds 🦗 keeps its chip and its count, drawn as a chip that cannot be pressed,
  as a card's ended kind is today. Its accessible text says it is retired: "Crickets, 3, retired".
- **A kind dropped from the list entirely** behaves as it does today: it is deleted if nothing uses it and refused if
  anything does. So removing a kind by mistake still fails loudly, and the refusal's words now name retiring as the
  way to drop a used kind.
- **Bringing a kind back.** Taking `retired` off the kind and seeding again offers it again.
- **The instance checks.** A kind's `retired` is `true` or left out. A card's earn that names a retired kind is a
  problem, as is a front-door post whose tally names one: the instance updates them when it retires a kind.
- *Rejected:* a separate `retiredReactions` list. It is a second list that has to agree with the first on unique keys
  and emoji (CLAUDE.md, "Two lists that must agree are one list").
- *Rejected:* leaving a kind out of the list means it is retired. The engine would lose the emoji and quadrant that old
  chips and scoring need, and a kind removed by mistake would retire silently.
- *Rejected:* keeping the refusal and handling the test instance's 🦗 reactions by hand. That leaves the real case, an
  instance with players, unbuilt, which is the gap #216 named.
- *Rejected:* deleting the kind's rows. That destroys Acts (CLAUDE.md, "Append-only").

**Ways out.** A retired kind is not a state any player, character or post is held in. A post with a retired chip reads
and reacts as before, with every offered kind, and a player loses nothing they had.

**The masks.** The refusal reads only the kind. The chip's count is the public tally it already was. Nothing new is
computed from who reacted or who owns what.

**The log.** It names what each settlement did, and a settled window is stored. A 🦗 reaction given before the retirement
settles in Groan as it always would have.

## 4. Scoring a moved kind

**Decided: a reaction scores in its kind's current quadrant.** A 👎 given in Heat during the window that is open when
the change deploys settles as Groan. Windows that have already settled are stored and stand. Moving a kind is a rare
operator act, and this design records its effect.
- *Rejected:* a reaction keeps the quadrant it had when it was given. Every reaction would store its quadrant, and every
  tally and settlement query would read that instead. That reaches into about a dozen SQL functions for one window.
- *Rejected:* retiring `thumbs-down` in Heat and adding a new key for 👎 in Groan. `reaction_kinds.emoji` is unique, and
  two keys for one picture would confuse the chips.

## 5. Layers

- **Engine:** `ReactionKind.retired`, `offeredReactions`, the instance checks, `decide`'s refusal, the chips, the
  picker's columns and outer alignment, the guide's grid, the move world, the rehearsal's list, and the migration.
- **Instance:** Divided World's list and its order, the retired 🦗, and the e2e board's departures.
- The engine names no kind. The rules read the flag and never a key.

## 6. Open

- Whether an engine rule should require every quadrant to offer at least one kind, or an equal number. It is still
  Divided World's own choice, held by its own test (the 2026-11-05 design's section 5).
- Whether a corner's intensity should ever weigh in scoring (section 1). Nothing here asks for it.
