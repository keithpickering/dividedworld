# The short ad: script, draft 5

Record, written 2026-12-26, redrafted 2026-12-27. For a short ad that tells anybody who misses forums what Divided World is.
The cold open and every word on the cards are the owner's; the footage, timing and sound are proposed around them for the
owner to mark up. Drafts 1 (two wrestling commentators) and 2 (explaining cards) are in this file's git history. Part 1 is
filmed and the owner has passed it; part 2 is filmed again to the owner's notes on its first cut (below).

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

The breaks for footage shorten as it goes, and the last one is a run of posts that ends at eight cuts a second.

| Song | Card | Footage after it |
|---|---|---|
| **0:00** | **Remember forums?** | |
| 0:01.5 | | Three posts, three cuts. "Did you ever kill a zombie?" / "Only once" / "I killed 99 zombies but a witch ain't one" |
| **0:06** | **Play a character...** then, a bar later, **...or six** | |
| 0:09 | | New Character: along the classes, very close (Face, Heel, Jabroni, Technician). Then the Swap Mask list dropping open: six names. |
| **0:12** | **Perform for Aura** | |
| 0:13.5 | | Hotel Mario: "OF COURSE YOUR SPRITES LOOK LIKE THIS WITH THOSE STEAMBOAT WILLIE ASS FINGERS". The camera eases along the line, a little past its end, and rests. Then it draws back until the tomatoes landing and the ghost filling his orbs are in one picture. |
| **0:19.5** | **Earn from Cheers...** then, a bar later, **...or Boos** | |
| 0:22.5 | | Hearts and fire landing on one post. |
| 0:24 | | The boos, paid. The settlement's own screen, "While you were away": Hotel Mario's orbs fill for real, one a second, from 2.10 to 5.30. The +3.20 is exactly what the ghost stood at in the insult's shot, and the screen says why: "Drew heat", scored as a Heel, and a new rank. |
| **0:27** | **Get booster packs** | |
| 0:28.5 | | The Vending Machine, BUY; the pack tears; four different cards turned over, a beat each; the gold one. Each card is whole in the frame. |
| **0:34.5** | **Boost posts...** | *The song thins out under this card.* |
| 0:36 | | **The song comes back on Feelin' Fab's foil**, onto Chadluminum's "Big talk from a guy whose girlfriend went to 7 hotels in one night." Then Feelin' Glam, down a whole thread. |
| **0:40.5** | **...or bury them** | |
| 0:42 | | Three steel chairs into that same post, the first on the crash, and then Below the Fold: the post is buried. |
| 0:46.5 | | The tape peeling, tightest shot in the ad. Whoops!, Graffiti, AdFlock, two beats each. |
| 0:50.25 | | It's Curtains, opened: the drumroll's lights, the halves away in confetti, and the post that was under it. |
| **0:52.5** | **The mods,** then, two beats later, **Inhuman** | |
| 0:54 | | FanGaME's portrait, down to PERSONALITY CORE. QC-1000: "Replay Value: high. Nobody has ever finished this thread." Then the band of FanGaME's own move, playing in full: BOARD RENAMED, "Renamed General to World -1." |
| **1:01.5** | **The drama,** then, two beats later, **Consequential** | |
| 1:03 | | Snuckles: "That does it! I'll kindly take my Wigglers elsewhere!!!" His warn thermometer climbs to 9/10, and on the crash at 1:06 it bursts, with his HUD under it stamped BANNED half a beat later. |
| **1:07.5** | **Be the Champion?** then, two beats later, **Or get Banned?** | |
| 1:09 | | The season's rankings; the Champion's trophy; then somebody scrolling down all six of their characters, every one of them banned. |
| **1:13.5** | **The choice is yours** | |
| 1:15 | | The cursor over the reactions, going to the heart, then the tomato, then the heart. **It quivers.** |
| **1:16.5** | **Divided we stand** | |
| 1:18 | | Posts, in every theme: a beat each, then two a beat, then three. From 1:20 the picture starts to shake, and by the end it is quaking. |
| **1:24** | **DIVIDED WORLD** / dw.gripe | On a crash, straight out of the quake. The Deck's own end card. The song has come round to its start, and fades out over 6 s. |

