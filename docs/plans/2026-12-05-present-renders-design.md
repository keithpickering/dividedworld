Record, written 2026-12-05.

# Present For You, pre-rendered: a wrapped box the giver colors, and an unwrap that throws its lid

A design session made with the owner. Each section was confirmed by the owner before the plan was written. The plan is
`docs/plans/2026-12-05-present-renders-plan.md`, and the session's proofs are in
`docs/research/2026-12-05-present-renders/README.md`. It surveys:

- the season-two cards design's Present For You (`docs/plans/2026-11-27-season-two-cards-design.md`, sections 1.4, 6
  and 9) and the gear-in-the-giftbox design (`docs/plans/2026-11-28-gear-in-the-giftbox-design.md`);
- the card's rules (`instances/divided-world/cards/present-for-you.ts`) and its screens (`ui/present-for-you/Effect.tsx`,
  `ConfigForm.tsx`, `memory.ts`, `present.css`, `ui/cards/present-for-you/ui.ts`);
- the sponge's renders (`docs/research/2026-11-30-sponge-renders/README.md`) and the rendered gear design
  (`docs/plans/2026-11-23-rendered-gear-design.md`);
- the pieces this reuses: It's Curtains' confetti (`ui/its-curtains/confetti.ts`), Steel Chair's puff
  (`ui/steel-chair/puff.ts`, `Puff.tsx`) and its can's lid (`ui/steel-chair/lid.ts`);
- the guards it meets (`tools/check-effect-canvas.mjs`, `tools/check-effect-blend.mjs`, `tools/check-licenses.mjs`,
  `tools/check-sounds.mjs`).

The owner, opening it: "I have created this Present model; I'm thinking we can use it to spruce up the Present For You
effect with prerendered 3D like we did for the Whoops sponge. Different wrapping colors, slightly different angle
positioning, etc."

## 0. Where it starts

- **The box is a drawing.** `Box` in `Effect.tsx` is an SVG 4.5rem wide, a body, a lid, a ribbon and a bow, all in the
  Pepperoni ink, "the same for every gift" (season-two design, section 6). Its unwrap is CSS: the lid lifts and the box
  fades over `UNWRAP_MS` (700 ms), played while the open request is out.
- **The box is configured with nothing.** `presentForYou.validateConfig` returns `ok({})`. The gift is the wrapper's
  second argument, kept in `gift_box` and read by the giver's account alone.
- **Every open Act names what was inside.** `open_gift` (0463) writes `inside` (`{ card, became? }` or `{ gear }`) in
  the payload for every outcome, `landed`, `given` and `returned`. `api.openGift`'s answer carries it.
- **What only the opener sees.** The author's own screen plays the unwrap. Every other reader sees "A present for
  {author}" and the box, which goes when the plays report it opened.

## 1. One angle, rendered from the owner's model

**Decided.** The owner's model replaces the drawing at one angle, the model's own camera direction. The owner, on the
unwrap: "The unwrap takes up a lot of frames - the different angles can probably be scrapped in that case to cut down
on images."

- **The model is committed as supplied.** A render script changes everything else, so the `.blend` is never edited by
  hand:
  - It cuts the ribbon at the lid's seam (`bisect_plane` at z = 0.35). The top half goes with the lid and the side
    strips stay on the body, which reads as a cut ribbon. The owner had expected "a trick to turn it into something else
    from one frame to the next". The cut needs none.
  - It gives the inside of the box and of the lid a cardboard material, chosen by which way each face points, so the
    model needs no new geometry. That inside is never tinted (section 2).
  - It lights more brightly, on a 50% gray world, in the Standard view transform with an orthographic camera.
    The owner: "brighten up the lighting a touch. 50/50 gray world might work". The sponge's world is the same neutral
    gray.
- **It runs headless in the cloud.** It needs `pip install bpy` (Blender 5.3) and `python -I`, so any session can
  render it again without the owner's machine.
- **What it renders:**
  - the box at rest;
  - a shake loop, played while the open request is out;
  - the box opening, the lid gone and the body recovering from the pop;
  - the lid alone, tumbling end over end on two axes, as a loop.

  The lid's flight across the post is computed in the page, not rendered (section 3).
