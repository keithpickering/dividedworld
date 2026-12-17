Record, written 2026-12-16.

# A play's landing: design

The owner, 2026-12-16:

> I want to explore/prototype the idea of adding more impact to initial card plays. [...] As it stands, when playing a
> card: you complete the play form, submit it, and the effect happens instantaneously without any fanfare. A whoops
> splat shows a flat version for a frame or two before rendering the 3D look [...] Playing a card is a crucial gameplay
> moment - with all the fanfare we just put into turns and reveals, and the sound design for reactions, card plays are
> left behind feeling somewhat rudimentary. [...] In general we would probably have more success with a universal
> system: three audio stings (sweet, salty, pepperoni) and a short transition animation for the post that takes any
> arbitrary current state of effects and smoothly reveals the updated state. To remain universal this type of
> animation is usually a "cover" of sorts.

The earlier discussion is #1687 (Below the Fold wants to slam shut when its play lands, and nothing tells an effect
that its play arrived), and the hype video's storyboard, which noted that "a live Whoops! has no landing animation and
shows a flat placeholder for about three frames".

The bench is `docs/research/2026-12-16-play-landing/play-landing.html`; its README holds the owner's words on each
round. A revision round on 2026-12-17 moved the landing from the board's house style into the glass (section 1, item 8);
the sections below are written as revised. The plan is `docs/plans/2026-12-16-play-landing-plan.md`.

## 0. What is there today

- **No landing.** A play reaches a screen in two ways, a page's read and a live arrival (the caster's own answer in
  `engine/ui/cards/PlayForm.tsx`, the thread's channel in `engine/ui/thread/Thread.tsx`), and both put it in the
  thread's play store with the same call. The post is redrawn with the play at once. `EffectProps`
  (`engine/ui/cards/types.ts`) says nothing about arrival, and no card animates its own.
- **Whoops!'s flat frames are a stand-in.** Each band of ink asks for its shaded picture, built in a worker when it is
  slow, and paints flat circles until it arrives.
- **A play's flavor is on the client.** It is the card's `alignment` in the rules (`engine/rules/types.ts`,
  `Alignment`), which the thread already reads for a mark's color.
- **A moment holds the state before the play.** "As it landed" (`engine/ui/cards/Moment.tsx`) draws a play's moment:
  the post's version then, and what every other layer had saved. The moment without its own play is the post as it
  stood before the card hit.

## 1. What is decided

1. **The cover is the thrown card.** The owner chose it over horizontal blinds and a tile dissolve, both in the
   flavor's color, which stay on the bench. The played card, its own face, is thrown at the post from outside the
   frame and lands on it; the card's own color floods the content area from under it, a pane of the glass (item 8);
   the card falls off the bottom of the frame and the flood follows it down, opening on the post with the play. The card tells a passing reader which
   card hit; the other two looked the same for every card of a flavor.
2. **Three stings, chords on D struck in the glass's own voices.** The owner, on a first set made of plain
   oscillators: "lean into the metallic/glassy/musical feel of the reaction and reveal themes. Maybe a major 7th for
   Sweet, half diminished 7th for Salty, Dominant 7sus4 for pepperoni"; then, of salty, "m7♭5 leans tragic—it sounds
   like being on the receiving end of sabotage rather than enjoying the dig", and of four tried, "7b5 is good".

   | Flavor | Chord | On D | Shape |
   | --- | --- | --- | --- |
   | Sweet | major 7th | D F♯ A C♯ | Glass from D4, rising, the seventh the brightest, sparkle over the tail |
   | Salty | dominant 7th ♭5 | D F♯ A♭ C | Steel from D3: a heavy root an octave low on the hit, third, seventh, then the flat fifth an octave up, struck hardest |
   | Pepperoni | dominant 7th sus4 | D G A C | Steel under glass: root and fifth together, the fourth and seventh off the beat, the fourth again on top |

   Each is air while the card flies, the chord a strike at a time from the moment it lands, and the whole chord
   together in glass an octave up a beat after the last strike. The shapes are the bench's (`STINGS` and
   `SALTY['7b5']` in `bench.src.html`).
3. **A live arrival lands; a play that was read does not.** The owner chose this over "live and in view only" (a
   caster who plays with the post scrolled away would miss their own fanfare) and over "also on first sight after a
   load" (a busy thread becomes a string of thrown cards, and it needs a record of what each reader has seen). A play
   that arrives while the thread is open is marked as landing. If its post is framed it plays at once; if not, the
   post is drawn without the play until the reader frames it, and it plays then, once. A play that was there when the
   page was read, or that came in with a re-read after the channel rejoined, never lands. The caster, a reader who
   happens to be there, and the author who opens a Present For You all get a play the same way, so one rule covers
   the three the owner named.
4. **Every play on a post is thrown at it; the flood is for a play that changes what is drawn.** The owner chose this
   over landing only the cards with an effect (most of the pool, and most of the sweet cards, would stay silent) and
   over flooding for every play (the words hidden for a beat to show nothing new). A card with no effect on the post
   is thrown the same way with the same sting, hits with the shake, and falls off with no flood; its mark is in the
   post's header from the hit.
