Record, written 2026-12-15.

# The debut band: plan

Carries out `docs/plans/2026-12-15-debut-band-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-15-debut-band-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-15-debut-band-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code (`npx vitest run <file>`, `node --test <file>`, `node tools/test-sql.mjs <name>`,
`node tools/test-e2e.mjs <spec>`). Run `npm run typecheck` and `npm run build` once after the last task, with the tail
in the PR. Postgres on localhost only: no deployed database, bucket or connector is touched.

The look and the sound are `docs/research/2026-12-15-debut-band/bench.html`, opened from a checkout, with the bench's
recommended settings (the name slams in, the open fifth, the name as the ghost). It is not code to copy: its air is its
own shader, its colors are literals, and its event band is the event band's first bench, which the engine has since
built (`engine/ui/thread/EventBand.tsx`).

**The migration's number.** 0489 is the next free number on `main` today. If another PR takes it first, the build
renumbers its migration, and since the pack's SQL test is named by the number, the renumber is an amendment
(`amendments/<NN>-…`) and the PR waits on the owner for it.

**The pack's undecided cases**, as the test-writer reported them, and how they were settled:
- An old debut announcement is an `announce` of `what: 'debut'`, so by "any `payload.what`" it is an entrance that is
  not a post (`entrance` null, `entered` true). The SQL test writes one through `tests.old_debut`, since the database
  refuses a new one.
- The SQL test casts its veil by writing the card Act and its `post_veils` row directly, not through `place_cast`; it
  tests what a live veil does to the entrance, not whether a cast on a first post is allowed.
- "Then `id`" is ascending, in SQL and in the fake.
- A card-only caster on a page is a person with `entrance` null and `entered` false, as the function answers for it.
- Task 4's test pins the five other stories' timelines as they are on `main` today, and the SQL test pins
  `thread_page`'s keys as they are. A plan that changes either first makes an amendment here.

**Release order.** One migration, which adds a function, an index and a field to `thread_page`'s answer. An old
client drops the field. One release.

**The layers.** Tasks 1 to 5 and 7 are engine (Task 1's migration is the engine's SQL). Task 6 is Divided World's
sound. The debut's hit reaches the engine through `UiInstance.eventBand.cues.hit`, which the engine already plays for a
hit with no class (`keyOf` in `engine/ui/thread/EventBand.tsx`). No instance is named in the engine.

**The masks.** `character_entrances` and `thread_page`'s two new fields are read from `acts_public` and
`characters_public` alone, the same for every caller. A veiled post is the stand-in's in `acts_public`, so it is never
its author's entrance while its veil is up (design, section 3). No Realtime event is added. The band's playing is the
reader's alone, as the event band's is.

**Ways out.** No state is added.

**The PR shows** pictures (`npm run shots` or by hand) of the debut band at rest before a reply and before a thread's
opening post, at 1440px and 390px, on the light and the dark board, in high contrast and with smoke off, and a screen
recording of its entrance with sound beside the bench's.

## Task 1. Who has entered, and where

Model: sonnet

**Files:**
- `supabase/migrations/0489_entrances.sql`, new. Its header says what it does and why, after the house's migration
  headers, and names the design.
  - The index `acts_entrances on acts (character, created_at, id) where kind in ('post', 'spin', 'unmask', 'announce')`.
  - `character_entrances(chars uuid[])`, `language sql`, `stable`, `security invoker`, granted to `authenticated` and
    revoked from `public` and `anon`, as the house's reads are. It reads `characters_public` and `acts_public` and
    nothing else. For each id in `chars` that `characters_public` holds, one row `(character, entrance, entered)`
    (the Spec below).
  - `thread_page`, made again whole from `supabase/migrations/0467_thread_page_staged.sql` (the latest), with the
    same arguments, grants, owner, `search_path`, `plan_cache_mode`, `jit` and `stable`. In step 8, each element of
    `people` gains `entrance` and `entered` from one call of `character_entrances(v_who)`, read into a variable before
    the `people` statement. Nothing else changes; the header lists the one change.
  - The house's guards on a new function (`tools/check-definer-search-path.mjs` and the like) pass as they stand; a
    guard that lists the functions a role may call gains it.
- `supabase/tests/e2e/0040-thread-page-same-across-0467.ts`: if it compares `thread_page`'s whole answer with a frozen
  copy, the copy gains the two fields, and its comment says why.
- The builder's own tests: `supabase/tests/0489-entrances.sql`: the plan of `character_entrances` for one character
  uses `acts_entrances` (an `explain` that names the index), and the cases the acceptance test does not reach.

Boundary: supabase/migrations/0489_entrances.sql

Spec:

`character_entrances(chars uuid[]) returns table (character uuid, entrance uuid, entered boolean)`.

The **entrance** of a character is, among the rows of `acts_public` whose `character` is that character and whose
`kind` is `post`, `spin`, `unmask` or `announce` (any `payload.what`), the first by `created_at` and then `id`.

| the character | `entrance` | `entered` |
| --- | --- | --- |
| not in `characters_public` | no row | no row |
| `staff` is not null (a Boss, a Mod Bot, the developer, the stand-in) | null | true |
| a player's, with no Act of the four kinds | null | false |
| a player's, whose entrance is a `post` or a `spin` | the entrance's id | true |
| a player's, whose entrance is an `unmask` or an `announce` | null | true |

Invariants:
- One row per distinct id of `chars` that `characters_public` holds, and none for an id it does not; a null or a
  repeated id in `chars` adds no row; an empty or null `chars` gives no rows.
- The answer is the same for every signed-in caller, and does not depend on who owns any character.
- A post whose author's veil is live is the stand-in's in `acts_public`, so it is not its author's entrance; once the
  veil is over, it is again.
- A card play, a reaction, a ballot or any other kind before the first of the four changes nothing.
- `anon` cannot call it.

`thread_page(...)`: each element of its `people` has `entrance` (a uuid as a string, or null) and `entered` (a
boolean), equal to `character_entrances`'s row for that character. Every other key of the answer is as before.

Acceptance: `supabase/tests/0489-entrances.acceptance.sql`

## Task 2. The entrance in the API and the fake

Model: sonnet

**Files:**
- `engine/ui/data/api.ts`:
  - `export interface Entrance { readonly character: Id; readonly entrance: Id | null; readonly entered: boolean }`,
    with a comment naming the design.
  - `KayfaApi.entrances(characters: readonly Id[]): Promise<readonly Entrance[]>`, beside `turnsAnnounced`.
  - `ThreadPerson` gains `readonly entrance: Id | null` and `readonly entered: boolean`.
- `engine/ui/data/fake.ts`: `entrances` answers as `character_entrances` does, from the fake's Acts as every reader
  reads them (a veiled post is the stand-in's), and `threadPage`'s `people` carries both fields from it.
- `web/src/data/supabase.ts`: `entrances` calls `character_entrances` by `rpc`, in the chunks the other reads by
  character use (`byChunks`); `threadPage` reads `entrance` and `entered` off each person.
- `engine/ui/postbit/Postbit.tsx`: `PostbitPerson` gains `readonly entrance?: Id | null` and
  `readonly entered?: boolean`, with the comment `turns` has: the event band reads them, the postbit draws neither.
- Every other implementation of `KayfaApi` in the repository (test worlds, stories' stubs) answers `entrances`; one
  that has no Acts answers each character `{ entrance: null, entered: true }`, so it draws no band.
- The builder's own tests: `web/src/data/supabase.test.tsx` (the rpc's name and arguments, the chunking, the two
  fields read off a person), `engine/ui/data/fake.test.tsx` (the cases of the Spec the acceptance test does not reach).

Boundary: engine/ui/data/api.ts, engine/ui/data/fake.ts

Spec:

The fake's `entrances(ids)` and the `entrance` and `entered` of each person in its `threadPage` follow Task 1's table
and invariants, read from the fake's own Acts and characters: the entrance is the character's first Act of kind
`post`, `spin`, `unmask` or `announce` by creation time (and then id), as `threadPage` shows the Act's character.
`entrances` gives one entry per distinct id it knows, in no promised order, and none for an id it does not know. A
person on a thread page has the same two values `entrances` gives for that character at that moment.

Acceptance: `engine/ui/data/entrances.acceptance.test.tsx`

## Task 3. What a debut says

Model: inline

**Files:**
- `engine/ui/thread/event.ts`: `EventStory` gains `'debut'`; `EventCard.kind` gains `'debut'`; `debutCard`, new.
  `eventCard` and `isEvent` are unchanged: a post is never an event Act, and a debut band is drawn before a post, not
  as an Act.
- The builder's tests: `engine/ui/thread/event.test.ts`.

Boundary: engine/ui/thread/event.ts

Spec:

```ts
export type EventStory = 'unseal' | 'cut-slam' | 'cut-mount' | 'slam' | 'scan' | 'debut';
export interface EventCard { readonly kind: 'reveal' | 'turn' | 'debut'; /* the rest as before */ }
export function debutCard(name: string): EventCard;
```

`debutCard(name)` is `{ kind: 'debut', story: 'debut', from: null, to: null, line: '', effect: null, sentence: \`${name} debuts.\` }`.
It changes nothing, and equal names give equal cards. `eventCard` returns what it returned before for every Act, and
never a card whose `kind` or `story` is `'debut'`; `isEvent` is false for every `post` and `spin`.

Acceptance: `engine/ui/thread/debut.acceptance.test.ts`

## Task 4. The debut's beats

Model: sonnet

**Files:**
- `engine/ui/thread/event-timeline.ts`: the story `debut`, from the bench (`debut` in `bench.html`, with "The name
  slams in"). The name does not rise: it slams at `STORY + 200`, the hit is `SLAM_HIT` after, and the hit's pane,
  bloom and glint beats are the ones `hit` gives less the air's `turn` (the air stays the house's). The ghost drifts
  as in a story with a hit. The `line` and `foot` beats come after, as in every story, though the debut's face has
  neither element: the band plays a beat on a part it does not find as nothing. `restCue('debut')` is `'hit'`.
- The builder's tests: `engine/ui/thread/event-timeline.test.ts`.

Boundary: engine/ui/thread/event-timeline.ts, engine/ui/thread/event.ts

Spec:

The words of the event band's Task 2 Spec (`docs/plans/2026-12-14-event-band-plan.md`) hold: times are milliseconds
from the start, "after" and "before" are strict, "the beat of X" is the one beat whose `part` is X, and a beat's end is
`at + ms`. For `eventTimeline('debut')` at the default pace:

| what | what holds |
| --- | --- |
| `beats`, `stings` | each in ascending `at`, where two may share one; every `at` an integer of 0 or more and every `ms` an integer above 0 |
| the first beat | `{ at: 0, part: 'window', move: 'open' }` |
| the first sting | `{ at: 0, cue: 'open' }`, and no other sting is `open` |
| `seams` | one beat, `run`, starting at 100 or sooner |
| `star`, `eyebrow` | one beat each, `wipe` and `fade`; `star` starts before `eyebrow`; both start before 1200 |
| `name` | one beat, `slam`, starting at or after 1200 |
| the hit | `hitAt` is after the `name` beat's start and at or before its end; `thickensAt` is null; exactly one sting is `hit`, at `hitAt`; an `arrive` sting is at the `name` beat's start |
| at the hit | a `pane` beat `punch` and a `bloom` beat `flare` start at `hitAt`; one `glint` beat, `glint`, starts at or after `hitAt` |
| `ghost` | one beat, `drift` |
| `air` | no beat |
| `from`, `blade`, `chevron`, `plate`, `shutters`, `mount`, `scan` | no beat |
| no sting | is `empty` or `blade` |
| `line`, `foot` | one beat each, both `fade`; `line` starts at or after `hitAt`; `foot` at or after `line` |
| `endsAt` | the latest end of any beat, and at most 5000 |

Pace: as for every story. For a finite `pace` above 0, `eventTimeline('debut', pace)` has the same beats and stings in
the same order with the same parts, moves and cues, and every `at`, `ms`, `hitAt` and `endsAt` is `Math.round` of the
default's times `pace`, except that an `ms` is never below 1; `thickensAt` stays null.

`restCue('debut')` is `'hit'`. The five other stories' timelines and rest cues are unchanged.

Acceptance: `engine/ui/thread/debut-timeline.acceptance.test.ts`

## Task 5. The debut's face

Model: sonnet

**Files:**
- `engine/ui/thread/EventFace.tsx`: a card whose `kind` is `'debut'` draws the eyebrow's tag "Debut", the name with a
  glint over it (`.kb-event-glint` inside `.kb-event-name`) and a bloom behind it (`.kb-event-bloom` in
  `.kb-event-who`), no story row's content, and the name as the ghost. Reveals and Turns are drawn as before.
- `engine/ui/thread/event-band.css`: the debut's bloom is the glass's own violet (a token the glass already has for
  its accent; no literal), its glint crosses the name, and the empty story row takes no height. The name's own skew and
  size are unchanged.
- The builder's tests: `engine/ui/thread/EventFace.test.tsx`.

Boundary: engine/ui/thread/EventFace.tsx, engine/ui/thread/event.ts

Spec:

`EventFace` with `card` a `debutCard(name)` (Task 3), and the props as the event band's Task 4 Spec names them.
"Hidden" and "read" mean what they mean there.

| element | what holds |
| --- | --- |
| the root | the one element rendered: a `div` with class `kb-event-face`, `data-kb-event-kind="debut"` and `data-kb-event-story="debut"` |
| `.kb-event-said` | one; a `p` that also has class `kb-visually-hidden`; its text is `card.sentence`; read |
| `.kb-event-star` | one; holds `star`; hidden |
| `.kb-event-kind` | one; its text is `Debut`; hidden |
| `.kb-event-meta` | one; holds `meta`; read |
| `.kb-event-name` | one; its text is `name`; it holds one `.kb-event-glint`; hidden |
| `.kb-event-bloom` | one; hidden |
| `.kb-event-ghost` | one; its text is `name`; hidden |
| `.kb-event-from`, `.kb-event-chevron`, `.kb-event-plate`, `.kb-event-mount`, `.kb-event-line`, `.kb-event-effect` | none |
| `.kb-event-controls` | only when `controls` is given, one; holds `controls`; read |

`className` and `pattern` are never called. `.kb-event-said` comes first in the document's order.

Acceptance: `engine/ui/thread/EventFace.debut.acceptance.test.tsx`

## Task 6. The debut's hit

Model: sonnet

**Files:**
- `instances/divided-world/ui/sounds/event/make.mjs`: a `SHAPES` entry `debut` beside `CLASSES`, written by the same
  `hit`, and the file `event-hit-debut.wav`. Its header lists it. The shape is the bench's open fifth: tones `0 7 12`,
  strikes `[0, 0, 1] [1, 7, .85] [2.2, 12, 1.1]`, gap 1.1, ring 1.3, body 1.1, bright 1. The other eleven files' bytes
  do not change: the script's one scale is set by the loudest file, so if the debut's hit would be the loudest, the
  build lowers its levels (all of its strikes by one factor) until it is not, and says so in the header and the PR.
- `instances/divided-world/ui/sounds/sounds.json` and `instances/divided-world/ui/credits.ts`: the file listed and
  credited as its eleven siblings are.
- `instances/divided-world/ui/sounds.ts`: the slot `event.hit-debut` ("Steel slams home", the glass's caption ink,
  `incidental`, the game bus), as the class hits.
- `instances/divided-world/ui/event-band.ts`: `cues.hit` is `'event.hit-debut'`, and the header says that a hit with
  no class (the debut) takes it.
- The builder's tests: `instances/divided-world/ui/event-sounds.test.ts` (the script writes the committed bytes of all
  twelve) and `instances/divided-world/ui/sounds.test.ts` (the slot set).

