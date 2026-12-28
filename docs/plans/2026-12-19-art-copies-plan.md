Record, written 2026-12-19.

# Card art copies: plan

Carries out `docs/plans/2026-12-19-art-copies-design.md`. Four PRs from `main`, at 48e69450 or later. Its acceptance
pack is `docs/plans/2026-12-19-art-copies-acceptance/`; each PR's build lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-art-copies-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, with the tail
in the PR. No database, bucket or connector is touched.

**No flag.** Each PR stands whole: PR 1 adds files nothing draws, PR 2 optional fields nothing fills, PR 3 fills them,
PR 4 decodes ahead.

**Release order.** No migration and no setting changes shape.

**The layers.** Tasks 1 and 2 are tools and Divided World's files. Task 3 is engine (`engine/ui/`). Task 4 is Divided
World's, through `InstanceUi.cards`, `InstanceUi.cardBack` and `InstanceUi.packs`. Task 5 is engine.

**The masks.** Nothing is sent. **Ways out.** No state is added. **The world.** No screen changes how it looks.

## Task 1. The make tool and the guard

Model: sonnet
PR: 1, after none

**Files:** `package.json` and `package-lock.json` (`@jsquash/resize` 2.1.1 in `devDependencies`, beside
`@jsquash/webp`); `tools/webp-wasm.mjs` (gains `initResize()`, which compiles `@jsquash/resize`'s own `.wasm` the way
`initWebp` compiles the codec's); a new `tools/art-copies.mjs` (what the tool and the guard share: `COPY_WIDTHS`
`[324, 648]`, the copy's file name `art-<width>.webp`, its size `[width, width * 14 / 9]`, its cap, the record's name
`art-copies.json`, `sha256`, and `rasterFolders(root)`, which lists each instance's raster folders as
`{ instance, folder }` with `folder` relative to the instance's `ui/`: `cards/<key>`, `packs/<key>`, `card-back`, each
only where it holds an `art.webp`); a new `tools/make-art-copies.mjs`; `tools/check-card-art.mjs` (`cardArtFaults` gains
the copy rules below); `tools/test-card-art.mjs` (a poison for each new rule); `tools/check-licenses.mjs` (`ART_FILES`
gains `art-324.webp` and `art-648.webp`, so a folder's `art.json` declares them); `tools/test-licenses.mjs` if it lists
the art files; `specs/card-art.md` ("One file serves all four sizes" becomes the copies' paragraph, and "What
`tools/check-card-art.mjs` holds" gains the rules); `tools/build.mjs` only if the make tool needs a step (it does not: the
copies are committed, and the guard is already a step).

The make tool decodes each `art.webp` with `@jsquash/webp`, resizes with `@jsquash/resize` (`method: 'lanczos3'`,
`premultiply: true`, `linearRGB: true`), and encodes lossy at `quality: 82`, keeping alpha (`alpha_quality: 100`, `exact:
0`). It writes both copies and the record, the record's keys sorted (`canonicalJson` from `tools/haze-assets.mjs`). It
reads no browser and takes `[--root <directory>]` as the guard does, defaulting to the repository.

Boundary: tools/make-art-copies.mjs, tools/check-card-art.mjs, tools/check-licenses.mjs

Spec:

```js
// tools/make-art-copies.mjs
/** Writes art-324.webp and art-648.webp beside every raster art (art.webp) under `root`'s instances
 *  (ui/cards/<key>/, ui/packs/<key>/, ui/card-back/), and each instance's ui/art-copies.json.
 *  Resolves to the repository-relative paths it wrote, sorted. */
export async function makeArtCopies(root: string): Promise<{ readonly written: readonly string[] }>;
// tools/check-card-art.mjs: unchanged signature
export function cardArtFaults(root: string): string[];
// tools/check-licenses.mjs: unchanged signature
export function licenseFaults(files: Record<string, Buffer>): string[];
```

The record, `instances/<name>/ui/art-copies.json`:

```json
{ "cards/front-row": { "324": "<sha256 hex of art-324.webp>", "648": "<sha256 hex of art-648.webp>", "source": "<sha256 hex of art.webp>" } }
```

- `makeArtCopies` over a root holding one instance with a card folder, a pack folder and a card-back folder, each with
  a valid 1080 by 1680 `art.webp` (a test copies the repository's own), writes in each `art-324.webp`, a still WebP 324
  by 504, and `art-648.webp`, a still WebP 648 by 1008, and writes the instance's `ui/art-copies.json` with one entry for
  each folder (keys `cards/<key>`, `packs/<key>`, `card-back`), each holding `source`, `324` and `648` as the SHA-256
  hex of the files. `written` names the six copies and the record.
- After it, `cardArtFaults(root)` is `[]`.
- A card folder whose canvas is `art.svg` gets no copies and no entry, and an instance with no raster art gets no record.
- Run twice over unchanged sources, every file it writes is the same bytes.
- `cardArtFaults` has a line naming the file, for each of these (each over an otherwise clean root that
  `makeArtCopies` made):

  | poison | the line names |
  | --- | --- |
  | `art-324.webp` removed from a card folder | that folder's `art-324.webp` |
  | `art-648.webp` removed from the card-back folder | that folder's `art-648.webp` |
  | `art-324.webp` replaced by a 648 by 1008 WebP (the folder's own `art-648.webp`) | that `art-324.webp`, and its size |
  | `art-324.webp` over 60 KB, or `art-648.webp` over 160 KB | that file, and the cap |
  | `art-324.webp` that is not a WebP | that file |
  | `art-324.webp` beside an `art.svg` (no `art.webp`) | that file |
  | the record removed | the instance's `ui/art-copies.json` |
  | the record not JSON | the record |
  | `art.webp` changed after the copies were made (another card's `art.webp` copied over it) | that `art.webp`, and the words `node tools/make-art-copies.mjs` |
  | a copy's bytes changed (one byte flipped after its header) | that copy |
  | an entry for a folder that holds no `art.webp` | the record, and the folder's key |

- A root with no instance, or with only SVG art, has no fault (`[holds]`).
- `licenseFaults` over a card folder's `art.webp`, `art-324.webp`, `art-648.webp`, `mark.svg` and an `art.json` with
  credit and license has no fault; the same with no `art.json` names both copies.

Acceptance: `tools/art-copies.acceptance.test.ts`

## Task 2. Divided World's copies

Model: inline
PR: 1, after none

**Files:** run `node tools/make-art-copies.mjs`, and commit what it writes: `art-324.webp` and `art-648.webp` in
every folder of `instances/divided-world/ui/cards/`, `instances/divided-world/ui/packs/booster/`,
`instances/divided-world/ui/packs/starter/` and `instances/divided-world/ui/card-back/`, and
`instances/divided-world/ui/art-copies.json`. Tasks 1 and 2 are one PR because the guard fails the repository without the
copies.

Boundary: tools/check-card-art.mjs

Spec:

- `cardArtFaults(<the repository>)` is `[]`.
- `instances/divided-world/ui/art-copies.json` has an entry for every card folder under `ui/cards/` that holds an
  `art.webp`, for `packs/booster`, `packs/starter` and `card-back`, and no other. Two folders hold art that no card's
  `ui.ts` draws (`necro-bump`, `ratio`); they are card folders the guard reads, so they get copies like the rest.

Acceptance: `tools/art-copies-repo.acceptance.test.ts`

## Task 3. The engine draws from the copies

Model: sonnet
PR: 2, after none

**Files:** `engine/ui/cards/types.ts` (`ArtCopy`; `CardArt.canvasSet?`; `PackArtLook.pictureSet?` and `canvasSet?`), a
new `engine/ui/cards/art-sources.ts`, `engine/ui/cards/faces.ts` (`FaceArt` picks `canvasSet`; `BackLook.canvasSet?`;
`backArt` carries it; `faceOf` carries `CardArt.canvasSet` onto `face.art`), `engine/ui/types.ts`
(`InstanceUi.cardBack.canvasSet?`), `engine/ui/cards/Postcard.tsx` (`Postcard` and `PostcardBack` draw `srcSet` and
`sizes` from `artSources`; `Postcard` and `PostcardBack` gain `width?: number`, which sets `--kb-pc-w` and `sizes`;
`PostcardBack` gains `canvasSet?`), `engine/ui/vending/PackArt.tsx` (the picture's `<img>` from `artSources` with
`width`; the canvas background from `artImageSet`; `PackLight` still gets `art.picture`), `engine/ui/trading/names.tsx`
and `engine/ui/cards/Landing.tsx` (pass `width` in place of their `--kb-pc-w` style), and the places that spread
`ui.cardBack` into `PostcardBack` pass `canvasSet` through unchanged (they spread the object, so no change is needed
where they do).

Boundary: engine/ui/cards/art-sources.ts, engine/ui/cards/Postcard.tsx, engine/ui/vending/PackArt.tsx, engine/ui/cards/faces.ts

Spec:

```ts
// engine/ui/cards/types.ts
export interface ArtCopy { readonly src: string; readonly width: number }
// engine/ui/cards/art-sources.ts
/** The width of a raster art's original (specs/card-art.md). */
export const ART_WIDTH = 1080;
/** An <img>'s sources for an art drawn `width` CSS px wide. */
export function artSources(src: string, copies: readonly ArtCopy[] | undefined, width: number): { readonly src: string; readonly srcSet?: string; readonly sizes?: string };
/** A CSS image-set() for an art drawn `width` CSS px wide. */
export function artImageSet(src: string, copies: readonly ArtCopy[] | undefined, width: number): string;
```

With `C = [{ src: 'b6.webp', width: 648 }, { src: 'b3.webp', width: 324 }]`:

| call | result |
| --- | --- |
| `artSources('a.webp', undefined, 150)` | `{ src: 'a.webp' }` (no `srcSet`, no `sizes` key) |
| `artSources('a.webp', [], 150)` | `{ src: 'a.webp' }` |
| `artSources('a.webp', C, 150)` | `{ src: 'a.webp', srcSet: 'b3.webp 324w, b6.webp 648w, a.webp 1080w', sizes: '150px' }` |
| `artSources('a.webp', C, 276)` | the same with `sizes: '276px'` |
| `artImageSet('a.webp', undefined, 150)` | `'url("a.webp")'` |
| `artImageSet('a.webp', C, 150)` | `'image-set(url("b3.webp") 2.16x, url("b6.webp") 4.32x, url("a.webp") 7.2x)'` (each density the copy's width over `width`, at most two decimals, trailing zeros dropped) |

- `Postcard` with `face.art.canvas` `'a.webp'` and `face.art.canvasSet` `C`: its `img.kb-postcard-art` has `srcset`
  `'b3.webp 324w, b6.webp 648w, a.webp 1080w'`, `src` `'a.webp'`, and `sizes` `'150px'` at `size="fan"`, `'104px'` at
  `phone`, `'86px'` at `slot`, `'276px'` at `sheet`. With `width={200}` at `size="slot"`, `sizes` is `'200px'` and the
  element's `--kb-pc-w` is `200px`.
- `Postcard` with no `canvasSet` has no `srcset` and no `sizes` attribute, and `src` `'a.webp'` (`[holds]` for the
  `src`).
- `PostcardBack` with `canvas` `'a.webp'`, `canvasSet` `C` and `size="fan"` draws the same `srcset` and `sizes` `'150px'`.
- `PackArt` with `art.picture` `'p.webp'`, `art.pictureSet` `C` and `width={150}`: its `img.kb-pack-picture` has
  `srcset` `'b3.webp 324w, b6.webp 648w, p.webp 1080w'` and `sizes` `'150px'`. With `art.canvas` `'k.webp'` and
  `art.canvasSet` `C` (no picture), the element's `--kb-pack-canvas` is `artImageSet('k.webp', C, 150)`.
- `faceOf(rules, ui, settings)` for a `ui` whose `art.canvasSet` is `C` gives a face whose `art.canvasSet` is `C`;
  `unknownFace('x', { canvas: 'a.webp', canvasSet: C })` gives `art.canvasSet` `C`.

Acceptance: `engine/ui/cards/art-sources.acceptance.test.tsx`

## Task 4. Divided World gives its copies

Model: haiku
PR: 3, after 1, 2

**Files:** each `instances/divided-world/ui/cards/<key>/ui.ts` (every card folder), `instances/divided-world/ui/index.ts`
(the card back), `instances/divided-world/ui/packs.ts`.

In each card's `ui.ts`, beside the canvas's import, the two copies' imports, named after the canvas's own import
(`frontRowCanvas` gives `frontRowCanvas324` and `frontRowCanvas648`), and in `art` after `canvas`:

```ts
import frontRowCanvas324 from './art-324.webp?url';
import frontRowCanvas648 from './art-648.webp?url';
// ...
  art: { color: '#d24a2c', ink: '#0d0301', canvas: frontRowCanvas, canvasSet: [{ src: frontRowCanvas324, width: 324 }, { src: frontRowCanvas648, width: 648 }], mark: frontRowMark, /* ... */ },
```

The card back gains `canvasSet` the same way from `./card-back/art-324.webp?url` and `art-648.webp?url`; each pack gains
`pictureSet` from its folder's copies.

Boundary: instances/divided-world/ui/index.ts

Spec:

- For every card in the instance's `ui.cards` whose `art.canvas` names an `art.webp`, `art.canvasSet` has exactly two
  copies, widths 324 and 648, whose `src`s name `art-324.webp` and `art-648.webp` in that card's own folder
  (`/cards/<key>/`).
- `ui.cardBack.canvasSet` is the same for `card-back/`.
- Each of `ui.packs.booster.art` and `ui.packs.starter.art` has a `pictureSet` the same for its folder.

Acceptance: `instances/divided-world/ui/art-copies.acceptance.test.tsx`

## Task 5. The Hand decodes ahead

Model: sonnet
PR: 4, after 3

**Files:** `engine/ui/cards/Hand.tsx` (a layout-free effect on `list`: while `open` is false, schedule one idle
callback; in it, `decode()` each `img.kb-postcard-art` and `img.kb-pack-picture` under `list.current` whose
`currentSrc || src` is not in a set the Hand keeps, add it to the set, and let a rejected decode go; schedule again when
`order` or the board changes; cancel on `open` and on unmount), and its comment's paragraph on what the closed Hand does.

Boundary: engine/ui/cards/Hand.tsx

Spec:

- The idle callback is `globalThis.requestIdleCallback(cb, { timeout: 2000 })`, or `setTimeout(cb, 200)` where there is
  none; cancelled by `cancelIdleCallback` or `clearTimeout`.
- `Hand` with `open={false}` and two cards with canvases: no `decode()` before the callback runs; after it, each card's
  `img.kb-postcard-art` has had `decode()` called once.
- A sealed pack with a picture in the hand: its `img.kb-pack-picture` is decoded the same way.
- A third card joins `held` while it stays closed: after the next callback, the new card's image has had `decode()`
  called once and the first two have not been called again.
- `open={true}` from the mount: `decode()` is never called, and no callback is scheduled.
- Unmounted before the callback runs: `decode()` is never called.
- A `decode()` that rejects throws nothing, logs nothing, and the next card is still decoded.

Acceptance: `engine/ui/cards/hand-decode.acceptance.test.tsx`; and by eye: on a phone, with a hand holding every card, the
first open after the page has loaded shows each card's art on the card as it moves, with none landing after it.

## Review focus

- A hidden `<img>`'s `srcset` choice and `decode()` in Safari and Firefox: the copy decoded ahead must be the copy the
  open hand draws.
- How long a browser keeps a picture decoded ahead before it drops it; a hand held closed for long may decode again on
  open, which costs only the copy's decode.
- The decoded memory a full hand holds: about 41 MB at 324, from the idle callback until the page goes.
- `Landing`'s card width and `sizes`: a card landing larger than its fan must pick a larger copy, never a smaller one.
- The copies' bytes and the record churn only when an `art.webp` changes; a rerun over the same art writes the same bytes.
- `PackLight` still decodes the full picture for its tint; whether it should read a copy is not this plan's.