5. **A play beyond a post cascades over what is in view, once.** The owner chose this over one landing on the topmost
   post (the others in view change unannounced) and over every post landing as it is framed (a week-long play on a
   thread would throw a card at every post scrolled past). The posts the play falls on that are framed when it
   arrives each get the card, top to bottom, 90ms apart, with one sting. The rest wear the effect when they are
   reached. If none is framed, the first one framed gets the one landing.
6. **The card may add its own arrival, after the engine's.** The owner chose handing the signal to the card and
   building one card on it, over keeping the signal inside the engine (#1687 stays open and the interface ships
   unproven) and over a pass on every drawn effect now. The owner: "for Below the Fold we'd want to show the
   cast/play animation and then slam the post shut as soon as it's done. Whoops, if we added one for it later, could
   animate an actual initial splat at this same moment." So the card's beat is the end of the engine's landing. A card
   says it has an entrance (`CardUi.entrance`); its effect is told the landing's phase (`EffectProps.landing`); and
   this plan builds Below the Fold's: the cover opens on the post unfolded, and it slams shut.
7. **"As it landed" plays the landing.** The session first recommended none there, as a record that should not say
   "this just happened". The owner: "As it landed is quite literal here: you can watch the moment of the effect
   landing, which is an animated moment that existed but which the vast majority of players will never see. That is
   more or less the whole point of 'As it landed' fundamentally. This also adds clear distinction to a spin from a
   card play vs. a spin from a post which happens to have effects on it. Right now that distinction only exists in the
   heading of the spin box". So a play's moment is drawn first without its own play, and the card lands on it when the
   view is framed, in the Lens's "As it landed" and in a play-spun ORIGIN box alike. The frame's Reset, which already
   redraws the moment from its saved state, plays it again; no control is added.

   | Place | Landing |
   | --- | --- |
   | A thread's post, a live arrival | Yes, when framed |
   | An ORIGIN box showing a post live, a live arrival | Yes, by the same rule, in the box's content area |
   | "As it landed": the Lens's, and a play-spun ORIGIN box | Yes, when the view is framed; Reset plays it again |
   | "As it was spun" (a post frozen when it was spun), History | No: no card landed at that instant |
   | The front door | Not here (section 5) |
8. **The landing is the glass's, drawn over the board.** The first bench drew the landing in the board's house style,
   with the board themes' flavor colors (sweet pink, salty blue), and the plan said "Nothing is glass". The owner,
   2026-12-17: "the bench, if I recall, has blue for salty and pink for sweet, which is the opposite of the actual
   color scheme. It's also a bit board-themed, when these meta stings on the board should be Glassy." So the post
   stays the board's, and what is thrown at it is the game's own interface, as the reveal's and the turn's fanfare and
   the stings' voices already are:
   - **The card** is unchanged: it was already the engine's `Postcard`, which is a glass piece (a near-black card
     ringed and glowing in its own color, its tag skewed, its name in the glass's display face).
   - **The flood** is a pane of the glass, tinted the thrown card's own color (`--kb-card-color`, from the card's
     `CardArt.color`, which `Postcard` already sets), not a board token over the house pinstripe. Frosted, so the
     words blur out under it; lit from above with a bright top edge and violet from the floor, as the glass's panes
     are; and its top edge carries the glass's seam, with its hot spot, which rides down the area as the flood leaves.
     The card's color is the flavor's for every card Divided World draws: sweet cards in the glass's sweet cyan
     (`#2ee6ff`), salty in its Salty pink (`#ff3d7f`), pepperoni in `#d24a2c`, with It's Curtains' red the one card
     drawn in its own. So the flood needs no flavor token, and the glass, which has no pepperoni color, gains none.
     It was weighed against the glass's flavor tokens (`--kb-glass-sweet`, `--kb-glass-salty`), which would need a
     new `--kb-glass-pepperoni` in the glass's closed list and its contrast check, and would flood It's Curtains in
     pink where its card is red. The owner chose the card's own color, 2026-12-17: "Keep card colors".
   - **The stings and the beats** are unchanged: the chords were already struck in the glass's voices.
   - **The captions' dots** for the hits are the glass's: `--kb-glass-sweet` and `--kb-glass-salty`, and pepperoni's
     the `#d24a2c` its cards are drawn in (section 3).

## 2. How a landing runs

**The beats**, at Smooth: 300ms for the throw; the hit (the shake, the sting's first strike); 135ms for the flood to
cover the area; 280ms held shut; then 440ms for the card to fall, the flood leaving behind it. About 1.15s. A play with
no flood is the throw, the hit, 280ms resting on the post and the fall: about 1s. Snappy plays the same beats at half
the time through the feel's `pace`, as the glass's entrances do. One pure module holds the arithmetic.

**Off and reduced motion.** The post changes at once and the hit alone sounds, quieter, as an event band rings at rest.
Nothing moves.

**What is under the cover.** A play that is landing is withheld from the post's drawing (its effect, its row's fold,
cover and fill, and its mark) until the cover is shut, the way a rewind hides a play without ending it
(`hiddenByRewind`). Everything that reads the play for what it is (the Lens's list, the counts, the rules' checks on
the next play) still has it. So the cover shuts on the post as it was and opens on the post as it is, whatever was
there before.

