Record, written 2027-01-01.

# Deplatformer (plan)

Carries out `docs/plans/2027-01-01-deplatformer-design.md`. Eleven PRs from `main`. The acceptance pack is `docs/plans/2027-01-01-deplatformer-acceptance/`; each PR lays its own tasks' files as its first commit
(`node tools/acceptance.mjs lay docs/plans/2027-01-01-deplatformer-acceptance --pr <n>`).

The bench, `docs/research/2026-12-31-deplatformer/`, is the reference for how it looks, moves, sounds and reads: play `index.html` (it needs a web server) and read its `README.md` before any task. Its numbers are here where they matter; where the two differ, this plan holds.
It is one page of plain JavaScript written to be thrown away. Each task writes its part anew in the repository's own style, and copies the bench's numbers and not its shape.

Every task goes test first: the builder's own failing test, its red run, then the code. No database, bucket or connector is touched, and there is no migration.

**Flags.** None. Nothing in PRs 1 to 10 can be reached by a player: no card is in the instance's lists until PR 11 adds it, with its way out already on main.

**The layers.** Task 4 is the engine's, and names no card. Everything else is Divided World's, under `instances/divided-world/ui/deplatformer/`, `instances/divided-world/cards/` and `instances/divided-world/ui/cards/deplatformer/`.

**Waits on the owner:** PR 11, for its price, its amendments and the card's picture, and for the day the card arrives if the owner wants to choose one. Every by-eye and by-ear check of the plan is answered there. Each earlier PR still carries its story, so the owner can look sooner.

**What the owner's next round on the bench changed,** after this plan was first written: three kinds of platform, four jumps, goop that smears, chairs thrown from over the reader's shoulder at a mark, and a star that is touched in the air too. Tasks 1, 2, 3, 7, 8 and 9 carry it, and the bench's README has the owner's words.

**What planning changed or added to the design**

- **A reaction taken in words waits five seconds, as everywhere.** The bench held it for four presses. The design makes a touch a press of the post's own row, and that row's wait is its own.
- **A spun thread's ORIGIN box has a tower with no reactions on it.** The box has no reactions row, so there is nothing to press. They are on the tower in the post's own thread.
- **A replay has no reactions on it either,** since none would send, and its title and its pause have "Back to the post", so that a reader who started one can leave it.
- **The engine gains a third thing:** `RowCover.encore` can shut one play again. Today it shuts every cover on the post, so Play again would have brought a curtain back too.

## Task 1. The tower, and the body that climbs it

Model: sonnet
PR: 1, after none

**Files:**

- `instances/divided-world/ui/deplatformer/tower.ts` (new, pure: no DOM, no clock, no `Math.random`): the bench's `sim.js`, and the bot of its `climb.mjs`. It is a long file for one task; the kinds that turn and the bridge may stand in a file beside it that only it imports.
  - The bench's `chance` multiplies a seed by 2654435761 as a plain number, which loses a server seed's low bits (they run to 2,147,483,647). Use `Math.imul`.
