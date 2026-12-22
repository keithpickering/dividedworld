Record, written 2026-12-19.

# Scripted gear: plan

Carries out `docs/plans/2026-12-19-scripted-gear-design.md`. Ten PRs from `main`, at 4cfdc48a or later. Its acceptance
pack is `docs/plans/2026-12-19-scripted-gear-acceptance/`; PR 1's build lays its tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-scripted-gear-acceptance --pr 1`). Every other task is judged by
eye, and its PR lays nothing. The prototype the owner chose from is `docs/research/2026-12-19-scripted-gear/`: its
`families.py` shows what a family looks like and what went wrong, and is not code to copy.

Every task goes test first where it has code a test can reach: the builder's own failing test, its red run, then the
code. After the last task of a PR run `npm run typecheck` and `npm run build` once, with the tails in the PR. No
database, bucket or connector is touched.

**Blender.** Every Blender step runs under `bpy==5.3.0` in a venv outside the repository, with `python -I`, as the card
renders do. `instances/divided-world/ui/gear-kit/setup.sh` (Task 2) makes it. Before Task 2 lands, make it by hand:
`apt-get install -y libegl1 libegl-mesa0 libgl1-mesa-dri libgbm1`, then `python3 -m venv <dir>` and
`<dir>/bin/pip install bpy==5.3.0 pillow numpy`. Without Mesa's EGL, headless Eevee stops at "Couldn't open
libEGL.so.1". A five-view render takes about 5 minutes on a session's CPU: render several items at once, in parallel
processes, and preview at 768 px while iterating.

**Release order.** No migration and no setting changes shape. Each PR is one release, in any order its `after` allows.

**The layers.** All Divided World's: `instances/divided-world/ui/gear/` (the rig, the items), the new
`instances/divided-world/ui/gear-kit/` (the library, the builder, the families), `gear.ts` and `licenses.json`. One
guard in `tools/`, reading every instance's gear folders and naming none. The engine is untouched.

**The masks.** Nothing is sent or read from an account.

**Ways out.** No state is added.

**No flag.** PR 1 and PR 2 reach no player. PR 3 replaces art players already see, whole. Each family PR lands complete
items: art, rules, names and lines together.

**Why `gear-kit/` and not `gear/lib/`.** `tools/check-gear-art.mjs` and `ui/cosmetics.ts` read every folder under
`ui/gear/` whose name could be an item's key as an item, so a `lib` or `families` folder there would be read as gear.
The kit sits beside it.

**Python under `-I`.** `python -I` does not put a script's own folder on `sys.path`, so each kit script that imports a
sibling inserts its own folder (`os.path.dirname(os.path.abspath(__file__))`) at the front of `sys.path` first.

## Task 1. The record's guard

Model: sonnet
PR: 1, after none

**Files:**

- `tools/check-gear-builds.mjs` (new): `gearBuildFaults(root)` and the command, in the shape of
  `tools/check-gear-art.mjs`. It imports `KEY` and `rootFaults` from `tools/art-files.mjs`, as that guard does, and a
  folder is an item by the same reading. Its header names this plan and the design's section 6.
- `tools/test-gear-builds.mjs` (new): the builder's own tests over scratch folders in `os.tmpdir()`, through the
  function and through the command's exit code, in `tools/test-gear-art.mjs`'s shape. Its poisons are in the table
  below.
- `tools/build.mjs`: `'node tools/test-gear-builds.mjs'` then `'node tools/check-gear-builds.mjs'` in `STEPS`, just
  after `check-gear-art.mjs`.

Boundary: tools/check-gear-builds.mjs

Spec:

```
gearBuildFaults(root: string): { faults: string[], tweaked: string[] }
node tools/check-gear-builds.mjs [--root <directory>]     (default: the repository)
```

It reads every `<root>/instances/<instance>/ui/gear/<key>/` whose `<key>` matches `KEY` from `tools/art-files.mjs`
(lowercase words joined by hyphens). A plain file directly in `ui/gear/` and a folder whose name is not a key are not
items and are not read. A root with no `instances/` folder, or no `ui/gear/` in any instance, gives no faults and no
tweaked items. Each fault is one sentence that names the item as `instances/<instance>/ui/gear/<key>`. `tweaked` holds
those same names, sorted.

An item folder with neither `spec.json` nor `built.json` is a hand-made item or a color variant: no fault, not
tweaked. Otherwise:

