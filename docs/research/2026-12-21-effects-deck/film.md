# The Effects Deck's film

Record, written 2026-12-24. The film Task 17 of `docs/plans/2026-12-21-effects-deck-plan.md` asks for: the final shoot, at
full size, and the edit the owner chose (cut A, issue #2545). Every still here is a frame of the finished film.

- **Length:** 23,054 frames at 60 a second, 6:24.233, at 1920 by 1080.
- **The takes:** filmed on 2026-12-24 at 2880 by 1620 from main at 7befabe91, except THIS, which was filmed again on this
  PR's camera after its first two takes failed (below). Each take passed all its own checks, with no error on its page.
- **Left out:** Blind Study alone, by the owner's choice. It was filmed.
- **Alternates used:** none.
- **The sound:** the music starts and ends with no fade, as the owner asked. The end card's last frame is held for one second
  more, so the last note rings out.
- **The music** is the owner's own recording. It is not in this repository, and neither is the film.

A take's seed is its id. "In the film" is what is left of a take after its cuts, which are in
`instances/divided-world/ui/deck/cuts-a.json`. The folders beside this file hold the earlier rehearsals, whose lengths may
differ by some frames.

| Segment | Seed | Starts | Take | In the film |
|---|---|---|---|---|
| 01-whoops | `01-whoops` | 0:00.000 | 1868 frames, 31.13 s | 1144 frames, 19.07 s |
| 02-kick-me | `02-kick-me` | 0:19.067 | 1176 frames, 19.60 s | 957 frames, 15.95 s |
| 03-autocorrect | `03-autocorrect` | 0:35.017 | 1897 frames, 31.62 s | 1280 frames, 21.33 s |
| 04-feelin-fab | `04-feelin-fab` | 0:56.350 | 776 frames, 12.93 s | 713 frames, 11.88 s |
| 05-feelin-glam | `05-feelin-glam` | 1:08.233 | 502 frames, 8.37 s | 364 frames, 6.07 s |
| 06-steel-chair | `06-steel-chair` | 1:14.300 | 1251 frames, 20.85 s | 1192 frames, 19.87 s |
| 07-whodunnit | `07-whodunnit` | 1:34.167 | 444 frames, 7.40 s | 402 frames, 6.70 s |
| 08-tune-it-out | `08-tune-it-out` | 1:40.867 | 1782 frames, 29.70 s | 1460 frames, 24.33 s |
| 09-laugh-track | `09-laugh-track` | 2:05.200 | 891 frames, 14.85 s | 623 frames, 10.38 s |
| 10-below-the-fold | `10-below-the-fold` | 2:15.583 | 553 frames, 9.22 s | 451 frames, 7.52 s |
| 11-hot-box | `11-hot-box` | 2:23.100 | 899 frames, 14.98 s | 579 frames, 9.65 s |
| 13-glitter-bomb | `13-glitter-bomb` | 2:32.750 | 614 frames, 10.23 s | 429 frames, 7.15 s |
| 14-this | `14-this` | 2:39.900 | 643 frames, 10.72 s | 371 frames, 6.18 s |
| 15-adflock | `15-adflock` | 2:46.083 | 1338 frames, 22.30 s | 1028 frames, 17.13 s |
| 16-time-machine | `16-time-machine` | 3:03.217 | 3128 frames, 52.13 s | 1620 frames, 27.00 s |
| 17-console-slog | `17-console-slog` | 3:30.217 | 1191 frames, 19.85 s | 935 frames, 15.58 s |
| 18-present-for-you | `18-present-for-you` | 3:45.800 | 1196 frames, 19.93 s | 1134 frames, 18.90 s |
| 19-you-were-saying | `19-you-were-saying` | 4:04.700 | 4203 frames, 70.05 s | 1567 frames, 26.12 s |
| 20-heads-will-roll | `20-heads-will-roll` | 4:30.817 | 704 frames, 11.73 s | 704 frames, 11.73 s |
| 21-jimmy-wails | `21-jimmy-wails` | 4:42.550 | 554 frames, 9.23 s | 470 frames, 7.83 s |
| 22-graffiti | `22-graffiti` | 4:50.383 | 1196 frames, 19.93 s | 818 frames, 13.63 s |
| 23-its-curtains | `23-its-curtains` | 5:04.017 | 909 frames, 15.15 s | 649 frames, 10.82 s |
| 24-stick-around | `24-stick-around` | 5:14.833 | 1160 frames, 19.33 s | 744 frames, 12.40 s |
| pile-up | `pile-up` | 5:27.233 | 4203 frames, 70.05 s | 3060 frames, 51.00 s |
| end | `end` | 6:18.233 | 300 frames, 5.00 s | 360 frames, 6.00 s, the last held |
| 12-blind-study | `12-blind-study` | not in the film | 432 frames, 7.20 s | none |

## What the shoot found

- **The cuts moved in four takes.** A scrub or a struggle ends when the game says so, so a take varies by some frames.
  Time Machine, Whoops!, Stick Around and Glitter Bomb had their cuts set again from their own frames, to keep the same
  moments. Both sides of every cut were looked at.
- **You Were Saying? ends on the rant.** The owner chose, on seeing the edit, to leave out the erasing that follows it. The
  scene ends at "something nice", where the rant's own text stops, held for a moment.
- **THIS failed twice, at the words it selects.** At full size the camera's pointer made the browser scroll the play form
  while the words were being selected, and the selection was lost. The camera now holds the page still while words are
  selected (`tools/hype/camera.mjs`).
- **Hot Debate's banner fire does not show.** The top of the page was looked for in every frame of the six takes whose board
  or scroll could show it (04, 09, 13, 16, 18 and 22), and it is never in view.

## The stills

**Whoops!** (`01-whoops`)

| The ink lands | Three coats | The words come back |
|---|---|---|
| ![the ink lands](film/01-whoops-1.jpg) | ![three coats](film/01-whoops-2.jpg) | ![the words come back](film/01-whoops-3.jpg) |

**Kick Me** (`02-kick-me`)

| The sign on the post | Booed and groaned: the sign splotched | The sign with three boot prints |
|---|---|---|
| ![the sign on the post](film/02-kick-me-1.jpg) | ![booed and groaned: the sign splotched](film/02-kick-me-2.jpg) | ![the sign with three boot prints](film/02-kick-me-3.jpg) |

**Autocorrect** (`03-autocorrect`)

| The Front Door's finished line | Three corrections stacked | The author has peeled one |
|---|---|---|
| ![the Front Door's finished line](film/03-autocorrect-1.jpg) | ![three corrections stacked](film/03-autocorrect-2.jpg) | ![the author has peeled one](film/03-autocorrect-3.jpg) |

**Feelin' Fab** (`04-feelin-fab`)

| Pearl: level 1 | Holo: level 2 | Prism: level 3 |
|---|---|---|
| ![pearl: level 1](film/04-feelin-fab-1.jpg) | ![holo: level 2](film/04-feelin-fab-2.jpg) | ![prism: level 3](film/04-feelin-fab-3.jpg) |

**Feelin' Glam** (`05-feelin-glam`)

| The play landed: the first post in pearl | Down the thread: the second post in pearl | The foot of the thread |
|---|---|---|
| ![the play landed: the first post in pearl](film/05-feelin-glam-1.jpg) | ![down the thread: the second post in pearl](film/05-feelin-glam-2.jpg) | ![the foot of the thread](film/05-feelin-glam-3.jpg) |

**Steel Chair** (`06-steel-chair`)

| The chair hits | The extinguisher, landed | Three chairs on one post |
|---|---|---|
| ![the chair hits](film/06-steel-chair-1.jpg) | ![the extinguisher, landed](film/06-steel-chair-2.jpg) | ![three chairs on one post](film/06-steel-chair-3.jpg) |

**Whodunnit?** (`07-whodunnit`)

| The post and its author | The card on the post | The byline is a stand-in |
|---|---|---|
| ![the post and its author](film/07-whodunnit-1.jpg) | ![the card on the post](film/07-whodunnit-2.jpg) | ![the byline is a stand-in](film/07-whodunnit-3.jpg) |

**Tune It Out** (`08-tune-it-out`)

| Static: the set covers the post | A false channel: a clip playing | The post, tuned in |
|---|---|---|
| ![static: the set covers the post](film/08-tune-it-out-1.jpg) | ![a false channel: a clip playing](film/08-tune-it-out-2.jpg) | ![the post, tuned in](film/08-tune-it-out-3.jpg) |

**Laugh Track** (`09-laugh-track`)

| The card on the post, the label in | The reader has found the cheer and the laugh | The beans post: the audience boos |
|---|---|---|
| ![the card on the post, the label in](film/09-laugh-track-1.jpg) | ![the reader has found the cheer and the laugh](film/09-laugh-track-2.jpg) | ![the beans post: the audience boos](film/09-laugh-track-3.jpg) |

**Below the Fold** (`10-below-the-fold`)

| Shut: the spoiler bar | Open: the words readable | The folded post |
|---|---|---|
| ![shut: the spoiler bar](film/10-below-the-fold-1.jpg) | ![open: the words readable](film/10-below-the-fold-2.jpg) | ![the folded post](film/10-below-the-fold-3.jpg) |

**Hot Box** (`11-hot-box`)

| The card on the post, the label in | The smoke over the words | Parted: the words show through |
|---|---|---|
| ![the card on the post, the label in](film/11-hot-box-1.jpg) | ![the smoke over the words](film/11-hot-box-2.jpg) | ![parted: the words show through](film/11-hot-box-3.jpg) |

**Glitter Bomb** (`13-glitter-bomb`)

| The burst | The drag: glitter riding the pointer | The glitter dragged down the page |
|---|---|---|
| ![the burst](film/13-glitter-bomb-1.jpg) | ![the drag: glitter riding the pointer](film/13-glitter-bomb-2.jpg) | ![the glitter dragged down the page](film/13-glitter-bomb-3.jpg) |

**THIS** (`14-this`)

| One note under its phrase | Three THISes on one post, as the caster sees it | A reader: the three notes |
|---|---|---|
| ![one note under its phrase](film/14-this-1.jpg) | ![three THISes on one post, as the caster sees it](film/14-this-2.jpg) | ![a reader: the three notes](film/14-this-3.jpg) |

**AdFlock** (`15-adflock`)

| Popup: the flock over the post | Wiggler: mad, turning red | Wiggler: launched out of the post |
|---|---|---|
| ![popup: the flock over the post](film/15-adflock-1.jpg) | ![wiggler: mad, turning red](film/15-adflock-2.jpg) | ![wiggler: launched out of the post](film/15-adflock-3.jpg) |

**Time Machine** (`16-time-machine`)

| The author finds a mess on his post | The rewind | The correction is back too |
|---|---|---|
| ![the author finds a mess on his post](film/16-time-machine-1.jpg) | ![the rewind](film/16-time-machine-2.jpg) | ![the correction is back too](film/16-time-machine-3.jpg) |

**Console Slog** (`17-console-slog`)

| The terminal: an empty prompt | Tired: the typing stops | Typed out: the post as written |
|---|---|---|
| ![the terminal: an empty prompt](film/17-console-slog-1.jpg) | ![tired: the typing stops](film/17-console-slog-2.jpg) | ![typed out: the post as written](film/17-console-slog-3.jpg) |

**Present For You** (`18-present-for-you`)

| The box on the post | The gift: Feelin' Fab, and the line | The splat: the post is ruined |
|---|---|---|
| ![the box on the post](film/18-present-for-you-1.jpg) | ![the gift: Feelin' Fab, and the line](film/18-present-for-you-2.jpg) | ![the splat: the post is ruined](film/18-present-for-you-3.jpg) |

**You Were Saying?** (`19-you-were-saying`)

| The real words on a long post | The rant, its paragraph come round again | The rant in full, where its text stops |
|---|---|---|
| ![the real words on a long post](film/19-you-were-saying-1.jpg) | ![the rant, its paragraph come round again](film/19-you-were-saying-2.jpg) | ![the rant in full, where its text stops](film/19-you-were-saying-3.jpg) |

**Heads Will Roll** (`20-heads-will-roll`)

| The orbit | Caught | The heads orbit on, one bigger |
|---|---|---|
| ![the orbit](film/20-heads-will-roll-1.jpg) | ![caught](film/20-heads-will-roll-2.jpg) | ![the heads orbit on, one bigger](film/20-heads-will-roll-3.jpg) |

**Jimmy Wails** (`21-jimmy-wails`)

| Three appeals, one drive: 1 of 3 | Turned: 2 of 3 | Turned: 3 of 3 |
|---|---|---|
| ![three appeals, one drive: 1 of 3](film/21-jimmy-wails-1.jpg) | ![turned: 2 of 3](film/21-jimmy-wails-2.jpg) | ![turned: 3 of 3](film/21-jimmy-wails-3.jpg) |

**Graffiti** (`22-graffiti`)

| The wall, full | The words scrubbed clear | Drawn over again: the wall as busy as it began |
|---|---|---|
| ![the wall, full](film/22-graffiti-1.jpg) | ![the words scrubbed clear](film/22-graffiti-2.jpg) | ![drawn over again: the wall as busy as it began](film/22-graffiti-3.jpg) |

**It's Curtains** (`23-its-curtains`)

| Three curtains deep | The halves part with confetti, the next curtain under | All three opened |
|---|---|---|
| ![three curtains deep](film/23-its-curtains-1.jpg) | ![the halves part with confetti, the next curtain under](film/23-its-curtains-2.jpg) | ![all three opened](film/23-its-curtains-3.jpg) |

**Stick Around** (`24-stick-around`)

| The takeover | The bar has slipped back | Broke free: back in the thread |
|---|---|---|
| ![the takeover](film/24-stick-around-1.jpg) | ![the bar has slipped back](film/24-stick-around-2.jpg) | ![broke free: back in the thread](film/24-stick-around-3.jpg) |

**The pile-up** (`pile-up`)

| The wall, sprayed on | The curtain open: the pile under it | The tape peeked: the words under it |
|---|---|---|
| ![the wall, sprayed on](film/pile-up-1.jpg) | ![the curtain open: the pile under it](film/pile-up-2.jpg) | ![the tape peeked: the words under it](film/pile-up-3.jpg) |

**The end card** (`end`)

| The first theme, open above the line | The coin and the plates coming in | All in, standing to be read |
|---|---|---|
| ![the first theme, open above the line](film/end-1.jpg) | ![the coin and the plates coming in](film/end-2.jpg) | ![all in, standing to be read](film/end-3.jpg) |
