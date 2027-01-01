Record, written 2026-12-31.

# The Deplatformer bench

The playable mockup for the Deplatformer card's design session: a post becomes a clockwork tower, and each reader climbs to the star
to read it. `index.html` is the page, `bench.js` draws and plays it, `sim.js` is the tower and the body (no drawing), `snap.js`
pictures the post, `ink.js` is Whoops!'s goop, `ads.js` is AdFlock's windows, and `data.js` holds the game's own chair, materials, faces and sounds (`make-data.mjs` writes it). It needs a web
server and loads three.js 0.187.0 (MIT) from a CDN. `climb.mjs` is a bot that climbs towers with no drawing.

## Settled with the owner

- **Touching a reaction takes it.** It orbits the reader's character for the 5 seconds every reaction waits, then sends for real. A chair or a long
  fall in that time knocks it loose and nothing is sent. Three to a post, as everywhere. Weighed: carrying three and sending them at
  the end, and sending on touch with no undo. The owner: "A sounds good".
- The reactions are dealt a quadrant at a time, so no quadrant is rarer: which ones pay turns on the author's class.

- **No checkpoints.** A hit or a miss can cost the whole climb. Weighed: a checkpoint every turn of the tower, and a tower that eases
  after several falls. The owner: "Agreed no checkpoints".
- **The length is right** at 18 platforms. The owner suggested the height follow the post's length, with long posts costing more to play.
  The bench makes 8 platforms and one more for every 88 characters, 12 at the least and 36 at the most.
- **A long post costs more to play, priced as Whoops! is:** 0.25 for every 500 characters, at most 2.00 on top of the card's price. The
  owner: "Whoops! pricing works". The tower stops growing near 2,500 characters and the price at 4,000.
- **The way in without the 3D is the same climb in words.** Each platform is a step that reads out its piece of the post; the reader times
  the jump to a moving one, takes or leaves its reaction, and braces when a chair is called. It is the same tower at the same stakes: a
  fall goes to the bottom, and reactions send. It serves a screen reader, a reader the motion makes ill, one who cannot work the
  controls, and a device with no 3D. Weighed: a slow elevator that reads the post on the way up, and the climb with the elevator
  offered after several falls. The owner: "The same climb in words".

- **What each card on the post does.** The owner: "These sound good". Platforms show the post as the reader would see it at that moment, so whatever is not
  named here is in the texture (Whodunnit?'s stand-in portrait, a rewound post's old words).
  - In the world: Hot Box fog in its color, thinner as the smoke ages; Feelin' Fab and Glam as the sky, stronger with each level, and on the
    texture; Steel Chair thrown, more often for two or three; Autocorrect tape to peel; Whoops! goop to slip on and wash; Glitter Bomb
    falling; Laugh Track sounding when its phrase is landed on; THIS as an arrow standing on the platform; Heads Will Roll's reactions
    circling their platforms; Overreaction's emoji among the ones to collect; AdFlock's windows standing in the way.
  - Before the tower: Below the Fold, Tune It Out, It's Curtains, Cut to Pieces.
  - After the climb: Console Slog (the platforms show its empty prompt), Stick Around, Present For You.
  - Peeled tape and washed goop stay gone on the opened post, on the reader's own screen. Smoke and ads are still there.
- **The title screen is what a cover over this one shows.** The owner: "you complete the puzzle. It's a puzzle of the title screen. Then you
  get to start the game." Tune It Out's screen shows a cover shut under it and Cut to Pieces copies the live row, by their own code's
  comments, so the row order gives this if the title is a still picture. The bench draws it once to a flat canvas. Not yet tried under the real cards.

- **It plays in the post on a computer and fills the screen on a phone.** The title screen always sits in the thread; on a phone Start
  fills the screen, and finishing or leaving goes back to the post. Weighed: in the post everywhere with a button to fill the screen,
  and always filling the screen. The owner: "C works".

- **A beaten tower can be played again, from the Lens.** The same tower each time, with the reader's best time kept in their own browser;
  no reaction sends on a replay. It's Curtains' Encore is the precedent: a `press` control on the card's `CardView`. Weighed: the level
  gone once beaten, and a public list of best times (server work, times easy to fake, and it shows which masks climbed). The owner:
  "Play again button works, but can probably live in the Lens controls".
