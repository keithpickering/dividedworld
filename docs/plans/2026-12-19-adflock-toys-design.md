Record, written 2026-12-19.

# AdFlock's toys, sounds and music: design

Designed with the owner on 2026-12-19. The plan is `docs/plans/2026-12-19-adflock-toys-plan.md`. It continues
`docs/plans/2026-11-27-season-two-cards-design.md`, section 5 (AdFlock Minus), whose flock, decoys and spawn limit are
unchanged. The design session's mockups, sound sketches and music cuts are `docs/research/2026-12-19-adflock-toys/`.

## 0. Where it starts

AdFlock shipped with the bench's eleven ads as placeholders, drawn with emoji (`instances/divided-world/ui/adflock/ads.ts`).
The owner, 2026-12-19: "Most of the ads the builder wrote are actually really good", and asked to see them laid out, to
understand the parameters for writing their own, and for "a bit of audio design here - the click noise we already use
for navigation, plus some period-accurate popup/alert noises (think chord.wav, ding.wav, chimes.wav). I suppose an
ability to loop background music (with the popup open and in view) would allow us to pick some crazy techno track and do
a fake keygen toy. Toys are a good thing to lean into here ... Popups were often like a game of whack-a-mole to win an
iPhone or something dumb like that."

And of the caterpillars: "one of the existing ads mentions caterpillars, in the mockup these were Wigglers and I guess it
got flagged and changed at some point. I'd like to go back to Wigglers, and for the graphic we can actually build
something using that old sprite sheet I made (on the front door). Just a pleasant wiggle animation, maybe click his body
segments and they turn red, turn them all red and he gets mad?" The bench (`docs/research/2026-11-28-adflock/01-bench.html`)
had "Hot Wigglers in your thread ... Must love flowers"; the build changed it to Caterpillars and leaves, and "Mario.ai"
to "Bartholomew.ai", with no reason recorded. The front door already shows the owner's Wiggler sheet, so the instance
uses the name.

## 1. An ad, and the parameters an owner writes

**Decided.** An ad stays data in `ads.ts`, which the engine never reads. It gains four optional fields. Its header
comment becomes the reference for writing one, and a Storybook gallery shows every ad live (section 6).

| Field | Meaning |
|---|---|
| `key` | A stable name, for tests and keys. |
| `look` | `classic`, `loud`, `chat`, `slick`, and new, `keygen` (a black window, a pixel-font logo, a scroller). The look sets the window's palette and its width. |
| `size` | New. `normal` (absent) or `large`. A large window is 320 px wide and its stage 130 px tall, whatever its look. |
| `title` | The title bar's words, and the window's accessible name. |
| `art` | An emoji or an image path, in the 64 px art box. An ad with a toy draws its toy in place of its art. |
| `text` | The body's words. |
| `cta` | The call to action's words. Every call to action opens another ad, under the load's spawn limit. |
| `decoy` | `null` (the × closes), `dodge`, `hydra` or `nothanks`, as now. |
| `noThanks` | The tiny line that really closes a `nothanks` ad. |
| `alert` | New. The sound the window arrives with: `chord`, `ding`, `chimes` or `error`. Absent, its look's: classic chord, chat ding, slick chimes, loud and keygen error. |
| `music` | New. `mayhem` or `overdrive`: a track that plays while the window is open and in view (section 4). |
| `toy` | New. `{ kind: 'wiggler' }`, `{ kind: 'keygen', ...its words }` or `{ kind: 'catch', ... }` (section 5). |

Weighed for the toy (the owner chose C): **A**, every toy a bespoke component, the most freedom but code for each; **B**,
a few general kinds filled with data, the most authorable but bounded; **C**, both, an ad names a toy module and its
options, with the Wiggler and the keygen bespoke and catching a general kind any ad reskins.

Weighed for the room (the owner chose B): **A**, the toy gets the art box (210 by 64 at the chat look, the Wiggler at 1x
with no room to crawl); **B**, an ad has a size of its own; **C**, the toy opens on demand from a normal ad's button,
which hides the Wiggler until someone presses. The deal counts a large window's area toward `adFlock.cover`, so a flock
with one deals fewer windows. On a post narrower than the window, the window keeps `max-width: calc(100% - 8px)` and
its stage scales with it.

## 2. Arrival

**Decided** (the owner's design, over the session's proposals of one sound for the whole flock): "the first time the
post is scrolled into view during a visit to the page (or when the card first lands), the initial rolled popups can
actually pop onscreen one after another. Then there's no special 'whole flock' sound decision at all. The animation in
this case would just be the popups blinking into existence, no real keyframes - just a bit of randomized time between
them."

- The deal is made as now. The windows are not drawn until the post is framed: the engine's `watchFramed`
  (`engine/ui/cards/framed.ts`), the watch Glitter Bomb waits on, and only once no cover is shut (`covered` false), so a
  landing or a curtain plays first.
