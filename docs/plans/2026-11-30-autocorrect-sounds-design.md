Record, written 2026-11-30.

# Autocorrect's sounds: design

Designed with the owner on 2026-11-30. The plan is `docs/plans/2026-11-30-autocorrect-sounds-plan.md`. The cuts, and
how each was made, are in `docs/research/2026-11-30-autocorrect-sounds/`.

## 1. The problem

Autocorrect's masking tape (`docs/plans/2026-11-11-autocorrect-tape-design.md`, refined by
`docs/plans/2026-11-20-autocorrect-feel-design.md`) is silent. A reader peeks under a strip and the author peels it
off, picks a corner, tears it and rolls it back down, and none of it makes a sound. The owner supplied three masking
tape recordings. Seven cuts from them were auditioned and kept.

The tape is moved by a hand, at the hand's speed, for as long as the hand likes. So a fixed-length sound played once
per action cannot match it. A drag of a tenth of a second and one of ten seconds need different sounds.

## 2. What was decided

### 2.1 The sounds, and what plays them

| Key | File | Kind | Caption | Plays |
|---|---|---|---|---|
| `autocorrect.peek-slow-start` | `autocorrect-peek-slow-start.mp3` | once | Tape lifts | A peek begins slowly. |
| `autocorrect.peek-fast-1`, `autocorrect.peek-fast-2` | `autocorrect-peek-fast-1.mp3`, `-2.mp3` | once | Tape lifts | A peek begins quickly, the two takes in turn. |
| `autocorrect.peek` | `autocorrect-peek-slow-loop.mp3` | loop | Tape lifts | While a peek is pulled up or lowered by a hand or a key. |
| `autocorrect.settle` | `autocorrect-peek-slow-loop.mp3` | loop | Tape sticks back down | While a let-go peek lays itself back down. |
| `autocorrect.pick` | `autocorrect-pick.mp3` | once | A corner of tape lifts | The author's pick is up (the `picked` event). |
| `autocorrect.peel` | `autocorrect-roll-loop.mp3` | loop | Tape peels away | While the author's peel line moves. |
| `autocorrect.unroll` | `autocorrect-roll-loop.mp3` | loop | Tape presses back down | While a roll is pressed back down. |
| `autocorrect.tear` | `autocorrect-tear.mp3` | once | Tape tears | The tape tears (the `torn` event). |

Two files are each used by two slots, with their own key, caption and `level`. The manifest has one entry for each
file, and `slot` reads a file's measurement by its name, so this needs nothing new.

**The peek: a start chosen by speed, then a loop** (the owner chose this over a loop driven by speed alone, with a fast
take fired on any burst, and over one sound per peek with no loop). When a peek begins, the start is chosen once the
peek has lifted `DECIDE_PX` (24 px) or `DECIDE_MS` (80 ms) has passed, whichever comes first. If its speed over that
stretch is at least `FAST_PX_S` (400 px a second), a fast take plays, alternating the two. Otherwise the slow start
plays. The slow loop then fades in over `LOOP_IN_MS` (300 ms) so it does not double up with the start.

**The peel** plays the pick at the moment the corner is up, the roll loop while the peel line moves, and the tear on a
tear. A roll that falls at a tear is covered by the tear's sound. A roll that falls because its stretch was peeled to
the end has no sound of its own: the peel loop drops away as the line stops.

**Unrolling** is the roll loop, softer (`level` 0.6; the owner chose this over the same loop at the same level, and
over silence). It reads as the peel's quieter reverse.

**The lay-down.** A let-go peek that lays itself back down plays the slow loop, faint (`level` 0.35), following the
lay-down's speed (the owner chose this over silence). Under reduced motion the lay-down is instant, so it is silent: a
loop driven by one frame's jump would be a blip.

### 2.2 Speed drives the loops

Each frame, the hands say how far tape moved since they were last asked (`Hands.travel()`, the way `drain()` hands
over events): how far a peek was pulled or lowered by a hand or a key, how far a peek laid itself down, how far a peel
line moved, how far an unroll moved, and how many peeks began. A small pure module, `voice.ts`, turns that and the
frame's length into a gain for each loop and the one-shots to play. Neither knows about the DOM or the mixer, so the
whole rule is tested without either.

A loop's target gain is its speed over the speed at which it is at full volume, clamped to 0 to 1:

