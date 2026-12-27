# The short ad: script, draft 3

Record, written 2026-12-26, redrafted 2026-12-27. For a short ad that tells anybody who misses forums what Divided World is.
The cold open and every word on the cards are the owner's; the footage, timing and sound are proposed around them for the
owner to mark up. Drafts 1 (two wrestling commentators) and 2 (explaining cards) are in this file's git history. Part 1 is
filmed and the owner has passed it; part 2 is filmed and in a first cut, which waits on the owner.

## What the owner settled

- Text cards and quick cuts, no narration, watchable on mute. The footage carries the jokes.
- It is about people playing characters for a crowd, where the crowd is the other players. Nobody has to know or care about
  wrestling.
- Wide, with zooms and pans, and tighter ones than the first test's 3×.
- It opens on a nostalgic image of our own, goes straight to absurd adult humor that shows nothing, then into the music.
- A second line takes a moment to pop in under the first. A blank line in the text is a break for footage. The footage cuts
  faster toward the end, and the music fades out under the logo.

## Part 1: the desktop (12 seconds, no music)

A hill, a blue sky, two icons and a huge cursor. It is our own drawing: a new hill, our own folder and our own arrow, no
Windows logo and no copy of the photograph. Its sky is the blue sky at the top of the end card, so the ad ends under the
sky it opened on.

| Film | Picture | Sound |
|---|---|---|
| 0:00 | The hill and sky, very close. A cursor a third of the frame tall. It moves, and the camera follows a little late, with ease. | A room: a computer's fan, a bird outside. Mouse on a desk. |
| 0:02 | It arrives by two icons: **DIVIDED WORLD** (the coin) and a folder, **GOON CAVE**. Everything stops, long enough to read both. | The mouse stops. Only the fan. |
| 0:03.5 | It goes to the folder. It lands. It does not click. | One slide, sure of itself |
| 0:05 | It hesitates, and moves up over DIVIDED WORLD. It hesitates again. | A short slide. A chair creaks. |
| 0:06.5 | It drifts back toward GOON CAVE, quivering. The camera leans in. | The mouse rattling very quietly; the fan a little louder |
| 0:08 | It makes up its mind: one big spirited arc, onto DIVIDED WORLD. | A swoosh, the first sound from a game |
| 0:09 | Double click. | Two clicks, very close, very dry |
| 0:09.2 | **The supernova** (below). | |
| 0:12 | Black, on the song's first crash. | The song, over the last of the supernova's chord |

**The supernova, 2.8 seconds.** The icon squashes flat, stretches tall, and bursts. Stars pour out of it in a turning spiral,
near ones huge and out of focus. The board's six themes go off behind them as rings, each one taking the whole screen from
the last. The icon has become a solid coin; it spins, comes at the camera, and the camera dives into the black dot on its
white half. That is the cut to black, and the first card. The desktop is drawn in chunky 2003 pixels, and the double click is
the moment everything bursts into full detail.

**Its sound** is made, not found: a rubber squash and a stretch that rises; a burst; a run of chiming notes for the stars,
climbing faster as they spread; one low whoosh and one bright chord for each theme; and a rising note under all of it that
arrives on the song's first crash. The song is in G major (measured, and confirmed by the owner on 2026-12-27), so the
chimes and the rise are tuned to lead into G.

Its last chord is G itself. It lands with the song's first beat and rings out under the first bars: the first version stopped
dead just before the song, and the owner heard the cut.

**The end card's coin and themes are already built** (`instances/divided-world/ui/deck/EndCard.tsx`): a solid coin that spins,
and the six themes opening over one another. The supernova is that, let off its leash, and the ad begins and ends on the same
coin.

## Part 2: the song

The song starts at 0:12 of the film. It is 160 beats a minute: a beat is 0.375 s, a bar is 1.5 s, and every 6 s it opens on a
crash. It thins out by itself at 35.5 s and comes back full at 36.0 s. Every time below is the song's.

The breaks for footage shorten from 4.5 s to 1.5 s as it goes, down to a cut on every beat at 1:01.5. Then the last one holds a
single shot.