- **three.js, loaded only near a post that wears the card, is the way the design leans.** The parts the bench uses are 571 KB minified and 146 KB gzipped.

- **The card's settled facts**, put to the owner in one table and approved ("All approved"): Pepperoni, legendary, a Move on a post, one to a post; 5.00 orbs at the machine;
  nothing more to play up to 500 characters, then Whoops!'s price; no options, a random tower for each play and the same for every reader; until each reader
  reaches the star, and then open for them on every device; leaving mid-climb starts again from the bottom; the author and the caster climb too, before
  they edit, quote or react; it may be set face down, with no charge for length; Mod Bots may play it; an admin can end it. It may be played on one's own post to
  gather reactions: three to a player, as many bad as good, and none from the author's own characters.
- **Its words**, approved with them. Tagline: "Read it and leap." Card: "Turns a post into a tower. Each reader has to climb to the star to read it." Cue: "Get to the
  top!" Log: "Sam turned this post into a tower, 2 hours ago. Each reader climbs it once, and it stays open for them."

- **The climb in words "feels right"**, played by the owner.

## The arrival

- **The post becomes the tower**, the first time a reader meets it. Weighed: straight to the title screen, and a console starting up. The owner: "A works", and of the bench's: "approved".
- The post stands as it is for 0.9 seconds and shakes for 0.45. Then each platform's piece of the words leaves its own place on the page for its place on the tower, lowest first, and the pieces no platform has fall away. The
  column rises, the star spins in, the climber drops to the floor, and the name lands a letter at a time. The break to the title takes 2.75 seconds, and its last frame is the title's own.
- It is the live 3D from the break on, drawn by the title's camera, so no picture is swapped for another. At the break the pieces are lit as the page is, and the tower's light comes up as they fly.
- The row grows or draws in from the post's height to the tower's while the pieces fly. A press goes straight to the title, and so does leaving the page. Under reduced motion the title fades in over the post.
- Its noises are the bench's own takes: each platform lands a little higher in pitch than the one below. A browser plays none before the reader has pressed something on the page.
- The bench plays it when the page opens and from "Play the arrival". "New tower" goes straight to the title, as for a reader who has met it.

## The ending

The owner asked for more ceremony at the star and a way across to the post, with a still from a game where the star circles the hero, and "maybe the character gets lifted up into the sky as the screen fades to white, then fades back out to
the normal post." What the bench does:

- The star shrinks, lights up and flies round the climber as the camera comes in close (0.3 to 1.45 seconds). "POST GET!" drops in, in the title's lettering, with a fanfare. At 2.75 they rise into the sky trailing gold, and it goes to white by
  4.35. Under the white the tower becomes the post and the row draws in to the post's height; then the white clears.
- **The post is the reader's from the moment the star is touched**, so the ending can keep nobody out: held reactions send then, Escape, Enter, Space or a tap goes straight to the white, and a page left partway is open on return. The card should send its release at the touch too.
- With reduced motion there is no flight and no close-up: the card, a fade, the post. In words: the fanfare, the card over the panel and the same white.
- **The owner: "Ending animation is fantastic."** "POST GET!" and the white on dark skins drew no objection; neither was named.

## Sound and music

The owner asked for noises from ElevenLabs rather than synthesis, chimes on the star with the music apart from them, and a collection song and a looping background tune that are programmed, not generated: "creating sm64-esque soundfonts via elevenlabs (generate a one
note sample and play it as a midi on our end)", in "4/4 swing with a drum kit, electric piano, trumpets".

- **The band** (`make-band.py`, `takes/`, `band.js`): seventeen voices and the doo, each cut from one ElevenLabs Sound Effects v3 take at 22 kHz and 16 bits. The takes chosen are within 7 cents of the note asked for (the doo within 10), and the player corrects the rest. Held notes loop a short stretch of
  the sample, as the hardware of the time did. Half-second drum prompts came back faint or silent; three seconds of slow separate hits, cut to one, worked.
