Record, written 2026-12-16.

# Sprite trophies: plan

Carries out `docs/plans/2026-12-16-sprite-trophies-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-16-sprite-trophies-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-16-sprite-trophies-acceptance`). The owner's four sprites are in
`docs/plans/2026-12-16-sprite-trophies-art/`, cut losslessly from `dw-sprite-trophies.psd`: `season-champion.png`,
`season-runner-up.png` and `season-third.png` (14 by 16) and `bosss-pet.png` (16 by 14). Task 4 moves them.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the code it changes: `node --experimental-strip-types --test <file>` for node tests, `npx vitest run <file>`
for the screens, and `node tools/test-sql.mjs` for Task 1's SQL. Run `npm run typecheck` and `npm run build` once
after the last task, and put the tail of each in the PR. The migration is tested against Postgres on localhost. No
deployed database, bucket or connector is touched, and applying the migration to an instance stays the owner's
go-ahead.

**Release order.** It is one release. A release applies migrations, then deploys functions, then writes the seed
(`docs/plans/2026-11-27-release-order-design.md`).
- Task 1's columns are nullable and `make_trophy`'s two new arguments default to null, so the client and the
  trophy-art function of the release before still make a trophy; it is smooth, as every trophy is today.
- Until the new trophy-art function deploys, it answers no size; the new client reads none and passes null, so a
  trophy made in that window is smooth. No settings row and no seed change shape.

**The layers.** Tasks 1 to 3 are engine code (`supabase/`, `engine/`, `web/`). Task 4 is Divided World's content
(`instances/divided-world/`). The engine draws a sprite from a size it is given and never reads a trophy's key.

**The masks.** A trophy's picture and its size are public, as a trophy on a postbit is. Nothing is computed from who
owns a character, a class, or who reacted.

**Ways out.** No state is added that a player, a character or a post can be put in.

## Task 1. A trophy's picture records its size, and every read of a trophy says whether it is a sprite

Model: sonnet

**Files:**
- A new `supabase/migrations/0492_sprite_trophies.sql`. The pack carries a stub of it (a 6-argument `make_trophy`
  that ignores the size), which the build replaces by the same name. If main has gained an 0492 by the time of the
  build, renumber it and its test above main's newest, by an amendment.
- `supabase/tests/0005-default-deny.sql` names `make_trophy`'s new signature in place of the old.
- The builder's SQL case beside `supabase/tests/0167-trophies.sql`, and the export fixture in
  `supabase/tests/e2e/0003-export.ts`: its made kind (`'exp-trophy.webp'`) gains `art_width` 16 and `art_height` 14,
  so the round trip carries the columns. `tools/instance-files.mjs` is unchanged: it copies the file by `art`.

The migration's header names each part, as the copied migrations do:
1. `trophy_kinds` gains `art_width smallint` and `art_height smallint`, with one check: both null, or both set with
   `art` set and each between 1 and 48.
2. `make_trophy`, copied whole from `0206_trophies.sql`, dropped and made again as
   `make_trophy(trophy_name text, said text default null, art_key text default null, is_belt boolean default false,
   art_width integer default null, art_height integer default null)`, with the grants the copied one has. Before the
   insert, in this order, each with `hint = 'kayfabb.refusal', errcode = '22023'`:
   - exactly one of the two given: `a picture's size is its width and its height`;
   - both given and `art_key` null: `a picture's size comes with its picture`;
   - either outside 1 to 48: `a trophy's picture is 1 to 48 pixels a side`.
   The insert writes both.
3. `trophy_item`, copied whole from its newest definition (`0466_screen_helpers_keep_plans.sql`, with its settings).
   Its object gains `'sprite', case when k.art_width <= 16 and k.art_height <= 16 then jsonb_build_object('width',
   k.art_width, 'height', k.art_height) end`, so a kind with no size, or a size past 16 on either side, has
   `sprite: null`. `trophy_shelf` and `trophies_of` read `trophy_item`, so the postbit and the case carry it unchanged.
4. `admin_awards`, copied whole from its newest definition (`0367_cursor_bounds.sql`). Each award's object and each
   kind's object gains the same `'sprite'` expression.

Boundary: supabase/migrations/0492_sprite_trophies.sql

Spec: one SQL file, one case, through `make_trophy`, `admin_awards` and `trophies_of` as an admin (the `tests.*`
fixtures, `tests.become`, as `supabase/tests/0171-admin-awards.sql` uses them). Storage is installed in the test
database and `make_trophy` refuses a key with no stored file, so the case first inserts a `storage.objects` row in the
`trophies` bucket for each key it uses (`a.webp` to `i.webp`).

