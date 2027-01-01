Record, written 2027-01-01.

# Deplatformer: design

A new card for Divided World, designed with the owner on 2026-12-31 and 2027-01-01. It turns a post into a clockwork tower in 3D, built out of the post, and each reader climbs to the star at the top to read it. The plan will be
`docs/plans/2027-01-01-deplatformer-plan.md`. The playable bench, what was measured on it and the owner's words on each round are in `docs/research/2026-12-31-deplatformer/`.

The owner's idea: a 3D platformer level made from a post, like Tick Tock Clock, dealt by the play's seed and dressed in the reader's own board skin. Its platforms wear pieces of the post, the post's other effects are in the world, and
its reactions are there to be collected, so an author gains or loses Aura from people just playing. Each reader who reaches the star has the normal post from then on.

## 1. What the owner decided

Each was put to the owner with alternatives. The README holds them in full.

1. **Touching a reaction takes it.** It waits the five seconds every reaction waits, circling the climber, and then sends. A chair or a long fall knocks it loose, and a tap or a key lets it go. Weighed: sending all of them at the star; sending on touch with no undo.
2. **No checkpoints.** Weighed: one every turn of the tower; a tower that eases after several falls.
3. **The height follows the post's length, and a long post costs more to play,** priced as Whoops! is.
4. **The same climb in words,** for whoever cannot see it, steer it or stand the motion, or has no 3D. Weighed: a slow elevator; the elevator after several falls. "I think it feels right."
5. **It plays in the post on a computer and fills the screen on a phone.** Weighed: in the post everywhere; always the whole screen.
6. **Each effect has its place:** in the world, before the tower, or after the climb (section 5).
7. **The title screen is a still picture,** so a cover over this card shows it: "you complete the puzzle. It's a puzzle of the title screen. Then you get to start the game."
8. **The post becomes the tower** the first time a reader meets it. Weighed: straight to the title screen; a console starting up.
9. **The ending is a ceremony:** the star circles the climber, POST GET!, up into the sky, white, and the post. "Ending animation is fantastic."
10. **The music is a parody,** with a sung lead. Its first six notes are Bob-omb Battlefield's and the rest is its own. Weighed: changing two or three of the six; leaving the tune out of the public repository. "I'm fine with A."
11. **It can be played again from the Lens,** with the reader's best time. Weighed: gone once beaten; a public list of times.

12. **A round of play on the finished bench,** before anything was built. "The new target is perfect", and then of the times, "Chairs feel right". What it settled:
    - **Chairs are thrown from over the reader's shoulder** at a spot marked on the platform. They had come from out of sight, and the ring was round the climber.
    - **More jumps:** a second, a third, a somersault out of a skid, and a kick off a wall. Of the last the owner said "maybe not super high priority unless the level design can call for it", so no walls were added.
    - **Goop is smeared** by whoever slides in it.
    - **Three more platforms:** a roller with pegs, a block that turns over, and a bridge that falls.

The rest was put to the owner as this document, the wording of section 10 with it, and the arrival on the bench: "Design and arrival both approved."

## 2. The card

| | |
|---|---|
| Key, name | `deplatformer`, DEPLATFORMER |
| Alignment, rarity, kind | Pepperoni, legendary, a Move on a post |
| At the Vending Machine | 5.00 orbs |
| To play | nothing more up to 500 characters; then 0.25 Aura for every 500, at most 2.00 |
| Stack | one to a post |
| Options | none; the server deals the play's seed |
| Lasts | until each reader reaches the star |
| Set face down | as played, with no charge for length |
| Mod Bots | may play it |
| On one's own post | allowed |

The three numbers of the length charge are settings of the card's own, so an instance can move them without moving Whoops!'s.

**On one's own post** it gathers reactions: three to a player at most, as many that hurt as help, and none from the author's own characters.

## 3. The tower