| The item folder holds | Result |
|---|---|
| `built.json` and no `spec.json` | a fault: built.json with no spec.json |
| `spec.json` that is not JSON, is not an object, or is over 4096 bytes | a fault naming spec.json |
| `spec.json` with both `family` and `dress`, or neither | a fault: exactly one of family and dress |
| `family` that is not a non-empty string | a fault |
| `family: "<f>"` with no file `<root>/instances/<instance>/ui/gear-kit/families/<f>.py` | a fault naming the family |
| `dress` that is not a non-empty object whose every value is a non-empty string | a fault |
| `views` that is not a non-empty array of distinct names, each one of `front`, `three-quarter-left`, `three-quarter-right`, `side-left`, `side-right` | a fault naming the bad entry |
| `default` that is not one of `views` | a fault |
| `worn` present and not `"head"` or `"neck"` | a fault |
| no `built.json` beside a good spec | a fault: not built |
| `built.json` that is not JSON or not an object, or whose `spec` or `model` is not 64 lowercase hex digits, or whose `bpy` is not a non-empty string | a fault naming built.json |
| `built.json`'s `spec` is not the sha256 (lowercase hex) of spec.json's text with every CRLF turned to LF | a fault: spec.json changed since it was built (build and render it again) |
| no `model.blend` | a fault: no model |
| `model.blend` whose bytes' sha256 is not `built.json`'s `model` | not a fault: the item is in `tweaked` |
| no `views.json` | a fault: not rendered |
| `views.json` whose `views` keys, as a set, are not `spec.json`'s `views`, or whose `default` is not `spec.json`'s | a fault: the renders disagree with the spec |

Other keys in `spec.json` (`params` among them) and `built.json` are not read. Every rule of an item is checked, not
only the first that fails. An unreadable `spec.json` (not JSON, not an object, or over 4096 bytes, counted in bytes) is
the item's one fault: nothing else of that item is checked or reported. A `worn` key is present whatever its value,
`null` included. A spec with no `default` fails the `default` rule. Hex digits are lowercase only: a hash in uppercase
is a malformed `built.json`. Only the sha256 of the LF form of `spec.json` matches; the hash of its raw CRLF bytes does
not.

Each fault's words, beyond the item's name: built.json with no spec.json says `built.json` and `spec.json`; an
unreadable spec and a changed spec say `spec.json`; a malformed `built.json` says `built.json`; not built says `built`;
no model says `model`; not rendered says `views.json`; a bad family says the family's name; a bad view entry says the
entry.

An item is tweaked only when its `built.json` is readable and well-formed and its `model.blend` exists. A tweaked item
that also has a fault is in both lists.

The command prints each fault exactly as the function returns it and exits 1 when there is any. Otherwise it prints
each tweaked item, one to a line, as a note that says its model was changed by hand since its build and is not a fault,
and exits 0.

Invariants: the result's `faults` is empty exactly when the command exits 0. A tweaked item is never a fault for its
model's hash alone. The function reads only under the `root` it is handed.

Poisons for `tools/test-gear-builds.mjs`, each a scratch item of an otherwise good tree, seen to fail before the check is
written: a spec edited by one byte after its `built.json`; a spec saved with CRLF line endings whose LF form matches
(passes); `built.json` alone; a family named with no family file; `views` naming `back`; a `default` outside `views`;
`worn: "feet"`; a `views.json` with one view fewer than the spec; a model changed by one byte (tweaked, passes); a
folder `__pycache__` (ignored).

Acceptance: `tools/gear-builds.acceptance.test.ts`

## Task 2. The kit, the mannequin, placement and its guard, the builder, and the rig's changes

Model: sonnet
PR: 2, after none

**Files** (all new under `instances/divided-world/ui/gear-kit/` except the rig and the README):

- `setup.sh`: given a directory outside the repository, installs Mesa's EGL when it is missing and the shell is root
  (`libegl1 libegl-mesa0 libgl1-mesa-dri libgbm1`), makes the venv there, and installs `bpy==5.3.0 pillow numpy`. It
  prints the venv's python. It refuses a directory inside the repository.
- `materials.py`: the library. `material(kind, color, **opts)` returns a Blender material of one of a fixed list of
  kinds: `knit`, `rib-knit`, `fuzz` (a pom-pom), `canvas`, `felt`, `twill`, `leather`, `paper`, `plastic-gloss`,
  `plastic-matte`, `enamel`, `metal-gold`, `metal-silver`, `metal-brushed`, `lens`. Procedural nodes only: Noise, Wave,
  Voronoi, Gradient and Bump, no image texture. Each kind's base color goes through one Color Ramp (`VALTORGB`) whose
  stops are made from `color`, so `rig.py`'s `recolor` turns it. A knit's stitches run in V columns, as the prototype's
  second pass did, not a waffle grid. `lens` is tinted glass with a small bright key highlight, so it never reads as a
  flat gray disc. `opts` holds a kind's own scales (stitch size, weave size, bump strength), each with a default.