| call | expected |
| --- | --- |
| `make_trophy('Pixel Cup', null, 'a.webp', false, 16, 14)` | succeeds; `admin_awards(null, 50) -> 'kinds'` holds that kind with `sprite` `{"width": 16, "height": 14}` |
| an admin awards that kind to a character (`award_trophy`); `trophies_of` that character | its item has `sprite` `{"width": 16, "height": 14}`, and `admin_awards`' award object has the same |
| `make_trophy('Square', null, 'h.webp', false, 16, 16)` | succeeds; its `sprite` is `{"width": 16, "height": 16}` |
| `make_trophy('Tall', null, 'i.webp', false, 16, 17)` | succeeds; its `sprite` is JSON null |
| `make_trophy('Big', null, 'b.webp', false, 48, 20)` | succeeds; its `sprite` is JSON null |
| `make_trophy('Wide', null, 'c.webp', false, 17, 16)` | succeeds; its `sprite` is JSON null |
| `make_trophy('Old', null, 'd.webp', false)` | succeeds; its `sprite` is JSON null |
| `make_trophy('None', null, null, false)` `[holds]` | succeeds |
| `make_trophy('Half', null, 'e.webp', false, 16, null)` | refused: `a picture's size is its width and its height` |
| `make_trophy('Bare', null, null, false, 16, 16)` | refused: `a picture's size comes with its picture` |
| `make_trophy('Zero', null, 'f.webp', false, 0, 16)` | refused: `a trophy's picture is 1 to 48 pixels a side` |
| `make_trophy('Huge', null, 'g.webp', false, 16, 49)` | refused: `a trophy's picture is 1 to 48 pixels a side` |
| an instance kind (its `art` null) awarded and read through `trophies_of` | its item's `sprite` is JSON null |

Acceptance: `supabase/tests/0492-sprite-trophies.acceptance.sql`

## Task 2. An admin's small picture is kept pixel for pixel, and the trophy-art function answers its size

Model: sonnet

**Files:**
- `engine/ui/profile-edit/crops.ts`: `PictureIo` gains `encodeLossless(picture: Picture): Promise<Blob>`, the picture
  at its own size, pixel for pixel, as a lossless WebP.
- `engine/ui/profile-edit/picture.ts` (`browserIo`): `encodeLossless` draws the picture on a canvas of its own size
  with `imageSmoothingEnabled = false` and encodes it with the WebAssembly encoder.
- `engine/ui/profile-edit/wasm-webp.ts`: `encodeWebpWasm` takes `{ quality } | { lossless: true }`; lossless passes
  `lossless: 1, exact: 1` to `@jsquash/webp`.
