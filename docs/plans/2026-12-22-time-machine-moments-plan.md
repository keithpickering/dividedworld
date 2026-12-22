Record, written 2026-12-22.

# Time Machine goes back to a moment (plan)

Carries out `docs/plans/2026-12-22-time-machine-moments-design.md`. Seven PRs from `main`, one task each. The
acceptance pack is `docs/plans/2026-12-22-time-machine-moments-acceptance/`; each PR's build lays its own task's tests
as its first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-22-time-machine-moments-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the tests
for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, with the tails in
the PR. No deployed database, bucket or connector is touched; SQL runs against Postgres on localhost.

**Starts after** PR #2384 (#2380) is on main: it makes `rewoundOf` wait for the rewind's landing, and this plan draws
through the same function.

**Flags.** None. Each PR stands complete on main. PR 1 writes and answers more than a client reads. PR 2 adds a read and
a type nothing draws from. PR 3 draws the picture for the points the form offers today, so a rewind to an edit brings the
cards back as they stood then. PR 4 adds the wall and the drive, which PR 3 leaves as they are drawn today. PR 5 adds the
two veils. PR 6 offers the card landings. PR 7 tells the models what the board shows. No cut puts a state in one PR and
its way out in another: the only state is the rewind, whose ends are unchanged.

**Release order.** No setting changes shape. Migrations `0510` to `0512` are additive to what a client reads
(`rewind_view` gains keys, the functions keep their arguments), so a client from before each one goes on working.

**Migration numbers.** `0510` to `0512` were the next free when this was written (#2388 holds `0509`), and other
plans are landing migrations too. `tools/check-migration-order.mjs` refuses a number at or below main's newest, so a PR whose number is
taken or passed renumbers its migration and its laid test to the next above main's newest, by an amendment that changes
only the number (CLAUDE.md, "Merging": that kind does not wait on the owner).

**The layers.** All engine, except Time Machine's own words and Jimmy Wails's `still` reading, which are Divided World's
(`instances/divided-world/ui/cards/time-machine/ui.ts`, `instances/divided-world/cards/jimmy-wails/Effect.tsx`). The
interface is the one there is: `CardRules.rewind`, `EffectProps.moment`, `EffectProps.surface` and `EffectProps.drives`.
No engine file names a card.

**The masks.** `rewind_points` and the picture are the same for every caller, and are computed from public Acts, public
ends and saved states that `effect_state` already lets a signed-in player read. A card back never changes either answer.
A veil in force answers through `act_projection`, as now. An ended author veil hides a name that is already public.

**Ways out.** No state is added. A rewind ends in 3 days or by an admin, "Return to present" is unchanged, and the
author's saved progress is never written by a rewind.

**A busy instance.** The picture is written once for a cast, bounded by the cards up at one moment, and read by the
play's key. The list reads one post's plays by `acts_layers`, when the form opens. Task 1 measures both.

**Words used here.** A play is *eligible* where it is a `card` Act on the post's own reach that took (`play_post.took`),
is not `caught` or `instant`, has no `card_end` Act targeting it, and is not of a card with a rewind. Its *end* is the
earlier of `play_post.ends_at` and `play_post.over_at`, or none. It is *up at T* where it was played at or before T and
its end is none or after T. The *point* of a rewind is its payload's `rewind_at`. The *picture* is the eligible plays up
at the point, each with the state it stood in.

## Task 1. The server keeps and answers the picture

Model: sonnet
PR: 1, after none

**Files:**

- `supabase/migrations/0510_rewind_moments.sql` (new):
  - `edit_states (edit uuid, layer uuid, state jsonb not null, saved_at timestamptz not null, primary key (edit, layer))`,
    both ids referencing `acts`, with an index on `layer`, and an `after insert on acts` trigger for `kind = 'edit'`
    (`take_edit_states`, security definer) that copies, for each card, set or spring on the edited post's own reach
    (the predicate of `acts_layers`, word for word), the `effect_state` row whose `saved_at` is later than every copy of
    that layer in `play_moment_layers` and `edit_states`.
  - `rewind_layers (play uuid, layer uuid, state jsonb, saved_at timestamptz, primary key (play, layer))`, written by
    `take_rewind_picture(play)`, and `rewind_pictures (play uuid primary key, taken_at timestamptz)`, one row for each
    rewind that has a picture, so an empty picture is told from none.
  - Both pairs append-only by `play_moments_append_only`'s pattern with a message of their own, row security on, select
    to `authenticated`, and an index on `play_moment_layers (layer)`.
  - `rewind_points(post)`, `rewind_point_at`, `rewind_point_problem`, `rewind_view`, replaced or created as the Spec says.
  - The picture is taken by an `after insert on acts` trigger for a `card` Act whose payload has `rewind_at`, so
    `place_cast` is not copied again; the cast already holds the post's row.
- `supabase/tests/0510-rewind-moments.sql`: the builder's own, with the plans of the two reads (each by index, no scan
  of `acts`) on a post with 300 past plays.
