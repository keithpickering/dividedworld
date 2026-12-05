# The Effects Deck: design

Record, written 2026-12-05. A design session with the owner for a video that shows every card effect drawn on a post,
one after another, each with a label naming the card, over instrumental music the owner supplies: "sort of like the
montage portion of a Nintendo Direct". The plan is `docs/plans/2026-12-05-effects-deck-plan.md`. The label's board is
`docs/research/2026-12-05-effects-deck/labels.html`, written by `gen-labels.mjs` beside it.

Nothing here changes the game. The deck is filmed from a stage story on the in-memory fake with the repository's
film tools, as the commentary video was (`docs/plans/2026-11-21-commentary-video-design.md`), and no screen, rule or
payload of the app is added.

## 0. What the owner asked for

- **What it shows:** "how each effect is used, how it can stack, how it can be dealt with, and just a general demo of
  the experience (visuals and sound)". Whoops! is scrubbed "in a humanlike pattern", Tune It Out "searches through the
  channels", and a card with random or incidental parts shows several examples ("YWS adding a short bit to a long
  post, a long bit to a short post, and so on").
- **Every board look** appears.
- **Not filmed until the glass redesign is complete.**
- **A label** for each card, which "should transition in and out in an after effects-esque manner".
- **The music** is the owner's own, chosen to fit the length the deck needs.

## 1. Decisions

Each was asked one at a time and answered by the owner, except where marked as the session's own choice. The owner
read those choices with the design's two sections and confirmed them.

1. **Scripted takes** (the owner, over screen-recording by hand and over a mix of the two). Every segment is a script
   on the frame-exact camera in `tools/hype/camera.mjs`, which draws 60 frames for every second of the page's own
   virtual time. A take is filmed again with one command whenever a card or a look changes. Scrubs, dial turns, peeks
   and key-mashing are pointer and key paths built on `tools/hype/pointer.mjs` (`glide`, `buzz`).
2. **The roster is every card that draws on a post** (the owner, over only the cards that move or make sound, and over
   adding the thread cards). These are the 22 cards whose rules set `drawsEffect`, plus Glitter Bomb and Feelin' Glam:
   24 cards. Overreaction, Line Cutter and Main Event draw nothing on the post and are left out. A test holds the deck
   to this list (plan, Task 5), so a card added later that draws on a post fails the deck's test by name until it has
   a segment.
3. **The play form is shown only where the caster's choice shows** (the owner, over showing it for every card and over
   showing no play form at all). Eight segments open in the caster's seat with the play form: Whoops! (the color),
   Autocorrect (the phrase), Hot Box (the color), THIS (the phrase and words), Time Machine (the version), Laugh Track
   (the cues), Stick Around (the sentence) and It's Curtains (the fabric). The play form is cut fast, to about 1.5 s.
   Every other segment opens as the effect lands live.
4. **Stacking is shown within segments and in a pile-up** (the owner, over either alone). A stackable card's segment
   climbs its own stack. A closing pile-up lands eight cards on one post, the instance's limit (`postEffects: 8`), and a
   reader digs through them.
5. **The looks rotate, matched to the card** (the owner, over chapters by look and over changing the look within a
   segment). There are seven looks: House light, House dark, Blue Steel, Midnight, Hot Debate, Fan Site and Minimal
   Green. Each segment is filmed in one look. Each look has three or four segments, and no look appears twice in a row.
   In the pile-up, the look changes each time a layer is cleared.