- `engine/ui/admin/trophy-art.ts`: `trophyArt(io, file)` answers `{ blob, width, height }`. A picture 16 or less on
  its longest side goes through `io.encodeLossless` once, and the result is checked as the lossy path's is
  (`stripColorProfile`, `webpProblem`, `webpSize` equal to the picture's, at most `TROPHY_ART.bytes`). A larger one is
  today's path, unchanged.
- `supabase/functions/trophy-art/core.ts`: a 200's body is `{ key, width, height }`, the size `readWebp` read.
- The tests beside each: `trophy-art.test.tsx`, `core.test.ts`, `wasm-webp.test.tsx`. Every other `PictureIo` a test
  builds gains `encodeLossless`.

Boundary: engine/ui/admin/trophy-art.ts, engine/ui/profile-edit/crops.ts, engine/ui/profile-edit/webp.ts, supabase/functions/trophy-art/core.ts, supabase/functions/_shared/rpc.ts, supabase/functions/_shared/storage.ts

Spec:

`trophyArt(io, file)`, with `io` a `PictureIo` the test builds whose `loadFile` answers a picture of the given size
(a `release` it counts), whose `encode(picture, cut, out, quality)` and `encodeLossless(picture)` record their calls
and answer a well-formed WebP (VP8L for lossless, VP8 for lossy) of the size asked, with no color profile. `trophyArt`
answers `{ blob, width, height }`: `blob` the WebP to send, `width` and `height` its size.
`encodeLossless` is a required member of `PictureIo`.

| picture | expected |
| --- | --- |
| 16 by 14 | `encodeLossless` called once, `encode` never; answers `{ width: 16, height: 14 }` and a blob of the lossless bytes |
| 1 by 1 | `encodeLossless` called once; `{ width: 1, height: 1 }` |
| 17 by 16 | `encode` called (not `encodeLossless`) with `out` 17 by 16; `{ width: 17, height: 16 }` |
| 96 by 48 `[holds]` (the size of today's result) | `encode` called with `out` 48 by 24 |
| 96 by 48 | answers `{ width: 48, height: 24 }` |
| 16 by 16, `encodeLossless` answering a WebP of more than 16 KB (a RIFF file is an even length: 16 KB + 2 bytes) | rejects with a `CropError` whose message is `The picture is too large (16 KB at most), so nothing was sent. Choose a smaller picture.` |
| 16 by 16, `encodeLossless` answering a 15 by 16 WebP | rejects: `The picture came out a different size than asked, so nothing was sent.` |
| 96 by 48 `[holds]` | `release` is called once |
| 16 by 16, `encodeLossless` answering a 15 by 16 WebP | `release` is called once, and the call rejects |

`runTrophyArt(dbs, storage, { file }, name)`, as `supabase/functions/trophy-art/core.test.ts` builds its world, with
an admin caller:

| file | expected |
| --- | --- |
| a 48 by 48 WebP `[holds]` (status and key) | status 200 |
| a 48 by 48 WebP | body `{ key: <name>, width: 48, height: 48 }` |
| a 16 by 14 lossless WebP | body `{ key: <name>, width: 16, height: 14 }` |
| a 49 by 10 WebP `[holds]` | status 400, `the file is at most 48 by 48` |

Acceptance: `engine/ui/admin/trophy-art-sprite.acceptance.test.tsx`, `supabase/functions/trophy-art/sprite.acceptance.test.ts`

## Task 3. The screens draw a sprite at a whole scale, in one box with every badge

Model: sonnet

**Files:**
- `engine/ui/types.ts`: `InstanceUi.trophies` is `Record<string, { art: string; sprite?: TrophySprite }>`, with
  `TrophySprite = { readonly width: number; readonly height: number }` exported from `engine/ui/data/api.ts` and a doc
  comment: a sprite's size in its own pixels, each a whole number from 1 to 16, drawn at a whole scale.
- `engine/ui/data/api.ts`: `ShownTrophy`, `AdminAward` and `AdminKind` gain `readonly sprite: TrophySprite | null`.
  `makeTrophy`'s `art` becomes `{ readonly file: Blob; readonly width: number; readonly height: number } | null`.
- `web/src/data/supabase.ts`: the three readers map `sprite` (an object with two numbers, else null).
  `makeTrophy` sends `art.file` to trophy-art and passes the `width` and `height` it answers (null for either when the
  answer has no number) to `make_trophy` as `art_width` and `art_height`. The size the client was given is never
  sent: the function's reading is the one stored.
- `engine/ui/data/fake.ts`: a made kind keeps the size it was given; `kindOf` and every reader the fake builds a
  `ShownTrophy`, an `AdminAward` or an `AdminKind` in give `sprite` by Task 1's rule (both 16 or less, else null; an
  instance kind null).
- `engine/ui/postbit/Trophy.tsx` (`TrophyBadge`): the sprite is the trophy's own `sprite` when it has its own `art`,
  else its UI entry's `sprite`. A sprite is an `img` with the classes `kb-trophy kb-trophy-sprite` (and
  `kb-trophy-belt` for a belt), `width` and `height` attributes of its own size, and the style properties
  `--kb-sprite-w` and `--kb-sprite-h` set to the same numbers. A badge that is not a sprite is drawn as today.
