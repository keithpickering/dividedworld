Record, written 2026-12-13.

# Paper confetti, and Present For You's looming box: plan

Carries out `docs/plans/2026-12-13-paper-confetti-design.md`. One PR from `main`, opened after the PRs that build
`docs/plans/2026-12-13-its-curtains-renders-plan.md` have merged (that plan leaves `confetti.ts` as it is and changes
`Curtain.tsx` around it). Its acceptance pack is `docs/plans/2026-12-13-paper-confetti-acceptance/`, laid as the
build's first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-13-paper-confetti-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched. Everything is the instance's; the engine is not changed.

The drafts to build from are in `docs/research/2026-12-13-confetti/mock/`: `confetti2.ts` (the pieces, the air, the
ribbon chain and the shading the owner approved by eye), `mock.ts` and `present.ts` (how they are drawn and how the
box behaves). They are mocks: the spec below decides where they differ.

## Task 1. The throw

Model: sonnet

Files: new `instances/divided-world/ui/confetti/paper.ts` and its builder's test `paper.test.ts`.

Boundary: instances/divided-world/ui/confetti/paper.ts

Spec:

A pure module: no DOM, no clock of its own, no import but types. Places are in the content area's own px, from its
top-left corner, y down. The floor is `y = box.h`, at every x.

```ts
export const CONFETTI: {
  readonly tick: number;            // 1 / 120, seconds
  readonly count: 170;              // sheets and ribbons together
  readonly streamers: readonly [3, 6];
  readonly nodes: 30;               // points in a ribbon
  readonly ribbonPx: readonly [110, 220];   // a ribbon's whole length
  readonly lieSeconds: 1.6;
  readonly fadeSeconds: 0.5;
  readonly mostSeconds: 9;
  readonly boxMaxPx: 900;
  readonly bleedPx: 160;
  readonly sidePx: 120;
  readonly mostFall: 240;           // px a second
  readonly white: '#ffffff'; readonly cream: '#f4e9c8'; readonly gold: '#e2ba00';
  readonly paleGold: '#f3d24a'; readonly silver: '#d9dde6';
};
export interface Colors { readonly paper: readonly string[]; readonly foil: readonly string[] }
export type From = { readonly kind: 'corners' } | { readonly kind: 'mouth'; readonly x: number; readonly y: number };
export interface Sheet {
  readonly kind: 'slip' | 'disc'; readonly foil: boolean; readonly face: string;
  readonly x: number; readonly y: number;       // its middle
  readonly w: number; readonly h: number;
  readonly spin: number;                         // radians, its turn in the screen's plane
  readonly tilt: number;                         // radians, its turn about an axis in its own plane; its face shows while cos(tilt) >= 0
  readonly alpha: number; readonly landed: boolean;
}
export interface Ribbon {
  readonly face: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];   // the ribbon paid out so far, in order along it, the roll's end first
  readonly seg: number;                          // the ribbon's length between two neighbors, px
  readonly alpha: number; readonly landed: boolean;
}
export interface Throw {
  advance(seconds: number): void;
  readonly seconds: number;
  sheets(): readonly Sheet[];
  ribbons(): readonly Ribbon[];
  readonly over: boolean;
}
export function seedOf(id: string): number;
export function colorsOf(main: readonly string[]): Colors;
export function confettiThrow(seed: number, box: { readonly w: number; readonly h: number }, colors: Colors, from: From): Throw;
export function shade(face: string, foil: boolean, tilt: number, spin: number): readonly [number, number, number];
```

`seedOf` is today's (FNV-1a of the id, unsigned 32 bits): `seedOf('')` is 2166136261, and the same id gives the same
number.

`colorsOf(main)`: a color is kept only if it is `#` and six hex digits. `paper` is each kept color of `main` twice, in
order, then white, cream and gold. `foil` is gold, pale gold, silver.

| `main` | `paper` | `foil` |
| --- | --- | --- |
| `['#f73434']` | `#f73434`, `#f73434`, `#ffffff`, `#f4e9c8`, `#e2ba00` | `#e2ba00`, `#f3d24a`, `#d9dde6` |
| `['#6a2fd0', '#ffd23f']` | `#6a2fd0`, `#6a2fd0`, `#ffd23f`, `#ffd23f`, `#ffffff`, `#f4e9c8`, `#e2ba00` | the same three |
| `[]`, or `['red']` | `#ffffff`, `#f4e9c8`, `#e2ba00` | the same three |

**What a throw holds.** For a box whose `w` and `h` are finite and above 0 and a `colors.paper` that is not empty:

1. The same arguments give the same throw: after the same advances, `sheets()` and `ribbons()` are deeply equal.
   Another seed gives another throw.
