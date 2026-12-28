Record, written 2026-12-23.

# The Effects Deck on real posts (design)

The film's takes were built on a small sample world written by hand. The owner likes the footage and not its words: "The
mock threads are a step above Lorem Ipsum but they still come off as generated data, which could put a bad taste in
people's mouths." This design puts the owner's own posts under every effect, and carries the other notes that wait for a
reshoot (issue #2417). It changes the film's world and takes, and nothing a player can reach.

## 1. What the owner settled

- **Real posts, as canvases.** "All posts in prod now are just me as different characters or staff personas, so no
  permission issues." "Card plays on these posts in prod are mostly arbitrary, we can just use them as canvases mostly."
  "Let's try to cobble this together in a lively way." The owner approved the list in section 2 on 2026-12-23.
- **The posts and pictures go in this repository.** "Go ahead and use the character posts and avatars in the repo."
- **Pictures.** "Hotel Mario and Snuckles: use their front door avatars in place of the remote ones."
- **Spritey.** "We can freely license the drawing but not the character itself, which is mine."
- **Themes.** Steel Chair's objects are each shown in a theme of their own: "fire extinguisher, in particular, looks good
  on a dark theme for contrast with the white smoke."
- **Debut plates.** "Essentially every post has a plate row above it", which real threads would not show.
- **Time Machine** is filmed with two players: one cleans a post, and another casts the card and the mess comes back.

## 2. The posts

They are in `docs/research/2026-12-23-deck-real-posts/real-posts.json`: 15 threads, 36 posts, each thread with a key. `key#n`
below is that thread's nth post.

| Segment | Post | Notes |
|---|---|---|
| 01 Whoops! | `system#1`, `system#2` | |
| 02 Kick Me | `buildings#2` | "I'm a good guy now!", cast by its author, Snuckles |
| 03 Autocorrect | the Front Door's `hotelmario` line about the thumbs up, then `lisa#2` | the Front Door's three corrections as they are; then "busy" three deep: "Faithful", "Beautiful", "TRAMP!!! HOW COULD YOU LOVE HIM???" |
| 04 Feelin' Fab | `chairs#4` | |
| 05 Feelin' Glam | `no-more-fangames` | the whole thread |
| 06 Steel Chair | `chairs#1` to `#4` | one object each, one theme each; the extinguisher on a dark one |
| 07 Whodunnit? | `favorite-fangame#2` | |
| 08 Tune It Out | `no-more-fangames#3` | |
| 09 Laugh Track | `left-4-dead#3`, `pointless#2` | |
| 10 Below the Fold | `important#1` | the longest post there is, slammed into one bar |
| 11 Hot Box | `buildings#3` | |
| 12 Blind Study | `buildings#1` | |
| 13 Glitter Bomb | `nerds#1`, `nerds#2` | Spritey is bombed; the glitter is dragged from the first over the second |
| 14 THIS | `administrator#1` | "hooves" is one of its three phrases |
| 15 AdFlock | `wiggler#1` | the Wiggler ad over the Wiggler sheet |
| 16 Time Machine | `lisa#1` | two players |
| 17 Console Slog | `system#1` | the owner asked for a longer post on seeing the take of `system#3` (PR #2477) |
| 18 Present For You | `nerds#2`, `chairs#4` | unwrapped by its author, Spritey; then a bad one, on Johnny's post: the owner asked for a negative outcome on seeing the first take (PR #2477) |
| 19 You Were Saying | `wiggler#1`, `wiggler#2` | "make a game" / "Famous last words" is the real play |
| 20 Heads Will Roll | `building-situation#3` | |
| 21 Jimmy Wails | `pointless#1` | |
| 22 Graffiti | `has-a-point#1` | |
| 23 It's Curtains | `building-situation#1` | |
| 24 Stick Around | `yo-fangame#1` | |

The pile-up is filmed on `no-more-fangames#1` in its own PR (#2216), before this plan's takes.

## 3. How it is built

**One world, made by the tools there are.** A script seeds the engine's in-memory backend with `real-posts.json` and runs the
film's own `snapshot` over it, so `world.json` is in the format the stage already reads and no one types it by hand.
Weighed against reading the deployed database with the snapshot command: that needs a reader's account and mailed code, brings
every reply and test post of a thread, and would freeze a page of the private instance into a public repository. Weighed
against writing the posts inside each take: the words would live in 24 places.

**Real authors act.** Several beats are the author's own: a present unwrapped, a sign taped to one's own back, a tail
erased. The stage can sit as a snapshot character's player as well as a film seat, so the author on film is the real one.
The cast still cast the cards. The Snuckles of the film's cast is not used as a seat in these takes, since the real
Snuckles is in the threads.

**No debut plates.** Each snapshot character is given an earlier post in a thread the film never opens, so no thread shows
its first. This is how it stands in the instance, where each of them has posted before.

**A theme for each example.** A segment may name a look for each of its examples in the run sheet, beside its own `look`.
The laid test on the segments' looks is unchanged.

## 4. The masks, ways out, scale

The posts are public words by characters whose player approved this. No class, account, reaction or time of reading is
taken from the instance, and `real-posts.json` holds none. The film's world gives its real characters no revealed class.
No state is added, so none needs a way out. Nothing here runs in a player's build, so no cost grows with an instance.

## 5. Open

- Grok's picture is the Big Grin, a rage comic face. Its oldest documented use is a comic submitted to deviantArt on 2009-04-14
  by ActiveMobius (Know Your Meme, quoted by the owner); who first drew it is not established. Its row in `licenses.json` says
  so, and that it is not licensed here.
- The film's length and its track are the first plan's Task 17, as before.
