# The ringside ad: script, draft 1

Record, written 2026-12-26. A draft for the owner to mark up, for a short ad that tells anybody who misses forums what
Divided World is. It surveyed the Effects Deck's film (`docs/research/2026-12-21-effects-deck/film.md`), the two earlier
video designs, the front door, the glass's stories and the owner's song. Nothing here is filmed.

## The idea

**A forum argument, called live by two wrestling commentators.** Nobody explains the comparison. You see a 2003 message
board and hear a ringside crew lose their minds over it, and it makes sense at once. The booth never admits it is a
message board, and never says "kayfabe".

The turn at the end is what kayfabe is: the hero and the villain are the same guy.

**The argument is the front door's own Wiggler thread.** It is already a whole flame war (sprites, insult, comeback,
rage quit), the words are the owner's, and it is the first thing a visitor sees at dw.gripe. Whoever follows the ad
lands in the thread they just watched.

## The shape

42 seconds, on the song's own grid. The song is 160 beats a minute, so a bar is 1.5 s and a phrase is 6 s, and every
phrase opens on a crash. The song thins out by itself at 35.5 s and comes back full at 36.0 s, and the edit mutes that
half second outright. The gap is the punch line, and the crash after it is the logo. The ad ends on a phrase, so it
loops, and the last line sends you back to the first shot. These times were measured from the file, not judged by ear.

Booth: **PLAY** is the play-by-play, breathless. **COLOR** is the color man, on the villain's side. Both are captioned on
screen, since most people will meet this muted.

| Time | Picture | Booth | Sound |
|---|---|---|---|
| **1. The insult** | | | |
| 0:00.0 | The plain board. Snuckles's first post, the Wiggler walking on his sheet. | PLAY: First sprite sheet. Nice kid. | Crash, theme |
| 0:01.5 | Whip down to Hotel Mario's post, filling the frame: "OF COURSE YOUR SPRITES LOOK LIKE THIS WITH THOSE STEAMBOAT WILLIE ASS FINGERS" | PLAY: OH! HE WENT FOR THE FINGERS! | `ooh` |
| 0:03.0 | Hold on the post. Tomatoes start to count up under it. | COLOR: That was his FIRST SPRITE SHEET, you animal! | `boo`, building |
| **2. The heel** | | | |
| 0:06.0 | The React picker. A tomato goes in, then the count jumps. | PLAY: Listen to this crowd! They HATE him! | `boo`, full |
| 0:07.5 | Freeze on his avatar. A lower third slams in: **HOTEL MARIO · HEEL** | | Plate hit |
| 0:09.0 | Drop to his HUD. The ghost fill climbs through the orbs as the tomatoes land. | COLOR: He's a heel! They boo, he gets PAID! | Orbs |
| **3. The face** | | | |
| 0:12.0 | Chadluminum's post: "Big talk from a guy whose girlfriend went to 7 hotels in one night." Lower third: **CHADLUMINUM · FACE** | PLAY: And here comes Chadluminum! | `cheer` |
| 0:14.0 | Slow push on the words, long enough to read them. | COLOR: Seven hotels! SEVEN! | `laugh` |
| 0:15.0 | Pull wide. A folding chair comes in and hits his post on the bar at 0:16.5. | PLAY: CHAIR! HE'S GOT A CHAIR! | Chair hit |
| 0:17.0 | The dent settles; the chair clatters to the floor of the post. | PLAY: How do you TRAIN for that? | Clatter |
| **4. The glass** | | | |
| 0:18.0 | Hard cut to smoke and neon: New character. A name typed, then Face, Heel and Jabroni lit in turn. | COLOR: Pick a name! Pick a side! And POST! | Glass clicks |
| 0:21.0 | The Vending Machine. A Booster is bought, tears open at 0:22.5, and its gold HIT card turns at 0:23.25. | PLAY: He's buying cards! In the middle of a THREAD! | Pack tear |
| **5. The cards** | | | |
| 0:24.0 | Six cuts from the Effects Deck, a theme each: Whoops!, Graffiti, Hot Box, AdFlock and Glitter Bomb at 0.75 s each, then two bars of It's Curtains: shut, then open with confetti. | COLOR: Is that LEGAL? PLAY: It's ENCOURAGED! | Each card's own sound |
| **6. The exit** | | | |
| 0:30.0 | Snuckles's last post: "That does it! I'll kindly take my Wigglers elsewhere!!!" Three thrown things already in it. | PLAY: The kid's leaving! He's leaving the FORUM! | `ooh` |
| 0:32.0 | Hold on the post. | COLOR: He left LAST week! | `laugh` |
| 0:33.0 | Sink to the HUD: **HOTEL MARIO · HEEL · SECRET**. The pointer opens Swap Mask. | PLAY: Hold on. Wait. | Crowd dies away |
| 0:34.5 | He swaps. The plate turns over: **CHADLUMINUM · FACE · SECRET**. | PLAY: Those two are the same... | One click |
| 0:35.5 | Hold. | COLOR: ...GUY?! | **The music stops** |
| **7. The card** | | | |
| 0:36.0 | The end card: the coin, **DIVIDED WORLD**, **DW.GRIPE**, and under them "A forum and a fighting game all-in-one." | | Crash, theme |
| 0:39.5 | The card holds. | COLOR, quietly: So who's the KID? | `titter` |
| 0:42.0 | Loops to 0:00. | | |

