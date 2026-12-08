Record, written 2026-12-06.

# Kick Me, rendered: a cardboard sign that takes every kick

A design session made with the owner. Each decision below is the owner's answer to a question put to them. The plan is
`docs/plans/2026-12-06-kick-me-renders-plan.md`, and the session's proofs are in
`docs/research/2026-12-06-kick-me-renders/README.md`. It surveys:

- the card's rules (`instances/divided-world/cards/kick-me.ts`) and its design
  (`docs/plans/2026-11-20-refund-outcome-design.md`);
- its effect today (`instances/divided-world/ui/kick-me/Effect.tsx`, `kick-me.css`);
- the present's renders, whose pipeline this follows (`docs/plans/2026-12-05-present-renders-design.md`,
  `docs/research/2026-12-05-present-renders/present.py`, `instances/divided-world/ui/present-for-you/sheets.ts`);
- where a play's Act is written (`place_cast`, last defined in `supabase/migrations/0463_giftbox_gives.sql`), how a
  post's reaction counts reach the page (`reaction_tallies`, `engine/ui/thread/tallies.ts`), and how a blind post
  withholds them (`supabase/migrations/0358_blind_totals.sql`, `blindPlaysOf` in `engine/ui/cards/plays.ts`).

The owner, opening it: "Let's try to do a model for "Kick Me". This could look like real cardboard, and we may see what
other opportunities exist for more animation or realism while we're there. One note I had in the past is the
footprints on the sign seem like they've already been kicked. We should have a pristine sign at first - have
footprints land on it sloppily as it is "kicked", without any precise positioning (random element). Have the sign
visibly more crumpled, stained with dirt splotches, roughed up from each kick. Use a font that is a real handwritten
scrawl."

## 0. Where it starts

- **The sign is a drawing.** `Sign` in `Effect.tsx` is an SVG: a cardboard polygon, faint corrugation lines, "KICK ME"
  in hand-drawn strokes (no font), two tape rectangles, and one boot print along the bottom edge per kick the sign
  will hand back. The first `handedOut` prints are crossed out. So a fresh sign already shows three prints: the note
  the owner had.
- **A kick, in the rules,** is one of the first three Salty casts landed on the post while the sign is up. Each is
  handed back to its caster (`refunds: { flavors: ['salty'], count: 3 }`), and the cast's Act names the sign's play in
  `handedBack`. The page counts them into `CardPlay.handedOut` (`engine/ui/cards/plays.ts`).
- **The sign's other job** is its Gimmick: each heat or groan vote on the post pays its author one vote more. Nothing
  on the sign shows it today.
- **Where it sits** stands and is kept: a layer over the post's content area, the sign taped across the area's top
  border a third of the way in from the right, at most 40% of the area's width and at most 160 px. The area's top
  padding grows so no word sits under it. It fills nothing on purpose: a sign slapped on the post's back breaks the
  frame.

## 1. What marks the sign

**Decided** (the owner chose the recommendation): **casts boot, votes dirty.**

- **Each kick** (each refunded Salty cast) stamps a boot print and crumples the sign one stage further. A fresh sign
  is pristine, with no prints.
- **Each heat or groan** that lands while the sign is up adds a dirt splotch, smaller than a print. At most **12**
  splotches are drawn, so a pile-on maxes out. The cap is a number in the instance's code that the owner may tune.
- **Which kinds are a boo:** a tally kind whose quadrant is one of the Gimmick's (`kickMe.gimmick.quadrants`,
  `excitedNegative` and `boredNegative`), read from the instance's reactions (`instances/divided-world/reactions.ts`:
  tomato, vomiting, cursing, thumbs-down; facepalm, eye-roll, crickets, yawn) and from the post's own local kinds
  (`localKindsOf`). A kind with no single quadrant is not counted. The splotches are a drawing of the boos, never the
  payout: the log and the settlement are unchanged, and they stay the truth about what was paid.

