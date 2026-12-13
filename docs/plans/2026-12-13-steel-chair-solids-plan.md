Record, written 2026-12-13.

# Steel Chair's objects as solids: plan

Carries out `docs/plans/2026-12-13-steel-chair-solids-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-steel-chair-solids-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-steel-chair-solids-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is Divided World's content, under `instances/divided-world/ui/steel-chair/`. The engine's
tile layer (`engine/ui/cards/tiles.ts`) is used as it is; the engine is not changed.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`): the objects are the game's own pieces, in their
own look and not the theme's. The reference is the session's mock,
`docs/research/2026-12-13-steel-chair-renders/mock/index.html`, and its pictures, `02-solid.png` (the finishes) and
`03-chair-wear.png` (the wear's method; the owner chose lighter than it shows). Where this plan differs from the mock,
the plan stands.

**The art is made in a scratch venv**, as the proofs were: `pip install bpy==5.3.0 pillow numpy` (Blender 5.3 as a
Python module, CPU only), every script run with `python -I`.

**What stays as it is.** `body.ts`, `dent.ts`, `lid.ts`, `objects.ts`, `puff.ts`, `Puff.tsx`, the card's rules, every
sound and caption. `chair.ts` keeps every export: its pieces are the fallback drawing and the measured outline
(design, section 4).

## Task 1. The mesh file and the rig

Model: sonnet

**Files:** `instances/divided-world/ui/steel-chair/mesh.ts` (new), `mesh.test.ts` (new, the builder's).

Boundary: instances/divided-world/ui/steel-chair/mesh.ts, instances/divided-world/ui/steel-chair/chair.ts, instances/divided-world/ui/steel-chair/body.ts, instances/divided-world/ui/steel-chair/objects.ts

Spec:

The art's meshes are two files: an index (JSON) and the bytes. `mesh.ts` reads them and says which part hangs on which
of `chair.ts`'s pieces. It is pure: no DOM, no fetch, no WebGL.

```ts
import type { ThrownObject } from './objects.ts';

/** Bytes a vertex: int16 x, y, z in 1/UNIT of a CSS px (the object's or the piece's own frame as chair.ts has it: x right, y down, z toward
 *  the reader); int8 normal x, y, z in 1/127; uint8 material (an index of `materials`); uint8 shade (how open the point is, 255 fully); one byte 0. */
export const VERTEX_BYTES = 12;
export const UNIT = 256;

export interface MeshPart {
  readonly name: string;
  /** The part's triangles: `count` indices from `first` in `Meshes.indices`; `count` is a multiple of 3. */
  readonly first: number; readonly count: number;
  /** How the part's wear picture is laid on it: `flat` on its own x and y, `round` about its y axis. */
  readonly wrap: 'flat' | 'round';
  /** The part's size the picture spans, CSS px: width and height (`flat`), or 0 and height (`round`). */
  readonly box: readonly [number, number];
  /** The picture's place in the object's wear file as fractions of it: left, top, width, height; null for a part with no wear. */
  readonly map: readonly [number, number, number, number] | null;
}
export interface Meshes {
  readonly materials: readonly string[];
  /** For each material: the index of the material under it, and how readily it wears through, 0 (never) to 1. */
  readonly under: readonly (readonly [number, number])[];
  readonly parts: ReadonlyMap<string, MeshPart>;
  readonly vertexCount: number;
  /** The vertex block, `vertexCount * VERTEX_BYTES` bytes, and the indices after it. */
  readonly vertices: ArrayBuffer;
  readonly indices: Uint16Array;
}
export function readMeshes(index: unknown, bytes: ArrayBuffer): Meshes;
/** A vertex's place in CSS px. */
export function positionOf(meshes: Meshes, vertex: number): [number, number, number];
/** The parts an object is drawn from, in order: each part's name, the piece of `piecesFor` whose matrix moves it (null: the object's own frame), and whether it is the can's lid. */
export function rigOf(object: ThrownObject, lidOn: boolean): readonly { readonly part: string; readonly piece: string | null; readonly lid: boolean }[];
```

The index, as JSON: `{ "version": 1, "vertices": <count>, "indices": <count>, "materials": [<name>...],
"under": [[<material index>, <0 to 1>]...], "parts": { "<name>": { "first": n, "count": n, "wrap": "flat" | "round",
"box": [w, h], "map": [l, t, w, h] | null } } }`. The bytes: `vertices * 12` bytes of vertices, then `indices * 2`
bytes of little-endian uint16 indices, each an index of a vertex. Integers in the vertex block are little-endian.

`readMeshes` throws an `Error` whose message contains the quoted word, checked in this order:

| the index or the bytes | message contains |
| --- | --- |
| `index` is not an object, or `version` is not 1 | `version` |
| `vertices` or `indices` is not a whole number of 0 or more, or `bytes.byteLength` is not `vertices * 12 + indices * 2` | `length` |
| `materials` is not an array of strings | `materials` |
| `under` is not one pair a material, or a pair's index is not a material's, or its second number is outside 0 to 1 | `under` |
| a part's `first` or `count` is not a whole number of 0 or more, `count` is not a multiple of 3, or `first + count` is past `indices` | `part` |
| a part's `wrap` is neither word, `box` is not two numbers of 0 or more, or `map` is neither null nor four numbers in 0 to 1 | `part` |
| an index in the bytes is `vertices` or more | `index` |
| a vertex's material is not an index of `materials` | `material` |

Otherwise it returns the meshes: `parts` in the index's order, `vertices` and `indices` holding the same numbers as the
bytes (a copy or a view; the caller's buffer may be offset-free). It never repairs: nothing here is a model's answer.

What the table leaves to be read, decided: `parts` that is missing or not an object, a part that is not an object (an
array or null is not an object, here and for `index`), and
a part with any of its five fields missing (a missing `map` is not null) each throw `part`. "Past `indices`" is
strictly past: a part of `count` 0 whose `first` equals `indices` is a good part, and a file of no vertices, no indices
and no parts is a good file. Every vertex's material is checked, whether or not a triangle uses the vertex.

`positionOf(meshes, v)` is the vertex's three int16 divided by 256. It throws a `RangeError` for a `v` that is not a
whole number from 0 to `vertexCount - 1`.

`rigOf`:

| object | parts, in order: part, piece, lid |
| --- | --- |
| `chair` | `chair-back`, null; `chair-seat`, `seat`; `chair-rear`, `rear` |
| `ladder` | `ladder-front`, null; `ladder-tread`, `tread-0`; `ladder-tread`, `tread-1`; `ladder-tread`, `tread-2`; `ladder-tread`, `tread-3`; `ladder-rear`, `rear`; `ladder-spreader`, `spreader` |
| `can`, lid on | `can-body`, null; `can-lid`, null, lid |
| `can`, lid off | `can-body`, null |
| `extinguisher` | `ext-body`, null |

`lid` is true only for `can-lid`. `lidOn` changes nothing for the other objects. Every piece `rigOf` names is the name
of a piece of `piecesFor(object, fold, lidOn)` (chair.ts), with the same `lidOn`, at every fold. The same array (the
same object, not an equal one) is returned for the same two arguments (the frame loop calls it).

**The art fits the bodies** (one acceptance file reads the real art; it fails until Task 2 has made it): with
`meshes = readMeshes(<art/meshes.json>, <art/meshes.bin>)`, every part `rigOf` names for any object is in
`meshes.parts`, and for each object, for each part of `rigOf(object, false)`, for each vertex the part's triangles use,
the point `p` (the vertex's place through its piece's matrix from `piecesFor(object, 0, false)`, or itself where the
piece is null) lies no farther out than the pieces already do: for each direction `n` of the three axes, the shape's
`faces` (`SHAPES[object]`, body.ts) and `p`'s own direction, each both ways, `n . p - shape.support(n)` is at most
`protrusionOf(object) + 0.01`. This is `protrusionOf`'s own measure (chair.ts), so the room a post keeps
(`roomHeightOf`) holds for the mesh as it does for the pieces.

Acceptance: `instances/divided-world/ui/steel-chair/mesh.read.acceptance.test.ts`, `instances/divided-world/ui/steel-chair/mesh.fits.acceptance.test.ts`

## Task 2. The art

Model: sonnet

**Files:** `docs/research/2026-12-13-steel-chair-renders/models.py` and `wear.py` (grown from the drafts; the folder's
`README.md` gains a section, "The build", saying what changed and how to run them);
`instances/divided-world/ui/steel-chair/art/` (new: `meshes.bin`, `meshes.json`, `matcaps.webp`, `wear-chair.webp`,
`wear-can.webp`, `wear-ladder.webp`, `wear-extinguisher.webp`, `licenses.json`);
`instances/divided-world/ui/steel-chair/art.test.ts` (new, the builder's).

Acceptance: by eye: in the PR, each object photographed from the `Boards/25 Steel Chair` stories in flight and at rest,
beside today's, and a contact sheet of the four wear pictures. The owner checks that each object reads as the thing it
is at the size it is drawn, that the wear is light (a few scratches and scuffs, the paint mostly whole) and sits where
that object would take it, and that the chair's sheet keeps its gray where it faces the light.

What the scripts make:

- **The parts**, in the frames `rigOf` (Task 1) hangs them in, written in Task 1's format. The drafts' parts and sizes
  stand, with these changes: every vertex passes Task 1's fit (the draft's rubber feet stand 0.3 px outside the chair's
  box: bring them in); the triangles of all parts together are at most 16,000; each vertex's `shade` is its ambient
  occlusion, baked (the draft writes none); the can's three dents stay in its mesh and its inside is dark.
- **The balls**, `matcaps.webp`: one 128 px ball a material, side by side in the index's order, lit as `models.py`
  `room()` lights them, each ball's rim spread outward so a lookup at the rim finds color. The enamel is the draft's
  with less mirror, so a sheet facing the light stays gray (the first pass's fault, design section 3).
- **The wear**, one WebP an object with alpha, 6 px a unit: each part's picture at the place its `map` names, made by
  `wear.py` grown to the four objects. Alpha is where the finish is worn through; the color multiplies the surface.
  Light: on the chair, five or six thin scratches across the seat and the backrest, one small scuffed patch on each
  (irregular, not an oval), the tube dulled only near the feet. The ladder: scrapes at the rails' ends and worn tread
  ribs. The can: a dull rim, a scrape beside each dent, no rust. The extinguisher: chips at its foot, a scratch or two,
  and in its color the label's printing (a red head with FIRE EXTINGUISHER, three squares, lines) and the gauge's face.
  `under` (what shows where a finish is worn through, and how readily): bare aluminum under enamel, dull steel under
  chrome, red paint, brass and aluminum, primer under the ladder's yellow, nothing under rubber and plastic (0).
- `licenses.json`: every file, CC0, "Divided World", as `instances/divided-world/ui/kick-me/art/licenses.json` has it.

`art.test.ts`: the files exist; `readMeshes` takes the index and the bytes; the folder is at most 700 KB; each wear
file is as large as its parts' `map`s say at 6 px a unit; `matcaps.webp` is 128 px tall and 128 px a material wide.

## Task 3. Where a body's picture falls, and which drawing a post has

Model: inline

**Files:** `instances/divided-world/ui/steel-chair/placing.ts` (new), `drawing.ts` (new), their tests (new, the
builder's).

Boundary: instances/divided-world/ui/steel-chair/placing.ts, instances/divided-world/ui/steel-chair/drawing.ts, instances/divided-world/ui/steel-chair/chair.ts, instances/divided-world/ui/steel-chair/body.ts, instances/divided-world/ui/steel-chair/objects.ts

Spec:

```ts
// placing.ts
import type { BodyView, Vec3 } from './body.ts';
import type { ThrownObject } from './objects.ts';

/** The shadow: how far it leans across and back for each px of height, the height at which it is gone, how far its soft edge reaches, px, and its ink's alpha. */
export const SHADOW: { readonly across: 0.2; readonly back: 0.3; readonly fade: 150; readonly soft: 12; readonly ink: 0.4 };
/** Where a point of the world (body.ts coordinates) throws its shadow on the floor, and how strong it is there, 0 to 1. */
export function shadowOf(p: Vec3, floorY: number): { x: number; z: number; strength: number };
export interface Cover { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
/** The rectangle of the content area, px, that a body's picture and its shadow lie inside. */
export function coverOf(view: BodyView, object: ThrownObject, floorY: number): Cover;
```

`shadowOf(p, floorY)`: with `h = max(0, floorY - p[1])`, it is `x = p[0] + 0.2 h`, `z = min(Z_FRONT, p[2] - 0.3 h)`
(`Z_FRONT` is chair.ts's), `strength = clamp(1 - h / 150, 0, 1)`. A point on or under the floor is its own shadow at
strength 1.

`coverOf(view, object, floorY)`, in the content area's px (a world x plus `INSET`, as `transformOf` draws it):

- Let `s = view.scale`, `c` the body's middle `view.position`, and `grow = protrusionOf(object) * s + 2`.
- **The body.** For each corner `k` of `cornersOf(view, SHAPES[object])` (body.ts), the drawn point is
  `drawn([c.x + s (k[0] - c.x) + INSET, c.y + s (k[1] - c.y), c.z + s (k[2] - c.z)], { x: c.x + INSET, y: c.y, z: c.z })`
  (chair.ts `drawn`). The cover holds every such point with `grow` to spare on every side.
- **The shadow**, only when `view.phase` is `'tumbling'`: for each corner `k`, with `w = shadowOf(k, floorY)`, the
  point `project({ x: w.x + INSET, y: floorY, z: w.z })` (chair.ts `project`). The cover holds every such point with
  `SHADOW.soft` to spare on every side. A flying body's cover does not depend on `floorY`.
- `left` and `top` are whole numbers rounded down, `right` and `bottom` rounded up; `left < right` and `top < bottom`.
- It is the smallest such rectangle: each side touches (within 1 px) one of the points above less its spare.

```ts
// drawing.ts
export type Gpu = 'none' | 'software' | 'lost' | 'ready';
export type Art = 'loading' | 'failed' | 'ready';
export type Drawing = 'solid' | 'pieces' | 'none';
export function drawingOf(state: { readonly gpu: Gpu; readonly art: Art; readonly forced: boolean; readonly software: boolean }): Drawing;
```

| `forced` | `art` | `gpu` | `software` | drawing |
| --- | --- | --- | --- | --- |
| true | any | any | any | `none` |
| false | `ready` | `ready` | any | `solid` |
| false | `ready` | `software` | true | `solid` |
| false | `ready` | `software` | false | `pieces` |
| false | `ready` | `none` or `lost` | any | `pieces` |
| false | `loading` or `failed` | any | any | `pieces` |

`software` says whether a software renderer may draw solids: false in play, true only where a story asks (Task 5).

Acceptance: `instances/divided-world/ui/steel-chair/placing.acceptance.test.ts`, `instances/divided-world/ui/steel-chair/drawing.acceptance.test.ts`

## Task 4. The renderer

Model: sonnet

**Files:** `instances/divided-world/ui/steel-chair/solid.ts` (new), `solid.test.ts` (new, the builder's, on a stand-in
context as `engine/ui/glass/fake-gl.ts` is for the haze: what is made, drawn and let go, and what a loss does);
`tools/check-effect-canvas.mjs` (one line in `CANVASES` for `solid.ts`, count 1: "the solids' one WebGL canvas for the
page, never shown and never larger than a tile; its picture is copied into the engine's tiles").

Acceptance: by eye: the mock's solid side and the `Boards/25 Steel Chair` stories match in shape, gleam and shadow; the
owner checks a chair tumbling (the gleam slides along the tubes), a can at rest (its shadow lies on the floor and is
soft) and a post with three objects (a nearer one covers a farther).

`solid.ts` owns the page's one WebGL context and nothing of a post:

```ts
export interface SolidBody {
  readonly object: ThrownObject;
  /** The parts to draw and each one's matrix (a piece's, column-major 16, or the identity). */
  readonly parts: readonly { readonly part: string; readonly matrix: readonly number[] }[];
  /** The body's turn (column-major 16), scale and middle in the world; `x` is the world's, without INSET. */
  readonly rotation: readonly number[]; readonly scale: number; readonly position: { x: number; y: number; z: number };
  /** 1, or a lid's fading opacity. */
  readonly opacity: number;
  /** Whether it casts a shadow (a body that has hit; never a flying one or a lid). */
  readonly shadow: boolean;
}
export interface Solids {
  /** Draws `bodies` as seen in `rect` (the content area's px) into `ctx` at the same place, at `density`. `ctx` is a tile's, already cleared, moved to the box and clipped. */
  draw(ctx: CanvasRenderingContext2D, rect: Cover, density: number, bodies: readonly SolidBody[], floorY: number): void;
  readonly gpu: Gpu;
  /** Told when `gpu` changes (a loss, a restore). */
  watch(listener: () => void): () => void;
}
/** The page's renderer, made on first use and shared; the art is fetched once. */
export function solids(): { readonly art: Art; readonly renderer: Solids | null; watch(listener: () => void): () => void };
/** A story's switch: a software renderer may draw solids. */
export function allowSoftware(on: boolean): void;
```

- **The program** is the mock's (`docs/research/2026-12-13-steel-chair-renders/mock/mock.ts`, `VERT` and `FRAG`),
  with: the placing exactly `transformOf`'s (the middle projected, the body's own perspective `PERSPECTIVE`, the depth
  lift `K`, the scale, the turn); a depth buffer over world z, so a nearer body covers a farther whatever the order;
  the color from `matcaps.webp` by the surface's direction tilted by `atan(K)`; times the vertex's `shade`; the wear
  picture by the part's `wrap`, `box` and `map` (alpha mixes toward the material `under`, by its readiness; the color
  multiplies); the body's `opacity`; premultiplied alpha out.
- **The shadow** first: each casting body's parts carried to the floor by `shadowOf`'s arithmetic (the same numbers,
  from `SHADOW`; a comment in each names the other), in ink `rgb(20, 28, 44)` at `SHADOW.ink` over the samples, each
  sample a pass of its own in which a pixel is covered once (every fragment of a pass has one depth), the samples spread
  by up to `SHADOW.soft` px and more the higher the body. The number of samples and their spread are tuned by eye until
  the edge shows no streaks; 8 is the mock's.
- **The copy.** The hidden canvas is sized to the rectangle asked for times the density, never past a tile
  (`MAX_TILE_PIXELS`, tiles.ts); `draw` renders and then `ctx.drawImage`s exactly that rectangle. Antialiased
  (`antialias: true`).
- **The context.** Made with `failIfMajorPerformanceCaveat: false`; `gpu` is `software` where the unmasked renderer's
  name says so (read as `engine/ui/glass/haze-motion.ts` reads it; SwiftShader passes the caveat flag, that file's
  header says), `none` where no context is made, `lost` between `webglcontextlost` and a restore, after which every
  buffer, texture and program is made again. Nothing is thrown to the caller: a failure is `none`.
- **The art** is fetched once, when `solids()` is first called (`import('./art/...?url')` as
  `instances/divided-world/ui/kick-me/sheets.ts` does), read with `readMeshes`; a failure is `art: 'failed'` and is not
  retried on that page.

## Task 5. The effect draws solids

Model: sonnet

**Files:** `instances/divided-world/ui/steel-chair/Effect.tsx`, `steel-chair.css`, `Effect.test.tsx` (the builder's:
the drawing's attribute in each case, that shades are not written while solid, that a loss returns to pieces and a
restore to solid), `Chair.board.stories.tsx` (a `Solid` story for each object in flight and at rest, which call
`allowSoftware(true)`; a `Pieces` story that forces the fallback), `e2e/steel-chair.spec.ts` (the `Solid` stories: the
tile holds drawn pixels where the group's box is, and none above the room), `instances/divided-world/ui/EffectBudget.board.stories.tsx`
(its Steel Chair story throws three objects with solids on, so `e2e/effect-tiles.spec.ts` measures them).

Acceptance: by eye: the `Boards/25 Steel Chair` stories, light and dark, a phone's width, the ORIGIN box
(`OriginEffects.board.stories.tsx`) and `Reduced`. The owner checks a throw from flight to rest, the lid leaving the
can, a chair over a foil (`WithFab`), and that with WebGL off (`Pieces`) everything is as it is today.

- **One decision.** `Chairs` holds `drawingOf({ gpu, art, forced, software })` from `solids()` and
  `useForcedColors`, decided again on each `watch` call, and writes it on the layer as `data-dw-chair-drawing`.
- **The pieces stay.** The piece layer is rendered in every case, as today. With `solid`:
  `.dw-chair-layer[data-dw-chair-drawing='solid'] { visibility: hidden; }`, `paint()` writes each group's transform,
  z-index and `data-nudges` as today and each piece's transform when a hinge folds, and writes no shade. With `pieces`
  it is today's code. So `e2e/steel-chair.spec.ts`'s measures of the pieces' boxes hold in both.
- **The solids' layer.** While the drawing is `solid`, a tile layer in the effect's host
  (`makeTileLayer(host, { place, className: 'dw-chair-solid', paint })`, as `Puff.tsx` makes its own), placed in the
  document where the piece layer is, so it is over the dents' shading and the puff as the pieces are. The painter
  builds the tile's `SolidBody` list from `bodies(world)`, `rigOf` and the cached pieces' matrices, plus a lid in
  flight (its `lidAt` state, `opacity` its fade, no shadow), takes the union of their `coverOf` cut to the tile, and
  calls `draw`. `layer.loop(true)` while the frame loop runs (a body awake, a lid in flight) and `layer.stale()` once
  when it stops, so a rest is painted once and held.
- **Reduced motion**: bodies are settled at once as today, then one `stale()`.
- **Forced colors**: `none`; no tile layer is made, and `steel-chair.css`'s block hides the piece layer as today.
- **The CSS**: `.dw-chair-solid` takes no pointer and lies above the words where the engine does not lift it, as
  `.dw-chair-puff` does. Nothing blends.

## Review focus

- The cost of a frame on a real GPU and on a phone is not measured (the design session had only a software renderer):
  the budget story's figure, and whether eight shadow passes hold it.
- A page with many posts thrown at at once: one context, a tile's draw and copy for each awake post each frame.
- The first throw a reader ever sees may start as pieces and become solid when the art arrives; whether that change is
  seen mid-flight, and whether the art should be asked for when the page loads a thread that holds a Steel Chair.
- A lost context mid-flight: the pieces must be shaded in the same frame the solids stop.
- `visibility: hidden` pieces in a `preserve-3d` group: that the browser makes no layer for them and their boxes are
  still measured.
- `drawImage` from a WebGL canvas into a 2D canvas in Safari and Firefox: the premultiplied edge of the shadow and the
  antialiased rim of a tube, against Chrome's.
- A tile that leaves the view and returns while its post's bodies rest: painted once, with its shadows.
- The acceptance fit holds the resting rig (shut, lid off); an open chair's seat in flight is not held to a bound and
  needs none, but the lid's mesh against the lid's pieces is by eye.
