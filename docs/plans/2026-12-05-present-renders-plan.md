Record, written 2026-12-05.

# Present For You, pre-rendered: plan

The design is `docs/plans/2026-12-05-present-renders-design.md`; read it whole first. Section numbers below are its.
The proofs, the owner's model (`present.blend`) and two prototype scripts are in
`docs/research/2026-12-05-present-renders/`, with a README saying what each settled.

Every task is Divided World's. The engine gains nothing (section 5): the box's configuration rides in
`CardPlay.config` and `ConfigFormProps.config`/`onChange`, which exist. Paths below are under
`instances/divided-world/` unless they start with `tools/`, `docs/`, `e2e/` or `engine/`.

Task 2 renders the art, and its frames go to the owner for approval before Tasks 4, 6 and 8 build on their numbers.
Task 9 waits on the owner's sound files and nothing else waits on it.

## Task 1: the palette, and the box's configuration

Model: haiku

Files: `cards/present-wrapping.ts` (new), `cards/present-wrapping.test.ts` (new), `cards/present-for-you.ts`,
`cards/present-for-you.test.ts`.

Design section 2.

1. Tests first, in `present-wrapping.test.ts` (node's `assert`, as `present-for-you.test.ts` is):
   - `PAPERS` and `RIBBONS` are each ten entries, keys unique, each key lowercase letters only, each `hex` matching
     `/^#[0-9a-f]{6}$/`;
   - `DEFAULT_WRAP` is `{ paper: 'cherry', ribbon: 'gold' }`, and both keys are in their lists.

   Then, in `present-for-you.test.ts`:
   - `validateConfig({})` is `ok({ paper: 'cherry', ribbon: 'gold' })`;
   - `validateConfig({ paper: 'forest' })` is `ok({ paper: 'forest', ribbon: 'gold' })`;
   - `validateConfig({ ribbon: 'sky' })` is `ok({ paper: 'cherry', ribbon: 'sky' })`;
   - `validateConfig({ paper: 'forest', ribbon: 'sky' })` is ok with both;
   - `validateConfig({ paper: 'plaid' })` is not ok, and its `why` is `'no paper "plaid" in the wrapping'`;
   - `validateConfig({ ribbon: 7 })` is not ok, with `'no ribbon "7" in the wrapping'`;
   - `validateConfig(null)` and `validateConfig('x')` are ok with the defaults (nothing named, nothing to refuse);
   - an extra property (`{ paper: 'forest', ribbon: 'sky', bow: 'big' }`) is dropped: ok with paper and ribbon only.

   Run them: they fail.
2. `cards/present-wrapping.ts`, exactly these lists, in this order (the swatches' order):

   ```ts
   /**
    * Present For You's wrapping (docs/plans/2026-12-05-present-renders-design.md, section 2): the papers and ribbons a giver picks from, each a key the box's
    * configuration stores, a name the form says, and the color the page tints the rendered box with. Pure, read by the card's rules and its screens. The giver
    * chooses; nothing here is computed from what the box holds.
    */
   export interface Wrap { readonly key: string; readonly name: string; readonly hex: string }
   export const PAPERS: readonly Wrap[] = Object.freeze([
     { key: 'cherry', name: 'Cherry', hex: '#c8202a' },
     { key: 'forest', name: 'Forest', hex: '#1f8a3c' },
     { key: 'royal', name: 'Royal', hex: '#1f3fd6' },
     { key: 'grape', name: 'Grape', hex: '#6a2fb8' },
     { key: 'bubblegum', name: 'Bubblegum', hex: '#ff6fae' },
     { key: 'marigold', name: 'Marigold', hex: '#e3a920' },
     { key: 'teal', name: 'Teal', hex: '#1aa3a3' },
     { key: 'tangerine', name: 'Tangerine', hex: '#f07a1a' },
     { key: 'midnight', name: 'Midnight', hex: '#24242c' },
     { key: 'snow', name: 'Snow', hex: '#f2efe8' },
   ]);
   export const RIBBONS: readonly Wrap[] = Object.freeze([
     { key: 'gold', name: 'Gold', hex: '#ffd23f' },
     { key: 'red', name: 'Red', hex: '#d01818' },
     { key: 'white', name: 'White', hex: '#f4f1e8' },
     { key: 'silver', name: 'Silver', hex: '#b8bcc4' },
     { key: 'sky', name: 'Sky', hex: '#2fb8d8' },
     { key: 'violet', name: 'Violet', hex: '#7a1fa8' },
     { key: 'green', name: 'Green', hex: '#2fa84a' },
     { key: 'pink', name: 'Pink', hex: '#ff5fa0' },
     { key: 'blue', name: 'Blue', hex: '#2050e0' },
     { key: 'black', name: 'Black', hex: '#18181c' },
   ]);
   export interface Wrapping { readonly paper: string; readonly ribbon: string }
   /** What a box played with no wrapping (one played before the wrapping existed, or a caller that sends `{}`) is drawn in. */
   export const DEFAULT_WRAP: Wrapping = Object.freeze({ paper: 'cherry', ribbon: 'gold' });
   export const paperOf = (key: string): Wrap => PAPERS.find((p) => p.key === key) ?? PAPERS.find((p) => p.key === DEFAULT_WRAP.paper)!;
   export const ribbonOf = (key: string): Wrap => RIBBONS.find((r) => r.key === key) ?? RIBBONS.find((r) => r.key === DEFAULT_WRAP.ribbon)!;
   ```
3. In `present-for-you.ts`, the rules become `CardRules<Wrapping>`, and `validateConfig` reads an object's `paper` and
   `ribbon`. Each that is absent (`undefined`) takes the default. Each that is present must be the key of an entry in
   its list (compared with `String(value)`), or the verdict is the refusal above. Anything else in the object is
   dropped. Rewrite the header's sentence "The box is configured with nothing" as follows: "The box is configured with
   its wrapping alone (`present-wrapping.ts`): a paper and a ribbon the giver picks, which say nothing of what is
   inside and change no price."
4. `npm run typecheck` and the two test files pass. Search the repository's tests for a present played with config `{}`
   (`grep -rn "present-for-you" --include=*.test.* e2e engine instances supabase`): each still passes, because `{}`
   completes to the defaults. Note any that pins `config: {}` on the stored play, and update its expectation to the
   defaults.

## Task 2: the render script and the art

Model: sonnet

Files: `docs/research/2026-12-05-present-renders/present.py` (new), the README beside it,
`ui/present-for-you/model.blend` (copied from `docs/research/2026-12-05-present-renders/present.blend`),
`ui/present-for-you/art/` (new: the sheets and `manifest.json`), `ui/present-for-you/art/licenses.json` (new),
`ui/present-for-you/art.test.ts` (new), `.gitignore` (an exception, `!instances/divided-world/ui/present-for-you/model.blend`, beside the gear's: `*.blend` is ignored).

Design sections 1 and 2, and the research README's "What the proofs settled", which this task follows point for point.
Start from `prototype/render_layers.py` and `prototype/composite.py`. They are proofs; `present.py` is the pipeline.

1. Set up: `python3 -m venv` in the scratchpad, `pip install bpy pillow` (Blender 5.3; numpy comes with bpy). Run every
   script with `python -I`.
2. `present.py -- <model.blend> <out-dir> [--samples 64] [--size 192] [--only <sheet>]` opens the model and:
   - **cuts the ribbon** at z = 0.35, as the prototype does. The lid group is `Cube.004`, the two ribbon tops, `Circle`,
     `Circle.002`, `Plane` and `Plane.001`, under an empty at the seam. Call `view_layer.update()` after making each
     empty.
   - **adds the inside.** A cardboard material (`#b88a5a`, roughness 0.8) is mixed in by the Geometry node's
     `Backfacing` output on the paper's material. The shading layers keep it fixed, never white (below).
   - **sets the scene:**
     - Cycles on the CPU, denoising on, film transparent;
     - the Standard view transform with no look, 16-bit PNG;
     - a world of 50% gray (linear 0.214) at strength 1;
     - the point light at 1.6 times its energy;
     - the camera in its own direction, orthographic, aimed at the box's middle, its scale fitting the box with
       headroom for the hop.
   - **renders four sheets, each as three layers.** The layer rules are the README's, with one addition: the cardboard
     inside is drawn at its own color in the paper layer (it is never tinted, so the paper layer stores it as an exact
     color the page passes through; see Task 3), and black in the ribbon layer.
     - `rest`: 1 frame, the box closed.
     - `shake`: a loop of 6 frames, a squash, a stretch and a sideways wobble of a few degrees. It is not the
       prototype's hop: the lid stays seated, and the loop's last frame leads back into its first.
     - `open`: 5 frames, the lid gone and the body squashing down from the pop and recovering.
     - `lid`: a loop of 12 frames, the lid group alone, turning a full 360 degrees about a tilted axis (say 30 degrees
       off its own vertical, so the bow and the inside both show), centered on its middle.
   - **writes the frames** as one horizontal sheet per sheet and layer, converted to WebP (lossless, alpha). The files are
     `art/<sheet>-paper.webp`, `art/<sheet>-ribbon.webp` and `art/<sheet>-shine.webp`.
   - **writes `art/manifest.json`:**
     - `{ frame: { w, h }, exposure: 2, sheets: { rest: { frames: 1 }, shake: { frames: 6, fps: 24 }, open: { frames: 5, fps: 24 }, lid: { frames: 12, fps: 24, frame: { w, h } } }`;
     - `lidFrom`: the lid's middle in the rest frame's pixels, where the page launches it;
     - `mouth`: the box's open top in the open frames' pixels, where the fizzle and the puff's spout sit;
     - `cardboard`: the inside's color as it renders, in sRGB hex.
3. **The self-check.** `present.py --check` renders `rest` and `open` frame 0 in Forest paper and Gold ribbon directly,
   composites the layers with the same arithmetic as Task 3's, and prints the mean and 99th-percentile difference over
   opaque pixels. It exits 1 above a mean of 6/255. Drive it red once by compositing with exposure 1 instead of 2, which
   must fail. Record both runs in the README.
4. **Show the owner before going on.** Make `art/preview.png` (not committed): each sheet's frames in three pairs, on a
   light and a dark board. Send it to the owner with the self-check's numbers. Adjust the frames to their word, then
   commit.
5. `art/licenses.json` declares every file in `art/` and `model.blend` as the owner's, CC0 1.0, maker "Divided World"
   (`tools/check-licenses.mjs`'s rows). `art.test.ts` reads `manifest.json` and, through `tools/art-files.mjs`'s header
   reader, checks each sheet:
   - its width is frames times frame width, and its height the frame height;
   - it has alpha and is not animated;
   - all of them together are at most 400 KB.

   Drive it red once with a manifest that claims 7 shake frames.
6. The README gains a "The pipeline" section: how to run `present.py`, how long it takes, and what `--check` holds.

## Task 3: the tint

Model: sonnet

Files: `ui/present-for-you/tint.ts` (new), `tint.test.ts` (new), `ui/present-for-you/sheets.ts` (new),
`sheets.test.ts` (new), `tools/check-effect-canvas.mjs` (its `CANVASES` list).

Design section 2, "Tinting".

1. Tests first, `tint.test.ts`: `tintPixels(paper, ribbon, shine, colors, exposure)` takes three RGBA `Uint8ClampedArray`s of
   one size and returns a fourth.
   - A pixel opaque in the paper layer at sRGB 128 gray, clear in the ribbon and black in the shine, with paper color
     `#ff0000` and exposure 2, gives the sRGB of `min(1, lin(1) x 2 x lin(128/255))` in red and 0 in green and blue,
     opaque.
   - A pixel opaque in both paper and ribbon takes the ribbon's tint alone.
   - At half ribbon alpha it is the premultiplied mix, written out as straight alpha.
   - A shine pixel adds its linear value.
   - A clear pixel in every layer stays clear.
   - The cardboard pixel (the paper layer at exactly the manifest's `cardboard`, flagged by a fourth input, `inside`,
     the pixel's paper-layer value when it is the cardboard) passes through untinted.

   Pin each case to numbers worked out in the test, not taken from the code.
   If marking the inside by an exact color proves fragile on the frames Task 2 rendered, render a fourth layer, `inside`
   (the cardboard alone, opaque where it shows), and say so in the README. Never guess the inside from a color near
   cardboard.
2. `tint.ts` is pure: the sRGB-to-linear table (256 entries), the arithmetic, and no DOM.
3. Tests first, `sheets.test.ts`, with a fake loader:
   - `tintedSheet(sheet, wrapping)` answers a URL;
   - the same pair and sheet asked twice loads and tints once;
   - two pairs tint twice;
   - the cache holds at most 24 entries and drops the least recently asked, revoking its object URL;
   - a load that fails answers `null`, so the caller draws the fallback, and is not cached;
   - asking `rest` never loads `shake`, `open` or `lid`.
4. `sheets.ts` loads the three layer images (`?url` imports from `art/`), draws each once to a scratch canvas to read its
   pixels, calls `tintPixels`, puts the result on the canvas and keeps it as a blob's object URL. It makes exactly one
   canvas, reused. Add it to `CANVASES` in `tools/check-effect-canvas.mjs`: `count: 1`, why "tints Present For You's
   rendered sheets into a sprite once per color pair: a scratch canvas the size of one sheet (at most 12 frames of
   192 x 240), never a post's". Run `node tools/check-effect-canvas.mjs` and its test.

## Task 4: the box at rest

Model: sonnet

Files: `ui/present-for-you/Box.tsx` (new), `Box.test.tsx` (new), `ui/present-for-you/Effect.tsx`, `present.css`,
`Effect.test.tsx`.

Design sections 1 and 3.

1. Tests first, `Box.test.tsx`:
   - `<Box wrapping={…} state="rest" />` draws one element with `aria-hidden`, 6rem wide, whose background is the
     tinted rest sheet once `tintedSheet` answers;
   - before it answers, and when it answers `null`, it draws the old SVG box, its body and lid filled in the paper
     color and its ribbon, knot and bow in the ribbon color, so a box is never blank;
   - `state="shake"` steps the shake sheet's frames at its fps and loops;
   - `state="open"` steps the open frames once, stops on the last, and calls `onOpened`;
   - with reduced motion, `shake` and `open` draw the rest frame and call `onOpened` at once.
2. `Box.tsx` takes `wrapping: Wrapping`, `state: 'rest' | 'shake' | 'open'` and `onOpened?`. It steps frames with the
   page's clock as the other effects do (read how `steel-chair/Effect.tsx` runs its frame loop and do the same). It
   draws a sprite by `background-position`, never a canvas.
3. `Effect.tsx`: the inline SVG `Box` goes, and the effect draws `<Box wrapping={wrappingOf(play.config)} …/>`, where
   `wrappingOf` is `presentForYou.validateConfig(config)`'s value, or `DEFAULT_WRAP` when refused. A moment, `still`
   and every reader who does not act draw `state="rest"`. In `Effect.test.tsx`, today's box tests keep passing with
   the new element. Add one: a box played with `{ paper: 'grape', ribbon: 'sky' }` asks for those colors.

## Task 5: the wrapping row in the form

Model: sonnet

Files: `ui/present-for-you/ConfigForm.tsx`, `ConfigForm.test.tsx`, `present.css`.

Design section 2, "The form", and `docs/research/2026-12-05-present-renders/04-wrap-form-mock.png`. The form is the
glass. Its look is the play form's label type and `.kb-choice-option`'s chosen look, as the tiles take it.

1. Tests first, in `ConfigForm.test.tsx`:
   - the form shows a "Wrapping" heading after the detail row, two radio groups named "Paper" and "Ribbon" with ten
     radios each, labeled by the palette's names, and a preview;
   - with `config` undefined, the form calls `onChange` once on mount with a paper and a ribbon from the palette,
     chosen by an injected random (default `Math.random`; the test passes one returning 0 and expects
     `{ paper: 'cherry', ribbon: 'gold' }`);
   - choosing Grape calls `onChange({ paper: 'grape', ribbon: <as before> })`, and the label beside "Paper" reads
     "Grape";
   - with a `config` already given, nothing is sent on mount and its choices are checked;
   - the arrow keys move within a group (native radios), and Tab leaves the group from the checked radio;
   - the gift's own choice (`wrap.onGift`) is unchanged by any of it.
2. Build it: the row is a two-column grid, the preview (`<Box state="rest">`, 120 px wide) and the two groups, each a
   `fieldset` with a `legend` ("Paper", "Ribbon") and the chosen name beside it, and five swatches to a row, 44 px
   square. A swatch is a native radio hidden from sight but not from the keyboard, over a tile filled with its color,
   with the tiles' focus ring and chosen look.
3. On a phone (`[data-kb-layout='phone']`) the preview sits above the groups.

## Task 6: the lid's flight

Model: sonnet

Files: `ui/present-for-you/lid.ts` (new), `lid.test.ts` (new), `ui/present-for-you/Lid.tsx` (new), `Lid.test.tsx`
(new), `present.css`.

Design section 3, step 3. Read `steel-chair/lid.ts` and how `steel-chair/Effect.tsx` flies its can lid
(`.dw-chair-lid` on the chairs' layer) first. This is the same machine with another rule.

1. Tests first, `lid.test.ts`, for `presentLidArcOf(rand, from, box)` and `presentLidAt(arc, t)`:
   - the launch is within `LID_SPREAD_DEG` (12) of straight up, its side drawn from `rand`;
   - its speed is fast enough that the lid's peak is at least `GONE_PX` (80) above the content area's top from where it
     starts, for any start in the box, so it always leaves through the top (unlike the can's, which never does);
   - the spin's rate is drawn from `rand`, between 1.5 and 3 turns a second, either way;
   - the same `rand` gives the same arc;
   - `presentLidAt` is done once `GONE_PX` past the top or a side, or at `LID_SECONDS` (1.2), fading over its last
     fifth;
   - gravity is `steel-chair/body.ts`'s `GRAVITY`.
2. `lid.ts` is pure, as the can's is. The generator is `rng(seedOfIds([play, 'present-lid']))`, from the same helpers
   the can's lid uses.
3. `Lid.tsx` draws the tinted `lid` sheet's frame for the spin's phase at the arc's place, on a layer as the can's lid
   is: `pointer-events: none`, over the post, free to leave the content area. It removes itself when done. Its tests
   check that it is placed from `manifest.lidFrom`, that it is gone after `LID_SECONDS`, and that it never mounts under
   reduced motion.

## Task 7: a shorter puff

Model: inline

Files: `ui/steel-chair/puff.ts`, `puff.test.ts`, `ui/steel-chair/Puff.tsx`.

Design section 3, step 4 (salty).

1. Tests first: `puffAlpha(ms, 3000)` is `PUFF.full` through the hold and 0 at `billowMs + holdMs + 3000`, and
   `puffDone(ms, 3000)` turns true there; with no second argument both are as today.
2. `puffAlpha` and `puffDone` take `fadeMs = PUFF.fadeMs`. `PuffProps` gains `fadeMs?: number`, passed through, with
   its comment naming Present For You's 3 s. Steel Chair passes nothing and is unchanged.

## Task 8: the unwrap

Model: sonnet

Files: `ui/present-for-you/Effect.tsx`, `Effect.test.tsx`, `ui/present-for-you/burst.ts` (new), `burst.test.ts` (new),
`ui/present-for-you/memory.ts`, `present.css`.

Design section 3, all of it. Read `Effect.tsx`'s `open` and `finish` and `memory.ts`'s `Entry` first. Today's
`unwrapping` flag is the shake, and `UNWRAP_MS` goes.

1. Tests first, `burst.test.ts`, for `burstOf(did, inside, cards)`:
   - each returns one of `'confetti' | 'smoke' | 'both' | 'fizzle' | 'none'`;
   - `returned` is `fizzle`, whatever is inside;
   - a gear is `confetti`;
   - a card is read by `inside.became ?? inside.card` in `cards`, and is `confetti` when sweet, `smoke` when salty and
     `both` when pepperoni;
   - a card the instance no longer lists, and an `inside` of `null`, are `none`. A pop with no burst is honest; a
     guess is not.
2. Tests first, in `Effect.test.tsx`, with the api faked as today:
   - pressing Open shows `state="shake"` until the answer;
   - a refusal returns the box to `rest` and shows the refusal line, with focus back on Open;
   - an answer that never came is read back as today, and a read-back that finds the open Act goes on as an answer
     would, with the `inside` the Act names;
   - an opened box goes to `open`, mounts one `Lid` from the box's id, and on the box's `onOpened` fades the box and
     raises the gift's `Reveal` from where the box stood;
   - the burst follows `burstOf`:
     - `confetti` calls `throwConfetti` with `confettiPieces(seedOf(box), …, [paper hex, ribbon hex, TUNING.confetti.gold, TUNING.confetti.white])`;
     - `smoke` mounts a `Puff` with its spout at the box's `mouth` and `fadeMs` 3000;
     - `both` does both;
     - `fizzle` adds the fizzle's element;
   - under reduced motion, an open shows no shake, mounts no `Lid`, `Puff` or confetti, and goes straight to the gift
     and the outcome line;
   - a reader who does not act, a moment and `still` never shake;
   - the memory's entries survive the remount the gift's landing causes, as today's test of a half-played unwrap does,
     with the shake, the open and the lid in flight.
3. Build it. The fizzle is CSS: a few gray puffs of `present.css` rising from the box's mouth and fading in 600 ms,
   `pointer-events: none`, with none under reduced motion. The puff in forced colors draws nothing, as Steel Chair's.
   Update `Effect.tsx`'s header: what the box is now, the shake held for the answer, the lid leaving the content area
   and why (design section 3, "Where it fills"), the bursts, and that nothing is computed from what the box holds
   before the answer names it.

## Task 9: the sounds

Model: sonnet

Files: `ui/sounds/` (the owner's files), `ui/sounds/sounds.json`, `ui/sounds.ts`, `ui/present-for-you/Effect.tsx`,
`Effect.test.tsx`.

Design section 4. **This task waits on the owner's files.** Ask for them at the start of the build session, with this
list, and build the others meanwhile.

| File | Plays | Caption |
| --- | --- | --- |
| `present-rattle-loop.mp3` (new, from the owner) | looped while the box shakes, stopped on the answer | "Box rattling" |
| `present-pop.mp3` (new, from the owner) | once, as the lid leaves (a ribbon snapping, a lid popping off) | "Box pops open" |
| `present-fizzle.mp3` (new, from the owner) | once, with the fizzle of a gift that came back | "Box fizzles" |
| `its-curtains-tada.mp3` (reused) | once, with the confetti; replaced only if the owner sends `present-tada.mp3` | It's Curtains' caption, as it is |
| `steel-chair-extinguisher-hiss.mp3` (reused) | once, with the puff | Steel Chair's caption, as it is |

1. Each new file gets its `sounds.json` row (source, license, maker as the owner says) with `lufs` and `peak` from
   `tools/measure-sounds.mjs`, and a `slot('present-for-you.<name>', …)` in `sounds.ts` in the Pepperoni ink
   (`var(--kb-pepperoni)`). `node tools/check-sounds.mjs` passes.
2. Tests first, with `useSound` faked as `its-curtains/Curtain.test.tsx` fakes it: the rattle loops from Open to the
   answer and stops on a refusal too; the pop plays once on an open; the ta-da with confetti; the hiss with smoke; the
   fizzle with a fizzle; nothing under reduced motion beyond what the game's sound settings already decide.

## Task 10: where it is seen

Model: sonnet

Files: `ui/present-for-you/Present.board.stories.tsx` (new), `ui/EffectBudget.board.stories.tsx`,
`e2e/season-two-cards.spec.ts`.

1. Stories: a box at rest in four wrappings, on a light and a dark board; the shake; an open of each burst (sweet,
   salty, pepperoni, a gear, a gift that came back); the same post in a spun thread's ORIGIN box; reduced motion.
2. The salty open puts a puff on the page's ladder. Add `'present-for-you'` to `BUDGET` with its story, so
   `e2e/effect-tiles.spec.ts` measures it (`tools/check-effect-canvas.mjs`, guard 3, asks for it only of a file that
   imports the layer directly, but the puff is on the layer all the same).
3. `e2e/season-two-cards.spec.ts`:
   - `present-box` checks the box is drawn in the wrapping it was played with;
   - `present-open` checks the shake shows while the open is held (route the request and release it), and the outcome
     after;
   - a new key, `present-wrap`, picks Grape and Sky in the form and finds them on the played box.

   Each new assertion is driven red once by its poison key, as the spec's others are.

## Review focus

- Boxes played before this change have `config: {}`. Do they draw in the default wrapping everywhere (thread, ORIGIN
  box, moment, History, the gift log), and does nothing that reads a present's config choke on the new keys?
- Is the shake held exactly as long as the request, and can a lost answer, a remount from the gift's landing, a second
  Open press or a sign-out mid-shake leave a box shaking, or shaking under no request?
- Is anything in the unwrap computed before the answer names what was inside, and is the burst a function of `did` and
  `inside` only?
- The tint cache at a busy instance's scale: a thread of many boxes in many pairs, a page left open for hours, and
  object URLs revoked when dropped.
- The lid and the confetti leave the content area. Do they stay `pointer-events: none` over every control they cross,
  and is the puff's 3 s fade the only change Steel Chair's puff sees?
- The tint against its direct render: Task 2's `--check` numbers, and the cardboard inside, which is never tinted.