- **The same for every reader.** It is made from the play's seed and the post's length. Each reader's skin, and what their screen shows on the post, only dress it.
- **8 platforms and one more for every 88 characters,** 12 at least and 36 at most. The length is the post's own text, not what a reader's screen shows of it. If the post is edited, the tower is the new length for whoever comes next.
- **Nine kinds of platform:** still, a belt whose words scroll, a lift, a slider, one that sinks, one that turns, a bridge of five blocks that each fall half a second after they are stood on and come back, a six-sided roller with pegs, and a block that trembles and then turns over a quarter.
- **Each platform wears a piece of the post,** in reading order from the bottom. A short post's pieces come round again. A post of more pieces than platforms has the rest left off the tower, and they are read once it opens.
- **Every tower can be climbed.** Each is climbed by a bot in the reader's browser before it is shown, and dealt again from the same seed where the bot fails. It takes about 45 milliseconds for the tallest tower and a quarter of a second at the longest, a slice to a frame, before the post is on the screen. It also checks the climb in words.
- **The picture of the post** is a copy of the row drawn into a canvas through an SVG. It was tried under the site's own content policy in Chromium and WebKit, and both gave it to WebGL. It was not tried in Firefox. A picture from another
  site cannot be copied, so its place is an empty frame.

## 4. What a reader does

**First sight.** The post stands as it is for 0.9 seconds, shakes, and comes apart: each platform's piece flies from its place on the page to its place on the tower, and the name lands a letter at a time. It takes about four seconds, once for
each reader. A press skips it. Where the 3D is not ready by the end of the first look, the title comes with no arrival. Under reduced motion the title fades in.

**The title screen** has Start and Climb in words. Nothing runs until one is pressed, so a thread of towers costs a thread of pictures.

**The climb.** Arrow keys or WASD and Space; a thumb for the stick and one for the jump on a phone. Jumping again on landing goes higher, and a third time at a run higher still; turning hard at a run and jumping is a somersault; a jump against a wall kicks off it. No tower needs any but the first, and only the pause screen tells of them. The camera looks in from outside and needs no hand. A fall goes as far as it goes. Escape, scrolling away, or leaving the page pauses it.
Leaving for good starts the next climb from the bottom.

**The climb in words** is the same tower at the same stakes, a beat to a press. It needs none of the 3D, so it loads without it.

**The star.** The reader is released on every device the moment it is touched, before anything of the ending shows, so leaving in the middle of it costs nothing. If the release does not get through, the next visit asks again. A press skips
the ending. Focus goes to the post.

**Until then** the row is inert, as under every row cover. Nobody can read it, react to it, quote it or edit it there, its author and the caster included.

## 5. With other cards

`rowOrder` becomes Tune It Out, It's Curtains, Cut to Pieces, **Deplatformer**, Hot Box, AdFlock.

| Where | Which |
|---|---|
| In the world | Hot Box: fog in its color, thinner as it ages. Feelin' Fab and Glam: the sky, stronger with each level, and the platforms. Steel Chair: thrown from over the reader's shoulder at a spot marked on the platform, more often for two or three. Autocorrect: tape that peels when stepped on. Whoops!: goop to slip on, smear and wash. Glitter Bomb: falling. Laugh Track: sounds when its phrase is landed on. THIS: an arrow on the platform. Heads Will Roll: the reactions circle their platforms. Overreaction: its emoji are among those to collect. AdFlock: windows in the way, to shove or shut |
| Before the tower | Below the Fold, Tune It Out, It's Curtains, Cut to Pieces |
| After the climb | Console Slog (the platforms show its empty prompt), Stick Around, Present For You |
| On the platforms alone | everything else, as the reader's screen shows it |

- Tape peeled and goop washed on the way up stay gone from the opened post, on that reader's screen alone. Goop smeared goes back to where it was: it is the same spill, and the smear was the climb's. Smoke and ads are still there.
- **A rewind** shows the tower as it shows Cut to Pieces' heap. **A moment** can be climbed, and keeps and sends nothing: its reactions are there, and taking one sends nothing.
- **Where a post has no row** (History, a rewind's Present, Stick Around's lifted view) the words are shown plain.
- **A spun thread's ORIGIN box** is a row, and holds the tower.

## 6. The reactions

- They are the instance's own kinds, dealt a quadrant at a time so that none is rarer, one to a platform but the first and last.
- A touch is a press of the post's own reaction row, and letting go is its undo. So the wait, the limit of three, the character it is sent as and the server's refusals are the row's, and there is one way to send a reaction.
- One already left, or a fourth, is faint and cannot be taken. On the screen of the post's own author none can be.
- Leaving the page with one in hand sends it, as it does from the row. Pausing does not stop its five seconds.

## 7. Ways out