- Then the windows appear one at a time, in the deal's order, the first at once and each next after a gap drawn from
  340 to 600 ms, so never more than three in any second and nothing reads as flashing. Each plays its ad's alert as it appears.
- Until a window appears, the words under it are readable, which is part of the joke.
- Once per load: a post framed, left and framed again shows the windows that have arrived and goes on arriving the rest.
- Reduced motion keeps the stagger: nothing moves, a window only appears.
- A moment and a version's still show the flock at once and silent, as now.
- A spawned window (a hydra ×, a call to action, a toy's) arrives at once with its alert.

Weighed and left: one alert for the whole flock at the deal (often below the fold, and dropped before the page's first
gesture), and at first view (one alert from the top window).

## 3. Sounds

**Decided.** Every AdFlock sound is synthesized in the repository, as the board click is: original, from numbers, with
no recording and no copy of any system's file. chord.wav, ding.wav and chimes.wav are Microsoft's and are not used. The
four sketches the owner approved are `docs/research/2026-12-19-adflock-toys/sounds/`; the build's bench reproduces them
and the owner tunes every sound there by ear. Weighed: ElevenLabs sound effects (credits spent, retuning means
regenerating) and the owner's own files.

| Moment | Sound |
|---|---|
| A window arrives | its ad's alert: `chord`, `ding`, `chimes` or `error` |
| An honest × closes, a call to action, a no-thanks line | the board's click, `board-navigate.wav`, in a slot of its own on the game bus |
| A dead no-thanks × | the error thunk |
| A dodging × leaps | the error thunk at 1.5 times the rate, a little "nope" |
| A hydra × | the click, then the new window's alert |
| The Wiggler | a squeak each press, rising with each pink segment; a growl as he turns red; a stomping loop while he charges; a whoosh at the launch; and, 900 ms later, Steel Chair's can-settle (the lid's landing out of sight) |
| The keygen | a tracker blip at each step of the bar; the error thunk at ERROR |
| Catching | a bonk on a hit, a whiff on a miss, a short fanfare at WINNER!!, a wah-wah at TIME'S UP! |