- **The tune** (`song.js`) is a parody of a well-known level theme, "recognizable but distinct": F at 104, swung sixteenths, a two-bar opening heard once and then 32 bars round, 74 seconds. The owner asked for it to lean closer, sent the lead sheet, and suggested to "copy
  the first few notes exactly and then take it somewhere else".
  - What is quoted: the lead's first six notes, two of them the pickup, moved to F. They open each half of a verse. Set against the sheet's lines as interval steps, that is the longest run the two share; elsewhere four notes at most.
  - What is borrowed in kind: the chords and how fast they change, short figures with a rest after them, brass only stabbing in the verses, a chorus where it takes over in a dotted rhythm with a chromatic walk down underneath, and a short-long-short cell in the turnaround,
    here for electric piano and bells over the tower's own tick and tock.
  - The quote is the one part that is not ours. Taking it out is two bars of `VERSE` and the pickups. The owner: "it lands". The quote ships as it is, in the public repository too. Weighed: changing two or three of its notes, and keeping the tune out of the repository. The owner: "I'm fine with A".
  - `check-song.mjs` finds every bar whole and lists the few half steps, all inside sevenths.
- **The doo** is our own voice, settled by the owner as "still". The owner named the commercial sample the original used and sent an isolated track to listen against; it was measured, nothing of it was sampled, and it is in neither this folder nor the bench. The source is
  the take the owner chose, one sung "doo" from ElevenLabs (`takes/doosung-1.mp3`): the strength of each of its harmonics, played as one steady dark wave with one light chorus line in each ear.
  - Two versions before it failed the ear. One was plucked. One matched the reference's measurements, with copies 45 cents out, a filter opening on each note and a top made by distortion; the owner heard "quite a bit of wah/distortion", "more New Super Mario Bros.".
- **The star's tune** ("really nice", the owner) is original too: 3.8 seconds, three trumpets, trombones, strings, bells, timpani and drums, landing as the screen goes white.
- `music.js` plays both in the page. The climb in words has the noises and the star's tune but no background tune, since a screen reader is talking.
- **The noises** (`make-sounds.py`, `sounds.js`): seventeen kinds, two to four takes each, brought to one loudness. They start on takes picked by measurement, not by ear. The sound board on the bench is where the owner picks. The chair's hit, its clang and the tape's peel are the game's own.
- The whole set cost about 440 ElevenLabs credits. `takes/ids.json` names each take's generation.
- The bench carries 1.7 MB of sound because every take is in it. The card's share would be the picked takes and the band, about 0.75 MB of band before any packing: to be brought down in the build.

## The climb in words

`words.js` is its rules, `words-bot.mjs` its readers. It is the 3D's own tower, told a beat at a time, and it moves only on a press, so nothing waits on how fast anyone reads, hears or presses.

- **The skill is the 3D's: judge where the next platform will be.** It is told as two numbers, steps off and steps up, and which way they are going. A hop makes 3 off and 2 up; a leap 6 off and 3 up. A jump is half
  a second in the air, so a mover is not where it was said to be. A miss goes to the ground.
- A hop lands on the near side and a leap on the far side, so the jump picks which reactions are run into. A leap where a hop would do costs a beat.
- A belt drops a reader after three beats and a sinking platform goes under after four. A chair is called a beat ahead: duck, or be gone. Goop slides them off unless they wash it or jump. An ad has to be shoved, or landed on
  with a leap. The post's covered words are read as "(goop)" until washed.
- A held reaction sends after 4 beats and never before 5 seconds.
- A still diagram shows the two numbers and what each jump makes, for a reader who can see but not play in 3D.

100 towers of 17 platforms, by the bot's readers, with no effects and then with all of them:

| Reader | Reached the top | Presses, median | Falls each |
|---|---|---|---|
| Knows where everything will be | 100, 100 | 20, 30 | 0.1, 0.6 |
| Reads which way things are going | 100, 100 | 28, 51 | 0.7, 1.4 |
| Takes the numbers as they stand | 98, 98 | 23, 44 | 4.5, 4.6 |
| Presses anything | 0, 0 | none | 66, 73 |

