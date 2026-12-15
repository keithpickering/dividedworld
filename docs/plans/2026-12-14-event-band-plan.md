Record, written 2026-12-14.

# The event band: plan

Carries out `docs/plans/2026-12-14-event-band-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-14-event-band-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-14-event-band-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node --test <file>`, `node tools/test-e2e.mjs <spec>`). Run
`npm run typecheck` and `npm run build` once after the last task, with the tail in the PR. No database, bucket or
connector is touched.

The look is `docs/research/2026-12-14-event-band/hype-card.html`, opened from a checkout: its layout, its five stories
and their order of events, and its sounds. It is not code to copy. Its air is a shader of its own (the build uses the
instance's haze), its colors are literals (the build uses the glass's tokens), its lengths are the bench's, and its
four reaction buttons are not built (design, §2 item 3).

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 to 4 and 6 are engine. Task 5 is Divided World's sounds. Divided World's content reaches the
engine through `GlassTheme.smoke` (the `event` recipe and its tints, Task 3), `UiInstance.classLooks` (the patterns,
as now), `GlassTheme.classes` (the class colors, as now) and `UiInstance.eventBand` (the sounds, Task 6). No instance
is named in the engine.

**The masks.** Nothing here adds a response, a payload, a Realtime event or a timing. The band is drawn from the
Act's public payload and `ThreadPerson.turns`, which the thread's page already carries.

**Ways out.** No state is added.

**The PR shows** pictures (`npm run shots` or by hand) of each of the five stories at rest at 1440px and 390px, on
the light and the dark board, in high contrast and with smoke off, and a screen recording of each story's entrance
with sound.

## Task 1. What a band says

Model: sonnet

**Files:**
- `engine/ui/thread/event.ts`, new and pure (types from `../data/api.ts` only): `eventCard`, which reads a reveal or
  an announced Turn into what its band shows.
- `engine/ui/thread/lines.tsx`: `announceWords` stays as it is and `eventCard` builds its Turn sentence from the same
  four phrasings; the two are held together by the builder's test (`engine/ui/thread/lines.test.tsx`), so a change
  to one is seen in the other.
- The builder's tests: `engine/ui/thread/event.test.ts`.

Boundary: engine/ui/thread/event.ts

Spec:

```ts
export type EventStory = 'unseal' | 'cut-slam' | 'cut-mount' | 'slam' | 'scan';
export type EventEffect = { readonly state: 'ahead' } | { readonly state: 'landed'; readonly at: string };
export interface EventCard {
  readonly kind: 'reveal' | 'turn';
  readonly story: EventStory;
  /** The class key a Turn says it leaves, or null. */
  readonly from: string | null;
  /** The class key a reveal names or a Turn says it Turns to, or null. */
  readonly to: string | null;
  /** A reveal's message, or ''. */
  readonly line: string;
  readonly effect: EventEffect | null;
  /** The whole of it in one sentence, for a screen reader. */
  readonly sentence: string;
}
export interface EventAct { readonly id: string; readonly kind: string; readonly payload: Readonly<Record<string, unknown>> }
export function eventCard(
  act: EventAct,
  name: string,
  className: (key: string) => string,
  turns: readonly { readonly act: string; readonly at: string }[],
): EventCard | null;
```

"Named" below means the payload field is a string that is not empty. `C(x)` is `className(x)`. `N` is `name`.

| `act` | what `eventCard` returns |
| --- | --- |
| `kind: 'unmask'`, `class` named, no `message` (absent, `''` or not a string) | `kind: 'reveal'`, `story: 'unseal'`, `from: null`, `to: class`, `line: ''`, `effect: null`, `sentence: "N revealed: C(class)"` |
| `kind: 'unmask'`, `class` named, `message` named | the same with `line: message` and `sentence: "N revealed: C(class) — “message”"` (an em dash with a space either side, curly quotation marks) |
| `kind: 'unmask'`, `class` not named | `null` |
| `kind: 'unmask'`, any `via` | `via` changes nothing |
| `kind: 'announce'`, `what: 'turn'`, `was` and `class` both named | `kind: 'turn'`, `story: 'cut-slam'`, `from: was`, `to: class`, `line: ''`, words `"has Turned from C(was) to C(class)."` |
| the same, only `was` named | `story: 'cut-mount'`, `from: was`, `to: null`, words `"has Turned, leaving C(was)."` |
| the same, only `class` named | `story: 'slam'`, `from: null`, `to: class`, words `"has Turned to C(class)."` |
| the same, neither named | `story: 'scan'`, `from: null`, `to: null`, words `"has Turned."` |
| `kind: 'announce'`, `what` anything but `'turn'` (`'debut'`, absent) | `null` |
| any other `kind` | `null` |