**Counting only the boos since the sign went up** (the owner chose the recommendation: "Record the count at taping"):
the page knows only each post's total counts, not when each reaction came, and a reaction is never withdrawn. So
**every play that lands on a post records the post's public reaction counts at that moment** in its Act's payload
(`tally`, `{ kind: count }`). It is an engine change, usable by any later card. The sign draws a splotch for each boo
in the growth since its own play: the sum over boo kinds of `now - then`, never below zero.

- **A blind post.** A play that lands while the post's totals are withheld (a live `totals` veil, 0358) records no
  `tally`. Recording it would publish counts the veil hides. A sign taped then draws no splotches for its whole life,
  prints only. It is a rare corner, and it is honest.
- **A reader the counts are withheld from** (a veil that went up after the sign) is given no current tally. Their
  sign draws no splotches while the veil is up, so the drawing never shows what the counts hide. The author and the
  veil's caster, who see the counts, see the splotches.

Weighed:
- Only the three casts: simplest, but the sign's Gimmick leaves no mark.
- Every negative vote is a kick with a print: the most literal kick, but unbounded, and the three refunds leave no
  mark of their own.
- Counting every boo on the post, with no engine change: a sign taped on a post that had already bombed would start
  out dirty, against "a pristine sign at first".

## 2. The method: painted through the render

**Decided** (the owner chose the recommendation, then approved the proof `02-proof-stages.png`).

- **Blender renders the sign's shape and light; the page paints its surface.** For each crumple stage, and each
  frame of a kick, the render script writes:
  - `shade`: the sign as white matte board, lit, with coverage in its alpha;
  - `uv`: where each pixel lies on the flat sheet;
  - `tape`: the tape alone, the sign held out;
  - `shadow`: the sign's and the tape's shadow on the post.
- **The page paints the flat sheet** and then wraps it over a frame:
  - the sheet is the cardboard with the lettering, one image shipped as art;
  - on it, a boot print for each kick, and a splotch for each boo;
  - each pixel then samples the sheet where `uv` says, and is multiplied by `shade` in linear light;
  - the shadow goes under it and the tape over it.

  So a print lands anywhere, at any angle, bent over the folds and lit like the board, with no render per spot.
- **The randomness is public and the same for every reader.** Print `k` is placed from a generator seeded with the
  sign's play id and `k` (`rng(seedOfIds([play, 'kick', k]))`), and splotch `j` from the play id and `j`. Each kick
  picks a spot anywhere on the sign, an angle, a size, a sole, a pressure that leaves parts of the print faint, a
  drag, and a spray of grit. A print may run off the sign's edge. Every post's sign differs, and every reader of one
  post sees the same sign.
- **The crumple is the same on every sign**: one fixed shape per stage, rendered once. Only the prints and the dirt
  vary.

Weighed:
- Flat stickers laid over crumple stages: simpler, but the prints ignore the folds and the light.
- A few baked variants per stage: the most realistic, but the randomness is a small menu, and the files multiply with
  each kick.

## 3. The sign itself

**Decided:**
- **The font is Gloria Hallelujah** (the owner: "I like E", from `01-fonts.png`). It is by Kimberly Geswein under
  the SIL Open Font License 1.1. It is painted into the flat sheet when the art is made, so no page loads a font.
- **The wear** (the owner: "About right"):

  | Stage | What it looks like |
  |---|---|
  | 0, pristine | a gentle bow, as a board never lies flat |
  | 1, kick 1 | creases, a dent, finer wrinkles |
  | 2, kick 2 | more of each, and the bottom-left corner dog-eared |
  | 3, kick 3 | the corner folded further, and the sign hanging crooked from its right strip, about 13 degrees |

- **The board is real cardboard:** kraft brown with mottling, faint flute lines through the liner, specks, a cut
  edge that is never straight, and a thickness that shows at the rim.
- **The tape is real tape:** translucent, faintly yellow, glossy, with torn ends. It runs across the post's top
  border as the drawing's does.
- **The sign casts a shadow on the post**, rendered, in place of the drawing's CSS drop shadow.

The proof's tape and treads are placeholders. The build draws torn tape and soles that read as boots, and its
frames go to the owner for approval, as the present's did.

## 4. Motion

**Decided** (the owner chose two of four):