The last two were stopped at 600 presses. Two first tries were thrown out: a jump that took a whole beat, and a leap that fell for overshooting. A reader who judged well did worse with them than one who did not. No person has timed it,
and no screen reader has been run on it. A tower of 36 with every effect is long: the reader who judges well was not at the top by 600 presses in 4 of 60.

## The fourth round, from the owner's play of the finished bench

The owner asked for it before the build: "probably easier to work on gameplay now than after the card is already built". The owner, after playing it: "Big improvement!" The chairs took one more try.

- **The star** was left at its title spot by the arrival, so it hung away from the tower. It goes back to the middle of the top whenever a picture is done with it, and touching it is enough, in the air too.
- **Chairs** (`chairs.js`, `chair-bot.mjs`) came from out of sight, and the ring was drawn round the climber. Now a chair is picked up over the reader's own shoulder, on the screen, and thrown into the picture. Where it lands is fixed
  as it leaves the hand, rides its platform, and is marked there: a disc the size of what it hits, and a ring that closes on the disc as the chair arrives. It hits whoever is inside the disc and not a jump above it. It is thrown only
  at a climber standing on a platform that stays level, so never on a roller or a turning block.
  - **The target is settled, the timing was not.** The owner, after playing it: "The new target is perfect, but whereas previously they were too hard to avoid, now they are almost impossible not to. It's probably the time they spend onscreen preparing for the throw".
    It had been 0.6 seconds picked up, longer while the climber was in the air, and 1.3 in flight, and was aimed 0.22 seconds ahead of a climber on the move. It is now 0.2, 0.8 and 0.5, and it is not picked up until there is somewhere to throw it.
  - Measured with the climbing bot stopping up to 1.5 seconds on each platform, 30 towers of 18. The share of chairs that hit, before and now: a climber who ignores them, 9% and 33%; one who moves 0.6 seconds after the throw, 0% and 23%; 0.45 seconds after, 0% and 4%.
    Before and now, one who hardly stops is hit by about 3%. A flight of 1 second left those who react untouched, and one of 0.6 hit 44% of those who moved at 0.45. The owner, of the new timing: "Chairs feel right".
- **Jumps.** A second jump within 0.2 seconds of landing goes higher, and a third, at a run, higher still, with a somersault. Turning back hard at a run skids, and a jump in the skid is a sideways somersault. A jump against the column kicks off it, once until the
  feet are down. Held, they rise 2.2, 2.7, 3.8, and 3.2 for the somersault. No platform needs any but the first. The owner on wall kicks: "maybe not super high priority unless the level design can call for it with more vertical surfaces"; the column is the only wall.
- **Goop is smeared.** A slide ploughs it into streaks and carries some on to clean words, and a landing or a chair splashes it. It is the same field the slip and the hose read, so a smear is as slippery as it looks.
- **Three more platforms**: a roller, six-sided, with pegs; a block that shakes and then turns over a quarter; a bridge of five blocks, each falling half a second after it is stood on and back 3.4 seconds later. Each side of the turning ones wears the platform's piece of the post.
- **The bot**, with plain jumps alone and one try at each tower, climbed 178 of 180 towers of 12 platforms, 180 of 180 of 18 and 177 of 180 of 36, in a median of 13, 19 and 37 seconds.
- **In words** the roller and the turning block throw a reader off after four beats and the bridge goes after three. The table above is from before them; now, with no effects and then with all:

| Reader | Reached the top | Presses, median | Falls each |
|---|---|---|---|
| Knows where everything will be | 100, 100 | 19, 29 | 0.0, 0.3 |
| Reads which way things are going | 100, 99 | 24, 32 | 0.1, 2.4 |
| Takes the numbers as they stand | 98, 95 | 20, 31 | 3.1, 6.8 |
| Presses anything | 0, 0 | none | 62, 69 |

## The third round