2. `sheets().length + ribbons().length` is 170, and does not change. There are 3 to 6 ribbons.
3. A sheet's `face` is one of `colors.foil` if it is `foil` and one of `colors.paper` if not; a ribbon's is one of
   `colors.paper`. Of the sheets, 18% to 42% are foil and 10% to 36% are discs. With an empty `colors.foil` no sheet is
   foil.
4. A slip's `w` is 4 to 9 and its `h` 9 to 18. A disc's `w` and `h` are equal, 6 to 10.
5. At `seconds` 0 everything is at its source with `alpha` 1 and `landed` false, and a ribbon has one point.
   From `corners`: `y` is `box.h` and `x` is within `0.08 * box.w` of the left or the right border, with at least 35%
   of the sheets at each. From a `mouth`: `y` is the mouth's and `x` within 16 px of the mouth's. A mouth outside the
   box is taken at the nearest place inside it.

**Time.** `advance(s)` adds `s` to `seconds` and runs the whole ticks of 1/120 s that have come due; `s` that is not
finite or not above 0 does nothing. So `advance(0.5)` twice leaves exactly what `advance(1)` once does.

**Always, at every tick:**

6. No sheet's `y` and no ribbon point's `y` is past the floor (`box.h`), above
   `max(0, sy - 900) - 160` where `sy` is the source's `y`, or outside `-120 <= x <= box.w + 120`.
7. A sheet's `y` never grows by more than `240 * tick` in a tick: it falls as paper.
8. Two neighbors of a ribbon are never farther apart than `seg * 1.02 + 0.5`. `seg * 30` is 110 to 220. A ribbon's
   points never get fewer, and it has all 30 by `seconds` 2.7.
9. `alpha` is 0 to 1 and never grows.

**The throw's shape,** in a box 500 by 260:

10. From `corners`: at 0.5 s at least a quarter of the sheets are above the box's middle (`y < 130`); at 1 s the
    sheets' `x` span at least 300 px.
11. From a mouth at (250, 200): at 0.6 s at least half the sheets are above the mouth; at 1 s at least a quarter are
    left of it and a quarter right of it.
12. Between 0.25 s and 0.5 s every sheet's `tilt` changes.
13. Every ribbon is `landed` by 6 s, and at least 90% of the sheets by 7 s.

**Landing and ending.**

14. A sheet is `landed` from the tick it reaches the floor; from then its `x`, `y`, `spin` and `tilt` never change and
    its `y` is within 6 px of the floor. A ribbon is `landed` when it has all 30 points and each is within 2 px of the
    floor; from then its points never change.
15. A landed piece's `alpha` is 1 for 1.6 s after it lands, then falls in a straight line to 0 over 0.5 s.
16. At 9 s every piece not yet fading begins to, landed or not, over 0.5 s.
17. `over` is false while any `alpha` is above 0, and true after; it is true by 9.5 s (and a tick) for any box.

**Nothing to throw.** A box whose `w` or `h` is not finite or not above 0, or an empty `colors.paper`, gives a throw
with no sheets and no ribbons, which is `over` from the start.

**`shade`** gives what a sheet is filled with: three whole numbers 0 to 255, the same for the same arguments. Over
every `tilt` and `spin` from 0 to 2π in steps of 0.05, for a `face` a throw reported:

18. Paper is never darker than 78% of its face in any channel (less 1), and never lighter in any channel than the
    face moved 55% of the way to white (plus 1).
19. Paper's back is paler than its face: for a `tilt` whose cosine is above 0.05, the shade at `tilt + π` has no
    channel below the shade at `tilt`, and for `#f73434` its green is higher.
20. Foil flashes: somewhere on the grid every channel is 235 or more. And it is mostly dark: on at least half the
    grid the three channels' sum is below the face's.

Decided readings: `sheets()` and `ribbons()` keep their order and their count for a throw's whole life, so a piece is
followed by its place in the list. A piece's landing is the first tick it reports `landed`, and its `alpha` is 1 until
its fade begins, which is at its landing plus 1.6 s or at 9 s, whichever is first. `over` is exactly "every `alpha` is
0", tick by tick. A part of a tick left by an advance is kept and counts toward the next. A ribbon is `landed` exactly
when law 14's two conditions hold. The laws about a ribbon's points and the 170 pieces hold in any box, a 1 by 1 box
included. Uppercase hex digits in `colorsOf` are not decided. The tests read a throw only through `sheets()`, `ribbons()`, `seconds` and `over`, and step it with
advances that are whole ticks or exact binary fractions. Whether `sheets()` returns the same array twice is not
promised. What `shade` returns for a `face` that is not `#` and six hex digits is not promised. The percentages in 3,
10, 11 and 13 are bounds that hold for every seed, so the build draws counts within them and does not leave them to
chance.

