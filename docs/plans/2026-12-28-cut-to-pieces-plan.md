Record, written 2026-12-28.

# Cut to Pieces (plan)

Carries out `docs/plans/2026-12-28-cut-to-pieces-design.md`. Six PRs from `main`. The acceptance pack is
`docs/plans/2026-12-28-cut-to-pieces-acceptance/`; each PR lays its own task's files as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-28-cut-to-pieces-acceptance --pr <n>`).

The bench `docs/research/2026-12-27-jigsaw/02-bench.html` is the reference for how it looks, moves and reads: open it before Tasks 1, 2 and 4.
Its numbers are here where they matter; where the two differ, this plan holds.

Every task goes test first: the builder's own failing test, its red run, then the code. No database, bucket or connector is touched, and there is no migration.

**Flags.** None. Nothing in PRs 1 to 5 can be reached: no card is in the instance's lists until PR 6 adds it, with its way out already on main.

**The layers.** Task 5 is the engine's, and names no card. Everything else is Divided World's, under `instances/divided-world/ui/cut-to-pieces/`,
`instances/divided-world/cards/` and `instances/divided-world/ui/cards/cut-to-pieces/`.

**Waits on the owner:** what a trap cuts into (design, section 2) before PR 5 is built; the amendments and the card's picture in PR 6.

## Task 1. The puzzle, with no screen

Model: sonnet
PR: 1, after none

**Files:**

- `instances/divided-world/ui/cut-to-pieces/puzzle.ts` (new, pure: no DOM, no clock, no `Math.random`): the grid, the deal, the outlines, what a drop does, and what a reader keeps.
- `instances/divided-world/ui/cut-to-pieces/words.ts` (new, pure): the way through by words, as a state machine, and every sentence it says.
- The builder's tests: `puzzle.test.ts` and `words.test.ts`, with the bench's cases for the outline's path, and a seeded solver that finishes 12, 24 and 48 by `press` alone.

Boundary: instances/divided-world/ui/cut-to-pieces/puzzle.ts, instances/divided-world/ui/cut-to-pieces/words.ts

Spec:

```ts
// puzzle.ts
export const PIECES = [12, 24, 48] as const;
export type Count = (typeof PIECES)[number];
export const TALLEST = 560;      // px: the most of a post that is cut
export const SHORTEST = 240;     // px: the least the picture stands
export const LEAST_SIDE = 44;    // px: a finger's piece
export const SNAP = 0.22;        // of a piece's shorter side: how near its place a piece clicks in
export const GLIMPSE_MS = 800, SLICE_MS = 800, BURST_MS = 800;

export interface Size { readonly w: number; readonly h: number }
export interface Grid { readonly cols: number; readonly rows: number }
export interface Kept extends Grid {
  readonly seed: number;
  /** By piece (row times cols, plus column): its cell's top left as shares of the picture's width and height, or null once in place. */
  readonly at: readonly (readonly [number, number] | null)[];
}
export type Kind = 'corner' | 'edge' | 'inner';
/** A side: 0 flat, 1 a tab, -1 a hole; `off` is how far its middle is nudged along the side, as a share of the side. */
export interface Side { readonly cut: -1 | 0 | 1; readonly off: number }
export interface Sides { readonly top: Side; readonly right: Side; readonly bottom: Side; readonly left: Side }

export function pictureTall(post: Size, count: Count): number;
export function gridFor(picture: Size, count: Count): Grid;
export function deal(picture: Size, count: Count, random: () => number): Kept;
export function parseKept(raw: unknown, count: Count): Kept | null;
export function kindOf(grid: Grid, piece: number): Kind;
export function sidesOf(kept: Kept, piece: number): Sides;
export function heapOf(kept: Kept): readonly number[];
export function drop(kept: Kept, piece: number, at: readonly [number, number], picture: Size): Kept;
export function placed(kept: Kept): number;
export function solved(kept: Kept): boolean;
export function outline(cell: Size, sides: Sides, pad: number): string;
```

- **Grids.** A grid for a count has at least 2 columns and 2 rows and makes the count exactly. `gridFor` takes, of the grids whose cells are at least `LEAST_SIDE` on both sides, the one whose
  cells' width over height is nearest to 1.15 (the least `|ln(w / h / 1.15)|`). Where none has such cells, the one whose cells' shorter side is longest. Examples:

  | Picture | 12 | 24 | 48 |
  |---|---|---|---|
  | 390 by 560 | 3 by 4 | 4 by 6 | 6 by 8 |
  | 390 by 400 | 3 by 4 | 4 by 6 | 6 by 8 |
  | 900 by 240 | 6 by 2 | 8 by 3 | 12 by 4 |
  | 900 by 560 | 4 by 3 | 6 by 4 | 8 by 6 |

  (columns by rows). Which of two grids that tie is used is the build's.