- `supabase/tests/0413-rewind.sql`: changed only where it asserts that a play's id is no point.

Boundary: supabase/migrations/0510_rewind_moments.sql

Spec:

```sql
-- The moments a rewind of this post may name, oldest first (at, then act). The same for every caller. Granted to authenticated and service_role.
rewind_points(post uuid) returns table (act uuid, at timestamptz, kind text, card text)
rewind_point_at(post uuid, version uuid) returns timestamptz       -- as 0413, and an eligible play's own time
rewind_point_problem(post uuid, version uuid) returns text         -- as 0413's three sentences, in their order
rewind_view(play uuid) returns jsonb                               -- 0413's keys, and `picture` and `standIn`
```

- `kind` is `first` (the post itself; `at` is its time plus the edit grace), `edit` (an edit past the grace; its own
  time) or `play` (an eligible play; its own time). `card` is the play's card key, else null. A play that landed inside
  the edit grace is a moment like any other. An id that is no post gives no rows.
- A moment at T is offered only where T is not after now and at least one of these holds:
  1. an edit was saved after T, inside the grace or past it;
  2. a play on the post's own reach was played after T and still shows (`rewind_point_problem`'s test in 0413);
  3. an eligible play up at T has ended by now;
  4. an eligible play up at T has an `effect_state.saved_at` after T.
- At most 101 rows: where more are offered, the `first` moment if it is offered and the newest 100 others.
- `rewind_point_problem(post, act)` is null for every offered moment, and for one left out only by the cap. An Act that
  is no version of the post and no eligible play on it gives `pick a point from this post's History`; an edit inside the
  grace gives its 0413 sentence; a moment that is not offered gives `this post shows the same at that point as it does
  now`.
- A back, sprung or not, is never a moment, and setting one changes no answer.
- `rewind_view(play) -> 'picture'` is null for a rewind that has none (played before this migration), else
  `{ "layers": [{ "act": <the play as acts_public gives it>, "state": <jsonb or null>, "savedAt": <timestamptz or null> }] }`,
  the plays eligible and up at the point, ordered by played time then id. A play an admin ends after the rewind landed
  leaves the picture from then on, and so does one whose write is refunded. One that is cut, spent or runs out stays: the
  picture shows it for what it was then.
- Each layer's state is the newest, by when it was saved, of: its `effect_state` row, its copies in
  `play_moment_layers` and its copies in `edit_states`, counting only states saved at or before the point. Both keys are
  null where there is none. It is fixed as the rewind lands: a save after that changes nothing in the picture.
- `rewind_view(play) -> 'standIn'` is the id of the instance's anonymous stand-in where the picture holds a card with an
  author veil, else null.
- `effect_state` is never written by a rewind.
- `edit_states`, `rewind_layers` and `rewind_pictures` refuse an update, a delete and a truncate with errcode `55000`.

Acceptance: supabase/tests/0510-rewind-moments.acceptance.sql

