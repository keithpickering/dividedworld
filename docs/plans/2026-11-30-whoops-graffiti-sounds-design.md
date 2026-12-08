Record, written 2026-11-30.

# The sponge's sounds, for Whoops! and Graffiti: design

Designed with the owner on 2026-11-30, by ear: a working version was built in Storybook and changed round by round as
the owner listened. The plan is `docs/plans/2026-11-30-whoops-graffiti-sounds-plan.md`. The cuts, and how each was
made, are in `docs/research/2026-11-30-whoops-sounds/`.

## 1. The problem

Whoops!'s sponge is silent. A reader scrubs ink off a post with it, slowly or hard, back and forth or in long sweeps,
and nothing is heard. Graffiti's wall is scrubbed with the same sponge and is silent too. The owner supplied six
recordings: a sponge scrubbing back and forth, a sponge dragged slowly, soap bubbles popping, thick goop smeared
around, a sponge dripping, and (from the same goop take) a splat.

A hand on a sponge moves at any speed, in any shape, for as long as it likes. A fixed sound per action cannot follow it:
the sounds have to read the motion.

## 2. What was decided

### 2.1 The sounds

| Key | File | Kind | Caption | `level` | Heard on |
|---|---|---|---|---|---|
| `sponge.scrub-slow-1` to `-6` | `sponge-scrub-slow-1.mp3` to `-6` | once | Sponge scrubs | 1 | Whoops!, Graffiti |
| `sponge.scrub-fast-1` to `-4` | `sponge-scrub-fast-1.mp3` to `-4` | once | Sponge scrubs | 0.5 | Whoops!, Graffiti |
| `sponge.drag` | `sponge-drag-loop.mp3` | loop | Sponge drags | 0.5 | Whoops!, Graffiti |
| `sponge.swipe` | `sponge-swipe-loop.mp3` | loop | Sponge swipes | 0.7 | Whoops!, Graffiti |
| `sponge.pops` | `sponge-pops-loop.mp3` | loop | Suds pop | 0.25 | Whoops!, Graffiti |
| `sponge.drips` | `sponge-drips-loop.mp3` | loop | Sponge drips | 0.3 | Whoops!, Graffiti |
| `whoops.goop` | `whoops-goop-loop.mp3` | loop | Ink squelches | 0.4 | Whoops! |
| `whoops.splat` | `whoops-splat.mp3` | once | Ink splats | 0.6 | Whoops! |

Every slot is on the game bus. Every caption's ink is `var(--kb-salty)`: the sponge is Whoops!'s tool, and Whoops! is a
Salty card; Graffiti borrows the sponge as it borrows its cursor. The levels are the owner's audition's, except the
drips', which is a starting point (section 5).

The sponge's slots are shared by the two cards, keyed `sponge.*`, not one set per card (weighed in section 3).

### 2.2 How the sponge reads a hand

A small pure module, the voice, takes the hand's moves (px of the post's box, with their times) and a frame's length,
and says what to play. It knows nothing of the DOM or the mixer, so the whole rule is tested without either. It reads
three shapes of motion.

**Back and forth: the scrub takes.** A take plays at each sharp turn of a quick hand, and only then.

- A turn is a move heading back against the last `WINDOW_PX` (40 px) of the path: the cosine between the move and the
  window's summed heading is below `TURN_COS` (−0.5, a turn of more than 120 degrees), and the window holds at least
  `TURN_PX` (14 px). A sweeping curve, a circle or a figure 8 is never a turn, because the window bends with it. After a
  turn, the move that turned starts the next window.
- The stretch since the last turn is timed (the first move of a stroke counts as `FIRST_MOVE_MS`, 16 ms, so it has a
  speed). A turn plays a take only when the stretch was at `SCRUB_PX_S` (250 px a second) or more: a fast take at
  `FAST_PX_S` (600) or more, a slow take below. A slower turn is part of a trail and plays nothing.
- Each kind's takes go round in order (the six slow, the four fast), so the same take never plays twice running.
- Each take plays at its own pitch (section 2.3).
- A stroke's start and a long stroke that never turns play no take. The owner found those takes "stop making sense" in
  a figure 8: they made back-and-forth noises for a hand that was not going back and forth.

**Along: the drag and the swipe.** Two loops follow the hand's speed.

- The drag is a slow trail's: its target is `speed / DRAG_FULL_PX_S` (250 px a second), at most 1.
- The swipe is a forceful one's: it rises from 0 at `SWIPE_FROM_PX_S` (250) to 1 at `SWIPE_FULL_PX_S` (700), and the
  drag gives way to it as it does (the drag's target is multiplied by one minus the swipe's).
