Record, written 2026-12-19.

# Scripted gear: design

A design session made with the owner; each section was confirmed by the owner before the plan was written. The plan is
`docs/plans/2026-12-19-scripted-gear-plan.md`. It surveys the rendered gear design
(`docs/plans/2026-11-23-rendered-gear-design.md`), the event rarity design (`docs/plans/2026-11-26-event-rarity-design.md`),
the cosmetics design's Random Events (`docs/plans/2026-11-04-cosmetics-design.md`, section 5), the earn cards balance
(`docs/plans/2026-11-12-earn-cards-balance-design.md`), Divided World's gear (`instances/divided-world/gear.ts`,
`ui/cosmetics.ts`, `ui/gear/`, its `rig.py` and README), `tools/check-gear-art.mjs`, and the day's prototype
(`docs/research/2026-12-19-scripted-gear/`).

The owner, opening it: "I have received a ton of baseball caps, mainly red ones. Never a single card, from what I can
recall. The frequency with which I'm receiving baseball caps would be more appropriate for common cards, it seems. Cards
are consumable but gear just sticks around and piles up. We also just need a lot more gear, and an automated pipeline for
modeling it. I have made a few models and it's just too slow to get a good amount of variety doing them all by hand. We
already have the rendering automated."

## 0. Where it starts

- **The drop.** Divided World's Random Event outcomes weigh line 70, gear 20, card 3
  (`instances/divided-world/settings.ts`). An event finds gear about 21.5% of the time and a card about 3.2%. The card
  weight was cut from 10 to 3 on 2026-11-12 and gear's was never retuned with it. Three pieces are common (the Baseball
  Cap, the Green Baseball Cap and Shades), so each is about 5.7% of all events: about 1.6 a week to a player who sees all
  four events a day. Copies cost nothing to hold, and no draw avoids an item the account holds.
- **The art.** The rig (`ui/gear/rig.py`) builds its scene from nothing, renders up to five views of an item's
  `model.blend`, crops them, and writes `views.json`; a color variant is a `rig.json` that turns a base model's Color
  Ramps. The model is the slow part: each is made by hand in Blender. The rendered gear design turned down "each item a
  script that builds its mesh" because "a cap modeled in Python is slow and the owner models by hand". That reason falls
  away when a session writes the script.
- **The prototype** (`docs/research/2026-12-19-scripted-gear/`): a knit beanie, a bucket hat and round wire glasses,
  built from parameters with procedural materials and rendered by the rig unchanged under `pip install bpy==5.3.0`.

## 1. The drop: gear's weight goes to 3

**Decided** (the owner chose the first of three): `outcomes` becomes `{ line: 70, gear: 3, card: 3 }`, so gear and a
card are each about one event in twenty-five, a little over one of each a week at four events a day. The card weight and
the earn cards balance stand.

Weighed: gear 4 and card 8 (cards the commoner find, partly undoing the 11-12 cut); card 20 and gear 3 (about six cards
a week, the pace the owner named for common cards, wholly undoing it).

**Decided** (the owner, over the recommendation): **no damping of duplicates.** "I think 1 will be fine with greater
variety of items in general. It will become naturally less likely to receive duplicates. 2 seems too generous." The
draw stays uniform within a rarity.