6. **The music is a bed; the cuts are free** (the owner: "We don't need the cuts to match the music for this purpose,
   the music will mainly be there just to prevent a mostly-silent video"). The deck has one length, the sum of its
   takes. The edit prints it, and the owner picks a track at least that long. Weighed: snapping each cut to a bar
   within each segment's slack, and cut times marked by hand.
7. **The label is design C, two slabs** (the owner, from the board's three; over A, a seam plate in the glass's
   material, and B, the card's face tossed onto the corner). A slab in the card's alignment color wipes in, and a dark
   slab follows a beat behind, carrying the card's mark, its name in Anton, and its alignment and rarity in Barlow
   Condensed. The color is left showing as an offset edge. On the way out, both slabs wipe off to the right in the same
   order. In about 0.7 s, held about 3 s, out in about 0.4 s. The timings, easings and sizes are the board's
   (`labels.html`, section C of its stylesheet).
8. **No chip naming the look** (the owner). The deck is about the cards, and the looks speak for themselves.
9. **The HUD is in frame, and the label sits above it** (the owner, over hiding the HUD outside plays and over no HUD).
   Every segment is filmed from a player's seat, so the redesigned glass is in every shot. The label sits bottom left,
   just above the HUD's top edge.
10. **It ends on the instance's name over the glass's air** (the owner, over the clean post with the board's banner,
    and over a cut to black). The pile-up's last layer clears, and the deck cuts to the glass's air with the title
    lockup reading "Divided World" and a fact strip reading "dw.gripe". It holds about 4 s while the music fades out.
    No other words appear.
11. **Real posts from the deployed instance** (the owner, on reading the run sheet: "it would be nice to pull real
    examples from the deployed instance. It is currently just test posts from me as various characters + real mod bot
    activity, which likely makes a more authentic demo than only generated posts"). Section 3 says how this is done
    within the rules.
12. **The snapshot is committed** (the owner, over keeping it on the owner's machine only), as
    `instances/divided-world/ui/deck/world.json`, so a cloud build session can pick posts and film from it. Once the
    repository is published, anyone can read these posts.

## 2. The session's own choices

The owner confirmed these with the design's sections.

- **Hard cuts** between segments, as a montage cuts. Each segment's length is its take's.
- **Repeatable takes.** Before the page loads, the camera replaces `Math.random`, `crypto.getRandomValues` and
  `crypto.randomUUID` with a stream seeded per take. Steel Chair's throw, Glitter Bomb's burst, Tune It Out's channel
  deal, AdFlock's windows and Whoops!'s suds then fall the same way on every run. Nothing in the engine changes for
  this.
- **The sound is the game's own, rendered after the take.** The camera starts Chromium with `--mute-audio`, and its
  virtual clock does not drive a live `AudioContext`. So before the page loads, the camera puts a recording context in
  the place of `window.AudioContext`. It offers the surface the mixer uses (`AudioContextLike` in
  `engine/ui/audio/mixer.ts`: gain, buffer source, media element source, compressor, biquad filter, convolver,
  `createBuffer`, `decodeAudioData`). It keeps its `currentTime` on the page's virtual clock and writes a score: every
  node, connection, parameter change, buffer and start and stop, each at its virtual time. A media element's play,
  pause, seek and volume go on the score too. After the take, the score is played into an `OfflineAudioContext` in the
  same headless browser and written out as a WAV of the take's exact length. The mixer's limiter, plate reverb and
  filters are therefore the game's own, at the frame they belong to. Tune It Out's channel clips are video elements,
  and their sound comes from the clip's own audio, decoded and started at the times the score gives. Weighed and left
  out: stepping a real `OfflineAudioContext` frame by frame inside the page, which depends on the audio thread
  answering while the page's virtual time is paused; and a hand-made table of which sound plays when, which is what the
  commentary edit did for two sounds (`SOUND_FOR` in `tools/hype/edit-commentary.mjs`) and does not scale to the dozens
  of sounds here.
- **The mix.** Game sounds play at their own levels; their files are already normalized (`ui/sounds.ts`). The music
  bed dips 8 dB while a game sound plays, with the commentary edit's ramps (`duckExpression`). It fades in over the
  first 0.5 s and out over the end card. The whole deck is leveled to −14 LUFS integrated. The edit refuses a track
  shorter than the deck and names the shortfall. The track is the owner's and is never committed.
- **The sound captions are hidden.** The label names the card, there is no speech, and the captions would cover the
  post.
- **The seat.** A segment that shows a play is filmed from the caster's seat, then cuts to a reader's seat to show how
  a reader gets through the effect. How a segment ends depends on the card:
  - where a reader can clear the effect, on the reader doing so;
  - where only the author can (Present For You, You Were Saying?), in the author's seat;
  - where the effect is permanent or wears off with time (Steel Chair, THIS, Feelin' Fab, Jimmy Wails, Kick Me,
    Whodunnit?, Blind Study, Time Machine), on it settled. There are no time skips.
- **The label is drawn in the stage page** during the take, under the pointer and over the post, with
  `pointer-events: none`. It is filmed in one pass with the real fonts, and there is no compositing step. It reads the
  card's name, alignment and rarity from the card's rules (`cardOf`) and its mark from the card's `mark.svg`, so it
  cannot disagree with the game.
- **The pile-up carries no label.** Every card in it has already been named.
- **Output:** 1920 by 1080 at 60 fps, from frames drawn at 1440 by 810 CSS pixels at a scale of 2 (the camera's
  default), H.264 with AAC audio at 48 kHz.

## 3. Real posts, within the rules

- **No session reads the deployed instance.** Build sessions and their subagents touch no deployed database, bucket
  or connector (CLAUDE.md, "A standing permission is written down"), so the snapshot is the owner's act, run on the
  owner's machine.
- **The snapshot is what a reader sees, by the server's own rules.** `tools/deck/snapshot.ts` signs in to the deployed
  instance through the app's own data client (`createSupabaseApi`, `web/src/data/supabase.ts`) as a reader account
  that holds no character. It signs in with `verifyCode`, by the code mailed to that account, so no token or password
  is asked for or stored. It then reads the board with the same calls the screens make: boards, threads, thread pages
  with their effects, and character profiles. Those calls already hold "A response never proves a private fact", so
  what comes back is what any reader sees, and there is no second list of what is public to drift from the policies.
  Weighed and left out: reducing an admin's export (`tools/export-instance.mjs`) by a list of public tables and
  columns. The export holds every private fact, and its list would restate the database's policies by hand.
- **It refuses a reader with a character.** A signed-in player's reads mark their own characters, their own reactions
  and their own classes. The tool stops before it reads the board if the account it signed in as holds any character,
  and names the reason.
- **What it keeps:** the posts' words, authors, dates and public reactions; the characters' public fields and
  avatars; and the public plays on each post, with their config, seed and caster, as a reader receives them. Mod Bot
  posts and warnings come with them, as any reader sees them.
- **The seat is never a real character.** The HUD shows the viewer's own masks and classes. The seat, every caster in
  a play-form segment, and the author in a segment that ends in the author's seat are the film's own made-up cast
  (`FILM_CAST`, `instances/divided-world/ui/hype/stage-world.ts`). In the fake, every real character belongs to one
  stand-in player that is never the seat, and none of them is given a class the HUD could show. So nothing in the deck
  ties the owner's masks together or shows a hidden class.
- **Real plays, replayed live.** Where a real play suits a segment, the deck lands it again live on its real post,
  with its real caster, config and seed, so a Mod Bot's real Autocorrect phrase or Whoops! ink lands as it did. A play
  the deck makes itself is a film character's.
- **Gaps are filled and marked.** Where the snapshot holds no post a segment needs (a long post with a phrase repeated
  for Autocorrect, a post of the seat's own for an author's beat), a film character writes one for the deck. The run
  sheet marks each post as real or written for the deck.

## 4. The run sheet

▶ marks a segment that opens with the play form. Each look has three or four segments, and no look appears twice in a
row. The order alternates loud segments with quiet ones and keeps related cards together.

| # | Card | Look | What happens |
|---|---|---|---|
| 1 | Whoops! ▶ | House light | Color picked; the ink lands, then a second and third coat; a reader scrubs in a humanlike pattern until the words come back |
| 2 | Kick Me | Fan Site | The sign slaps onto the top border; boot prints |
| 3 | Autocorrect ▶ | Midnight | Three examples: one word taped; a phrase taped everywhere in a long post; three corrections stacked. A reader peeks a strip; the author peels one |
| 4 | Feelin' Fab | Blue Steel | Pearl, then holo, then prism, over three plays; the pointer moves so the foil shifts |
| 5 | Feelin' Glam | House dark | Every post in the thread steps up a level |
| 6 | Steel Chair | Hot Debate | All four objects on four posts (chair, can, ladder, extinguisher), then three chairs on one post |
| 7 | Whodunnit? | House light | The byline becomes a stand-in |
| 8 | Tune It Out | Minimal Green | Static; the reader turns both dials through false channels to the lock |
| 9 | Laugh Track ▶ | Fan Site | Cues picked; the pointer finds them for a laugh, a cheer and a boo |
| 10 | Below the Fold | Blue Steel | The row slams shut into a spoiler bar; it is opened, then closed again |
| 11 | Hot Box ▶ | Midnight | Color picked; the smoke rolls in; the pointer parts it, and it rolls back |
| 12 | Blind Study | House dark | Reaction totals withheld |
| 13 | Glitter Bomb | Hot Debate | The burst; the pointer drags glitter down the page past the character's other posts |
| 14 | THIS ▶ | House light | Phrase and words picked; the highlighter swipe and the note, three on one post |
| 15 | AdFlock | Minimal Green | Ads close, dodge and spawn more; one is dragged by its title bar |
| 16 | Time Machine ▶ | Blue Steel | Version picked; the rewind streaks, then the VHS frame |
| 17 | Console Slog | Minimal Green | Keys mashed until the post is typed out |
| 18 | Present For You | Fan Site | From the author's seat: the unwrap |
| 19 | You Were Saying? | House dark | Three examples: a short tail on a long post; a long tail on a short post; three chained. The author erases one with a hold |
| 20 | Heads Will Roll | Midnight | The emoji orbit; the pointer catches one to react |
| 21 | Jimmy Wails | House light | The donation carousel turns; three plays, one drive |
| 22 | Graffiti | Hot Debate | The wall under a post; a reader scrubs a patch clear |
| 23 | It's Curtains ▶ | Fan Site | Fabric picked; the drumroll, whoosh and ta-da with confetti, three curtains deep |
| 24 | Stick Around ▶ | House dark | Sentence picked; the reader is pulled into the takeover and breaks free with a hard scroll |
| P | Pile-up | all seven | Eight cards on one post: Graffiti under the words; Whoops!, Steel Chair, Feelin' Fab, THIS and Autocorrect on them; Hot Box, It's Curtains and Tune It Out over the row. The reader tunes the dials, opens the curtain, parts the smoke, scrubs the ink and peeks the tape. The look changes with each layer cleared |
| E | End card | the glass | "Divided World", with "dw.gripe" under it |

If the engine refuses any card in the pile-up's set together (the covers' order is `rowOrder` in
`instances/divided-world/ui/index.ts`), the plan names the alternates: Below the Fold and AdFlock.

## 5. The rules

- **The layers.** The stage, the run sheet, the label, the snapshot and the deck's own posts are Divided World's
  (`instances/divided-world/ui/deck/`). The camera's seeding, the score, the snapshot tool, the takes and the edit are
  the repository's tools (`tools/deck/`, beside `tools/hype/`, whose modules they import). The engine is not changed,
  and it learns no instance's name.
- **The masks.** Section 3. Nothing the deck adds is read by the app. The stage is drawn only by the story route and
  Storybook, on the fake.
- **Ways out.** No state is added that a player, a character or a post can be put in.
- **At a busy instance.** Nothing here runs in an instance. The snapshot reads a few threads once, on the owner's
  command.
- **The fiction and the log.** Everything on screen except the label and the end card is the game drawing itself: the
  takes are filmed from the real effects on the real engine. The label's words come from the cards' rules.
- **Copy.** The deck has no words for a player beyond the cards' names, alignments and rarities, which it reads from
  the rules, and the end card's two lines.

## 6. The gate

The tools, the stage and the takes can be built now. **The final film waits** for the glass's screens (step 2b of the
glass language, `docs/plans/2026-12-03-glass-screens-plan.md`) to be complete, which is its Task 11 merged. Until
then, the HUD, the hand and the play form are not in their final look. Step 2a (#1447) comes before it.

## 7. Open

- **Where it is published,** and whether the front door or an Updates post links it. Not asked.
- **Whodunnit?'s reveal line.** The card's one line saying whose post it was shows only after the card ends. The deck
  shows the card while it is live. A time skip to the line was not chosen, and the run sheet leaves it out.
- **The pile-up's set.** Section 4 names eight cards and two alternates; whether the engine takes those eight together
  is found in the build.
- **The music.** The owner chooses it once the edit prints the deck's length.
