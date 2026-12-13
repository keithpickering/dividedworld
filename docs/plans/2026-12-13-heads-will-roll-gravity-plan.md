Record, written 2026-12-13.

# Heads Will Roll's gravity: plan

Carries out `docs/plans/2026-12-13-heads-will-roll-gravity-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-heads-will-roll-gravity-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-heads-will-roll-gravity-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape (`headsWillRoll.*` keeps its five keys and bounds): one
release.

**The layers.** Every task is Divided World's content, under `instances/divided-world/ui/heads-will-roll/`. The engine
is not changed.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`). The reference is the session's mock,
`docs/research/2026-12-13-heads-will-roll-gravity/mock/index.html` (its `README.md` says how to build and steer it),
and its pictures: `04-sizes.jpg` (bottom row) and `05-two-suns.jpg` for the system, `07-sky-busy.jpg` for the sky.
The mock's `gravity.ts` is a draft for looking at: it has no glide, no set-downs and a planet that barely travels.
Where this plan differs from the mock, the plan stands.

**Ways out.** The one state this adds to is a word under a head in the middle: it ends by itself within
`ORBIT.sweepSeconds`, or under reduced motion within four set-downs (Task 1's spec holds both).

**The masks.** Nothing here reads a private fact. A head's size and place come from the post's public counts, the
box, the card's settings and a seed from the post's public id, as today.

## Task 1. The orbit

Model: sonnet

**Files:** `instances/divided-world/ui/heads-will-roll/orbit.ts` (rewritten inside its public surface),
`instances/divided-world/ui/heads-will-roll/orbit.test.ts` (the builder's, rewritten with it: the cases about suns
drifting, walls, parking and rings go, since what they held is gone; the cases about mass, the reel-in, the tab and
stack order and the same seed stay).

Boundary: instances/divided-world/ui/heads-will-roll/orbit.ts

Spec:

Unchanged, exactly as on main: `OrbitSettings`, `ReelSettings`, `HeadSpec`, `AreaBox`, `ProjectedHead`, `headMass`,
`reelSeconds`, `byMass`, `ORBIT.defaults`, `ORBIT.mostStep` (0.05), `createOrbit(initial, options)` and its `seed` and
`settings` options, and `Orbit`'s `setHeads`, `setBox`, `setSettings`, `step`, `project`. `project()` still returns
every head in tab order (`byMass`), each `x`, `y` the center in the area's px, `size` the laid-out size, `scale` the
perspective on it (a nearer head's is larger), `depth` larger when farther, `rank` 0 for the farthest up to the
nearest, `angle` the roll and `speed` its screen speed in its own shown widths a second.

Changed or new:

```ts
export const ORBIT: {
  defaults: OrbitSettings & ReelSettings;  // unchanged
  mostStep: 0.05;
  planetHeight: 0.56; planetWidth: 0.3; planetMost: 240;  // the planet's size: shares of the box, and a ceiling in px
  fall: 0.8;            // the power sizes fall away by
  least: 18;            // the least a head is, px
  reactSize: 26;
  rival: 0.6;           // the share of the planet's mass that puts a head in the middle beside it
  sweepSeconds: 32;     // a middle head's trip round
  settleSeconds: 1.2;   // a glide to a new path is over by then
  mostGlide: 16;        // the most a head's drawn center moves in one step of 1/60 s, px
  mostSpeed: 240;       // the most a moon moves about its hub, px a second in the space
  leastPeriod: 6;       // the least a moon's trip round takes, seconds
  mostTip: 0.21;        // the most a path is tipped out of the flat: height over flat distance
  tolerance: 0.03;
  // and whatever else the orbit needs; `least`, `reactSize` change value, and `perRoot`, `share`, `drift`, `home`, `ringGap`, `mostRingSpeed`, `mostPush`, `ringTolerance` are gone
};
export function planetSize(box: AreaBox): number;
export function headSize(mass: number, react: boolean, box: AreaBox, top: number): number;
export interface Body {
  readonly id: string; readonly mass: number; readonly size: number;
  readonly X: number; readonly Y: number; readonly Z: number;   // the space: X across, Y up, Z deep, px, the origin the box's middle
  readonly middle: boolean;                                      // in the middle (the planet and its rivals), or a moon
  readonly near: number; readonly far: number;                   // its path's nearest and farthest flat distance from what it goes round
  readonly period: number;                                       // its trip round, seconds
  readonly pace: number;                                         // its speed about what it goes round at this moment, px a second in the space
}
export interface Orbit {
  // setHeads, setBox, setSettings, step, project as today
  bodies(): readonly Body[];                 // tab order
  hub(): { readonly X: number; readonly Y: number; readonly Z: number };  // what the moons go round
  setDown(n: number): void;                  // the n-th still places (n whole, 0 or more)
}
```

*Sizes.* `planetSize(box)` is `min(planetHeight x height, planetWidth x width, planetMost)`, never under `least`
(a box with no width or height gives `least`). `headSize(mass, react, box, top)`: the React head is
`min(reactSize, planetSize(box))`; a kind is `planetSize(box) x (mass / top) ^ fall`, never under `least` and never
over `planetSize(box)` (so a `top` of 0 or under `mass` gives the planet's size). `top` is the heaviest kind's mass.
Inside the orbit every head's `size` is this, with `top` the heaviest kind on the post.

| box | mass | top | react | size |
| --- | --- | --- | --- | --- |
| 640 x 250 | 9 | 9 | no | 140 |
| 640 x 250 | 5 | 9 | no | 87.49 (140 x (5/9)^0.8) |
| 640 x 250 | 1 | 9 | no | 24.14 |
| 640 x 250 | 1 | 40 | no | 18 |
| 640 x 250 | 0 | 9 | yes | 26 |
| 320 x 480 | 4 | 4 | no | 96 |
| 2000 x 1000 | 7 | 7 | no | 240 |
| 100 x 30 | 3 | 3 | no | 18 |
| 100 x 30 | 0 | 3 | yes | 18 |

*The middle.* With kinds on the post, the middle heads are: the heaviest kind (first in `byMass`), and each next kind
in `byMass` order whose mass is at least `rival` times the heaviest's, up to `settings.suns` heads in all (rounded,
at least one). The React head is a middle head only when it is the post's only head. Every other head is a moon.

*Where things go round.* Flat distance is distance in X and Z alone. A middle head goes round the origin: `near` and
`far` are its flat distances from the origin. `hub()` is the middle heads' center of mass (their masses, each at
least 1): a lone planet's own place, and for a pair the origin, to within 1 px. A moon goes round `hub()`.

*The laws,* for every head while no glide is running (from `settleSeconds` after the last `setHeads`, `setSettings`
or `setBox`, and from the first step of a new orbit):

1. Its flat distance from what it goes round stays within `[near, far]` (to `tolerance`), and over one `period` it
   comes within `tolerance` of both.
2. Equal areas: `x * dz/dt - z * dx/dt`, with `(x, z)` its flat offset from what it goes round, keeps one value all
   the way round, to `tolerance` of its mean. So it is quickest at `near` and slowest at `far`.
3. `pace` is its measured speed about what it goes round, in X, Y and Z, to 5%.
4. Its height above what it goes round is at most `mostTip` times its flat distance.
5. A middle head's `period` is `sweepSeconds`. The moons' periods follow one law: `period / ((near + far) / 2) ^ 1.5`
   is the same for every moon on the post (to 1%), no moon's `period` is under `leastPeriod`, no moon's `pace`
   passes `mostSpeed`, and the law's constant is the least that holds both.
6. Moons in `byMass` order have `far` points that never decrease: heavier moons are nearer and the React head is
   farthest out.
7. Where the box is 640 x 250 and the post holds one planet of count 9 and moons of counts 3, 2, 1 and 1 and the
   React head, every moon's path is an ellipse and not a circle (`(far - near) / (far + near)` is at least 0.08 and
   at most 0.4), every moon's `near` is past the planet's half size, and the outermost moon's `far` is at least 45%
   of half the box's width (the planet's own loop takes the rest).

