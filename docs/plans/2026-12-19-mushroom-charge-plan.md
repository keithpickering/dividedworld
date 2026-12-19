Record, written 2026-12-19.

# The banner toy's mushroom: a charged jump and a turn in the air: plan

Carries out `docs/plans/2026-12-19-mushroom-charge-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-19-mushroom-charge-acceptance/`; the build lays it as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-mushroom-charge-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code: the `.test.ts` files under `node --experimental-strip-types --test`, as `npm run test:engine`
runs them, and the `.test.tsx` files with `npx vitest run <files>`.
After the last task run `npm run build -- --without-ui` once, with its tail in the PR. No database, bucket or connector
is touched.

Flags: none. One PR, and the toy is whole in it.

**Release order.** No migration and no setting changes shape. One release.

**The layers.** Divided World's alone: `instances/divided-world/ui/fan-site-toy/` and
`instances/divided-world/ui/sounds.ts`. No engine change and no interface added.

**The masks.** Nothing is sent or kept; the toy is the page's alone.

**Ways out.** Charged is a hold, and ends as every hold does (design, section 5): the release jumps, every other end
resumes. The turn lasts one stretch in the air and landing ends it.

## Task 1. The charge, the charged jump and the turn, in the world

Model: sonnet

**Files:**

- `instances/divided-world/ui/fan-site-toy/numbers.ts`: `CHARGE_MS = 2000`, `SUPER_JUMP = JUMP * Math.SQRT2` (apex 5
  tiles), `CHARGE_SQUASH = 0.15`, each with a comment naming the design's section.
- `instances/divided-world/ui/fan-site-toy/body.ts`:
  - `Body` gains `readonly heldMs?: number` and `readonly turned?: true`; the `Mode` comment says what each means.
  - `grab` sets `heldMs: 0`. `tick` on a `held` body returns it with `heldMs + STEP * 1000`, nothing else changed.
  - `export function charged(b: Body): boolean`.
  - `letGo(b, l, tap)`: a charged body becomes `jumping` at `vy: SUPER_JUMP`, `vx: resumeVx ?? 0`, with no `heldMs` or
    `resumeVx`. Otherwise as now, with `heldMs` dropped too.
  - `export function cancel(b: Body): Body`: a held body as `letGo(b, l, false)` gives an uncharged one; any other body
    is the same object. (It needs no level: the resume does not press.)
  - `press(b, l)`: a `jumping` or `falling` body with `vx !== 0` and no `turned` gets `vx: -vx, turned: true`.
  - `tick`'s landing (to `standing` or `walking`) drops `turned`.
- `instances/divided-world/ui/fan-site-toy/world.ts`:
  - `Events` gains `charged: number[]`; `step` starts it empty. `once` pushes a mushroom's id on the step its body goes
    from uncharged to charged.
  - `cancel(w, id)` wraps body.ts's, as `grab` and `letGo` do.
  - `pressable`: a `jumping` or `falling` body with `vx !== 0`, no `turned` and its drawing clear of `r.clear`, too.
  - `squashOf(w, id)`: the larger of the perch's squash and `CHARGE_SQUASH` where the mushroom is charged.
  - `busy`: also true while a held mushroom is not charged.
  - The launch (design section 19 of the banner design) drops `heldMs` with `resumeVx`.
  - The bounce gives the bouncer no `turned`.
  - The header comment gains a line for the charge and one for the turn.
- Existing tests the builder brings along: `body.test.ts` and `world.test.ts` where a case says a body in the air takes
  no press, or that a held one needs no frames (it does until charged).
- The builder's own tests first, in `body.test.ts` and `world.test.ts`: the clock, the charged jump from a walker and a
  stander, the cancel, the turn and its once, the landing and bounce giving it back, `pressable` in the air, the
  squash, the `charged` event once, the launch taking the charge.