- **Size.** Drawn 6rem wide, up from 4.5rem, from frames rendered at twice that.

Weighed: a few yaws per box for variety. The study (`01-study-colorways-angles.png`) showed them, and the unwrap's
frame count multiplied by them is what the owner dropped.

## 2. The giver picks the paper and the ribbon

**Decided** (the owner chose the recommendation, and asked for the paper and ribbon separately): "picking the wrapping
is the fun part, and even picking the wrapping + ribbon colors separately would be a neat trick".

- **A fixed palette** (the owner chose it over a free color picker and over fixed pairs): ten papers and ten ribbons,
  each with a key, a name and a hex color. It is Divided World's content, in one pure module that both the rules and
  the screens read. Every color was checked rendered on a light and a dark board (`04-wrap-form-mock.png`).
- **The box's configuration becomes `{ paper, ribbon }`.** `validateConfig` accepts a palette key for each. An empty or
  partial configuration is completed with the palette's first paper and first ribbon, so a box played before this
  change still draws, and so does any caller that sends `{}`. A key not in the palette is refused, naming which, since
  repairing it would mean inventing a color. The keys ride in the box's public play only, never in `gift_box`, and they
  change no price.
- **The form** (the owner chose A): a Wrapping row after the detail row. It shows a live preview of the box at rest in
  the chosen colors, then Paper and Ribbon, each a radio group of 44 px swatches named for a screen reader ("Paper:
  Forest"), with the chosen name beside the label. Both start on a random choice, sent to the play form when the form
  opens, so a giver who touches neither still wraps a colored box.
- **Tinting.** Each frame is rendered as three layers: the paper, the whole box in white; the ribbon, in white, cut out
  where the box hides it; and the shine, in black, which is the light the surfaces reflect. The page combines them in
  linear light with premultiplied alpha: `paper color x paper + ribbon color x ribbon (over it) + shine`. It does this
  once per color pair per sheet and caches the result. A reader who is not the author needs only the frame at rest. The
  author's screen combines the unwrap's frames while the Open button shows. The proofs are
  `03-tinted-layers.png`. Two defects the owner saw in the first proof, washed-out darks and a light fringe on the
  ribbon, were the proof's shortcuts and are fixed here: AgX, a white overlay in screen color, and a paper layer with
  the ribbon cut out of it.

Weighed:
- A free color picker per part: needs a floor on lightness so a box never vanishes, and a validator for any color.
- Fixed pairs: loses the mixing.
- Colors from the box's id: the giver chooses nothing.
- Colors from the gift's flavor: ruled out, since the box would hint at what is inside.
- CSS blends for the tint: they work in screen color, washed out the darks in the proof, and every blend is forbidden
  by `tools/check-effect-blend.mjs`.

## 3. The unwrap: a shake, a pop, a lid thrown off, a burst

**Decided** (the owner chose A for the lid and for the bursts). The owner on the lid: "If we can have the lid sort of
tumbling around as it flies, similar to Steel Chair's trash can lid (but prerendered, of course) that would be very
festive." On the bursts: "confetti for a gift, a puff of smoke (a la fire extinguisher) for a trap". On the smoke's
length: "a full billow that clears over 3s instead of 5 may work? It's less 'burying the trap' and more a fade into
the new effect".

1. **Open is pressed.** The box plays its shake loop for as long as the request is out. It is no longer a fixed 700 ms
   played beside the request.
2. **A refusal, or an answer that never came.** The box settles shut on its rest frame, and the refusal line shows as
   today.
3. **The box is opened.** The box plays its opening frames, and the lid leaves it:
   - The lid is drawn as the tumble loop in the box's colors. It moves on an arc computed in the page, launched within
     a few degrees of straight up, over the post's words and out through the top of the content area.
   - Its speed and angle come from a generator of the lid's own, seeded from the box's id, as Steel Chair's can lid's
     are. Its rule differs from the can lid's, which never leaves through the top.
   - It is gone once past a border, or faded by the arc's end.
4. **The burst, read from the answer's `inside`:**
   - a card is read by its flavor as the instance's rules give it (`became` before `card`);
   - **sweet, and any gear given:** confetti, It's Curtains' (`confettiPieces`, `throwConfetti`), in the paper color,
     the ribbon color, gold and white;
   - **salty:** Steel Chair's puff from the box, a full billow of the content area that clears over 3 s instead of the
     extinguisher's 4 s fade (its 1 s billow and hold are unchanged);
   - **pepperoni:** both, the confetti thrown out of the puff;
   - **a gift that came back** (`did` is `returned`): a small gray fizzle at the box's mouth and no confetti. The box
     opened on nothing.
5. **The gift rises** out of the open box (the card's face or the gear's view, as `Reveal` draws it today), and the
   box fades under it.

- **Reduced motion** is as today: no shake, no lid, no burst. The box goes on the answer and the gift is shown. Forced
  colors draws no puff, as Steel Chair's does not.
- **Every other reader**, a moment and History see the box at rest in its colors, with no control.
- **Where it fills.** The box fills nothing: it sits after the words inside the content area, as now. The lid leaves
  the content area. That is the joke: it is thrown off. It takes no pointer, lasts about a second, and only the opener
  sees it. The puff fills the content area border to border, in a thread and in a spun thread's ORIGIN box alike, as
  Steel Chair's does. Confetti may cross the content area's top border, as It's Curtains' does.
- **It is no obstacle.** The lid, the confetti and the puff take no pointer, are gone within seconds, and make nothing
  inert. Waiting for the puff costs every reader the same, and only the opener has one.

Weighed for the lid:
- B: everything inside a taller slot, the lid arcing aside.
- C: the lid dropping behind the box.

Weighed for the bursts:
- Sweet and gear confetti, and the rest smoke.
- Confetti for every gift.

Weighed for the smoke: a small puff about the box, and the extinguisher's own 5 s billow.

## 4. Sounds

**Decided:** the owner supplies the new ones during the build. The plan names each sound, where it plays and its caption.
Reused as they are:
- `steel-chair-extinguisher-hiss.mp3` for the puff;
- `its-curtains-tada.mp3` for the confetti, unless the owner supplies a present's own.

New:
- **a rattle loop** while the box shakes;
- **a pop** as the lid leaves (a ribbon snapping, a lid popping off);
- **a fizzle** for a gift that came back.

## 5. What each part is

- **Layers.** All of it is Divided World's: the palette, the card's rules, its screens, the art and the sounds. The
  engine gains nothing. `CardPlay.config` and `ConfigFormProps.config`/`onChange` already carry a card's own
  configuration.
- **The masks.**
  - The colors are chosen by the giver and stored on the box's public play. Nothing computes them from the gift, and
    they never move the price. A giver may use them to signal, and a habit of colors may hint at a mask. Both are play,
    a public act of a character (CLAUDE.md, "A response never proves a private fact").
  - The burst plays only on the open's answer, and by then the open Act names what was inside for every reader.
  - The lid's arc is seeded from the box's id, which is public.
  - The page's tinting is the same work for any reader and any box: a color pair's composite and its cache depend only
    on the pair.
- **Ways out.** No new state. The box's ways out stand: the author opens it, or an admin ends it. The shake ends with
  the answer, and an answer that never came ends it as today: the box's open Act is read back, then the box settles
  shut with Open offered again.
- **At a busy instance's scale.** A page holds a box on at most each post in view that has one. Each distinct color
  pair costs one composite of the frame at rest, about 192 x 240 px, and the cache is bounded. The unwrap's frames are
  composited only on the author's screen and only for their own boxes. The puff takes its rungs from the page's one
  ladder as Steel Chair's does, and at most one is in flight per opener.
- **Accessibility.** The swatches are native radios in two named groups. The burst is decoration. The box's words, its
  Open control and its outcome line are unchanged. "An accessible path costs what the obstacle costs" does not apply:
  the unwrap is no obstacle.

## 6. Open

- The palette's names and colors are the session's proposal (`04-wrap-form-mock.png`). The owner may tune them before
  the art task's frames are approved. A change is a data edit while no box is played.
- A sound of the present's own for the confetti, in place of It's Curtains' ta-da, is the owner's to supply or not.
