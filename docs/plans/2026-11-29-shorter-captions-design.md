Record, written 2026-11-29.

# Shorter sound captions: design

Decided with the owner in a design session on 2026-11-29. The plan is `docs/plans/2026-11-29-shorter-captions-plan.md`.
It changes the words of Divided World's sound captions and nothing else. The caption stack's store, its look, its
counts and its announcements (`engine/ui/audio/captions.ts`, `engine/ui/audio/Captions.tsx`,
`docs/plans/2026-11-20-sound-stack-design.md`) are unchanged.

## Why

Steel Chair plays a hit and then a landing for every object it throws, and a brawl throws several at once, so its
captions arrive in quick succession. "A fire extinguisher clunks to the floor" is too long to read before the next
caption pushes it out. The stack shows at most three lines and counts a repeat on the line already showing it
(`×N`) only when the words and the ink match exactly. So five objects with five different landing captions fill the
stack and push lines out, where a shared landing caption would count up on a single line.

## What was decided

1. **Short phrases, not onomatopoeia.** A caption keeps its own subject and verb and drops the articles, the
   adjectives and "to the floor". A caption that is already short stays as it is.
   *Weighed:* bare onomatopoeia in the style of Valve's subtitles ("CLANG!", "FSSSHHH"), which the owner first chose
   for every effect sound. With the full list in front of them, the owner judged several of the words less clear
   than the captions they replaced ("Drumroll" and "The audience laughs" are already short, plain and clear), and
   chose shorter versions of the existing phrases. Onomatopoeia in square brackets, and a "source: sound" form
   ("CHAIR: CLANG!"), were also weighed.
2. **The landings merge; the hits name the object.** Whatever was thrown (chair, can or ladder), its landing, and the
   lid landing after a can, are all captioned "Clatter". They share the ink `var(--kb-salty)`, so a brawl's landings
   count up on one line ("CLATTER ×4") and the screen reader hears "Clatter, 4 times". The extinguisher's landing is
   a different and heavier take, and is "Clunk". Every hit still names what was thrown, so a reader with the sound
   off still learns what hit the post. *Weighed:* naming the object on every landing as well (more lines in a brawl,
   each counting its own repeats). The owner asked for the brawl's clatters to merge.
3. **The words.**

   | Sound | Was | Is |
   |---|---|---|
   | `steel-chair.hit` (the chair) | A steel chair clangs | Chair clangs |
   | the can's hit (the chair's take, `hitCaption`) | A trash can bangs | Can bangs |
   | the ladder's hit (the chair's take, `hitCaption`) | A ladder clangs | Ladder clangs |
   | `steel-chair.extinguisher-hit` | A fire extinguisher thunks | Extinguisher thunks |
   | `steel-chair.settle-1`…`4` (the chair's and the can's landing) | A chair clatters to the floor; for the can, A trash can clatters to the floor | Clatter |
   | `steel-chair.can-settle-1`, `2` (the lid) | A trash can lid clatters down somewhere | Clatter |
   | `steel-chair.ladder-settle-1`, `2` | A ladder clatters to the floor | Clatter |
   | `steel-chair.extinguisher-settle-1`, `2` | A fire extinguisher clunks to the floor | Clunk |
   | `steel-chair.extinguisher-hiss` | A fire extinguisher hisses | Extinguisher hisses |
   | `its-curtains.whoosh` | Curtain whooshes open | Curtain whooshes |
   | `below-the-fold.open` | A heavy metal door creaks open | Door creaks open |
   | `below-the-fold.close`, `below-the-fold.slam` | A heavy metal door slams shut | Door slams |

   Unchanged: the laugh track's ("The audience laughs", "cheers", "boos", "titters", "goes “ooh”", "murmurs"; "A
   grumble rises"), It's Curtains' "Drumroll", "Cymbal crash" and "Ta-da!", and Tune It Out's bracketed channel and
   clip captions, which describe what the set shows, not a single sound.

4. **The can no longer overrides its landing.** The can borrows the chair's landing takes, and they now say the same
   words for both, so the can's `settleCaption` goes. Its `hitCaption` stays.

## Within the rules

- **The layers.** Only Divided World's content changes: `instances/divided-world/ui/sounds.ts` and Steel Chair's
  effect. The engine names no card and no caption, and is untouched.
- **The masks.** No response, payload, event or timing is added. A caption's count is still a count of the sounds that
  page played, and merging the landings makes it count across objects on the reader's own page, which reads nothing
  private.
- **Ways out.** No state is added. A said line still ends by itself.
- **An accessible path.** The captions are the forum's own accessibility. Shorter words, and one counted line in place
  of several pushed out, make them easier to read, and the live region announces the same words.
- **Two worlds.** The stack is the glass. Its look is unchanged.
- **Copy.** The captions name sounds, in American English, and still say nothing about what the effect will do.
- **A busy instance.** Unchanged: the stack shows at most three lines and holds a timer for each line, whatever the
  number of plays.

## Open

Nothing.
