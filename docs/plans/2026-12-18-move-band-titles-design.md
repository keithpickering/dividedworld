Record, written 2026-12-18.

# The move band's titles: a few words for the big heading

Designed with the owner in a design session. The plan is `docs/plans/2026-12-18-move-band-titles-plan.md`, and its
acceptance pack `docs/plans/2026-12-18-move-band-titles-acceptance/`. It changes the move band of
`docs/plans/2026-12-17-move-band-design.md` (merged in #1892) and nothing else.

The owner opened it:

> So the boss move story animations that we merged recently, they're looking really good. Some of these moves have
> titles that are quite lengthy in this format with the large H1. I think the font size is good. We should probably
> just change the text itself. [...] instead of the boss moved a thread, just thread moved or something like that.

## 0. What is there today

The band's headline (`.kb-event-name` in `engine/ui/thread/MoveFace.tsx`) draws `MoveCard.label`, which
`moveCard` (`engine/ui/thread/move-card.ts`) takes from `moveLabel` (`engine/ui/board/move-words.ts`): the catalog's
`MoveKind.label` (`engine/system/moves.ts`) with `{role}` filled by the instance's word for who moved ("The Boss
renamed this board"). The same label is used elsewhere, where its length is no trouble:

- the screen reader's sentence on the band (`MoveCard.said`: "The Boss renamed this board. It is in force.");
- the board's move notice and its overlay's title (`engine/ui/board/MoveNotice.tsx`);
- the hidden half of the links between a move and its end or keep (`engine/ui/thread/Post.tsx`);
- the moderation log's clause for a granted request (`engine/ui/profile/modlog.ts`).

## 1. What changes

- **Each move kind gets a short title** beside its label, in the engine's catalog: the thing and what was done to it,
  in two words, with no role ("Board renamed").
- **The band's headline draws the title.** Everything else that draws the label keeps it.

Nothing is written to the database, and no Act, setting or seed changes.

## 2. What the owner decided

1. **A new field beside the label, for the band's headline alone** (over: shortening the one label everywhere, which
   would take "The Boss ..." out of the board's notice and the screen reader's sentence, so who made a move would no
   longer be said in words). The band's star, the mover's avatar beside the headline, already shows who moved, and
   the sentence a screen reader hears still says it.
2. **The titles are "thing + done"** throughout, the shape of the owner's own example (over: a headline mix, "New
   rule", "Heir named", "Price change", "New board", "A move"):

| kind | label today | title |
| --- | --- | --- |
| `renameBoard` | {role} renamed this board | Board renamed |
| `nameSuccessor` | {role} named its successor | Successor named |
| `setRule` | Set a rule | Rule set |
| `conferGroup` | {role} moved a member | Member moved |
| `pullSlot` | {role} pulled a card from the machine | Card pulled |
| `repriceSlot` | {role} repriced a slot at the machine | Slot repriced |
| `flashSale` | {role} opened a flash sale at the machine | Flash sale |
| `createBoard` | Created a board | Board created |
| `moveThread` | Moved a thread | Thread moved |
| `mergeBoard` | Merged a board | Board merged |
| `awardTrophy` | {role} gave out a trophy | Trophy awarded |
| a kind the catalog lacks | {role} made a move | Move made |

The glass draws them in capitals, as it draws the label today ("THREAD MOVED").

## 3. Why the title is a field and not the label cut down

The label is a template on the actor's role; the title has no role, so it cannot be computed from the label without a
second table of words for each kind, which is a second list that must agree with the first ("Two lists that must
agree are one list"). So each catalog entry carries both, and a test holds every entry to a title.

Every title here is two words. A test holds each to at most three words and 20 characters, with no `{`, so a kind
added later has a little room: a template's placeholder shown raw would be a fault on the glass, and a long title is
what this design exists to remove.

## 4. The rules

- **The fiction may lie; the log never does.** The title is the engine's words, true of what the code did: a renamed
  board was renamed. It drops who moved, which the star shows and the sentence says.
- **KayfaBB never knows which instance it runs.** The titles are the engine's, in its catalog, as the labels are; they
  name no instance and take no instance word. No interface is added.
- **A response never proves a private fact.** Nothing new is read or sent.
- **No player is ever stuck; Append-only.** No state is added, and nothing is written.
- **An accessible path costs what the obstacle costs.** The headline stays hidden from a screen reader, which hears the
  sentence with the full label, as today.
- **Write in American English.** The titles are.

## 5. Open

- An instance cannot word its own titles, as it cannot word its own labels today. Divided World has not asked to; if
  it does, that is an interface on `UiInstance.copy` for the catalog's words, designed then.
- The mod log's clause for a granted request shows `{role}` raw for `renameBoard` (filed as #1956, a small fix). This
  design does not touch it.