## Task 2. The client reads the moments and the picture, and the fake answers the same

Model: sonnet
PR: 2, after 1

**Files:**

- `engine/rules/rewind.ts`: `rewindMoments`, as the Spec gives it. `rewindPoints` and `rewindPointProblem` stay until
  Task 6, and the file's header says so.
- `engine/ui/data/api.ts`: `RewindMoment`, `Rewind.picture`, `Rewind.standIn`, `KayfaApi.rewindPoints`.
- `web/src/data/supabase.ts`: both mapped (`rewindPoints` by one `rewind_points` call; `rewindView` and the page's
  `rewinds` through one mapper). A server that sends no `picture` key gives null.
- `engine/ui/data/fake.ts`: `rewindPoints`, the picture taken as the rewind lands, the copies at an edit, and
  `rewindPointOf` over `rewindMoments`, mirroring Task 1.
- Any other maker of a `Rewind` in tests and stories gains `picture: null, standIn: null`.

Boundary: engine/rules/rewind.ts, engine/ui/data/api.ts, engine/ui/data/fake.ts

Spec:

```ts
// engine/rules/rewind.ts
/** A card play on the post as the moments need it. `end`: when it ended or will, an ISO time, or null. `changed`: when what it drew last changed (a save), or null. `eligible`: it may be a moment and stand in a picture. `shows`: it is drawn now. */
export type MomentPlay = { readonly id: string; readonly card: string; readonly at: string; readonly end: string | null; readonly changed: string | null; readonly eligible: boolean; readonly shows: boolean };
export type Moment = { readonly act: string; readonly at: string; readonly kind: 'first' | 'edit' | 'play'; readonly card: string | null };
export const MOMENTS_MOST = 100;
export function rewindMoments(post: Version, edits: readonly Version[], plays: readonly MomentPlay[], grace: Span, now: Date): readonly Moment[];

// engine/ui/data/api.ts
export interface RewindMoment { readonly act: Id; readonly at: string; readonly kind: 'first' | 'edit' | 'play'; readonly card: string | null }
// Rewind gains:
//   readonly picture: PlayMoment | null;   // layers: the picture's; version and at: the rewind's own; above: []; recorded: true
//   readonly standIn: Id | null;
// KayfaApi gains:
//   rewindPoints(post: Id): Promise<readonly RewindMoment[]>;
```

- `rewindMoments` offers what Task 1's `rewind_points` offers, in its order and under its cap: `MOMENTS_MOST` besides
  the `first`. `shows` stands for test 2, and `eligible`, `end` and `changed` for tests 3 and 4.
- The fake's `rewindPoints(post)` and `rewindView(play).picture` answer as Task 1's Spec says for the same history. Its
  `playCard` with a rewind card takes `{ to: <a play's id> }`, and refuses in the three sentences.
- In the fake, a save by the post's author after the rewind landed changes `states`, and never the picture.

Acceptance: engine/rules/rewind.acceptance.test.ts, engine/ui/data/rewind-picture.acceptance.test.tsx

## Task 3. A rewound post draws the picture

Model: sonnet
PR: 3, after 2

**Files:**