Boundary: instances/divided-world/ui/fan-site-toy/world.ts, instances/divided-world/ui/fan-site-toy/body.ts, instances/divided-world/ui/fan-site-toy/numbers.ts

Spec:

Lengths in tiles, times in ms of steps (`STEP` is 1/120 s), as body.ts and world.ts give them now. A `Level` is built as
`{ cols, offset, tiles, start }` with `tiles[row][col]` one of `'ground' | 'block' | 'question' | 'empty'` (level.ts's
`Level` and `Tile` types); row 0 is the ground.

numbers.ts exports `CHARGE_MS === 2000`, `SUPER_JUMP === JUMP * Math.SQRT2`, `CHARGE_SQUASH === 0.15`, alongside the
existing `JUMP`, `WALK`, `GRAVITY`, `STEP`, `TAP_MS`, `LAUNCH`, `SQUASH_DEPTH`, `SQUASH_MS`, `BODY_W`, `BODY_H`, `TILE`.

body.ts exports, beside `start`, `press`, `grab`, `letGo`, `tick`, `step` and the `Body` type:

- `charged(b: Body): boolean`: true when `b.mode === 'held'` and `(b.heldMs ?? 0) >= CHARGE_MS`; false for every other
  body.
- `grab(b)`: a standing or walking body becomes `held` with `heldMs: 0` (and `resumeVx` its old `vx`, `vx: 0`, as
  now). Any other body: the same object.
- `step(b, l, dt)` on a held body: `heldMs` grows by `dt * 1000` (to within one STEP), `x`, `y`, `vx`, `vy` and `mode`
  unchanged. `charged` turns true once `CHARGE_MS` of steps have passed (a hold of 1990ms of steps is not charged; one
  of 2000ms is).
- `letGo(b, l, tap)`:

  | body | tap | result |
  |---|---|---|
  | held, not charged, `resumeVx` 0 | false | `standing`, `vx` 0 |
  | held, not charged, `resumeVx` 3 | false | `walking`, `vx` 3 |
  | held, not charged, `resumeVx` 0 | true | `walking` (a press), `vx` ±`WALK` |
  | held, not charged, `resumeVx` 3 | true | `jumping`, `vy` `JUMP`, `vx` 3 |
  | held, charged, `resumeVx` 3 | either | `jumping`, `vy` `SUPER_JUMP`, `vx` 3 |
  | held, charged, `resumeVx` 0 | either | `jumping`, `vy` `SUPER_JUMP`, `vx` 0 |
  | not held | either | the same object |

  The result of `letGo` is never `held` and `charged` is false for it.
