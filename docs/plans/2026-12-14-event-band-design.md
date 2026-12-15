# The event band: a reveal and an announced Turn as a hype card on the glass

Record, written 2026-12-14. Designed with the owner in a design session, from two benches in
`docs/research/2026-12-14-event-band/`: `prototype.html` (a cloth banner in the House theme, from an earlier session)
and `hype-card.html` (the look this design builds). Its plan is `docs/plans/2026-12-14-event-band-plan.md`, and its
acceptance pack is `docs/plans/2026-12-14-event-band-acceptance/`.

## 1. What changes

A character's reveal (an `unmask` Act) and an announced Turn (an `announce` Act whose `what` is `turn`) are each one
line of text in a thread today: "Masked Marauder revealed: Heel" under a date row, or "Masked Marauder has Turned from
Face to Heel." beside a postbit. They are the loudest things a player can do with a mask, and they read like a log
line.

Each becomes an **event band**: a window onto the glass set in the thread between two posts, wider than the thread's
column, with the character's avatar and name as a headline, the class as a steel plate, and an entrance that tells
what happened. The reveal's reactions, which the thread does not draw today, are drawn.

Nothing changes in the database, in what either Act holds, or in who may make one.

## 2. What the owner decided

1. **The direction.** The first bench was "a good direction but the design needs more pizzazz, like we've given
   other post effects recently ... this should be a modern-styled hype screen of sorts potentially with some haze and
   glass, not necessarily because it is a meta-only element (it's not), but because it is a very wrestling-themed
   concept, which is where the glass gets its look to begin with. It's a bit of a higher level look at a character's
   presentation, so taking it slightly outside the realm of 'the board' while still reflowing the page may work well
   ... almost like Gabe's note on the Front Door." And: "less 'web 2.0 torn banner' and more 'modern video game' ...
   with some sleeker animation and maybe heavier more metallic sounds".
2. **The look** of the second bench: "I am happy with this look, other than reactions".
3. **Reactions** "can just use the regular bar and not this specialized 4-category UI". The bench's four glass buttons
   were its own invention; the band draws the thread's own `Reactions` row.
4. **The width**: past the thread's borders. Weighed: inside the column (reads as one more post), and edge to edge
   (loses the thread).
5. **The air takes the class's color.** Weighed: the house violet for every band, which makes two reveals in one
   thread look the same.
6. **The sounds**: "I like these sounds". They are built as the bench makes them (§7). The owner may replace any of
   them with a take of their own later.
7. **The hit is each class's chord, in steel, with glass over it** (2026-12-15, after the PR opened). The owner gave
   one chord for each class and heard them on `docs/research/2026-12-15-class-chords/bench.html`, a bench of the
   glass sounds build (#1725): "I like all of these", and "Let's put these into the plan for the turn/reveal stories
   too". On the voice: "Let's try steel - the pattern I've been trending toward is the Board is made of Metal, the
   Glass is made of, you know. So putting a more gamelike Glass-themed interruption in the board, befitting the
   interruptive nature of the act, seems to earn a slightly more metallic edge to the voice". And, of the steel alone
   or with glass sounding over it: "Go with glass over it".
8. **A first step, not an overhaul.** "This is a step up in interface animation in general ... some of it might be
   usable elsewhere in the interface ... We don't have to turn this into a massive overhaul, but we can use this as a
   first step to an overall improvement to glass interface animation + interface sounds." So the moves and the synth
   are built where another screen can take them (§6, §7), and the rest is #1722.

Everything below that is not in this list is the session's own choice, made from the bench the owner approved and
from the code. §11 lists what is open.

## 3. Which world

The band is **the glass, set in the board**. The two-worlds design
(`docs/plans/2026-10-29-two-worlds-design.md`, §7) keeps a character's public facts on the board, and the band shows
only public facts. It is on the glass for the owner's reason in §2, item 1: the glass's look came from wrestling, and
this is the most wrestling thing a thread holds. It is the second piece of glass that stands in the board's flow,
after the front door's note.

What follows from being glass:

- **It speaks plainly.** The glass never speaks in character. The band's own words are the kind ("Reveal", "Turn"),
  the class names, "Class not named" and when a Turn takes effect. The one in-character thing on it is the reveal's
  line, which is the player's own words in quotation marks, as a quote of a post would be.
- **Its text follows the glass's rules** (the two-worlds design, §4): Barlow Condensed at 20px or more (17px on a
  phone), on a pane, held by the contrast guard.
- **Its foot is the board's.** Reactions and "Spin thread" are the thread's own row, under the window, in the board's
  look. A player reacts to a band exactly as to a post.

## 4. What the band holds

From the bench, top to bottom:

- **The window.** An opaque ground, a window onto the instance's haze, and a seam along its top and its foot, where
  the glass meets the board.
- **The pane.** Frosted, with the pane's edge and a chamfered corner. The one light follows the pointer on it.
- **The star.** The character's avatar in a leaning frame.
- **The eyebrow.** A tag, "Reveal" or "Turn", then the Act's date and its permalink.
- **The name**, in the display face, leaning.
- **The class.** The class a reveal names, or a Turn Turns to, is a **plate**: flat paint in the class's glass color,
  with the class's pattern on a cap at its left end, so a class is never told by color alone. The class a Turn leaves
  is a **hollow plate cut in two**. A Turn that does not name the class it Turns to shows an **empty mount** that says
  "Class not named". Behind them the class's name stands huge and hollow.
- **The line.** A reveal's message, in quotation marks. A Turn has none.
- **When it takes effect**, for a Turn announced ahead of its settlement: "Takes effect at the next settlement", and
  once it has landed, "Took effect" and the date. The thread already holds each character's announced Turns with the
  Act that announced them (`ThreadPerson.turns`, from the public view `turns_announced`), which lists an ahead Turn
  only once it has landed, so the band reads the landing from there. Today's line says "It takes effect at the next
  settlement" for as long as the Act exists, which becomes untrue the next morning; the glass's copy never bluffs
  about the game, so the band says which.
- **Replay**, a quiet control on the pane, drawn only where the entrance can play.

One sentence says all of it for a screen reader, in the words today's lines use ("Masked Marauder has Turned from
Face to Heel. It takes effect at the next settlement."). The drawn parts are hidden from the accessibility tree; the
date, the permalink, Replay, the reactions and Spin are not.

## 5. The five stories

What the entrance shows depends on what the Act names. The Act's payload decides, and nothing else.

| The Act | Story | What happens |
| --- | --- | --- |
| a reveal | unseal | a sealed plate arrives; its shutters part on the class |
| a Turn naming both classes | cut and slam | the old plate stands whole, a blade crosses it, its halves slip and drain hollow, and the new plate arrives at speed and stops dead |
| a Turn naming only the class it leaves | cut and mount | the same cut, then the empty mount |
| a Turn naming only the class it Turns to | slam | the new plate arrives alone |
| a Turn naming neither | scan | an empty mount; a light runs it twice and finds nothing; the air thickens and stays |

Every story opens the same way: the window opens from its middle line while the seams' hot spot runs the width, the
star wipes in, and the name rises out of a mask. On the hit, the pane punches, a bloom in the class's color flares
behind the plate and dies, a glint crosses the plate, and the air turns to the class's color and stays. The line, the
effect and the foot come last. The whole entrance is under five seconds.

**The bloom** is the one thing here the glass language did not already allow. It draws bloom in three places, the
third being "behind what a player was just given, in gold" (`docs/plans/2026-12-03-glass-language-design.md`, §3). A
class just named is the same idea in the class's color, and it is gone at rest, so the rule that nothing blurs at rest
still holds. The owner approved the look with it.

**An old debut announcement** (an `announce` Act whose `what` is `debut`, which nothing has written since 0436) keeps
its line. So do The System's own posts, the tally and the season's reveal.

## 6. When it plays, and the moves

- **First sight.** The entrance plays once the band is framed in the view (`watchFramed`, as the card effects use)
  and has stayed framed for 300ms, once for each time the thread's page is opened. Coming back to it shows it at rest;
  Replay plays it again. A band that arrives live while the thread is open plays when it is framed.
- **One at a time.** Two bands framed together play one after the other, so their sounds never stack.
- **Motion feel.** The entrance's times are scaled by the player's motion feel: as designed on smooth, faster on
  snappy. With the feel off, or with reduced motion, the band is drawn at rest at once and Replay is not drawn; its one
  sound, the hit or the empty ring, still plays when it is framed, because sound is governed by the sound settings.
- **The moves are the glass's, not the band's.** Each step of the entrance is a named move (open from the seam, wipe,
  rise from a mask, slam, punch, glint, drain) in a module beside the glass's other motion, and the band's entrance is
  a list of beats that names them. Another glass screen can use the moves without the band (#1722).
- **Nothing is left on at rest.** A move that clips or filters clears itself when it ends, and no move transforms an
  element that holds a window of haze, because the haze's layers are placed against the viewport.

Weighed: playing every time the band comes back into view, as Steel Chair does (a thread with three Turns would ring
each time a reader scrolls up); and playing only for a band that is new since the reader's last visit (a reveal read a
day late would never play, and the first sight is the point).

## 7. Sound

Six cues: the window opening (a sub drop and air), a latch, a blade, an arrival (air falling in pitch), the hit, and
the empty ring. The hit is the class's own chord struck in steel, with the same chord in glass over it, so each class has a sound of
its own (below).

- **How they are made.** The bench synthesizes them in the page with the Web Audio API: a sine swept down for the sub,
  band-passed noise swept for air, and for steel the six inharmonic partials of a struck plate (ratios 1, 2.76, 5.4,
  8.93, 13.34, 18.64 over a root) with a short thud under them, through two feedback delays for a small dark room. The
  build writes the same sounds to WAV files with a seeded script that has no dependency, the way Laugh Track's chip
  sounds are written, so the same script gives the same bytes and a test holds that.
- **The bus.** The game's: a reveal is a game event, heard under Game sound and silent when it is off.
- **Captions.** Each is incidental. The band shows everything the sound says, so a caption adds nothing a reader
  needs, and the set of important captions (held by an acceptance test) is unchanged.
- **The instance names them.** The engine knows six cue names and a class key; the instance says which of its sounds
  each is.

**The hit.** Each class has a chord, the owner's, on D because the glass is tuned to D, and a shape: the order,
timing and weight its notes are struck in.

| Class | Chord | Notes on D | Shape |
| --- | --- | --- | --- |
| Face | add9 | D F♯ A E | root, fifth, ninth, then the third on top, the last strike the loudest |
| Heel | minor major 7th | D F A C♯ | falls: the major seventh first and bright, the fifth, the minor third, then the root an octave low, late and heavy |
| Jabroni | add♭2 | D E♭ F♯ A | a major triad up to the octave, a beat late to it, where the flat second is struck with the root |
| Technician | 6/9, no 5th | D F♯ B E | root, third, two stacked fourths, even, a little quick |
| Tweener | 7♯9, no 5th | D F♯ C E♯ | root, flat seventh, then the major third and the sharp ninth in the same instant |
| Lurker | augmented | D F♯ A♯ | no impact: three major thirds, each softer and slower, and one more further up, nearly silent |

The sub lands with the shape's first strike, which is on the hit; the rest of the shape rings after it. The steel is
rooted on D3, an octave under the glass, and the gaps are 1.7 times the glass's, for the heavier voice: both are the
values the bench opens on, and the session's choice. Once the last strike has sounded, the whole chord is struck
together in glass, softly, an octave above the steel. The Lurker's hit has no sub.

Weighed for the hit: one steel strike at a pitch of its own for each class, as first planned (the pitches belonged to
no chord); the chord in glass alone, as the reactions will have it (the owner chose steel for the band); and steel
alone (the owner chose glass over it).

Weighed: synthesizing in the page at run time, as the bench does (the mixer would hold a second way to make a sound,
and a caption, a gain and a preload are all per file); and waiting for recorded takes (the owner likes these, and a
take can replace any file later without touching the engine).

## 8. The air

The band's window is a new glass surface, `event`, with a recipe of its own in the house colors. For the air to take
a class's color, the instance may name, for a surface, a recipe for each class (a **tint**); the window asks for the
surface's recipe until the hit and for the class's tint after, and the glass already fades between two recipes. The
contrast guard reads every tint as it reads a surface's recipe, so a class's air can never put the band's text under
its ratio. A band at rest, or a story with no class to land on, stays in the house colors.

- **Only while it is near.** A window of haze draws a frame for each frame of the loop whether or not it is on
  screen. A long thread page may hold several bands, so a band mounts its haze only while it is within a screen of the
  view and plays the loop only while it is in view. Out of range it is its opaque ground.
- **The player's settings hold.** Smoke at low or off, reduced motion, high contrast (an opaque pane with a plain
  edge) and forced colors behave as on every glass surface.

