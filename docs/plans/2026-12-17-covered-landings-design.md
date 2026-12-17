Record, written 2026-12-17.

# A play that lands behind a cover waits for it: design

Issue #1841. The design session was held with the owner on 2026-12-17. It builds on the play's landing
(`docs/plans/2026-12-16-play-landing-design.md`, #1816) and starts from `main` once #1816 has merged.

## What happens now

1. **In a moment.** On a post that wears It's Curtains, pressing **As it landed** in the Lens on another play draws the
   moment with the curtain shut. The featured play's card is thrown over the curtain, and its effect then runs behind
   the curtain, where the reader can't see it. Steel Chair is thrown and heard behind it. The cause is in
   `MomentEffect` (`engine/ui/cards/Effects.tsx`), which hands every effect `covered={false}`, whatever the moment's
   row has shut. On a live post, `BoundEffect` hands the row's real `covered` (`useCovered`). Every effect that starts
   on sight already waits on it: Steel Chair, AdFlock, Glitter Bomb and Heads Will Roll.
2. **Live.** The owner added this case: a play cast on a post whose curtain is still shut for this reader. The
   landing floods the content area in the card's color under the shut curtain and opens back onto the same shut
   curtain, so the flood shows nothing changing. A card with an entrance of its own (`CardUi.entrance`) is given its
   `opened` beat while the cover hides it.

## 1. What is decided

1. **No cover opens by itself.** The session first offered to open a Curtains-like cover for a featured play: a flag
   a card declares, set by It's Curtains and Below the Fold but not by Tune It Out, whose lock costs tuning. The
   owner chose another way:

   > I think the main issue is, for example, if you throw a chair at a closed curtain, you'll hear the chair be thrown
   > behind the curtain. Whereas normally you would have to open it up to see that effect happen. Seeing the actual
   > card play animation on top of the curtain would be fine. So maybe this is a matter of splitting this into two
   > parts. You see the card slam down after playing it, but then you'll still have to trigger the effect to make your
   > new effect actually happen [...] It seems this has to be done regardless for the Tune it Out case (card slams
   > down, TV is still static, effect plays later).

   So this holds for every `coversRow` cover alike, live and in a moment. No card declares anything and no flag is
   added. A cover is opened only by its own way out: a curtain's press, the TV's lock.
2. **The landing is drawn over the cover; the effect waits under it.** The thrown card, its sting and its hit are
   drawn over a shut cover, as they already are (the landing's layer stands above every row rank: `Landing.tsx`,
   `rowZ(order, '') + 3`). What the play draws on the post starts when the cover over it opens.
3. **Behind a shut cover, a landing taps.** #1816 floods only for a play that changes what is drawn (its decision 4).
   For this reader, behind a shut cover, nothing drawn changes, so the landing is a tap: the card is thrown, hits with
   its sting, rests and falls, with no flood. The owner chose this over flooding anyway and over never flooding. A
   play that is itself drawn at or outside every shut cover changes what the reader sees, so it floods as before:
   - a second It's Curtains, which becomes the outermost curtain;
   - a cover or fill ranked outside the shut one (`InstanceUi.rowOrder`);
   - a fold, whose bar stands outside the row's grid and so outside every cover (`FoldedRow`, `engine/ui/thread/fold.tsx`).
4. **A fold is never behind a cover.** The owner: "Below the Fold actually takes precedence over a Curtain, right? You
   can slam a closed curtain shut, so no need to delay that one." The fold's bar is outermost, so its landing floods
   and its slam plays at once over a shut curtain. Present For You's unwrap is the author's own press, which a shut
   cover already keeps from them (the row under it is `inert`). The gift it throws lands as any play does.
5. **An entrance behind a cover is owed.** An entrance whose effect is covered when its `opened` beat comes is given
   that beat once the effect is uncovered. Several play in play order, one at a time, as live landings queue. No
   card's entrance is owed today: Below the Fold's is the only one, and decision 4 keeps it from being owed. The rule
   is the engine's, for every card with an entrance that the row can cover.
6. **The featured play that is itself the cover** (As it landed on an It's Curtains play) shows the curtain arriving
   shut, as it already does: the play is withheld until the landing's flood is shut, then drawn shut.
7. **Opening is the reader's act.** Opening a curtain still counts as following its cue (`followed`), because the
   reader did it. Nothing opens on its own, so nothing is counted that the reader didn't do.

## 2. Alternatives weighed

| Question | Chosen | Weighed |
| --- | --- | --- |
| What a featured play does to a shut cover | Nothing; the effect waits | A cover that steps aside (opens) for a featured play, declared by the card; every cover stepping aside, Tune It Out included, which would let a cheap play or a moment show the post behind the TV for free |
| The landing's look behind a cover | A tap, unless the play is drawn at or outside every shut cover | Always flood (the flood opens on the same shut cover); never flood when covered (a new curtain would just be there) |
| Entrances that come while covered | Owed, played in order once uncovered | Only the latest plays; all at once |

## 3. The layers

All engine. `engine/ui/thread/cover.tsx` gains `behindCovers` and a context giving the row's shut cards.
`engine/ui/thread/fold.tsx` provides that context. `engine/ui/cards/landing-beats.ts`'s `landingLook` taps for a play
that is behind. `engine/ui/cards/Landing.tsx` asks for it. `engine/ui/cards/Effects.tsx`'s `MomentEffect` reads the
row's `covered`, and `BoundEffect` owes an entrance through a new pure `engine/ui/cards/owed.ts`. No interface an
instance supplies changes, no engine file names a card, and no instance file changes.

## 4. The rules

- **The System acts; it never destroys what a player wrote. Append-only.** No Act, no row, no write.
- **No player is ever stuck.** No state is added that a reader cannot leave. A play waiting behind a cover is drawn
  when the cover opens, by the cover's own way out. An owed entrance is given once uncovered; if the play goes or the
  effect unmounts first, it is dropped. Encore shuts the curtain again and owes nothing, since the arrival has run.
- **A response never proves a private fact.** The look is chosen from the reader's own row state and the play's card,
  which are public on the post. Nothing is sent.
- **The fiction may lie; the log never does.** The log is untouched.
- **An obstacle blocks only what it sits on.** A shut row cover sits on the whole row. What it hides now also starts
  under it: nothing new is hidden, and nothing hidden is let through.
- **An accessible path costs what the obstacle costs.** The cover's way out is unchanged. Reduced motion and Off
  already land at once; a tap at rest is the hit alone, quieter.
- **Weigh a design at the scale of a busy instance.** `behindCovers` is a scan of the row's shut cards, at most a few,
  once per landing. An owed entrance is a list kept in one effect, at most one entry for each of its plays on the post.
- **KayfaBB never knows which instance it runs.** Section 3.

## 5. Open

- **#1828**, a visual order between kinds of effect, stays its own design. It is about effects that draw together
  (smoke over ink), not about one waiting for another.
