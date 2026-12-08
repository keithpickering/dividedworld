Record, written 2026-12-06.

# Kick Me, rendered: plan

The design is `docs/plans/2026-12-06-kick-me-renders-design.md`; read it whole first. Section numbers below are its.
The proofs, the chosen font and two prototype scripts are in `docs/research/2026-12-06-kick-me-renders/`, with a
README saying what each settled. The present's build is the model for the art pipeline:
`docs/plans/2026-12-05-present-renders-plan.md`, `docs/research/2026-12-05-present-renders/present.py` and
`instances/divided-world/ui/present-for-you/` (`tint.ts`, `sheets.ts`, `Box.tsx`).

Tasks 1 and 2 are the engine's (section 6), and everything else is Divided World's. Paths below are under
`instances/divided-world/` unless they start with `engine/`, `supabase/`, `tools/`, `docs/` or `e2e/`.

Task 3 renders the art. Its frames go to the owner for approval before Tasks 5 to 7 build on their numbers. Task 8
waits on the owner's sound files and nothing else waits on it.

## Task 1: a play records the post's counts

Model: sonnet

Files:
- `supabase/migrations/0481_play_tally.sql` (new; take the next free number if 0481 is taken);
- `supabase/tests/0481-play-tally.sql` (new);
- `engine/ui/data/fake.ts`, `engine/ui/data/fake.test.tsx`;
- `engine/ui/cards/types.ts`, `engine/ui/cards/plays.ts` and its test.

Design section 1.

1. Tests first.
   - In the SQL test, following `supabase/tests/0397-refund-outcome.sql`'s shape:
     - a post with reactions of two kinds, then a play on it: the play's payload `tally` equals
       `{kind: count}` from `reaction_tallies` for the post at that moment;
     - more reactions afterwards leave the play's `tally` as it was;
     - a post with no reactions gives `tally` `{}`;
     - a play on a board, thread or author reach carries no `tally`;
     - a post under a live `totals` veil (`post_veils_live`, 0358) gives a play with no `tally` key.
   - In `fake.test.tsx`, the same five cases through the fake's `playCard`.
   - In the plays test:
     - `playOf` copies a payload `tally` that is an object of non-negative integers into `CardPlay.tallyAt`;
     - it drops a `tally` that is not such an object;
     - it gives no `tallyAt` when the payload has none.

   Run them: they fail on assertions.
2. The migration: `create or replace function public.place_cast(...)`, copied whole from 0463 with one more piece in
   the payload chain:

   ```sql
   || case when reach = 'post' and not exists (select 1 from post_veils_live v where v.post = on_post and v.veil = 'totals')
           then jsonb_build_object('tally', coalesce((select jsonb_object_agg(t.kind, t.count) from reaction_tallies t where t.act = on_post), '{}'::jsonb))
           else '{}'::jsonb end
   ```

   Its header names this design. Grants and owner are as 0463 left them. Check the function's signature is unchanged,
   so `play_card` and every caller still bind.
3. The fake writes the same `tally`, under the same rule, from its own tallies and veils.
4. `CardPlay` gains `readonly tallyAt?: Readonly<Record<string, number>>`, documented as the post's public reaction
   counts when the play landed, absent where they were withheld or the play is not on a post. `playOf` reads it
   under a type guard, as it reads `drawn`.
5. Run the SQL suite against localhost Postgres, the fake's tests, the plays test and both typechecks. The schema
   change is recorded only as this migration. No deployed database is touched.

## Task 2: an effect is given the post's counts

Model: sonnet

Files:
- `engine/ui/cards/types.ts`, `engine/ui/cards/Effects.tsx` and its test;
- `engine/ui/thread/Post.tsx`, `engine/ui/spin/Origin.tsx`;
- `engine/ui/reactions/Reactions.tsx`;
- a new pure helper beside `blindPlaysOf` in `engine/ui/cards/plays.ts`.

Design sections 1 and 5.

1. Tests first:
   - a helper `totalsWithheld(blind, isAuthor, isCaster)` (or a name that fits `plays.ts`) is true exactly where
     `Reactions.tsx` now computes `hidden`, over a table of cases: no blind play; blind, reader is the author;
     blind, reader cast it; blind, a stranger;
   - in `Effects.test.tsx`:
     - `PostEffects` given a `tallies` store hands its effect `tally` equal to the store's counts for the post;
     - a merge into the store re-renders the effect with the new counts;
     - with a live blind play and a stranger reader it hands `null`, and so it does with no store;
     - `MomentEffects` and History's `VersionEffects` hand `null`.

   Run them: they fail.