Weighed: one fixed palette (§2, item 5); and painting the class's color as a flat wash over the haze (a second way to
color air that the contrast guard cannot read).

## 9. Where else the Act shows

Unchanged: the board's thread list, the profile's record rows, the postbit's "Revealed:" line, Rankings, the log, the
season's reveal, search (neither Act is indexed). The ORIGIN box of a thread spun from a band keeps today's one line:
the box quotes where a thread came from, and the entrance belongs to the thread it happened in. §11 asks the owner.

## 10. The rules

- **No player is ever stuck.** The band adds no state. A Turn announced ahead already says how it ends, and the band
  says when it has.
- **A response never proves a private fact.** The band is drawn from the Act's public payload and the thread's public
  list of announced Turns. Whether its entrance plays depends on the reader's own scrolling and settings, and is never
  sent anywhere. No payload, event or timing is added.
- **The fiction may lie; the log never does.** The band's own words are plain and true, including when a Turn took
  effect.
- **Append-only.** Nothing is written.
- **KayfaBB never knows which instance it runs.** The band, the moves, the surface and the cue names are the engine's.
  The recipe, the tints, the class colors and patterns, and the sounds are Divided World's, through `GlassTheme`,
  `UiInstance.classLooks` and a new `UiInstance.eventBand`.