Weighed: unowned first (within the rolled rarity, only items the account holds none of, until it holds them all);
softened (an item's weight divided by one more than the copies held).

This is a value in an instance's settings, with no design left in it, so it was filed as a small fix, #2056, and is not
a task of this plan.

## 2. Where a model comes from: scripted families

**Decided** (the owner chose the recommendation of three): a session writes Blender Python for a **family** of items,
and an item is a short spec its family builds. The builder writes the item's `model.blend` with its pivot, and the rig
renders it as it renders a hand-made model.

- Everything stays in the repository: no service, no cost per model, no license question beyond the layer's own terms.
- Every item shares one look, built from the surfaces and the light the rig was tuned on.
- Variety multiplies: shapes in a family, times the rig's color variants, times printed details.
- Its weakness is the organic one-off (a convincing mustache, a rubber chicken). A later design may add an import step
  for a `.glb` or `.obj` from anywhere, a model service among them; nothing here stands in its way, since every source
  ends as a `model.blend` with a pivot.

Weighed: an image-to-3D service (anything at all, but a cost a model, a new host and key, uneven topology, textures with
light baked in that fights the rig's, and each service's terms to read against `LICENSING.md`); both behind one import
step.

## 3. The look

**Decided** (the owner, after the prototype): "Yeah these are cool." The look is the prototype's: a clear surface
(knit stitches, canvas weave, stitched seams), smooth bevels and fairly saturated color, in an early-2000s pre-rendered
feel, the era of the board's themes. The owner: "we don't have to adhere to the existing look 100%, just make sure it
fits in well enough (it's almost sort of a 2003 3D, the same era as the board themes)".

- **One material library**, procedural only (no image textures), each base color a Color Ramp so the rig's hue turn
  makes variants of anything.
- **The owner's caps are re-textured** with it (the owner: "You may want to just re-texture my hats since your materials
  are better in general"). Their geometry is kept; a spec maps their named parts to library materials. Their color
  variants still turn the hue of the same named objects.
- Lenses get a small highlight, so they read as glass and not as gray discs.

## 4. The mannequin

**Decided** (with section 5): one standard head, with a neck, in the library.

- **Families build to fit it**, so every hat, pair of glasses and tie is sized for one head and sits where it would be
  worn. Its named places (the band line, the brow, the bridge of the nose, the ears, the front of the neck) are where a
  family puts an item.
- **The knockout.** The owner: "Glasses lenses might need a knockout since it doesn't make sense for the arms to be
  visible through the parts that would be obscured by a head/face if worn." An item worn on the head or neck saves a
  copy of the mannequin in its `model.blend` as an object named `wearer`, where the item is worn on it. The rig draws
  `wearer` as a holdout: wherever the head is the nearest surface, the picture is transparent. So the far temple behind
  a lens, and the inside of a hat's back under its brim, are cut out; what is in front of the face draws as before, and
  a tinted lens tints the portrait behind it. It holds from every view: from the side, the near temple shows and the far
  one does not. `wearer` is never counted in the item's size. Pins and other items worn on nothing have none.
- An owner who tweaks a model may move or delete its `wearer`; the rig draws whatever is there.

## 5. Placing small parts

**Decided** (the owner chose the recommendation of three). The owner: "Rivets on the bucket hat are straight
up-and-down instead of hugging the angled hat edge (this kind of thing, positioning small objects, seems to be the main
challenge of this method of modeling and it may be worthwhile to solve it in a repeatable way)."

- **A part is placed by where it sits on a named surface**: "on the crown, 90 degrees round from the front, 70% of the
  way up". The library casts a ray from outside onto the built surface, sets the part at the hit and turns its axis to
  the surface's normal, so a rivet sits flush on a slanted crown.
- **A flat detail** (a label, a patch, a pin's printed face) is also wrapped to the surface it sits on, so it bends with
  it.
- **The guard.** Every placed part records the surface it was placed on. Before the builder writes a model, it checks
  each: its contact point is within 0.5% of the item's size from its surface, and its axis within 5 degrees of the
  surface's normal there. A part that floats, sinks or tilts stops the build, and the message names the item, the part
  and how far it is off. The guard's own test plants a floating rivet and a tilted one and sees each refused.

Weighed: each family working out its own positions (what the prototype did, and got wrong on a slanted crown, with
nothing to catch it); rough placement left to the owner's hand (which defeats the automation).

## 6. Handing a model to the owner

**Decided** (the owner chose the recommendation of three).

- **The builder records what it wrote.** Beside an item's `spec.json` it writes `built.json`: the sha256 of the spec it
  built from, the sha256 of the `model.blend` it wrote, and the bpy version.
- **A tweaked model is one whose bytes differ from `built.json`'s hash.** Nothing is marked by hand. The builder refuses
  to overwrite a tweaked model, naming it, unless it is given `--force`. The rig renders a tweaked model as any other. A
  tweaked item stops taking a family's later improvements: from then on it is the owner's.
- **The hand-off.** Each family's PR carries a contact sheet of every render for the owner to judge by eye. The owner
  opens any item's `model.blend` from the PR's branch, tweaks it, and pushes it back to the branch (or hands it to the
  session to commit); the session renders it again.
- **CI holds the record.** A spec changed since its build fails the build (its renders are stale), as do views that
  disagree between `spec.json` and `views.json`. A tweaked model is listed in the build's tail, never failed.

Weighed: tweaks as parameter changes only (no hand modeling); a hand-edited `tweaked.blend` beside the generated one
(two models to keep straight).

## 7. Blender 5.3 everywhere

**Decided** (the owner: "I have 4.5 but I can download 5.3 if it's easier"). Blender cannot save to an older version's
format, and every other renderer in the repository runs on `bpy==5.3.0`, so the gear pipeline does too, and the owner
opens and tweaks models in Blender 5.3. The gear README moves from 4.5 to 5.3 and gains the setup: the bpy venv and
Mesa's EGL. The owner's existing models are saved again in 5.3 when they are re-textured. Nothing in the build runs
Blender: the package is about 900 MB, a render cannot run in CI, and a re-render is not byte-identical, as the rendered
gear design found. The builder and its guard run in a session.

Weighed: the pipeline pinned to Blender 4.5 under its own Python 3.11 (gear built on a different Blender from the rest
of the repository's art).

The rig gains what the prototype found: it measures evaluated curves and text as well as meshes when it sizes an item;
it draws `wearer` as a holdout; it reads an item's views from its `spec.json` when it has one; it renders a preview at
768 px into a scratch folder, never into the item's; and it sets its world without the setting Blender 6 removes.

## 8. The catalog

**Decided** (the owner: "Yeah these are good. I'd say don't shy away from video game references in general"). Seven
families, about thirty shapes, sixty or more items with their colors:

| Family | Shapes | Worn on | Views |
|---|---|---|---|
| Knit | beanie, cuffed beanie with a pom-pom, earflap trapper, propeller beanie | head | all five |
| Brimmed hats | bucket hat, fedora, cowboy hat, top hat, sun visor | head | all five |
| Eyewear | round wire glasses, aviators, red and cyan 3D glasses, taped nerd glasses, monocle | head | front, both three-quarters |
| Party and novelty | party cone, paper crown, halo, devil horns, antenna headband | head | all five |
| Neckwear | bow tie, necktie, bandana, chain | neck | front, both three-quarters |
| Pins and badges | one pin with printed faces: "HELLO my name is", a smiley, a slogan | nothing | front, both three-quarters |
| Ears | over-ear headphones, a cell phone earpiece | head | the views that read |

- **Video game references** are welcome in every family, through shape, color and the joke in the name, as the
  plumber's caps are. No logo and no copied mark, so every model stays under the layer's own terms (`LICENSING.md`:
  fan art that uses Nintendo's characters or marks does not license them).
- **Rarity**: a common shape's plain colors are common and its odd colors uncommon; an accessory is uncommon; a novelty
  piece (a halo, a monocle, a propeller beanie) is rare in every color. None is event-only.
- **Names and lines** are drafted in the voice of the existing ones ("Indoors, at night, for no reason.") and the owner
  approves them in the family's PR, as the rest of the instance's copy is approved.

## 9. The rules

- **The layers.** All of it is Divided World's: its models, families, library, rig and specs under
  `instances/divided-world/ui/gear/`, its rules in `gear.ts`. The engine is untouched: an item reaches it through
  `InstanceUi.gear` and `Instance.gear` as today. The one guard, `tools/check-gear-builds.mjs`, reads every instance's
  gear folders, as `check-gear-art.mjs` does, and names none.
- **The masks.** Nothing is sent and nothing is read from an account. Which gear exists is the instance's public content.
- **Ways out.** No state is added.
- **At a busy instance's scale.** Art grows with items times views, at most 200 KB a file (the gear art guard), never with
  players, threads or Acts. A postbit fetches only the views its pieces are worn in. Sixty items more is about 300 files
  in the instance's bundle of URLs, each fetched only when worn.
- **A half-built feature.** None. The machinery reaches no player. Each family lands whole: art, rules and lines in one
  PR. So no flag.
- **Portable.** Nothing in the database changes.

## 10. Open

- An import step for meshes made anywhere (a model service, a download, the owner's own), with the same pivot and
  mannequin, is a later design.
- Whether a variant should be stale when its base item is rebuilt is not checked: a variant has no spec, and its base's
  `built.json` does not name it. A rebuild renders the base's variants again by habit, not by guard.
- The exact parameters, colors, names and lines of each family are its build's, judged by the owner on its contact
  sheet.
