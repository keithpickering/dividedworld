Record, written 2026-12-28.

# Cut to Pieces: design

A new card for Divided World, designed with the owner on 2026-12-27 and 2026-12-28. It cuts a post, with everything on it, into a
jigsaw that each reader puts back together. The plan is `docs/plans/2026-12-28-cut-to-pieces-plan.md`; the playable benches and what
they measured are in `docs/research/2026-12-27-jigsaw/`.

The owner's idea: "cut the post with all of its other effects into a jigsaw puzzle, scramble it all up, and each reader has to figure
out how to reassemble it. Maybe spend extra aura to have it cut into more pieces. And like tune it out. Once you figure it out, you're
just able to access the post now."

## 1. What the owner decided

Each was put to the owner with alternatives; the bench runs are in the research folder's README.

1. **Loose pieces**, dragged from a heap, each clicking in when it is near its place. Weighed: swapping pieces in a grid, which is
   simpler to build and to do by keyboard. "Loose is a lot of fun."
2. **A still picture.** The pieces show the post's effects as they stood when it was cut, and the effects move again once it is
   solved. Weighed: moving effects in every piece, which was "the entire cause of the slowness".
3. **Rare, in 12, 24 or 48 pieces.** Weighed: uncommon, and 12, 18 and 24. "48 is smooth without it. With this in mind C makes it a real
   power play for people with the aura to spend, and differentiates it from Tune it Out, a similar layer but easier puzzle."
4. **The same puzzle by words**, for a keyboard, a switch or a screen reader, with each piece's geometry told. Weighed: a timed hold.
5. **The name is Cut to Pieces**, the owner's: "Means 'to overwhelm an opponent' and also describes the literal act."
6. **A glimpse of 0.8 seconds**, once for each reader: the whole post, then the cut. Weighed: a heap from the first moment, and a longer look.
7. **Only the top of a long post is cut** (section 3), and **the author has to solve it too, before editing**. The owner was told that
   48 pieces could cost an author about 15 minutes to fix a typo, that an admin can end the card, and that authors could be let
   through to edit instead: "Looks good go ahead."

The rest of this design was put to the owner in one summary and approved with those words, except what section 9 marks as settled here.

## 2. The card

| | |
|---|---|
| Key, name | `cut-to-pieces`, Cut to Pieces |
| Alignment, rarity, kind | Salty, rare, a Move on a post |
| At the Vending Machine | 3.00 orbs |
| To play | nothing more for 12 pieces, 2.00 Aura for 24, 6.00 for 48; no charge for length |
| Stack | one to a post |
| Lasts | until each reader solves it; no author clear |
| Set face down | always 12 pieces (the owner's answer is awaited; see below) |
| Mod Bots | may play it, always in 12 pieces |

The three sizes are fixed in the rules. The two charges are settings an instance can change. A play that names no size is 12 pieces.

**Mod Bots** were to choose between 12 and 24. A card offers a persona a choice through the provider's schema, which holds eight cards' options at most, and eight cards have them; so a Mod Bot always cuts into 12. Today none would play it at all: they are offered commons
only (`pool.cardRarityMost`).

**Set face down.** A Move can be set on one's own post as a trap that springs on the next quote, and a trap "costs nothing beyond the card,
and a sprung card lands free" (`decideSet`, `engine/rules/cards.ts`). So a cut of 48 set face down would skip its 6.00 Aura, and the
charge that makes 48 a power play would be worth nothing. Found while the plan was written, after the owner approved the rest, and put to the owner with three answers:

- **A trap always cuts into 12**, the size that costs nothing. Recommended, and what the plan is written to. The card keeps its place among the traps.
- A trap is never this card: it is played face up only.
- A trap keeps the size it was set with, free, as Whoops! and It's Curtains keep theirs.

## 3. What is cut

**The row.** The whole row is cut, the author's side panel included, as Tune It Out and It's Curtains cover it, so the author's name
is part of the puzzle. The card fills the row border to border, and nothing leaves it.

**At most the top 560 px.** A post runs to 20,000 characters. Twelve pieces of one would each be taller than a phone's screen, and 48 copies of
it could bring the lag back. So while it is in pieces a long post shows only its top 560 px, cut; the rest is hidden, and the post opens
to its full length once solved. Every puzzle fits on a screen, so nobody hunts for a piece off it. Weighed: refusing long posts (the card
would then be useless on what it is funniest on), and cutting the whole length (the two faults above).

**At least 240 px, and pieces a finger can take.** A short post's row grows until every piece can be 44 px on both sides, never past
560 px.

**The grid.** The count is exact: 12, 24 or 48. Of the grids that make it, the one whose pieces are nearest to square (a little wider than
tall) is used. Each reader's browser cuts for its own width, so a phone and a desk get different grids of the same count. A window turned or
resized mid-puzzle keeps the grid and its progress; the pieces stretch.

**The picture.** One still copy of the row is made, and each piece holds a copy of it behind its own outline. An effect's canvas is drawn into
each piece only where that piece shows it, so 48 pieces cost about two posts' worth of pixels, not 48. A moving picture shows the frame it
was on. If the post is edited, or gains or loses an effect, the picture is made again and placed pieces stay placed. It is made only while
the post is near the screen.

## 4. What a reader does

**First sight.** When the post first shows to a reader, it is whole for 0.8 s; then cuts run across it from the top left (0.8 s) and the pieces
burst into a heap (0.8 s). Nothing can be pressed until it has settled. It happens once: from the moment it starts, a reader who leaves
and returns finds their heap as they left it. The cut waits while another cover is shut over it, or the page is hidden. Nothing about it
is computed from anyone but that reader. Under reduced motion there is no glimpse and no cut: the heap is there.

**By hand.** A loose piece is dragged by mouse, finger or pen. Within about a fifth of a piece of its place it clicks in, and stays. Anywhere
else it lies where it is put. A finger that starts on a loose piece never scrolls the page; anywhere else it does.

**By words.** Under the picture is a strip: how many pieces are in place, and a button, Solve by words, which opens a line of words and six buttons
(four arrows, Pick up, Put back) with a way to hear the line again. The same works from the keyboard with the puzzle focused. The arrows go through the loose
pieces, corners first. Each piece says its shape and what is on it: "Corner piece. Flat on the top and left; tab on the right; hole on the
bottom. Reads: “OK here is the castle”." Picked up, it is carried from spot to spot, and each spot says what is beside it. Dropped in the wrong
place, it goes back where it lay.

- It costs what the hand's puzzle costs: the simulation in the bench's README puts trying every spot blind at about the time of an honest solve. No person has timed it.
- What a piece reads out is only what shows on it. A word another effect covers (half of it or more) is left out, and the piece says
  something covers its words.
- A person who can press but not drag has the same buttons. The two ways can be mixed.

**Solved.** The seams fade, a shine crosses the post (none under reduced motion), and the row opens: its effects move, and it can be read,
pressed, quoted, reacted to and edited. The reader is released on every device. Focus goes to the post.

**While it is in pieces** the row is inert, as under every row cover, so nobody can react to it, quote it or edit it there, the caster and the author
included. Replying to the thread is untouched.

## 5. With other cards

- **Order.** `rowOrder` becomes Tune It Out, It's Curtains, Cut to Pieces, Hot Box, AdFlock. A curtain or a TV set is over the heap. Smoke
  and ads are under it, so they start once it is solved.
- **Effects in the words** (ink, foil, glitter, stickers, dents) are in the picture and cut with it. That is the joke.
- **Below the Fold** folds the row outside every cover, as now.
- **A moment and a rewind** draw it as they draw Tune It Out's set. A moment plays the glimpse and the cut each time, and keeps and sends nothing.
- **Where a post has no row** (History, a rewind's Present, Stick Around's lifted view) the words are shown plain.

## 6. Ways out

| State | How it ends |
|---|---|
| In pieces, for a reader | That reader solves it, by hand or by words, on the screen where it shows; or an admin ends the card |
| Cutting (2.4 s) | By itself; leaving the page skips it |
| A piece picked up by words | Dropped, put back, or let go when the puzzle loses focus for good (the page is left) |
| The picture cannot be made | The pieces still lie, click and solve, with their shapes drawn and nothing on them; the words path still reads |
| Storage refused | The progress lasts as long as the page; the solve is still kept on the server |

## 7. The masks

The card adds no payload, event, table, column or grant. A play's configuration is `{ pieces }`, public like any play's. A solve sends the
release every cover already sends, which only that reader can read. Progress stays in the reader's browser. The caster cannot tell who has solved it, or how far
anyone is.

## 8. The layers

Nearly all of it is the instance's: a rules file, a card entry, a cover and an effect, through interfaces the engine has (`CardRules`,
`CardUi.coversRow`, `CoverProps`, `readerMemory`, the cover contract). The engine gains one interface, for section 2's trap: `CardRules.setAs`, what a card's
configuration becomes when it is set face down. Any instance's card with a paid setting can use it.