- **`pictureTall`.** The post's height held between `SHORTEST` and `TALLEST`. Where no grid of the count has cells of `LEAST_SIDE` at that height, the least whole height, up to `TALLEST`, at which one has, or
  `TALLEST` where none does. A post 390 wide and 100 tall: 240 for 12 and for 24, 264 for 48. One 300 wide and 100 tall, for 48: 352. One of 20,000 px: 560.
- **`deal`.** `gridFor`'s grid. Every piece is loose, its whole cell inside the picture, and farther from its place than a drop there would click. The same `random` gives the same deal; it takes everything from `random`.
- **`sidesOf`.** A side on the picture's border is flat, with `off` 0; no other is. Two pieces that meet have opposite cuts (a tab and a hole) and the same `off`. `off` is between -0.1 and 0.1. It depends on the seed and the grid alone, never on what is placed.
- **`heapOf`.** The loose pieces, every one once: corners, then edges, then inner. Within a kind the order is mixed by the seed, and it is not the reading order for every seed. Placing a piece takes it out and leaves the others in their order.
- **`drop`.** `at` is where the piece's cell's top left is let go, in shares of the picture. When the distance in px from there to its place is at most `SNAP` times its cell's shorter side, it is in place (null). Otherwise it lies there,
  held so that at least 0.7 of its cell's width and of its height stay in the picture on every side. Nothing else changes, and the input is not changed. A piece already in place, an index that is no piece, and a number that is not finite return the same object.
- **`placed`** counts the pieces in place; **`solved`** is true when all are.
- **`parseKept`.** What `JSON.parse(JSON.stringify(kept))` gives back is equal to what was kept, for a deal and for any state `drop` reaches. Null for: not an object; a grid that does not make `count` with at least 2 each way; a seed that is not a safe integer; an `at` that is not `count` long;
  an entry that is neither null nor two finite numbers from -1 to 1.
- **`outline`** is an SVG path, closed, whose cell's top left is at (`pad`, `pad`). A piece with four flat sides is its cell's four corners and nothing outside them. Its other values are the bench's `outline` with a tab of 0.24 of the cell's shorter side.

```ts
// words.ts
import type { Kept } from './puzzle.ts';
/** What shows on one piece, read off the post (Task 2 fills it). */
export interface Face { readonly reads: readonly string[]; readonly shows: readonly string[]; readonly covered: boolean; readonly panel: boolean }
export type Key = 'left' | 'right' | 'up' | 'down' | 'go' | 'back';
/** `at`: the piece the reader is on, or null before the first. `spot`: the spot it is held over, or null while it lies. */
export interface Walk { readonly at: number | null; readonly spot: number | null }
export const START: Walk;   // { at: null, spot: null }
export type Did = 'moved' | 'lifted' | 'back' | 'dropped' | 'clicked' | 'solved';
export function opening(kept: Kept): string;
export function shapeOf(kept: Kept, piece: number): string;
export function faceWords(face: Face): string;
export function spotWords(kept: Kept, spot: number, faces: readonly Face[]): string;
export function press(kept: Kept, walk: Walk, key: Key, faces: readonly Face[]): { readonly kept: Kept; readonly walk: Walk; readonly said: string; readonly did: Did };
```