Acceptance: `instances/divided-world/ui/confetti/paper.acceptance.test.ts`

## Task 2. The canvas, and the two cards

Model: sonnet

Files: new `instances/divided-world/ui/confetti/canvas.ts` (the page's one canvas, moved from `confetti.ts`:
`throwConfetti(box: Element | null, thrown: Throw)`, `__stopConfetti`) with `canvas.test.tsx` (today's
`its-curtains/confetti-canvas.test.tsx`, moved); `instances/divided-world/ui/its-curtains/confetti.ts` and
`confetti.test.ts` deleted; `its-curtains/Curtain.tsx` (the throw at `TUNING.confetti.startPercent`),
`its-curtains/tuning.ts` (`confetti` keeps `startPercent` alone; the rest is `CONFETTI`),
`present-for-you/Effect.tsx` (the throw in the effect that reads `e.confetti`) and both cards' tests that name the old
module; `tools/check-effect-canvas.mjs` (the listed path); a new
`instances/divided-world/ui/confetti/Confetti.board.stories.tsx`.

What it does:
- The canvas is as today: one for the page, fixed, the window's size, no pointer, `z-index` 70, sized before it is
  attached, removed when the last throw is `over`, a throw kept against its box's corner as the page scrolls.
- Each frame it advances every live throw by the frame's time (at most 0.05 s) and draws it: a sheet at its place,
  turned by `spin`, squashed by `max(0.07, |cos(tilt)|)` across its height, filled with `shade`; a ribbon as the
  draft draws it (each stretch its face or its back by the twist it was wound with, wide face on and thin edge on),
  and the roll as a small disc that shrinks as it pays out; everything at its `alpha`.
- It's Curtains throws `confettiThrow(seedOf(id), box, colorsOf([FABRICS[f].light]), { kind: 'corners' })`.
- Present For You throws `colorsOf([paper, ribbon])` from `{ kind: 'mouth', ...geo.spout }`.
- Under reduced motion neither card throws, as today.

Stories: a curtain's throw in each of three fabrics, a gift's fountain, a tall post (the 900 px cap), two throws at
once, each with a `Phone` twin.

Acceptance: by eye: the stories above. The owner checks that paper turns and shows a paler back, that foil flashes,
that pieces flutter and do not sway on a rail, that streamers pay out, fall and lie down, and that what lands lies on
the post's bottom border and fades.

## Task 3. The box's larger art

Model: inline