- `mannequin.py`: `build()` makes one head with a neck from fixed dimensions in a table at the top of the file, at a
  scale the families share, and returns it with its named places, each an empty: `crown`, `band` (where a hat's band
  sits, on the head's vertical axis), `brow`, `bridge` (the bridge of the nose), `ear-left`, `ear-right`,
  `neck-front`. `wearer(worn)` returns a copy named `wearer`: the head for `"head"`, the head and neck for `"neck"`.
- `place.py`:
  - `on(part, surface, around, up, offset=0.0, wrap=False)`: casts a ray from outside the surface's evaluated mesh,
    toward its vertical axis, at the height `up` (a fraction from the surface's lowest point to its highest) and the
    angle `around` (degrees, 0 at the front, +X, increasing toward +Y). It sets the part's origin at the hit plus
    `offset` along the normal, and turns the part's local +Z to the normal there and its local +Y as close to world +Z
    as the normal allows. `wrap=True` adds a Shrinkwrap modifier to the surface so a flat detail bends with it. It
    records on the part the surface's name, the hit point and the normal (custom properties), and raises if the ray
    misses.
  - `check(objects, size)`: for every object that records a surface, finds the closest point of that surface's
    evaluated mesh to the part's contact point (its origin, less `offset` along its own +Z) and the normal there. It
    returns one problem string for each part whose contact is more than `0.005 * size` from the surface, or whose +Z is
    more than 5 degrees from the normal. Each names the part, the surface and how far off it is (in the item's size and
    in degrees).
- `test_place.py`: the guard's test, run as `python -I test_place.py`, printing PASS or FAIL a case and exiting 1 on a
  failure. It builds a slanted crown (a cone frustum) and places a rivet with `on`. Cases: the placed rivet passes; the
  rivet moved out along its normal by 2% of the size is refused, naming the rivet; moved in by 2% (sunk) is refused;
  turned 15 degrees off the normal is refused; a wrapped label passes. Run it red first, against a `check` that returns
  no problems, and put that run in the PR.
- `build.py`: `python -I build.py <key> [--force]`, run from anywhere.
  - It reads `ui/gear/<key>/spec.json`. Its shape is Task 1's Spec. A `family` spec imports
    `families/<family>.py` and calls its `build(params, kit)`, where `kit` gives the family `materials`, `mannequin`
    and `place`. The family returns the item's objects and sets the empty named `pivot`.
  - With `worn`, the builder adds `mannequin.wearer(worn)`, placed as the family wore the item on the mannequin.
  - It runs `place.check` with the item's size measured as the rig measures it (`wearer` left out), and on any problem
    exits naming them and writes nothing.
  - A `dress` spec loads the item's own `model.blend`, gives each named object the library material its value names
    (its color read from the object's present base color), and keeps the geometry.
  - Before writing, if `built.json` exists and the present `model.blend`'s sha256 is not its `model`, the model is
    tweaked: it exits naming the item and saying `--force` overwrites it, unless `--force` was given. With no
    `built.json`, a `dress` item's present model is taken as its source, and a `family` item's absent or present model
    is written.
  - It saves `model.blend` (live modifiers kept, so the file stays editable by hand) and writes `built.json`:
    `{ "spec": <sha256 of spec.json's text with CRLF turned to LF>, "model": <sha256 of model.blend's bytes as saved>,
    "bpy": bpy.app.version_string }`, two-space indented with a final newline.
  - Curves and text that a family makes are converted to meshes before saving.
- `sheet.py`: `python -I sheet.py <out.png> <key>...` composes a contact sheet: each item's default view on the rig's
  gray and on white, each item's views in a row, and each item worn on a plain square portrait, placed by its default
  view's pivot (a hat's band at the top third, glasses at the eyes, neckwear at the bottom). Labels are each item's key
  and view. It writes only where it is told, and a sheet is never committed.
- `families/` holds no family yet. Task 2's proof uses one in the session's scratch folder (below).
- `instances/divided-world/ui/gear/rig.py`:
  - `item_size` measures the evaluated geometry of every render-visible `MESH`, `CURVE` and `FONT` object, and never
    the object named `wearer`.
  - An object named `wearer` gets a material with a Holdout shader in every slot, and renders.
  - `views_wanted`: the arguments first, then the item's `spec.json` (its `views` and `default`), then its `views.json`,
    then the base item's `views.json`.
  - `--preview <dir>` renders at 768 px and writes the views and `views.json` into `<dir>`, never into the item's
    folder.
  - The world is set without `World.use_nodes` on Blender 5 and later (a 5.x world uses its nodes already).
  - It runs as `python -I rig.py -- <key> ...` as well as `blender -b -P rig.py -- <key> ...`. Its header says both, and
    says what `wearer` does.
- `instances/divided-world/ui/gear/README.md`: Blender 5.3 everywhere the README names 4.5 (the owner opens models in
  5.3). New sections: setting up (`gear-kit/setup.sh`), a scripted item (spec, family, build, render, sheet), the
  mannequin and `wearer`, placing small parts, and handing a model to the owner (design, section 6: the hash, `--force`,
  tweaking on the PR's branch). A family's contract: `build(params, kit)`, front toward +X, `pivot`, parts placed with
  `place.on`, base colors from `materials`.

The proof, in the PR and not committed: the prototype's bucket hat and round glasses (`docs/research/2026-12-19-scripted-gear/families.py`)
rebuilt as a scratch family in the session's scratch folder through `build.py` (a scratch copy of `ui/gear/` with their
specs), the hat's eyelets placed with `place.on`, the glasses with `worn: "head"`, and rendered by the changed rig.

Acceptance: by eye: in the PR, the proof's contact sheet from `sheet.py`, showing the bucket hat's eyelets flush on its
slanted crown in every view; the glasses' far temple cut out behind the lenses in the three-quarter views, with the
portrait showing through the tinted lenses on the worn tile; the lenses catching a highlight. Also in the PR:
`test_place.py`'s red run and green run; `build.py` refusing a tweaked model (a scratch model changed by a byte) and
writing it with `--force`; and the Baseball Cap re-rendered by the changed rig into a scratch folder, compared with the
committed files (sizes equal, mean difference under 1/255).

## Task 3. The owner's caps re-textured

Model: sonnet
PR: 3, after 1, 2

**Files:**

- `instances/divided-world/ui/gear/baseball-cap/spec.json` and `plumbers-cap/spec.json` (new): a `dress` mapping each
  of the model's objects to a library kind (the cap's crown and brim to `twill`, its button to `twill`, the plumber's
  cap's emblem disc to `enamel`; the builder reads the objects' names from the models first), with the views and
  default each `views.json` names today. No `worn`: the caps are the owner's own scale, not fitted to the mannequin.
- Their `model.blend`, saved by `build.py` in Blender 5.3, and their `built.json`.
- Every view of both caps and their eight color variants, rendered again by the rig, with their `views.json`.
- The variants' `rig.json`: `hue`, `value` and `saturation` adjusted only where a color no longer reads as its name on
  the twill (judged on the sheet); the `recolor` objects unchanged.
- `instances/divided-world/licenses.json`: the caps' rows say they were re-textured from the gear kit's materials.

A worn piece keeps its place: its position is its pivot's, and its size is a fraction of its default view's width, so a
new crop changes neither.

Acceptance: by eye: in the PR, a sheet of all ten caps before (the committed renders) and after, on gray and white and
worn, with each color still reading as its name.

## Task 4. Knit

Model: sonnet
PR: 4, after 1, 2

The family and its items, as every family task below:

- `instances/divided-world/ui/gear-kit/families/<family>.py` with `build(params, kit)`, its parameters named in its
  header.
- For each shape, `instances/divided-world/ui/gear/<key>/` with `spec.json`, `model.blend`, `built.json`, its views,
  `views.json`, and `rig.json` where it needs a pitch or reflections. For each color variant, a folder with a variant
  `rig.json` (`model`, `hue`, `recolor`, and `value` or `saturation` where a color needs them) and its renders. Each
  shape ships a base color and up to four variants.
- `instances/divided-world/gear.ts`: a `GearRules` for every item, with its name, its line and its rarity (design,
  section 8: a common shape's plain colors common and its odd colors uncommon; an accessory uncommon; a novelty piece
  rare in every color). The header's count of pieces says the new total. Names and lines in the voice of the existing
  ones, with video game references welcome through shape, color and name, and no logo or copied mark.
- `instances/divided-world/licenses.json`: one row for the family's renders, maker Divided World, terms `layer`, its
  note naming the family's script and the rig.
- A family PR merged after another rebases. Only `gear.ts` and `licenses.json` conflict, and only where both added
  lines.

Knit: beanie, cuffed beanie with a pom-pom, earflap trapper, propeller beanie (novelty). Worn on the head. All five
views. Knit and rib-knit materials, a fuzz pom-pom, a woven label placed with `place.on` and `wrap=True` so each has a
front.

Acceptance: by eye: in the PR, the family's contact sheet from `sheet.py` (every item's views, on gray and white, and
worn) and a table of every item's key, name, line and rarity, for the owner to approve or tweak on the branch.