- **`opening`**: `This post is in 24 pieces: 4 corners, 12 edges and 8 inner, for 6 rows of 4. Press an arrow to go through them.` The numbers are the whole puzzle's, and a kind the grid has none of is left out: `4 corners and 8 edges, for 2 rows of 6.` With some in place it goes on ` 5 are in place.` (`1 is in place.`) before `Press`.
- **`shapeOf`**: the kind, then its flat sides, tabs and holes, each only where it has some, sides always in the order top, right, bottom, left: `Corner piece. Flat on the top and left; tab on the right; hole on the bottom.` `Edge piece. Flat on the left; tabs on the top and right; hole on the bottom.` `Inner piece. Tabs on the top, right and left; hole on the bottom.` The part after the kind begins with a capital.
- **`faceWords`**: `Reads: “OK here is / the castle”.` (lines joined by ` / `), then `Shows the top left of a picture and the author’s avatar.` (joined with commas and `and`), then `Something covers its words.` where `covered`. With none of the three: `Blank.`, or `Blank, in the color of the author’s panel.` where `panel`.
- **`spotWords`**: `Row 2, column 3.` first, rows and columns from 1. A spot whose piece is in place goes on ` Filled. ` and that piece's `faceWords`. An empty one: `Edge of the post on the top and left.` where it has flat sides; then for each side, in the order top, right, bottom, left, whose neighbor is in place, `Above, a tab.`, `On the right, a hole.`, `Below, …`, `On the left, …`
  (the neighbor's own cut, facing this spot), followed by that neighbor's `faceWords`; and `Nothing beside it yet.` where no neighbor is in place. Parts are joined by one space.
- **`press`**, with no piece held (`spot` null):

  | Key | Does | `did` |
  |---|---|---|
  | any arrow or `go`, with `at` null or a piece in place | goes to the heap's first | `moved` |
  | `right`, `left` | the next or the last in `heapOf`, round the ends | `moved` |
  | `down`, `up` | the first piece of the next or the last kind that has loose pieces, round the ends | `moved` |
  | `go` | picks the piece up, over the spot its cell's middle lies on (held inside the grid) | `lifted` |
  | `back` | nothing | `moved` |

  Going to a piece says `Piece 3 of 24. ` (its place in the heap, and how many are loose), `shapeOf` and `faceWords`, joined by one space. `lifted` says `Picked up. ` and `spotWords`. `back` with none held says what the piece it is on says, or `opening` where it is on none.
- **`press`**, with a piece held:

  | Key | Does | `did` |
  |---|---|---|
  | an arrow | carries it one spot that way and says `spotWords`; at the border it stays and says `That is the edge of the post.` | `moved` |
  | `back` | lets it lie where it lay; says `Put back. ` and the piece | `back` |
  | `go` over its own spot | it is in place; the walk goes to the piece after it in the heap, else the one before; says `It clicks in. ` and that piece | `clicked` |
  | `go` over its own spot, the last piece | `at` null; says `It clicks in. The post is back together.` | `solved` |
  | `go` over any other spot, filled or not | it goes back where it lay; says `It does not fit, and drops back in the heap. ` and the piece | `dropped` |

  `kept` changes only on `clicked` and `solved`. A walk whose piece came to be in place some other way (a drag) is as one on no piece. On a puzzle already solved every key says `The post is back together.`, changes nothing and is `moved`.

Acceptance: `instances/divided-world/ui/cut-to-pieces/puzzle.acceptance.test.ts`, `instances/divided-world/ui/cut-to-pieces/words.acceptance.test.ts`

## Task 2. The still picture, and what each piece shows

Model: sonnet
PR: 2, after 1

**Files:**

- `instances/divided-world/ui/cut-to-pieces/still.ts` (new): one still copy of a row, and its copies for the pieces.
  - Start from `instances/divided-world/ui/tune-it-out/row-picture.ts`: what a copy never carries (`NEVER`, `OVER_THE_SET`), the shell that gives a copy its place's class and data, styles written through the CSSOM and never as an attribute
    (the site's policy refuses it, #2424). Move what both use into `instances/divided-world/ui/row-copy.ts` rather than write it twice; Tune It Out's tests pass unchanged.
  - One master is made and stilled once, then cloned for each piece, so nothing is worked out N times. Stilled: each animated element's running values (`getAnimations`) are written on it and its animation set to none; a transition is set to none; a `video` becomes a canvas of its frame (or its poster);
    an `img` becomes a canvas drawn with its `object-fit`, so a moving GIF stands; an `iframe`, `audio` or anything else that loads or plays becomes an empty box of its size.
  - Below the cut (`tall`) the master holds nothing it need not: whole elements that start below it go, and a long text is cut at the last line that shows, so 48 copies of a 20,000-character post cost what 48 copies of its top cost.
  - A canvas is drawn into each piece only over the piece's own box. The canvases of all the pieces together hold at most `MOST_PX` device pixels; past it they are drawn at a lower scale. A canvas that cannot be read is drawn as nothing, and never throws.
- `instances/divided-world/ui/cut-to-pieces/faces.ts` (new): what each piece shows, as `words.ts`'s `Face`s, read off the live row as it is laid out. The bench's `read` is the shape. A word goes whole to the piece its middle is in, and lines are kept apart.
  A word that another effect covers for half of it or more is left out and marks its piece `covered`: read the post's covers (`coversOfBody`, `coveredAt`, `engine/ui/cards/obscure.ts`) by the rule `engine/ui/cards/judged.ts` has. Words in the DOM that are not drawn (visually hidden, `aria-hidden`) are not read out. A picture is named by its `alt`, or `a picture`; the author's
  avatar is `the author’s avatar`; each with which part of it the piece shows (`the top left of`, `the middle of`, `the bottom middle of`), and nothing where less than 8 px of it shows either way. `panel` is a piece whose middle is over the postbit.
- `tools/check-effect-canvas.mjs`: a `CANVASES` line for `still.ts`, with its count and why.
- The builder's tests hold what jsdom can: the copies' marks and ids, a canvas cut to its box, the pixel cap, a video, an image and a frame made still, a source that throws. `faces.ts` is tested with laid-out ranges stood in, as `judged.ts`'s tests do.

**What it costs.** The PR gives the time to make 48 copies of a full post of the bench's kind and of one of 20,000 characters under Whoops!, Feelin' Fab and Glitter Bomb, at 1x and 6x CPU.
More than 150 ms at 6x: make the pieces over several frames, before the post is on the screen.

Boundary: instances/divided-world/ui/cut-to-pieces/still.ts, instances/divided-world/ui/cut-to-pieces/faces.ts, instances/divided-world/ui/cut-to-pieces/puzzle.ts

Spec:

```ts
// still.ts
export const MOST_PX = 8_000_000;
export interface Still {
  /**
   * The copy that goes behind piece `n`'s outline: a new element, its style's `width` and `height` set in px to a cell (`wide / cols` by `tall / rows`) and `pad` more on every side,
   * showing the part of the row that belongs there. The row's copy in it stands in an element with the class and the data of the element the row stands in.
   */
  piece(n: number): HTMLElement;
}
export function stillOf(row: HTMLElement, how: { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number; readonly pad: number }): Still;
// faces.ts
export function facesOf(row: HTMLElement, how: { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number }): readonly Face[];   // words.ts's Face
```

The row is `[data-kb-post-row]`, standing in an element whose class and data say where it is, as `Post.tsx` draws it. In every element `piece(n)` gives, for every `n` of the grid:

- The row's words above the cut are there. The row itself, its children and its attributes are what they were: nothing is moved out of it, marked or changed.
- There is no `id`, no `[data-kb-settling]`, no `[data-kb-loading]`, no `.kb-row-cover` and no `[data-kb-cue-slot]`, nor anything they held, whatever the row held. The element is `inert` and `aria-hidden="true"`.
- There is no `video`, `audio`, `iframe`, `object` or `embed` element, and no `img` with a `src`. A picture or a video of the row's stands as a canvas, and counts in the figure below.
- A canvas of the row's stands as a canvas, whose width and height in all the pieces together are at most `MOST_PX` device pixels, for one canvas of 4,000 by 4,000 and for eight of them.
- No attribute named `style` is set by `setAttribute` on anything in it.
- Changing the row after `stillOf` changes nothing in a piece made before or after.
- `piece` twice for one `n` gives two elements. An `n` that is no piece of the grid throws a `RangeError`.
- A canvas whose `drawImage` throws leaves the rest of the piece whole and `stillOf` and `piece` do not throw.

`facesOf` gives `cols` times `rows` faces, in reading order. In a page that lays nothing out (every box is 0 by 0) each is `{ reads: [], shows: [], covered: false, panel: false }`, with no throw. What it reads on a page with layout is **Files**' to say, and is held by the builder's own tests and by Task 6's browser test, since no
page is laid out here.

Acceptance: `instances/divided-world/ui/cut-to-pieces/still.acceptance.test.tsx`

## Task 3. The five sounds

Model: sonnet
PR: 3, after none

**Files:**

- `instances/divided-world/ui/sounds/cut-to-pieces/make.mjs` and the five WAVs it writes, as `sounds/adflock/make.mjs` is made: synthesized from numbers, seeded, the same bytes at every run, through the same `card`. The bench's `blade`, `thud` and `click` are the
  sketch: `blade` (0.8 s) six short bright scrapes, a beat apart, that keep pace with the cuts; `burst` (0.7 s) a low thump and a scatter of small wooden knocks; `click` (0.1 s) a dry double tick; `drop` (0.15 s) a dull knock; `finish` (0.8 s) the click, then four rising notes.
- Their entries in `sounds.json` (`node tools/measure-sounds.mjs`), with the source, license and maker AdFlock's have, and in `instances/divided-world/ui/credits.ts` where AdFlock's are.
- `instances/divided-world/ui/sounds.ts`: a level of their own, `CUT_LEVEL`, and the five slots.
- The PR carries a page or a board story that plays them in the order a reader hears them, for the owner's ear.

Boundary: instances/divided-world/ui/sounds.ts

Spec: `sounds.slots` holds these five, once each, none of them a loop, on the `game` bus, in the ink `var(--kb-salty)`, each with a `src` and a `gain` above 0 and at most 1:

| Key | Caption | Caption's kind |
|---|---|---|
| `cutToPieces.blade` | A blade slices | incidental |
| `cutToPieces.burst` | Pieces scatter | incidental |
| `cutToPieces.click` | A piece clicks in | incidental |
| `cutToPieces.drop` | A piece drops | incidental |
| `cutToPieces.finish` | The last piece clicks home | incidental |

Acceptance: `instances/divided-world/ui/sounds.cut-to-pieces.acceptance.test.ts`

## Task 4. The cover

Model: sonnet
PR: 4, after 1, 2, 3

**Files:**

- `instances/divided-world/ui/cut-to-pieces/Cover.tsx` (new): the row's cover. `instances/divided-world/ui/tune-it-out/Cover.tsx` is its model for everything a row cover owes the engine; read it whole first. What this one does:
  - **The row's room.** The row carries `data-dw-cut` while covered, and the stylesheet holds it to the picture's height plus the foot's (`--dw-cut-tall`), its overflow clipped. The post's own height is read before the row is held, and again when the post changes. The row's own cells keep their layout.
    `settling` is said as Tune It Out says it.
  - **The pieces.** An absolutely placed element for each, moved by `transform`: its outline drawn as an SVG under and over the copy (a filled shadow and two strokes, the bench's `.sh`, `.hi` and `.lo`, never a CSS filter), the copy clipped by `path()`, and an HTML hit box clipped the same way that takes the press.
    `touch-action: none` and a non-passive `touchstart` that prevents the default go on the hit box: on an SVG path `touch-action` does nothing, and the page takes the drag (the bench, 2026-12-27). A piece in place is under every loose one and takes no press.
  - **The drag.** One pointer at a time, captured. The piece is let go where the pointer went up, not where it last moved; a canceled pointer lets it go where it was last. A drag held within 70 px of the window's top or bottom scrolls the page.
  - **The table** behind the pieces is the bench's (`--table`), from the theme's own colors in every theme.
  - **The picture** is made (`stillOf`, `facesOf`) while the post is within a screen of the window, and let go when it is farther. It waits for the row's effects to finish loading (`data-kb-loading`), at most 1.5 s. It is made again just before the cut, on a change of the row's width, and when elements or words in the row change, at most once in two seconds and never during a drag. A change of an attribute alone makes no new picture: an effect that moves changes those at every frame.
  - **The cut.** It starts when a quarter of the picture, or of the window, shows, the cover is not `covered`, the document is visible and motion is not reduced. The picture whole for `GLIMPSE_MS`; the cuts run for `SLICE_MS`, each piece's by its place from the top left; the burst for `BURST_MS`. The deal is kept as the glimpse starts. Until it starts the picture stands whole. Where the browser has no `IntersectionObserver`, there is no cut.
  - **The foot**: how many are in place, and Solve by words. Open, it holds the line of words, the four arrows, Pick up or Drop it, Put back, and Say again. Every button is at least 44 px each way.
  - **The end.** On the last piece the reader is released, the seams fade and the shine crosses (1.05 s, the bench's), then the row opens and focus is handed to the post as Tune It Out hands it. Reduced motion: a fade of 200 ms and no shine.
  - A page that finds every piece already in place in what the reader kept (the release did not get through last time) releases again and opens at once.
  - Forced colors: outlines and the foot in system colors, the table `Canvas`.
- `instances/divided-world/ui/cut-to-pieces/Effect.tsx` and `status.ts` (new): as Tune It Out's. The effect draws its children alone and tells the Lens what the cover says. `followed` is said once, at the first piece moved or picked up.
- `instances/divided-world/ui/cut-to-pieces/cut-to-pieces.css`. `tools/check-effect-blend.mjs` holds: no blend with what is behind.
- `instances/divided-world/ui/cut-to-pieces/Cut.board.stories.tsx`: a story whose instance has the card added to its own lists, so the engine mounts the cover over a real thread's row: a short post, a long one, one under ink and foil and glitter, at a phone's width, in light and dark and reduced motion.
- The builder's tests, among them: a drag that clicks and one that does not; the up beyond the last move; a second finger; a press on a placed piece; the cut's start conditions one by one; the picture's making and letting go; a post edited mid-puzzle keeping its pieces; a rewind and a moment.

**What it costs.** The PR gives the frame rate of a drag at 48 pieces at 6x CPU on the story under ink and glitter. The bench's was 59; under 50, find why before going on.

Boundary: instances/divided-world/ui/cut-to-pieces/Cover.tsx, instances/divided-world/ui/cut-to-pieces/Effect.tsx, instances/divided-world/ui/cut-to-pieces/puzzle.ts, instances/divided-world/ui/cut-to-pieces/words.ts, engine/ui/cards/types.ts

Spec: `CutToPiecesCover` takes `CoverProps` and `CutToPiecesEffect` takes `EffectProps`. The play's configuration is `{ pieces }`; anything but 12, 24 or 48 is read as 12.

In a page that lays nothing out and has no `IntersectionObserver` (a test's), the picture is taken as 600 by 300, the post as near and on the screen, and there is no cut. The cover stands in `[data-kb-post-row] > .kb-row-cover`, beside the post's words, in `renderInWorld` (`engine/ui/test-world.tsx`).

What is on the screen:

- One element with the role `application` and the name `This post, in pieces`, which takes focus. In it, one `[data-dw-piece]` for each piece, its number as the value, with `data-in="true"` once it is in place and `data-in="false"` before. All of them are hidden from a screen reader.
- The words `0 of 24 in place`, kept up with every piece.
- A button, `Solve by words`, with `aria-expanded`. Pressed, it opens a group named `Solve by words` with buttons named `Left`, `Up`, `Down`, `Right`, `Pick up` (named `Drop it` while a piece is held), `Put back` and `Say again`. Pressed again, the group goes.
- One element with the role `status`, which holds what was said last.

What it does:

- With the application focused, the arrow keys, Enter or Space, and Escape are `press`'s `left`, `right`, `up`, `down`, `go` and `back`, and what `press` says is the status's words. `r` says the last words again (the status is emptied and filled). A key that does something is prevented; each pressed with Control, Alt or Meta does nothing and is not prevented, and Shift changes nothing. The buttons do the same as the keys. An arrow, Enter or Space opens the group where it is shut, and does what it does besides.
- The status is empty until the application first takes focus or the group first opens; then it holds `opening` of what is kept. Say again, or `r`, says that where nothing has been said since.
- By hand: in each `[data-dw-piece]` one `[data-dw-hit]` takes the press. A pointer down on it, moved by (dx, dy) px and up is `drop` with the piece's place moved by that much of the picture, whatever was reported between: a piece let go near its place is in place, any other lies there and is kept so. It moves nothing where the pointer was never 5 px from where it went down, on a piece in place, or
  for a second pointer while the first is down. A pointer canceled lets the piece go where it was last moved to. A drag while a piece is held by keys puts the held one back first.
- What a reader has done is kept under `kb-reader:<play's id>` in `localStorage`, as `puzzle.ts`'s `Kept`: from the first draw, and after every piece. A cover mounted again for the same play has the same pieces in place, lying where they lay. What is kept for another count, or cannot be read, is dealt anew; what is kept for the same count in another grid (the window was another width) is kept as it is.
- The last piece in place, by keys or by hand: `release` is called once, with the play's id, as the piece clicks and before anything is shown of it, so it is sent though the cover is taken away at once; `cover.open` once, within two seconds (fake timers); neither before the last piece. A `release` that is refused or throws changes nothing here: the post still opens.
- A play in `released` as the cover mounts: nothing of the puzzle is drawn, `cover.open` is called once, `release` is not, and nothing is kept.
- Everything kept already in place: `release` and `cover.open` are each called once, with no press, within two seconds.
- `moment` true: nothing is read from or written to `localStorage`, `release` is not called, and the last piece still calls `cover.open`.
- `settling`: its last call is `false`, once the cover stands, and after it is taken away.
- Taken away in the middle, or solved and taken away at once, nothing throws and no timer of its own calls `cover.open` after.

The effect, given `cover` with `shut` above 0 and the play not released: `show` is called with `{ progress, state, ends, yours: true, controls: [], notes: {} }`, where `state` is `0 of 24 in place` (before the cover says a number, `In pieces` with a `progress` of 0), `progress` is the share in place, and `ends` is `Ends when you put the last piece in place.` With both the cover and the effect mounted for one play, a piece put in place changes `state` and `progress`,
and `followed` is called once at the first piece picked up, never in a moment. Released, or `shut` 0: `state` is `Back together`, `progress` is 1, `yours` is false and there is no `ends`. With no `cover`: the children alone, and `show` is not called with a view. In every case the children are drawn once, and the same element stays mounted when `cover` comes or goes.

Acceptance: `instances/divided-world/ui/cut-to-pieces/Cover.acceptance.test.tsx`, `instances/divided-world/ui/cut-to-pieces/Effect.acceptance.test.tsx`

## Task 5. What a card becomes when it is set face down

Model: sonnet
PR: 5, after none

**Files:**

- `engine/rules/cards.ts`: `CardRules.setAs`, and `decideSet` passes the checked configuration through it.
- `supabase/tests/e2e/0045-duel-refusals-agree.ts` names every key of `CardRules`: `setAs` joins it.
- `engine/rules/instance.ts`: `instanceProblems` refuses `setAs` on a card that can never be set face down as a Move (`playOf` is not `cast`, or `faceUpOnly`), and one whose answer its own `validateConfig` refuses for the default configuration (where `validateConfig({})` passes).
- `engine/ui/cards/PlayForm.tsx`: while the form is setting a card with `setAs`, the card's `ConfigForm` is not drawn, since what it would choose is not kept. The choice comes back when the player picks Play it now. The face-down explanation's `setNote` says what the card is that way (`engine/ui/cards/facts.ts` draws it already).
- The builder's tests: the form's, and `instanceProblems` red for each fault.

Boundary: engine/rules/cards.ts

Spec:

```ts
/** What a Move's configuration is when it is set face down, given the checked one: a card whose settings cost Aura to play gives the one that costs nothing, since a set is free. Absent: the configuration as chosen. */
setAs?(config: Config): Config;
```

It is a method, not a property that holds a function, or a `CardRules` of one configuration no longer fits the instance's list.

`decideSet` for a card with `setAs` returns what `setAs` gives as `config`, for every configuration its `validateConfig` passes; what `validateConfig` refuses is refused as before, and `setAs` is not called. The price is 0. A card's `setPhrase` and `catches` read the configuration `setAs` gives.
`decidePlay` never calls it, and its configuration and price are the chosen ones. A card with no `setAs` is as it was.

Acceptance: `engine/rules/set-as.acceptance.test.ts`

## Task 6. The card

Model: sonnet
PR: 6, after 4, 5

**Files:**

- `instances/divided-world/cards/cut-to-pieces.ts` (new) and its line in `cards/index.ts`: the rules. `price` 300. `playPrice` reads `cutToPieces.add24` and `cutToPieces.add48`; with a configuration that names no size, as a card's face asks (`extraOf`, `engine/ui/cards/faces.ts`), it is the most a play could add, as Laugh Track's is.
- `instances/divided-world/settings.ts`: the economy's `'cutToPieces.add24': 200, 'cutToPieces.add48': 600`. `settings.test.ts` holds the table.
- `instances/divided-world/ui/cut-to-pieces/ConfigForm.tsx` (new): a radio group named Pieces, of 12, 24 and 48, each with what it adds, read from the settings. It's Curtains' form is the model.
- `instances/divided-world/ui/cards/cut-to-pieces/ui.ts` (new) and its line in `ui/cards.ts`: the words of the design's section 9, every number read from the settings, `coversRow`, the five sounds.
- `instances/divided-world/ui/index.ts`: `rowOrder` becomes `['tune-it-out', 'its-curtains', 'cut-to-pieces', 'hot-box', 'adflock']`.
- The lists that name every card: `cards/cards.test.ts` (its line, the rares), `ui/moment.test.tsx` (drawn, and bare in jsdom), `engine/ui/story.tsx`'s keys if it lists the instance's.
- `e2e/cut-to-pieces.spec.ts`: on a thread's post in a real browser, a finger's drag clicks a piece in and does not scroll the page; a drag from bare table does; 12 pieces are solved by keys and the post's own words are then pressed and selected; a piece says the words that show on it, and none that Whoops!'s ink covers; a long post is 560 px tall in pieces and its full height after; and the poisons each of these needs to be seen red.
- **Amendments** to three laid tests of other plans, since each pins a list this card joins. The PR waits on the owner for them:
  - `docs/plans/2026-12-17-card-info-acceptance`: the count goes from what main has to one more, and the copy gains this card's entry, in the design's words.
  - `cue-words.acceptance.test.tsx`: its list of cues gains `['cut-to-pieces', 'Put it back together!', 'catch']`.
  - `docs/plans/2026-12-21-effects-deck-acceptance`: the roster leaves out this card, by name, with the reason: the deck's film was planned before it.

Boundary: instances/divided-world/index.ts, instances/divided-world/ui/index.ts, engine/rules/cards.ts, engine/rules/instance.ts, engine/ui/tips/problems.ts

Spec:

The rules, from `instance.cards` by the key `cut-to-pieces`:

- The name is `Cut to Pieces`; it is `salty`, `rare`, with a `stack` of 1; its play is a Move's (`playOf` is `cast`), it draws an effect, and it declares no author clear.
- `validateConfig`: `{}` and `undefined` give `{ pieces: 12 }`; `{ pieces: 12 }`, `24` and `48` give themselves, and nothing else is kept (`{ pieces: 24, x: 1 }` gives `{ pieces: 24 }`); any other `pieces` (`13`, `'24'`, `null`, `0`) is refused.
- Through `decidePlay` on a post of any length, with the instance's settings: a price of 0 for 12, 200 for 24, 600 for 48. With `economy`'s `cutToPieces.add24` and `cutToPieces.add48` changed to 100 and 900: 0, 100 and 900. `playPrice` with `{}` is the larger of the two settings.
- Through `decideSet` on a post: `{ pieces: 12 }` whichever size is chosen, at a price of 0.
- A second one is refused on a post that wears a live one; one that has ended is not counted.
- A Mod Bot: `staffOffers` is true, and what `staffConfigOf` falls back on, for every draw from 0 up to 1, is 12 pieces. The card gives no `staffOptions`: a provider's schema holds the options of eight cards (`optionalPerObject`, `engine/system/schema.ts`), and eight have them.
- `seen`, for a play by Sam 2 hours ago with 48 pieces: `Sam cut this post into 48 pieces, 2 hours ago. Each reader puts it back together, and it stays whole for them.` With a configuration that names no size it says `into pieces`.
- The machine sells it at 300.
- `instanceProblems(instance)` and `instanceUiProblems(instanceUi, instance)` are empty.

The card on the screen, from `instanceUi.cards` by the key:

- `coversRow` is true, with a `Cover`, an `Effect` and a `ConfigForm`; not `foldsRow`, `fillsRow`, `takeover` or `leavesRow`. `status` is `In pieces`. `cue` is `{ words: 'Put it back together!', gesture: 'catch' }`. The tagline is `Some assembly required.` `sounds` are Task 3's five, in its order.
- `summary`, `lasts`, `setNote`, `extra` and `effect` give the design's section 9 words with the instance's settings; with those two settings changed to 100 and 900, `extra` gives `24 pieces +1.00, 48 pieces +9.00`.
- `rowOrder` is `['tune-it-out', 'its-curtains', 'cut-to-pieces', 'hot-box', 'adflock']`.

Acceptance: `instances/divided-world/ui/cut-to-pieces.acceptance.test.tsx`

## Task 7. The card's picture and mark

Model: sonnet
PR: 6, after 4, 5

**Files:** `instances/divided-world/ui/cards/cut-to-pieces/art.webp` with its copies (`node tools/make-art-copies.mjs`), `mark.svg` (a jigsaw piece in silhouette, that reads at 18 px), `art.json`, and the scene that renders it. `specs/card-art.md` and `instances/divided-world/ui/cards/README.md` are the contract; the scene of a card
rendered lately is the model for the light. The picture: a forum post, seen a little from above, caught in the moment it bursts into jigsaw pieces, its avatar and a line of bars for words split across them, a blade's bright cut still running through the middle, in Salty's pink. No words, no logo, no real person.

Acceptance: by eye: the owner checks the picture on the large card and in the hand, the mark at 18 px on a post, the glimpse and the cut on a real thread at a desk's and a phone's width, the drag on their own phone at 48 pieces, and, by ear, the five sounds and their levels.

## Review focus

- **A long post held to 560 px.** Whether any effect in the words measures the row and draws itself differently for being held (the content area keeps its height; the row does not), and that nothing jumps when the row opens.
- **A page nobody can scroll.** On a phone a puzzle can fill most of the window, and a finger that starts on a loose piece never scrolls. That there is always somewhere to put a finger: the foot, the bare table, the page's edges.
- **The picture made again.** An effect that adds and removes elements for as long as it runs would have the picture made every two seconds for good. Measure it under each drawing card, one at a time.
- **Forty-eight copies on a page with several cut posts**, and what is let go when they are far.
- **What the pieces read out** against what they show: under ink, foil, a sticker, Autocorrect's tape, a Steel Chair's dent, and words an effect wrote. A word that is covered must not be readable by ear.
- **The masks.** No request, event or name on the screen tells the caster or anyone else that a reader has solved it, or how far they are.
- **A release that fails**, twice, and the reader's next visit.
- **Two covers.** A curtain or a TV set over the heap: no sound, no cut and no picture work until it is gone, and then the cut is seen.
- **The pointer's odd paths**: a mouse let go outside the window, a pen and a finger together, a context menu, a drag as the tab is hidden.
- **Plays already on an instance** are none: the key is new. An instance whose stored economy has no `cutToPieces.*` yet reads the defaults, or refuses to start; which, and that the release writes them first.
