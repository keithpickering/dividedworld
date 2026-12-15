Record, written 2026-12-15.

# Glass entrances: plan

Carries out `docs/plans/2026-12-15-glass-entrances-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-15-glass-entrances-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-15-glass-entrances-acceptance`).

**It starts after two others land.** The interface sounds' build (#1725) is merged, and the event band's plan
(`docs/plans/2026-12-14-event-band-plan.md`, #1723) is built and merged. This plan uses what they add:
`engine/ui/glass/moves.ts` (`MOVE_NAMES`, `move`, `play`), `engine/ui/glass/cues.ts`, `engine/ui/glass/useCue.ts`,
`instances/divided-world/ui/glass-sounds.ts` and `instances/divided-world/ui/sounds/glass/make.mjs`. A build session
that finds either missing from `main` stops and says so.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node --test <file>`, `node tools/test-e2e.mjs <spec>`). Run
`npm run typecheck` and `npm run build` once after the last task, with the tail in the PR. No database, bucket or
connector is touched.

The look and the sound are `docs/research/2026-12-15-glass-entrances/pause-menu.html`, opened from a checkout, on
Staged, Smooth, Set + fill, Type. It is not code to copy: its screens are captured markup, its timings are written per
screen (the build's come from Task 1's rule), and its ticks are synthesized in the page (the build's are files).

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 to 5 are engine. Task 6 is Divided World's sounds. Task 7 marks parts on the engine's screens
and Divided World's own. An instance's content reaches the engine through `GlassTheme.motion` (a feel's `pace`) and
`UiInstance.glassSounds.cues` (the fill's files). No instance is named in the engine.

**The masks.** Nothing here adds a response, a payload, a Realtime event or a timing. The beats are computed in the
browser from markup the player already holds.

**Ways out.** No state is added. An entrance ends by itself, by a press or a key inside the screen, or by leaving it.

**The PR shows** a screen recording with sound of the full and the brief entrance of Market, My characters, Season, My
log and Settings on Smooth at 1440px, one of them on Snappy, and one at 390px; and the amendment of Task 3, listed.

## Task 1. The beats

Model: sonnet

**Files:**
- `engine/ui/glass/entrance.ts`, new and pure (no import but types): the roles, `entrance` and `entranceKind`.
- The builder's tests: `engine/ui/glass/entrance.test.ts`, which also holds every `EntranceMove` to a name in
  `MOVE_NAMES` after Task 3.

Boundary: engine/ui/glass/entrance.ts

Spec:

```ts
export const ENTRANCE_ROLES: readonly ['slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control'];
export type EntranceRole = (typeof ENTRANCE_ROLES)[number];
export type EntranceMove = 'wipe' | 'rise' | 'unroll' | 'fade' | 'slam' | 'pop' | 'cross' | 'glint' | 'flare';
export type FillKind = 'text' | 'set' | 'count';
export interface Entrant {
  readonly role: EntranceRole;
  /** The index, in the same list, of the entrant this one is inside; -1 where it is inside none. */
  readonly within: number;
  /** True for a part of the page's head. Absent is false. */
  readonly head?: boolean;
}
export interface EntranceBeat { readonly entrant: number; readonly at: number; readonly ms: number; readonly move: EntranceMove }
export interface EntranceFill { readonly entrant: number; readonly at: number; readonly kind: FillKind; readonly level: number; readonly step: number }
export interface Entrance { readonly beats: readonly EntranceBeat[]; readonly fills: readonly EntranceFill[]; readonly endsAt: number }
export function entrance(entrants: readonly Entrant[], opts?: { readonly kind?: 'full' | 'brief'; readonly pace?: number }): Entrance;
export function entranceKind(seen: ReadonlySet<string>, screen: string): 'full' | 'brief';
```

`entranceKind` is `'brief'` where `seen` has `screen`, else `'full'`. It changes nothing.

`entrance` defaults to `kind: 'full'`, `pace: 1`. Times are milliseconds from the entrance's start. "A body entrant" is
one that is not head. "Children" of an entrant are the body entrants whose `within` is its index. It changes none of
its arguments and gives equal results for equal arguments. An empty list gives `{ beats: [], fills: [], endsAt: 0 }`.

It throws a `RangeError` where: `pace` is not a finite number above 0; `kind` is given and is neither word; a `role`
is not in `ENTRANCE_ROLES`; a `within` is not an integer from -1 to one less than the entrant's own index; a head
entrant's `within` is not -1; or a body entrant's `within` names a head entrant.

**The roles.**

| role | its beat: move, ms | a second beat | step | inside | late | fill |
| --- | --- | --- | --- | --- | --- | --- |
| `slab` | `wipe`, 480 | | 0 | 100 | 0 | |
| `title` | `rise`, 600 | | 0 | 100 | 0 | |
| `pane` | `unroll`, 580 | | 120 | 140 | 0 | |
| `group` | none | | 110 | 0 | 0 | |
| `row` | none where it has a child; `fade`, 340 where it has none | | 70 | 0 | 0 | `text` where it has no child |
| `heading` | `rise`, 420 | | 100 | 100 | 0 | `text` |
| `text` | `fade`, 340 | | 45 | 100 | 0 | `text` |
| `tab` | `wipe`, 340 | | 55 | 100 | 0 | `text` |
| `bar` | `cross`, 300 | | 0 | 100 | 260 | |
| `tag` | `slam`, 280 | `glint`, 400, starting 200 after | 80 | 100 | 120 | `set` |
| `figure` | `fade`, 340 | `flare`, 620, starting 180 after | 45 | 100 | 0 | `text` |
| `count` | `pop`, 340 | | 45 | 100 | 80 | `count` |
| `picture` | `wipe`, 420 | | 110 | 100 | 0 | |
| `control` | `fade`, 300 | | 60 | 100 | 0 | `text` |

**A full entrance**, in this order, at the design's times (before `pace`):

1. *A head entrant's start* is by its role: `slab` 60; `title` 160; `tab` 340 + 70k, where k is how many head `tab`
   entrants come before it; `bar` 600; `text`, `heading`, `figure` and `control` 360; any other role 500.
2. *The body's start*, B, is 260 where any entrant is head, and 60 where none is.
3. *A body entrant's start* is its base plus its role's `late`. Its base is: for `within: -1`, B plus the `step` of
   every earlier body entrant with `within: -1`; otherwise its parent's start (the parent's `late` included), plus
   the parent's role's `inside`, plus the `step` of every earlier entrant with the same `within`.
4. *Compression.* Where the latest body start, M, is after 1500, every body start s becomes
   B + (s − B) × (1500 − B) / (M − B). Head starts never change.
5. *Beats.* Each entrant has its role's beat at its start, and its second beat where the table gives one, starting
   that much after its start. A `group` has none. A `row` has one only where it has no child.
6. *Fills.* Each entrant that has a beat and a fill kind has one fill at its start. Its `level` is
   (start − 250) / 450, held to 0 through 1 and rounded to two decimals; a fill whose level is 0 is dropped.
7. *Pace.* Every `at` is `Math.round(time × pace)`; every `ms` is `Math.round(ms × pace)`, and 1 where that is less
   than 1. A level is never changed by `pace`.
8. *The gap.* Fills are put in ascending `at`, two at one time in the order of their entrants. Going through them, a
   fill less than 34 after the last kept fill of its own kind is dropped.
9. *Steps.* A `count` fill's `step` is how many `count` entrants with the same `within` come before its entrant in the
   list (dropped fills are still counted). A `text` or `set` fill's `step` is k mod 4, where k is how many kept fills
   of its kind come before it.
10. `beats` are in ascending `at`; two at one time are in the order of their entrants, and an entrant's own beat
    comes before its second. `endsAt` is the latest `at + ms` of any beat.

**A brief entrance** validates the same list. Only entrants with `within: -1` have a beat: a `slab` has
`{ at: 0, ms: 240, move: 'wipe' }`, a `title` `{ at: 0, ms: 300, move: 'rise' }`, and every other role, `group` and
`row` included, `{ at: 60, ms: 240, move: 'fade' }`. Rules 7 and 10 apply. `fills` is empty.

**Worked.** `entrance([slab head, title head, text head, pane, heading in 3, text in 3, tag in 3])` at the defaults:

| entrant | beats (`at`, `ms`, `move`) | fill (`at`, `kind`, `level`, `step`) |
| --- | --- | --- |
| 0 `slab` | 60, 480, `wipe` | |
| 1 `title` | 160, 600, `rise` | |
| 3 `pane` | 260, 580, `unroll` | |
| 2 `text` (head) | 360, 340, `fade` | 360, `text`, 0.24, 0 |
| 4 `heading` | 400, 420, `rise` | 400, `text`, 0.33, 1 |
| 5 `text` | 500, 340, `fade` | 500, `text`, 0.56, 2 |
| 6 `tag` | 665, 280, `slam`; 865, 400, `glint` | 665, `set`, 0.92, 0 |

`endsAt` is 1265. With `pace: 0.5` every `at` and `ms` above is halved and rounded (the tag's beat is at 333) and the
levels are unchanged; the `text` fills are then at 180, 200 and 250, and the one at 200 is dropped by the gap, so the
fill at 250 has `step: 1`. With `kind: 'brief'` the beats are entrant 0 `{0, 240, wipe}`, 1 `{0, 300, rise}`, and
entrants 2 and 3 `{60, 240, fade}`; `endsAt` is 300.

Invariants, for any valid list at any valid pace, full: every `at` is an integer of 0 or more and every `ms` an
integer of 1 or more; a body entrant's own beat starts at or after its parent's start; no body entrant's own beat
starts after `Math.round(1500 × pace)`; no fill has a level of 0 or above 1; no two kept fills of one kind are less
than 34 apart; no `slab`, `title`, `pane`, `group`, `bar` or `picture` has a fill; a list of one pane holding a
thousand rows has `endsAt` of 1840 at the default pace.

Left to the builder's tests, decided here (the test-writer asked; the pack does not hold them): `pace` and `kind` are
checked before the list, so a bad one throws for an empty list and for a brief entrance too; an explicit
`kind: undefined` is the default; `endsAt` is 0 where there is no beat; a fill is dropped by its rounded level; M
counts every body entrant, with a beat or without; a level is computed from the start after compression and before
rounding; a head entrant has no children, so a head `row` always has its beat and a head `group` none.

Acceptance: `engine/ui/glass/entrance.acceptance.test.ts`

## Task 2. Reading a screen

Model: sonnet

**Files:**
- `engine/ui/glass/entrants.ts`, new: `readEntrants`, which reads a screen's markup into Task 1's list. It imports
  types from `entrance.ts` and nothing else; it starts no animation and changes nothing on the page.
- The builder's tests: `engine/ui/glass/entrants.test.tsx`, over the real shared parts rendered (`PageHead`, `Pane`,
  `Stats`, `Tabs`, `Choice`, `Tag`), so a part that changes its class is seen here.

Boundary: engine/ui/glass/entrants.ts, engine/ui/glass/entrance.ts

Spec:

```ts
export const MAX_ENTRANTS = 240;
export interface Found { readonly el: HTMLElement; readonly role: EntranceRole; readonly within: number; readonly head: boolean }
export function readEntrants(screen: HTMLElement, viewport?: number): Found[];
```

`viewport` is the window's height and defaults to `window.innerHeight`. The result is in document order, and
`readEntrants` changes nothing in the document. Only elements inside `screen` are read, never `screen` itself.

**An element's role** is the first of these that fits:

| the element | role |
| --- | --- |
| has `data-kb-enter` with a value in `ENTRANCE_ROLES` | that role |
| `.kb-page-head-slab` | `slab` |
| `.kb-page-head-title-text` | `title` |
| `.kb-glass-tab-bar` | `bar` |
| `.kb-glass-tab` | `tab` |
| `.kb-glass-tag` | `tag` |
| `.kb-pip`, `.kb-orb` | `count` |
| `.kb-glass-pane` | `pane` |
| `.kb-glass-choice` | `group` |
| `.kb-glass-stat`, `tr`, `li` | `row` |
| `h2`, `h3`, `h4` | `heading` |
| `p`, `dt`, `dd`, `th`, `td`, `legend`, `.kb-page-head-lead`, `.kb-page-head-eyebrow`, `.kb-page-head-count`, `.kb-glass-choice-hint` | `text` |
| `.kb-page-head-strip` | `control` |

An element that fits none is not an entrant, and what is inside it is still read. A `data-kb-enter` whose value is
neither a role nor `none` is ignored.

**Left out, with everything inside it:**
- an element with `data-kb-enter="none"`, the `hidden` attribute, `data-kb-exiting`, or the class
  `kb-visually-hidden` or `kb-glass-menu`;
- an element with a role whose box (`getBoundingClientRect`) starts below `viewport` (`top > viewport`) or ends above
  the window (`bottom < 0`). A box of no size at the top (what a test page without layout gives) is in the window;
- every later sibling element of a `row` that starts below `viewport`, without being measured.

**Prose in prose:** an element whose role comes from the table as `heading` or `text`, and whose nearest ancestor
that is an entrant is a `heading`, `text`, `tab` or `control`, is not an entrant (what is inside it is still read). An
element given its role by `data-kb-enter` is always an entrant.

**`head` and `within`.** `head` is true for an entrant inside an element with the class `kb-page-head`, and its
`within` is -1. For any other entrant, `within` is the index in the result of its nearest ancestor that is an entrant,
or -1 where it has none.

**The cap.** Only the first `MAX_ENTRANTS` entrants in document order are returned; `within` never names an entrant
that was not returned.

Invariant: for any markup, `entrance(readEntrants(screen))` does not throw.

Left to the builder's tests, decided here: the siblings left out after a `row` below the window are every later
sibling element, whatever its role; a `data-kb-enter` value is matched exactly, so `Pane` is not a role; an entrant
cut by the cap takes nothing else with it.

Acceptance: `engine/ui/glass/entrants.acceptance.test.tsx`

## Task 3. Two moves and a pace

Model: sonnet

**Files:**
- `engine/ui/glass/moves.ts`: `MOVE_NAMES` gains `'unroll'` and `'pop'`, appended in that order. `unroll` is a clip
  from the top edge down, ending cleared as every clipping move does. `pop` is opacity from 0 with a scale from about
  0.4 past 1 (about 1.12) to 1.
- `engine/ui/types.ts` (`FeelTokens`) and `engine/ui/glass/motion-tokens.ts`: a feel gains `pace`, a finite number
  above 0: Smooth 1, Snappy 0.5. An instance overrides it through `GlassTheme.motion` as any token; a `pace` that is
  not a finite number above 0 is refused where the theme's other tokens are checked.
- The amendment: the event band's pack pins the names at thirteen. Write
  `docs/plans/2026-12-14-event-band-acceptance/amendments/01-event-timeline.acceptance.test.ts`, the laid test with the
  two names added to the list it compares and nothing else changed, and the README line
  `01 engine/ui/thread/event-timeline.acceptance.test.ts (Task 2): the glass entrances plan adds the moves unroll and pop`.
  List it in the PR, which then waits on the owner.
- The builder's tests: `engine/ui/glass/moves.test.ts` (both moves exist for each feel and end cleared),
  `engine/ui/glass/motion.test.ts` or the tokens' own test (each feel's `pace`), and `entrance.test.ts` (every
  `EntranceMove` is one of `MOVE_NAMES`).

Acceptance: by eye: the two new moves in the stories of Task 8, and the amendment read in the PR: the event band's
laid test changed only in the list of names it compares.

## Task 4. Playing an entrance

Model: sonnet

**Files:**
- `engine/ui/glass/enter.ts`: `enterScreen(feel, screen, kind)` reads the screen (`readEntrants`), makes its beats
  (`entrance`, with the feel's `pace`) and plays each beat with `play` from `moves.ts`, each animation filled
  backwards so a part waiting for its beat shows its first frame. It returns the entrance's fills and a stop.
  `enterRows` and `useEnterAdded` stay as they are: rows a press brings later keep today's stagger and make no tick.
  `entrants`, `delaysFor` and `MAX_ROWS` go where nothing else uses them (`engine/ui/cards/arc.ts` reads one of them:
  check before removing).
- **Ending early.** A `pointerdown` or a `keydown` whose target is inside the screen ends the entrance: every
  animation is finished in that event, so the press lands on the page at rest, and no tick still ahead plays. The
  listeners are passive, capture, and removed when the entrance ends. The stop the caller holds does the same.
- **At rest.** When the last beat ends nothing of the entrance is on any element: no inline style, no clip, no
  filter, no kept animation. Under Off nothing is read and nothing plays.
- `engine/ui/glass/Page.tsx`: the layout effect per screen calls `enterScreen` with `entranceKind(seen, key)` and
  then adds the key, where `seen` is a set the page keeps in a ref and `key` is the screen's resolved key (the
  router's key, else the path). The set is emptied wherever the page sounds `menu.open` (the glass opened from a
  board, and a return to it before its exit ended), so a visit is from the menu's opening to its closing. The
  document's own first glass page (a reload) plays full.
- `engine/ui/glass/ScreenBody.tsx`: a body swap (a Season tab, a Settings section) plays the body's entrance, full or
  brief by the same set, keyed by the body's key; with no head among its entrants the body starts at 60ms (Task 1,
  rule 2).
- The builder's tests: `enter.test.tsx`, `Page.test.tsx`, `ScreenBody.test.tsx` (a first sight is full and a return
  brief; the menu's opening empties the set; a press ends it; Off plays nothing; nothing is left at rest), with the
  Web Animations calls a test page lacks stood in for by the test's own double of `Element.prototype.animate`, never
  a mock of `moves.ts`.
- `e2e/`: every spec and `e2e/story-shots.ts` that reads a glass screen right after a move still passes; a picture is
  taken at rest. Where a spec waited on today's entrance, it waits on the screen being at rest (no animation running
  inside it).

Acceptance: by eye: on the stories of Task 8 and in the running app, the full entrance of each of the five bench
screens against the bench on Smooth and Snappy; the brief one on coming back to a tab; a press mid-entrance landing
on the thing pressed; and nothing moving under Off.

## Task 5. The fill's cues

Model: sonnet

**Files:**
- `engine/ui/audio/mixer.ts` and `engine/ui/audio/sound.ts`: `play` takes `gain`, a level for this one play that
  multiplies the slot's own (`gainOf`); one that is not a finite number above 0 is read as 1, and one above 1 as 1.
- `engine/ui/glass/cues.ts`: a second table beside `GLASS_CUES`, which is not changed (the interface sounds' pack pins
  it): `FILL_CUES = ['fill.text', 'fill.set', 'fill.count']`, and
  `fillPlay(cues, kind, step)`, which reads the instance's same map by the stepped names `cuePlay` uses (the highest
  named `fill.text:m` for m from 0 to `step`, else the bare `fill.text`, else null) and answers the fill's voice:
  `{ group: 'glass.fill', voices: 3, fadeMs: 0, lateMs: 60, captioned: false }`. The header says the glass asks an
  instance for both tables.
- `engine/ui/glass/useCue.ts`: `useFill()` returns a function, the same on every render, that plays one
  `EntranceFill` (`fillPlay`, then the sound's `play` with `gain: fill.level` and `caption: null`), and
  `useWarmCues` warms the fill's files with the pane's.
- `engine/ui/glass/Page.tsx` and `ScreenBody.tsx`: the fills `enterScreen` returns are played by one timer chain
  against `performance.now()` from the entrance's start, each tick asked for at its `at`. A tick the page could not
  ask for within 60ms of its time is dropped (`lateMs`), never played late. The chain ends with the entrance,
  however it ends. A brief entrance has no fills; Off has no entrance.
- The builder's tests: `mixer.test.ts`, `sound.test.ts` (the gain), `cues.test.ts` (`fillPlay`'s lookups, the voice,
  never captioned, null with no map), `useCue.test.tsx`, `Page.test.tsx` (ticks asked for in order at their times
  under fake timers; none after a press; none on a brief entrance).

Acceptance: by eye: with the interface sounds on, the owner hears the fill under the pane on each of the five bench
screens in the running app and compares it with the bench on Set + fill, Type; with the interface sounds off, silence.

## Task 6. Divided World's ticks

Model: sonnet

**Files:**
- `instances/divided-world/ui/sounds/glass/make.mjs`: renders the Type voice of the bench (`VOICES.type` in
  `docs/research/2026-12-15-glass-entrances/bench.js`) with the script's own seeded noise and its room at a low send:
  - `fill-text-0` to `fill-text-3`: a burst of noise through a band-pass, about 9ms, the four centered between 3200
    and 5400 Hz;
  - `fill-set-0` to `fill-set-3`: noise at about 1500 Hz, 16ms, over a sine falling from 190 to 120 Hz in 30ms;
  - `fill-count-0` to `fill-count-9`: a sine of 35ms on the set's pentatonic scale an octave under the tabs' (D6, E6,
    F♯6, A6, B6, then the same five an octave up).
  The script levels its whole set together, so the ticks are rendered at their level against the pane: a text tick's
  peak 17 dB under `screen-smooth-right`'s, a set tick's 14 dB under, a count tick's 25 dB under, each within 2 dB.
- `instances/divided-world/ui/sounds/sounds.json` and `instances/divided-world/ui/glass-sounds.ts`: a slot for each
  file on the interface bus, and the names `fill.text:0` to `:3`, `fill.set:0` to `:3`, `fill.count:0` to `:9`.
- The builder's tests: the sounds' own tests beside the script (each file exists, is in the set's format, and its peak
  is within the bounds above against the pane's file).

Acceptance: by eye: as Task 5's, by ear; the owner says whether the files match the bench's Type voice and its level.

## Task 7. The screens' own parts

Model: sonnet

The shared parts give every screen its entrance. This task adds `data-kb-enter` where a screen's own markup does not
say enough, working from the bench's table (`docs/research/2026-12-15-glass-entrances/README.md`, "What Staged does"):

- **My characters** (`engine/ui/characters/`): each roster card `pane`, its portrait `picture`, its name `heading`,
  rank and Turn line `text`; the new-character tile `pane`; the panel's facts are `Stat` rows already.
- **The Vending Machine** (`engine/ui/vending/`): the cabinet `pane`; its sign `figure`; each shelf `row` and each
  cell `group`, with its price tag `tag` and its about button `control`; the display `figure`; the buy control and
  the hand `control`; the wallet `pane`, each orb `count` (they are `.kb-orb` already), each fine `text`.
- **Season** and **My log**: the standing and each Aura amount `figure`; "Show posts" `control`. The log's figures
  are never rolled or counted up.
- **Settings**: each setting is a `Choice` already; a section's sentence is a paragraph already.
- **Every other glass page** (Alerts, Updates, the Guide, the Trading Post, Contact, Conduct, License, Welcome, the
  wardrobe, sign-in and register, the admin's pages): read with the shared parts, looked at in its story, and given
  marks only where a part arrives as a block that should not, or something enters that should not
  (`data-kb-enter="none"`).
- Instance screens under `instances/divided-world/ui/` that draw on the glass get the same pass.
- The builder's tests: each marked screen's own test asserts its marks through `readEntrants` (a roster card is a
  `pane` holding a `picture`, a `heading` and a `tag`).

A mark is an attribute on markup the screen already draws. No screen gains an element, a wrapper or a class for its
entrance.

Acceptance: by eye: every glass page's full entrance in the stories of Task 8, at 1440px and 390px, on Smooth. The
owner checks each page the bench did not draw, and the five it did against the bench.

## Task 8. Stories and the record

Model: sonnet

**Files:**
- `engine/ui/glass/Motion.board.stories.tsx`: beside `Feels`, a story `Entrances` that shows a glass page with a
  control to replay its entrance full or brief on each feel, and a strip of the moves with `unroll` and `pop` among
  them. Each glass screen's own stories replay its entrance on a press of the story's replay control.
- `docs/plans/2026-11-04-glass-polish-design.md` is a record and is left as written. The current documents that
  describe the entrance are brought up to date: `engine/ui/glass/enter.ts`'s header and `motion.ts`'s, and
  `specs/` wherever one names the 30ms stagger.
- `e2e/story-shots.ts`: the new stories are pictured at rest.

Acceptance: by eye: the pictures and recordings the PR shows, listed at the top of this plan.

## Review focus

- A move that clips (`unroll`, `wipe`) over a pane whose face blurs what is behind it: the cost of a frame on a phone
  with a roster of twelve cards entering, and whether the blur holds while its pane is clipped.
- Chrome on Android redraws when an entrance's compositor layer is destroyed (#835; `motion.ts`'s kept layers): up to
  240 animations ending and being cancelled within a second and a half, on a phone.
- The ticks are asked for by timers. Under a busy main thread a tick is dropped at 60ms late; whether a slow phone
  then plays a fill with holes in it, or none, and whether that reads as broken.
- A press that ends the entrance: the press must land on what was under the pointer at rest, including a part that
  was still transparent or clipped away when pressed.
- `seen` is emptied at the menu's opening. A reload inside the menu, Back and Forward between glass pages, and a
  return to the glass before its exit ended each have one answer in Task 4; check each is the one played.
- A long log or a full Season board: one pass over the markup, no row measured after the first below the window, and
  no more than `MAX_ENTRANTS` animations, on a page of a thousand rows.
- Rows a press adds later (`useEnterAdded`) arriving while the screen's entrance is still playing: both hold the same
  element, and `enter.ts`'s loan record exists for that case.
- The amendment to the event band's pack changes only the list of names it compares.
- e2e specs and story pictures that read a glass screen in the 1.8 seconds after a move.