A Turn's `sentence` is `N`, a space, its words, and then by its effect:

| `payload.ahead` | `turns` | `effect` | the sentence ends |
| --- | --- | --- | --- |
| not `true` (absent, `false`, `'true'`) | anything | `null` | with the words |
| `true` | no entry whose `act` is `act.id` | `{ state: 'ahead' }` | `" It takes effect at the next settlement."` |
| `true` | an entry whose `act` is `act.id` | `{ state: 'landed', at }`, that entry's `at` | `" It has taken effect."` |

Invariants: a Turn's `line` is always `''`, whatever `message` its payload holds. A reveal's `effect` is always `null`.
`eventCard` calls `className` only with `from` and `to`, changes none of its arguments, and gives equal results for
equal arguments. An entry of `turns` for another Act changes nothing; of two for the same Act (which the database's unique index rules out), the first is read. A reveal's sentence never says when anything takes effect, and a Turn's never holds a `message`.

Acceptance: `engine/ui/thread/event.acceptance.test.ts`

## Task 2. The moves and the entrance's beats

Model: sonnet

**Files:**
- `engine/ui/glass/moves.ts`, new: the named moves. `MOVE_NAMES`, the `MoveName` type, and
  `move(name, ms, feel)`, which returns the keyframes and options one element animates with (Web Animations), easing
  from the feel (`engine/ui/glass/motion-tokens.ts`). A move that animates `clip-path` or `filter` ends on the value
  that clears it, and `play(el, name, ms, delay)` cancels the animation when it finishes so nothing is left on the
  element at rest (`engine/ui/glass/motion.ts`'s header says why: a filter makes an element the containing block of
  the glass's fixed smoke). The header says the moves are the glass's and names #1722.
  - `open`: clip from the middle line outward. `wipe`: clip from the left. `rise`: up out of a mask. `slam`: in from
    the right, skewed and stretched, stopping dead with a small overshoot. `punch`: a scale of about 1.02 falling to 1.
    `glint`: a bar of light crossing. `drain`: fill to hollow, slipping along a cut. `part`: two halves sliding apart.
    `cross`: a line drawn across. `sweep`: a marker across and back. `fade`: opacity and a short rise. `flare`:
    opacity up fast and down slow. `drift`: a long, slow slide to rest.
- `engine/ui/thread/event-timeline.ts`, new and pure: `eventTimeline` and `restCue`. The times are the bench's
  (`play`, `unseal`, `cut`, `slam`, `mount`, `scan` in `hype-card.html`), brought to the constraints below.
- The builder's tests: `engine/ui/glass/moves.test.ts` (every name has a move; a clipping move ends cleared; each
  feel's easing), `engine/ui/thread/event-timeline.test.ts`.

Boundary: engine/ui/glass/moves.ts, engine/ui/thread/event-timeline.ts, engine/ui/thread/event.ts

Spec:

```ts
// engine/ui/glass/moves.ts
export const MOVE_NAMES: readonly ['open', 'wipe', 'rise', 'slam', 'punch', 'glint', 'drain', 'part', 'cross', 'sweep', 'fade', 'flare', 'drift'];
export type MoveName = (typeof MOVE_NAMES)[number];

// engine/ui/thread/event-timeline.ts
export type EventPart = 'window' | 'seams' | 'star' | 'eyebrow' | 'name' | 'ghost' | 'from' | 'blade' | 'chevron'
  | 'plate' | 'shutters' | 'mount' | 'scan' | 'pane' | 'bloom' | 'glint' | 'air' | 'line' | 'foot';
/** What the band does itself, to the seams and the air, where no element is moved. */
export type StageMove = 'run' | 'turn' | 'thicken';
export type EventCue = 'open' | 'latch' | 'blade' | 'arrive' | 'hit' | 'empty';
export interface Beat { readonly at: number; readonly ms: number; readonly part: EventPart; readonly move: MoveName | StageMove }
export interface Sting { readonly at: number; readonly cue: EventCue }
export interface EventTimeline {
  readonly beats: readonly Beat[];
  readonly stings: readonly Sting[];
  /** When the plate lands, or null where the story names no class to land on. */
  readonly hitAt: number | null;
  /** When the air thickens, in the story that names nothing; else null. */
  readonly thickensAt: number | null;
  readonly endsAt: number;
}
export function eventTimeline(story: EventStory, pace?: number): EventTimeline;
export function restCue(story: EventStory): EventCue;
```

Times are milliseconds from the entrance's start. "After" and "before" are strict; "at or after" and "at or before" allow the same time. Where a row asks for a sting or a beat without a count, one such is enough and others may exist. "The beat of X" is the one beat whose `part` is X; where a part has
two beats the row says which by its `move`. A beat's end is `at + ms`.

For every story, at the default pace:

| what | what holds |
| --- | --- |
| `beats`, `stings` | each in ascending `at`, where two may share one; every `at` is an integer of 0 or more and every `ms` an integer above 0 |
| the first beat | `{ at: 0, part: 'window', move: 'open' }` |
| the first sting | `{ at: 0, cue: 'open' }`, and no other sting is `open` |
| `seams` | one beat, `move: 'run'`, starting at 100 or sooner |
| `star`, `eyebrow`, `name` | one beat each; `star` is `wipe`, `eyebrow` is `fade`, `name` is `rise`; `star` starts before `eyebrow`, `eyebrow` at or before `name`; all three start before 1200 |
| `from`, `blade`, `chevron`, `plate`, `shutters`, `mount`, `scan`, `bloom`, `glint`, `pane` | none of their beats starts before 1200 |
| `line`, `foot` | one beat each, both `fade`; `line` starts at or after the start of every beat of the row above; `foot` starts at or after `line` |
| `endsAt` | the latest end of any beat, and at most 5000 |
| every beat's `move` | `run` on `seams`; `turn` or `thicken` on `air`; on every other part, one of `MOVE_NAMES` |

By story:

| story | what holds |
| --- | --- |
| `unseal`, `cut-slam`, `slam` | `hitAt` is a number and `thickensAt` is null. Exactly one sting is `hit`, at `hitAt`. A `pane` beat `punch`, a `bloom` beat `flare` and an `air` beat `turn` each start at `hitAt`. One `glint` beat, `glint`, starts at or after `hitAt`. One `ghost` beat, `drift`. No `mount` and no `scan` beat. No sting is `empty`. |
| `cut-mount`, `scan` | `hitAt` is null. No sting is `hit`. No `bloom`, `glint`, `ghost`, `plate` or `shutters` beat, no `pane` beat `punch`, and no `air` beat `turn`. |
| `unseal` | `plate` has one beat, `wipe`. `shutters` has one beat, `part`, starting after `plate` starts. `hitAt` is at or after the `shutters` beat's start and at or before its end. A `blade` sting comes before `hitAt`, and a `latch` sting before that. No `from`, `blade` or `chevron` beat. |
| `cut-slam`, `cut-mount` | `from` has two beats: `wipe` first, then `drain`. `blade` has one beat, `cross`, starting after the `wipe` ends and at or before the `drain` starts. A `blade` sting is within 100ms before the `cross` starts, or at its start. `chevron` has one beat, `fade`, starting at or after the `drain` starts. |
| `cut-slam` | `plate` has one beat, `slam`, starting at or after the `drain` starts. An `arrive` sting is at the `slam`'s start. `hitAt` is after the `slam`'s start and at or before its end. |
| `cut-mount` | `mount` has one beat, `wipe`, starting at or after the `drain` starts. A `latch` sting is at or after that beat's start. `thickensAt` is null and no sting is `empty`. |
| `slam` | `plate` has one beat, `slam`; an `arrive` sting at its start; `hitAt` after its start and at or before its end. No `from`, `blade`, `chevron` or `shutters` beat. |
| `scan` | `mount` has one beat, `wipe`. `scan` has one beat, `sweep`, starting after `mount` starts. `thickensAt` is a number at or after the `sweep`'s start. An `air` beat `thicken` starts at `thickensAt`, and exactly one sting is `empty`, at `thickensAt`. No `from`, `blade` or `chevron` beat. |

Pace: `eventTimeline(story)` is `eventTimeline(story, 1)`. For a finite `pace` above 0, `eventTimeline(story, pace)`
has the same beats and stings in the same order with the same parts, moves and cues, and every `at`, `ms`, `hitAt`,
`thickensAt` and `endsAt` is `Math.round` of the default's times `pace`, except that an `ms` is never below 1. A
`pace` of 0, below 0, `NaN` or infinite throws a `RangeError`.

`restCue` is what a band drawn at rest sounds once: `hit` for `unseal`, `cut-slam` and `slam`; `empty` for `scan`;
`latch` for `cut-mount`.

Acceptance: `engine/ui/thread/event-timeline.acceptance.test.ts`

## Task 3. The air: a surface, and a tint for each class

Model: sonnet

**Files:**
- `engine/ui/types.ts`: `'event'` joins `GlassSurface`. `GlassTheme.smoke` gains
  `tints?: Partial<Record<GlassSurface, Readonly<Record<string, string>>>>`: for a surface, a recipe's name for each
  class key. The comment says a tint is a surface's recipe once a class is named on it.
- `engine/ui/glass/Smoke.tsx`: a prop `tint?: string` (a class key). With one, and a tint named for the surface and
  the key, the smoke takes that recipe's colors; else the surface's own. The layers' elements are kept and only
  their color changes, as when `surface` changes (the header at the "Moving between surfaces" note), so base.css
  fades it and `MotionCanvas` redraws while it fades. `useSurfaceStyle` is unchanged: the calm is the surface's.
- `engine/ui/glass/apply.ts`: `classLargeText.event` is `'none'`, with a comment: the band's class words are ink on a
  class's fill (the plate) and body ink in a class's border (the hollow plate), never a class's large color. This is
  the one place the build leaves the bench, where the hollow plate's word is the class's color: at that size it is
  body text, and a class's `large` color is held only as large text.
- `tools/check-glass-contrast.mjs`: a surface's tints are read with its recipe. Each tint names a recipe the theme
  defines and a key in the theme's `classes`, on a surface the engine lists; every text token and pane kind the
  surface is held to is held against each tint's worst pixel as against the recipe's; and the surface's ceilings in
  `e2e/glass-ceilings.json` are the worst over its recipe and its tints. `tools/test-glass-contrast.mjs` drives each
  red. **Poisons:** a tint that names a recipe the theme does not define; a tint keyed by a class the theme does not
  have; a tint on a surface the engine does not list; a tint whose recipe is bright enough to put body text on a pane
  under 4.5:1 while the surface's own recipe passes; a theme with no recipe for `event`.
- `instances/divided-world/ui/glass.json`: a recipe `event` in the house colors (the `page` recipe's two colors, at
  the bench's dimness), `surfaces.event`, and six recipes `event-face` to `event-lurker` named by
  `tints.event`: each keeps the top layers' cool blue and takes the class's `fill` for the floor layers, at opacities
  the guard passes. `e2e/glass-ceilings.json` is written again (`--write`).
- `engine/ui/glass/base.css`: `.kb-glass-earned::after` reads `var(--kb-glass-earned-bloom, var(--kb-glass-bloom-ready))`,
  so a caller may give the bloom a class's fill. Its comment says the third bloom is drawn behind what was just
  earned or just named. `engine/ui/glass/Seam.tsx`'s header names the band's top and foot beside the menu bar and
  the HUD.
- `engine/ui/test-world.tsx` and every other `GlassTheme` in tests and stories (`testGlass`): `event` is named.
- The builder's tests: `engine/ui/glass/Smoke.test.tsx` (a tint's colors are drawn; an unknown key falls back to the
  surface's recipe; changing `tint` keeps the layers' elements), `tools/test-glass-contrast.mjs`.

Acceptance: by eye: in the band's stories (Task 7), the air is the house's before the hit and at rest in the stories
that name no class to land on, and turns to each of the six classes' colors; the pane's text is as legible under
Heel's and Jabroni's air as under the house's.

## Task 4. The band's face

Model: sonnet

**Files:**
- `engine/ui/thread/EventFace.tsx`, new: what stands on the band's pane, from an `EventCard`. It reads no context
  and takes everything by props, so it is drawn the same in a thread, in a story and in a test.
- `engine/ui/thread/event-band.css`, new, `/* world: glass */`: the face's layout from the bench, in the glass's
  tokens. The star's leaning frame, the eyebrow and its tag, the name at the display role, the plate, the hollow
  plate and its two halves offset along the cut, the mount's dashed edge, the ghost word (hollow, behind, clipped by
  the pane), the line and the effect. The plate's fill and ink are the class's (`classVars`,
  `engine/ui/characters/classVars.ts`); its cap draws `--kb-event-pattern` over a darker step of the fill. The hollow
  plate's border is the class's fill and its word is body ink (Task 3). Below 600px the star is small beside the
  eyebrow and the name, and the plates wrap. At 200% text the star and the name stack. A chamfered or leaning shape
  with a border goes through `Pane` or carries the chamfer guard's comment (`tools/check-chamfer-borders.mjs`); no
  blur, shadow or blend is written here (`tools/check-ui-tokens.mjs`, `tools/check-effect-blend.mjs`). Forced colors
  draw the plate and the hollow plate in system colors with a border, and the pattern is not drawn.
- The builder's tests: `engine/ui/thread/EventFace.test.tsx`.

Boundary: engine/ui/thread/EventFace.tsx, engine/ui/thread/event.ts

Spec:

```ts
export interface EventFaceProps {
  readonly card: EventCard;
  readonly name: string;
  readonly className: (key: string) => string;
  /** A class's pattern as a CSS background-image, where it has one. */
  readonly pattern?: (key: string) => string | undefined;
  /** The character's avatar. */
  readonly star: ReactNode;
  /** The Act's date and permalink. */
  readonly meta: ReactNode;
  /** A date in words, for when a Turn took effect. */
  readonly date: (iso: string) => string;
  /** Replay, where the entrance can play. */
  readonly controls?: ReactNode;
}
export function EventFace(props: EventFaceProps): ReactElement;
```

It renders with no provider around it. `C(x)` is `className(x)`. "Hidden" means the element or an ancestor has
`aria-hidden="true"`; "read" means none has, so the root itself carries none. `pattern` is called only with `card.to`.

| element | when | what holds |
| --- | --- | --- |
| the root | always | the one element rendered: a `div` with class `kb-event-face`, `data-kb-event-kind` of `card.kind` and `data-kb-event-story` of `card.story` |
| `.kb-event-said` | always, one | a `p` that also has class `kb-visually-hidden`; its text is `card.sentence`; read |
| `.kb-event-star` | always, one | holds `star`; hidden |
| `.kb-event-kind` | always, one | its text is `Reveal` for a reveal and `Turn` for a Turn; hidden |
| `.kb-event-meta` | always, one | holds `meta`; read |
| `.kb-event-name` | always, one | its text is `name`; hidden |
| `.kb-event-from` | only when `card.from` is not null, one | `data-kb-class` is `card.from`; it holds exactly two `.kb-event-half`, each with the text `C(card.from)`; hidden |
| `.kb-event-chevron` | only when `card.from` is not null, one | hidden |
| `.kb-event-plate` | only when `card.to` is not null, one | `data-kb-class` is `card.to`; it holds one `.kb-event-word` whose text is `C(card.to)` and one `.kb-event-cap`; its inline `--kb-event-pattern` is `pattern(card.to)` where that gives a string, and is not set where `pattern` is absent or gives `undefined`; hidden |
| `.kb-event-mount` | only when `card.to` is null, one | its text is `Class not named`; hidden |
| `.kb-event-ghost` | only when `card.to` is not null, one | its text is `C(card.to)`; hidden |
| `.kb-event-line` | only when `card.line` is not `''`, one | its text is `card.line` between `“` and `”`, and it holds no element (a line of `<b>x</b>` is shown as those characters); hidden |
| `.kb-event-effect` | only when `card.effect` is not null, one | for `ahead`, its text is `Takes effect at the next settlement`; for `landed`, `Took effect ` and then `date(card.effect.at)`; hidden |
| `.kb-event-controls` | only when `controls` is given, one | holds `controls`; read |

In the document's order: `.kb-event-said` is first; `.kb-event-from`, where drawn, comes before `.kb-event-chevron`,
which comes before `.kb-event-plate` or `.kb-event-mount`.

Acceptance: `engine/ui/thread/EventFace.acceptance.test.tsx`

## Task 5. The sounds

Model: sonnet

**Files:**
- `instances/divided-world/ui/sounds/event/make.mjs`, new: a seeded synth with no dependency, after
  `instances/divided-world/ui/sounds/chip/make.mjs` (the same generator, the same WAV writer, mono 16-bit, at
  32,000 Hz), that writes the bench's sounds (`sub`, `whoosh`, `steel`, `latch`, `blade` and `impact` in
  `hype-card.html`, with its two feedback delays as the room, rendered into each file's tail):
  `event-open.wav` (the sub drop and the rising air), `event-latch.wav`, `event-blade.wav`, `event-arrive.wav` (air
  falling from 3000 to 400 Hz), `event-empty.wav` (the low sub and the 61 Hz steel) and `event-hit-<class>.wav` for
  each of the six classes, which is the class's chord (below). A partial above half the sample rate is left out. Each file is under
  300 KB. Its header says how to run it and that the files are committed with it.
- `instances/divided-world/ui/sounds/sounds.json` and `instances/divided-world/ui/credits.ts` (`GENERATED_WORK`,
  `event: 'Event band sounds'`): each WAV listed and credited as the chip sounds are (`tools/check-sounds.mjs`,
  rule 8).
- `instances/divided-world/ui/sounds.ts`: eleven slots on the game bus, each `incidental`:
  `event.open` ("The lights drop"), `event.latch` ("A latch clicks"), `event.blade` ("A blade is drawn"),
  `event.arrive` ("Steel rushes in"), `event.empty` ("An empty mount rings"), and `event.hit-<class>` ("Steel slams
  home"). Inks are the glass's tokens.
- `instances/divided-world/ui/index.ts`: `eventBand` (Task 6's type), naming the five cues' slots and each class's
  hit.
- The builder's tests: `instances/divided-world/ui/event-sounds.test.ts` (the script writes the committed bytes, as
  `chip-sounds.test.ts` does), and `instances/divided-world/ui/sounds.test.ts` (the slot set).

**The hit** (design, §7). The bench's `impact` and its `CLASSES[...].f` are not built. Each class's hit is its shape
struck in steel on D3 with its chord in glass after it. A strike is `[beat, semitones above the root, level]`; strikes
on one beat sound together.

| Class | Chord's tones | Shape | gap | ring | body | bright |
| --- | --- | --- | --- | --- | --- | --- |
| face | 0 4 7 14 | `[0, 0, 1] [1, 7, .8] [2, 14, .8] [3, 16, 1.05]` | 1 | 1.15 | 1 | 1.2 |
| heel | 0 3 7 11 | `[0, 11, 1.05] [1, 7, .8] [2, 3, .8] [3.2, -12, 1.2]` | 1.1 | 1.2 | 1.3 | 1.5 |
| jabroni | 0 1 4 7 | `[0, 0, .9] [1, 4, .9] [2, 7, .9] [3.7, 12, .9] [3.7, 13, .9]` | .85 | .8 | .5 | 1 |
| technician | 0 4 9 14 | `[0, 0, .85] [1, 4, .85] [2, 9, .85] [3, 14, .85]` | .8 | 1 | .6 | .8 |
| tweener | 0 4 10 15 | `[0, 0, 1] [1, 10, .85] [2, 4, .95] [2, 15, .95]` | 1.15 | 1.1 | 1 | 1.3 |
| lurker | 0 4 8 | `[0, 0, .7] [1, 4, .6] [2, 8, .5] [3.4, 16, .32]` | 1.5 | 1.7 | 0 | .5 |

With the root at 146.83 Hz (D3), `hz(s)` the root times 2 to the `s`/12, and one beat `0.055 s × gap × 1.7`:

- The file starts on the hit: the shape's first strike is at 0, so the timeline's `hitAt` needs nothing added.
- The sub (140 falling to 30 Hz, 0.9 s) at 0, at a peak of `min(1, .35 + .65 × body)`; none where `body` is 0.
- Each strike is the bench's `steel` at `hz(semitones)`: the first lasting `2 × ring` seconds at a peak of
  `.5 × level`, each later one `1.5 × ring` at `.34 × level`, with the upper partials scaled by `bright × .8`.
- One beat after the last strike, every tone of the chord is struck together on the glass's pane (partials at 1, 2.32,
  4.25, 6.63 and 9.38 times the note, with amplitudes 1, .5, .3, .16 and .08, each partial decaying faster than the
  one under it) at `hz(tone + 12)`, lasting `1.4 × ring` seconds at a peak of `.05`.
- Everything goes through the bench's dark room. A file ends when its tail is under -60 dB, and stays under 300 KB.

These are the settings of the panel "The event band's hit, in steel" on the class chords bench (the folder
`2026-12-15-class-chords` under `docs/research/`, which #1725 brings to main), with "Over the steel" set to the chord
struck together. The owner chose steel with glass over it; the root, the stretch and which of the bench's two glass
voices are the session's (design, §11).

The set of important captions does not change, so `sounds.caption-levels.acceptance.test.ts` passes untouched.

Acceptance: by eye: the owner hears each of the eleven sounds in Settings' own story or the band's stories beside the
bench's, and each is the bench's sound; and each class's hit beside the class chords bench's steel panel, at D3 with
the chord struck together in glass over it.

## Task 6. The band in the thread

Model: sonnet

**Files:**
- `engine/ui/types.ts`: `UiInstance.eventBand?: { readonly cues: Partial<Record<EventCue, string>>; readonly hits?: Readonly<Record<string, string>> }`,
  sound keys by cue, and the hit by class key (a class with none takes `cues.hit`). An instance with none has silent
  bands.
- `engine/ui/thread/EventBand.tsx`, new: the window and the entrance.
  - It draws an opaque ground; `<Smoke surface="event" tint={…} loop={inView}>`, mounted only while the band is
    within one screen of the view (`watchInView` with a `rootMargin` of the window's height; out of range the ground
    alone); a `Seam` along its top and its foot, straight, not parked, its hot spot the light's; and a
    `<Pane cut="dialog">` holding `EventFace` in a `CalmRegion`.
  - The star is `engine/ui/glass/Avatar.tsx`'s `Avatar` with the thread's `faceOf(act.character)`; `meta` is the
    `time` and the permalink the date row draws today; `date` is `shortDate`; `className` and `pattern` are the
    instance's (`instance.classes`, `ui.classLooks`); `turns` is the character's `ThreadPerson.turns`.
  - First sight: `watchFramed` on the pane and a 300ms wait, once a mount; then `eventTimeline(card.story, pace)`
    plays, each beat a `play` of its move on its part (found by the face's classes), the seams' `run` a sweep of
    their `hot`, the air's `turn` the smoke's `tint` set to `card.to`, and its `thicken` a step of the smoke's level.
    `pace` is 1 on the smooth feel and 0.7 on snappy (`useFeel`). The stings are `useSound().play` of the instance's
    keys, warmed with `useWarmSounds` while the band is mounted.
  - With no feel (off) or `useMotionReduced()`, the band is at rest from the first frame with its tint set, no
    controls are passed, and `restCue(card.story)` plays once when it is framed.
  - One entrance at a time on a page: a module-level queue; a band framed while another plays starts when it ends,
    and a band that leaves the view while it waits leaves the queue and is at rest.
  - Replay (`GlassButton`, `kind="quiet"`, `size="s"`) cancels what is running and plays again from the start.
  - No move is given to an element that holds the smoke; the window's `open` is a `clip-path` on the band's own
    element, cleared at its end. Unmounting cancels every animation and timer and leaves the queue.
- `engine/ui/thread/Post.tsx`: `Body` returns the band for an Act `eventCard` reads (every `unmask` with a class,
  every `announce` Turn), with `<Reactions act={act.id} author={act.character} authorName={spoken} …>` under it for
  both, which gives a reveal the reactions it lacks today. An Act `eventCard` returns `null` for keeps its line.
  `PostArticle`: `plain` is true for a band, so neither draws a postbit; the date row (`.kb-act-meta`) is not drawn
  for a band, since the band holds the date and the permalink; the article carries `data-kb-event`. `Actions` is
  unchanged, so "Spin thread" stays.
- `engine/ui/thread/thread.css`, `/* world: board */`: the rules that read `[data-kb-kind="unmask"]` for the
  one-column grid and the corners read `[data-kb-event]` instead. A band's cell has no padding and its window reaches
  past the frame of `.kb-acts` by the same length on both sides at a desk, about 28px and never more than the page's
  gutter, and to the window's edges on the Phone board; the page never scrolls sideways for it. Where a band is the
  first or the last Act of a page, the frame's rounded corners do not cut it.
- `engine/ui/spin/Origin.tsx`: unchanged; the ORIGIN box keeps the lines (design, §9).
- `tools/check-css-classes.mjs`: any hook the band adds for a script alone is listed.
- The builder's tests: `engine/ui/thread/EventBand.test.tsx` (framed for 300ms plays once; leaving and returning
  does not replay; Replay does; reduced motion draws rest and sounds `restCue` once; two bands play in turn; the
  haze is not mounted out of range; unmount cancels), and `engine/ui/thread/Thread.test.tsx` (a reveal draws its
  reactions and a reaction on it is sent as for a post; a Turn announced ahead says "Takes effect at the next
  settlement" until `turns` lists its Act, then "Took effect"; a debut announcement is its line).

Acceptance: by eye: each story's entrance in the band's stories (Task 7) against the bench, on the smooth and the
snappy feel, with sound; the band at rest after scrolling away and back; Replay; the band past the thread's borders
at a desk and edge to edge on a phone; the reactions and "Spin thread" under it in the board's look; a thread page
with three bands playing one after the other.

## Task 7. Stories, the guards' lists, and pictures

Model: sonnet

**Files:**
- `engine/ui/thread/EventBand.board.stories.tsx`, new: a thread with one band for each of the five stories (the fake's
  `unmask`, `announceTurn` and `announce`), each at rest and as a phone's; one with a Turn that has landed; one page
  with three bands; one in a spun thread's ORIGIN box, showing the line.
- `e2e/glass-screens.ts`: the band's stories join the screens `e2e/glass-text.spec.ts` and
  `e2e/glass-layout.spec.ts` read, each under reduced motion, under every class's tint, and in high contrast.
- `e2e/glass-rest.spec.ts`: a band's story at rest is read: nothing blurs but the pane's face and the seams' bloom,
  and the flare is gone.
- `e2e/haze-motion.spec.ts`: a band's window draws a canvas its own size in step with the page's while it is in
  view, and holds no GL context once it is scrolled out of range.
- `e2e/a11y.spec.ts`: the band's stories.
- `docs/research/2026-12-14-event-band/README.md`, new: what the two benches are, which the design builds, and that
  neither is code to copy.

Acceptance: by eye: the pictures the PR shows, listed at the top of this plan.

## Review focus

- Acts an instance already holds: every reveal and announced Turn becomes a band, and the Roster Report threads on
  The System's board hold several old Turn announcements to a page. Does such a page stay smooth, and does the queue
  let a reader scroll past without a run of sounds?
- A second run: a band that remounts (a page change and back, a Realtime update to its Act's reactions, React strict
  mode) must not replay or double its sounds, and must leave nothing in the queue.
- The haze under a transform: a card that jolts the page or a Lens that moves the thread puts a transform over the
  band's window. Are its layers still placed, or does the band need the glass host as the new-posts bar does?
- "Took effect" reads `ThreadPerson.turns`. Is that list always the author's on the page the band is on, including a
  character whose only Act on the page is the band, and a band that arrives live?
- A mask: the band's timing and whether its sound played are the reader's alone. Does anything the entrance does
  reach the server (a warm fetch keyed by class is a fetch of a public file, and nothing else should go out)?
- The tints at a busy instance's scale: seven recipes for one surface are colors only and add no mask and no canvas.
  Does the email's baked smoke or the haze's baked assets read the recipes and grow?
- The band is glass over board text only through its own opaque ground. Can any text of a neighboring post pass
  under the pane (a post's effect that leaves its content area, a quote's overflow)?