- **The kick lands.** When a refunded Salty cast arrives while a reader is watching, the sign takes the hit:
  - pre-rendered frames buckle it from its stage into the next one, pressed in at the middle and springing back;
  - the new print appears at the frame of impact;
  - a puff of grit in the print's mud color flies off it;
  - a thud plays.
- **The tape gives way.** The tape's ends lift a little more with each kick. On the third kick the left strip tears:
  - its outer half stays on the post;
  - the sign drops to hang from the right strip, swinging once past its 13 degrees and settling;
  - a tape rip plays with the thud.

Not chosen: the sign falling off when its 3 days end, and a shudder for each boo. A boo's splotch simply appears.

- **When it plays.** Only for a kick that arrives while the sign is on screen: `handedOut` grows past what this
  mount first drew. A sign that mounts already kicked is drawn still at its stage. A moment, History and the front
  door draw it still.
- **Reduced motion** (the player's Motion setting or the device's) shows the new stage with no frames and no puff.
  The sounds follow the house rule for reduced motion, which issue #1463 asks the owner about.
- **Sounds.** The owner supplies two, as for the present: a kick (a thud on cardboard) and a tape rip. Each is
  measured into `sounds.json` and gets a caption: "Sign kicked" and "Tape tears".

## 5. Where it fills, and what it covers

- **Placement is unchanged:** the same layer, the same right offset, the same width cap.
- **The frame is larger than the sign.** It holds the tape past the sign's sides, the shadow and the hanging
  stage. The manifest says where the sign sits in the frame, and the page places the frame so the sign stands where
  the drawing's did, its middle on the border.
- **No word sits under any stage.** The hanging stage reaches about one sign height lower on its left end. So from
  the first stage, the content area's top padding grows by what the lowest stage reaches below the border, not by
  half the sign. The words never move when a kick lands.

  This is the drawing's rule ("While it is up the area's top padding grows ... so no word sits under it"), kept for
  the deepest stage. The sign covers nothing, so "An obstacle blocks only what it sits on" asks nothing new.
- **It takes no pointer and holds no control.** Its label is unchanged in meaning: "Kick Me sign: N of 3 Salty Moves
  still go back to their players". The prints and dirt are decoration.
- **A spun thread's ORIGIN box** draws it against the box's area, as now. It draws the post's current counts there,
  since the box shares the thread's live store.

## 6. What each part is

- **Layers.**
  - The engine gains two things:
    - every play on a post records `tally` (the migration, `place_cast`, the fake, `CardPlay.tallyAt`);
    - `EffectProps.tally`, the post's current public counts as this reader sees them, or null.

    Neither names an instance.
  - Everything else is Divided World's: the art, the render script, the painting, the effect and the sounds.
- **The masks.**
  - `tally` is the post's public counts at a moment, recorded only when they are public to every reader.
  - `EffectProps.tally` is what the reader's own Reactions row shows, by the same rule (withheld from the same
    readers).
  - The prints' count is the public casts' `handedBack`.
  - The seeds are the play's public id.
  - The painting is the same work for any reader of a post. Nothing reads who reacted or who owns what.
- **Ways out.** No new state. The sign's ways out stand: its 3 days end, or an admin ends it. A kick animation lasts
  under a second and leaves the sign at its new stage.
- **At a busy instance's scale.**
  - The payload grows by one small object per post play: at most the kinds the post has.
  - Each sign in view costs one painted sheet and one wrapped frame, about 430 x 300 px, cached by (play, kicks,
    splotches) in a bounded cache, as the present's tints are.
  - A storm of boos repaints a sign at most once per 500 ms, and not at all past the cap of 12.
  - The kick frames are wrapped only when a kick lands on screen.
- **Accessibility.** The label carries the count. The motion is decoration. "An accessible path costs what the
  obstacle costs" does not apply: the sign is no obstacle.

## 7. Open

- The cap of 12 splotches, the 13-degree hang and the number of kick frames are the session's proposals. The owner
  may tune them when the build's frames are approved.
- Whether the present's and the sign's sounds play under reduced motion is #1463.