The last question is never answered. It is the game: any mask might be anybody.

## The 24-second cut

Parts 1, 2, 6 and 7, with the song cut to match (0:00 to 0:12, then 0:30 to 0:42). It keeps the insult, the heel getting
paid, the twist and the card, and loses the glass and the effects.

## Lines to swap

- **0:01.5,** if a platform dislikes the post's language: crop to "THOSE STEAMBOAT WILLIE" and let the booth cover it.
- **0:09.0:** "That's not a problem! That's his JOB!" or "Every boo is a PAYCHECK!"
- **0:32.0:** "He'll be back by dinner!" or "This is his FOURTH farewell thread!"
- **0:36.0,** the card's line: "You were doing this in 2003 anyway." or no line at all.

## What it says about the game, checked on 2026-12-26

| The ad says | The game |
|---|---|
| Boos pay a Heel | `heel.ts`: excited, negative reactions pay it. The HUD shows an estimate until the daily settlement, so the shot is the ghost fill and never a payout. |
| Pick a name, pick a side | A new character takes a name and a class. |
| Cards come from a machine, in packs | A Booster is five cards, the last an uncommon or better. |
| One player can be both sides | Up to six characters each. A player's characters cannot react to each other, so every tomato here is the crowd's. They can play Moves on each other, so the chair is legal. |
| Nobody else can tell | The class tag says "secret", and no other player sees who plays whom. |

It leaves out the Boss, the Mod Bots, seasons and the Pound. A crooked referee who is a robot is its own ad, and so is
Loser Leaves Town.

## What has to be made

| Shots | From | Work |
|---|---|---|
| Part 5 | The deck's takes 01, 22, 11, 15, 13 and 23 | Cut only, if the full-size takes were kept. The previews in the repository are 960 by 540: fine for a rough cut, too small for the ad. If the takes are gone, their scripts film them again. |
| Part 7 | The deck's end card | The same, plus the new line. |
| Parts 1, 2, 3 and 6 | New | The front door's thread and cast on the film's stage, with one player seated as both Hotel Mario and Chadluminum. |
| Part 4 | New | The glass's own stories: New character, and the Booster packs' machine. `tools/hype/shot-pack.mjs` filmed the pack in November and is a start. |
| Lower thirds and captions | New | The card labels' plate, reworded. |
| The booth | New | Two voices. The owner and a friend, or two original designed voices. Never a copy of a real announcer. |

- **Left out on purpose:** Tune It Out, whose clips are from somebody else's cartoon, and every shot of Johnny or Grok,
  whose pictures are not Divided World's (`instances/divided-world/licenses.json`). Hotel Mario and the Wiggler are
  Nintendo's characters, drawn by the owner; whether they front an ad is the owner's call.
- **The song** is the owner's. It is not licensed for this repository and is not in it, and neither is the film.

## Open

1. **Where it runs.** Wide for YouTube and forums, tall for phone feeds, or both. A tall cut should be filmed at a phone's
   width, where the game has its own layout, and not cropped from the wide one.
2. **What a stranger does at the end.** Registration is by invitation, and the front door tells a visitor without one to
   ask somebody who plays. Either the ad waits until that opens, or its last card says so.
3. **Who calls the match.**