2. `EffectProps` gains `readonly tally: Tally | null`: the post's current public reaction counts as this reader's
   Reactions row has them, or null where they are withheld from this reader or this place has none (a moment,
   History, the front door).
3. `PostEffects` takes an optional `tallies?: Tallies`, and its bound effect reads `useTally(tallies, post.id)` when
   it has one. `Post.tsx` and `Origin.tsx` pass the thread's store. `Reactions.tsx` uses the new helper for `hidden`,
   so the two cannot drift.
4. Every effect that spreads or builds `EffectProps` in tests and stories compiles. Where a fixture builds the props,
   add `tally: null`. Run the engine's and the instance's tests and both typechecks.

## Task 3: the render script and the art

Model: sonnet

Files:
- `docs/research/2026-12-06-kick-me-renders/kick-me.py` (new; grows from the prototype `sign.py`);
- the research README;
- `ui/kick-me/art/` (new): sheets, sprites, `manifest.json`, `licenses.json`;
- `ui/kick-me/art.test.ts` (new).

Design sections 2 to 4.

1. The script, run as `python -I kick-me.py -- <out-dir> [--samples 64] [--only <sheet>] [--check]`, in a venv with
   `pip install bpy pillow`. It renders:
   - `rest`: 4 frames, stages 0 to 3, one each;
   - `kick1`, `kick2`: 8 frames at 24 fps each. The crumple field is interpolated from stage k-1 to k, plus a press
     at the middle that peaks at frame 2 and springs back. Frame 2 is the impact, named in the manifest;
   - `kick3`: 14 frames. The same buckle, then the left strip tearing and the sign swinging on its right strip: the
     hang angle goes 0, then past 13 to about 17, back to about 11, settling at 13.

   Each frame has the four layers of the prototype: `shade` (exposure -1), `uv`, `tape` and `shadow`. The geometry
   and lighting are the prototype's (README, "What the proofs settled"), with:
   - tape strips with torn, ragged ends and a gloss, whose outer ends lift a little more each stage;
   - the left strip torn at stage 3, its outer half left on the post;
   - the frame sized to hold every stage's sign, tape and shadow, the same for every sheet.
2. Packing, so the page reads exact values:
   - `uv` is a lossless WebP, opaque. R is u's high 8 bits and G is v's high 8 bits. B is u's low 4 bits times 16
     plus v's low 4 bits: 12 bits each.
   - A pixel the sign does not cover is (0, 0, 0). The rim fill of the prototype is done here, at packing, so every
     pixel with shade coverage has a uv.
   - `shade`, `tape` and `shadow` are lossy WebP with a lossless alpha, as the present's layers are.
   - Each sheet is a horizontal strip of its frames.
3. The flat sheet and the sprites, painted by the script with Pillow:
   - `sheet.webp`, 800 x 360: the cardboard and the lettering in `fonts/GloriaHallelujah.ttf`, as `paint.py`'s
     `base_sheet` draws them, at this size;
   - `soles.webp`: three boot soles that read as boots (a lugged work boot, a sneaker's wavy tread, a cleat's studs),
     each a grayscale mask in a strip, about 270 px long at the sheet's scale;
   - `splotches.webp`: six dirt masks of different shapes, about 90 px;
   - `grain.webp`: a 256 px tiling noise, for a print's uneven pressure.

   All are lossless.
4. `manifest.json` holds:
   - the frame size;
   - each sheet's frames and fps, and the kicks' impact frames;
   - the sign's box in the frame at each stage (its middle on the border line);
   - `below`: how far the lowest stage reaches below the border, as a share of the sign's width;
   - the sheet size;
   - the sprite strips' cell sizes;
   - the exposure (2).
5. `--check` renders rest stage 1 directly with a textured board (the flat sheet as its image texture) and
   composites the layers with the page's arithmetic (as `paint.py`'s `wrap` does, from the packed files). It prints
   the mean difference and exits 1 above 6/255. `--check --exposure 1` is its red run. Record both numbers in the
   README.
6. `licenses.json`: every file, CC0, maker "Divided World". Its note says the lettering is set in Gloria Hallelujah
   by Kimberly Geswein (SIL OFL 1.1), and that the font itself is not shipped.