**The cover waits for the effect.** Once shut, the cover stays shut while the post's effects say they are still
settling (`EffectProps.settling`, which the engine already gathers for a post), for at most 600ms more. That hides
Whoops!'s flat frames and any effect that loads or builds late. A card with an entrance of its own is not waited for:
its effect draws nothing until the cover has gone.

**One at a time on a post.** A second play arriving on a post waits for the first's landing to end. Landings on
different posts may overlap; the stings play in one group of two voices, so a burst does not pile up. A cascade is one
landing with one sting.

**A card may hold the line.** An effect can ask that no landing start on its post for a while
(`EffectProps.holdLandings`). Present For You asks while its unwrap plays on the opener's screen, so the gift is
thrown as the box goes.

**Input is never held.** The landing takes no pointer and makes nothing inert. A press or a key inside the post ends
it at once (the post is at rest with the play in that frame, and the press goes where it was aimed), as a glass
screen's entrance ends. Nothing is taken out of a screen reader's tree. The hit is captioned, as every game sound is.

**Two cases the card must respect.**
- A face-down play is thrown as the engine's card back, with no flood and the impact alone for its sound: the flood's
  color and the chord would each tell the flavor, which the back hides.
- A play a trap caught does nothing to the post, so it lands with no flood. Its card is public, so its face and its
  sting are its own.

## 3. The layers

**Engine.** The arrival mark and the store of landings; the withholding; the beats; the cover, in the glass: the
engine's own `Postcard` and `PostcardBack`, and the flood, a pane drawn from the glass's tokens (its light, edge and
seam) in the card's own color (`face.art.color`, as `Postcard` reads it); `CardUi.entrance`, `EffectProps.landing` and `EffectProps.holdLandings`;
the fold that starts open for a landing card with an entrance; and the names of the sounds it asks for. Flavor is the
engine's own concept (`Alignment`).

**Instance.** Divided World supplies the eight sound files (a throw and a hit for each flavor and for the back),
rendered by a script from the voices its event hits use; their slots and captions, each hit's dot in the glass's
color for its flavor; and `InstanceUi.landing`, the map
from what the engine asks for to a slot. Below the Fold's slam and Present For You's hold are its cards' code. An
instance that names no sounds has silent landings.

## 4. The rules this touches

- **A response never proves a private fact.** Nothing is added to any response, payload or broadcast. A landing is
  worked out in the browser from a play arriving, which was already public and already timed. The caster's screen and
  every other reader's play the same landing, so it says nothing of who cast. A face-down play shows the back and
  sounds no flavor. The sound files are public and the same for every reader, and are warmed for every thread alike.
- **An effect fills the post, border to border.** The flood fills the content area, in a thread and in the ORIGIN
  box, border to border: a pane of the glass laid on the board's frame, which keeps the frame's borders. The card overlaps the frame and leaves through its foot, which is the joke: it is thrown at the post from
  outside it.
- **An obstacle blocks only what it sits on.** A landing is an entrance, not an obstacle: it covers the words for
  under a second, holds no input, and a press ends it. The cover contract does not apply to it.
- **An accessible path costs what the obstacle costs.** Nothing here is an obstacle; the forum's own standard applies.
  Off and reduced motion show the change at once.
- **No player is ever stuck.** No state is added. A landing ends by itself, by a press or a key, or by leaving; a
  withheld play is drawn the moment its landing shuts, and a host that goes away gives up what it withheld.
- **The fiction may lie; the log never does.** The log is untouched. The post's own drawing lags a live play only
  until its landing, on the reader's own screen.
- **Weigh a design at the scale of a busy instance.** A landing is a handful of animations on one post. A cascade is
  bounded by the posts in the window. A play that arrives for a post not on the page is not kept. The store holds a
  queue for each post on the page and nothing else.
- **KayfaBB never knows which instance it runs.** Section 3.
- **Portable by construction.** No SQL, no vendor client; the store and the beats are pure TypeScript.

## 5. Left for their own designs

- **Whoops!'s own splat on arrival**, on the beat this design adds.
- **A play arriving in front of a visitor on the front door.** Its sample plays are all there when the page loads, so
  nothing lands. Staging one would be a strong demonstration; it is a change to the door's script and the owner's
  committed copy.
- **Entrances for the other drawn effects**, each as its own small design once the interface has carried one.

## 6. Open

- **A back that springs.** A trap's reveal changes its play in place and is not thrown here; a play the spring lays
  lands as any play does. Whether a spring deserves a fanfare of its own is not decided.
- **The stings as rendered files.** The bench's sounds are made in the page. The script renders the same voices and
  shapes through the event sounds' room; the owner hears them in the build's stories and says what to change.
- **The captions** in the plan are drafts for the owner's review in the build's PR.
