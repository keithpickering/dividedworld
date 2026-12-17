Record, written 2026-12-16.

# The page title rams in from the left: design

## 1. The ask

The owner, 2026-12-16: "Can we try adjusting the H1 animation on pause menu screens? With the nature of the bar behind
it and the skew, it seems like it should slide in from the left rather than the bottom like other elements."

A bench was made the same day (`docs/research/2026-12-16-title-slide/`, `title-slide.html`): the engine's own entrance
over the captured pause-menu screens, with the title's move swappable between today's rise and four moves from the left
(slide, drift, wipe, slam). The owner, on seeing it: "I like Slam, it appears as though the force of the impact sets the
rest of the page's animations into motion."

## 2. What was decided

**The title of every glass page arrives by a new named move, `ram`: in along the slab from wholly outside the window's
left edge, at speed, 12px past its place, and back.** It replaces `rise` for the `title` role alone, in the full
entrance and the brief one. Nothing else about the entrance changes: not the title's beat (600ms from 160ms on Smooth,
half on Snappy, 300ms at once on a return), not any other part's move or time, and not the sound.

The move, as the bench played it and the owner chose it:

```ts
ram: [
  { translate: 'calc(-100% - var(--kb-move-reach, 0px)) 0', easing: 'cubic-bezier(0.7, 0, 0.6, 1)' },
  { translate: '12px 0', offset: 0.72 },
  { translate: '0 0' },
]
```

- **By `translate` alone**, as `rise` and `fade` are (`engine/ui/glass/moves.ts`): the title's words stand upright
  inside the leaning heading, so a move along x runs along the slab and the words lean the whole way in.
- **The first run carries `slam`'s harder ease**, so the words stop dead at the far point; the whole move runs in the
  feel's ease like every move.
- **`--kb-move-reach`** is the caller's parameter, in the manner of `--kb-move-part` and `--kb-move-span`: how far past
  its own width the part starts. The title sets it to the head's bleed and 0.3em (the lean's reach over the words' face
  box, 0.26em at 10 degrees, rounded up), so the words start wholly outside the window. A head in a panel has no bleed
  and its lockup already clips on x, so there the words come out of the panel's left edge.

**Why it reads as an impact that starts the page.** The feel's ease runs over the whole move, so the far point (72% of
the way through the keyframes) comes 22% into the time: 294ms into a Smooth entrance, 147ms on Snappy. The body's first
part starts at 260ms, the head's tabs at 340ms and its lead at 360ms. The hit and the page's first beats fall together
with no retiming, which is what the owner saw; so no time is changed.

## 3. Weighed and not taken

- **Slide, drift, wipe** (the bench's other moves from the left). The owner chose slam over them by eye.
- **Reusing `slam` itself.** `slam` is the band's plate: it comes from the right, fades in, stretches, and names a
  `transform` that ends on the glass's skew. The title's words are upright inside a heading that leans, so `slam` would
  lean them twice, and a fade and a stretch are not what the bench showed. A mirrored variant inside `slam` would give
  one name two paths.
- **Holding the body until the hit.** The times already agree (section 2). Tying them in code would be a rule with no
  visible effect today.
- **A new role for the title.** The role is already the title's alone; only its move changes.

## 4. What the rules ask

- **Nothing is left on at rest.** `ram` ends on `translate: 0 0` and `play` cancels it, as every move.
- **Nothing waits on an entrance.** The title is in the tree and read by a screen reader from the first frame; a press
  or a key ends the entrance, as now. Under Off nothing plays.
- **Accessibility.** One pass of large text across the head, once, with no flash. Motion Off and the device's
  reduced-motion setting remove it, as they remove every entrance.
- **No box a player reads leaves the window at rest.** The words are outside the window only during the move; the
  layout check reads a page at rest. A start past the left edge makes no scrollable overflow.
- **The layers.** Engine only (`engine/ui/glass/`). No instance file changes; an instance's feel overrides still set
  the pace and the ease.
- **No state, no response, no setting.** Nothing a player can be put in, nothing computed from a private fact, no
  migration: one release.

## 5. The earlier pack

`docs/plans/2026-12-15-glass-entrances-acceptance/` laid `engine/ui/glass/entrance.acceptance.test.ts`, which holds the
title's beat to `rise` in eleven places. This design changes that decision, so the build writes an amendment to that
pack (the whole test with each title beat's move `ram`, nothing else changed), and its PR waits on the owner
(CLAUDE.md, "Built means the plan's tests pass").

## 6. Open, and separate

- **The slab's wipe is over in about 70ms.** `wipe` runs its right inset from 100% to `CLEAR`'s -100%, so the slab is
  whole at half the move's progress. Seen while making the bench; it is why today's rise has no mask. Not this change:
  the owner has not said whether the slab should take longer to cross.
- **A sound for the hit.** The pane's sound plays as the screen arrives and its body is at about the same moment. No
  cue is added here.
