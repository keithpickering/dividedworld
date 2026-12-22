# Making a card's art for Divided World

Cards here are played in the open, and the art is most of what a card is. This is how to make some. The engine's side of
it, with every number, is `specs/card-art.md`.

## What you make

Each card has a folder, `instances/divided-world/ui/cards/<key>/`, holding the three files you make:

- the card's picture, its canvas: `art.svg` if you draw it as vector art, or `art.webp` if you paint or render it. One
  or the other, never both.
- `mark.svg`, a small square emblem for the card. Always vector.
- `art.json`, who you are and the terms you offer the art under.

An `art.webp` also has two smaller copies beside it, which you don't draw: a tool makes them (below).

Wherever the picture comes from, two things about the card's face decide how it reads:

- **Keep your subject in the upper half.** The card's name sits on a plate that starts a little over half way down at
  the two larger sizes, with the rules under it, so the lower part of the picture is texture behind words. Only at the
  two smallest sizes, where the plate is a strip at the foot, does the whole picture show.
- **Leave the top corners quiet.** The card's flavor and kind sit top left, and its rarity gem top right.

## A vector picture

1. **Download the template**, `engine/ui/cards/card-template.svg`, and open it in an SVG editor (Inkscape works well).
2. **Draw on the art layer.** The guides layer is locked; leave it alone. Everything fills the canvas, which is the
   540 by 840 rectangle inside the frame.
3. **Keep your subject in the focus zone**, the dashed box in the upper part. It is a guide, not a mask: glow, rings
   and splashes may run past it, and a transparent ground is fine. The game draws a dark ground and a soft glow in the
   card's color under your art.
4. **Treat the lower part as texture.** The name and rules sit on plates there (the hatched zone).
5. **Stay inside the keep-clear line**, the dotted line near the edge. No piece of your drawing crosses it.
6. **Export `art.svg`** with the viewBox `0 0 540 840`, as plain SVG. Delete the guides layer first. The template is
   the whole 600 by 900 card, so export only the canvas rectangle (its top left is at 30, 30), shifted so your file's
   coordinates start at 0, 0.

## A painted or rendered picture

1. **Make it 1080 by 1680 pixels**, exactly: twice the canvas, which is sharp at the largest card on any screen. The
   template's guides are the same shapes at twice the size.
2. **Fill the whole rectangle.** A raster picture covers the game's dark ground, so it has no transparent parts to rely
   on, and the card's rounded corners trim it.
3. **Save it as `art.webp`**, a still image, at most 400 KB. Quality 90 is what the cards here use, and a picture of
   this size comes to 90 to 160 KB at it.
4. **Make its smaller copies**, from the repository's folder, after adding or changing any `art.webp`:

   ```
   node tools/make-art-copies.mjs
   ```

   It writes `art-324.webp` and `art-648.webp` beside the picture and updates
   `instances/divided-world/ui/art-copies.json`. Commit all of them with the picture; never edit a copy by hand.
   A new card's `ui.ts` lists both copies in `canvasSet`, beside `canvas`, as every card's here does.

## The cards' own pictures are 3D scenes

The cards here are rendered in Blender, in the manner of 1990s trading-card art, and each card's folder holds the
scene its picture came from: `scene.py`, a Python script that builds the scene from nothing and renders it. `rig.py`,
beside the folders, is what the scenes share. To make a card's picture again, from its folder:

```
python3 -m venv .venv
.venv/bin/pip install bpy==5.3.0 scipy fonttools brotli
cd instances/divided-world/ui/cards/whoops
../../../../../.venv/bin/python scene.py art.webp
```

That is Blender's Python module, with no Blender install and no GPU; the full Blender build runs a scene too
(`blender -b -P scene.py -- art.webp`). A render takes three to eight minutes on four CPU cores. For a quick look
while changing a scene, `ART_SCALE=1 ART_SAMPLES=40` makes a half-size draft in under a minute: give a draft another
name, such as `draft.png`, since the guard refuses an `art.webp` of any other size, and do not commit it. Each scene's
other settings (a seed, a camera) are environment variables read at its top. Whoops! is the one scene that needs
`scipy`. Pop Steal's sign and Console Slog's key and characters take their lettering from
`instances/divided-world/ui/fonts/`, as the pack's scene does, so they need `fonttools brotli`. Heat Magnet's fire is a fluid simulation, which fails inside the Python module, so that one scene needs the
full Blender build. Blender also writes a 24 MB file, `waveletNoiseTile.bin`, into the folder it is run from when it
simulates that fire; the repository ignores it, and it can be deleted.

To change a scene by hand, save it as a Blender file and open that: `ART_RENDER=0 ART_BLEND=whoops.blend` builds the
scene, renders nothing and writes the file, with the camera, lights and render settings the picture shipped at. A
scene pasted into Blender's Scripting tab does not run, since it finds `rig.py` from its own path and takes the
picture's name from the command line. The repository ignores `.blend` files, and a change made by hand is not in the
scene: to keep it, write it back into `scene.py`, or, where the change cannot be written as rig calls, commit the
Blender file in place of the script.

Hot Box is the one card whose scene is a Blender file. Its picture was changed by hand past what the rig builds (the
eyes remodeled, the camera moved, the smoke rearranged), so its folder holds `scene.blend`, saved with the settings the
picture shipped at, and no `scene.py`; the repository's ignore rule makes an exception for that one file. To make its
picture again, from its folder:

```
blender -b scene.blend --python-expr "import bpy; bpy.ops.render.render(write_still=True)"
```