The film is 1:44.

**The owner's notes on the first cut (2026-12-27), and what each became:**

- *The song louder, to match the opening.* It is lifted 2.5 dB, and the opening let down 1.
- *More than white text on black; the pause menu's haze and transition, and the same for the end card.* Every card is on the
  Deck's two slabs over the glass's moving haze, in that part of the ad's own colors. A lit, leaning edge carries it on and
  off, as one glass screen crosses another. The end card is the Deck's, which the owner chose in December.
- *A Jabroni wants a groan.* Snuckles was groaned at on his own post, until the next round of notes replaced the shot (below).
- *Different cards turning; three chairs and a fold; the curtain opened; a move band; the ban after the bar; all six banned.*
  All as asked, in the table. The six are everybody the film has shown arguing.
- *"The forum is ours" cut; the run of posts longer, quaking, and straight into the end card.* As asked. The held shot of one
  HUD changing from Hotel Mario to Chadluminum has lost its place with it: the six banned characters now tell that joke.
- *Longer is fine.* It is 18 s longer than the first cut.

**The owner's notes on the next cut (2026-12-27), and what each became:**

- *Two scenes in a row were one scene twice: a post, its reactions, the orbs filling.* The first keeps the ghost filling. The second is
  now the settlement that makes that ghost real, after a bar of cheers, so the footage follows the card: cheers, then boos.
- *The turned cards too tight.* The pack's page had scrolled the top of each card out of the window; it is scrolled back, and every
  card is whole.
- *The landing cards of the boost and the burial off center.* Both shots open centered on the card as it lands.
- *Reply Guy took D-Guy's place in the test data, so the two do not belong together.* D-Guy is out of the film. The sixth character is Spritey, who
  asks the ad's first question.

**Three things the cards leave to the picture:**

- *The crowd is the other players.* Whoever reacts is somebody else playing a character of their own.
- *"The choice is yours"* is the desktop's joke again, with the same quiver.
- *"Divided we stand"* comes after a roster on which everyone who has been fighting since 0:13 is one player. Nothing points
  at it.

The quote marks, dots and capitals above are evened out a little from the owner's text ("...or six", "...or bury them").

## Rules for the edit

1. **One thing to read at a time.** A card is alone on the screen, and a post meant to be read holds, or pans at reading
   speed, for as long as its words take.
2. **Every shot has one subject, and the frame is on it.** Post words at about 2.5×, objects at 4× to 6×.
3. **The camera is always going somewhere,** a push, a run along a line or a follow, and the cards are where it stops.
4. **No strobing.** The fastest cuts, eight a second at the end, are between dark themes alone, so the picture's brightness
   hardly moves, and the supernova's themes sweep across instead of flashing. More than three full-screen flashes a second can set off a seizure.

## The 40-second cut

The desktop, tightened to 10 s; "Remember forums?" (song 0:00 to 0:06); "Boost posts" and "...or bury them" (0:34.5 to 0:46.5);
"Divided we stand" and the run of posts (1:16.5 to 1:24); the logo.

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
of shots with their times (`shots.mjs`) and of cards (`cards.mjs`), the filming (`close.mjs`), and the cut (`cut.mjs`). Each file's header
gives its command. The song, the takes and the films stay out of the repository.

A character's first post draws a debut band, and in a page made for a film almost every post is somebody's first. The ad's
page gives everyone an earlier post in a thread the film never opens.

The run of posts at the end is a pile-up, made up for it and not the board's record (the owner, 2026-12-28: "Variety is more
important than accuracy for the final rapid fire shots"). `run.mjs` lists its 36 posts, each with its poster, look, words and
cards: one kind of card on most posts in the first bar, and three to eight cards in the last. Three posts are in Cut to Pieces, and the picture cuts to each
as it bursts. Between them come two glimpses of Tune It Out's static, two consoles typing under Console Slog, two flocks of
AdFlock's windows, THIS on three posts, two presents and a Whodunnit?. Heads Will Roll is on four, each with its own crowd of
emoji. No face is seen twice in any six in a row, and the order keeps bright posts by bright ones, so that the cutting is not a
flashing. The stage is built with that list in it, so it is
built again when the list changes.