The set of important captions does not change, so `sounds.caption-levels.acceptance.test.ts` passes untouched.

Acceptance: by eye: the owner hears `event-hit-debut.wav` beside the bench's debut with "Open fifth" and beside a
class's hit, and it is the bench's sound at the class hits' level.

## Task 7. The band before the post

Model: sonnet

**Files:**
- `engine/ui/thread/Post.tsx`, `ActArticle`: where `act.kind` is `post` or `spin` and `person?.entrance === act.id`,
  a row of its own before `PostArticle`: a `div` with classes `kb-act kb-act-debut`, `data-kb-event=""` and
  `data-kb-debut=""`, holding `EventBand` with `id={act.id}`, `card={debutCard(name)}`, the star and the meta the
  reveal's band gets (the avatar, the post's `time` and permalink), and `className` and `pattern` as there. It has no
  `Reactions`: the post's are under the post. `name` is the post's author's as the page names it. The nested reply
  under a post never draws one.
- `engine/ui/thread/thread.css`, `/* world: board */`: `.kb-act-debut` is the band's cell as `[data-kb-event]` draws
  a reveal's (the width past the column, no padding, the corners at the page's first and last row). Where the debut
  row is the page's first, the post after it is not the first child and takes no first-child corner.
- `engine/ui/thread/Thread.tsx`:
  - The page's people carry `entrance` and `entered` (`ThreadPerson` to `PostbitPerson`, where `turns` is carried).
  - `ensurePeople` reads `api.entrances(need)` with its four reads.
  - A live Act: a `post` or `spin` from an author the page holds with `entered === false` makes the page hold that
    author with `entrance` the Act's id and `entered` true, so the band is drawn before it; an `unmask` or an
    `announce` from such an author makes it `entered` with no entrance. An author read by `ensurePeople` after its
    first post arrived is read with that post as its entrance. No read is added for an author the page already holds.