- `engine/ui/postbit/postbit.css`, `engine/ui/profile/profile.css`, and the root's scale in `engine/ui/base.css`
  beside the rules `data-kb-text-size` already drives:
  - `--kb-trophy-scale` is 2 on the root, 3 at `data-kb-text-size="150"`, 4 at `"200"`.
  - A sprite is `image-rendering: pixelated`, `width: calc(var(--kb-sprite-w) * var(--kb-trophy-scale) * 1px)`,
    `height` likewise, `max-width: none`.
  - The box: in the postbit's shelf and the case, a badge that is not a sprite is `height: calc(16px *
    var(--kb-trophy-scale))`, `max-width` the same (twice it for a belt), `object-fit: contain`. Every badge is
    bottom-aligned (`align-items: flex-end` on the shelf; `vertical-align: bottom` in the case's cell).
  - The belt beside the name (`.kb-postbit-belts`) uses `--kb-trophy-scale` less one, so 1× at normal text.
  - The case's badge column (`td.kb-trophy-badge`, 72px, 48px on a phone) is checked to hold a 4× sprite (64px) and a
    4× belt box: it widens to fit where it does not.
- `engine/ui/admin/Trophies.tsx` and `trophies.css`: `browserArt` answers `trophyArt`'s `{ blob, width, height }` and
  passes it to `makeTrophy` as `{ file: blob, width, height }`. The recent awards' picture, for a sprite, has `width`
  and `height` attributes of twice its size and `max-width: none` (2×, pixelated as the page already draws it).
- `engine/ui/test-world.tsx`: `WorldOptions` gains `trophies?: InstanceUi['trophies']`, which replaces the test UI's
  trophies (as `bars` and the other options do).
- The stories: `Postbit.board.stories.tsx` and `TrophyCase.board.stories.tsx` gain one sprite trophy each from a
  neutral test picture under `engine/ui/` (a 14 by 16 PNG the builder draws; the engine names no instance's art).
- The tests beside each.

Boundary: engine/ui/postbit/Trophy.tsx, engine/ui/test-world.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/types.ts

Spec: each case renders `<TrophyBadge trophy={t} />` with `renderIn(buildWorld(), element, options)`. `t` is
`{ trophy, name, art, belt, sprite }`. `S` is `{ spr: { art: 'spr.png', sprite: { width: 14, height: 16 } }, flat:
{ art: 'flat.svg' } }`.

| `t` | options | expected |
| --- | --- | --- |
| `{ trophy: 'spr', name: 'Sprite Cup', art: null, belt: false, sprite: null }` | `{ trophies: S }` | one `img`, alt and title `Sprite Cup`, `src` ending `spr.png`, classes `kb-trophy` and `kb-trophy-sprite`, attributes `width` `14` and `height` `16`, style properties `--kb-sprite-w` `14` and `--kb-sprite-h` `16` |
| `{ trophy: 'flat', name: 'Flat', art: null, belt: false, sprite: null }` `[holds]` | `{ trophies: S }` | `img` with class `kb-trophy`, not `kb-trophy-sprite`; no `width` attribute |
| `{ trophy: 'p1', name: 'P1', art: null, belt: false, sprite: null }` `[holds]` | none | `img` alt `P1`, `src` ending `p1.svg`, class `kb-trophy` |
| `{ trophy: 'made-1', name: 'Made', art: 'https://t.test/a.webp', belt: false, sprite: { width: 16, height: 14 } }` | none | `src` `https://t.test/a.webp`; class `kb-trophy-sprite`; `width` `16`, `height` `14` |
| `{ trophy: 'spr', name: 'Own', art: 'https://t.test/b.webp', belt: false, sprite: null }` `[holds]` | `{ trophies: S }` | `src` `https://t.test/b.webp`; not `kb-trophy-sprite` (a trophy's own art never takes its key's sprite) |
| `{ trophy: 'spr', name: 'Belt', art: null, belt: true, sprite: null }` | `{ trophies: S }` | classes `kb-trophy`, `kb-trophy-belt` and `kb-trophy-sprite` |
| `{ trophy: 'none', name: 'No Art', art: null, belt: false, sprite: null }` `[holds]` | none | no `img`; a `span` with class `kb-trophy` and text `No Art` |

`WorldOptions.trophies` is applied by `renderIn` in the pack's stub (it is test harness, not behavior), so the rows
above are red for the sprite and not for a missing picture.

The fake, signed in as an admin (`fake.seed.account('root', { admin: true })`, a seeded character, and
`fake.signInAs(root)`, as `engine/ui/admin/Trophies.test.tsx` does). `makeTrophy`'s new `art` shape is changed in
`api.ts` and `web/src/data/supabase.ts` together by the build; the test casts the call until then:

| call | expected |
| --- | --- |
| `makeTrophy('Pixel', null, { file: new Blob(['x']), width: 16, height: 14 }, false)`, then `adminAwards(null)` | that kind's `sprite` is `{ width: 16, height: 14 }` |
| the same with `width: 20, height: 20` | its `sprite` is `null` |
| `makeTrophy('Plain', null, null, false)` | its `sprite` is `null` |
| awarding the 16 by 14 kind to a character (`awardTrophy`), then reading that character's trophies (`trophies(character)`) | the item's `sprite` is `{ width: 16, height: 14 }` |