- **An accessible path costs what the obstacle costs.** The band is no obstacle. Its text meets the glass's contrast,
  every control has a name and a focus ring, and the whole of it is one sentence to a screen reader.
- **An effect fills the post, border to border** and **An obstacle blocks only what it sits on** do not apply: the
  band is an Act's own drawing, not an effect on a post, and no card lands on either Act.
- **Weigh a design at the scale of a busy instance.** The cost that grows is haze windows on a page, held by §8. The
  entrance animates a handful of elements once.
- **Acts an instance already holds.** Every reveal and every announced Turn already posted becomes a band, including
  the Turns written at a settlement before 0435, which sit in the Roster Report threads on The System's board, several
  to a page.

## 11. Open

- **The ORIGIN box.** The session kept the line (§9). The other choice is the band at rest, with no entrance and no
  sound, inside the box.
- **The words.** "Reveal", "Turn", "Class not named", "Takes effect at the next settlement", "Took effect" and the six
  captions are the session's, and the owner has not read them as copy.
- **The glass over the steel.** The bench offers two: the chord struck together after the last strike, which this
  design builds, and each strike doubled in glass an octave up. The owner said "glass over it" and not which. The
  steel's root (D3) and the gap's stretch (1.7) are likewise the bench's opening values, not the owner's stated choice.
- **Glass-wide motion and interface sounds** are #1722.
