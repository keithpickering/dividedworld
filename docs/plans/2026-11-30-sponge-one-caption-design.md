Record, written 2026-11-30.

# The sponge's one caption: design and plan

Decided with the owner on 2026-11-30, while building the sponge's sounds
(`docs/plans/2026-11-30-whoops-graffiti-sounds-design.md`, PR #1401). It changes how those sounds are captioned, and adds
one rule to the engine's caption stack.

## The problem

The sponge's sound is one thing, a hand cleaning, made of layers: the scrub takes, the drag, the swipe, the suds and the
drips. Each had its own caption ("Sponge scrubs", "Sponge drags", "Sponge swipes", "Suds pop", "Sponge drips"), so a
scrub filled the caption stack with lines flying in and out as the layers rose and fell. Steel Chair's landings
showed the cure: one shared caption, "Clatter", that counts up on a single line
(`docs/plans/2026-11-29-shorter-captions-design.md`).

Shared words alone are not enough here. The stack merges two lines only when their words and ink match, and it keeps a
loop's held line apart from a one-shot's said line. So with one set of words, the loops would share one held line while
the takes counted up on a second line beside it.

## What was decided

1. **One caption for the sponge: "Sponge scrubs".** The takes, the drag, the swipe, the suds and the drips all say
   "Sponge scrubs", in `var(--kb-salty)`. Whoops!'s "Ink squelches" (the goop, which the author's pen also makes) and
   "Ink splats" (a distinct moment) keep their own lines.
2. **The hook holds the line.** `useSponge` holds the sponge's caption while the sponge makes any sound, and releases
   it once the sponge has been quiet for a take's length. It also releases the caption at the idle stop and on unmount.
   The loops' own holds share the line, since their words match.
3. **The engine: a say folds into a held line with the same words.** In `engine/ui/audio/captions.ts`, a `say` whose
   words and ink match a held line adds no line and no count, because the held line already says it. The first say
   folded into a held line announces its words once to the live region, since a held line announces nothing of its own.
   A screen reader therefore hears "Sponge scrubs" once per scrub, rather than nothing or a count. This rule names no
   card.
4. **The engine: a caption can be held by slot.** `SoundPlay` gains `holdCaption(key, id)` and `releaseCaption(id)`.
   They hold and release a slot's caption (words and ink) without playing it, beside the existing `caption(key)`, which
   says a slot's caption without playing it.

*Weighed:*
- **The same words with no engine change.** It gives two lines, one held and one counting.
- **The goop joining.** The pen's goop would then read as the sponge while the author writes.

## Within the rules

- **The layers.** The engine's two changes name no card. The words and the hold are Divided World's.
- **The masks.** No response, payload, event or timing is added. The line is held only on the screen of the hand that
  moves the sponge.
- **Ways out.** A held line ends at its release. The hook releases it when it falls quiet, at the idle stop and on
  unmount, after which no late call can hold it again.
- **An accessible path.** The captions are the forum's own accessibility. One steady line is easier to read than
  several flying in and out, and the live region still announces the scrub.

## Plan

1. **The engine** (`engine/ui/audio/captions.ts`, `engine/ui/audio/sound.ts` and their tests). Tests first:
   - A say whose words and ink match a held line adds no line and no count. The first such say announces its words
     once, and later ones announce nothing.
   - A say that matches a held line's words but not its ink is a line of its own.
   - Once the hold is released, a say is a line of its own again.
   - `holdCaption(key, id)` holds the slot's words and ink, and `releaseCaption(id)` releases them. Each is a no-op for
     an unknown key in production and throws in development, as `caption(key)` does.
2. **The instance** (`instances/divided-world/ui/sounds.ts` and `ui/index.test.tsx`;
   `instances/divided-world/cards/sponge/useSponge.ts` and its test). Tests first:
   - The five sponge loops' slots, and the takes', caption `SCRUB`.
   - A scrub on the real caption store shows one line, "Sponge scrubs", while the takes and the loops play.
   - The line is released once the sponge is quiet, at the idle stop and on unmount.
   - After unmount, a late move holds nothing.