- A charged jump stepped on a flat ground (no tiles above) reaches an apex `y - 1` (the height of its foot over the
  ground's top) of `SUPER_JUMP² / (2 · GRAVITY)` ≈ 5.0 tiles, within 0.1, twice a plain jump's apex (≈ 2.5). A
  stander's charged jump lands back `standing` at the `x` it left; a walker's lands `walking` with the same `vx`.
- `cancel(b: Body): Body`: held (charged or not) → `standing` with `vx` 0 where `resumeVx` was 0, else `walking` at
  `resumeVx`; never jumping; `charged` false for the result. Any other body: the same object.
- `press(b, l)`:

  | body | result |
  |---|---|
  | standing | walking, as now |
  | walking | jumping at `JUMP`, as now |
  | jumping or falling, `vx` 3, not turned | same mode, `y` and `vy` kept, `vx` −3, `turned` true |
  | jumping or falling, `vx` −3, not turned | `vx` 3, `turned` true |
  | jumping or falling, `turned` true | the same object |
  | jumping or falling, `vx` 0 | the same object |
  | rising, perched, held or gone | the same object |

- A turned body that lands (stepped until it is `standing` or `walking`) has no `turned`, and `press` on it, walked off
  a ledge or jumped again into the air, turns it again.
- A body walked off a ledge is `falling` and takes one turn.

world.ts exports, beside `begin`, `press`, `grab`, `letGo`, `step`, `busy`, `pressable`, `squashOf`, `drawBox` and the
`World`, `Room`, `Events` and `Mushroom` types:

- `cancel(w: World, id: number): World`: body.ts's `cancel` on mushroom `id`; the same world where it changes nothing
  or there is no such mushroom.
- `step(w, r, dt).events.charged: number[]`: the id of each mushroom whose hold became charged during that call, once
  per hold. Stepping a charged hold on does not list it again; letting go and holding again lists it again once the
  new hold is charged.
- `busy(w)`: true while any mushroom is held and not charged (as well as while any moves, as now); with every mushroom
  standing, or held and charged, false.
- `pressable(m, r)`: true for a held mushroom (as now); for a standing or walking one clear of `r.clear` (as now); and
  for a `jumping` or `falling` one with `vx !== 0`, no `turned`, and its `drawBox` overlapping none of `r.clear`. False
  for a turned one, one with `vx` 0 in the air, and every rising, perched or gone one.
- `squashOf(w, id)`: `CHARGE_SQUASH` for a charged held mushroom with nothing perched on it; 0 for a held one not yet
  charged; where one perches on a charged one, the larger of the perch's squash and `CHARGE_SQUASH`.
- A mushroom that bounces off another's top (the `bounced` event) has no `turned`, even if it was turned before it
  landed on the other.
- A held mushroom launched by a bump of the block under it (banner design, section 19) is `jumping` at `LAUNCH`, not
  held, and `charged` is false for it, whether it was charged or not.
- `press`, `grab` and `letGo` on the world act on the one mushroom as body.ts's do.

Acceptance: `instances/divided-world/ui/fan-site-toy/charge.acceptance.test.ts`

## Task 2. The charge and the turn, drawn and heard

Model: sonnet

**Files:**

- `instances/divided-world/ui/sounds.ts`: `slot('banner-toy.charge', 'banner-toy-rise.mp3', bannerToyRise, 'Mushroom
  powers up', 'var(--kb-sweet)', 'incidental', { bus: 'interface' })`, after `banner-toy.bounce`, with a comment that
  it is the rise played faster (design, section 1). `sounds.test.ts`'s list of the toy's keys gains it.
- `instances/divided-world/ui/fan-site-toy/Toy.tsx`:
  - `SOUNDS` gains `'banner-toy.charge'`; `CHARGE_RATE = 3` beside `RISE_RATE`.
  - The loop plays `banner-toy.charge` at `{ rate: CHARGE_RATE }` for each id in `events.charged`.
  - Each mushroom's button holds a second `<img className="kb-toy-flash" alt="" src={FLASH}>` after the first, where
    `FLASH = picture(svg(24, 20, mushroom(LIT)))`. `draw()` sets the same transform on both pictures, and sets
    `data-kb-charged` on the button while the mushroom is charged (removes it otherwise).
  - `onPointerDown`: a pressable mushroom in the air (`jumping` or `falling`) is turned at once (`press`), focused as
    now, `lastDown` set, and its next click swallowed (`swallowNext`); nothing is held.
  - `onKeyDown`: Space or Enter on a mushroom in the air turns it (no repeat) and holds nothing.
  - Every hold that ends without a release (`onPointerCancel`, `onLostPointerCapture`, `onBlur`, the page hidden, a
    new level) calls world.ts's `cancel` in place of `letGo(…, false)`: `release` takes how it ends.
  - The header comment gains the charge and the turn.
- `instances/divided-world/ui/fan-site-toy/toy.css`: `.kb-toy-mushroom > img` stays; `.kb-toy-flash` is placed over the
  first picture (`position: absolute; inset: 0`), hidden, and under `[data-kb-charged]` shown on alternate 100ms beats
  (`animation: kb-toy-flash 200ms steps(1, end) infinite`, keyframes visible at 0% and hidden at 50%). The header
  comment says so.
- Existing tests the builder brings along: `Toy.test.tsx`'s "in the air the mushroom takes no press" (now it turns
  once, then takes none), "a key down and up on a mushroom in the air holds nothing and leaves no mark", the warmed
  sounds list, and `e2e/banner-toy.spec.ts` only if a case there presses one in the air.