| Song | Card | Footage after it |
|---|---|---|
| **0:00** | **Remember forums?** | |
| 0:01.5 | | Three posts, three cuts. "Did you ever kill a zombie?" / "Only once" / "I killed 99 zombies but a witch ain't one" |
| **0:06** | **Play a character...** then, a bar later, **...or six** | |
| 0:09 | | New Character: along the classes, very close (Face, Heel, Jabroni, Technician). Then the Swap Mask list dropping open: six names. |
| **0:12** | **Perform for Aura** | |
| 0:13.5 | | Hotel Mario: "OF COURSE YOUR SPRITES LOOK LIKE THIS WITH THOSE STEAMBOAT WILLIE ASS FINGERS". The camera runs along the line. |
| 0:16.5 | | Straight down to his orbs, filling. |
| **0:18** | **Earn from Cheers...** then, a bar later, **...or Boos** | |
| 0:21 | | Hearts and fire landing on one post. Then a tomato, held over Hotel Mario's post by somebody whose own HUD is in the shot: SNUCKLES, JABRONI. Splat. |
| **0:24** | **Get booster packs** | |
| 0:25.5 | | The Vending Machine, BUY; the pack tears; the gold HIT turns over. A bar each. |
| **0:30** | **Boost posts...** | |
| 0:31.5 | | Chadluminum: "Big talk from a guy whose girlfriend went to 7 hotels in one night." Feelin' Fab's foil sweeps across it, and it holds long enough to read. |
| **0:34.5** | **...or bury them** | *The song thins out under this card.* |
| 0:36 | | **The song comes back on a steel chair**, into that same post. |
| 0:37.5 | | The tape peeling, tightest shot in the ad. |
| 0:39 | | Whoops!, Graffiti, AdFlock, and It's Curtains slamming shut. Two beats each. |
| **0:42** | **The mods,** then, two beats later, **Inhuman** | |
| 0:43.5 | | FanGaME's portrait, down to PERSONALITY CORE. QC-1000, for half the break: "Replay Value: high. Nobody has ever finished this thread." THE BOSS RENAMED THIS BOARD. |
| **0:48** | **The drama,** then, two beats later, **Consequential** | |
| 0:49.5 | | Snuckles: "That does it! I'll kindly take my Wigglers elsewhere!!!", for half the break. A warn bar filling. A character waiting in the Pound. |
| **0:52.5** | **Be the Champion?** then, two beats later, **Or get Banned?** | |
| 0:54 | | On a crash: the season's rankings and the Champion's trophy; the BANNED plate. A cut each bar. |
| **0:57** | **The choice is yours** | |
| 0:58.5 | | The cursor over the reactions, going to the heart, then the tomato, then the heart. **It quivers.** |
| **1:00** | **The forum is ours** | |
| 1:01.5 | | Four posts, a beat each, in four themes. |
| **1:03** | **Divided we stand** | |
| 1:04.5 | | One held shot. The HUD: HOTEL MARIO. Swap Mask. **CHADLUMINUM.** |
| **1:06** | **DIVIDED WORLD** / dw.gripe | On a crash. The coin, turning. The song fades out over 6 to 8 s. |

The film is about 1:25.

**Three things the cards leave to the picture:**

- *The crowd is the other players.* Whoever throws the tomato at 0:21 has a name, a class and a HUD of their own.
- *"The choice is yours"* is the desktop's joke again, with the same quiver.
- *"Divided we stand"* is one player with two masks: the two who have been fighting since 0:13. Nothing points at it.

The quote marks, dots and capitals above are evened out a little from the owner's text ("...or six", "...or bury them").

## Rules for the edit

1. **One thing to read at a time.** A card is alone on the screen, and a post meant to be read holds, or pans at reading
   speed, for as long as its words take.
2. **Every shot has one subject, and the frame is on it.** Post words at about 2.5×, objects at 4× to 6×.
3. **The camera is always going somewhere,** a push, a run along a line or a follow, and the cards are where it stops.
4. **No strobing.** The fastest cut is one a beat (2.7 a second), and the supernova's themes sweep across instead of
   flashing. More than three full-screen flashes a second can set off a seizure.

## The 40-second cut

The desktop, tightened to 10 s; "Remember forums?" (song 0:00 to 0:06); "Boost posts" and "...or bury them" (0:30 to 0:42);
"The forum is ours" and "Divided we stand" (1:00 to 1:06); the logo. Every join is on a crash.

## Filming close

The Deck was filmed 2,880 pixels wide, so its takes go soft past 1.5×, whether or not the full-size files were kept. A
strip of tape is 20 pixels tall on a page 810 pixels tall: 2% of the frame, and 7% at 3×. **So the close shots are filmed
again**, from the Deck's own scripts.

The camera moves in on the live page, and the page is drawn again at that size, so words stay sharp at any zoom. On
2026-12-26 a frame of a thread took about as long to film at 3× or closer (205 ms) as it did wide (231 ms). Filming the
whole page larger instead took 370 ms a frame at 3×, and at 4× was too slow to finish a test. Today's camera
(`tools/hype/camera.mjs`) does not offer the move: the test drove the browser's own setting around it, so a small addition
to the camera, with its test, comes first.