The cue is drawn with the engine's `catch` gesture, a dot that drops into a ring. Weighed: an eighth gesture, a drag. It would change a list an acceptance test pins at
seven for one card, and the ring already says "goes in here".

## 9. Words and sounds

| Where | Words |
|---|---|
| Tagline | Some assembly required. |
| Face line | Cuts a post into 12, 24 or 48 pieces. Each reader has to put it back together to read it. |
| Cue | Put it back together! |
| Status | In pieces |
| Log | Sam cut this post into 48 pieces, 2 hours ago. Each reader puts it back together, and it stays whole for them. |
| Lens, while in pieces | "5 of 24 in place"; "Ends when you put the last piece in place." |
| Lens, solved | Back together |
| Lasts | Until each reader puts it back together |
| Face down | A set one is always cut into 12 pieces. |
| Extra Aura | 24 pieces +2.00, 48 pieces +6.00 |
| Effect | Cuts the post, side panel and all, into a jigsaw. Each reader puts it back together, and then it stays whole for them on every device. Until then they can't read it, react to it, quote it or edit it, even if they wrote it. A long post is cut from its top part only. The pieces can also be placed with the keyboard or with buttons, by their shapes and words. |

The tagline, cue and log line are the owner's approved words. The others are settled here and are read in the build's PR.

Five sounds, each captioned: the blade ("A blade slices"), the burst ("Pieces scatter"), a piece clicking in ("A piece clicks in"), a wrong piece
dropping ("A piece drops"), and the finish ("The last piece clicks home"). They are synthesized in the repository, as AdFlock's are, and judged by ear.

The Strategy Guide names no cover card by itself today, so it gains nothing.

## 10. What is outside this design

- **The effects deck.** The film's roster is held to every card that draws on a post. This card is not in it, so that test is
  amended to say so (the plan's Task 6). A segment for it is a design of its own.
- **A mask for the caster or an author's way through.** Weighed in decision 7 and not taken.

## 11. Open

- How long the words path takes a person. The bench has it; nobody has run it with the picture hidden.
- What a trap cuts into (section 2): the owner's to answer.
- 48 pieces' true time. The owner's runs (12 in about 0:40, 24 in about 3:09) put it near 15 minutes.
- The card's picture: the owner approves it in the PR.