## What it says about the game, checked on 2026-12-27

| The ad says | The game |
|---|---|
| ...or six | Up to six characters belong to one player, by the default setting. |
| Perform for Aura; Cheers or Boos | Each class earns from different reactions, and a Heel's are the excited, negative ones. The HUD shows an estimate until the daily settlement, so the insult's shot is the ghost fill, and the settlement's screen is where it is paid. |
| Booster packs | A Booster is five cards. |
| Boost, or bury | The cards. A cover is a layer: the words under it survive, and the tape shows them coming back. |
| The mods, inhuman | The Boss and the Mod Bots, badged Personality Core. Every line of theirs here is from the season rehearsal's logs, with the characters' names changed. |
| Champion, Banned | The Season Champion's trophy is for first place at a season's end. A full warn bar bans a character for a limited time. |
| Six characters, all banned | A player may have six, and each ban holds one character for its stated time, so all six can be out at once. |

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
| The insult, the settlement, the orbs, the chairs, the exit, Swap Mask | The front door's thread, on the film's stage | New: the ad's own page |
| New Character, the rankings, the trophy, the BANNED plates, the move band | The ad's own page | New framing |
| The cards and the logo | The Deck's card titles and its end card, on the glass's haze | New cards; the end card as it is |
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

## The 40-second cut

Asked for once the long cut was settled. It is the same film with less in it: `cuts.mjs` lists both lengths, and `cut.mjs --short` lays this one.

- **The opening is 9 s.** It starts with the cursor already between the two icons, so the whole hesitation is kept.
- **The song's first 12 s, then its last 12 s, then its beginning again under the name.** The two stretches meet on a crash, in the same harmony, and
  the ending is the long cut's own build.
- **It leaves out** the settlement, booster packs, the drama and the Champion. What is left answers three questions: what it is, what you do, who
  is in charge.

| Film | Card | Footage |
| --- | --- | --- |
| 0:00 | | The desktop, the hesitation, the supernova. |
| 0:09 | Remember forums? | Spritey: "Did you ever kill a zombie?" |
| 0:12 | Play a character... / ...or six | The mask list opens. |
| 0:15 | Perform for Aura | Hotel Mario's insult, whole in the frame; the tomatoes; the ghost fills. |
| 0:19.5 | Boost posts... / ...or bury them | The rainbow on the crash, a chair, Below the Fold. |
| 0:24.75 | The mods, / Inhuman | The warn thermometer at 9/10; it bursts on the crash, and BANNED. |
| 0:28.5 | Divided we stand | Three seconds of posts, faster and faster. |
| 0:33 | DIVIDED WORLD / dw.gripe | The name, 7 s, the song fading. |

## The portrait film

Asked for with the pull request (the owner, 2026-12-27): the 1:44 film at 9 by 16 for a phone, with the same script, timing, song and characters.
It is filmed again, not cropped: `close.mjs --tall` opens each page in a phone's window, and `tall.mjs` says how each shot is framed there;
`shoot.mjs --tall` draws the opening. What differs:

- **A finger, not a cursor.** After the desktop, a pale disc shows each touch.
- **Text cards break into rows** on bands that run off both sides, leaning 8 degrees, each row's letters as large as the width allows (the owner,
  2026-12-27).
- **The six banned characters are swiped through**, two at a time.
- **The graffiti wall has three hands, not five**: a phone's post is smaller, and a wall takes only so much paint.
- **The booster is bought with a swipe** from the pack down the machine to its button.
- **A post is read as the eye goes along it** (the owner, 2026-12-27, who found the first cut lingering): "I killed 99 zombies" is held before the
  camera goes over to the witch, Hotel Mario's lines are followed to FINGERS and then down to the tomatoes and the orbs.
- **The seven hotels are shown whole, with the camera still** (the owner, 2026-12-28): the post is short, and the cheers going up are what moves. The shot
  has half a bar more than the wide film's, taken from the front of the payout after it.
- **The rainbow and the glitter get the same time**, each opening on its own card: a rainbow for a post, then for a whole thread. At
  the wide film's three seconds, the rainbow lingered.