- The builder's own tests first, in `Toy.test.tsx`.

Boundary: instances/divided-world/ui/fan-site-toy/Toy.tsx, instances/divided-world/ui/sounds.ts

Spec:

Read under jsdom with `@testing-library/react`, inside the app's providers from `engine/ui/test-world.tsx` (no mock of a
repository module): `requestAnimationFrame` stubbed and frames run by hand at 1/60 s each; the toy rendered as
`<FanSiteToy width={640} height={120} random={…} clear={[]} level={level} />` (or with `world={…}` to start it
moving), the mushroom found by role `button` named `Mushroom`, its place read from the button's `style.transform`
`translate(<x>px, <-y>px)`. Which sounds play, and at what rate, is not observable through this boundary without
mocking the engine's audio, so the builder's own `Toy.test.tsx` (which mocks it, as it does now) holds that
`banner-toy.charge` plays once at `{ rate: 3 }` when a hold charges, that the charged jump plays `banner-toy.jump`,
that a cancelled one plays none, and that the toy warms `banner-toy.charge`.

- A pointer down (main button) on a standing or walking mushroom with no pointer up, then frames for `CHARGE_MS`
  (2000ms, 120 frames) and a few more: the button has the attribute `data-kb-charged`; the button holds two `img`s, the second with the class `kb-toy-flash`; the first
  picture's `style.transform` is a `scale(x, y)` with `y` below 1 (squashed). Before `CHARGE_MS` (at 1500ms) the
  button has no `data-kb-charged`.
- Then a pointer up: the mushroom jumps, no `data-kb-charged`, and stepping frames its
  highest place is at least 4.5 tiles (72px) over where it stood, where a plain jump's is under 3 tiles (48px).
- A pointer cancel in place of the up, after the charge: no `data-kb-charged`, and over the next frames
  its `y` stays where it was.
- Space held (key down, no key up) for the same frames charges it the same, and a key up makes the charged jump.
- A blur of the button while Space holds it charged: no jump.
- A mushroom jumping to the left (started walking left, a click to walk, a click to jump, with the floating blocks out
  of the way): a pointer down on it in the air (it is pressable then) turns it: over the next frames its `x` grows.
  The click that follows does nothing more. A second pointer down in the same jump does not turn it back (its `x` keeps
  growing), and the button's `style.pointerEvents` is `none` once it has turned. Once it lands and jumps again, a
  pointer down turns it again.
- A bare click on a mushroom in the air (no pointer or key before it) turns it.
- A key down of Space on a mushroom in the air turns it; the key up makes no press.
- sounds.ts's `sounds.slots` has `banner-toy.charge`: bus `interface`, caption `Mushroom powers up`, `src` equal to
  `banner-toy.rise`'s, no `loop`.

Acceptance: `instances/divided-world/ui/fan-site-toy/charge-toy.acceptance.test.tsx`, and by eye and ear: the owner
holds a mushroom on the dev server for two seconds and sees it flash between blue and gold and squash, hears the
power-up, lets go and sees it jump about twice as high; taps one in the air and sees it turn, once.

## Review focus

- A hold that ends while the banner is out of view: no frames ran, so the clock stood still; the release is judged on
  the world's clock, never the event time, so a hold that looked long but was unseen does not charge.
- The squash of a charged mushroom and a rider perched on it: the rider sinks by the same amount, and neither is drawn
  into a tile.
- A turned mushroom passes presses through to the banner's content again: the button's `pointer-events` follow
  `pressable` on every frame, and the multi-click guard still covers the chasing clicks.
- Two mushrooms charged at once each play the sound once, and two released together jump on the same step.
