# Making a piece of gear's art for Divided World

A character wears gear on the portrait, and a player picks which way each piece faces. So an item is a few pictures of
one thing, not one picture. This is how to make them. The engine's side of it, with every number, is
`specs/gear-art.md`.

## What an item's folder holds

Each item has a folder, `instances/divided-world/ui/gear/<key>/`, holding:

- **a picture for each view the item ships**: `front`, `three-quarter-left`, `three-quarter-right`, `side-left` and
  `side-right`, each `<view>.webp` (a render) or `<view>.svg` (a drawing), never both for one view. At least one view,
  and a cap ships all five; glasses might ship only the front and the two three-quarters, since glasses in profile are
  a line.
- **`views.json`**, which names the item's default view and gives each view's width, height and pivot in pixels. For a
  rendered item the rig writes it; for a drawn one you write it by hand.
- **`model.blend`**, for an item that is rendered: the Blender model the pictures came from.
- **`spec.json`** and **`built.json`**, for an item a script makes (see A scripted item, below): what to build, and
  what was built.
- **`rig.json`**, optional: an item's own camera pitch (see Seen from higher, below), a studio for a glossy item to
  reflect (see A studio to reflect, below), and for a color variant of another item, which model it uses (see Color
  variants below), since a variant has no model of its own.

The **pivot** is the one point of the item a player sets on a head: for a cap, the middle of its band. A piece's
position places the pivot on the portrait, and turning the piece turns it about the pivot, so switching views keeps the
cap where the player put it.

## Setting up

Everything here runs on Blender 5.3. To model or tweak by hand, install Blender 5.3; a model saved by it does not open in
an older one. To build and render without the application, `../gear-kit/setup.sh` makes a Python environment with
Blender as a module (`bpy==5.3.0`, with pillow and numpy) in a directory outside the repository, and prints its python.
`bpy` 5.3.0 needs Python 3.13: the script uses `python3` where that is 3.13, else `python3.13`, and stops where neither
is:

```
py=$(sh instances/divided-world/ui/gear-kit/setup.sh <directory> | tail -n 1)
```

