Record, written 2026-12-13.

# Autocorrect's true edge: the peek's flap and the roll's start turn the tape's own end

This design was made with the owner in a design session. Each decision below is the owner's answer to a question put to
them, unless it is marked as the session's own choice. The plan is `docs/plans/2026-12-13-autocorrect-true-edge-plan.md`.
The mockup is `docs/research/2026-12-13-autocorrect-true-edge-bench/01-bench.html`.

## 1. What the owner saw

The owner, with a zoomed recording from a phone: "Autocorrect has some animations which do not curl the 'true edge' the
way the picking animation does."

The pick's corner fold is painted from the picked end's own outline (`foldEnd` in
`instances/divided-world/cards/autocorrect/fold.ts`; `docs/plans/2026-11-20-autocorrect-feel-design.md`, section 5), so
it turns the factory-torn jag, a tear's ragged cut or a peel line's straight one. Two other lifted shapes are plain CSS
boxes that never see that outline:

- **The peek's flap** (`.dw-ac-flap`, drawn by `Piece` in `Effect.tsx`): a rectangle as wide as the lift, turned in
  perspective. Its free end is a straight line where the torn end was.
- **The roll** (`.dw-ac-roll`): a cylinder at the peel line, 3px wide when it holds nothing. When a pick comes up the
  fold vanishes, the tape lies flat again, and that straight bar stands on the torn end.

## 2. The peek's flap

**Decided: the flap is the same hinged plane, at the same angles, cut from the tape's own sticky side.** The owner
approved the bench's section 1. The angles and the perspective are unchanged (`flapOf` in `tape.ts`; the tape design's
section 7). What changes is what the plane is made of: the lifted stretch's underside (`drawUnderside` in `paper.ts`),
whose free end is the end the peek lifted from. That end's outline is `foldEnd`'s: the strip's torn jag, a tear's ragged
cut, or a straight cut at a peel line. The flap darkens toward its hinge as it does today. Today's band of gloss goes:
the underside carries the adhesive's own sheen.

Weighed and set aside: keeping the CSS box and cutting only its free end with a clip path. The box's plain gradient
beside the pick's painted underside is a second look for the same side of the same tape.

## 3. The roll's start

**Decided: the folded end is a loose tail that curls into the roll.** The first pixels of tape a peel takes up from an
end are not wound yet. They lie back over the tape as the pick's fold does, with the end's own outline, sticky side up.
Past the length of the finished pick's fold, the tail curls into the roll over the next 16px of peel: it shortens,
stands up from 150 to 110 degrees, and the roll grows from nothing as it takes the tail in. Pushed back, the roll gives
the tail back the same way, since the drawing is a function of how much tape is taken up and of nothing else. The owner
approved the bench's section 2 and the 16px.

**Decided: a finished pick has peeled the corner it folded.** The owner chose "at the crease" over "at the end".
Weighed:

- *Peel starts at the end* keeps the rule that a pick peels nothing. The fold still has to vanish when the pick comes
  up, because the tape it folded is stuck again, and it grows back as the pull starts. The straight bar is gone; the
  snap is not.
- *Peel starts at the crease* changes one rule: when the pick comes up, the tape from the picked edge to the fold's
  upright crease is peeled, and the roll forms under the fold where it stands. Nothing jumps.

What follows from it:

- **How much.** The take is the finished fold's own length: from the picked edge to `creaseAt(1, …)`'s crease, which is
  the end's first jag point plus about 0.88 of the tape's height (about 19px on the board).
- **Letting go right after a pick** leaves that corner peeled, with its tail waiting at the peel line. Before, it left
  nothing. The peel is the author's public act like any other: it is saved, and the log's "You started peeling" line is
  true of it.
- **The way out** is the one a waiting roll already has: push it back, by hand or with Backspace, and the corner lays
  down and the end is the strip's own again (CLAUDE.md, "No player is ever stuck"). No state is added.
- **A hand held still stays still.** The hand that picked is near the end, behind the new peel line. Read as it is
  today, the line would chase it straight back down. So for the rest of that hold the line follows the hand's travel
  from where it was when the pick came up. A waiting roll grabbed later goes to the hand, as today.
- **The take is not travel.** It moves in one step when the pick comes up, and the corner's own sound covered the lift
  (`Travel.corner`). Counting it as peel would play a burst of the peel's sound at the buzz.

**The session's own choice: a pick alone never takes a strip off.** On a stretch shorter than the fold, the take stops
4px short of the stretch's far end, and the fold's crease stops there with it, so the last of a strip always comes off
by a pull. A stretch 4px long or less is taken by nothing, as today.

## 4. What does not change

- A reader's peek, its stay and its lay-down, the hold, the pace, the give, the strain and the tear.
- The roll once it holds more than the fold and 16px: today's cylinder, at today's size.
- The keyboard paths. A key's pick takes the corner as a hand's does, and goes on at pace.
- What a player reads. The author's hint ("hold one end still until the corner lifts, then pull slowly") is still true.
- The saved shape. A peeled corner is a stretch with a peel line, which the card already saves and checks.

## 5. The rules this touches

- **The layers.** All of it is Divided World's card: `instances/divided-world/cards/autocorrect/`. The engine is not
  touched and learns nothing.
- **The masks.** Nothing is computed from a private fact. What is peeled is public already, and a peek is local to its
  reader.
- **An obstacle blocks only what it sits on.** The flap and the tail take no pointer, as the flap and the roll do
  today. The tail lies over tape still stuck, never over the post's words: the corner it came from is uncovered, and
  the words there are pressed and selected like any uncovered words.
- **An accessible path costs what the obstacle costs.** Reduced motion changes nothing here: the shapes follow the
  hand's state and animate nothing of their own. A falling roll still does not fall under reduced motion.
- **A busy instance.** A flap and a tail exist only on a piece in hand or holding a waiting roll's first pixels. A peek
  paints its underside once and moves it with CSS; the tail is painted from kept faces, as the pick's fold is. A finished
  pick let go now writes one save where it wrote none, through the card's debounced, one-in-flight save.

## 6. Open

- The bench was checked in a desktop browser, not on a phone. The by-eye acceptance is on the owner's phone.