7. `art.test.ts` checks, with `tools/art-files.mjs` as the present's art test does:
   - each sheet's size matches the manifest;
   - `uv` has no alpha channel;
   - the layers that should have alpha have it;
   - nothing is animated;
   - the folder's total is at most 600 KB.

   Write it first and see it fail on the missing files.
8. **Send the owner the frames** (rest 0 to 3, a strip of each kick, and two seeds painted with `paint.py` on a light
   and a dark board) for approval before Tasks 5 to 7.

## Task 4: the painting, pure

Model: sonnet

Files: `ui/kick-me/paint.ts` (new) and `paint.test.ts`.

Design sections 1 and 2. No DOM, no canvas: arrays in, arrays out.

1. Tests first (node's test runner):
   - `unpackUv` of a packed pixel gives u and v to 1/4096, and (0, 0, 0) gives none.
   - `wrapPixels(sheet, sw, sh, shade, uv, tape, shadow, w, h, exposure)` matches a hand-computed 2 x 2 case: one
     pixel each of sign, tape over sign, shadow only, and nothing. Sampling is bilinear, in linear light; the output
     is straight alpha in sRGB.
   - `printsOf(play, kicks)` gives `kicks` placements. Each has x and y in the sheet, possibly past its edge by up to
     a third of a sole; an angle; a scale between 0.95 and 1.2; a sole index; a grain offset; a drag; a grit count;
     and a mud color from a fixed list. The same play gives the same list, and a longer list keeps the shorter one
     as its start.
   - `splotchesOf(play, n)` is the same for splotches.
   - `boosOf(tally, tallyAt, isBoo)` is the sum over boo kinds of `max(0, now - then)`, capped at `BOO_CAP` (12). It
     is 0 when either count is null or absent.
   - `isBooOf(reactions, localKinds, quadrants)` counts a kind only where its quadrant is single and in `quadrants`.

   Run them: they fail.
2. Implement. The seeds are `rng(seedOfIds([play, 'kick', String(k)]))` and `rng(seedOfIds([play, 'boo',
   String(j)]))`, from `ui/steel-chair/body.ts` and `seed.ts`. Each kick and splotch takes its own generator, so
   adding one moves no other.

## Task 5: the painter

Model: sonnet

Files: `ui/kick-me/sheets.ts` (new) and its test; `tools/check-effect-canvas.mjs` (a `CANVASES` entry).

Design sections 2 and 6. Modeled on `ui/present-for-you/sheets.ts`.

1. Tests first, with injected loaders as the present's sheets test does:
   - `signFrames(play, kicks, boos, sheet)` answers one PNG object URL for the sheet's frames;
   - the same arguments answer the cached URL without painting again;
   - the cache holds at most 24 and never revokes a held entry;
   - `releaseFrames` lets it go;
   - jobs run one at a time on one canvas, and a failed job never wedges the queue;
   - a failed load answers null and is not cached.

   Run them: they fail.
2. Implement:
   - Paint the flat sheet on the canvas:
     - draw `sheet.webp`;
     - for each splotch, then each print in order, draw the sprite rotated and scaled, with `source-over`, in its
       color;
     - modulate a print by `grain` at its offset;
     - draw its drag as a fainter copy offset along the drag;
     - draw its grit as small dots.
   - Read the sheet back with `getImageData`.
   - For each frame, run `wrapPixels` against the frame's layers, written into one strip.
   - For a kick sheet, frames before the impact are wrapped from the sheet without the new print, and the rest with
     it.
   - Canvas `globalCompositeOperation` is not a CSS blend, but keep to `source-over` and alpha so
     `tools/check-effect-blend.mjs` has nothing to read.
3. Add the `CANVASES` entry (count 1, and why it is no post-sized canvas). Run `node tools/check-effect-canvas.mjs`
   and its test.

## Task 6: the sign at rest

Model: sonnet

Files: `ui/kick-me/Effect.tsx`, `kick-me.css`, the effect's tests (new `Effect.test.tsx` if none).

Design sections 1, 3 and 5.

1. Tests first:
   - a fresh sign draws stage 0 with no prints, so its paint call has kicks 0;
   - `handedOut` 2 draws stage 2 with two prints;
   - `boosOf` from `tally` and the play's `tallyAt` sets the splotches, with null `tally` giving 0;
   - the label is unchanged;
   - the fallback (the SVG, pristine: no prints) shows until the painter answers, and stays if it answers null;
   - the area's padding grows by the sign's height times `below` plus half its height, the same at every stage;
   - a moment draws its plays' stage with `tally` null.

   Run them: they fail.
2. `Sign` becomes a sprite slot drawn by `background-position`, as the present's `Box`.
   - The frame is placed so the sign's box from the manifest stands where the drawing's sign stood: its width
     `min(160px, 40%)`, its middle on the border, and the same right offset (`kick-me.css`).
   - The old SVG, without prints, is the fallback.
   - `signHeight` and the padding use `below` (section 5).
   - The prints' crossing-out goes.
   - Repaints from a growing `tally` are throttled to one per 500 ms.
3. Run the instance's tests, both typechecks and the e2e that touches Kick Me, if any.

## Task 7: the kick

Model: sonnet

Files: `ui/kick-me/Effect.tsx`, `kick-me.css`, the effect's tests.

Design section 4.

1. Tests first:
   - a sign mounted at `handedOut` 1 that then gets 2 plays `kick2`'s frames on rAF and ends on rest stage 2;
   - one mounted at 2 plays nothing;
   - a jump from 1 to 3 plays `kick3` only;
   - reduced motion goes straight to the new stage;
   - a moment never plays;
   - the grit puff's pieces are gone by 600 ms and take no pointer;
   - the sound keys `kick-me.thud` (every kick) and `kick-me.rip` (the third) are asked for at the impact frame.

   Run them: they fail.
2. Implement:
   - Hold the previous rest frame until the kick sheet answers. If it answers null, go straight to the new stage.
   - The grit puff is a few absolutely placed spans in the print's mud color, thrown from the impact point (the
     print's center through the frame's uv) and faded over 500 ms, in the layer.