| State | How it ends |
|---|---|
| A tower, for a reader | That reader reaches the star, in the 3D or in words; or an admin ends the card |
| The arrival (4 s) | By itself; a press or leaving the page skips it |
| Paused | Keep climbing, or leave it |
| The screen filled, on a phone | Its button, Escape, the device's Back, or reaching the star |
| Knocked down, slipping, oiled, rolled or tipped off | By itself, within seconds |
| A bridge that has fallen | It is back within five seconds |
| No 3D, or the 3D is lost in the middle | The title says so, with Climb in words |
| The picture of the post cannot be made | Plain platforms; the climb in words still reads the words |
| The card's code cannot be loaded | The engine's cover that says so, with a way to reload |
| Storage refused | Only the best time is lost; the release is the server's |

## 8. The masks

The card adds no payload, event, table, column or grant. A play's configuration is its seed, public like any play's. Reaching the star sends the release every cover sends, which only that reader can read. A reaction taken
from a platform is the same request as one pressed in the row, so nothing says which was which. Nobody is told who has climbed or how far, the caster and the author included. The best time stays in the reader's browser.

Anyone can see that a reaction came while a post was a tower. Since a climber has to take it in passing, that is a clue about what somebody was doing, and play.

## 9. The layers

Nearly all of it is the instance's, through interfaces the engine has: `CardRules`, `CardUi.coversRow`, `CoverProps`, `readerMemory`, the sound slots, and `loopFrom` for a tune with an opening.

**The engine gains two things on `CoverProps`,** both of use to any instance's cover:
- `reactions`, the `ReactionDeck` that `EffectProps` already gives a card that draws the reactions. A moment's sends nothing.
- `wearing`, the post's other live plays in their order, so a cover can put them in its world. It is what the row already draws from.

**three.js** is a new dependency (MIT), in the instance's layer alone. It loads only when a post wearing the card comes near the screen. The parts used are 146 KB gzipped. Weighed: WebGL by hand, as the Steel Chair is drawn. That suits one
solid and not a world of fog, lights, text and shadows.

**One tower runs at a time on a page,** and a title screen holds a picture and no 3D.

## 10. Words and sounds

| Where | Words |
|---|---|
| Tagline | Read it and leap. |
| Face line | Turns a post into a tower. Each reader has to climb to the star to read it. |
| Cue | Get to the top! |
| Status | Deplatformed |
| Log | Sam turned this post into a tower, 2 hours ago. Each reader climbs it once, and it stays open for them. |
| Lens, until the star | "Ends when you reach the star." |
| Lens, after | "Climbed in 1:42", "Play again" |
| Lasts | Until each reader reaches the star |
| Extra Aura | Long post, +0.25 per 500 characters |
| Effect | Turns the post into a tower to climb, built out of its own words. Each reader who reaches the star at the top can read the post, on every device, from then on. Until then they can't read it, react to it, quote it or edit it, even if they wrote it. There are reactions on the way up: touch one and it's left on the post 5 seconds later, unless it's let go or knocked loose first. A longer post is a taller tower. The tower can also be climbed in words, with the keyboard or with buttons. |
| No 3D | This device can't draw the tower. It can still be climbed in words. |

The tagline, face line, cue and log line are the owner's approved words. The rest are settled here.

**Sounds.** Seventeen noises, each captioned, from ElevenLabs takes under its terms and declared as the others are. The warning of a chair is `important`, since it is the one that has to be answered. The rest are `incidental`.

**Music.** The tune and the star's fanfare are made in the repository and shipped as two MP3s under the sounds' music rule (1 MiB each): the tune is 76 seconds, its opening once and then its loop. They are fetched when Start is pressed, never
before. Both are on the game's sound bus. The climb in words has the noises and the fanfare and no tune, since a screen reader is talking.

The Strategy Guide names no cover card by itself, so it gains nothing.

## 11. Outside this design

- **The effects deck.** Its roster's test is amended to say this card is not in it, as Cut to Pieces' was. A segment is a design of its own.
- **A game controller.** Nothing here prevents one later.
- **A public list of best times,** weighed in section 1.

## 12. Open

- How long a person takes to climb it, in either way. Only the owner and the bots have.
- How it runs on a real iPhone, and in Firefox.
- Which take of each noise ships: the bench's own picks stand unless the owner sends others.
- The card's picture, and the ads' words: the owner approves them in the PR.
