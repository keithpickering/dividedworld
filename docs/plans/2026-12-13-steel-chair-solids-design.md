Record, written 2026-12-13.

# Steel Chair's objects as solids: design

A design session with the owner, the first of the polish that followed the audit of the effects' art
(`docs/plans/2026-12-13-tune-it-out-renders-design.md` was the session before it). The audit's finding on Steel Chair:
its thrown objects are flat-colored polygons with no highlight and no shadow, and a chair at rest is a thin gray
sliver. The owner: "Yes, let's do steel chair first."

The card does not change: Steel Chair (Salty, common, a Move on a post), its rules
(`instances/divided-world/cards/steel-chair.ts`), its dent (`docs/plans/2026-11-16-steel-chair-dent-design.md`), its
ORIGIN box (`docs/plans/2026-11-16-steel-chair-origin-design.md`) and its four objects and how one is rolled
(`docs/plans/2026-11-23-steel-chair-objects-design.md`). What changes is how the objects are drawn. The proofs are in
`docs/research/2026-12-13-steel-chair-renders/`.

## 1. How the objects are drawn today

Each object is a group of flat `div` pieces in CSS 3D (`instances/divided-world/ui/steel-chair/chair.ts`): a panel is a
rectangle, a tube is two crossed strips, a frame is a bordered box and a can is twelve strips. Each piece is one flat
color from the way it faces (`shadeOf`). The world is drawn obliquely, with a floor 28 px deep, so a chair lying flat is
seen nearly edge on. Nothing has thickness, nothing gleams and nothing casts a shadow.

## 2. The method: solid meshes

**Decided: each object is a solid mesh, modeled in Blender and drawn by the page with WebGL.** Round tubes, sheet with
thickness, a barrel that is round. The physics (`body.ts`), the dents, the sounds, the captions and the rules are not
touched: the same body is drawn another way.

The alternatives, each shown to the owner:

- *Rendered pictures on today's flat pieces* (proof 1, `01-proof.png`): each piece wears a picture rendered in Blender,
  the page lights it as it turns, and a shadow falls on the floor. No canvas. It helps the can and the extinguisher,
  whose twelve sides can be shaded as one round barrel. The chair, which is nine throws in ten, stays a flat shape that
  thins to lines when it turns edge on, because a plane has no thickness. Rejected for that.
- *A mesh for the chair and pictures for the rest.* Two ways of drawing one effect. Rejected.

**How a surface gets its color.** For each material Blender lights one ball, once, under the page's light (from the
upper left and in front) in a room with a bright side for metal to mirror. The page looks a surface's color up in its
material's ball by the way the surface faces the reader. So chrome gleams and the gleam slides along a tube as the chair
tumbles, at the cost of one texture lookup, with no lights computed on the page. The view never turns (the oblique view
is fixed), which is the case this method is exact for. The surface's direction is tilted by the oblique view's angle
before the lookup, since the reader looks a little down on the floor.

**The shadow.** Each body that has hit the post casts a shadow on the floor: its own mesh carried down the light to the
floor, drawn in a dark ink at plain alpha, several times a little apart so its edge is soft, wider and fainter the
higher the body is, and gone above about 150 px. A body still flying in from outside the post casts none. A shadow
never reaches the words: it is on the floor's band alone, and the light is steep so a high body's shadow does not climb
the back wall. Proof 2 draws it (`02-solid.png`); its streaks there are the proof's eight samples, and the build
softens them by eye.

**Where it is drawn.** One WebGL context for the whole page, on a canvas that is never shown. Each frame it draws the
bodies of one tile of one post, and the picture is copied into that tile's 2D canvas of the engine's tile layer
(`engine/ui/cards/tiles.ts`, `docs/plans/2026-11-16-effect-tiles-design.md`). So:

- no canvas is the size of a post, and the layer's cap on pixels holds (`tools/check-effect-canvas.mjs`; the hidden
  canvas is one more line of its list, never larger than a tile);
- a page with fifty posts that have chairs uses one context, where a context to a post would pass a browser's limit;
- the objects stay inside the post's own stack, above the words and under whatever lies over the post, as the piece
  layer is today. A canvas fixed over the window, as the confetti has, would draw chairs over a shut curtain;
- only the rectangle the bodies and their shadows cover is drawn and copied (`coverOf`), and only while a body is
  awake. A post whose chairs are at rest costs nothing a frame: its tiles hold the picture, and a tile that left the
  view is painted once when it returns.

Nothing blends (`tools/check-effect-blend.mjs`): the tile holds premultiplied color laid over the post by plain alpha.

**Weighed at a busy instance.** The cost grows with the posts in view that have a body awake, which is the posts just
thrown at: a throw is over in a few seconds. Resting bodies are free. All four objects are about 13,000 triangles in
the proof; a frame draws the awake bodies' triangles nine times at most (eight shadow samples and the body). The cost
on a real GPU is not measured: the cloud container has none, and its software renderer took 25 to 36 ms for four
objects on a 1,120 by 840 canvas, which is why a software renderer keeps the flat pieces (section 4). The build
measures it with the effect budget's story (`instances/divided-world/ui/EffectBudget.board.stories.tsx`).

## 3. The look

