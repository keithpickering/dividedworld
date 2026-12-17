Record, written 2026-12-13.

# Tune It Out, rendered: the set as a thing you could touch

A design session made with the owner. Each decision below is the owner's answer to a question put to them. The plan is
`docs/plans/2026-12-13-tune-it-out-renders-plan.md`, and the session's proofs are in
`docs/research/2026-12-13-tune-it-out-renders/README.md`. It surveys:

- the card's design (`docs/plans/2026-11-27-season-two-cards-design.md`, section 4) and its channels' roll
  (`docs/plans/2026-11-29-tune-it-out-channel-roll-design.md`);
- the set today (`instances/divided-world/ui/tune-it-out/Cover.tsx`, `Dial.tsx`, `tuning.ts`, `tune-it-out.css`,
  `style.test.ts`);
- the renders whose pipeline this follows (`docs/plans/2026-12-06-kick-me-renders-design.md`,
  `instances/divided-world/ui/kick-me/art/`);
- the instance's coin (`instances/divided-world/ui/card-back/coin.py`).

The owner, opening it: "Trying to think about post effects that are still lacking in skeuomorphism. Tune it Out has
brown-ish knobs but they are pretty webby other than that. Maybe with blender we can prerender some knobs and a
background for the knobs, almost more like an old VST guitar pedal or something." And, shown the first draft: "I like
your direction a lot including the way you're thinking with your bullet points. I think a speaker grille is a good idea.
A badge could be a gold/bronze version of the card back coin, or similar, if we want to add one. Let's go ahead and
design this".

## 0. Where it starts

- **The set is drawn by the stylesheet.** The panel is a brown gradient, each knob a radial gradient with a notch, the
  lamp a red dot with a glow, the names live text, and the screen a black box under a vignette and scan lines.
- **A dial is a slider** that turns by a drag round it, the wheel and the keys, each by the same steps
  (`tuneItOut.step`, 0.008; the range is `tuneItOut.turns`, 1.5 turns). Its element turns by an inline `rotate`.
- **The set's size.** The row is at least 14rem while the set is up, 22rem on a phone (600px and under), where the
  panel lies under the screen as a strip 6.75rem high. Beside the screen the panel is 7rem wide and as tall as the row.
- **The reveal.** At the lock the roll catches, the picture wobbles, and over 0.6 s the panel slides away while the
  screen grows to the whole row; the picture is drawn where the post is, so it becomes the post without a jump.

## 1. The scope: the whole set

**Decided** (the owner chose the recommendation, "Whole set"): the panel and the screen, in one design and one plan,
so the set reads as one object.

Weighed:
- The panel only, with the screen left a flat black box: half a television.
- One design in two plans, the panel first: nothing is waiting on the panel, so nothing is gained by the split.

## 2. The method: pictures with the light held still

**Decided** by the first draft, which the owner approved ("I like your direction a lot"). Blender renders each piece
straight on, with one light from the upper left, where a page's shadows say the light is. One unit is one CSS pixel.

- **A knob is two pictures.** A picture that is turned turns its light with it, which is what makes a drawn knob look
  pasted on. So the knob's body (fluted Bakelite, a skirt, a spun brass cap, its shadow on the plate) is a strip of
  frames across one flute: the knob has 12 flutes, so it looks the same every 30 degrees, and 15 frames cover that
  span at 2 degrees apart. The page shows the frame for the dial's angle. The highlights stay where the light is and
  the flutes go by under them. The pointer (a black line on the cap, a cream tooth on the skirt) is flat paint, so it
  is a second picture that the page turns with the slider's own element, as it turns the knob today.
- **What must fit any post repeats or is cut.** The veneer's noise is sampled round a circle, so its picture repeats
  along the panel. The bezel is rendered once and cut in nine: its corners keep their size and its sides stretch. The
  grille is cut in three down its length, and its rows of slots repeat.
- **What changes is a patch.** The lamp lit is the same spot rendered again, with the red it throws on the plate,
  feathered at its edge and faded in over the unlit lamp.
- **Nothing blends** (`tools/check-effect-blend.mjs`): every picture is plain alpha over what is under it.

Weighed:
- A knob as one picture turned by the page: its highlight spins, which is the look this design is leaving.
- A strip of a full turn (180 frames): the same picture as 15 frames and a turned pointer, at twelve times the bytes.

## 3. The panel

**Decided** in the drafts (`03-whole-set.png`) and the answers below.

- **The cabinet's side is walnut veneer**, repeating along the panel's length.
- **The control plate** is brushed champagne gold over its own shadow, one fixed size, with four screws. On it: a ring
  of ticks round each dial, the dials' names and the lamp's, and the lamp, a faceted red jewel in a chromed bezel.
- **The ticks are a full circle of even marks.** A dial is a turn and a half over its range, so a scale with ends would
  lie about where its ends are.
- **The names are in the picture, at the size they are today** (10px capitals, where the first draft had 7.6), set in
  Barlow Condensed SemiBold (`instances/divided-world/ui/fonts/`, SIL Open Font License; lettering in a picture is not
  the font). Each slider's `aria-label` carries its name, as today, and the name's own element stays in the page,
  shown only where colors are forced (section 6).