- `engine/ui/thread/EventBand.tsx`: unchanged but for anything the debut's face needs to find its parts (the glint
  in the name); `keyOf` already gives a hit with no class `cues.hit`.
- `engine/ui/spin/Origin.tsx`: unchanged. A post in the ORIGIN box is drawn as a post.
- `tools/check-css-classes.mjs`: any hook the row adds for a script alone is listed.
- The builder's tests: `engine/ui/thread/Thread.test.tsx`: a page whose author's `entrance` is a post draws one band
  before that post and none before the author's other posts; a staff author's first post draws none; a person with
  `entrance` null draws none; a live first post from an author the page holds as not entered draws the band, and a
  second live post from them does not; a live post from an author the page did not know, whose `entrances` read names
  it, draws the band; the band's reactions are absent and the post's are present; `EventBand.test.tsx` for a debut
  card at rest sounding the instance's `cues.hit` once when framed.

Acceptance: by eye: the debut band before a reply and before a thread's opening post against the bench, with its
entrance and sound, on the smooth and the snappy feel; at rest after scrolling away and back; past the thread's
borders at a desk and edge to edge on a phone; the post under it with its postbit, reactions and Spin; a page with a
reveal band and a debut band, playing one after the other.

## Task 8. Stories, the guards' lists, and pictures