*Always,* gliding or not, at every step of any size up to `mostStep`, for any box from 240 x 120 up (the tests use
320 x 200, 640 x 250, 640 x 900 and 1100 x 300), any seed, `suns` 1 to 4:

8. Inside: every head's drawn box (`x` and `y` plus and minus `size x scale / 2`) lies inside the area.
9. No jump: in a step of 1/60 s no head's drawn center moves more than `mostGlide` px, including the step after
   `setHeads` or `setSettings` changes who is in the middle, a count, or which kinds are there. (`setBox` is a
   resize and places at once; a head new to the post starts on its path.)
10. Two middle heads' centers are never nearer in the space than half the sum of their sizes.
11. The same seed, heads, box, settings and steps give the same `project()` and `bodies()`; heads that are not
    stepped do not move; `project()` of no heads is empty.

*No word stays covered,* for `suns` 1 and 2, boxes as above, while no glide is running: over any `sweepSeconds` of
steps, every point of the area has a moment when no middle head's drawn disc (center `x, y`, radius
`size x scale / 2`) is over it.

*Set-downs.* `setDown(n)` puts every head in its n-th still place, which depends only on the seed, the heads, the
box, the settings and `n` (not on steps taken before). In every set-down: law 8 holds; no head's drawn center is
inside the drawn disc of a head with a higher `rank`; `bodies()` gives each head the `pace` it would have moving
there (more than 0 for every head on a post of two or more heads). For `suns` 1 and 2 and any `n`, every point of
the area is clear of the middle heads' drawn discs in at least one of set-downs `n`, `n + 1`, `n + 2` and `n + 3`.