- **A speaker grille** (the owner: "I think a speaker grille is a good idea") stands under the plate: the plate's
  metal with rows of slots over dark cloth, as tall as the room under the plate.
- **The badge is the instance's coin, struck in gold and bronze** (the owner: "A badge could be a gold/bronze version
  of the card back coin"): the board half above in gold, the glass half below in bronze, the seam between them and a
  dot in each. It sits on the grille's cap.

### 3.1 Room for the grille

**Decided** (the owner chose the recommendation, "Raise the minimum to 19rem"): a set beside its screen is at least
**19rem** tall, where it was 14rem, so the grille and the coin are on every set. A short post under the card takes
about 80px more of the thread while it is covered, and returns to its own height at the reveal, as now.

Weighed:
- 14rem, with the grille only where a post is already tall: many sets would never show the badge.
- 14rem, with everything shrunk to fit: the dials' surroundings cramped and the names smaller, against section 3.

### 3.2 On a phone

**Decided** (the owner chose the recommendation, "Coin on the plate, no grille"): the strip under the screen stays
6.75rem, so the screen keeps its height, and the set stays at least 22rem. The phone's plate carries the coin itself,
under the lamp and its name, between the dials. There is no grille on a phone.

Weighed:
- A taller strip with a row of slots: the screen loses about 44px, or the set grows past 22rem.
- The controls alone: the phone's set would have no badge.

## 4. The screen

**Decided** (the owner chose the recommendation, "As drafted"): a charcoal plastic mask with a gold bead round it,
14px thick with rounded corners, laid over the edge of the picture, with the shadow it throws on the glass. It hides
that margin of the post's picture while the reader tunes, as the vignette darkens it today, and the reveal gives it
back.

Weighed:
- Thinner and squarer (about 8px): hides less, and reads as a monitor.
- The walnut carried round the screen as a cabinet front: the most like a television, at about 22px of the picture.

With it (the owner: "Stands as written" to the summary these were put in):

- **The glass's shine is rendered**, as a white highlight in plain alpha stretched over the screen. The scan lines
  stay, and the vignette is lightened, since the bezel now shades the edge.
- **The status words and a clip's subtitles move up 14px**, clear of the bezel.

## 5. The reveal

**Decided** ("Stands as written"): its timing and its steps are unchanged. The bezel and the shine fade with the
vignette while the screen grows, and the panel slides away with its plate and grille. Under reduced motion it is the
crossfade it is today. The picture is still drawn where the post is.

## 6. Reaching it

**Decided** ("Stands as written").

- **The slider is the element it is today**: one focusable circle that turns, with its role, its value and every way
  of turning it. It is 48px on both layouts (today 44 beside the screen, 48 under it), so the search costs the same by
  any input (CLAUDE.md, "An accessible path costs what the obstacle costs").
- **The focus ring goes outside the ticks and gains a dark ring inside it.** Today's ring is cyan (#19e3ff) on dark
  wood. On the gold plate cyan alone is about 1.5 to 1, under the 3 to 1 a focus ring is held to. So the ring is two:
  a dark ring (#120b05), which carries the contrast against the plate, and the cyan ring round it, which keeps the
  game's focus color.
- **Where colors are forced, every picture is dropped** and the set is drawn as it is today: the knob and its notch,
  the lamp and the panel in system colors, and the names as live text.
- **Nothing else changes for a reader**: the caption is still the set's status, the row is still inert under the
  cover, and the way through is still the lock.

## 7. The art

**Decided** ("Stands as written").

- **One set of pictures at 3 px a unit**, so a phone's screen is not upscaling it; about 300 KB in all. The pictures
  are the stylesheet's, so a page fetches them once, when its first set is drawn, however many sets it holds
  (CLAUDE.md, "Weigh a design at the scale of a busy instance").
- **Where it lives.** `instances/divided-world/ui/tune-it-out/art/`, with a `manifest.json` (the numbers the page
  needs: the strip's flutes and frames, each picture's box and cuts) and a `licenses.json` entry (Divided World, CC0
  1.0), as the Kick Me sign's art is kept. The scripts that make it are `tune-set.py` and `pack.py` in the session's
  research folder.
- **The card's own picture is left as it is.** It shows brass dials on a wooden panel, which this set still is.

## 8. Ways out, the masks, the layers

- **Ways out.** No state is added. The set's way out is its lock, as it was.
- **The masks.** Nothing is computed from a private fact: the pictures are the same for every reader, and the frame
  shown is the reader's own dial.
- **The layers.** All of it is Divided World's content, under `instances/divided-world/ui/tune-it-out/`. The engine is
  not touched and learns nothing of the instance.
- **The database.** No migration and no setting.

## 9. Out of scope, named

- **A sound for a dial's turn** (a click or a detent). Put to the owner as an addition and not taken.
- **Anything that changes how hard the search is**, such as a lamp that warms as the dials come close: a rendering
  change must cost the reader what the set costs today.

## 10. Open

- Nothing is open. The exact look of each piece is judged by eye in the build (the plan's Tasks 1 and 4).
