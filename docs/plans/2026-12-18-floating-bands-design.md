Record, written 2026-12-18.

# Floating bands: design

The glass's bands and strips trail the page's scroll on a spring, so they read as glass laid over the board rather
than printed inside its window. The plan is `docs/plans/2026-12-18-floating-bands-plan.md`.

The owner opened it:

> Concept: could [boss move stories and also turns/reveals] be given a little bit of floaty lag behind scroll events
> using css transforms, so that they remain anchored to Board elements as-is but still appear as if they are floating
> on top rather than stuck inside the window frame? Curious to prototype this

A prototype was built in a session on 2026-12-18 and put on a bench (a published test page with the prototype's spring,
a thread of the board's posts and four bands, and sliders for the spring). The owner, having scrolled it:

> I like 40 stiffness, .52 damping ratio, 12px reach whereabouts - less length of movement, more floatiness (including
> some back-and-forth settling)

## 0. What is there today

- **The bands.** A debut, a Turn or a reveal draws an event band in front of its post (`EventBand.tsx`), and a Boss's
  move draws a move band (`MoveBand.tsx`). Both are `GlassBand` (`engine/ui/thread/GlassBand.tsx`): a window of the
  glass, `.kb-event-window`, a block of the thread's column inside the post's main cell (`.kb-act-main`). Its entrance
  plays its story once when framed, on clips and transforms that Web Animations lays and drops (`glass/moves.ts`).
- **The strips.** A move's end and its keep draw a slim strip of glass in their place in the thread (`MoveStrip.tsx`,
  `.kb-move-strip`), drawn from props alone, with no hooks and no motion.
- **The motion feel.** The player picks Smooth, Snappy or Off; Off, or a device that asks for reduced motion, is
  `null` from `useFeel` (`glass/motion.ts`). A feel's numbers are `FeelTokens` (`engine/ui/types.ts`), with the
  engine's defaults in `DEFAULT_FEELS` (`glass/motion-tokens.ts`) and an instance's overrides in its `glass.json`
  (`GlassMotion`). Snappy's `pace` is 0.5, Smooth's 1.
- **The page scrolls the document.** The window's drawn scrollbar reads it through `documentSource`
  (`frame/scroll-source.ts`); nothing in a thread scrolls on its own.
- **Stacking.** Each post's main cell is isolated, its reactions strip stands at z-index 15 inside it, and each post
  paints over the one before it in the page's order.

## 1. What is decided

1. **Bands and strips float** (over: the bands alone, as in the prototype; and the bands, strips and the small glass
   tags on a board post's corner). Every piece of the glass set in a thread's column floats on the same spring: the
   event bands, the move band, and a move's end and keep strips. A piece added later opts in by the same hook.
2. **It follows the motion feel** (over: a setting of its own beside the feel; and floating only while an entrance
   plays). A piece floats at rest and while its entrance plays, on Smooth and Snappy. With the feel Off, or a device
   that asks for reduced motion, nothing floats and nothing is written on a piece.
3. **The feel holds the spring.** Each feel's tokens gain `float: { stiffness, damping, reach }`, so an instance may
   override it in its `glass.json` as it does the rest of the feel. The engine's defaults are the owner's tuning:
   Smooth `{ stiffness: 40, damping: 0.52, reach: 12 }`; Snappy the same spring at four times the stiffness,
   `{ stiffness: 160, damping: 0.52, reach: 12 }`, which settles in half the time and swings past as far.
4. **How it moves.** A scroll holds every piece back by the distance scrolled, never more than `reach` either way; a
   damped spring (stiffness in s⁻², damping as a ratio of critical) brings it home. At the defaults it swings past its
   slot and back at least twice and rests within two seconds. The offset is a fact of the page's scroll, so every
   piece on the page moves together.
5. **Jumps are not scrolls** (over: floating on every change of scroll). A change of more than one viewport's height
   in a single frame (following a link to a post, jump to newest, a page change, a press in the scrollbar's track) is a
   jump the reader did not watch: it nudges nothing, and a spring already moving goes on settling. Wheel, touch, keys
   and dragging the scrollbar float.
6. **Lifted while it is off its slot, with nothing more** (over: a shadow under it while it is lifted). A piece that is
   off its slot is marked `data-kb-floating`, and the board's sheets lift it over what it drifts across: over its own
   post's reactions strip, and its post over its neighbors. At rest the mark is gone and the board stacks as it
   always has. A strip of the board shows in the gap it leaves. Shadows for the glass on the board, close ones for
   reactions and marks and soft ones for floating pieces, are issue #1969, a design of their own.
7. **Read once a frame.** The scroll event only starts a frame loop; each frame reads the scroll and steps the spring
   together, and writes the offset. A nudge written from the scroll event lands on the main thread's beat while the
   browser scrolls the page on its compositor, and the piece judders against the page (seen on the prototype). The
   loop stops when the spring is at rest and the scroll has not moved.
8. **One spring for the page, written only near the view.** One scroll listener and one loop serve every piece,
   however many a page holds. A piece more than a viewport's height from the view is not written to; one that comes
   near takes the current offset on the next frame.
9. **It writes `translate` alone.** The entrances' transforms and clips on the same element are untouched, and an
   element moved by `translate` lays out where it did: nothing around it moves.

## 2. Alternatives weighed

| Question | Chosen | Weighed |
| --- | --- | --- |
| What floats | Bands and strips | Bands only; bands, strips and post tags |
| When | With the motion feel, always | A setting of its own; only during an entrance |
| Jumps | More than a viewport in a frame nudges nothing | Every change nudges |
| Depth | Lifted, no shadow (shadows are #1969) | A soft shadow while lifted |
| Where the spring lives | The feel's tokens, overridable by an instance | An engine constant |
| How it reads the scroll | Once a frame | In the scroll event (the prototype's first cut, which juddered) |

## 3. The rules

- **An obstacle blocks only what it sits on; an accessible path costs what the obstacle costs.** No obstacle is added
  and nothing is covered at rest. A floating piece's controls (a band's Replay) move with it, so a press lands where
  the reader sees the control; a piece lifted over its neighbors for at most a couple of seconds covers at most
  `reach` of them, and the forum around it keeps its focus, keys and labels. Reduced motion draws nothing.
- **No player is ever stuck.** No state is added that a player, a character or a post can be put in.
- **A response never proves a private fact.** Nothing is sent or computed from anything but the reader's own scroll.
- **The fiction may lie; the log never does.** The log is untouched.
- **KayfaBB never knows which instance it runs.** Engine only: the spring is a feel token with engine defaults, and an
  instance may override it through `glass.json` (`GlassMotion`), the interface it already has. No instance file
  changes.
- **Weigh a design at the scale of a busy instance.** One listener and one loop whatever the page holds; only pieces
  near the view are written; nothing runs once the spring rests.
- **Portable by construction.** No SQL and no vendor client. The spring is a pure TypeScript module.
- **A setting that changes shape lands over two releases.** Not a seeded setting: the feel's tokens are code and
  `glass.json`, not rows the functions read.

## 4. Open

Nothing. Shadows are #1969.