- The avatar is the whole of the ball's near side, with no border.
- A reaction let go or knocked loose is thrown clear and flies back to its platform, moving or not.
- Goop lies in wide spills with spatter round them, over about a third of the words' post.
- An ad needs no button of its own: run into it and it slides the way the reader runs and falls off the edge, in about 0.6 seconds; land on it
  and it shuts and bounces them; or press its X, which for one in three opens another, three at most. The bot, which knows nothing of ads, climbed 79 of 80 with them.

## The second round, from the owner's first play

- The head is a ball, and the avatar on it always faces the camera.
- Goop is one field in the post's own space, so it lies on the words it covers wherever they show. It is a slide, not a patch of low
  grip: it keeps the runner's way, a third faster, and stays on the shoes for 0.9 seconds of ground after. Of 40 runs into a wet spot
  with no correction, 40 left the platform; before the shoes were oiled it was 3.
- Dragging over the goop hoses it off from up to 12 units away, F on a keyboard. Washed places stay washed on the opened post.
- A tap on a reaction in orbit or on its slot, or X, lets it go. It is not taken again until the reader has stepped away.
- Tape is cut where a piece of the post ends, and the next platform wears the rest of the strip.
- Mended: sinking platforms stop above the floor; a chair's ring goes out when the reader falls out of reach; a pause calls the chair off.

## Measured in WebKitGTK 2.52, Linux

- **A scale inside the SVG is not given to positioned, turned or filtered elements.** With a `viewBox` the bench's post was drawn at half
  size in the corner of its picture, which put the tape over the wrong words and left most platforms blank. An SVG of the row's own size, drawn larger by
  the canvas, came out sharp and in place. This is Safari's engine, and not Safari on a phone.

## Measured in headless Chromium with no GPU

- **A live post becomes a texture.** A copy of the row in an SVG's `foreignObject`, drawn to a canvas, is taken by WebGL. Under a copy
  of the main directives of the site's Content-Security-Policy (`style-src 'self'`, `img-src` with `data:` and `blob:`) it works from a `data:` URL; from
  a `blob:` URL the canvas is tainted and refused. Tried on two of the board's stories: one compared by eye with the live row matched but for where two lines
  wrapped. The bench's own post took 69 to 85 ms.
- **Not tried here:** Safari itself, Firefox, any real GPU. The owner has played the first round.
- **Towers can be climbed.** The bot climbed 264 of 270 (12, 18 and 28 platforms), in a median of 13, 18 and 28 seconds. In the six it did not,
  the platform it stopped at came within a jump at some point of its swing, so the bot's timing is the likely cause. A person takes longer; nobody has been timed.
- In a browser: keys, two thumbs at once, a reaction sent after 5 seconds, a chair knocking one loose, the star and the opened post.

## The bench's own choices, none of them settled

- The camera stays outside the tower and looks in, so a phone needs a stick and one button.
- The column wears the author's.
- Six kinds of platform: still, a belt (its words scroll), a lift, a slider, one that sinks, one that turns.
- Hot Box is fog, Feelin' Fab the sky and the texture, Autocorrect tape that peels off when stepped on, Whoops! goop, and Steel Chair the game's own chair, thrown at the reader every 4 to 8 seconds.
- The tower stands in the post's row, 600 px tall at most, with a button that fills the screen.

## For the design

- The design is `docs/plans/2027-01-01-deplatformer-design.md`.
- The picture of the post was tried under the site's own content policy (`web/headers.ts`): Chromium and WebKitGTK both drew it, with a picture in it, and both gave it to WebGL.
- Settled from what the repository already does, to be confirmed in the design's sections: a board is hidden from a visitor who is signed out, so no signed-out climb is needed; a spun thread's ORIGIN box and a rewind hold the tower as they hold Cut to Pieces; a
  moment can be climbed, and keeps and sends nothing, reactions included; where a post has no row (History, a rewind's Present, Stick Around's lifted view) the words are shown plain; a lost or missing 3D picture leaves the climb in words; the touch of the star is the
  release, sent before anything of the ending is shown, and asked for again at the next visit if it did not get through; who has climbed, and how far, is told to nobody.
- A tower could be climbed by the bot in the reader's browser before it is shown, and dealt again where the bot fails, so no reader is given one that cannot be won.
- The bench's climb in words still needs the page's 3D to load. The card's must not.