That writes `art.webp` beside the file, the output path saved in it. To change the scene, open `scene.blend`, save it,
render again, make its smaller copies (`node tools/make-art-copies.mjs`) and commit all of them.

Each scene's defaults are the settings its shipped picture was rendered at (the samples, Whoops!'s mesh, Heat Magnet's
simulation), so a scene run as above makes its picture again as it shipped.

**The art file is what ships; the scene is how to make it again.** Nothing in the build renders a scene or compares it
with its picture, because a render needs Blender and minutes of CPU, and two renders of one scene are not the same
bytes. So a change to a scene is finished only when the picture is rendered again, its smaller copies are made
(`node tools/make-art-copies.mjs`) and all are committed together.

The scenes began as one day's exploration, recorded with its drafts in `docs/research/2026-11-11-card-renders/`.

## The card back

Every card has the same back, and it is the instance's: `instances/divided-world/ui/card-back/` holds `art.webp` and
`art.json`. The picture is a canvas like a card's, held to the same rules, and the back has no mark of its own. Here it
comes from a scene, the coin as a raised medallion in smoke lit in the back's colors. From that folder:

```
python scene.py art.webp
```

A pack's hit pull has the same back as every other card.

The small tile of a face-down card on a post is not this picture: it keeps the stylesheet's smoke, in the same colors.

## A pack's picture

A pack has a folder of its own, `instances/divided-world/ui/packs/booster/`, with `art.webp`, `relief.webp`, `mark.svg`,
`art.json` and the scene both pictures come from. The picture is the whole pack, 1080 by 1680 on a transparent ground,
lit evenly: its outline is the pack's edge, and the engine prints only the count on it. The relief is the same scene at
540 by 840, colored by which way each bit of film faces, and the engine draws the pack's moving highlight from it. The
scene takes the name's face from `instances/divided-world/ui/fonts/` and unpacks it to a TTF Blender can read, which is
what `fonttools brotli` in the install line are for. From that folder:

```
python scene.py art.webp
PASS=relief python scene.py relief.webp
```

The engine prints the count from 74% to 82% of the picture's height, so the scene keeps that band quiet: no pleat, no
ray's edge and no lettering there.

**Render the relief again whenever the picture is.** Nothing compares the two files, and a relief from another run of
the scene puts the highlight where the film is not.

## The mark and the manifest

- **Draw `mark.svg`**, a square silhouette that still reads at 18 pixels wide. A full-art picture shrunk that small
  turns to mud, so the mark is its own drawing, and it is required.
- **Write `art.json`**:

  ```json
  { "credit": "Your name", "license": "The terms you offer the art under" }
  ```

  Both must be filled in. The credit is shown on the card sheet's foot line as "Art · Your name". Use your own name or
  handle, and describe the art, never a character.

Then **open a pull request** with the files in the card's folder, and `art-copies.json` if the picture is an
`art.webp`. Each card in the game already has a folder, so new art for it replaces its picture. The owner approves art
in review.

The cards' own pictures, their marks, the card back and the Booster pack's art are under CC0 1.0 Universal
(https://creativecommons.org/publicdomain/zero/1.0/): anyone may use them for any purpose, with or without credit. Each
`art.json` says so, and that stays so. The `scene.py` scripts they came from are CC0 too, and the "Scene scripts for
the card art" row of `instances/divided-world/licenses.json` lists each one. A script it does not list, such as
SoVeryHappy's, is not CC0, and neither is `rig.py` or Hot Box's `scene.blend`. A new card's `scene.py` goes in that
row, or in `NOT_GRANTED` in `instances/divided-world/ui/credits.test.tsx` with the reason it stays out. New art offered
without other terms comes under the instance's dual offer (AGPL-3.0-or-later or CC BY 4.0, see
`instances/divided-world/LICENSE.md`), and its `art.json` names the terms either way. The license page says every
card's art is CC0, so art on other terms also needs that credit's words changed (`fromArt` in
`instances/divided-world/ui/credits.ts`) and a credit of its own, and `credits.test.tsx` beside it, which holds every
card to those words, changed with them.

## What the guard refuses

Check your folder before you open the pull request:

```
node tools/check-card-art.mjs
```

It refuses a folder with no picture, or with both `art.svg` and `art.webp`; a missing `mark.svg` or `art.json`; an
`art.svg` whose viewBox is not exactly `0 0 540 840`; an `art.webp` that is not a WebP image, is not exactly 1080 by
1680, is animated, or is over 400 KB; a `mark.svg` that is not square; an `art.json` that is not JSON or lacks a credit
or license; an SVG over its size cap (200 KB for the picture, 20 KB for the mark, 2 KB for the manifest); and anything
in an SVG that runs or fetches: scripts, `foreignObject`, `<image>`, `on...` attributes, `@import`, a `<!DOCTYPE>`,
`xml:base`, animation that rewrites a link, a character reference such as `&#106;` inside an attribute, and any link
or `url(...)` that points outside the file. It reads comments and titles too, so `<script` in a comment is refused as
well. Some editors write a `<!DOCTYPE>` line at the top of an export; delete it.

For an `art.webp` it also refuses a missing `art-324.webp` or `art-648.webp`, or one of the wrong size or over its cap
(60 KB and 160 KB), and copies the record does not match, which is what a picture changed without them looks like. It
refuses copies left in a folder with no `art.webp`. Run `node tools/make-art-copies.mjs` again to put these right.

It reads only those files. Anything else in a card's folder, such as a `scene.py`, is yours.

This README and `rig.py` are files, not card folders, so the guard does not read them. It also passes over a folder
whose name could not be a card's key, such as a `__pycache__`.