| Loop | Full volume at |
|---|---|
| peek | `PEEK_FULL_PX_S` (300 px a second) |
| peel and unroll | the card's `pace` setting (the line's own top speed, 90 px a second by default) |
| lay-down | the card's `peekSettle` setting |

The gain moves toward its target smoothly, rising over `ATTACK_MS` (40 ms) and falling over `RELEASE_MS` (120 ms), so
a jerky hand does not make the loop crackle. A frame with no travel (a hand held still, or the frame loop stopping
because the hands are no longer busy) aims every loop at 0.

The `level`s are starting points, tuned by ear: `peek` 0.9, `settle` 0.35, `unroll` 0.6, and 1 for the rest. The cut
the owner chose for the peek loop was about −27 LUFS when heard. The manifest's measurement will bring it up to its
peak, which is about 2 dB louder, so 0.9 is close to what was heard and 0.8 would match it.

**Weighed.** The loops' playback rate following the speed, like a scrub: the mixer has no rate control, and a tape's
sound does not rise in pitch when pulled faster. A one-shot for every few pixels moved (grains): a busy hand would
fire tens of plays a second through the caption stack.

### 2.3 The keyboard

The keyboard's peek, peel and unroll move tape at a steady speed through the same hands, so they get the same sounds
with no code of their own. A key pick plays the pick sound and still says "Picked. Keep holding to peel." in place of
the buzz: the sound is not the buzz's stand-in, and the words are what a screen reader needs.

### 2.4 Loops are made only when tape moves

A post holds no loop until its tape first moves. The Effect then starts each loop it needs, keyed by post and loop, and
stops one that has been silent for `IDLE_MS` (1,000 ms). It stops all of them when it unmounts. A page of many taped
posts therefore holds loops only for the post under the hand, and for any still laying a peek back down.

Every loop and one-shot plays with no mixer group. A loop in a group replaces every voice in it
(`docs/plans/2026-11-20-sound-stack-design.md`, section 2.1), so the peek loop would cut off its own start take. The
one-shots play in the group `autocorrect` with `voices: 2`, so a fast take, a pick and a tear can overlap, and no more
than two of the card's one-shots ever sound at once on a page.

### 2.5 The cuts

The scratchpad they were made in does not survive a session, so the design PR commits the seven cuts under
`docs/research/2026-11-30-autocorrect-sounds/`. The build moves them into `instances/divided-world/ui/sounds/`
(`git mv`), credits them in `sounds.json` as ElevenLabs Sound Effects with the license text the other ElevenLabs
files carry and maker "Divided World", and measures them with `tools/measure-sounds.mjs`.

The three shortest cuts are under the 400 ms that `ebur128` needs for an integrated reading. They measure at
−70 LUFS, so `gainOf` brings them to their −1 dBFS peak. The owner heard them at that level and kept it.

## 3. The rules

- **The layers.** All of it is Divided World's: the files and slots in `instances/divided-world/ui/sounds.ts`, the
  card's `sounds` list in `instances/divided-world/ui/cards/autocorrect/ui.ts` (which the engine warms), and the
  hands, the voice and the Effect in `instances/divided-world/cards/autocorrect/`. The engine's `useSound` interface
  carries them, unchanged.
- **The masks.** Every sound plays only on the screen of the hand that moves the tape, from that hand's own moves. A
  reader's peek was never sent anywhere, and the author's peel is saved as it is today. No sound plays when another
  player's save arrives. Nothing new is sent, read or timed.
- **Ways out.** No state is added that a player, a character or a post can be put in. Every loop goes silent when the
  tape stops and is stopped a second later. Game sounds off, in Settings or a Lens, silences them all, and the
  captions remain.
- **An accessible path.** The sounds are captioned on the caption stack, as every game sound is, and the keyboard
  hears what the hand does. They make no obstacle easier or harder.
- **Two worlds.** No screen changes. The captions are the glass's existing stack.
- **Weighed at a busy instance.** The cost grows with the posts whose tape is moving, not the posts on the page: at
  most four loops a post while its tape moves, none for a post nobody has touched, and two one-shots a page.

## 4. Open

- Every number in sections 2.1 and 2.2 (the start's thresholds, the speeds for full volume, the attack and release,
  the levels) needs a listen on a device, which a build session cannot do. Each is a named constant so the owner can
  tune it in the Autocorrect Storybook stories.
- Whether a roll falling at a stretch's end wants a sound of its own. The owner can tell once the rest is heard.
