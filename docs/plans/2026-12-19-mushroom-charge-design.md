Record, written 2026-12-19.

# The banner toy's mushroom: a charged jump and a turn in the air: design

Asked for by the owner on 2026-12-19. It continues `docs/plans/2026-12-07-fan-site-banner-design.md`, whose sections it
names by number (the hold is its section 18, the launch its section 19). The plan is
`docs/plans/2026-12-19-mushroom-charge-plan.md`.

## 0. What the owner asked

The owner, 2026-12-19:

- "When holding down a mushroom for more than a couple seconds, it begins flashing (power up noise - transform from
  existing ones?) and squashes down a bit. On release it does a 2x jump (smb2 style)."
- "After a jump, if a mushroom is tapped in midair, reverse its hspeed (a way to turn around). Only works once per
  jump."

The owner left the details to the session ("Lmk if any questions, otherwise go ahead"). Each choice below that the owner
did not state is listed as a design question in the PR, with the number that would change if the owner wants another.

## 1. The charge

**A hold that lasts `CHARGE_MS` (2000ms) charges the mushroom.** The hold is section 18's: a pointer or Space or Enter
held on a standing or walking mushroom freezes it where it is. From the moment it has been held `CHARGE_MS`, it is
*charged*: it flashes, it squashes, and the power-up sound plays once. Nothing else changes while it waits: it is still
a held mushroom to the others (walkers turn at it, a faller perches on it), and it collects no coin.