- The builder's tests: `tower.test.ts`, with the bench's cases by kind of platform, and one run of the bot over 100 towers of 12, 18, 24 and 36 that prints how many it climbed (the bench's rate is 97 in 100 or better, with plain jumps alone). The pegs, which push whoever they meet, are the builder's own tests.

Boundary: instances/divided-world/ui/deplatformer/tower.ts

Spec:

```ts
// tower.ts. y is up, and the axes are right-handed, as three.js's are. The tower winds round a column at the origin.
export const STEP = 1 / 120;      // seconds to a step
export const COLUMN = 3.2;        // the column's radius
export const FLOOR = 15;          // the floor's radius
export const R = 0.42, TALL = 1.35;   // the body
export const KINDS = ['slab', 'belt', 'lift', 'bridge', 'slide', 'sink', 'roll', 'spin', 'tick'] as const;
export type Kind = (typeof KINDS)[number];
/** `a` is its angle about the column, `y` its top's height at rest, `w` and `d` its width and depth. `sag` and `load` are a sinking one's state, and `blocks` a bridge's, left to right, which `step` changes. Only a bridge has `blocks`, and only a roller `pegs`: how far along it each is, from the middle as `lx` is, and on which of its sides. */
export interface Block { /** How far it has fallen. */ drop: number; /* and what the build needs */ }
export interface Platform { readonly id: number; readonly kind: Kind; readonly a: number; readonly y: number; readonly r: number; readonly w: number; readonly d: number; readonly h: number; readonly phase: number; readonly dir: 1 | -1; sag: number; load: number; readonly blocks?: readonly Block[]; readonly pegs?: readonly { readonly x: number; readonly side: number }[] }
/** `top` is the height of the column's top, where the star is. */
export interface Tower { readonly seed: number; readonly platforms: readonly Platform[]; readonly top: number }
export interface Pose { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number }
export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; on: number | 'floor' | 'top' | null; face: number; stun: number; slick: boolean; /* and what the build needs */ }
/** The way to run, in the world, at most 1 long, and whether jump is held. */
export interface Want { readonly x: number; readonly z: number; readonly jump: boolean }
export type Jump = 'jump' | 'double' | 'triple' | 'flip' | 'kick';
/** On a landing: `landed` is how far it fell from its highest, `below` how far it is under where it last stood (less than 0 where it is higher), `on` what it landed on. */
export interface Did { jumped?: Jump; skidded?: true; slipped?: true; landed?: number; below?: number; on?: number | 'floor' | 'top' }

export function chance(seed: number): () => number;
export function platformsFor(length: number): number;
export function tower(seed: number, count: number): Tower;
export function pose(p: Platform, t: number): Pose;
/** How far a roller or a turning block has turned about its own length, in radians: as it grows, the side that faces up goes outward. 0 for every other kind. */
export function turned(p: Platform, t: number): number;
/** Whether a turning block is about to turn. */
export function warns(p: Platform, t: number): boolean;
/** How high a platform's top is at a point of its own frame, or null where there is none. */
export function topAt(p: Platform, lx: number, lz: number, t: number): number | null;
/** A point of the world in a platform's own frame, and back: x is to the right of someone outside who looks in at the column, z is outward, and the middle is 0. The frame turns with a `spin`, and not with what `turned` tells. */
export function into(q: Pose, x: number, z: number): readonly [number, number];
export function outOf(q: Pose, lx: number, lz: number): readonly [number, number];
export function body(): Body;
export function step(w: Tower, b: Body, t: number, want: Want): Did;
/** Thrown off its feet. `dx, dz` is the way the thing that hit it was going, 1 long, which turns the throw a little. */
export function knock(b: Body, dx: number, dz: number): void;
/** The height of whatever is right under the body, for its shadow: a platform's top (`topAt`), the column's, or the floor's 0. */
export function under(w: Tower, b: Body, t: number): number;
/** The bot: how many seconds it takes to the top, or null where it has not got there in `most` (120). */
export function climbs(w: Tower, most?: number): number | null;
```

- **`chance`**: numbers from 0 up to 1. The same seed gives the same run; seeds 1 apart, anywhere from 0 to 2147483647, give different runs.
- **`platformsFor`**: 8 and one for every 88 characters, rounded, held from 12 to 36. 0: 12. 350: 12. 440: 13. 880: 18. 2464: 36. 100000: 36.
- **`tower`**: `count` platforms, their `id`s 0 up. The same seed and count give equal towers, and different seeds different ones. The first two and the last are `slab`. Each is from 1.15 to 1.65 higher than the one before; the first is at 1.1; `top` is from 1.35 to 1.85 above the last.
  A kind first stands no lower than its share of the way up (`id / count`): belt and lift 0.12, bridge 0.16, slide 0.22, sink 0.3, roll 0.34, spin 0.4, tick 0.45. All nine kinds are met over 40 towers of 36. A lift never comes right after a bridge, since nobody can wait on one. A platform's `id` is its place in `platforms`.
- **`pose`**: a slab, a belt, a bridge, a roll and a tick never move, and `y` is the top of each at rest. A lift goes from 0.85 under `y` to 0.85 over it and back in about 5.5 seconds (2π / 1.15). A slide goes from 1 / 6.4 one side of `a` to as much the other and back in about 6.6 (2π / 0.95). A spin's `yaw` grows by 0.65 a second where `dir` is 1 and falls by as much where it is -1. A sink is `sag` lower than `y`. `outOf(q, ...into(q, x, z))` is the point again.
- **`body`** stands on the floor, whose height is 0, outside the tower. With nothing wanted it stays where it is. It can be put elsewhere by writing its place, its speed and `on`, and the next step goes on from there.
- **A jump** held to its top rises from 2.1 to 2.4. Let go of at once, it rises less than 1. One press is one jump: held through the landing, it does not jump again. `jumped` is `'jump'`.
- **A second and a third.** A full run is 6.2 a second. A press up to a tenth of a second before the landing counts as made on it. Pressed again within 0.2 seconds of landing from a `'jump'`, it is a `'double'` and rises from 2.6 to 2.9. Pressed again within 0.2 of landing from that, at more than 0.6 of a full run, it is a `'triple'` and rises from 3.6 to 4. Later than that, or slower for the third, it is a `'jump'` again; and so is the one after a `'triple'`, a `'flip'` or a `'kick'`.
- **A skid.** At more than 0.6 of a full run on the ground, with the opposite way wanted and no goop underfoot, it skids for about a quarter of a second: `skidded` is said once as it starts. A jump pressed in the skid is a `'flip'`: it goes the way that is wanted and rises from 3 to 3.3.
- **A kick.** In the air, a jump pressed within a tenth of a second of running into the column or the side of a platform is a `'kick'`: it goes away from the wall and rises from 2.5 to 2.9 from there. The same wall gives no second one until the body has landed on something. A jump still held from the ground is not pressed again.
- **No tower asks for any of these.** The bot has the first jump alone.
- **Landing.** A body falling onto a platform's top is on it (`on` is its id, `y` its height, `vy` 0), and `landed` is how far it fell from its highest. Walked off a platform at 8, `landed` and `below` are both 8 on the floor; jumped up from one and back down on it, `below` is 0. Falling beside every platform, it lands on the floor.
- **Carried.** A body standing with nothing wanted keeps its place on a lift, a slide and a spin (within 0.05, in the platform's own frame, over five seconds). A belt moves it 2 a second along that frame's x, to the right where `dir` is 1 and to the left where it is -1, until it is off the end.
- **A sink** starts down 0.35 seconds after it is stood on, 1.5 a second, and comes back at 2.2 once left. Its underside never goes under the floor.
- **A roller** has six sides, each 1.15 from its axle, and turns 0.55 radians a second: `turned` grows where `dir` is 1 and falls where it is -1. At its middle (`lz` 0) `topAt` is never under `y`, and at most 0.2 over it. A body on it stands at `topAt`, and goes round with it: with nothing wanted it is off within four seconds.
- **A turning block** has four, each 0.95 from its axle. It holds still, and once every 2.7 seconds turns a quarter in 0.42, `turned` growing or falling by `dir` as a roller's does. `warns` is true for the 0.55 seconds before, and at no other time. A body on it keeps its place while it holds still, and with nothing wanted is tipped off within four seconds. At its middle `topAt` is `y` while it holds still, and at most 0.45 over it.
- **A bridge** is five blocks side by side across its width. Each gives way 0.55 seconds after it is stood on, and falls: a body that stays is no longer held up, and `topAt` there is null a second later. Only the one under the body's middle is stood on. It is back at `y` from 3.4 to 4.5 seconds after it gave way, and where a body is in its place then, as soon as the body is out of it. The others stay. A body that runs from one end to the other without stopping gets there.
- **`topAt`** is `pose`'s `y` anywhere on any other kind. It is null off any platform's edge, which for the two that turn is as far out as they reach at that time.
- **Goop.** With `slick` true on the ground, a run keeps its way: at a full run with the opposite wanted, it is still going its first way half a second on. The first slick step at more than 1 a second gives `slipped`, whether it ran in or stood there first, and it goes no faster than 9. With `slick` false the same body has turned round by then.
- **`knock`** throws it up and away from the column, whichever way `dx, dz` says, off whatever it stood on, with `stun` above 0. While `stun` is above 0 nothing wanted moves it and it cannot jump. It ends by itself within two seconds.
- **Bounds.** Whatever is wanted, for a minute of steps, the body is never farther out than `FLOOR`, never under the floor, and never inside the column below its top. Come down on the column's top, `on` is `'top'`.
- **`climbs`** gives the same answer for the same tower, changes nothing in the tower it is handed, and a tower is always climbed once every platform in it is made a `slab` 2.7 deep and 0.7 thick, and 2.9 wide where it was a `spin` (two of those side by side would overlap).

Acceptance: `instances/divided-world/ui/deplatformer/tower.acceptance.test.ts`

## Task 2. The climb in words, and the deal

Model: sonnet
PR: 2, after 1

**Files:**

- `instances/divided-world/ui/deplatformer/words.ts` (new, pure): the bench's `words.js`.
- `instances/divided-world/ui/deplatformer/deal.ts` (new, pure): everything a tower gets from its seed: which tower, which reactions, which ads. The ads are the bench's `flock` (`ads.js`). `climbs` and `readsUp` are its two judges.
- The builder's tests: `words.test.ts` with the bench's four readers (`words-bot.mjs`), over 100 towers with no effects and with all of them; `deal.test.ts`.

**What it costs.** The PR gives the time `dealt` takes at 1x and 6x CPU for a tower of 36: the middle of 200 and the longest. On the prototype, at 1x, it was 45 ms, and 260 at the longest, most of it `climbs`. Of 300 seeds, 287 needed one try, 12 two and one three. Its towers of still platforms were climbed 300 times of 300 by both judges, which is what the last resort below rests on.
On a slow phone that is long enough to be felt, so both judges run in slices beneath (a generator of so many steps at a time, and never by the clock): `dealt` runs one to its end, and Task 8 a slice to a frame, through a function of `deal.ts` that the boundary does not name. `step` needs to pose only the platforms within reach of the body. Task 8 runs it while the post is near and not yet on the screen.

Boundary: instances/divided-world/ui/deplatformer/words.ts, instances/divided-world/ui/deplatformer/deal.ts, instances/divided-world/ui/deplatformer/tower.ts

Spec:

```ts
// deal.ts
export interface Kinded { readonly key: string; readonly quadrant: string | null }
/** A reaction on a platform: where in the platform's own frame, and whether that is the side a hop lands on (`lx` below 0). */
export interface Item { readonly platform: number; readonly kind: string; readonly lx: number; readonly lz: number; readonly near: boolean }
/** An ad's window on a platform; `n` counts them from 0. */
export interface AdSpot { readonly platform: number; readonly n: number; readonly lx: number; readonly lz: number }
export function dealt(seed: number, length: number): Tower;
export function itemsOn(w: Tower, kinds: readonly Kinded[]): readonly Item[];
export function adsOn(w: Tower): readonly AdSpot[];
```

- **`dealt`** is the tower of `platformsFor(length)` platforms that the seed comes to: the seed's own where both `climbs` and `readsUp` answer, and otherwise the next one it is dealt again to, so that both answer for whatever it gives. The same seed and length give equal towers.
  After 20 tries it gives the first again with every platform made such a slab as `climbs` always gets up, so it always ends. Dealing again is by the seed alone and never by the time it took.
- **`itemsOn`**: one reaction on each platform but the first and the last. Counted from the bottom in fours (the first four, the next four), each four hold one of each of the four quadrants, where every quadrant has a kind. A kind with no quadrant is never dealt, and a quadrant with no kind is passed over. With no kinds there are none. Within a quadrant every kind comes up, over 40 towers.
  A reaction stands on its platform, at most 0.225 of its width and 0.27 of its depth from the middle. The same tower and kinds give the same items.
- **`adsOn`**: the first on the third or fourth platform (`platform` 2 or 3), and each after it three platforms on, each moved up to the next that is not a belt, a bridge, a roller or a turning block. Never on the last. Each stands whole on its platform (1.4 wide). The same tower gives the same ads, and asking for items first changes nothing.

```ts
// words.ts
export const BEAT = 0.91;   // seconds of the tower's time to a press
export const AIR = 0.5;     // and to a jump
export const HOP = { off: 3, up: 2 }, LEAP = { off: 6, up: 3 };
export interface Gap { readonly off: number; readonly up: number }
/** A reaction as it is told: its key, and the words it is called by. */
export interface Named { readonly kind: string; readonly name: string }
/** What is on a platform now. `landing` is goop where a jump comes down, `any` goop anywhere on it. `tape` is what a strip of tape on it says, not yet peeled. */
export interface Here { readonly said: string; readonly item: (Named & { readonly near: boolean }) | null; readonly ad: string | null; readonly wet: { readonly landing: boolean; readonly any: boolean }; readonly tape: string | null }
/** The world it is climbed in, which whoever draws it keeps. `can` is whether a kind can be taken; `held` what has been taken and not yet sent, the latest last. */
export interface Around {
  at(platform: number): Here;
  can(kind: string): boolean;
  held(): readonly Named[];
  take(kind: string): void;
  letGo(kind: string): void;
  wash(platform: number): void;
  shut(platform: number): void;
  peel(platform: number): void;
  readonly chairs: 0 | 1 | 2 | 3;
}
export type Key = 'hop' | 'leap' | 'wait' | 'duck' | 'use' | 'letgo' | 'again';
/** `on`: the platform stood on, -1 for the ground. `chair`: the beats until one comes, 0 when it is coming now, and `Infinity` with no chairs. */
export interface State { readonly on: number; readonly slide: boolean; readonly chair: number; readonly falls: number; readonly hits: number; readonly beats: number; readonly won: boolean }
export interface Use { readonly does: 'wash' | 'shove' | 'take'; readonly label: string }
export interface Climb { state(): State; start(): string; press(key: Key): string; use(): Use | null; /** Where the next platform is now. */ gap(): Gap; /** Where it will be when a jump made now comes down. */ comes(): Gap }
export function climbInWords(w: Tower, around: Around): Climb;
/** How many presses a reader takes who hops or leaps whenever `comes` says it will do and waits otherwise, or null past six to a platform. */
export function readsUp(w: Tower): number | null;
```

In a tower with nothing on it (`said` empty, no item, ad, goop or tape, no chairs):

- **`start`**: `You’re on the ground, 18 platforms below the star. ` and the next platform. From the ground the gap is always 2 off and 2 up.
- **The next platform** is said as `Next, a lift: 3 off, 2 up, coming closer and rising.` The kinds are `a still one`, `a conveyor belt`, `a lift`, `a slider`, `one that sinks`, `one that turns`, `a bridge of falling blocks`, `a roller with pegs`, `a block that turns over`, and `the top`. The numbers are `gap`'s, `off` at least 1 and `up` at least 0: whole numbers, one `off` to 0.4 between the two platforms' near edges and one `up` to 0.55 between their tops, rounded. The way it is going is from `gap` to `comes`, so that it is what a jump made now will meet (the bench told it a little otherwise):
  `coming closer` or `moving away` for `off`, `rising` or `dropping` for `up`, joined by ` and `; where neither changes there is none, and no comma.
- **`hop` and `leap`** land where `comes` is within what the jump makes, in both numbers, and `on` goes up by one: `Platform 3 of 18, a lift.` A leap where a hop would have done also says `You come in too fast, skid to the far edge and lose a beat.`: the tower moves on one more beat (as long as a `wait`), and `beats` still counts one press.
  Otherwise it is a fall: `It was 4 off by the time you got there, too far for a hop.` or `It was 3 up by the time you got there, too high for a hop.`, and `for a leap.` for a leap (the height is said where both are past it).
- **A fall** says why, and then `You fall to the ground.`; `on` is -1 and `falls` one more. What is next from the ground follows, as after any press.
- **`wait` and `duck`** pass a beat. With nothing to answer, they say only what is about to happen and the next platform (`duck` says `You duck.` first). Each of `hop`, `leap`, `wait`, `duck` and `use` counts one in `beats`. `again` and `letgo` count none and move nothing.
- **A belt** drops whoever is on it on the third press there that does not leave it: `The belt carries you off the end.` Before that, `The belt drops you in 2 beats.` and then `The belt drops you next beat.` (the first is said on landing as `in 3 beats`).
- **One that sinks** goes under on the fourth: `It sinks out from under you.` Before that, `You’re sinking.` from the landing on, and `It goes under next beat.` on the press before.
- **A bridge** goes on the third: `The bridge falls out from under you.` Before that, `The blocks are falling.` from the landing on, and `The last block goes next beat.` on the press before.
- **A roller** and **a turning block** throw a reader off on the fourth: `It rolls you off.` and `It turns over and tips you off.` Before that they count down as a belt does, from `It rolls you off in 4 beats.` and `It turns over in 4 beats.` on landing to `It rolls you off next beat.` and `It turns over next beat.`
- **On those five,** the last warning is said in place of the one before it, `again` says the warning once more, and the beat a leap loses on landing is not a press there. One that sinks is 0.5 lower for each press spent on it, and `gap` and `comes` are from where it has sunk to.
- **The top**: landing on it says `You made the top. The star is yours!`, and `won` is true. Every press after gives an empty string and changes nothing.
- **Order.** On landing: the chair left behind, the platform, the skid, the ad landed on, the goop, the tape, the reaction run into. What happened comes first, `You’re sliding!` is the first of what is about to (after a chair that is coming), then what is about to, then the next platform, then, on landing and for `again`, what is on this one. Sentences are joined by one space.
- The same tower, world and presses give the same words.

With things on it:

- **`said`** is read on landing and by `again`: `It reads: “OK here is the castle”`. Nothing where it is empty.
- **A reaction** is taken on landing by the jump that comes down on its side (a hop where it is `near`, a leap where it is not): `You run into it: 🔥 Fire is circling you. It sends in 5 seconds.`, where `🔥 Fire` is its `name`. On the other side it is said, `🔥 Fire is on the other side.`, and `use` takes it: its label is `Take 🔥 Fire`, and it says `🔥 Fire is circling you. It sends in 5 seconds.` Taking calls `take` once.
  One that `can` refuses, or that is held already, is not said, not offered and not taken.
- **`letgo`** lets the latest held go: `You let go of 🔥 Fire.`, and `letGo` is called. With none: `You aren’t holding anything.`
- **A fall with any held** calls `letGo` for each and says `🔥 Fire got away.` after the fall. Reaching the top lets go of none.
- **An ad** is said as `An ad is in your way: “You are climber number 1,000,000”`. A jump from its platform says `You bounce off the ad.`, and nobody moves; the beat passes. `use` is `Shove the ad`, which calls `shut` and says `You shove the ad over the edge.` A leap onto its platform lands on it: `You land on an ad and it shuts: “…”`, and `shut` is called. A hop does not.
- **Goop.** Landing where it is wet: `You land in goop.` and `You’re sliding!`; `slide` is true. On the next press they have to jump off or wash it, or `You slide off the edge.` and they fall. `use` is `Wash the goop`, which calls `wash`, says `You wash the goop away.`, and then reads what the platform says. Goop that is elsewhere on the platform is only offered.
- **Tape** comes off on landing: `peel` is called, and it says `Tape peels off: it said “…”.`
- **`use`** is one thing at a time, the first of: washing where they slide, shoving, washing, taking. With nothing to do it is null, and pressing it says what `wait` does.
- **Chairs.** With `chairs` above 0, `chair` counts down one for each press that ends on the second platform or higher (`on` above 0), from 6 at first and after any fall, a chair's included. Lower than that it waits, at 3 or more. At 0 the words say `A chair is coming at you!`, and the next press answers it: `duck` says `You duck. The chair goes over your head.`; a jump that lands says `The chair hits where you were standing.`;
  anything else says `The chair hits you.`, is a fall, and counts in `hits`. After a duck or a jump that lands, `chair` is from 5 to 9 with one chair, 4 to 7 with two, 3 to 5 with three. A chair never comes on the press that a slide has to be answered, or that one of the five platforms above drops whoever stays: `chair` stays at 1, and it comes on the first press after that is neither. Where a chair is coming and one of them is counting down, the chair is said first.
- **Nobody is left with no press that is safe** but by where they chose to stand: on a still one, a lift, a slider or one that turns, with no goop, `duck` is always safe.

Acceptance: `instances/divided-world/ui/deplatformer/words.acceptance.test.ts`, `instances/divided-world/ui/deplatformer/deal.acceptance.test.ts`

## Task 3. The climb in 3D, with no drawing

Model: sonnet
PR: 3, after 2

**Files:**

- `instances/divided-world/ui/deplatformer/run.ts` (new, pure): one climb, a step at a time: the body, the reactions, the ads, the chair, the tape and the clock. It is what the bench's `tick`, `adsTick`, `drop` and `letGo` do, with `chairs.js` and `ads.js`'s `shove`, without a line of drawing or sound: each thing that happens is an event the screen draws and plays.
  - The bench's chair knows the camera, for the hand it is thrown from. This one does not: it says where the chair comes down and how far along it is, and Task 7 draws it there from wherever the reader looks. The owner settled the mark ("perfect") and then the times ("feel right"), so the 0.2, 0.8 and 0.5 seconds below are not to be rounded.
- The builder's tests: `run.test.ts`, with the bot of Task 1 driven through `run` with ads and chairs on. One prints how many chairs hit a bot that stops up to 1.5 seconds on each platform and never dodges: about a third on the bench.

Boundary: instances/divided-world/ui/deplatformer/run.ts, instances/divided-world/ui/deplatformer/deal.ts, instances/divided-world/ui/deplatformer/tower.ts

Spec:

```ts
// run.ts
export interface Tape { readonly platform: number; readonly lx: number; readonly lz: number; readonly w: number; readonly d: number }
export interface RunOptions {
  readonly tower: Tower;
  readonly items?: readonly Item[];
  readonly ads?: readonly AdSpot[];
  readonly tapes?: readonly Tape[];
  readonly chairs?: 0 | 1 | 2 | 3;
  /** Whether a point of a platform's top is under goop now. */
  readonly wet?: (platform: number, lx: number, lz: number) => boolean;
  /** Whether a kind can be taken now. Asked at the touch. */
  readonly can?: (kind: string) => boolean;
}
export type ItemState = 'there' | 'held' | 'loose' | 'sent';
export type AdState = 'up' | 'off' | 'shut';
export type RunEvent =
  | { readonly is: 'step' | 'skid' | 'slip' | 'star' | 'called' | 'thrown' | 'hit' | 'clang' } | { readonly is: 'jump'; readonly how: Jump }
  | { readonly is: 'land'; readonly fell: number } | { readonly is: 'fall'; readonly fell: number }
  | { readonly is: 'take'; readonly item: number } | { readonly is: 'loose'; readonly item: number; readonly why: 'hit' | 'fall' | 'let go' | 'refused' } | { readonly is: 'back'; readonly item: number }
  | { readonly is: 'shove' | 'off'; readonly ad: number } | { readonly is: 'shut'; readonly ad: number; readonly opened: number | null }
  | { readonly is: 'peel'; readonly tape: number };
export interface Spot { readonly x: number; readonly y: number; readonly z: number }
/** The chair: held up over the reader's shoulder, and then thrown at `mark`, a point of a platform's top. `through` is how far it has come, 0 as it is thrown and 1 as it lands. */
export type Chair = { readonly is: 'raised' } | { readonly is: 'thrown'; readonly on: number; readonly mark: Spot; readonly through: number };
/** How far from the mark's middle it hits, and the size the mark is drawn. */
export const MARK = 0.95;
export interface Run {
  readonly body: Body;
  /** The tower's time, and the climb's: seconds of steps taken. */
  readonly t: number; readonly clock: number;
  readonly falls: number; readonly hits: number; readonly won: boolean;
  readonly items: readonly (Item & { readonly state: ItemState })[];
  readonly ads: readonly (AdSpot & { readonly state: AdState })[];
  readonly chair: Chair | null;
  tick(want: Want): readonly RunEvent[];
  /** Where a reaction is now: on its platform, or in the air. Every height is the tower's own, the floor's 0. */
  spot(item: number): Spot;
  letGo(item: number): readonly RunEvent[];
  sent(item: number): void;
  refused(item: number): readonly RunEvent[];
  /** A press on an ad's X. */
  close(ad: number): readonly RunEvent[];
  pause(): void;
}
export function run(o: RunOptions): Run;
```

- **`tick`** is one `STEP`. `t` and `clock` are the steps taken times `STEP`. The same options and wants give the same events. Once `won`, `tick` gives no events and moves nothing, the clock included.
- **A reaction** is taken when the body runs into it: within 0.78 of it across, and its middle (0.75 up) within 1.05 of it in height. `take` is said once and its state is `held`; it stays so until told `sent` or `refused`, or it gets loose. It stands where a body on its platform can run into it, and moves as the platform does. It is not taken where `can` says no, where it is `sent`, or where one of its kind is held. `run` keeps no time for it and no limit: whoever draws it asks the post's row.
- **Loose**: by `letGo`, by `refused`, by a hit, or by a `fall`. It flies clear and then home, says `back`, and is `there` again within five seconds, its platform moving or not. Once home it is not taken again until the body has been 2 away from it.
- **A fall** is a landing more than 5 under where the body last stood: `fall`, and one more in `falls`. Any other is `land`, however high the jump before it, and one that came down less than 0.5 from its highest says nothing. `fell` in both is how far it came down from its highest.
- **Goop** under the body's feet makes it slick, and it stays slick for 0.9 seconds on the ground after it has left the goop. `slip` is said as it starts to slide.
- **`jump`** is said as the body jumps, with which of the five it was, `skid` as a skid starts, and `step` at each footfall of a run. A body standing still in goop does not slide, and says no `slip` until it moves.
- **Chairs.** With `chairs` 0 there is none. Otherwise:
  - **`called`**: the chair is `raised`. It is called only while the body stands, 2.5 up or more, on a platform that stays level: any but a roller and a turning block. Where its time comes at another moment it waits for one. The first is called 5 seconds in, where the body stands on such a platform then. Each after is called from 5 to 10 seconds after the last landed with one chair, 4 to 8 with two, 3 to 6 with three, for a body that stands on such a platform all that time.
  - **`thrown`**, 0.2 seconds later. Where the body is in the air then, or on a roller or a turning block, it is thrown as soon as it stands on one that stays level. Where that has not come 1.2 seconds after the call it is put away, which says nothing, and the next is called as after a landing.
  - **Its mark** is where the body would be in 0.5 seconds at the speed of its own run as the chair is thrown, without what the platform carries it, kept at least 0.3 inside the platform's edges. It is fixed there, in the platform's own frame, and goes where the platform goes. For a body that stands still on a slab it is where it stands.
  - **It lands** on its mark 0.8 seconds after the throw: `clang`, and `chair` is null. Where the body's middle is then less than `MARK` from the mark's, across, and its feet are less than 1.15 above it and 1.2 below, it is hit: `hit`, `hits` one more, the body is knocked, and everything held is loose. Anywhere else it is not, whatever the chair passed on its way. A body still knocked from before is not hit.
  - Under 2.5 up none is called.
- **An ad** stands 1.4 wide and 1.3 tall. Run into from the side it slides the way the body runs (`shove`), its `lx` and `lz` in `ads` with it, the body going no faster than it does, and past its platform's edge it is `off`. Come down on, it is `shut` and the body bounces. `close` shuts it. Where `n % 3` is 1 a `close`, and only that, also opens another on the same platform, at most three in a climb: `opened` is its index in `ads`, and is null otherwise. An ad that is not `up` blocks nothing and is not shut again.
- **Tape** is peeled once, the first time the body stands on it.
- **The star** hangs 1.5 over the middle of the column's top. It is touched by a body whose middle (0.75 up) is within 1.3 of it, in the air too, and by one that stands on the top within 1.5 of the middle: `star` once, `won` true.
- **`pause`** calls off a chair that is raised or in the air; the next is called at least 3 seconds of steps on, and does come. It changes nothing else.

Acceptance: `instances/divided-world/ui/deplatformer/run.acceptance.test.ts`

## Task 4. What the engine gives a cover

Model: sonnet
PR: 4, after none

**Files:**

- `engine/ui/cards/types.ts`: `CoverProps.reactions`, `CoverProps.wearing`, and `RowCover.encore`'s play.
- `engine/ui/thread/cover.tsx`: `hostOf` gives `BoundCover` the two; `encore` with an id takes that play alone out of the opened set. It reads its argument as a play only where it is a string: a card hands `encore` straight to a button, which calls it with an event.
  - `wearing` is what `PostEffects` (`engine/ui/cards/Effects.tsx`) draws on the post, its `layers`: the board's plays, the thread's, the author's, and then the post's own. `useRowCovering` holds only the last, and Feelin' Glam lands on a thread and Glitter Bomb on a character, so the two must come from one place.
    The part of `PostEffects` that gathers and filters them becomes one hook that both use, and the row is given the post's Act and its board for it. It is read in `BoundCover`, so a post with no cover pays nothing. The array is memoized, so that it is the same one while it holds the same plays.
- `engine/ui/reactions/Reactions.tsx`: `BoundCover` reads the post's own row through a hook beside `useReactionDeck`, from the row's context (`RowCtx`), whether or not a card draws the reactions. The hook is given the post's id and answers only where the context's `act` is that post: an ORIGIN box's cover stands inside the row of the post that was spun, and would be handed that post's reactions. The deck is `deckOf`'s, memoized as it is there.
- The builder's tests: `cover.test.tsx` and `loose.test.tsx` gain the cases, among them that a post with no cover is drawn no more often than before.

Boundary: engine/ui/thread/Thread.tsx, engine/ui/cards/types.ts, engine/ui/data/fake.ts

Spec:

```ts
// CoverProps
/** The post's reactions row, as logic, as `EffectProps.reactions` is: a press here is a press there. Given on a live post in its thread. Absent where the place has no reactions row (the ORIGIN box, the front door), in a moment, and for a cover from a rewind's picture. */
readonly reactions?: ReactionDeck;
/** Every other play drawn on the post now, for a cover that shows what the post wears: the board's, the thread's, the author's, then the post's own, each in the order `PostEffects` draws them. One from beyond the post carries its `reach`. This card's own plays and a card set face down are not in it; another card that covers the row is. A play that is over is not, except one of a card that keeps (`CardRules.keeps`) where it still falls on this post. A moment's are the moment's. */
readonly wearing?: readonly CardPlay[];
// RowCover
/** Shuts every cover again, or with a play's id that one alone. */
readonly encore: (play?: Id) => void;
```

On a thread's page, a post wears a live play of a card that covers the row:

- **`reactions`** is there. Its `press` of a free kind answers `held`; the kind is then in `pending`, and after the row's wait the server has been sent that one reaction and the kind is in `own`, as by the row's own tile. `undo` of it in that time sends nothing. On a post of the reader's own, `canReact` is false.
- **`wearing`** holds the post's other live plays. A play of the cover's own card is not in it, and a play that has ended is not, whether an admin ended it or its `ends` has passed, unless it fell on the thread or the author while this post was up and its card keeps. With none it is an empty array.
- **`encore(id)`**: with two covers of two cards both opened, shutting one again by its id draws that one, and not the other. With no id both are shut, as today.
- A card without a cover is given neither.

Acceptance: `engine/ui/thread/cover-given.acceptance.test.tsx`

## Task 5. The picture of the post, and its pieces

Model: sonnet
PR: 5, after none

**Files:**

- `instances/divided-world/ui/deplatformer/picture.ts` (new): a row as a canvas WebGL will take. The bench's `snap.js` is the way: a copy of the row in an SVG's `foreignObject`, in a `data:` URL, drawn to a canvas. Its header says why each part is so; keep it.
  - The copy starts from `instances/divided-world/ui/row-copy.ts` (`NEVER`, `OVER_THE_SET`, `shellOf`), as `cut-to-pieces/still.ts` does. What both need (stilling an animation, a video's frame, a canvas's stand-in) moves to `row-copy.ts` and is not written twice; Cut to Pieces' and Tune It Out's tests pass unchanged.
  - An SVG image loads nothing and sees no page style, so the copy carries its own: the page's style rules that match anything in it, its theme's custom properties from `html` and `body`, and each media query decided as it is now. The fonts the row is drawn in go in as `data:` URLs. A picture goes in as a `data:` URL where it can be read
    (an avatar, through `fetch`; the site's policy lets it reach its own storage) and as an empty frame of its size where it cannot. A canvas goes in as its own picture.
  - It is drawn at up to twice the row's size, at most 2048 wide and 4096 tall, and drawn again until two passes agree (WebKit).
  - Two pictures are made where another effect is drawn apart from the words: one of the row, and one without those effects' elements. `leave` names them by selector.
- `instances/divided-world/ui/deplatformer/pieces.ts` (new): which part of the post each platform wears. The words' box (`wordsBoxOf`, `engine/ui/cards/body.ts`) cut into columns about 190 px wide and rows 0.76 of a column tall, in reading order, each with the words whose middle is in it. A word half or more under another effect is left out (`coversOfBody`, `coveredAt`, as `cut-to-pieces/faces.ts` has it).
- `tools/check-effect-canvas.mjs`: a `CANVASES` line for `picture.ts`, with its count and why.
- `e2e/deplatformer-picture.spec.ts`: in a real browser under the built site's own policy, a full post of the boards fixture is pictured, is not blank, and is given to WebGL with no error. In Firefox too if the suite can run it; the PR says whether it could.

**What it costs.** The PR gives the time to picture a full post, one of 20,000 characters, and one under ink and foil, at 1x and 6x CPU. The bench's was 69 to 85 ms at 1x.

Boundary: instances/divided-world/ui/deplatformer/picture.ts, instances/divided-world/ui/deplatformer/pieces.ts

Spec:

```ts
// picture.ts
export interface Picture { readonly canvas: HTMLCanvasElement; /** The row's size in px, and the canvas's px to one of them. */ readonly w: number; readonly h: number; readonly scale: number }
/** The row as SVG source, with everything it shows inside it. */
export function markupOf(row: HTMLElement, how?: { readonly leave?: string }): Promise<string>;
/** The row as a canvas, or null where the browser cannot make one. */
export function pictureOf(row: HTMLElement, how?: { readonly leave?: string }): Promise<Picture | null>;
// pieces.ts
/** A part of the row in px, and the words that show in it. */
export interface Piece { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly said: string }
export function piecesOf(row: HTMLElement): readonly Piece[];
```

The row is `[data-kb-post-row]`, standing in an element whose class and data say where it is, with the words in an element marked `data-kb-words-box`.

- **`markupOf`** gives well-formed XML whose root is an `svg` with one `foreignObject`. It holds the row's words. It has no `id` attribute, no `.kb-row-cover`, no `[data-kb-cue-slot]` and nothing they held, no `script`, `iframe`, `video`, `audio`, `object` or `embed`, and nothing matching `leave`, a CSS selector.
  No `src`, `href` of an image or `url(...)` in it is anything but a `data:` URL or a `#` reference. Words with `&`, `<`, quotes, an emoji or a character XML does not allow come through or are left out, and the XML stays well formed.
  The row itself, its children and its attributes are what they were.
- **`pictureOf`** never rejects. In a page that cannot decode an image (a test's) it gives null.
- **`piecesOf`**, in a page that lays nothing out (every box 0 by 0), cuts the words themselves: in order, each word once, never in the middle of one, each piece at most 88 characters unless it is one longer word, and as few pieces as that allows taking words as they come. A word partly in bold is one word; a line break and the end of a paragraph part words. The words of a piece are joined by single spaces. Each box is 0 by 0. What is `aria-hidden` or `.kb-visually-hidden` is not read, and words outside the words' box are not either.
  A post with no words has one piece, whose `said` is empty. A row with no words' box gives the same.

What they do on a page with layout is **Files**' to say, and is held by the builder's tests and the browser's.

Acceptance: `instances/divided-world/ui/deplatformer/picture.acceptance.test.ts`, `instances/divided-world/ui/deplatformer/pieces.acceptance.test.ts`

## Task 6. The noises, the tune and the fanfare

Model: sonnet
PR: 6, after none

**Files:**

- `instances/divided-world/ui/sounds/`: the seventeen noises as MP3s, from the bench's `takes/`, in the takes its `FIRST` names (the first of each kind it does not name), brought to one loudness as `make-sounds.py` does. Their entries in `sounds.json` (`node tools/measure-sounds.mjs`), with the source, license and maker the Steel Chair's have, and in `instances/divided-world/ui/credits.ts` where theirs are.
- `instances/divided-world/ui/sounds/music/deplatformer.mp3` and `deplatformer-star.mp3`, under `tools/check-sounds.mjs`'s rule 9 (1 MiB each).
  - Made by `instances/divided-world/ui/deplatformer/music/`: the bench's `song.js` and `music.js` as they stand, the band's samples (`make-band.py`, `takes/`), and a `make.mjs` that renders both through an `OfflineAudioContext` in the installed Chromium and encodes them. The samples are declared for `tools/check-licenses.mjs`.
  - The tune is its opening and one round. Its loop point is found as `adflock.overdrive`'s was. Nothing of the commercial sample, the isolated track or the lead sheet the owner sent is in the folder.
- `instances/divided-world/ui/sounds.ts`: two levels of their own, `DEPLATFORMER_LEVEL` and `DEPLATFORMER_MUSIC_LEVEL`, and the nineteen slots.
- A board story that plays each in the order a climb does, then the tune twice round, then the fanfare, for the owner's ear.

A chair's hit and clang are `steel-chair.hit` and `steel-chair.settle-1`, and tape's peel is `autocorrect.peel`: the game has them already.

Boundary: instances/divided-world/ui/sounds.ts

Spec: `sounds.slots` holds these nineteen, once each, on the `game` bus, in the ink `var(--kb-pepperoni)`, each with a `src` and a `gain` above 0 and at most 1. Only the three marked are loops (`loop` is true); `deplatformer.tune` also has a `loopFrom` above 0.

| Key | Caption | Caption's kind | Loop |
|---|---|---|---|
| `deplatformer.jump` | Jump | incidental | |
| `deplatformer.land` | Landing | incidental | |
| `deplatformer.step` | Footstep | incidental | |
| `deplatformer.fall` | Falling whistle | incidental | |
| `deplatformer.flop` | Splat on the ground | incidental | |
| `deplatformer.slip` | Shoes slip | incidental | |
| `deplatformer.hose` | Water sprays | incidental | yes |
| `deplatformer.get` | Reaction picked up | incidental | |
| `deplatformer.send` | Reaction sent | incidental | |
| `deplatformer.away` | Reaction gets away | incidental | |
| `deplatformer.bell` | Ring bell: a chair is coming | important | |
| `deplatformer.chair` | Chair whooshes | incidental | |
| `deplatformer.squash` | Ad pops shut | incidental | |
| `deplatformer.shove` | Ad scrapes | incidental | |
| `deplatformer.star` | Star chimes | incidental | |
| `deplatformer.rise` | Whoosh into the sky | incidental | |
| `deplatformer.gears` | Clockwork ticks | incidental | yes |
| `deplatformer.tune` | Bouncy platformer music | incidental | yes |
| `deplatformer.fanfare` | Star fanfare | incidental | |

Acceptance: `instances/divided-world/ui/sounds.deplatformer.acceptance.test.ts`

## Task 7. The tower on the screen

Model: sonnet
PR: 7, after 3, 5

**Files:**

- `package.json`: `three` and `@types/three`, at the versions current at the build (the bench is on 0.187.0). MIT. Only what is used is imported by name, so that the chunk stays near the bench's 146 KB gzipped; the PR gives its size. It is in no script the board loads first.
- `instances/divided-world/ui/deplatformer/scene.ts` (new): a `Run` as a picture. It owns the canvas, the renderer, the camera and every mesh, and is told what happened by `run.ts`'s events. What the bench's `build`, `draw`, `titlePose`, `want` and `size` do for a post that wears nothing else.
  - The platforms wear their pieces (top and front), a belt's words scrolling; the column wears the author's avatar; the sky, floor, trim and gears are the reader's own board's colors, read from the theme's properties as the other effects read them (`--kb-…`), in light and dark.
  - A roller and a turning block are prisms whose every side wears the platform's own piece, with trim along their edges, turned by `turned`; a block trembles while `warns`. A bridge's piece is cut over its five blocks, each drawn as far down as its `drop`, and trembling from when it is stood on. The bench's `prism`, `blocks` and `joined` are one geometry each.
  - **The star's home is over the middle of the column's top,** 1.5 up. The title and the arrival move it, and each puts it back as it ends. The bench once did not, and it could not be reached.
  - **The moves**: a triple is a somersault forward and a flip one sideways, about the body's middle, the face turning with them; a skid leans back in dust; a kick leaves dust on the wall. The noises are the nineteen of Task 6: a jump's a little higher for each of the chain, a landing's for a kick, a footstep's low for a block about to turn.
  - **The chair** is the game's own model. Raised, it is over one of the reader's shoulders, at the lower corner of the view and nearer the middle on a narrow screen, so that it is in sight from the bell. Thrown, it flies from there in an arc to its `mark`, and after the clang bounces off outward and hurts nobody. The mark lies flat on the platform: a red disc of `MARK`, edged in white, and a red ring that closes on it evenly and meets it as the chair lands.
  - The climber's head is a ball with the reader's own character's avatar over the whole side that faces the camera, and no border. A reader with no character yet has a plain one. An avatar that moves (`docs/plans/2027-01-01-moving-avatars-design.md`) is worn as its still, here and on the column, as it is everywhere but beside posts and on the profile.
    It is the character the HUD has now (`usePlayer().hudCharacter`), so switching characters changes the head at once, on the title and in a climb, and changes nothing else: the climb, its time, what is held and what is washed or peeled stay. `title.ts` draws its picture again for it, as it does when the theme changes. A new avatar that is still loading leaves the old head until it is in.
  - The camera looks in from outside and follows; a drag or a second thumb turns it a little. The view never flashes or shakes.
  - Every draw of chance comes from `useKayfa().chance`, and every time from the frame's own stamp (`tools/check-chance.mjs`, `tools/check-one-clock.mjs`).
  - It is drawn at the device's density, at most 2, and lower where the last second's frames ran long. A hidden page draws nothing.
  - A lost context (`webglcontextlost`; `instances/divided-world/ui/steel-chair/solid.ts` is the precedent) and a renderer that cannot be made are both told to whoever asked. Everything it made is disposed of when it is let go.
- `instances/divided-world/ui/deplatformer/title.ts` (new): the title screen as a still picture: the scene at the title's pose drawn once to a flat canvas with the name's lettering and the star over it (the bench's `title`, `posed`, `named`, `lettering`), after which the renderer is let go. So a page of towers holds pictures and no context.
  - The lettering is a drawing, hidden from a screen reader. The words are the cover's (Task 8).
- `instances/divided-world/ui/deplatformer/hands.ts` (new, pure): keys and thumbs to what is wanted. Arrows or WASD, Space; a stick under the left thumb that starts where the thumb lands, and Jump under the right. A key with Control, Alt or Meta is left alone.
- `tools/check-effect-canvas.mjs`: the new files' lines.
- `instances/divided-world/ui/deplatformer/Tower.board.stories.tsx`: the title and the climb, at a desk's and a phone's width, in each theme, for a one-line post, a full one and one of 3,000 characters.
- The builder's tests: `hands.test.ts`; that a let-go scene leaves no frame asked for and no context held; that a second scene stops the first (one runs on a page); what is told when no context can be made.

**What it costs.** The PR gives the frame rate of a climb at 36 platforms at 1x and 6x CPU, and the memory a page of 20 titles holds.

Acceptance: by eye: the owner checks the title and a climb in the story, on a computer and on their own phone, each kind of platform, each jump, a chair, and the head when the character is switched. Answered in PR 11.

## Task 8. The cover

Model: sonnet
PR: 8, after 2, 4, 6, 7

**Files:**

- `instances/divided-world/ui/deplatformer/Cover.tsx` (new): the row's cover. `instances/divided-world/ui/cut-to-pieces/Cover.tsx` is its model for everything a row cover owes the engine; read it whole first. What this one does:
  - **What it needs, and when.** While the post is within a screen of the window: the length (below), `dealt`, `piecesOf`, `itemsOn`, then the picture and the title. The 3D's code is asked for then, and never for a post that is far. The climb in words needs none of the 3D and no picture, and can be pressed before they are there. Start shows once the 3D is ready.
  - **The length** is the post's text's, as the play was priced (`[...body].length` of the body the effect is given). The effect says it through `said.ts`. Where none has come in two seconds, it is the row's own words' length, so a card whose effect could not be drawn still has a way in. A tower once started keeps its shape if the post is edited.
  - **The title** stands in the row at the bench's height (600 px at most), the row held to it as Cut to Pieces holds its own. Under another card's cover (`useCovered`) it stands as a picture and nothing else happens.
  - **Start** runs the climb in the row on a computer. On a phone (a coarse pointer) it fills the screen: the stage is a `popover="manual"` shown in the browser's top layer, so nothing the post stands in can clip or bend it and it is never moved in the document; where there is no popover it is fixed over the window. Filling the screen adds one entry to the history, so the device's Back leaves it
    (`engine/ui/router.tsx` and `engine/ui/account/Application.tsx` show how an entry is added beside the router's), and leaving any other way takes the entry back. The effect says `holdScreen` while it is filled. A button fills the screen on a computer too.
  - **It pauses** on Escape, on leaving the page or the window, when less than 0.3 of it shows, and when another tower starts. The pause says `Paused. Jump again as you land to go higher. Turn hard at a run and jump to flip.` That is the one place the jumps are told. Paused, the 3D stands still, its sounds stop, and the post's row goes on with any reaction in its five seconds.
  - **Reactions.** A `take` is the deck's `press`, a let-go or a loss its `undo`. `can` is: the reader can react, the kind is neither `own` nor `pending`, and the two together are fewer than `settings.reactionCap`. A kind taken that leaves `pending` is sent if it is in `own`, and refused if it is not; then it flies home and the row's `refusal` is said. A kind another screen or the row sent meanwhile is never taken. The kinds are the instance's own that can still be left, and the post's own (`chips` marked `local`), each with its quadrant. One that cannot be taken now is drawn faint.
  - **With no deck** there are no reactions on the tower, except in a moment: there they are on it, wait five seconds and are gone, and nothing is sent.
  - **The climb in words** is the bench's `told` panel: where the reader stands, the still diagram (hidden from a screen reader), the last twelve lines, the buttons, and one polite status. It has the noises and the fanfare and never the tune.
  - **Sounds** through `useSound`. A jump, a step, a landing and the hose are played with no caption, since the reader's own hand makes them. The tune is fetched at Start and never before: it is not among the card's warmed `sounds`.
  - **The end**, until Task 10: the release, then the post.
- `instances/divided-world/ui/deplatformer/Door.tsx`, `Effect.tsx`, `said.ts` and `kept.ts` (new), as Cut to Pieces' `Door.tsx`, `Effect.tsx`, `status.ts` and `begun.ts`. Until the cover's code is there the post stands as it is, and is inert, since it is about to be seen standing.
- `instances/divided-world/ui/deplatformer/deplatformer.css`. Every button is at least 44 px each way. Forced colors: the panel, the buttons and the title's words in system colors.
- Stories: the cover over a real thread's row (`Deplatformer.board.stories.tsx`, whose instance has the card added to its own lists), at both widths, light and dark, and the climb in words.
- `e2e/deplatformer.spec.ts`: in a real browser, Start, a run and a jump by keys; two touches at once on a phone; Back leaves the filled screen and stays on the page; a page with three towers holds no context until one starts; a climb in words to the star, after which the post's own words are pressed and selected and the row's reactions take a press.
- A reaction already taken when the reader switches characters is sent as the character who took it, as a pending one on the row is (`Pending.character`). One taken afterwards is the new character's. A release is the account's, so a tower climbed as one character is open for all of them.
- The builder's tests, among them: each thing that pauses; the character switched on the title, in a climb and in the climb in words, with a reaction held; a deck that refuses; a deck that changes under a climb; the same post in two places on one page; the phone's entry in the history left every way there is.

Boundary: instances/divided-world/ui/deplatformer/Cover.tsx, instances/divided-world/ui/deplatformer/Effect.tsx, instances/divided-world/ui/deplatformer/words.ts, instances/divided-world/ui/deplatformer/deal.ts, instances/divided-world/ui/deplatformer/tower.ts, engine/ui/cards/types.ts, engine/ui/reactions/deck.ts

Spec: `DeplatformerCover` takes `CoverProps` and `DeplatformerEffect` takes `EffectProps`. The play's configuration is `{ seed }`; anything but a whole number is read as 1.

In a page that lays nothing out, has no `IntersectionObserver` and can draw no 3D (a test's), the post is taken as near and on the screen. The cover stands in `[data-kb-post-row] > .kb-row-cover`, beside the post's words in an element marked `data-kb-words-box`, in `renderInWorld` (`engine/ui/test-world.tsx`), whose instance has four reactions, one to a quadrant.
Everything here is settled within three seconds of fake timers from the mount, with no effect mounted beside it: the length is then that of the row's own words, as `piecesOf` reads them, joined by single spaces. With the effect mounted for the same play it is the post's body's.

What is on the screen:

- A group named `This post is a tower`, with the words `This device can't draw the tower. It can still be climbed in words.` and a button `Climb in words`. There is no `Start`.
- Pressed, the title goes, and a group named `Climb in words` takes its place and holds the focus. In it: where the reader stands (`On the ground`, `Platform 3 of 12`); a group named `What has happened`; one element with the role `status`; and buttons `Hop`, `Leap`, `Wait`, `Duck`, the one thing that can be done here (named by `use`'s label, or `Nothing to do here`), `Let go`, `Say again` and `Leave`.
  A button that would do nothing (`Nothing to do here`; `Let go` with none held) has `aria-disabled="true"` and does nothing.

What it does:

- The tower is `dealt(seed, length)`, its reactions `itemsOn` that tower with the instance's kinds, and the words are `climbInWords` over them. Each platform `i` wears piece `i % pieces` of the post, so its `said` is that piece's. A reaction is called by its emoji and its name as the row has them, with a space between. With nothing in `wearing` there is no ad, goop, tape or chair in the climb (what each adds is Task 9's).
- The status says `start`'s words first, and then what each press says. The last twelve are in `What has happened`.
- With the focus in the group, the keys `h`, `l`, `w`, `d`, `e`, `x`, `r` are the buttons in the order above, in either case; Escape is `Leave`. A key that does something is prevented; one whose button would do nothing does nothing, `e` with nothing to do here among them, and passes no beat. With Control, Alt or Meta none does anything or is prevented.
- `Leave` brings the title back, with the focus on `Climb in words`, and the next climb starts from the ground. Nothing is kept of the one left.
- **The star**: on the press that reaches it, `release` is called once with the play's id, before anything of the end is shown, so it is sent though the cover is taken away at once. `cover.open` is called once, within five seconds. Neither before. A `release` that is refused, throws or never answers changes nothing here. The play coming into `released` in that time does not end it sooner than it would end.
- **Kept** under `kb-reader:<the play's id>` in `localStorage`: `{ met, best }`. `met` is true once the title has stood. `best` is the fewest seconds a climb has taken, from its start to the star, or null. A slower climb does not change it. `won: true` is kept beside them from the star until `release` has answered yes.
- A cover mounted where `won` is kept and the play is not in `released`: `release` is called once more and `cover.open` once, with no climb.
- A play in `released` as the cover mounts: nothing of the tower is drawn, `cover.open` is called once and `release` is not.
- **Reactions**, with a deck in `reactions`: taking one calls `press` with its kind once; `Let go` calls `undo` with it; a fall calls `undo` for each held. Where `canReact` is false, where the kind is in `own` or `pending`, and where those are as many as the settings' `reactionCap`, it is not offered and not taken. When a kind taken is no longer in `pending` and is in `own`, the status says `🔥 Fire sent.`, with its own emoji and name. When one is no longer in `pending` and is not in `own`, and the climb did not let it go, the status says `🔥 Fire got away.` and it is on its platform again. With no deck, no reaction is ever said or offered.
- **`moment` true**: nothing is read from or written to `localStorage`, and `release` is not called. Reactions are offered though there is no deck, as many in all as the settings' `reactionCap`; each is held five seconds and then sent nowhere, and the status says nothing of it. The star still calls `cover.open`.
- `settling`: its last call is `false`, once the title stands, and after it is taken away.
- Taken away in the middle, or won and taken away at once, nothing throws and no timer of its own calls `cover.open` after.

**Played again.** With the play in `released`, `cover.shut` 0 and the effect's `Play again` pressed, `cover.encore` is called with the play's id. The cover the engine then mounts (the play still in `released`) shows the title, with a button `Back to the post` beside `Climb in words`, which calls `cover.open`. No reaction is said or offered in it. At the star `release` is not called, `best` is kept where it is less, and `cover.open` is called once within five seconds.
`Leave` goes to that title. A reload is not a replay: the post is open.

The effect:

- Given `cover` with `shut` above 0: `show` is called with `{ progress: 0, state: 'Deplatformed', ends: 'Ends when you reach the star.', yours: true, controls: [], notes: {} }`.
- `shut` 0: `state` is `Climbed in 1:42` from `best` (minutes and two digits of seconds, rounded down), or `Climbed` where there is none; `progress` is 1; `yours` is false; there is no `ends`; and `controls` is one, `{ kind: 'press', label: 'Play again', run }`.
- `followed` is called once, at the first climb begun with both mounted, and never in a moment. In a moment there is no `Play again`.
- With no `cover`: the children alone, and `show` is not called with a view. In every case the children are drawn once, and the same element stays mounted when `cover` comes or goes.

Acceptance: `instances/divided-world/ui/deplatformer/Cover.acceptance.test.tsx`, `instances/divided-world/ui/deplatformer/Effect.acceptance.test.tsx`

## Task 9. What else the post wears

Model: sonnet
PR: 9, after 8

**Files:**

- `instances/divided-world/ui/deplatformer/worn.ts` (new, pure): the post's other plays (`CoverProps.wearing`) as what stands in the tower. The design's table, section 5.
- `instances/divided-world/ui/deplatformer/scene.ts`, and files beside it for each part that is more than a few lines:
  - **Hot Box**: fog in its color, thinner as it ages.
  - **Feelin' Fab, Feelin' Glam**: the sky, stronger with each, and their light on the platforms. The cards' own effects are the source of their colors.
  - **Steel Chair**: the game's own model (`instances/divided-world/ui/steel-chair/mesh.ts`, `objects.ts`), thrown as Task 7 draws it. The bell sounds as it is raised.
  - **Autocorrect**: each strip, read off the live row (`.dw-ac-piece`) as it is drawn, lies over the word it changed and curls off when it is stepped on. One that runs past a platform's piece is cut there, and the next platform wears the rest. Under it is the word the tape covered. On a belt, a roller, a turning block and a bridge the strip is part of the picture and does not come off, and the words say no tape there.
  - **Whoops!**: one field of how deep the goop lies over the post, read from its canvas as the reader's own screen has it, so what they washed before is washed here. Every platform wears its own piece's goop (the bench's `ink.js`). Dragging hoses it off from up to 12 away; F does on a keyboard. Keep its rule that what is drawn, what slips and what is washed are one field.
    - **It is smeared.** A foot that slides drags the goop behind it into streaks and carries some on to clean words, where it thins out; a landing and a chair splash it (the bench's `smear` and `splat`). A smear is goop: it slips, covers and washes as any does. Nothing is marked ahead of the foot, and no goop is made: the builder's tests hold both, over the field alone.
    - A smear is the climb's own. The opened post has what was washed gone and the rest where it always was.
  - **Glitter Bomb**: falling, in its own inks (`GLITTER_INKS`), lightly.
  - **Laugh Track**: its sound the first time in a climb that a platform with its phrase is landed on. **THIS**: its arrow over the platform with its phrase. **Heads Will Roll**: a platform's reaction circles it. **Overreaction**'s emoji are already among the kinds to collect (Task 8).
  - **AdFlock**: its windows, in its five looks. Their words are the bench's `ADS`; the owner approves them in PR 11. Pressing an X is the board's own way to shut one.
  - Everything else is on the platforms as the picture shows it, so Console Slog's show its empty prompt and read nothing in words. Stick Around and Present For You are as they always are once the tower is gone. Where an effect is played on the thread or the author (Feelin' Glam, Glitter Bomb), it comes to the tower as it comes to the post. Each part is off under the setting that turns its own effect off on the board, where it has one.
- `instances/divided-world/ui/deplatformer/Cover.tsx`: the same in the climb in words: what each platform reads, with `(goop)` for the words under goop, its ad, its tape and its goop, and the chairs.
- **What a reader cleared stays cleared.** `instances/divided-world/ui/reader-clears.ts` (new): the page's own list, by play, of the strips peeled and the strokes washed in a climb. `instances/divided-world/cards/autocorrect/Effect.tsx` and `instances/divided-world/cards/whoops/Effect.tsx` take what is in it as a reader's own peel and wash, which they already have and never save.
  The post's own author climbs as any reader: what they clear this way is not put in a save either. Their tests gain: a strip peeled through it is gone on the opened post; `save` is not called for it, by the author or by anyone; it is back after a reload, as a reader's own wash is.
- The stories gain one for each, one with all of them, and the climb in words with all of them.

**What it costs.** The PR gives the frame rate of a climb at 18 platforms with everything on, at 1x and 6x CPU.

Boundary: instances/divided-world/ui/deplatformer/worn.ts, engine/ui/cards/types.ts

Spec:

```ts
// worn.ts
export interface Worn {
  /** Hot Box's fog: its color, and how thick it is, 1 as it lands. */
  readonly fog: { readonly color: string; readonly thick: number } | null;
  readonly fab: 0 | 1 | 2 | 3;
  readonly glam: 0 | 1 | 2 | 3;
  readonly chairs: 0 | 1 | 2 | 3;
  readonly tape: boolean; readonly goop: boolean; readonly glitter: boolean; readonly heads: boolean; readonly ads: boolean;
  /** Laugh Track's phrases, each play's in the order its caster gave them, and THIS's, both in the order the plays were made. */
  readonly laughs: readonly string[]; readonly points: readonly { readonly phrase: string; readonly words: string }[];
}
/** `now` is in milliseconds, as `Date.now` has it. */
export function wornBy(wearing: readonly CardPlay[], released: ReadonlySet<string>, now: number): Worn;
```

- With nothing: `fog` null, the counts 0, the rest false and the lists empty.
- By card key: `hot-box` is `fog`, `feelin-fab` `fab`, `feelin-glam` `glam`, `steel-chair` `chairs`, `autocorrect` `tape`, `whoops` `goop`, `glitter-bomb` `glitter`, `heads-will-roll` `heads`, `adflock` `ads`, `laugh-track` `laughs` (each cue's `phrase` in its configuration's `cues`), `this` `points` (its configuration's `phrase`, and its `words` or an empty string). Any other card is nothing.
- `fab`, `glam` and `chairs` are how many plays of each there are, at most 3.
- `fog` is the latest `hot-box` play's (by `playedAt`): its configuration's `color`, and `thick` from 1 at `playedAt` evenly to 0.45 three days on, and 0.45 from then.
- It is handed the plays that are live and drawn, and leaves none of those out for being reversed, caught or face down. A play in `released` counts for nothing. A play with a `reach` counts as any other.
- A configuration that is not what its card writes (a missing color or phrase, `cues` that is no list) never throws: that play is left out, as if it were not there, and a cue with no phrase likewise. So an earlier Hot Box with a color is the fog where the latest has none.

Acceptance: `instances/divided-world/ui/deplatformer/worn.acceptance.test.ts`

## Task 10. The arrival and the ending

Model: sonnet
PR: 10, after 9

**Files:**

- `instances/divided-world/ui/deplatformer/arrival.ts` (new): the first time a reader meets the tower (`met` is not yet kept). The bench's `arrive`, `apart`, `pieces`, `shards`, `settle`, and its times, `COMES`. As it ends the star goes home (Task 7). It starts when a quarter of the post or of the window shows, the cover is not under another, the page is visible and the 3D is ready.
  - The post stands until then. Where the 3D is not ready by the end of the first look (0.9 seconds on the screen), or cannot be had, the title comes with no arrival. Under reduced motion it fades in. A tower first met under another cover has none.
  - A press, or leaving the page, goes straight to the title. `met` is kept as it starts.
  - No sound plays before the reader has pressed something on the page; the browser sees to that.
- `instances/divided-world/ui/deplatformer/ending.ts` (new): the star. The bench's `honor`, `ceremony`, `card`, `open_` and its times, `END`. The release has been sent before the first frame of it (Task 8).
  - A press, Escape, Enter or Space goes to the white. Leaving the page opens the post at once.
  - Under the white the cover opens and the row draws to the post's height; on a phone the filled screen goes and the post is in the middle of the window; then the white clears. Focus is handed to the post.
  - Under reduced motion: the card, a fade, the post. In words: the fanfare, the card over the panel, the same white, and the star said in the status.
  - `POST GET!` is a drawing, hidden from a screen reader.
- The stories gain both, and the arrival of a post under ink and smoke. `e2e/deplatformer.spec.ts` gains: the arrival once and not on the next load; a skip in the first look and in the break; a page hidden in each; the ending skipped; the post's own words pressed after each.
- The builder's tests: each condition the arrival waits on, one by one; that no path through either leaves the row inert, held to a height, or covered by white.

Acceptance: by eye: the owner checks the arrival and the ending in the story, on a computer and on their own phone. Answered in PR 11.

## Task 11. The card

Model: sonnet
PR: 11, after 4, 10

**Files:**

- `instances/divided-world/cards/deplatformer.ts` (new) and its line in `cards/index.ts`: the rules. `seeded`, `drawsEffect: {}`, `stack` 1, `price` 500. `playPrice` is Whoops!'s, over three settings of its own. The shared arithmetic goes in one function both call.
- `instances/divided-world/settings.ts`: the economy's `'deplatformer.perLength': 25, 'deplatformer.lengthStep': 500, 'deplatformer.mostAdded': 200`. `settings.test.ts` holds the table.
- `instances/divided-world/ui/cards/deplatformer/ui.ts` (new) and its line in `ui/cards.ts`: the words of the design's section 10, every number read from the settings, `coversRow`, and the seventeen noises and the fanfare in `sounds`. The tune is not in it (Task 8).
- `instances/divided-world/ui/index.ts`: `rowOrder` becomes `['tune-it-out', 'its-curtains', 'cut-to-pieces', 'deplatformer', 'hot-box', 'adflock']`.
- The lists that name every card: `cards/cards.test.ts` (its line, the legendaries, the Booster's shares), `ui/moment.test.tsx`, `ui/broken-cards.test.tsx`, `ui/card-code.test.tsx`, `ui/covers-words.test.tsx`, and whichever others the run finds.
- Stories in `Bands.board.stories.tsx` and `OriginEffects.board.stories.tsx` where the other cover cards have theirs.
- `e2e/deplatformer.spec.ts` gains the card among the others: Cut to Pieces over it is solved to the title and the title then starts; Tune It Out over it shows the title on its screen; a rewind and a moment hold the tower, and the moment's star sends nothing; the ORIGIN box holds it.
- **Amendments** to four laid tests of other plans, since each pins a list this card joins. The PR waits on the owner for them:
  - `docs/plans/2026-12-17-card-info-acceptance`: the count goes from what main has to one more, and the copy gains this card's entry, in the design's words.
  - `cue-words.acceptance.test.tsx`: its list of cues gains `['deplatformer', 'Get to the top!', 'tap']`.
  - `docs/plans/2026-12-21-effects-deck-acceptance`: the roster leaves out this card, by name, with the reason: a segment is a design of its own.
  - `docs/plans/2026-12-28-cut-to-pieces-acceptance`: `cut-to-pieces.acceptance.test.tsx`'s `rowOrder` gains the card.

Boundary: instances/divided-world/index.ts, instances/divided-world/ui/index.ts, engine/rules/cards.ts, engine/rules/instance.ts, engine/ui/tips/problems.ts

Spec:

The rules, from `instance.cards` by the key `deplatformer`:

- The name is `DEPLATFORMER`; it is `pepperoni`, `legendary`, `seeded`, with a `stack` of 1; its play is a Move's (`playOf` is `cast`), it draws an effect, and it declares no author clear and no `lasts`.
- `validateConfig` gives `{}` for anything (`{}`, `undefined`, `{ seed: 4, x: 1 }`): the seed is the server's.
- Through `decidePlay`, with the instance's settings, by the post's length: 0 and 499 cost 0, 500 costs 25, 999 costs 25, 1000 costs 50, 4000 costs 200, 100000 costs 200. With `economy`'s `deplatformer.perLength`, `deplatformer.lengthStep` and `deplatformer.mostAdded` changed to 10, 100 and 30: 99 costs 0, 100 costs 10, 1000 costs 30. Changing `whoops.perLength` changes nothing here.
- Through `decideSet` on a post of any length: a price of 0 and a configuration of `{}`.
- It lands on the player's own post as on anyone's. A second one is refused on a post that wears a live one; one that has ended is not counted.
- A Mod Bot: `staffOffers` is true, and what `staffConfigOf` falls back on is `{}`. The card gives no `staffOptions`.
- `seen`, for a play by Sam 2 hours ago: `Sam turned this post into a tower, 2 hours ago. Each reader climbs it once, and it stays open for them.` With no name, `Someone`.
- The machine sells it at 500.
- `instanceProblems(instance)` and `instanceUiProblems(instanceUi, instance)` are empty.

The card on the screen, from `instanceUi.cards` by the key:

- `coversRow` is true, with a `Cover` and an `Effect` and no `ConfigForm`; not `foldsRow`, `fillsRow`, `takeover` or `leavesRow`. `status` is `Deplatformed`. `cue` is `{ words: 'Get to the top!', gesture: 'tap' }`. The tagline is `Read it and leap.` `sounds` are Task 6's keys in its order, less `deplatformer.tune`.
- `summary` is `Turns a post into a tower. Each reader has to climb to the star to read it.` `lasts` gives `Until each reader reaches the star`. There is no `setNote`.
- `effect` gives: `Turns the post into a tower to climb, built out of its own words. Each reader who reaches the star at the top can read the post, on every device, from then on. Until then they can’t read it, react to it, quote it or edit it, even if they wrote it. There are reactions on the way up: touch one and it’s left on the post 5 seconds later, unless it’s let go or knocked loose first. A longer post is a taller tower. The tower can also be climbed in words, with the keyboard or with buttons.`
  A test takes a straight apostrophe or a typeset one, here and in every other sentence of the plan.
- `extra` gives `Long post, +0.25 per 500 characters`; with the settings changed to 10, 100 and 30, `Long post, +0.10 per 100 characters`.
- `rowOrder` is `['tune-it-out', 'its-curtains', 'cut-to-pieces', 'deplatformer', 'hot-box', 'adflock']`.

Acceptance: `instances/divided-world/ui/deplatformer.acceptance.test.tsx`

## Task 12. The card's picture and mark

Model: sonnet
PR: 11, after 4, 10

**Files:** `instances/divided-world/ui/cards/deplatformer/art.webp` with its copies (`node tools/make-art-copies.mjs`), `mark.svg` (a star over two steps, that reads at 18 px), `art.json`, and the scene that renders it. `specs/card-art.md` and `instances/divided-world/ui/cards/README.md` are the contract; the scene of a card rendered lately is the model for the light.
The picture: looking up a clockwork tower whose platforms are pieces of a forum post, a small climber with a ball for a head in mid-leap between two of them, a gold star at the top, in Pepperoni's yellow. No words that can be read, no logo, no real person, and nothing of another game's: no cap, no mustache, no eyes on the star.

Acceptance: by eye: the owner checks the picture on the large card and in the hand, and the mark at 18 px on a post. With it, everything the plan left to the eye and the ear: the title, a climb, the arrival and the ending on a computer and on their own phone; each effect in the tower; the ads' words; the climb in words, heard through a screen reader once; the nineteen sounds and their captions, and their levels.

## Review focus

- **The same tower on every browser.** The bot runs in the reader's browser, and two browsers' sines can differ in their last digits, so one might climb a tower the other deals again. Say how often that could be, and whether the trigonometry the deal turns on should be made exact.
- **The jumps together.** A triple, a flip and a kick off the column can each pass a platform by. That is allowed, and no reaction or ad is owed. What they must not do is leave the body inside a platform, above the star's reach for good, or on a roller that a peg holds it against.
- **Every way out.** Each row of the design's section 7, tried: a climb lost in the middle by a lost context, a card ended by an admin mid-climb, a post deleted or edited mid-climb, a release that fails twice and the next visit.
- **A page that cannot be scrolled, and keys taken from it.** Arrows and Space only while a climb runs and holds the focus. On a phone, where a finger can scroll the page past a title, and that the filled screen always shows its way back.
- **The history entry**: Back from a filled screen, Forward after it, a link pressed just after, a tower on a page reached by Back.
- **The masks.** That no request, event or name on the screen tells anyone that a reader is climbing or has climbed, and that a reaction from a tower is the same request as one from the row, its time of sending included. The climber wears the reader's own avatar on their own screen alone.
- **Reactions pressed in two places at once**: the same post in its thread and in an ORIGIN box, a second tab, and a kind sent from the row after the post is open while one is still held.
- **What the words read out** against what the platforms show: words under ink, foil, a sticker, smoke; a word an effect wrote; a hidden post; a spoiler; a picture that carries words of its own. A word that is covered must not be readable by ear.
- **What a climb costs the page**: what is held for a post that is far; twenty towers in one thread; a page left open on a paused climb; a phone that is hot.
- **The picture of the post**: an avatar that is slow or gone, a font that has not loaded, a very tall post, a post of pictures alone, a theme switched while the title stands.
- **Motion.** That reduced motion has no swoop, no fly-apart and no flight, and that the climb's own movement is what the reader asked for by pressing Start.
- **Two covers.** A curtain, a set or a puzzle over it: no arrival, no sound and no 3D until it is gone.
- **Plays already on an instance** are none: the key is new. An instance whose stored economy has no `deplatformer.*` yet reads the defaults, or refuses to start; which, and that the release writes them first.