All are game sounds, on the game bus, governed by the Game sounds setting: they are a card's. Every caption is
incidental, in Salty's ink, except the Wiggler's landing, which is out of sight and so important (as the lid's is). A
sound that answers the reader's own press (the click) is played with no caption. The alerts share one group of three
voices, so a stagger never stacks more than three, the oldest fading.

## 4. Music

**Decided.** The owner supplied two tracks made with ElevenLabs on the owner's paid plan: "Cracktro Mayhem" and "Cracktro
Overdrive", 60 s each at 140 BPM, with an 8-bar intro. Weighed: synthesizing a tracker loop in the repository, and
generating one in the session.

- **Intro once, then the loop** (the owner chose it over the loop alone, and over the intro on the first play only).
  Each ships as one file, the intro and 24 bars (bars 8 to 32, 41.143 s), cut by
  `docs/research/2026-12-19-adflock-toys/music/cut.py`; its README has the numbers. The engine's mixer gains one generic
  option for it, a slot's `loopFrom` in seconds: the source's `loopStart`, with `loopEnd` at the buffer's end.
- **Out of view** (the owner chose it over stopping and over pausing): the loop keeps running at gain 0, fading out over
  500 ms as its window leaves view and in over 500 ms as it returns, so the reader comes back mid-song. It stops for good
  when its window closes or the effect unmounts. The owner's condition: "as long as the caption goes away when volume is
  0 and other sounds elsewhere on the page continue to work". The caption is held only while the loop's gain is above
  `HELD_FROM` (engine/ui/audio/sound.ts), and the music plays through no group another sound uses.
- **One track a page.** Of the music windows open and in view on the page, the one that arrived last plays and every
  other is at 0. When it closes or leaves view, the next newest plays.
- "In view" is the window's own box intersecting the viewport, not the post's framing.
- The music files are MP3s of about 880 KB each, over `tools/check-sounds.mjs`'s 300 KB cap. A `music/` folder of the
  instance's sounds holds them under a cap of 1 MiB; the 300 KB cap stays for every other sound. (The session's call,
  not the owner's: a 55-second track under 300 KB is 44 kbps.)
- Credits: rows in `sounds.json` as the laugh track's ElevenLabs files are, "used here and not offered" under CC BY
  (`docs/plans/2026-11-25-licensing-design.md`, section 8).

## 5. The toys

### 5.1 The Wiggler

**Decided.** The owner's sprite sheet (`instances/divided-world/ui/front-door/wiggler-sheet.gif`, 188 by 390) is drawn by
CSS background position at 2x with `image-rendering: pixelated`. Its parts, in the sheet's px (x, y, width, height):

| Part | Box |
|---|---|
| Calm head, two frames | (28, 190, 22, 24) and (52, 190, 23, 24) |
| Segment: yellow, pink (the sheet's salmon), red | (78, 202, 12, 12), (93, 202, 12, 12), (108, 202, 12, 12) |
| One foot | (130, 203, 14, 11) |
| Annoyed head (salmon), mad head (red), mad head lit (red, shining) | (29, 220, 22, 24), (56, 221, 22, 24), (84, 221, 23, 24) |
| Walking, seven frames of four feet | x 107, width 40, at y 45, 63, 79, 95, 111, 128 and 146, each 12 px (the last 9) |

The Example panel (28, 118, 57, 34) shows how they overlap: the head, then four segments 8 px apart, the feet under.

- **He walks** across the stage's floor, turning at each wall, his feet cycling the seven frames and his head the two
  calm frames.
- **He turns by bunching up, never by flipping whole.** The owner, 2026-12-19: "When that wiggler hits the side of the
  wall and turns around, if it just flips horizontally, it's going to look a little strange. You're probably going to
  want to have the segments sort of bunch up into the corner before the direction changes." So the body follows its
  leader: each segment stands on the head's own path a fixed distance behind (8 sheet px, 16 at 2x). At a wall the head
  turns at once, and each segment walks on into the corner until it reaches the turning point, then turns there and
  follows back out. The segments crowd into the corner as the path folds, and each faces the way it walks. The charge
  turns the same way, faster.
- **Each body segment is a toggle** (the owner's spec): "a hit segment is red on press (mouse down), settles to pink
  (mouse up); hitting an already pink segment is again red on press, but settles back to yellow (segments are toggles);
  during each hit and for a few milliseconds after, he swaps to the salmon (annoyed) head." The few milliseconds are
  150, a number to tune. Each press squeaks, higher for each segment already pink. (The session's proposal had each
  press speed his walk; the owner's spec replaced it, and his walk keeps one pace until the charge.)
- **When all four are pink**: "he finally turns red, first from the head and then sequentially down the body with a short
  delay and animated pulse, and begins charging (he can't be calmed anymore)." The delay is 120 ms a part and the pulse
  a scale to 1.25 and back over 160 ms, with the lit head on the head's beat. He charges wall to wall at three times his
  walk for 3 s, the window shaking.
- **Then he launches** (the owner, over the session's proposals of calming down, trampling the flock, or chasing the
  pointer): "he finally breaks out of the popup and just flies out of the post like a steel chair trash can lid,
  escaping the page and leaving an empty popup." His flight is Steel Chair's lid's arc (`steel-chair/lid.ts`,
  `lidArcOf` and `lidAt`), spun in the plane, drawn on a layer of AdFlock's that is not clipped, so only the screen's
  edges cut it, as they cut the lid. His window stays, its stage empty but for his flower, which falls to the floor.
- **Keyboard**: each segment is a button, "Wiggler segment 2 of 4", pressed by Space or Enter down and released by its
  key up. The head is not a button.
- **Reduced motion**: he stands on one frame and does not walk, shake or pulse; his parts still change color, and when
  mad he vanishes (no flight) with the same sounds and the same empty stage.
- A fresh Wiggler with every load.

### 5.2 The keygen

**Decided** (over a serial for nothing, and a gag serial): an "Aura Generator" that is malware. A NAME field (the words
stay in the browser: never saved, never sent, gone at the next load), an AURA field showing 1,000,000, a progress bar
and a log. GENERATE fills the bar in steps, writing one log line a step, ends on the ERROR line, and opens another ad,
under the spawn limit; pressed again it starts over. It plays its music from its arrival. Its copy is section 7's.

### 5.3 Catching

**Decided.** One general kind, `catch`, any ad reskins with data: its sprite (emoji or image), its `motion`, the hits to
win, a time limit in seconds or none, and its words for a hit, a miss, the time running out and the prize. Two motions
(over whack alone, and over adding a shooting-gallery run):

- **whack**: a grid of six holes; the target pops up in a random hole for a while and down again. Each hole is a
  button; a press while the target is up is a hit, one on an empty hole a miss.
- **fly**: the target drifts and bounces about the stage. A pointer presses it (a hit) or the stage (a miss). Because a
  keyboard cannot tab to a moving thing, a crosshair is fixed at the stage's center and a **Swing** button hits only
  while the target crosses it: as much timing as a click.

The game starts at the first press in it. **Winning** (over a prize window that spends a spawn, and over closing its own
window): the stage becomes the prize screen in place, a `WINNER!!` heading blinking under three times a second (and not
blinking under reduced motion) and the ad's prize line, the call to action reads `CLAIM PRIZE` (and opens another ad,
as every call to action does), and a `Play again` link starts over. Running out of time shows the timeout words and
`Play again`.

### 5.4 What every toy keeps

A toy is play, never the way past: dragging the window by its title bar and its × stay as they are, so a toy needs no
path of equal difficulty ("An accessible path costs what the obstacle costs"), only one a keyboard can use. Nothing a
toy does is saved, sent or counted; a load deals fresh ones.

## 6. The gallery and the reference

**Decided.** A Storybook story beside the ads lays out every ad in `ads.ts`, live and clickable, the toys and decoys
working and the sounds playing: the owner previews an ad they write the moment they save the file. The parameters of
section 1 become `ads.ts`'s header comment.

## 7. The copy

**Decided.** The four toy ads' words are the owner's, approved on 2026-12-19 ("These are good as is"). The eleven
placeholders stay until the owner's own writing pass, plain content edits to `ads.ts` reviewed by the owner. The chat
ad's caterpillars become the Wiggler's ad.

- **Wiggler** (chat, large, alert ding, no decoy): `Hot Wigglers in your thread` / `Calm, single Wigglers want to meet
  YOU. Must love flowers.` / `Meet them`.
- **Keygen** (keygen, large, alert error, decoy dodge, music mayhem): title `AuraGen_v1.3_cracked.exe`; logo
  `AURA GENERATOR`; byline `v1.3 // cracked by MiNUS CREW // 2003`; scroller `greetz to every jabroni on divided world ...
  no mod bots were harmed in the making of this crack ... free aura 4 all ... if u paid for this u got scammed ...`;
  fields `NAME:` (placeholder `your name`) and `AURA:` (`1,000,000`); log `> Patching Aura.dll... OK`, `> Bypassing Mod
  Bots... OK`, `> Injecting 1,000,000 Aura...`, `> ERROR 0xDW03: Aura is not transferable`; button `GENERATE`.
- **Whack** (loud, large, alert chord, no decoy; 🤖, 5 hits in 15 s): `PUNCH THE MOD BOT & WIN!!!` / `Hit him 5 times in
  15 seconds and WIN a FREE iPod!*`; hit `POW!`, miss `MISSED!`, timeout `TIME'S UP!`, prize `You won a FREE iPod!* *iPod
  not included.`; button `PLAY NOW`.
- **Fly** (classic, large, alert chimes, decoy hydra; 🦆, 3 hits, no limit): `Catch the Duck!` / `Catch the duck 3 times
  and win a DATE with a CELEBRITY!!`; hit `GOTCHA!`, miss `*quack*`, prize `You have won a DATE with a CELEBRITY!! The
  celebrity will contact you.`; button `Enter now`.
- Every win: `WINNER!!` and `Play again`; the call to action `CLAIM PRIZE`.

The plain words (labels for a screen reader, the Lens's report) are in the plan, for the owner's review in its PR.

## 8. Shipping

**Decided** (the owner confirmed). AdFlock is live with no flag, so everything new is dark behind Divided World's
`adflock-toys` flag until the plan's last PR. The deployed AdFlock keeps dealing the eleven ads as now; only the lifting
PR puts the toy ads in its pool and restores the Wigglers. The mixer's option and the sounds check are tools nothing
reaches until then and need no flag.

## 9. The rules

- **The System acts; it never destroys what a player wrote.** Nothing changes what a post holds: the flock is drawn
  over the words.
- **No player is ever stuck.** Every window still drags by its title bar and closes by its ×, or its decoy's way; a
  toy's states end by themselves (the Wiggler's launch, the keygen's ERROR, a catch's timeout) or by `Play again`; a
  load deals afresh.
- **A response never proves a private fact.** Nothing is sent. The deal, the toys and the music read the screen's
  random and nothing about the post's author, its caster or anyone's reactions. The keygen's name stays in the page.
- **The fiction may lie; the log never does.** The ads' promises are an ad's fiction, as aura.finance's are; the log
  line and the card's words are unchanged, and the Lens's report says what the toys and the music are.
- **An accessible path costs what the obstacle costs.** The obstacle is the flock, and its paths are unchanged. The
  toys are play beside it, each usable by keyboard (5.4).
- **An obstacle blocks only what it sits on.** Unchanged: a window covers what it covers; a window not yet arrived
  covers nothing.
- **An effect fills the post, border to border.** The flock layer is unchanged; the Wiggler's flight leaves it, where
  leaving is the joke, as the lid's does.
- **KayfaBB never knows which instance it runs.** One engine change, the mixer's `loopFrom`, which names no instance.

## 10. Open

- Safari's and Firefox's decoders were not checked for gapless MP3 (the plan's review focus names it).
- The owner's writing pass over the eleven placeholders, and art for any ad that wants an image, are the owner's,
  outside this plan.