Both tests were the tape. The first went from the whole screen to 3×, then along with the hand as it peels, and the words,
the tape's grain and the roll all stayed sharp. The second pushed to 4×
as the hand arrived and crept to 6× while following the roll, and was as sharp.

**What was built** (2026-12-27). The camera has the move, `look`, with its tests. Everything else is in
`docs/research/2026-12-27-short-ad/`: the ad's own page (`stage.tsx`, linked into the e2e build only by `build.mjs`), the list
of shots with their times (`shots.mjs`), the filming (`close.mjs`), and the cards and the cut (`cut.mjs`). Each file's header
gives its command. The song, the takes and the films stay out of the repository.

A character's first post draws a debut band, and in a page made for a film almost every post is somebody's first. The ad's
page gives everyone an earlier post in a thread the film never opens.

## What it says about the game, checked on 2026-12-27

| The ad says | The game |
|---|---|
| ...or six | Up to six characters belong to one player, by the default setting. |
| Perform for Aura; Cheers or Boos | Each class earns from different reactions, and a Heel's are the excited, negative ones. The HUD shows an estimate until the daily settlement, so the orbs' shot is the ghost fill, never a payout. |
| Booster packs | A Booster is five cards. |
| Boost, or bury | The cards. A cover is a layer: the words under it survive, and the tape shows them coming back. |
| The mods, inhuman | The Boss and the Mod Bots, badged Personality Core. Every line of theirs here is from the season rehearsal's logs, with the characters' names changed. |
| Champion, Banned | The Season Champion's trophy is for first place at a season's end. A full warn bar bans a character for a limited time. |
| Hotel Mario and Chadluminum are one player | A player's own characters cannot react to each other, so every tomato is somebody else's. They can play Moves on each other, so the chair is legal. |

## What has to be made

| Shots | From | Work |
|---|---|---|
| The desktop | Nothing | New: the hill, two icons, the cursor and its path |
| The supernova | The end card's coin and themes | New: the squash, the stars, the rings, the coin at the camera |
| Its sound, and the desktop's | `instances/divided-world/ui/sound-synth.mjs` is a start for synthesis | New |
| The tape, Whoops!, Graffiti, AdFlock, the curtain, the foil | The Deck's takes 03, 01, 22, 15, 23 and 04 | The same scripts, filmed close, only the seconds used |
| Vending Machine, pack | `tools/hype/shot-pack.mjs` | The same, filmed close |
| FanGaME, QC-1000 | `tools/hype/shot-staff.mjs` and its stage | New framing. QC-1000's stage picture is a letter Q, and he has a portrait to use. |
| Zombies | The Deck's stage | New, short |
| The insult, the orbs, the tomato, the chair, the exit, Swap Mask | The front door's thread, on the film's stage | New: one player seated as both Hotel Mario and Chadluminum |
| New Character, the Pound, the rankings, the trophy, the BANNED plate, the renamed board | Their own stories | New framing. The renamed board's Boss is a stand-in there, and should be FanGaME. |
| The cards and the logo | The Deck's end card | New cards; the logo as it is |
| The zooms and pans | The camera | New: a move the camera can make while it films, and a path for each shot |

- **Left out on purpose:** Tune It Out, whose clips are from somebody else's cartoon, and every shot of Johnny or Grok, whose
  pictures are not Divided World's. Hotel Mario and the Wiggler are Nintendo's characters, drawn by the owner; whether they
  front an ad is the owner's call.
- **The song** is the owner's. It is not licensed for this repository and is not in it, and neither is the film.

## Answered

1. **Where it runs.** It is not a paid ad (the owner, 2026-12-27). It is posted by hand, so no ad review reads the folder's name
   and GOON CAVE stays.
2. **What a stranger does at the end.** It is posted once anybody can sign up (the owner, 2026-12-27), so the logo card needs no
   line about invitations.

## Part 1 is built

The desktop and the supernova are drawn and scored by code in `docs/research/2026-12-27-short-ad/`: `timeline.mjs` is the motion,
which `scene.js` draws and `sound.mjs` plays, and `shoot.mjs` films it. The film, the song and the board pictures it is made
from stay out of the repository.

**The wallpaper is flat until the burst.** The hill slides and grows exactly as the icons and the cursor do, as one desktop, with
no parallax (the owner, 2026-12-27). Real depth starts with the supernova.
