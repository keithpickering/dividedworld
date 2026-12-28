Record, written 2026-12-23.

# The Effects Deck on real posts (plan)

Carries out `docs/plans/2026-12-23-deck-real-posts-design.md`. Six PRs from `main`, one task each. The acceptance pack is
`docs/plans/2026-12-23-deck-real-posts-acceptance/`; PR 1 lays it as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-23-deck-real-posts-acceptance --pr 1`). When all six are on main, Task 17 of
`docs/plans/2026-12-21-effects-deck-plan.md` makes the film.

**Flags.** None. A player's build holds none of this: the deck is a story and the takes are tools.

**The layers.** Instance and tools. No engine file changes; a task that finds it needs one stops and says so.

**A shoot is slow.** A take is about 20 minutes. Dry-run every beat first, shoot takes one after another in the background, and
work on the next while one films.

**The words** are the owner's and are never changed, shortened or corrected, spelling included.

## Task 1. The world of real posts

Model: sonnet
PR: 1, after none

**Files:**

- `instances/divided-world/ui/deck/real-posts.json` (new): `docs/research/2026-12-23-deck-real-posts/real-posts.json`, as it is.
- `tools/deck/real-world.ts` (new), run with `node --experimental-strip-types`: seeds a fake with `real-posts.json` and
  writes `instances/divided-world/ui/deck/world.json` with `snapshot` (`tools/deck/snapshot.ts`). `[quote=#n]` becomes a quote of
  the thread's nth post. Run twice it writes the same bytes, and `--check` fails when `world.json` is not what it would write;
  the check is a test of this PR, driven red once on a changed word.
- `instances/divided-world/ui/deck/pictures.ts` (new): `PICTURES`, a picture pair for each character by name. Hotel Mario's and
  Snuckles's are the Front Door's files. The other three come from `docs/research/2026-12-23-deck-real-posts/`, moved to
  `instances/divided-world/ui/avatars/`, each with its row in `licenses.json`: Spritey's under the layer's terms, with a note that the
  character is Keith Pickering's own and is not licensed here; Johnny's and Grok's with terms of their own that say they are
  not licensed here, and their source. Grok's names the Big Grin and its oldest documented use, by ActiveMobius on deviantArt
  on 2009-04-14 (Know Your Meme), and does not say that ActiveMobius drew it.
- `instances/divided-world/ui/deck/deck-world.ts`: the pictures, the authors and the earlier post (Spec). The Wiggler sheet's
  address in `wiggler#1` is replaced by the bundled file's as the world is seeded, as the Front Door's post has it.
- `instances/divided-world/ui/deck/Deck.board.stories.tsx`: `seatAs('author:<name>')` signs in as that author, with the HUD
  holding that character; an unknown name is refused, naming the ones there are. `world=snapshot` reads `world.json`, as it does now.
- `tools/deck/shoot.mjs` and `run-sheet.test.ts`: an entry may carry `world: "snapshot"`, which the shoot passes to the stage, and
  `looks`, a look (and a mode, for `house`) for any of its `examples`. A real post is then looked up in the world its entry names.
  A segment keeps the sample until its own PR moves it.

Boundary: instances/divided-world/ui/deck/deck-world.ts, instances/divided-world/ui/deck/world.json, instances/divided-world/ui/deck/world.sample.json, instances/divided-world/ui/deck/pictures.ts, instances/divided-world/ui/front-door.ts, instances/divided-world/ui/hype/stage-world.ts, instances/divided-world/index.ts, engine/ui/data/fake.ts

Spec:
- `seedDeck(fake: Fake, snapshot: DeckSnapshot): DeckWorld` keeps its signature and everything it holds now.
- `world.json` is a `DeckSnapshot` of 15 threads. Seeded and read by a reader (an account with no character), `world.threads` has 15
  threads, in order titled: "Finally, no more fangames!", "3 chair smackdown!!!!!!!", "Look At My Wiggler Sprites", "How is your
  sex life?", "The system always gets me down", "Where Do Buildings Go? Left 4 Dead Thread Awaiting a Ruling (Video Games or
  Sprites)", "Left 4 Dead", "What is a pointless post?", "This post has a point", "IMPORTANT", "Look at me now, nerds!",
  "ONTOPIC: What is it like being Administrator?", "THE BUILDING SITUATION", "What is your favorite Mario fangame", "YO FANGAME WHAT
  UP". They hold 3, 4, 2, 3, 3, 4, 3, 2, 1, 1, 2, 2, 3, 2 and 1 posts.
- The authors of all of them are exactly Spritey, Snuckles, Hotel Mario, Johnny and Grok. Their first thread's posts are by Hotel
  Mario, Snuckles and Johnny, in that order, and its first begins "Every day I hear da same thing. Fangame dis, fangame dat."
- `PICTURES: Readonly<Record<string, { square: string; portrait: string }>>` has exactly those five names, each picture a non-empty
  string. After `seedDeck` of any snapshot, `profilePage(c)` of a snapshot character whose name is in `PICTURES` has that pair as
  `character.avatarSquare` and `character.avatarPortrait`.
- Hotel Mario's and Snuckles's pairs in `PICTURES` are the pictures `frontDoor.cast` gives the members of those names
  (`avatarSquare`, `avatarPortrait`).
- A quote names the seeded post: after seeding `world.json`, the third post of "3 chair smackdown!!!!!!!" has the body
  `[quote=<id>]What the hell happened to you in college?[/quote]\n\nI got arrested for hitting people with chairs!`, where `<id>` is the
  id, in the fake, of that thread's second post. So `seedDeck` turns the id in a `[quote=…]` that names a post of the
  snapshot into the seeded post's id, and leaves any other body as it is.
- After seeding `world.json`, the first post of "Look At My Wiggler Sprites" has the body `[img]<address>[/img]\n\nHe moves his legs when
  he walks. I will use this to make a game: a game about Wiggler`, where `<address>` is the one in the `[img]` of the Front Door's first post.
- `DeckWorld.authors: Readonly<Record<string, { account: string; character: string }>>`: one entry for each snapshot
  character that is no staff character, by its name. `account` is `world.others`. Signed in as it, `myCharacters()` holds `character`.
- After `seedDeck` of either snapshot, `entrances` of the author of every post in `world.threads` is `entered: true`, and its
  `entrance` is none of those posts' ids. The thread that holds the earlier posts is not in `world.threads`.
- No snapshot character has a class a reader's view shows [holds].

Acceptance: `instances/divided-world/ui/deck/deck-real.acceptance.test.tsx`

## Task 2. Takes: segments 1 to 6

Model: sonnet
PR: 2, after 1

Each segment moves to the posts of the design's section 2: its run-sheet entry (`world`, `posts`, `seat`, `beats`, `looks`), its module, and
a new shoot. It keeps the beats, sounds and checks its take has now, and the rules of a take in the first plan's Task 11. In each:
- The seat that casts is not the film's Snuckles. A beat that is the author's own is played as `author:<name>`.
- Nothing on film reads as made up: no post of the sample is in frame, and no debut plate.
- The effect is seen on words a viewer can read before the card lands and, where it clears, after.
- The HUD holds a signed-in character with some Aura wherever a caster or an author is on film.

Of these six:
- **Autocorrect** opens on the Front Door's own post, read from `front-door.ts`, with its three corrections, and then shows `lisa#2`.
- **Steel Chair** gives each object a theme of its own, cut between objects: the extinguisher on `midnight`. The stack returns to the
  first post in the first post's theme.

Acceptance: by eye: the owner watches the takes of segments 1 to 6

## Task 3. Takes: segments 7 to 12

Model: sonnet
PR: 3, after 1

As Task 2, for segments 7 to 12. Tune It Out's wrong channels are only the owner's Hotel Mario videos, as the pile-up's are.

Acceptance: by eye: the owner watches the takes of segments 7 to 12

## Task 4. Takes: segments 13, 14, 15, 17 and 18

Model: sonnet
PR: 4, after 1

As Task 2, for these five. Time Machine, segment 16, is Task 6's.

Acceptance: by eye: the owner watches the takes of segments 13, 14, 15, 17 and 18

## Task 5. Takes: segments 19 to 24

Model: sonnet
PR: 5, after 1

As Task 2, for segments 19 to 24. Graffiti uses the hand-drawn stencils and loose scribbles, haphazard and never a pattern.

Acceptance: by eye: the owner watches the takes of segments 19 to 24

## Task 6. Time Machine, with two players

Model: sonnet
PR: 6, after 1

Starts after PR 6 of `docs/plans/2026-12-22-time-machine-moments-plan.md` is on main, since the scene needs the moment of a card's
landing. On `lisa#1`: a mess is on the post (ink, and a correction on "princess"); its author, Johnny, scrubs and peels it clean; a cut
to another player, in another theme, who casts Time Machine and picks the moment the mess stood; the rewind runs, and the ink
and the correction are back for everyone. Asserted: the words are clear before the cast, and covered after it.

Acceptance: by eye: the owner watches the take of segment 16

## Review focus

- **A mask.** Nothing in `real-posts.json`, `world.json` or a take says who owns a character, a class or a reaction.
- **The words.** Each post in `world.json` is letter for letter the owner's; the check holds it to `real-posts.json`.
- **The two Snuckles.** The film's Snuckles and the real one are never on one page.
- **The licenses.** Johnny's and Grok's pictures are nowhere described as ours to license.
- **A take that no longer shows its effect.** A long or short real post may leave a beat its old check still passes.
- **The Wiggler sheet's address.** `world.json` keeps `wiggler-sheet.gif`, and `seedDeck` puts the bundled file's address in its place. An
  address written into `world.json` would pass the tests and show a broken picture on film.