Files: `instances/divided-world/ui/present-for-you/art/` (the sixteen sheets and `manifest.json`),
`instances/divided-world/ui/present-for-you/art.test.ts` (the budget), `tools/check-effect-canvas.mjs` (the sentence
for `present-for-you/sheets.ts`, which names the frame's size).

Run `docs/research/2026-12-05-present-renders/present.py -- present.blend <out> --samples 64 --size 320` and its
`--check`, as that folder's README says, and copy the sheets and the manifest in. The model, the frames, the layers
and the names do not change, so `art/licenses.json` stands. The frame becomes 320 by 400 and the lid's 364 by 364; the
budget in `art.test.ts` becomes 700 KB (the sheets came to 565 KB at 48 samples), with its red run on a planted
overweight sheet. Everything that reads `manifest.frame` and `manifest.mouth` scales by them already
(`Effect.tsx`'s `measure`, `Lid.tsx`).

Acceptance: by eye: in the PR, the `--check` output and the preview's rest, shake, open and lid frames in three color
pairs on a light and a dark board. The owner checks the box is sharp at 168 px on a dense screen.

## Task 4. What a press does

Model: inline

Files: new `instances/divided-world/ui/present-for-you/press.ts` and its builder's test.

Boundary: instances/divided-world/ui/present-for-you/press.ts

Spec:

```ts
export const BOX_NAME = 'A present';
export const ASK: { readonly title: 'OPEN IT?'; readonly words: 'Whatever is inside lands on this post or goes to you, and everyone can see what it was.'; readonly yes: 'Open it'; readonly no: 'Not yet' };
export const DENY_MS = 450;
export function onlyWords(author: string): string;
export type Press = 'ask' | 'deny' | 'none';
export function pressOf(state: { readonly live: boolean; readonly acts: boolean; readonly busy: boolean }): Press;
```

`onlyWords('Marigold')` is `Only Marigold can open this.`; the name is used as given.

`live` is false in a moment and in History. `acts` is whether the reader is acting as the post's author. `busy` is
whether this box's open is out or playing.

| `live` | `acts` | `busy` | `pressOf` |
| --- | --- | --- | --- |
| false | any | any | `none` |
| true | false | any | `deny` |
| true | true | false | `ask` |
| true | true | true | `none` |

Acceptance: `instances/divided-world/ui/present-for-you/press.acceptance.test.ts`

## Task 5. The looming box

Model: sonnet

Files: `instances/divided-world/ui/present-for-you/Effect.tsx` (the `aside` each live box is drawn in, `open`, the
Lens's view, `Reveal`, the outcomes), `Box.tsx` (its width comes from the stylesheet, not an inline `6rem`),
`present.css`, `Effect.test.tsx`, `Box.test.tsx`, `Present.board.stories.tsx`, `e2e/season-two-cards.spec.ts` and
`e2e/origin-effects.spec.ts` (their present cases and poisons), and the header comments that describe the old layout.

What it does (design, section 5):
- **Layout.** A live box is centered in the slot under the words: the sprite 10.5rem wide and at most half the
  content area's width, nothing beside it. The words block (`dw-present-words`, the line, the note, the Open button)
  goes; `STATE_YOURS`, `forWords` and `endsWords` stay for the Lens, and `OPEN_NOTE` goes. The refusal line stands
  under the box, centered. The reveal slot is the box's new size, centered, with its line under it.
- **The button.** Where `pressOf` is not `none` for a reader who could ever press (`live`), the sprite is inside a
  `button` named `BOX_NAME`, with a visible focus ring; it is `aria-disabled` while `busy`. In a moment and in History
  the box is a picture named `BOX_NAME` and no button. The `aside`'s own label goes, so the name is said once.
- **`deny`.** The box's state is `shake` for `DENY_MS` (not at all under reduced motion), the rattle loops for the
  same time and fades as it does today, and the glass's `Tooltip` opens on the button with `onlyWords(author)`; a
  press while it is open gives it a fresh 3 seconds (`restart`) and shakes again. No call is made to the api. The
  shake sheet is warmed (`tintedSheet('shake', …)`) when a reader first points at, focuses or presses a box.
- **`ask`.** The glass's `Overlay` opens: `title` `ASK.title`, `surface="effect"`, `closeAt="none"`, the box's rest
  frame in its wrapping beside `ASK.words`, and a foot of a primary `GlassButton` `ASK.yes` and a plain one `ASK.no`
  (the Random Event dialog's parts, `engine/ui/events/RandomEvent.tsx`, are the model for the layout; its styles are
  the engine's, so the gift's are its own in `present.css`). `ASK.yes` closes it and calls today's `open(play)`;
  `ASK.no`, Esc and the dimmed page close it and call nothing. Focus returns to the box. The Lens's Open control
  opens the same dialog.
- **After.** The unwrap is today's. The confetti's source is the box's mouth (Task 2).

The builder's tests, first: a reader who is not the author presses and the api's `openGift` is not called, the
tooltip's words are in the page and the box's state was `shake`; under reduced motion the same without the shake; the
author presses and nothing is sent until `Open it`; `Not yet` sends nothing and puts focus on the box; a moment draws
no button; the page has no "A present for" text outside the Lens's view; axe finds nothing on the box, the tooltip and
the dialog.

Stories: the box as another reader sees it, pressed by another reader (the tooltip standing), the dialog, each of the
five opens as today, a narrow post (the half-width cap), each with a `Phone` twin.

Acceptance: by eye: the stories above. The owner checks that the box looms and tempts, that a press by someone it is
not for reads as a locked thing and not a broken one, and that the confirmation reads in the Random Event's style.

## Review focus

- A box wrapped before this change is drawn by the new layout from the same play and configuration; nothing an
  instance holds is rewritten. Check an old box, an opened one and a reversed one each draw as before or as designed.
- The denied press must stay on the presser's screen: no api call, no channel message, no write to the box's memory
  that another effect reads as an open in flight (`unwrapping` must not be set by a denial, or the rattle and the
  `busy` gate would follow it).
- The dialog is opened by the author alone, but the button is drawn for everyone: check that nothing about the button
  (its attributes, its describedby, the warmed sheet's request) differs between an author and another reader before a
  press.
- A remount in the middle of an open (the gift's landing) must not reopen the dialog or throw the confetti twice;
  the throw's owing is cleared before it is thrown, as today.
- Several throws at once share one canvas and one frame loop; check the loop stops and the canvas goes when the last
  throw is over, and that a tab left hidden for a minute does not replay a minute of ticks in one frame (the 0.05 s
  cap).
- `tools/check-effect-canvas.mjs` must still count one canvas at the new path and none at the old.
