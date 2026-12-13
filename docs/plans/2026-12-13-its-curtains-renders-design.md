# It's Curtains' cloth, rendered: design

Record, written 2026-12-13. Designed with the owner in a design session, the second of the art polish the owner's
audit of the post effects named (after Steel Chair, `docs/plans/2026-12-13-steel-chair-solids-design.md`). The plan is
`docs/plans/2026-12-13-its-curtains-renders-plan.md`. The proofs and the page they were judged on are in
`docs/research/2026-12-13-its-curtains-renders/`. The card's own design is
`docs/plans/2026-11-23-its-curtains-design.md`; nothing of its rules, its sounds or its motion changes here.

## 1. How it is drawn today

Two halves of six pleats, each pleat a CSS gradient of the fabric's dark, mid and light shades with a noise tile for
the velvet's nap; a row of six swags drawn in SVG as flat shapes with the same gradient, a striped gold trim and a row
of gold circles for beads (`instances/divided-world/ui/its-curtains/drawing.ts`, `curtains.css`, `Curtain.tsx`). Every
pleat is the same stripe, the swags have no folds, and the cloth runs off the post's bottom border with nothing marking
its edge. It reads as a drawing of a curtain.

## 2. The method: one gray render, laid over each fabric's color

The cloth is modeled and rendered once, in a neutral gray velvet, and each render is split into two pictures that are
alpha alone: shade (black, how much darker than the cloth's flat tone) and light (white, how much lighter). The page
lays the shade over the fabric's mid color and cuts a layer of the fabric's light color by the light picture
(`mask-image`). Nothing blends (`tools/check-effect-blend.mjs`), one set of pictures serves all six fabrics, and a
seventh fabric costs three colors in `FABRICS` and no render. The owner chose this.

Weighed: a full-color render for each fabric (each fabric's sheen exactly right; six times the art, and a new fabric
needs a new render), and keeping today's drawing.

**The halves.** Twelve pleats are rendered side by side, each with its own depth, lean and small second fold, lit from
above and to the left so each fold has a lit side and a dark one. Each of the twelve pleat strips shows its twelfth of
the pictures, so the halves still move pleat by pleat: the open, the fabric's lag and the hem's sway are today's code
and today's numbers. Down the cloth there are three pictures: the heading, where small gathers fan out into the
pleats; the run, which is the same from top to bottom and stretches; and the hem. The heading and the hem keep their
size and the run fills what is between, so a curtain of any height is covered. On a short post the heading and the hem
shrink in step (at most 44% and 34% of the height) and never overlap. Their heights are whole pixels, so no hairline
shows where two pictures meet (the first draft showed one at a phone's width).

**The swags.** Six swags are rendered with folds that hang corner to corner, each a little different, and stretched
across the width as one picture, cut to their shape by a mask picture. The page's drop shadow under them stays, since
it must fall on halves that move.

## 3. The look the owner chose

- **The trim is a fringe with tassels.** A rope braid runs along each swag's lower edge with a gold fringe under it,
  and a tassel hangs where two swags meet. The beads, which came from Minus World's drawing, go. Weighed: the beads
  rendered as gold balls on the braid (recommended, for keeping Minus World's look), and the fringe with no tassels.
  The braid and the fringe are one picture that stretches with the swags. A tassel is a picture of its own, placed by
  the page, so it keeps its shape at a phone's width where a swag is a third as wide.
- **A hem on a lip of floor.** The halves end in a turned-up hem with a stitch line, and under it about 12 px of dark
  stage floor, seen from a little above so the folds' wave shows along the bottom. The floor is part of the curtain's
  pictures, so the post is covered to its bottom border as it is today. Weighed: the hem with no floor, and no hem.
- **Soft folds.** The pictures keep 60% of the render's shade and half its light, so a fabric keeps its own color: red
  stays a rich red and its lit folds do not go pink. Weighed: the first draft's 85% and 80%, and all of both.
- **The six fabrics' shades are not changed.** Black's lit folds are its light gray, and Gold's shade is its dark
  gold.

## 4. What does not change

- The rules, the price, the stack, the Lens and Encore, the sounds and their order, the confetti.
- The motion: the halves' slide, the fabric's lag, the swags flying up, every number in `tuning.ts`.
- The spotlights. Their glint still follows them along the trim: it lights the braid's line and a speck on each
  tassel's head, where today it lights the trim and the beads.
- The next curtain of a stack is drawn under the first from the same pictures in its own fabric.
- Reduced motion (it opens at once, the spotlights stand still) and forced colors (a plain panel with "Open the
  curtain"; no picture is drawn).
- The cover. The curtain's button and its faces are what hide the post, and they are there before any picture has
  loaded: until the pictures arrive a half is the fabric's mid color with its nap, and it is never see-through.
- No state is added, nothing is read from a private fact, no migration, no setting. Everything here is Divided World's
  content; the engine is not changed.

## 5. The art

`instances/divided-world/ui/its-curtains/art/`: the heading, the run and the hem as shade and light (six pictures),
the swags' shape, shade and light, the trim (braid, fringe and rail, in color), one tassel, and `licenses.json` (the
instance's own work, CC0 as the other rendered art is). About 400 KB as drafted. The script that makes them,
`docs/research/2026-12-13-its-curtains-renders/drape.py`, is grown by the build and run in a scratch venv; its
pictures are drawn for a pleat 100 px wide and a swag 200 px wide at twice that density.

## 6. Open

- The fringe is part of a picture that is squeezed at a phone's width, so its cords are finer there. The draft looked
  right; the owner sees it again in the build's pictures.
- What a frame of the open costs with twenty-four masked strips moving, on a phone. The session had no phone to
  measure on; the plan's review focus carries it.

## 7. Out of scope

The card face's art; the motion; the sounds. The next sessions of the polish, in the order the owner agreed: Console
Slog, then Time Machine, Heads Will Roll (its movement first), and Graffiti.