Model: sonnet

**Files:**
- `engine/ui/thread/EventBand.board.stories.tsx`: a thread whose new character's first post is a reply, one whose
  first post opens the thread, and one with a debut, a reveal and a Turn on one page, each at rest and as a phone's.
  The fake's characters for them have the entrances the stories need, written through the fake's own actions, not by
  setting the field.
- `e2e/glass-screens.ts`: the debut stories join the screens `e2e/glass-text.spec.ts` and `e2e/glass-layout.spec.ts`
  read, under reduced motion and in high contrast.
- `e2e/glass-rest.spec.ts`: a debut's story at rest: nothing blurs but the pane's face and the seams' bloom, and the
  flare is gone.
- `e2e/a11y.spec.ts`: the debut stories.

Acceptance: by eye: the pictures the PR shows, listed at the top of this plan.

## Review focus

- Acts an instance already holds: every player character's first post gains a band. On an instance's oldest threads
  (a board's first night, where most posts are first posts), does a page of many bands stay smooth, and does the
  queue let a reader scroll past without a run of sounds?
- The cost of `character_entrances` on a busy instance: one probe of `acts_entrances` per author through
  `acts_public`, whose two arms (the veiled rows and the rest) must both be planned on the index and not on a scan of
  a character's Acts. Is it so for a character with tens of thousands of Acts, and for `thread_page`'s first call on a
  connection (`supabase/tests/e2e/0028-cold-read-budget.ts`)?
- A mask: a veiled first post. While its veil is up, the band is on the author's next post; when it ends, it returns.
  Does anything else (a live event, a cached person, the post count) disagree with that for a moment, in a way that
  ties the veiled post to its author?
- A second run: a debut band that remounts (a page change and back, a live reaction on the post, strict mode) must not
  replay or double its sounds; its id is the post's.
- The live path: two first posts by the same new author arriving close together, or a first post arriving while the
  `ensurePeople` read for its author is in flight. Exactly one band, before the earlier post.
- An old debut announcement whose character later posted: no band on that post. And a character that reacted, played
  cards and was reported before posting: the band is on its first post.
