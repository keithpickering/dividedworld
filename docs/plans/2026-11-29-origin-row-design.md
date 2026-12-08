Record, written 2026-11-29.

# One row for every post: design

Decided with the owner in a design session on 2026-11-29. The plan is `docs/plans/2026-11-29-origin-row-plan.md`.

## 0. Why

People spin a post to talk about it ("look at the chair fly"), so a spun thread's ORIGIN box is most valuable when it
is a 1:1 copy of the post. The owner noticed that Below the Fold looks different in a Spin, and thought It's Curtains
lost its motion there. On main the curtain did play, and the code agrees: no rule in CLAUDE.md and no branch in the
code holds an effect still in the ORIGIN box. `EffectProps.still` is History's alone, and the curtain's motion reads
only the reader's own motion setting (`useFeel`).

What does differ is the row. Five cards act on a post's whole row through engine hooks a thread's post provides, and
every place that draws a post without a thread's row has each card draw a stand-in of its own:

| Card | Hook | In a thread | Where there is no row today |
|---|---|---|---|
| Below the Fold | `foldsRow` | the row folds behind a bar, the newspaper unfold (`thread/fold.tsx`) | a plain bar in the words, no motion |
| It's Curtains | `coversRow` | the curtain over the whole row, author and all (`Cover.tsx`) | the curtain over the content area only |
| Tune It Out | `coversRow` | the set over the whole row | the set over the content area only |
| Hot Box, AdFlock | `fillsRow` | a layer over the whole row (`thread/fill.tsx`) | wrapped around the words |
| Heads Will Roll | `drawsReactions` | draws the reactions row | the same: the ORIGIN box already gives it |

Stick Around (a takeover) is live in the ORIGIN box and named, not drawn, in a moment (`playsInMoment`); that is
unchanged here.

The stand-ins came from `docs/plans/2026-11-13-fold-the-row-design.md`, section 8 ("Where a post has no row, today's
bar stays"), and the It's Curtains, Tune It Out, Hot Box and AdFlock designs followed it. The front door already folds
its row the thread's way (`useRowFolding`, `FoldedRow`) but has no covers or fills.

## 1. Decisions

1. **Every place that draws a post gives it a row** (the owner: "A makes sense, seems like it could simplify the
   code"). The ORIGIN box and the front door get the same fold, cover and fill a thread's post gets, from one engine
   hook, so a row card behaves the same wherever the post is shown. Weighed and set aside: restyling the stand-ins to
   match the row versions (two versions of each card kept in step for good), and fixing the ORIGIN box alone.
2. **The ORIGIN box's row is everything under its band** (the owner: "Agreed with A"). The fold's bar, a curtain, a
   set or a fill takes the byline, the content area and the foot together, as a thread row's cover takes the author.
   The band (ORIGIN · Spun from …, "as it landed", Reset, the marks) stays in view, so the box always says what it is,
   its link can be followed and its marks' Lens opened. The fold's bar in the box draws no marks: the band carries
   them, as the date row carries a thread post's marks when it is not folded. Weighed and set aside: the whole box
   band included (a curtain would hide what the box is and its way to the Lens), and the content area only (today's
   footprint).
3. **A moment's row is the plays in the moment** (the owner: "Agreed with A"). Where the ORIGIN box shows a moment
   ("as it landed", "as it was spun") its row is built from the moment's plays at the moment's time. A thread post
   opened to As it landed swaps its row for the moment's in the same way, and back to the live row on Back to now. So
   a post that landed folded or curtained shows that fold or curtain at row level, and a moment's row state (what the
   reader opened) is its own, made shut again by Reset. Weighed and set aside: the live plays only (keeps the
   stand-ins for moments), and moments in the ORIGIN box only.
4. **History needs nothing.** `VersionEffects` (`engine/ui/cards/Effects.tsx`) draws only cards that write a tail,
   and no row card writes. So with 1 to 3 every stand-in path goes, except where a check in the build shows a place
   that still reaches one (section 4).
5. **The front door gets the whole set** (the owner: "A sounds good"): covers and fills beside its fold.
6. **"As it was spun" by default is a design of its own** (the owner: "Go ahead with A"), filed as #1366. It is mostly
   server work (a moment for every post spin), and this design does not wait on it: under decision 3 a box that later
   shows a spin's moment takes the right row by itself.
7. **Steel Chair makes its floor's room while covered.** The owner found that a Steel Chair under a curtain grows the
   ORIGIN box when the curtain opens. The cause: Steel Chair sets its room (`data-dw-chair-room`, `--dw-chair-room`)
   in the same effect that arms the throw, and that effect returns early while the post is covered
   (`instances/divided-world/ui/steel-chair/Effect.tsx`, the `if (covered || …) return;` at the top of its main
   effect). The room is layout and shows nothing early, so it is made whether or not the post is covered, and the post
   is its full height before the curtain opens. A thread's post has the same defect, hidden by a body that is usually
   taller than the room needs.

## 2. Ways out

No new state. Each row state keeps the way out it has in a thread: the fold's bar (and the Lens's Show post), the
curtain's press (and the Lens's Open the curtain), the set's own controls. In a moment the same presses open the
moment's row for this reader only, and Reset and Back to now leave it. Nothing is ever stuck behind a row in the box,
because the band stays out of it with the Lens's marks.

## 3. The masks

Nothing here reads who owns a character, who reacted or anyone's class. A row's state (folded, which covers are open)
is the reader's own, in the page's memory, never sent, saved or counted, as in a thread. A moment's row is built from
the moment, which is the same bytes for every reader.

## 4. Layers

All of the row is the engine's: one hook and one element for every place (the plan's Task 1), and the binding of row
props to effects shared by `PostEffects` and `MomentEffects`. Divided World only loses code: each card's no-row path.
A card names that it folds, covers or fills through the `CardUi` flags it already sets; no instance name enters the
engine.

One path may stay: a fill card's effect drawn around the words inside Stick Around's lifted view, which is a takeover's
own view and no row (Hot Box's `rowOf` names it). The build confirms by test whether any place still reaches a no-row
path; one that does is kept and its header says that it is that place's.

## 5. Open

- Stick Around in a moment stays named, not drawn (`playsInMoment`, docs/plans/2026-11-16-playable-moments-design.md,
  section 5). Not raised by the owner here; no change.
- The ring a thread post's moment draws frames the post's body (`.kb-act-main`), while a row card in the moment covers
  the whole row. Whether the ring should frame the row when the moment's row has a cover or a fold is the owner's eye
  on the stories, recorded in the build's PR.
