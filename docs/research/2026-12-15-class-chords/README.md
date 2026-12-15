# Class chords: a bench

Record, written 2026-12-15.

A prototype asked for by the owner on 2026-12-15, while the glass's interface sounds were being built (PR #1725):
"Wondering if we can experiment (prototype) some more refined reaction commit noises for the separate classes, based on
these chords. These are anchored to a C root but we should probably use whatever the existing sounds are tuned to. I
figure can pick 3-4 notes and play them sequentially/quickly for a satisfying noise. This may also be applicable to
some of the noises in the turn/reveal stories planned but unbuilt. All hypothetical at this point".

`bench.html` opens in a browser by itself. It holds no engine code and imports nothing. Its synth is the glass bench's
(`docs/research/2026-12-14-glass-sounds/bench.html`), copied: the struck pane, the click, air, the thump and the room.

## The chords

The owner's, written on C. The glass is tuned to D (every pitched cue is a note of D major pentatonic, and a landing's
note sits between D4 and B4), so the bench moves each chord to D and opens with its root on D4.

| Class | Chord | On C, as written | On D |
| --- | --- | --- | --- |
| Face | add9 | C E G D | D F♯ A E |
| Heel | minor major 7th | C E♭ G B | D F A C♯ |
| Jabroni | add♭2 | C D♭ E G | D E♭ F♯ A |
| Technician | 6/9, no 5th | C E A D | D F♯ B E |
| Tweener | 7♯9, no 5th | C E B♭ D♯ | D F♯ C E♯ |
| Lurker | augmented | C E G♯ | D F♯ A♯ |

## What it plays

For each class: **Land** (the reaction's commit: the landing's impact, then the chord a strike at a time), **Press**
(the press's click and the first two strikes, short) and **Reveal** (a guess at a Turn or a reveal: air in, a low root,
the chord slow and long, then all of it struck together an octave up). A last panel plays the four landings as #1725
has them, by quadrant, to hear against.

## What it lets the owner choose between

- **Gesture**: each class's own shape, or the same chord rising, falling, in the order written, or struck together.
- **Root**: D4, D5, D3, or C4 as written.
- **Gap between strikes** (15 to 160ms, opening at 55) and **Ring**.
- **Impact**: the landing's thump, click and air in full, weighted by class, or none.
- **Sparkle**: from the chord's own notes, from the pentatonic scale as the landing has it now, or none. The
  pentatonic sparkle holds F♯, A, B and E, which sit a semitone from the Heel's F and the Tweener's C and E♯.
- **Material**, **Room** and **Volume**, as on the glass bench.

## The character shapes

- **Face**: root, fifth, ninth, then the third on top, the last strike loudest. A fanfare in open fifths.
- **Heel**: falls. The major seventh first and bright, then the fifth and the minor third (the augmented triad, coming
  down), and the root an octave low, late and heavy.
- **Jabroni**: a major triad running up to the octave, a beat late to it, where the flat second is struck with the
  root.
- **Technician**: root, third and two stacked fourths, even in time and level, a little quick, nothing accented.
- **Tweener**: root, flat seventh, then the major third and the sharp ninth in the same instant.
- **Lurker**: no impact. Three major thirds, each softer and slower, and one more further up, nearly silent.

## What it does not settle

- **Whose class.** A landing is heard only by the player who pressed. The bench assumes the chord is the reacting
  character's own class, which its player already knows. A sound chosen by the class of the post's author would prove a
  private fact ("A response never proves a private fact" in `CLAUDE.md`), and so would any of these played to anyone
  else before a reveal makes the class public.
- **The quadrant.** #1725's landing takes its note from the reaction's quadrant. Whether a class chord replaces that,
  or the quadrant moves the chord (its register, its inversion, its impact), is not tried here.
- **The engine boundary.** The engine's cues carry a quadrant, a step, a feel and a side, and no class; a cue varied by
  class is a new variant for a design to add.
- Levels against the rest of the set, captions, and the files: a build would render the chosen shapes in
  `instances/divided-world/ui/sounds/glass/make.mjs`, as it does the others.

The bench was checked for running without an error in Chromium; nobody has listened to it.

## The owner's first hearing, 2026-12-15

"I like all of these. To clarify, for reactions it's more about the quadrant (hype, heat, groan etc) so there may not
necessarily be a use for all of these, but I want to use the ones that do apply".

Each quadrant is the one a class earns from (`instances/divided-world/classes/`), so four chords apply to a reaction:

| Quadrant | Class that earns from it | Chord |
| --- | --- | --- |
| Hype (`excitedPositive`) | Face | add9 |
| Heat (`excitedNegative`) | Heel | minor major 7th |
| Calm (`calmPositive`) | Technician | 6/9, no 5th |
| Groan (`boredNegative`) | Jabroni | add♭2 |

The Tweener's and the Lurker's chords have no quadrant and wait for a Turn or a reveal. The bench gained a first panel,
Reactions by quadrant, with each quadrant's Press and Land beside the same quadrant's in #1725, and a button that plays
the four in turn. This settles two of the questions above: the sound is chosen by the pressed kind's quadrant, which
the instance's public list gives, so no class is read; and the engine's cues already vary by quadrant, so a build
changes only what `make.mjs` renders for `press-*` and `land-*`.

## The owner's second hearing, 2026-12-15

The four quadrant chords went into the glass sounds build (#1725), and the owner asked for the chords in the plan for
the Turn and reveal stories too (the event band, #1723), whose hit is one steel strike at a stand-in pitch for each
class. Asked whether that hit should be the chord in steel, the steel with glass over it, or the bench's Reveal:

"Let's try steel - the pattern I've been trending toward is the Board is made of Metal, the Glass is made of, you know.
So putting a more gamelike Glass-themed interruption in the board, befitting the interruptive nature of the act, seems
to earn a slightly more metallic edge to the voice".

The bench gained a last panel, The event band's hit, in steel. It copies the band's sub, its struck steel (six
partials, 1, 2.76, 5.4, 8.93, 13.34, 18.64, with the hammer's thud) and its darker room from
`docs/research/2026-12-14-event-band/hype-card.html`. For each class, **Chord** is the sub under the first strike,
weighted by class, and the class's shape struck in steel, the first strike the loudest and longest; **As planned** is
#1723's hit. It lets the owner choose the steel's root (D3, D2 or D4), how far the gap is stretched for the heavier
voice (1.7 times as it opens), and whether glass sounds over the steel: nothing, the chord struck together in glass
after the last strike, or each strike doubled in glass an octave up. Nobody has listened to it.