The hold's clock is counted in the world's own steps (body.ts's `heldMs`), as the rise, the perch and the respawn are,
so the world stays pure and the tests step it. So a held mushroom needs frames until it is charged; a charged one, like
a held one before, needs none. While the banner is out of view or the page hidden, no frames run, so the clock does not
run either; a hidden page ends every hold anyway (section 18).

Weighed and set aside: *the clock in Toy.tsx, from event times* (the tap is judged so), which would leave the world a
state it could not step, and a test that cannot drive the charge without a real timer.

**Flashing.** The SMB2 charge flashes the character's palette. The charged mushroom alternates between its own
coloring (art.ts's `BANNER`) and the site's lit coloring (`LIT`, the thread icon's gold cap and red spots) every
100ms. It is drawn as a second picture over the first in the mushroom's button, shown on alternate beats by CSS, so the
frames loop need not run for it. The toy is not mounted where motion is reduced (Toy.tsx's caller), so no reduced-motion
path is needed; the flashing area is the mushroom's drawing, about 31 by 26 px, far under the small-area bound for
flashes.

**Squash.** The charged mushroom is drawn squashed by `CHARGE_SQUASH` (0.15) of its height and widened by the same
spread as a landing's squash (section 13), from its foot. A mushroom perched on it is drawn sunk by as much, as on a
squashed one now. The box does not change: the squash is a drawing, as section 13's is.

**The sound.** The owner asked whether the power-up could be made from the toy's own sounds. It is: a new slot,
`banner-toy.charge`, plays the item's rise (`banner-toy-rise.mp3`, the stepped pulses) at three times its rate, a fifth
above the rise as a mushroom comes out of a block (which plays at twice), so it is short and bright. Captioned
"Mushroom powers up", on the interface bus with the toy's others, incidental. No new file. If the owner hears it and
wants another, a derived file or a new sound is a follow-up; it changes only the slot.

## 2. The charged jump

**Let go once charged, it jumps at `SUPER_JUMP`, twice a jump's height.** "2x jump" is read as twice the height, as
SMB2's charged jump is roughly: `SUPER_JUMP = JUMP * √2`, so its apex is 5 tiles to a jump's 2.5. Weighed: twice the
speed, which is four times the height (10 tiles), out of any banner. It keeps the speed across it was held with: a
walker sails on the way it faced, a stander goes straight up and lands standing. The jump sound plays, as for a jump.

A tap is judged as before: a release within `TAP_MS` is a press. A release after `CHARGE_MS` is always a charged jump,
so the tap and the charge never meet.

**Only a release jumps.** A hold that ends any other way (a cancelled pointer, a lost capture before the release, the
key's button losing focus, the page hidden, a new level) ends as a long hold does: it resumes, uncharged, with no
jump. A charged jump the player did not let go of would be a jump in a hidden page.

**A launch takes the charge.** A block bumped under a held mushroom launches it (section 19) and ends its hold; a
charged one is launched the same, at `LAUNCH`, and its charge is gone.

**High.** A charged jump's apex, 5 tiles and the box's 1.6 over it, is about 106px over the banner's foot. On a banner
shorter than that the mushroom passes out of the top and comes back down, as the games' sprites do. Nothing in the
toy's world has a ceiling today, and none is added. Open sky coins already reach the banner's top (section 14).

## 3. The turn in the air

**A press on a mushroom in the air reverses its speed across, once in each stretch in the air.** A jumping or falling
mushroom moving across takes one press: its speed across flips, its speed up is kept. Then it takes no more presses
until it is on the ground again (standing or walking); the next stretch in the air gives it another. A bounce off
another mushroom's top is a new jump, so it gives a new turn too.

"After a jump" is read as any time in the air: up or down, after a jump, a charged jump, a launch, a bounce, or a walk
off a ledge. A mushroom going straight up (a stander's charged jump, a stander launched) has no speed across to turn,
so it takes no press and its turn is not spent.

**It acts at once.** A press on the ground acts on release (section 18), because a hold means something there. In the
air there is no hold, so the turn is made on the pointer down or key down, the moment the player presses, and the
click that follows does nothing more. A click with no pointer or key before it (a screen reader's activation) turns it
too, as it presses one on the ground.

**What takes a press.** Today a mushroom takes a press only while it stands or walks, clear of the banner's content
(section 11), and a press elsewhere reaches what is under it. Now one in the air takes a press while it has its turn,
moves across and is clear of the content; once turned, presses pass through it again. A rising, perched or gone one
takes none, as now. The multi-click guard (section 18) covers the presses that chase it.

**No sound.** The turn is the sound's absence; the games' turnarounds have none.

## 4. What it changes in body.ts and world.ts

- `Body` gains `heldMs` (while held, how long, in ms of steps) and `turned` (while in the air, its turn is spent).
  Neither is set on any other body.
- `grab` starts `heldMs` at 0. A held body's step counts it up and moves nothing. `charged(b)` is true from
  `CHARGE_MS`.
- `letGo(b, l, tap)` jumps a charged body at `SUPER_JUMP` with its old speed across; an uncharged one as now.
  `cancel(b)` is new: a held body resumes as from a long hold, charged or not; any other is the same body.
- `press(b, l)` in the air turns it, as section 3 says.
- A landing clears `turned`, and a bounce gives a body without it.
- world.ts's `pressable` adds the air (section 3); `squashOf` adds the charge; `busy` holds while a held mushroom is not
  yet charged; `step`'s events gain `charged`, the ids whose hold reached `CHARGE_MS` that step, once per hold; the
  launch drops `heldMs`; `cancel(w, id)` wraps body.ts's.

## 5. The rules this touches

- **No player is ever stuck.** Charged is a state a mushroom can be put in. Its ways out are section 18's for a hold,
  each of which ends it: the release (a charged jump), and the cancel, focus loss, hidden page and new level (resume).
  The turn adds no state that lasts: landing ends it.
- **An accessible path costs what the obstacle costs.** Space and Enter hold as a pointer does, so a key charges and
  jumps in the same time; the turn is a key down as it is a pointer down. A screen reader's bare activation presses and
  turns; it cannot hold, so it cannot charge. The toy is an Easter egg with no goal a charge is needed for.
- **The fiction may lie; the log never does.** Nothing names the toy; the caption says what the sound is.
- **The masks.** Nothing is sent or kept. The toy is the page's alone.
- **The layers.** Divided World's alone: `instances/divided-world/ui/fan-site-toy/` and `sounds.ts`. No engine
  change.