The camera (how far the disc of paths is opened for a box, the perspective) and how the moons' paths are spread,
turned and tipped are the builder's, inside the laws above and by eye against the pictures: the disc is opened as far
as the box's height allows, and the far points are spread from just past the middle out to the box's sides.

Decided readings: a `period` is the head's real trip time (after it, the head is back where it began about what it
goes round); law 9 holds a head's center before a change against its center one step after it, and skips a head new
to the post; a middle head's offset is from the origin and a moon's from `hub()`, velocity included; `hub()` during a
glide is not promised; equal masses go by id, as `byMass` has them, and `suns` is rounded to the nearest whole;
"covered" is strictly inside a disc; a set-down is the same whatever changes led to its heads and settings, in place,
size, scale, depth and rank (roll and speed are not promised); `setDown` on a post with no heads, or with an `n` that
is not whole, is not promised.

Acceptance: `instances/divided-world/ui/heads-will-roll/orbit.acceptance.test.ts`

## Task 2. The sky

Model: inline

**Files:** `docs/research/2026-12-13-heads-will-roll-gravity/space.py` (its `README.md` gains a section, "The
build"); `instances/divided-world/ui/heads-will-roll/art/` (new: `space.webp`, `stars.webp`, `licenses.json`);
`instances/divided-world/ui/heads-will-roll/art.test.ts` (new, the builder's).

Acceptance: by eye: in the PR, the two pictures under a post's words beside the session's `07-sky-busy.jpg`. The
owner checks that the clouds show several colors and the words read easily over all of it.

- Run `space.py` as it stands into the art folder (`pip install numpy pillow` in a scratch venv, `python -I`): the
  sky 1280 by 720, the stars 1280 by 720 on a clear ground.
- The builder's test holds: every file in `licenses.json` and no other in the folder; each picture's size; in
  `space.webp` at most 1% of pixels have a relative luminance over 0.162 (4.5 to 1 under `#f2f5ff`; the faint stars
  are the 1%); `stars.webp` is clear in at least 97% of its pixels; the folder is at most 60 KB.
- `licenses.json` in the shape `instances/divided-world/ui/present-for-you/art/licenses.json` has.

## Task 3. The screen

Model: sonnet

**Files:** `instances/divided-world/ui/heads-will-roll/Effect.tsx`, `heads-will-roll.css`, `words.ts`, and their
tests (`Effect.test.tsx`, `words.test.tsx`); `instances/divided-world/ui/heads-will-roll/HeadsWillRoll.board.stories.tsx`
(new); `e2e/season-two-cards.spec.ts`.

Acceptance: by eye: the new stories `Busy` (counts 9, 5, 3, 2 with one an Overreaction, 1, 1, 1), `Quiet` (3 and 1),
`Rivals` (9 and 8, then a button that makes it 9 and 4), `Phone` (320 wide) and `ReducedMotion`. The owner checks
that nothing bobs or turns sharply, that a head visibly speeds up near the middle, that the planet's loop clears
every word, that a count change glides, and that the reduced-motion set-downs read as a cut and not a slide.

- **The orbit's new surface.** `Effect.tsx` reads sizes from `project()` as today. `movingSpeedOf` keeps reading
  `bodies()`'s `pace`. Nothing in it names a sun or a ring.
- **Still screens.** Where the heads stand still today (`calm`), call `orbit.setDown(0)` and paint. Under reduced
  motion (not History's `still`), while the post is in view and not covered, a timer calls `orbit.setDown(n)` with
  `n` one more every 10 seconds and paints; it stops off screen and when covered, as the frame loop does. A reel
  running on a head when a set-down lands keeps running: the head moves, the bar goes with it.
- **The sky.** `.dw-hwr-ground` draws `space.webp` (`center / cover` over today's navy, which stays as the color
  until the picture loads) and, in a child or pseudo-element, `stars.webp` repeating sideways and sliding one
  picture's width in 240 seconds by `transform`, paused when `calm`, off screen or covered. Today's eight dot
  gradients go. No blend mode (`tools/check-effect-blend.mjs`). Forced colors keeps today's plain ground with no
  pictures; a redrawn post keeps its `GroundLayer` stars.
- **The words.** In `LENS_REPORT` and in `describeWords`, the sentence "With reduced motion the heads stand still
  and every press reels in." becomes "With reduced motion the heads do not glide: they are set down in new places
  every 10 seconds, and every press reels in."
- **The emoji's share.** `FONT_SHARE` is checked by eye at 240 px and at 18 px: the emoji fills its head at both
  and its target (`::after`, 9 px out) still gives an 18 px head a 36 px target.
- **The browser test.** `e2e/season-two-cards.spec.ts`'s Heads Will Roll cases keep what they hold (inside the
  borders at each width, a catch, over ink, touch); their fixtures are re-read against the new sizes.

## Review focus

- A post whose counts change often (a busy thread): every change starts a glide of `settleSeconds`; changes arriving
  faster than that must chain from where the heads are, never restart from a path they have not reached.
- A box under 240 x 120 (a one-line post in an ORIGIN box): the inside law holds at every size, but the loop that
  clears the words may not fit; what a reader sees there, and whether the planet's size should fall further.
- `suns` 3 or 4 with that many rivals: the spec holds them inside and apart, and promises the clearing loop only for
  1 and 2.
- A moon behind the planet cannot be pressed for a moment, and under Whoops! ink the heads lie over the ink: that a
  hidden moon's larger target (`::after`) does not take presses through the planet.
- Many Heads Will Roll posts on one page: each steps only in view, and each draws two 1280 x 720 pictures; their
  decode cost and memory on a phone.
- The 10 second set-down timer under reduced motion beside a screen reader: a set-down must move no focus and
  announce nothing.
- The planet over a link in the words: the link is unpressable for part of each 32 seconds, by design; that the
  focus ring of a link under a head is still visible to a keyboard reader.