Acceptance: `engine/ui/postbit/trophy-sprite.acceptance.test.tsx`

Acceptance: by eye: the board stories `boards-01-postbit-gear--gear-and-trophies` and
`boards-03-trophy-case--trophy-case` at text size 100, 150 and 200 (the builder's screenshots in the PR, deviceScaleFactor
2): each sprite's pixels are even squares, every badge in a row stands on one floor, the belt beside the name is one
step smaller than the shelf, and the case's badge column holds the largest.

## Task 4. Divided World's season places and the Boss's Pet are the owner's sprites, and the 3D cup goes

Model: haiku

**Files:**
- `git mv` the four PNGs from `docs/plans/2026-12-16-sprite-trophies-art/` to `instances/divided-world/ui/trophies/`,
  keeping their names, and remove the emptied folder.
- `instances/divided-world/ui/cosmetics.ts`: the four imports become `./trophies/<key>.png?url`, and `trophiesUi`
  gives each `sprite`: the three season places `{ width: 14, height: 16 }`, `bosss-pet` `{ width: 16, height: 14 }`.
  The other three are unchanged. The header comment says the season's places and the Boss's Pet are the owner's
  sprites, drawn at a whole scale, and the other three placeholders.
- Delete `instances/divided-world/ui/trophies/season-champion.webp`, `season-runner-up.webp`, `season-third.webp`, and
  the folder `ui/trophies/season/` (`model.blend`, `render.py`).
- `.gitignore`: remove `!instances/divided-world/ui/trophies/season/model.blend`.
- `instances/divided-world/licenses.json`: the entry for the three `.webp` files becomes one for the four `.png` files:
  `"work": "Trophy badges: the season's gold, silver and bronze cups and the Boss's Pet mug"`, `"note": "The owner's
  pixel sprites, cut losslessly from their dw-sprite-trophies.psd."`, maker and terms as the entry had them. The
  placeholders' entry loses `bosss-pet.svg`, and `ui/trophies/bosss-pet.svg` is deleted.
- `instances/divided-world/trophies.ts`: its header comment says the same as `cosmetics.ts`'s.
- `instances/divided-world/ui/index.test.tsx`: beside the check that every kind has a badge, a check that every
  `sprite` is two whole numbers from 1 to 16 and equals the size in its PNG's header.
- Any current document that names `render.py` or the season `.webp` files is brought up to date; a record is left as
  written (`npm run build`'s reference check lists them).

Boundary: instances/divided-world/ui/cosmetics.ts

Spec: `trophiesUi`, imported from `instances/divided-world/ui/cosmetics.ts` in vitest. A PNG's size is read from its
file's IHDR (bytes 16 to 23, big-endian width then height).

| case | expected |
| --- | --- |
| `trophiesUi['season-champion']`, `['season-runner-up']`, `['season-third']` | each has `sprite` `{ width: 14, height: 16 }` and an `art` URL whose path ends `<key>.png` (before any query) |
| `trophiesUi['bosss-pet']` | `sprite` `{ width: 16, height: 14 }`; `art` ends `bosss-pet.png` |
| `employee-of-the-month`, `met-the-bosss-demand`, `hardcore-belt` `[holds]` | no `sprite` |
| each of the four PNGs in `instances/divided-world/ui/trophies/` | its IHDR size equals its entry's `sprite` |
| `instances/divided-world/ui/trophies/season-champion.webp` and `instances/divided-world/ui/trophies/season/` | do not exist |

Acceptance: `instances/divided-world/ui/sprite-trophies.acceptance.test.tsx`

## Review focus

- An admin's trophy made before the migration has no size and stays smooth; check nothing reads a null size as 0 and
  draws a 0-pixel sprite.
- `make_trophy`'s size is the admin's client's word, passed from the function's answer; check the live client passes
  the function's numbers and never the browser's own.
- The release window: the old trophy-art function answers no size, so a trophy made between the migration and the
  functions' deploy is smooth; check the client reads a missing size as null and not as a refusal.
- At text size 200 a 4× sprite is 64px; check the postbit's 258px author column and the case's badge column on a
  320px phone still hold a shelf of three trophies and a belt without overflow.
- `trophy_item` and `admin_awards` are copied whole from their newest definitions; check nothing newer than those
  definitions on main is lost.