Headless Eevee needs Mesa's EGL, which the script installs when it is missing and the shell is root (`libegl1
libegl-mesa0 libgl1-mesa-dri libgbm1`); without it Blender stops at "Couldn't open libEGL.so.1". The `EGL_BAD_MATCH`
lines it prints after that are harmless. Run every script with `-I`.

## A rendered item

1. **Model it in Blender 5.3**, with its front toward +X. Real-world proportions do not matter: the rig measures the
   model and lights it in proportion. Only meshes, curves and text, with their materials, are read; anything else in the
   file is ignored by the rig, so delete the camera, the light, helper meshes and any object that is hidden in render
   before you save. An object named `wearer` is not part of the item (see The mannequin, below).
2. **Add an empty named `pivot`** where the item sits on a head: on the item's vertical axis (a cap's dome axis), at
   the height of its band. The rig turns the item about the vertical axis through this point. An object may be parented
   to the pivot or not: it turns the same.
3. **Save it as `model.blend`** in the item's folder. The repository ignores `.blend` files except
   `ui/gear/<key>/model.blend`.
4. **Run the rig**, from `instances/divided-world/ui/gear/`:

   ```
   blender -b -P rig.py -- baseball-cap --views front,three-quarter-right,three-quarter-left,side-right,side-left --default three-quarter-right
   ```

   `--views` and `--default` are needed only the first time: afterward the rig reads them from the item's `spec.json`
   if it has one, else from its `views.json`. It needs Blender 5.3 and nothing else (it uses Blender's own Python and
   numpy). With the environment above, it is `"$py" -I rig.py -- <key>` in place of `blender -b -P rig.py -- <key>`.
   Eevee renders on the CPU in about a minute per view when there is no GPU, so render several items at once, in
   separate processes. While working on a model, add `--preview <scratch folder>`: it renders at 768 pixels into that
   folder and leaves the item's own as it was.
5. **Look at the pictures**, then commit the model, the `.webp` files and `views.json` together.

The rig builds its scene from nothing each time, so every item is lit alike: Eevee with the AgX view, a flat gray
world, one point light and a 50 mm camera pitched 6 degrees down, placed as the owner's cap scene had them and scaled to
the item's size. The numbers and where they came from are in `rig.py`'s header. For each view it turns the item about
its vertical axis (0 degrees for the front, 35.5 for a three-quarter and 90 for a side), renders at 2048 pixels,
crops each view to its outline, scales all of an item's views by one factor so the largest is 1024 pixels on its longest
side, and writes the WebP (quality 90) and `views.json`. The research it came from, with the proof that turning the
item reproduces an orbiting camera, is `docs/research/2026-11-23-gear-renders/README.md`.

### Seen from higher

The camera's 6 degrees suits a cap, whose shape is its sides. An item whose top is what reads, such as a top hat, can
give its own pitch in a `rig.json` in its folder:

```json
{ "pitch": 25 }
```

`pitch` is how far below the horizon the camera looks, from 0 to 60 degrees. The rig swings the camera up round the
horizontal axis through the pivot, and nothing else: the light stays where it is, so the item is lit as every other
item is and its top catches more of the light. A color variant takes its base item's pitch unless its own `rig.json`
gives one. Every item worn on one portrait is seen from its own height, so keep a pitch for an item that needs it.

### A studio to reflect

The rig's world is flat gray and its one light is small, so a glossy item has almost nothing to mirror and renders
dull. An item can ask for a studio in its `rig.json`:

```json
{ "reflections": 1 }
```

`reflections` is the studio's strength, from 0 to 4. The studio is three soft-edged softboxes, fixed to the camera as
the light is: a key high above and a strip behind each side. They stand far enough round that a flat face, even as a
three-quarter view turns it, mirrors none of them, so they show as highlights on an item's curves and edges and never
as a band across what is printed on it. Eevee bakes one world probe for both diffuse light and reflections, so the
studio cannot be put in the world without relighting the item. Instead, the rig adds it to the item's materials, as
light added on top of each material's own shader, in proportion to the surface's Fresnel reflectance. The item's
diffuse lighting is unchanged, so it is lit as every other item is, and only its reflections differ. A color variant
takes its base item's studio unless its own `rig.json` gives one. The softboxes are `STUDIO` in `rig.py`, whose header
has the details.

**The files are what ship; the model is how to make them again.** Nothing in the build renders a model or compares it
with its pictures, because a render needs Blender and minutes of CPU, and two renders of one model are not the same
bytes. So a change to a model is finished only when the item is rendered again and both are committed together. The
guard, `tools/check-gear-art.mjs`, reads the pictures and `views.json` and never the model.

## A scripted item

A script can make an item's model. A **family** is one script, `../gear-kit/families/<family>.py`, that builds a set of
items from parameters, and an item's `spec.json` says which and how:

```json
{
  "family": "<family>",
  "params": { "shape": "bucket-hat" },
  "views": ["front", "three-quarter-left", "three-quarter-right", "side-left", "side-right"],
  "default": "three-quarter-right",
  "worn": "head"
}
```

`params` is the family's own, and `worn` is `"head"`, `"neck"` or absent. A `dress` build keeps a `wearer` already in
the model, whatever `worn` says now: it adds one only where `worn` is given and the model has none, so delete or change
it by hand in Blender. A model made by hand can take the library's
materials instead, with `dress` in place of `family`: `{ "dress": { "<object name>": "<material kind>" }, ... }`. A
dressed object keeps its geometry and its present color. Dressed objects that shared a material and take one kind go on
sharing one, so a color variant's `recolor` of one still turns the other; name every object that shares it. The kinds,
and what each takes, are in `../gear-kit/materials.py`. A `dress` spec may also change what a kind takes, with `opts`
keyed by kind, for a model on another scale than the families':

```json
{ "dress": { "hat": "twill" }, "opts": { "twill": { "size": 0.012, "bump": 0.15 } } }
```

Each value is a number from 0 to 10000, and a `size` at least 0.0001.

Then, from the repository:

```
"$py" -I instances/divided-world/ui/gear-kit/build.py <key>          # writes model.blend and built.json
"$py" -I instances/divided-world/ui/gear/rig.py -- <key>             # renders the views
"$py" -I instances/divided-world/ui/gear-kit/sheet.py <out.png> <key>...   # a contact sheet, to judge by eye
```

The sheet shows each item on gray, on white, worn on a portrait, and in all its views. It is never committed. Commit
`spec.json`, `model.blend`, `built.json`, the pictures and `views.json` together: a spec changed since its build is a
stale item, which the record's guard (Task 1 of `docs/plans/2026-12-19-scripted-gear-plan.md`) fails the build for.

### A family's contract

A family is a module with `build(params, kit)`. It works in an empty file, makes its objects, adds an empty named
`pivot`, and returns the objects that are the item. `kit` gives it `materials`, `mannequin` and `place`.

- **The front is +X**, +Z is up, and +Y is the wearer's left.
- **The pivot** is on the head's vertical axis, at the height the item is worn: a hat at `band`, glasses at `bridge`,
  neckwear at `neck-front`. The sheet places a worn item by it. The engine needs the pivot inside every picture, so an
  item that sits wholly to one side takes its own place instead: an earpiece's is at its ear, a monocle's on its lens.
- **Sizes** fit the mannequin, whose head is about 1 scene unit round.
- **Colors come from `materials`**, so the rig's `recolor` can turn them. A color variant names objects, so name them
  for what they are.
- **Small parts** are placed with `place.on` (below), never by arithmetic on the surface's shape.
- **Keep it editable**: live modifiers are saved as they are. Curves and text are turned into meshes as the model is
  saved, hidden ones too, with their own modifiers applied; one that would make no faces, or that another part's
  modifier or constraint leans on, stops the build. Whatever an object leans on (a parent, a modifier's target, a
  collection's objects, what a Geometry Nodes modifier reads) must be returned too: a part whose shape would change when
  the model is saved stops the build.
- **Return only what the rig reads**: meshes, curves, text and empties. A metaball, a NURBS surface, a light or any
  other object stops the build, so turn one into a mesh first.
- **A pom-pom** is `fuzz` on a roundish object with its origin at its middle. A family that wants a ragged outline adds
  a Displace modifier with a fine Clouds texture (noise scale and strength each about a fifth of the radius).

### The mannequin and `wearer`

`kit.mannequin.build()` makes the one head every family fits its items to, with its neck, and an empty at each named
place: `crown`, `band`, `brow`, `bridge`, `ear-left`, `ear-right` and `neck-front`. The dimensions are a table at the top
of `../gear-kit/mannequin.py`, and `kit.mannequin.skin(z, angle)` gives a point of the head's outline, for an item shaped
to it. The mannequin is not part of the item.

With `worn`, the builder saves a copy of it in the model as `wearer`: the head, or the head and neck. The rig draws
`wearer` as a holdout, so wherever it is nearer than the item the picture is transparent. That is what cuts the far arm
of a pair of glasses out from behind the lens, and the back of a hat out from under its brim. It is never counted in the
item's size. Move or delete it by hand if a picture needs it. For `"neck"` it casts no shadow (Object properties,
Visibility): the light is high above, and the head would darken everything worn under it.

### Placing small parts

`kit.place.on(part, surface, around, up, offset=0.0, wrap=False)` sets a part on a built surface: `around` degrees from
the front toward +Y, and `up`, a fraction of the way from the surface's lowest point to its highest. It casts a ray from
outside, puts the part's origin where it hits (plus `offset` along the normal), turns the part's +Z to the normal and its
+Y upward, and keeps its scale. So model a part about its own origin with +Z as its outward side. `wrap=True` bends a
flat detail (a label, a patch) onto the surface with a Shrinkwrap; give it enough vertices to bend. The surface must
be one the family returns, so `wrap` onto the mannequin's head or neck is refused. A mirrored part (a negative scale)
stays mirrored, with its +Z still outward.

A wrapped part stands `offset` off the surface (at least 0.3% of the surface's height), in scene units. That holds at
any even scale, mirrored or not. A Shrinkwrap's offset is in the part's own units, so on a part scaled unevenly the lift
may come out wrong: scale such a part's mesh instead. The guard below judges the lift where the Shrinkwrap lays the
part's vertices, so a wrong one stops the build.

The builder runs `place.check` before it writes: a part more than 0.5% of the item's size from its surface, or more than
5 degrees off its normal, stops the build, which names the part. Where flat faces meet, the normal of any of them will
do. It reads the surface as it renders, with all its modifiers at their render settings, whatever the viewport shows, so
a surface moved or changed after a part was placed on it is caught. (The one thing it can't reach is a Geometry Nodes
"Is Viewport" switch.)

The builder runs that guard over what it is about to save, so a part placed on an object the family did not return stops
the build. The exception is the mannequin's own head and neck (an earpiece on an ear): such a part is checked against
the mannequin as built, and its record says `mannequin:head`, since the model holds only the `wearer`.

### Testing a change to the kit or the rig

Nothing in the build runs Blender, so run these by hand, from `../gear-kit/`, after a change to the kit or to `rig.py`:

```
"$py" -I test_place.py     # the placement guard
"$py" -I test_build.py     # the builder
"$py" -I test_rig.py       # the rig: what it measures, what a preview writes, the wearer and the pivot
"$py" -I test_pins.py      # the pin family: what a spec may say, and lettering kept clear of the rim
```

Each prints PASS or FAIL for each case and exits 1 on a failure. They write nothing into `ui/gear`.

## Handing a model to the owner

`built.json` records the sha256 of the spec and of the model the builder wrote. A model whose bytes differ from that
record was changed by hand: nothing else marks it. The builder refuses to overwrite it, naming it, unless given
`--force`; the rig renders it as any other; and the record's guard lists it without failing. From then it is the owner's,
and takes no later change of its family.

To tweak an item: open its `model.blend` in Blender 5.3 from the pull request's branch, change it, save, and push it to
the same branch (or hand it to the session to commit). Then render it again, with the rig, and commit the pictures with
it. To throw a tweak away and build from the spec again: for a family item, run the builder with `--force`. A `dress`
item is built from its own `model.blend`, so `--force` keeps a change to its geometry; restore the earlier `model.blend`
from git first (`git checkout <commit> -- <item folder>/model.blend`), then build.

## Color variants

A color of an item is its own item, a folder of its own with its own key (`baseball-cap-green`), its own `views.json`
and its own pictures, so a character wears one and the engine knows nothing about colors. It has **no `model.blend`**:
it has a `rig.json`,

```json
{ "model": "baseball-cap", "hue": 120, "recolor": ["hat"] }
```

where `model` is the key of the item whose model it uses, `hue` is the turn in degrees, and `recolor` names the objects
in that model to recolor. The rig loads the base item's model, turns the hue of every color stop of every Color Ramp
node in the materials of those objects (HSV hue; saturation and value are kept unless the lift below is given), and renders the same views the base
ships, with the same default. A material the named objects share with another object turns with it: the Baseball Cap's
button shares the hat's material and turns with it, and the Plumber's Cap's emblem has its own material and does not.
Run it as for any item, after the base has been rendered (the variant takes its views from the base's `views.json`):

```
blender -b -P rig.py -- baseball-cap-green
```

A plain hue turn keeps every stop's lightness, so a color whose stops are dark reads dull at some hues (a yellow made
from a red ramp reads mustard). Two optional fields lift the recolored stops toward 1: `"value": f` and `"saturation": f`,
each from 0 (no lift, the default) to 1, make a stop's HSV value v (or saturation s) become `1 - (1 - v) * (1 - f)`. The
lift keeps the order of the stops, so a dark stop stays darker than a light one and the shading is kept. The yellow caps
use it: `{ "model": "baseball-cap", "hue": 55, "value": 0.9, "saturation": 1, "recolor": ["hat"] }`. If a color looks
wrong, change `hue`, `value` or `saturation` and render again rather than touching the model.

One turn moves every part it names, and a lift never darkens. A part that needs a color of its own takes `"paint"`, an
object's name to a `"#rrggbb"`: the colored fedoras have black bows this way, with
`"paint": { "bow": "#2b2829", "bow-knot": "#2b2829" }`. The part keeps its material's shading. Name every object that
shares the material, with the same color, or the rig stops.

## A drawn item

An item that is not modeled yet is a drawing: one `front.svg` and a `views.json` you write by hand,

```json
{ "default": "front", "views": { "front": { "width": 200, "height": 120, "pivot": { "x": 100, "y": 60 } } } }
```

where `width` and `height` are the SVG's viewBox and the pivot is at its center unless the item has a better place to
sit. An SVG is held to the card art's safety reading: nothing in it runs or reaches out.

## The items here

`baseball-cap` and `plumbers-cap` are the owner's models, re-textured from the gear kit's materials (each has a `dress`
`spec.json`), each beside its pictures, and each has four color variants: green, blue, yellow and purple.
`nostalgic-hat` (a top hat with a sprig of mistletoe) was modeled in a session from the owner's sprite and finished by
the owner, who placed the sprig and redrew the berries; it ships all five views with `three-quarter-left` as its
default, the side its sprig is on, seen from a pitch of 25 degrees. `button` (the "I Really Wish I Weren't Here Right
Now!" pin) was modeled in a session from the owner's reference picture and font. It ships `front` and both
three-quarters, with `front` as its default, since a button seen in profile is a line, and it is the first item with a
studio (`{ "reflections": 1 }`). The scripts that built it are in `docs/research/2026-12-17-button/`. `beanie`,
`pom-pom-beanie`, `trapper-hat` and `propeller-beanie` are scripted from the `knit` family, each with its color
variants. `round-glasses`, `aviators`, `three-d-glasses`, `nerd-glasses` and `monocle` are scripted from the `eyewear`
family. They ship `front` and both three-quarters, with `front` as their default, the view that sits on a portrait's
eyes. All but the 3D glasses have color variants, which recolor the lenses, or the frame on the taped glasses.
`headphones` and `earpiece` are scripted from the `ears` family, each with four color variants. The headphones'
default is `front`, the view that shows both cups; an earpiece ships `front`, `three-quarter-right` and `side-right`,
the views that show the right ear it is worn on. `bucket-hat`, `fedora`, `cowboy-hat`, `top-hat` and `sun-visor` are
scripted from the `brimmed` family, each with its color variants; the fedora and the top hat have `three-quarter-left` as
their default, the side their bow is on.

The neckwear is scripted from the `neckwear` family: `bow-tie` (black),
`bow-tie-red` with a blue variant, `bow-tie-pink`, `necktie` (red) with blue and green variants, `necktie-yellow`,
`bandana` (red) with three variants, `gold-chain` and `silver-chain`. Black, the pink, the yellow and each metal are
models of their own, since no hue turn of the red reaches them.

`party-cone`, `paper-crown`, `halo`, `devil-horns` and `antenna-headband` are scripted from the `party` family, each with
its color variants; `antenna-headband-yellow` is a model of its own, for a truer yellow. The cone and the halo sit above a
hat's band line, so their pivot is at the cone's rim and at the ring's own height: a pivot must be inside its picture.

The pins and badges are scripted, by `../gear-kit/families/pins.py`: `name-tag`, `smiley-pin`, `not-my-main-pin` and
`first-pin`, each with its color variants, and worn on nothing. The pink and blue smileys turn from `smiley-pin-green`,
which has a model of its own, since the plain one's yellow is made its own way (`bright`). Everything on a pin's face is in
its `spec.json`, so a new slogan needs no new script: a folder with a spec and a `rig.json`, a row in `gear.ts` and its
pictures in `licenses.json`. Keep a slogan to a few short words: worn at the Button's usual size, a pin is about 40 pixels
wide in a postbit.

`mustache` and `shades` are drawings until their models exist.