## Task 5. Brimmed hats

Model: sonnet
PR: 5, after 1, 2

As Task 4. Bucket hat, fedora, cowboy hat, top hat (`pitch` in its `rig.json` if its top must read), sun visor. Worn on
the head. All five views. Canvas, felt, leather and twill; the bucket hat's eyelets and the fedora's band placed with
`place.on`. The bucket hat's crown carries few seam rings, not the prototype's stripes.

Acceptance: by eye: in the PR, the family's contact sheet from `sheet.py` and the table of keys, names, lines and
rarities, as Task 4.

## Task 6. Eyewear

Model: sonnet
PR: 6, after 1, 2

As Task 4. Round wire glasses, aviators, red and cyan 3D glasses, taped nerd glasses, monocle (novelty). Worn on the
head, fitted at `bridge`. Front and both three-quarter views. Metals with `reflections` in `rig.json`, `lens` for the
lenses (the 3D glasses' two lenses tinted red and cyan, and no color variants of them), `paper` for the 3D glasses'
frame, plastic for the nerd glasses with their tape wrapped at the bridge.

Acceptance: by eye: in the PR, the family's contact sheet from `sheet.py` and the table of keys, names, lines and
rarities, as Task 4; the far temples cut out behind the lenses in every three-quarter view.

## Task 7. Party and novelty

Model: sonnet
PR: 7, after 1, 2

As Task 4. Party cone, paper crown, halo, devil horns, antenna headband. Worn on the head. All five views. Paper,
plastic, enamel and metal; the halo floats above the crown by design, so it is placed against `crown` with an offset,
not with `place.on`; the horns and antennae sit on a band placed with `place.on`.

Acceptance: by eye: in the PR, the family's contact sheet from `sheet.py` and the table of keys, names, lines and
rarities, as Task 4.

## Task 8. Neckwear

Model: sonnet
PR: 8, after 1, 2

As Task 4. Bow tie, necktie, bandana, chain. Worn on the neck, fitted at `neck-front`. Front and both three-quarter
views. Twill, felt and metal; a necktie's knot and a chain's links follow the neck's surface with `place.on`.

Acceptance: by eye: in the PR, the family's contact sheet from `sheet.py` and the table of keys, names, lines and
rarities, as Task 4; the neckwear's back cut out by the neck in the three-quarter views.

## Task 9. Pins and badges

Model: sonnet
PR: 9, after 1, 2

As Task 4. One pin family with printed faces: "HELLO my name is", a smiley, and a slogan or two in the voice of the
"I Really Wish I Weren't Here Right Now!" Button (`gear.ts`). Worn on nothing, so no `worn` and no `wearer`. Front and
both three-quarter views, as the Button's. Enamel and metal-silver; the printed face is geometry or a procedural
material, never an image texture, and lettering uses a font already declared in `licenses.json` (the Button's) or
Blender's own. The existing Button stays as it is.

Acceptance: by eye: in the PR, the family's contact sheet from `sheet.py` and the table of keys, names, lines and
rarities, as Task 4; every printed face legible at the postbit's size.

## Task 10. Ears

Model: sonnet
PR: 10, after 1, 2

As Task 4. Over-ear headphones (all five views) and a cell phone earpiece (the views that show it: the side and
three-quarter views on its ear's side, and the front). Worn on the head, fitted at `ear-left` and `ear-right`.
Plastic, leather and metal; the cups and the earpiece placed against the ears with `place.on`.

Acceptance: by eye: in the PR, the family's contact sheet from `sheet.py` and the table of keys, names, lines and
rarities, as Task 4.

## Review focus

- Eevee's holdout under a blended lens: that a tinted lens in front of `wearer` composites to a tinted, partly
  transparent pixel and not to a hole, and that the crop (by alpha) still holds the whole item.
- The hash rule across machines: `spec.json` saved with CRLF on the owner's machine must hash as its LF form on both
  sides (Task 1 and `build.py`), and a `model.blend` must not be changed by git on checkout (it is binary).
- A `dress` rebuild of a cap must not drift: building a dressed model again from itself gives the same look, and a cap
  the owner then edits is refused without `--force`.
- The re-rendered caps under worn outfits that already exist: a piece's position and width hold through a new crop,
  and a variant's color still reads as its name.
- The catalog's odds: with gear at a weight of 3 and sixty items more, how often a single common item now drops, and
  that every rarity still holds an item (`draw_by_rarity` skips an empty one).
- A family that places a part with `place.on` against a surface the family later moves or modifies: the guard checks
  the evaluated result, so a check run before the last modifier would miss a part left floating.
