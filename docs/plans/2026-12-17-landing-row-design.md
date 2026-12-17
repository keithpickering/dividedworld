Record, written 2026-12-17.

# A play's landing floods the whole row: design

This builds on the play's landing (`docs/plans/2026-12-16-play-landing-design.md`, #1816, merged as bcc364d4). The
plan is `docs/plans/2026-12-17-landing-row-plan.md`. The owner, 2026-12-17:

> Play landing is looking good; I'm noticing it only fills the post content area, which is slightly off for cards like
> Hot Box or Curtains - the flood meant to cover the transition between old state and new is not covering the full
> area that actually changes. This is probably somewhat easily solved by just making the play landing occupy the full
> row (as Hot Box and Curtains do) instead of just the content area.

The session put its questions to the owner through the coordinating session, which relayed the answers.

## 0. What is there today

- **The thrown card is over the row.** Its layer (`.kb-landing-layer`) is drawn in the post's row (`[data-kb-post-row]`):
  in a thread that is `.kb-act-grid`, which holds the postbit, the date line, the words and the foot. It stands over
  every row cover and layer (`rowZ(order, '') + 3`, `engine/ui/cards/Landing.tsx`).
- **The flood is in the content area.** `.kb-landing-flood` is drawn inside `[data-kb-content-area]` at level 80, over
  the effect's ink and under the row's covers and layers. It opens as a circle from the card's center, which is the
  center of the content area and 45% of the way down it.
- **A play changes things outside the content area.**
  - Hot Box and AdFlock fill the row (`CardUi.fillsRow`, `engine/ui/thread/fill.tsx`). It's Curtains and Tune It Out
    cover it (`CardUi.coversRow`, `engine/ui/thread/cover.tsx`). Below the Fold folds it.
  - Every play's mark appears in the post's date line (`.kb-act-meta`, `engine/ui/thread/Post.tsx`) when the flood is
    shut. That line is outside the content area for every card.
  - #1882 (covered landings, open) floods a play drawn outside every shut cover, such as a second curtain over a shut
    one. A flood inside the content area sits under that shut curtain, so the reader never sees it.

## 1. What is decided

1. **The flood fills the row, for every card.** It is drawn in the post's row, beside the card's layer, over every
   cover and layer the row draws (`rowZ(order, '') + 2`) and under the thrown card. It hides the mark's arrival in the
   date line, a row card's layer or cover arriving, and a new cover over a shut one. The owner chose this over
   matching each card's extent (the row for row cards, the content area for the rest), which would still show the
   mark arriving uncovered and would need a rule for each kind of card. It is the owner's own direction: "occupy the
   full row (as Hot Box and Curtains do) instead of just the content area".
2. **The card lands where it lands now.** It is centered on the content area, 45% of the way down, and the flood opens
   from its center until it reaches past every corner of the row. The card falls out through the row's foot, and the
   flood's top edge, with its seam, follows it down the row. The owner approved this look on #1816 and keeps it. The
   alternative, centering the card on the row, puts it partly over the postbit in the side-by-side layout.
3. **The shake stays on the content area.** Shaking the row would make the row, for 220ms, the containing block of
   anything fixed inside it (the Lens). The owner approved the shake on #1816 and keeps it. The flood no longer shakes
   with the words, because it is outside the area. At the hit the flood is a small circle under the card, so the
   difference is a few pixels at the card's edge.
4. **The ORIGIN box.** The box's row is `.kb-origin-row`: the byline, the content area and a moment's foot. The flood
   fills it, as Hot Box and Curtains do there. The box's head band (ORIGIN, Spun from, and its marks) is outside the
   row and stays clear, as it does for those cards.
5. **"As it landed".** A moment in a thread is drawn in the post's own row (`useMomentRow`), so its landing floods
   that row. The rule is the same as for a live play.
6. **Nothing else changes.** Not the beats (`landing-beats.ts`), the look (`landingLook`), the stings, the store, the
   withholding, the face-down and trap cases, the cascade, or the wait for settling effects. Off, reduced motion and a
   browser that cannot animate still draw nothing: the post changes at once and the hit sounds alone, quieter.

## 2. Alternatives weighed

| Question | Chosen | Weighed |
| --- | --- | --- |
| How far the flood reaches | The whole row, every card | The row for row cards only, the content area for the rest |
| Where the card lands | Centered on the content area, as now | Centered on the row |
| What shakes | The content area, as now | The row, which traps a fixed Lens in it for 220ms |
| CLAUDE.md | Unchanged (section 3) | A reworded "An effect fills the post" naming a row-wide flood |

## 3. The rules

- **An effect fills the post, border to border.** The rule asks that an effect be designed against a bordered box and
  never the words' own unbordered box, and it lets an effect leave the content area. The row is the post's outer
  bordered box, the one Hot Box and Curtains fill. The flood fills it border to border, and it never shrinks to the
  text block. The owner chose the row in so many words, so no change to CLAUDE.md is needed.
- **An obstacle blocks only what it sits on.** A landing is still an entrance, not an obstacle. It holds no input, its
  layers take no press and are `aria-hidden`, and a press or a key anywhere in the row ends it, as it does now. Nothing
  is made inert. The cover contract still does not apply.
- **An accessible path costs what the obstacle costs.** No obstacle is added. Off and reduced motion draw nothing, as
  before. High contrast and forced colors keep the flood's solid fill (`landing.css`).
- **No player is ever stuck.** No state is added. A landing still ends by itself, by a press or a key, or by leaving.
- **A response never proves a private fact.** Nothing is sent. Where the flood is drawn is worked out in the browser
  from the reader's own layout.
- **The fiction may lie; the log never does.** The log is untouched.
- **Weigh a design at the scale of a busy instance.** The flood is one element per landing, in a different parent.
  Its geometry is a few rectangle reads at a run's start, as before.
- **KayfaBB never knows which instance it runs.** Engine only (`engine/ui/cards/`). No interface an instance supplies
  changes, no engine file names a card, and no instance file changes.
- **Portable by construction.** No SQL and no vendor client. The geometry is a pure TypeScript module.

## 4. Open

Nothing. The square corners of the first and last posts' rows under the flood are the same as under a row cover today
(`.kb-row-cover`, `inset: 0`). If the owner wants them rounded, that is a change for every row-level drawing, not for
this one.