## Task 8: the sounds

Model: haiku

Files:
- `ui/sounds/kick-me-thud.mp3`, `ui/sounds/kick-me-rip.mp3` (the owner's);
- `ui/sounds/sounds.json`, `ui/sounds.ts`, `ui/index.test.tsx`.

Design section 4. The owner supplies both files. Trim them only as the owner says.

1. Tests first: the slot table in `index.test.tsx` gains:
   - `kick-me.thud`, caption "Sign kicked";
   - `kick-me.rip`, caption "Tape tears".

   Both use `var(--kb-pepperoni)`, and the count goes up by two from what it is when this task starts. Run it: it
   fails.
2. Add the rows with `node tools/measure-sounds.mjs` (ElevenLabs as maker if the owner says so, as for the present),
   and the slots in `sounds.ts`.
3. Run `node tools/check-sounds.mjs`, `node tools/test-sounds.mjs` and `node tools/check-licenses.mjs`.

## Task 9: where it is seen

Model: sonnet

Files:
- `ui/kick-me/KickMe.board.stories.tsx` (new, "Boards/28 Kick Me", or the next free number);
- `e2e/` (the spec that holds the season-one card effects, or a new `kick-me.spec.ts`).

1. Stories:
   - stage 0 to 3 at two seeds, on a light and a dark theme;
   - a post with 5 and 20 boos;
   - a kick playing;
   - the sign in a spun thread's ORIGIN box;
   - reduced motion.
2. An e2e on the in-memory fake:
   - tape a sign: the sprite is drawn and its pixels show no print (read the painted frame's pixels, as
     `wrappingDrawn` does for the present);
   - a Salty cast lands: the sign's frame changes and a print is in it;
   - a boo raises the dirt;
   - the post's first line of words is not under the sign at stage 3.

   Poison it with `KB_POISON` the way the present's spec does, and see it fail.

## Review focus

- Every play already in an instance has no `tallyAt`. A sign played before Task 1 must draw no splotches, never
  count every boo on the post.
- A veil that goes up or down while a sign is on screen: does any reader whose counts are withheld see splotches
  grow?
- `place_cast` is copied whole: diff it against 0463 so only the `tally` piece changed.
- The padding grows by more than before for every Kick Me post: check a phone width and a spun thread's ORIGIN
  box for words under the hanging sign.
- The painter's cost when a page has many signs, and a storm of boos on one: the throttle and the cache.
- The seeds: a new kick must not move an earlier print, and two readers of one post must see the same sign.