- `engine/ui/cards/plays.ts`: `rewoundPlays` and `rewoundOf` take the picture. Under a rewind with a picture, `shown` is
  the picture's plays, then the plays from the rewind's own on; `hidden` is every other held play that was played after
  the point; `Rewound` gains `picture` and `past` (the ids of the picture's plays). With none, both are as today.
- `engine/ui/cards/Effects.tsx`: `PostEffects` under such a rewind draws `MomentEffects` of the picture around the
  rewound words, and wraps it in the live effects of the plays from the rewind's on and of the reaches above the post,
  by the branch a shown moment already takes. `MomentEffects` gains optional props for the present's tallies and
  reactions deck, its views go to the post's own store by `onView`, and it is given no `lands`. A back or a surface or
  drive card played at or before the point is drawn as it is today, live, until Task 4 for the last two.
- `engine/ui/thread/Post.tsx`, `engine/ui/spin/Origin.tsx`: the row is `useMomentRow(picture, 0, 'rewind:<play>')` while
  the rewind is drawn, and the present's while "The present" or another moment is shown.
- `engine/ui/thread/loose.ts`, `engine/ui/cards/Marks.tsx`, `engine/ui/cards/Lens.tsx`: read `Rewound`. A picture's play
  that has ended is marked and listed as `then` marks one; a play still in force keeps its usual row.
- `engine/ui/cards/lens-words.ts`: `shownAgainWords`.
- `engine/ui/cards/Rewound.board.stories.tsx` (new): a washed splat and a worn-off card back under a rewind.

Boundary: engine/ui/thread/Thread.tsx, engine/ui/cards/lens-words.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

A thread's post under a live rewind with a picture, its landing over:

- Draws each card of the picture that has an effect, and is given for it the state in the picture, whatever is saved
  now: a card the author cleaned after the moment is drawn uncleaned, and one that has worn off since is drawn.
- Gives those effects `moment: { at: <the point, in ms> }`, `reader: { author: false, caster: false }` for every reader,
  the post's author included, and a `save` that answers `{ ok: false, … }` and sends nothing.
- Draws the rewind card's own effect around them, live (`moment` null), and any card played after the rewind, live.
- Draws no card played between the point and the rewind.
- Shows on its strip the marks of the picture's cards, the rewind's and any card played after it. A mark counts what is
  drawn. No card played between the point and the rewind is marked.
- Draws and marks as today what the picture does not hold and the rewind does not hide: a card back, and a wall or a
  drive until Task 4, each played at or before the point; and the cards on its author, its thread and its board.
- Lets a reader react, and shows the present totals.
- "Return to present" draws the post as it would be drawn with no rewind: each card with what is saved now.
- At the rewind's end, with no read, the post draws as it would have had there been no rewind.

The ORIGIN box of a thread spun from the post draws the same words and the same picture, by the same rules.

A rewind whose `picture` is null draws as before this plan.

```ts
// engine/ui/cards/lens-words.ts
/** The Lens's line for a play that has ended and that a rewind shows again. `ended` is the end's date and time in the reader's zone. */
export const shownAgainWords = (ended: string): string => `Ended ${ended}. The rewind is showing it as it was.`;
```

The Lens row of a play the rewind shows again holds that line, `ended` written by `dayAndTime`
(`engine/ui/characters/format.ts`), and no React button and no end button.

Acceptance: engine/ui/thread/rewound-picture.acceptance.test.tsx, engine/ui/cards/shown-again.acceptance.test.ts

## Task 4. A wall and a drive as they stood

Model: sonnet
PR: 4, after 3

**Files:**

- `supabase/migrations/0511_rewind_walls.sql` (new): `rewind_layers.past jsonb`, `take_rewind_picture` filling it, and
  `rewind_view` answering it; `rewind_points` and `rewind_point_problem` with test 5 below. A wall's `past` is worked
  out by `surface_replay`'s rules over the Acts at or before the point; `surface_replay` gains an `until timestamptz
  default null`, and `surface_places_now` a sibling that takes the version.
- `engine/ui/data/api.ts`, `web/src/data/supabase.ts`, `engine/ui/data/fake.ts`: `PlayMoment`'s layers gain
  `past?: SurfaceActs | DriveGifts | null`. `engine/rules/rewind.ts`: `changed` counts the wall's Acts and the gifts.
- `engine/ui/cards/Effects.tsx`: `playsInMoment` lets a surface or a drive card play where its layer carries `past`;
  `MomentEffect` gives it a `surface` with those acts (nothing drawn or washed) or `drives` with those gifts and
  `open: false`. A layer with no `past` (a landing's moment, #774) is named, as today.
- `instances/divided-world/cards/jimmy-wails/Effect.tsx`: no buttons where `moment` is given, beside `still`.
- `instances/divided-world/cards/graffiti/Effect.tsx`: in a moment, a scrub stays on the screen for everyone and there is
  no Draw tile.

Boundary: supabase/migrations/0511_rewind_walls.sql, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx, instances/divided-world/cards/jimmy-wails/Effect.tsx, instances/divided-world/cards/graffiti/Effect.tsx

Spec:

- A picture's layer for a card with a surface carries `past`, the answer `surface_acts` would have given at the point:
  `{ covered, acts, older }`, with each draw's `share` as of the point and its `places` for the version shown. A layer
  for a card with a drive carries `past`, the element `drive_gifts` would have given for its drive then
  (`{ drive, total, count, gifts }`), `total`, `count` and `gifts` counting only gifts at or before the point. Every play
  of the drive in the picture carries the same one. Every other layer has no `past` key.
- Test 5 of an offered moment: an eligible play up at T has a `draw` or a `wash` Act on it after T, or is of a drive
  that was given a gift after T, whichever of the drive's plays the gift names.
- A draw washed away after the point is in `acts`, and one added after it is not.
- On a thread, an effect of a card with a surface is given `surface.acts` equal to that `past.acts`, and `draw` and
  `wash` that answer `{ ok: false, … }` and send nothing; an effect of a card with a drive is given one closed drive
  (`open: false`) holding those gifts and that total.
- Given a `moment`, Jimmy Wails's effect shows the banner, the total and the donors and no give button, and Graffiti's
  shows no Draw tile and no Wash control, for the post's author too.

Acceptance: supabase/tests/0511-rewind-walls.acceptance.sql, engine/ui/thread/rewind-walls.acceptance.test.tsx, instances/divided-world/cards/rewind-effects.acceptance.test.tsx

## Task 5. The two veils

Model: sonnet
PR: 5, after 3

**Files:**

- `engine/ui/thread/byline.ts`: `useBylineNow` answers the stand-in's person where the drawn rewind has a `standIn`, read
  by the thread's own `ensurePeople`; until it is in, the byline is drawn with no name rather than the author's.
- `engine/ui/thread/Post.tsx`, `engine/ui/thread/Thread.tsx`, `engine/ui/spin/Origin.tsx`: the postbit, the heading and
  the fold's bar draw it. Edit, Report, links to the post, alerts and quotes go on reading the post's own Act.
- `engine/ui/cards/totals.ts` and its two callers: blind plays are those of the picture and the plays over it.

Boundary: engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

- A post rewound to a moment when an author veil was up, the veil ended since: its postbit and its heading name the
  stand-in and not the author, for every reader. Its author still has Edit. Another post by the same character on the
  page names them as always.
- Where a card in the picture folds that post, the fold's bar names the stand-in too.
- "Return to present", and the end of the rewind, name the author again.
- A post under an author veil still in force names the stand-in, rewound to a moment before the veil or after it.
- A post rewound to a moment when a totals veil was up, the veil ended since: a reader who is neither the author nor the
  veil's caster sees no totals; the author and the caster do. Where the row says until when the totals are hidden, it
  gives the rewind's end, which is when they return.
- A post rewound to a moment before a totals veil still in force: totals stay withheld as they are now.

Acceptance: engine/ui/thread/rewind-veils.acceptance.test.tsx

## Task 6. The form offers the moments

Model: sonnet
PR: 6, after 3, 4, 5

**Files:**

- `engine/ui/cards/RewindPoints.tsx`: reads `api.rewindPoints(post.id)` and the History (for each version's first
  words). It reads again when the post is edited or a card lands or ends on it while the form is open.
- `engine/ui/cards/lens-words.ts`: `momentWords`; `pointWords` goes. `REWIND_NOTHING` stays.
- `engine/rules/rewind.ts`: `rewindPoints` and `rewindPointProblem` go, with their tests.
- `instances/divided-world/ui/cards/time-machine/ui.ts`: `status` and `effect`, as below, and the art and rules
  unchanged. `docs/plans/2026-11-21-time-machine-design.md` is a record and is left as it is.

Boundary: engine/ui/cards/PlayForm.tsx, engine/ui/cards/plays.ts, engine/ui/cards/lens-words.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx, instances/divided-world/ui/cards/time-machine/ui.ts

Spec:

```ts
/** A moment's name in the form: `date` is its date and time in the reader's zone, `card` the card's name. */
export function momentWords(kind: 'first' | 'edit' | 'play', date: string, card?: string): string;
```

| kind | words |
| --- | --- |
| `first` | `As first posted, <date>` |
| `edit` | `Edit of <date>` |
| `play` | `When <card> landed, <date>` |

- The form's "Rewind to" group holds one choice for each moment `api.rewindPoints` answers, in its order. A version's
  choice has its first words beneath, as today; a landing's has none.
- Choosing a landing and playing sends `{ to: <that play's id> }`, and the post then shows that moment.
- With no moment the form says `Nothing to rewind on this post` and Play stays off. Where the moments cannot be read,
  an alert says `The moments could not be loaded, so none can be offered. Close this and try again.`, Play stays off and
  the server's text is not shown. Where only the History cannot be read, the moments are offered with no first words.
- While the form is open, an edit of the post, a card landing on it or a card on it ending has the moments read again. A
  choice that is no longer offered is let go, and Play goes off. The page hands
  the form the edited post in `target.post`, and landings and ends through `target.plays`.
- Time Machine's `status` is `Showing an earlier moment`. Its `effect` is `Shows the post as it was at an earlier moment
  you pick: its words, and every card on it as it looked then. Nothing you clean is saved. While this card is active, no
  card <upTo> or lower can be played on it.`

Acceptance: engine/ui/cards/rewind-moments.acceptance.test.tsx, instances/divided-world/ui/cards/time-machine/words.acceptance.test.tsx

## Task 7. The models read what the board shows

Model: sonnet
PR: 7, after 4

**Files:**

- `supabase/migrations/0512_rewind_extras.sql` (new): `extras_ids`, copied whole from its latest definition, with the
  `play` rows of a post under a live rewind that has a picture taken from it.
- `engine/system/extras.ts`: only if a play's line needs its state read differently; the shape is unchanged.

Boundary: supabase/migrations/0512_rewind_extras.sql

Spec:

- For a post under a live rewind with a picture, `post_extras(posts) -> n -> 'plays'` holds the picture's plays with the
  picture's `state` (and `covered` as of the point for a wall), then the rewind's own play and the plays after it that
  are in force, in played order. It holds no play from between the point and the rewind. In the picture, a
  writing play's `text` is the one it made for the version the rewind shows, else null; a play from the rewind on is
  drawn live, and its `text` is as before.
- Where two rewinds are live on a post, the latest played decides, as it does on the board: if that one has no picture,
  the post answers as before.
- `rewoundTo`, `body`, `poll` and `reactions` are as before. A post with no live rewind, and one whose rewind has no
  picture, answer as before, byte for byte.

Acceptance: supabase/tests/0512-rewind-extras.acceptance.sql

## Review focus

- A rewind already up when this ships: no picture, drawn as before, and never an error on a page that holds both kinds.
- A second Time Machine over a first by a rarer card, or after it ends: its picture never holds a rewind, and never the
  state another picture shows; it reads the real saves.
- An author who scrubs while the rewind is up: nothing is sent, nothing is lost, and the progress they had is what
  returns.
- Two casts at once, and a save committed while the rewind lands: the picture is whole under the post's lock.
- Every reader of "a play on this post" that decides a rule (quote stops, wards, stacks, limits, scoring, a lockout):
  none may read the picture.
- The masks: a set back changes neither the list, the picture, nor the time either takes in a way that depends on it.
- An effect that behaves in a moment only as a landing's moment expects, for 3 days of real time, on a page that remounts
  posts as it scrolls.
- The page's weight where a rewound post's picture holds several large saved states.