- The speed they follow is smoothed: each frame it moves toward the frame's own speed by `1 − exp(−ms / SPEED_TAU_MS)`
  (40 ms), and below `STILL_PX_S` (10 px a second) it is 0. Measured with moves arriving every fourth frame, the swipe
  held between 0.82 and 0.92 smoothed, and wobbled from 0.46 to 0.64 unsmoothed.

**A take takes over.** While a take sounds, the drag and the swipe are silent, so a steady scrub is its takes alone (the
owner: the quick scrubs "can play over the slow drag one - should make these independent"). The silence lasts the
take's own length, `SLOW_TAKE_MS` (470 ms) or `FAST_TAKE_MS` (260 ms) divided by its rate. It ends early once the hand
has gone `ALONG_PX` (120 px) without turning, longer than a scrub's stroke, so a forceful move after a scrub brings the
swipe back at once (the owner: a forceful move that was not a scrub "defaults to no noise at all instead of the swipe").

**The suds.** A loop whose level fills by the distance washed (`POP_FILL_PX`, 500 px, fills it) and drains with a
time constant of a third of `POP_DRAIN_MS` (1,200 ms) once the hand stops, as the bubbles thrown up go on popping.

**The drips.** A loop heard while the drawn sponge cursor is over the post and the sponge is not being scrubbed: the
cursor already sheds drips there. Its target is 1 while the sponge shows, times one minus the louder of the drag and
the swipe, and 0 while a take holds them silent; so it fades under any movement loud enough to be heard and comes back
when the hand rests. It rises over `DRIP_IN_MS` (300 ms) and falls over `DRIP_OUT_MS` (200 ms). The drawn cursor shows
only for a mouse on a fine pointer (`cursor.ts`'s `canAct`), so a finger or a pen hears no drips, as it sees none.

**The ink (Whoops! only).** The goop follows the speed of the sponge while it is over ink, and of the author's pen as
it writes (full at `GOOP_FULL_PX_S`, 500 px a second); bare post makes no goop. The splat plays when the author's pen
is lifted quickly enough to throw drops (the `drops` a stroke already counts). The owner, on Graffiti: "without the
'goop' noise unless they are baked together". They are not: the goop is a loop of its own, so Graffiti has none.

**Everything else is heard over bare post as over ink.** The takes, the drag, the swipe, the suds and the drips play
whenever the sponge is out and moving (the owner: they "should play as long as the sponge is out and being scrubbed,
even if it's against bare post").

Every loop but the suds moves toward its target over `ATTACK_MS` (40 ms) rising and `RELEASE_MS` (150 ms) falling, so a
jerky hand does not crackle. A level below 0.01 with a target of 0 is 0.

### 2.3 Pitch: the engine's `rate`

The owner, on a rapid scrub: it "repeats noises, hard to avoid when only so many exist - minor pitch variations ...
would likely help". So each take plays at a rate within `PITCH_CENTS` (80 cents, a little under a semitone) of 1, at
least `PITCH_STEP_CENTS` (25 cents) from the last take's, so two takes running never sound alike.

The mixer had no rate control. It gains one: `Mixer.play` and `SoundPlay.play` take an optional `rate`, the speed the
file plays at, its pitch moving with it as a tape's does. The source's `playbackRate` is set to it, and the voice's
ramps, its natural end and the `lengthMs` it answers are those of the file as heard at that rate, so a group's fades
and a caption's length stay right. A rate that is not a finite number above 0 is read as 1, as a gain is. A context
whose sources have no `playbackRate` plays at 1. Loops have no rate. This is engine code, and names no card.

### 2.4 Graffiti

Graffiti's wall is scrubbed by the same hand and the same sponge cursor (`cards/graffiti/Effect.tsx` already shares
Whoops!'s cursor, suds and touch rules). It gets the sponge's sounds through the same hook, with the goop off. Its
`throwSuds` is where a move is heard, as Whoops!'s is; it does not know whether paint was under a move, and needs not,
since only the goop asks. Graffiti's draw mode (the spray can, `Compose.tsx`) is not the sponge and makes no sound here.

### 2.5 One hook for both cards

The voice and its loops live in one shared place, `instances/divided-world/cards/sponge/`: `voice.ts` (section 2.2) and
a hook, `useSponge`, that each Effect calls. The hook plays the takes and drives the loops, and an Effect only tells it
what the hand did: a move, a pen's move, the end of a stroke, and whether the sponge cursor is showing.

A post holds no loop until the hand first moves or hovers there. The hook then starts each loop and runs a frame loop
while any is above 0 or the sponge shows. A loop held at 0 for `IDLE_MS` (1,000 ms) is stopped and forgotten, as
Autocorrect's are (`docs/plans/2026-11-30-autocorrect-sounds-design.md`, section 2.4), and every loop is stopped when
the Effect unmounts. Loops play in no mixer group, since a loop in a group replaces the group's other voices. The takes
play in the group `sponge.scrub` with `voices: 2` and a 40 ms cross-fade, so a quick turn does not cut the last take
dead and no more than two takes sound at once on a page.

### 2.6 The keyboard

"Hold to scrub" (and Graffiti's author's "Wash") sweeps the sponge along each line at the hand's pace. It moves through
the same `throwSuds`, so it is heard: as the drag and the swipe at its speed, with the suds, and never as takes, since a
sweep never turns back. Each line ends the voice's stroke, so the jump to the next line's start is not heard as a turn.

### 2.7 Reduced motion

Sound is not motion. Under reduced motion the suds and the drips are not drawn, but every sound still plays: the hook is
told each move before `throwSuds` returns for reduced motion, and the hover follows the cursor shown, not the drips
drawn.

## 3. Weighed

- **One fixed sound per stroke.** Cannot follow a hand that scrubs for a tenth of a second or ten seconds. The voice
  reads the motion instead.
- **A take at a stroke's start and every 180 px of a long stroke.** Built first; the owner found it played
  back-and-forth noises through a figure 8. Takes now play only on turns.
- **A turn judged against the whole stretch since the last take, at a looser angle (cosine below −0.2).** A wide curve
  read as a turn. The 40 px window and the 120-degree turn fixed it; the tests trace a figure 8, a circle and a straight
  line at speed and hear no take.
- **Takes and the drag together.** The owner heard the quick scrubs play over the slow drag. They now take turns.
- **A flat 450 ms silence after every take.** A forceful move after a scrub fell silent. The silence is now the take's
  length, and ends after 120 px along.
- **The loops following each frame's raw speed.** A frame with no pointer event in it dipped them. Smoothed (section 2.2).
- **The swipe as the drag a quarter or a half again as fast, brightened, in a room.** Two of three candidates the
  owner heard. The chained slow strokes in a small room won.
- **Pitch by shipping more files, each take pre-pitched.** More bytes, and the variety is fixed. The mixer's `rate`
  gives every play its own pitch for one engine option.
- **One set of slots per card** (`whoops.scrub-*`, `graffiti.scrub-*`), each in its card's ink. Twice the slots and
  the same files; the sponge is one tool. Shared `sponge.*` slots, in the sponge's card's ink.
- **The goop on Graffiti.** The owner kept it off.
- **The drips in the cursor module**, beside the drips it draws. `cursor.ts` is not React and holds no sound; an Effect
  already knows when it shows the sponge, and only the post under the pointer does, so the hook takes it from the Effect.

## 4. The rules

- **The layers.** The engine gains `rate` on `Mixer.play` and `SoundPlay.play` (`engine/ui/audio/`), which names no
  card. The rest is Divided World's: the files and slots in `instances/divided-world/ui/sounds.ts`, the cards' `sounds`
  lists in `instances/divided-world/ui/cards/whoops/ui.ts` and `.../graffiti/ui.ts` (which the engine warms), and the
  voice, the hook and the two Effects under `instances/divided-world/cards/`. The engine's `useSound` interface carries
  them.
- **The masks.** Every sound plays only on the screen of the hand that moves the sponge, from that hand's own moves and
  its own cursor. Nothing is sent, read or timed that was not before: a reader's scrub stays on their screen, and the
  author's wash is saved as it is today. No sound plays when another player's save arrives.
- **Ways out.** No state is added that a player, a character or a post can be put in. Every loop falls silent when the
  hand stops or leaves, is stopped a second later, and is stopped when the post leaves the page. Game sounds off, in
  Settings or a Lens, silences them all, and the captions remain.
- **An accessible path.** The sounds are captioned on the caption stack, as every game sound is, and the keyboard's
  sweep is heard. They make no obstacle easier or harder, and the scrub's pace is unchanged.
- **Two worlds.** No screen changes. The captions are the glass's existing stack.
- **Weighed at a busy instance.** The cost grows with the posts under a hand, not the posts on the page: at most five
  loops for the post being scrubbed or hovered (four on Graffiti), none for a post nobody has touched, each stopped a
  second after it falls silent, and at most two takes sounding on a page. The voice's work is a few arithmetic steps a
  move and a frame.

## 5. Open

- The drips' `level` (0.3) and their caption were not auditioned: the owner judged the drips simple enough to go
  without another round. Every other number in section 2 is the audition's. Each is a named constant, so the owner can
  tune it in the Whoops! and Graffiti Storybook stories with the toolbar's "Game sounds on".
- Whether the drips, which play whenever the sponge cursor is over a post's ink or wall, are better uncaptioned or
  captioned less often. The engine captions every game sound, so a change would be the engine's, and is not made here.
- The splat (a quick lift of the author's pen) was built in the audition but seldom heard; the owner can judge it in
  the Whoops! stories.