**The finishes, as proof 2 shows them.** The chair: gray enameled steel sheet, a chrome tube frame, black rubber feet.
The can: bright galvanized, fluted sides, three bands, a ringed lid with a black handle. The extinguisher: gloss red, a
brass valve and nozzle, a black lever and hose, a white label band. The ladder: yellow rails, **aluminum treads**
(today's are a lighter yellow, the owner's choice on the bench of 2026-11-25; the owner chose aluminum now that metal
gleams), black shoes and top cap.

**Wear: light, and authored.** The owner asked for worn props ("More wear"), saw a first pass on the chair
(`03-chair-wear.png`) and chose **lighter**: a few scratches and scuffs, the paint mostly whole. How it is made:

- *By a formula over every surface* (chips wherever a noise is high, more at corners). Tried and dropped: at 50 to 90 px
  it reads as speckle or mold, not as a prop that has been swung.
- *Authored for each object* (decided): a picture laid on each part, its marks put where that object takes them. A
  chair is scratched across its seat, rubbed where it is sat on and scuffed on the backrest it lands on; a ladder's
  rails are scraped at their ends; a can is dented and its rim is dull; an extinguisher's paint is chipped at its foot.
  The picture's alpha is where the finish is worn through to the metal under it (each material names what is under it:
  bare aluminum under the chair's enamel, dull steel under chrome and red paint), and its color multiplies the surface
  (grime, a rubber mark, the dark side of a scratch). The can's dents are in its mesh.

A part's picture is laid on it without unwrapping: flat on the part's own x and y for the chair's and the ladder's
parts, which are flat, and round the axis for the can's and the extinguisher's. The label's printing and the gauge's
face are in the extinguisher's picture.

The first pass's faults, for the build: its rubbed patches are too round and too large, and the sheet goes near white
where it faces the light, which hides the marks. The owner judges the final amount by eye in the build.

**Open.** A chair lying flat is still seen nearly edge on, since the floor is drawn 28 px deep
(`chair.ts` `FLOOR_DEPTH`). With thickness, a rim and a shadow it reads as a chair lying down, where today it is a few
lines; a deeper floor would show more of it and would change the room every post keeps for its chairs. Not asked of the
owner in this session and not changed.

## 4. Where there is no WebGL

**Decided: today's flat pieces.** A reader whose browser makes no WebGL context, whose context is lost, whose renderer
is software, or whose art has not arrived yet sees the objects as they are drawn today. The alternatives: *no object*
(the dent, the shake and the sounds with nothing flying: that reader loses the joke), and *the same meshes on a 2D
canvas* (a second renderer, slowest on the devices most likely to need it).

So the flat pieces stay in the document in every case, for two jobs:

- **The measured outline.** The room a post keeps for its chairs, and the proof that no rest is drawn higher than it,
  are worked out from the pieces (`chair.ts` `protrusionOf`, `roomHeightOf`, `chair.test.ts`), and the browser tests
  measure the pieces' boxes (`e2e/steel-chair.spec.ts`). With the solid drawing on, the pieces are laid out and not
  painted (`visibility: hidden`), only each group's transform is written a frame (a piece's own transform changes only
  as a hinge folds), and no shade is written. A test holds every mesh's every vertex inside the bound the pieces
  already set, so the room is right for the mesh as it is for the pieces.
- **The fallback drawing.** Painted and shaded as today.

Which drawing a post has is one decision (`drawingOf`), made again when the context is lost or restored and when the
art arrives: `solid`, `pieces`, or `none` under forced colors. An object added later needs its pieces and its mesh.

## 5. What does not change

- **Reduced motion.** As today nothing flies: every body is placed at rest and its dent is at full depth. The resting
  bodies are drawn solid, with their shadows.
- **Forced colors.** As today the objects and the dents' shading are hidden: they cannot be drawn in system colors, and
  the play's line and its way out are in the post's bar.
- **The can's lid** flies off on its own arc and fades (`lid.ts`): the lid's mesh is drawn at the arc's place at the
  arc's opacity.
- **The puff** (`Puff.tsx`), the dents, the shake, the sounds and captions, the ORIGIN box, a moment, the roll of the
  object, the room.
- **No state is added** that a player, a character or a post can be put in, so no way out is added. Nothing here is
  computed from a private fact: the drawing depends on the browser and on the play's id, which is public. No migration,
  seed or setting.

**The layers.** All of it is Divided World's, under `instances/divided-world/ui/steel-chair/`. The engine's tile layer
is used as it is. The engine gains nothing: a mesh renderer has one user, and it moves to the engine when a second
effect wants one.

## 6. The art and how it is made

In `instances/divided-world/ui/steel-chair/art/`, made in a scratch venv as the Kick Me sign's and the present's were
(`docs/research/2026-12-06-kick-me-renders/README.md`): `meshes.bin` and `meshes.json` (the parts' vertices and
triangles, and which part hangs on which piece), `matcaps.webp` (the materials' balls), one wear picture an object, and
`licenses.json` (CC0, "Divided World"). The session's `models.py` and `wear.py` are the first draft of the script that
makes them. The card's own art is not touched.

## 7. Out of scope

- A deeper floor (section 3, open).
- New objects, new sounds, any change to the physics or to how hard anything is.
- The other effects the audit named, each its own session, in the order the owner set: It's Curtains, Console Slog,
  then Time Machine, Heads Will Roll (its movement first: "the gravity effect is undercut by seemingly random and
  linear 'bobbing'") and Graffiti.
