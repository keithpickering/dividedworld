Record, written 2026-12-16.

# Sprite trophies: design

A design session with the owner. It began when the owner sent four pixel sprites (`dw-sprite-trophies.psd`) and
wrote: "although post effects and gear benefit from the 3D look, trophies/badges are classic forum features, and an
opportunity to lean into a classic sprite look, as we've done with the collectible coin on the fan site theme." The
session drew the sprites into the real postbit and trophy case at 200% and 300%. The owner chose 200%. Its plan is
`docs/plans/2026-12-16-sprite-trophies-plan.md`. It follows the trophy sections of
`docs/plans/2026-11-04-cosmetics-design.md`, which called for "small 2003-style badge images, in the board's world";
those stay as written, and where this design differs, this design holds.

## 0. Where it starts

- **The instance's art.** `instances/divided-world/ui/cosmetics.ts` (`trophiesUi`) gives each of the seven trophy
  kinds one URL. The season's three are 3D renders of the owner's cup (`ui/trophies/season-*.webp`, made by
  `ui/trophies/season/render.py` from `model.blend`). The other four are vector placeholders (`ui/trophies/*.svg`).
- **The interface.** `InstanceUi.trophies` (`engine/ui/types.ts`) is `Record<string, { art: string }>`: a URL alone.
- **Drawing.** `TrophyBadge` (`engine/ui/postbit/Trophy.tsx`) draws one `img.kb-trophy`, shared by the postbit and the
  profile's trophy case. The postbit fits it into 1.6em (24px at normal text; `postbit.css`), and a held belt beside
  the name into 1.3em. The case fits it into 30px (`profile.css`). Neither is a whole multiple of a 16px sprite, so a
  sprite drawn there would scale unevenly.
- **Admins' trophies.** The Trophies admin page (`engine/ui/admin/Trophies.tsx`) shrinks a chosen picture to 48px on
  its longest side and encodes a lossy WebP (`trophy-art.ts`); the trophy-art function (`supabase/functions/trophy-art/
  core.ts`) checks it and stores it in the `trophies` bucket; `make_trophy` records its key in `trophy_kinds.art`.
- **Text size.** A player can set the forum's text to 100, 125, 150 or 200% (`engine/ui/appearance.ts`,
  `data-kb-text-size` on the root). Today's em-sized trophies grow with it.

## 1. The sprites, and how the engine learns of one

**Decided** (the owner chose the recommendation). Each `InstanceUi.trophies` entry may name itself a sprite and give
its size in the picture's own pixels: `{ art, sprite?: { width, height } }`, each a whole number from 1 to 16. An entry
without `sprite` is drawn smooth, as today. The instance's UI test checks each sprite's numbers against the file.

Divided World's season places and the Boss's Pet become the owner's sprites, lossless PNGs cut from the PSD: the gold,
silver and bronze cups at 14 by 16, the mug at 16 by 14. Employee of the Month, Met the Boss's Demand and the Hardcore
Belt keep their placeholders until the owner's sprites for them exist (section 6).

Weighed:
- One switch for the whole instance. Simpler, but the placeholders and every admin's trophy would be drawn pixelated
  too.
- The instance's CSS alone, a 32px box with crisp pixels. No interface change, but the 14px-tall mug would be drawn
  at 2.29 times its size, and its pixels would come out uneven.

## 2. Drawing a sprite

**Decided.**
- **Whole multiples only.** A sprite is drawn at a scale that is a whole number, with `image-rendering: pixelated`,
  at its exact width and height (the `img`'s own `width` and `height` attributes are its size in its own pixels, so
  the page lays out before the picture arrives).
- **The scale follows the text size** (the owner chose the recommendation). 2× at 100% and 125% text, 3× at 150%, 4×
  at 200%. The pixels stay even, and the badges keep pace with the text a player asked for. Weighed: always 2×
  (badges look small beside 200% text); scaling freely with the text (2.5× at 125% draws uneven pixels).
- **One box for every badge** (the owner chose the recommendation). Every trophy in a row sits in a box 16 sprite
  pixels tall at the row's scale (32px at normal text), bottom-aligned. Smooth art (the placeholders, and any admin's
  trophy that is not a sprite) is fitted inside that box as today's is fitted inside its em; a belt may be up to two
  boxes wide. The postbit's shelf and the profile's trophy case use the same box. Weighed: keeping today's em sizes for
  smooth art, which leaves a row of a 32px cup beside 24px badges.
- **The belt beside the name** sits one step smaller than the shelf (1× at 100% and 125% text, 2× at 150%, 3× at
  200%), so it sits with the name as it does today.
- **The Trophies admin page** previews a sprite at 2×, beside the smooth art it previews now.

The postbit, the trophy case and the admin page are every place `ui.trophies` or a trophy's `art` is drawn; no
announcement, alert or log draws a trophy's picture.

## 3. An admin's sprite

**Decided** (the owner chose the recommendation). An admin can make a sprite trophy. A picture whose longest side is
16 pixels or less is kept pixel for pixel: no shrinking, no smoothing, encoded as a lossless WebP. A larger picture is
handled as today (48px at most, lossy). The kind records its picture's size, and a kind whose picture is 16 or less on
both sides is drawn as a sprite. Weighed: only the instance's own trophies could be sprites, which leaves an admin's
trophies never matching the look.

How the size travels:
- The browser encodes a sprite with the WebAssembly encoder's lossless mode (`@jsquash/webp`, `lossless: 1`) on every
  browser, since a canvas's own WebP encoder is lossy or missing (Safari).
- The trophy-art function already reads the WebP's size; it answers it beside the key: `{ key, width, height }`.
- `make_trophy` takes the size with the key and stores it in two new columns, `trophy_kinds.art_width` and
  `art_height`, both null or both set, each 1 to 48. The admin's client gives `make_trophy` the numbers the function
  answered. An admin is trusted with their own trophy's picture, as they are with its key today, and a wrong number
  only misdraws that trophy.
- Every read that carries a trophy's `art` carries `sprite`: `{ width, height }` when both are 16 or less, else null.
  An admin's trophy made before this change has no size and stays smooth.
- The export carries the columns, as it carries every column of `trophy_kinds`.

## 4. What goes

**Decided** (the owner chose the recommendation). The 3D cup's renders (`ui/trophies/season-*.webp`), its model
(`ui/trophies/season/model.blend`), its script (`render.py`), their entry in `licenses.json` and the `.gitignore`
exception for the model all go. Git's history keeps them.

## 5. The rules

- **The layers.** The engine draws a sprite from the size it is given and never knows a trophy's key. Divided World's
  sprites, and which of its kinds are sprites, come in through `InstanceUi.trophies`.
- **The masks.** A trophy's picture and its size are public, as a trophy on a postbit is. Nothing is computed from a
  private fact.
- **Ways out.** No state is added that a player, a character or a post can be put in.
- **Accessibility.** A badge still carries its name as its `alt` and `title`. A sprite's scale follows the player's
  text size.
- **Portable.** The columns are plain SQL; the export round-trips them.

## 6. Open

- **The rest of the owner's sprites.** Employee of the Month, Met the Boss's Demand and the Hardcore Belt stay
  placeholders until the owner draws them. A belt's sprite would be about twice as wide as tall (up to 32 by 16), which
  the box already allows; adding each is a change to `ui/trophies/` and `cosmetics.ts` alone.
- **Browser zoom.** At a browser zoom or a screen whose pixel ratio is not a whole number (125%), a 2× sprite falls on
  uneven device pixels. CSS cannot see that ratio in a way worth designing around; the owner was not asked.
