Record, written 2026-12-15.

# Entrance coverage: plan

Carries out `docs/plans/2026-12-15-entrance-coverage-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-15-entrance-coverage-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-15-entrance-coverage-acceptance`).

**It starts after one other lands.** #1755 (`rise` moves by `translate` alone, `engine/ui/glass/moves.ts`) is merged.
A build session that finds `rise` still naming a transform on `main` stops and says so.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node --test <file>`, `node tools/test-e2e.mjs <spec>`). Run
`npm run typecheck` and `npm run build` once after the last task, with the tail in the PR. No database, bucket or
connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 to 4 are engine and the engine's e2e. Task 5 marks parts on the engine's screens and on
Divided World's own (`instances/divided-world/ui/`) through `data-kb-enter`, the interface that exists. No instance is
named in the engine.

**The masks.** Nothing here adds a response, a payload, a Realtime event or a timing. The beats are computed in the
browser from markup the player already holds.

**Ways out.** No state is added. An entrance that stays open because its screen stays busy holds nothing back: every
part is drawn and pressable. It ends by itself, by a press or a key inside the screen, or by leaving it.

**The world.** The glass. No screen or flow is added, and no word a player reads is written.

**The PR shows** a screen recording with sound, on Smooth at 1440px, of the full entrance of Sign in, Register, New
character, the Trading Post, Settings on a first load, and the machine's admin page reached as an admin, one of them
again at 390px; the run of `node tools/test-e2e.mjs e2e/glass-entered.spec.ts`; and every mark Task 5 added, listed.

## Task 1. The reader knows a control

Model: sonnet

**Files:**
- `engine/ui/glass/entrants.ts`: `tableRole` gains the last line below, and `readEntrants`'s walk gains the three
  rules under it. `PROSE_HOSTS` and the prose rule stay as they are. The header says what a control by its tag is.
- The builder's tests: `engine/ui/glass/entrants.test.tsx`, over the real shared parts (`GlassButton`, `Link`, a
  field of `Choice`, `PageHead` with `actions`), so a part that changes its tag is seen here.

Boundary: engine/ui/glass/entrants.ts, engine/ui/glass/entrance.ts

Spec:

`readEntrants(screen, viewport?)` is as the glass entrances plan's Task 2 gives it
(`docs/plans/2026-12-15-glass-entrances-plan.md`), with one line added to the end of the table of roles and three
rules for the elements that line finds. Everything else there holds unchanged: what is left out, the viewport, the
rows below it, prose in prose, `head` and `within`, the cap, and that `readEntrants` changes nothing.

**The added line**, after `.kb-page-head-strip`:

| the element | role |
| --- | --- |
| `button`; `a` with an `href` attribute; `input` whose `type` is not `hidden`; `select`; `textarea`; `label`; `summary` | `control` |

An element that takes its role from this line is *a control by its tag*. An element that fits an earlier line takes
that line's role and is not one (`<button class="kb-glass-tab">` is a `tab`); nor is an element given `control` by
`data-kb-enter` or by `.kb-page-head-strip`. An `a` with no `href` fits no line.

**An element holds a part** where some element inside it, at any depth, has `data-kb-enter` with a value in
`ENTRANCE_ROLES` or fits a line of the table other than the added one, and neither that element nor any element
between it and the holder is left out by an attribute or a class (`data-kb-enter="none"`, `hidden`,
`data-kb-exiting`, `kb-visually-hidden`, `kb-glass-menu`). Boxes are not measured for this.

**A control by its tag is not an entrant**, and what is inside it is still read with the entrant above it as the
nearest, where any of these holds:

1. it holds a part;
2. its nearest ancestor that is an entrant has a role other than `pane`, `group` or `row`;
3. its nearest ancestor that is an entrant is a `row`, and that row holds no part.

Otherwise it is an entrant with the role `control`: where it has no ancestor that is an entrant, or its nearest is a
`pane`, a `group`, or a `row` that holds a part. Its `head` and `within` are as any entrant's, and it is measured
against the viewport as any entrant is. A control by its tag that is not an entrant is not measured.

The glass entrances plan's prose rule already drops a `heading` or `text` whose nearest entrant is a `control`; that
holds for a control by its tag that is an entrant.

**Worked.** Each is the whole inside of a screen, read at a viewport of 800; the result is `id role within`.

| markup | result |
| --- | --- |
| `<button id="a"></button>` | `a control -1` |
| `<a id="a" href="/x"></a><a id="b"></a>` | `a control -1` |
| `<input id="a"><input id="b" type="hidden"><select id="c"></select><textarea id="d"></textarea><summary id="e"></summary>` | `a control -1`, `c control -1`, `d control -1`, `e control -1` |
| `<label id="l"><span></span><input id="i"></label>` | `l control -1` |
| `<label id="l"><span class="kb-glass-tab" id="t"></span><input id="i"></label>` | `t tab -1`, `i control -1` |
| `<div class="kb-glass-pane" id="p"><h2 id="h"></h2><button id="b"></button></div>` | `p pane -1`, `h heading 0`, `b control 0` |
| `<fieldset class="kb-glass-choice" id="g"><label id="l"><input></label></fieldset>` | `g group -1`, `l control 0` |
| `<p id="p">See <a id="a" href="/x"></a></p>` | `p text -1` |
| `<h2 id="h"><button id="b"></button></h2>` | `h heading -1` |
| `<ul><li id="r"><a id="a" href="/x"></a></li></ul>` | `r row -1` |
| `<ul><li id="r">words <button id="b"></button></li></ul>` | `r row -1` |
| `<ul><li id="r"><p id="p"></p><div><a id="a" href="/x"></a></div></li></ul>` | `r row -1`, `p text 0`, `a control 0` |
| `<table><tr id="r"><td id="d"><button id="b"></button></td></tr></table>` (the `tr` and `td` however the parser nests them) | `r row -1`, `d text` within `r`; `b` is not an entrant |
| `<button id="b" class="kb-glass-tab"></button>` | `b tab -1` |
| `<button id="b" data-kb-enter="pane"><span class="kb-glass-tag" id="t"></span></button>` | `b pane -1`, `t tag 0` |
| `<button id="b" data-kb-enter="none"></button>` | nothing |
| `<div class="kb-page-head"><div><button id="b"></button></div></div>` | `b control -1`, head |
| `<div class="kb-glass-tag" id="t"><button id="b"></button></div>` | `t tag -1` |
| `<button id="b"><p id="p" data-kb-enter="none"></p></button>` | `b control -1` |
| `<button id="b"><p id="p"></p></button>` | `p text -1` |

Invariant: for any markup, `entrance(readEntrants(screen))` does not throw. `[holds]`: every worked case of the glass
entrances plan's Task 2 that holds no element of the added line reads as before; the test-writer writes three of
them as `[holds]` cases (a pane holding a heading and text; prose in prose; a head).

Left to the builder's tests, decided here: a `label` with a `for` and no input inside is a control by its tag like
any other; an `input` with `type="radio"` or `type="checkbox"` is one; a `button` that is `disabled` is one; whether
an element holds a part does not look at the element itself, only inside it; a control by its tag below the viewport
is left out as any entrant is, and takes nothing with it but what is inside it; an `input`'s `type` is compared
without regard to case, so `type="HIDDEN"` is hidden.

The pack holds more `[holds]` cases than the three named: every worked row and rule case that already reads so on the
base is named `[holds]`, since a case that passes before the build is a guard.

Acceptance: `engine/ui/glass/entrants-controls.acceptance.test.tsx`

## Task 2. A late batch

Model: sonnet

**Files:**
- `engine/ui/glass/late.ts`, new and pure (no import but types from `entrance.ts`): `lateBatch`, `lateShift` and
  `OPEN_MS`.
- The builder's tests: `engine/ui/glass/late.test.ts`.

Boundary: engine/ui/glass/late.ts, engine/ui/glass/entrance.ts

Spec:

```ts
import type { Entrant, EntranceRole } from './entrance.ts';

/** How long, before `pace`, an entrance stays open at the least: the body's start. */
export const OPEN_MS = 260;
/** One entrant of a read, as `readEntrants` gives it without its element. */
export interface Read { readonly role: EntranceRole; readonly within: number; readonly head: boolean }
export interface LateBatch {
  /** The fresh entrants, in the read's order, as a list `entrance` takes. */
  readonly entrants: readonly Entrant[];
  /** For each of `entrants`, its index in the read. */
  readonly from: readonly number[];
}
export function lateBatch(read: readonly Read[], fresh: readonly boolean[]): LateBatch;
export function lateShift(elapsed: number, opts: { readonly pace: number; readonly kind: 'full' | 'brief'; readonly headPlayed: boolean; readonly headInBatch: boolean }): number;
```

`lateBatch` picks the entrants of `read` whose `fresh` is true, in order. Each keeps its `role` and `head`. Its
`within` is the batch's index of its parent where the read's `within` names an entrant that is fresh, and -1 where it
names one that is not or is -1. It changes neither argument and gives equal results for equal arguments. It throws a
`RangeError` where the two lists differ in length. With no fresh entrant it gives `{ entrants: [], from: [] }`.

Left to the builder's tests, decided here (the test-writer asked; the pack does not hold them): an entrant that is
not head carries `head: false`; `entrants` and `from` are new arrays; `lateShift` throws for a `pace` or an `elapsed`
that is not of type number; an `elapsed` of `-0` is 0.

Invariant: for a `read` that `entrance` takes without throwing, and any `fresh` of its length,
`entrance(lateBatch(read, fresh).entrants)` does not throw.

`lateShift` is how many milliseconds are added to every beat and fill of a batch read `elapsed` milliseconds after
its screen's entrance began. It is 0 where `kind` is `'brief'`, where `headInBatch` is true, or where `headPlayed` is
false. Otherwise it is `Math.max(0, Math.round(260 * pace) - Math.round(60 * pace) - Math.round(elapsed))`. It throws
a `RangeError` where `pace` is not a finite number above 0 or `elapsed` is not a finite number of 0 or more; both are
checked before anything else.

| `elapsed` | `pace` | `kind` | `headPlayed` | `headInBatch` | result |
| --- | --- | --- | --- | --- | --- |
| 0 | 1 | full | true | false | 200 |
| 30 | 1 | full | true | false | 170 |
| 200 | 1 | full | true | false | 0 |
| 500 | 1 | full | true | false | 0 |
| 0 | 0.5 | full | true | false | 100 |
| 30.4 | 0.5 | full | true | false | 70 |
| 0 | 1 | full | false | false | 0 |
| 0 | 1 | full | true | true | 0 |
| 0 | 1 | brief | true | false | 0 |

**Worked.** `read` is `[slab head, title head, pane, heading in 2, text in 2, pane, text in 5]`.

| `fresh` | `entrants` (`role within head`) | `from` |
| --- | --- | --- |
| all false | none | none |
| all true | the read's own, `head` kept | 0 to 6 |
| only 5 and 6 | `pane -1`, `text 0` | 5, 6 |
| only 3, 4 and 6 | `heading -1`, `text -1`, `text -1` | 3, 4, 6 |
| only 2 and 4 | `pane -1`, `text 0` | 2, 4 |

Acceptance: `engine/ui/glass/late.acceptance.test.ts`

## Task 3. The entrance stays open

Model: sonnet

**Files:**
- `engine/ui/glass/enter.ts`, `enterScreen(feel, screen, kind, onLate?)`:
  - Under Off, or where the screen cannot animate, it returns `NONE` and watches nothing, as today.
  - It reads and plays as today, and keeps every element of the read in a set of the taken. It no longer returns
    early where the first read has no beat.
  - It watches the screen with one `MutationObserver` (`childList` and `subtree`, and `attributes` filtered to
    `aria-busy`). In the observer's callback, where nodes were added: one `readEntrants(screen)`; an entrant is fresh
    where it is not taken and stands in (or is) an added node that is still in the screen; `lateBatch` (Task 2) makes
    the list, `entrance` its beats with the screen's `kind` and the feel's `pace`, and `lateShift` their shift, with
    `elapsed` from the entrance's start, `headPlayed` true where the first read had a head entrant, and `headInBatch`
    true where the batch has one. Each beat is played with `play` at its `at` plus the shift; a batch's second beats
    get their overlays from `layAll` as the first read's do. The fresh entrants join the taken. `onLate`, where
    given, is called with the batch's fills, each `at` moved by the shift; a batch with no fill makes no call.
  - It closes, once, at the first moment when none of its animations is running, neither the screen nor any element
    in it has `aria-busy="true"`, and `Math.round(OPEN_MS * pace)` has passed since it began. That is asked again when
    an animation of it finishes, when `aria-busy` changes, and when that time is up.
  - A press or a key inside the screen, and `stop`, close it at once as they end it today: every animation finished
    and cancelled, the overlays undone, the observer disconnected, the listeners and the timer removed. `ended`
    settles when it closes.
- `engine/ui/glass/Page.tsx` and `engine/ui/glass/ScreenBody.tsx`: each passes an `onLate` that starts
  `playFills({ fills, stop, ended }, fill)` for the batch, and stops those chains in the effect's cleanup.
- `engine/ui/glass/fills.ts`: unchanged in what it does; its header says a late batch's fills are a chain of their own.
- `engine/ui/glass/enter.ts`'s header and `Entering.ended`'s comment say that the entrance stays open, when it
  closes, and that a part landing after it closed is an ordinary change.
- The builder's tests, `engine/ui/glass/enter.test.tsx`, each with its red run: a part appended while the entrance
  plays is played, shifted; a screen that mounts as one empty element with `aria-busy="true"` and then fills is
  played whole, head included, and `ended` settles only after; a part appended after it closed is not played; a
  part already taken and moved in the tree is not played twice; a press closes it and a part appended after is not
  played; `stop` disconnects the observer; Off watches nothing; `onLate` is called with shifted fills. And in
  `Page.test.tsx`, that a late batch's fills reach the page's fill player.

A reader of a screen at rest (`e2e/settled.ts`, `screenAtRest`) asks for no running animation in the glass screen. A
late batch's animations are made in the observer's callback, which runs before the page next paints and before any
later task, so a wait that found `aria-busy` gone cannot pass between the content landing and its entrance starting.
The builder checks `e2e/glass-load.spec.ts` and `e2e/glass-entrance-press.spec.ts` still pass.

Acceptance: by eye: in the PR's recording, the machine's admin page plays its whole entrance when it fills, and
Settings on a first load plays its section's panes in rhythm with its head. Task 5's spec holds both from then on.

## Task 4. The judgment

Model: sonnet

**Files:**
- `e2e/glass-entered.ts`, new and pure: `enteredFaults`.
- The builder's self-test, `e2e/glass-entered.test.ts` (Vitest, `// @vitest-environment node`), driven red on each
  poison: a control that did not enter; a text that did not enter; the same two taken out, passing; a glass screen
  with no fact; a glass screen where nothing entered; a page with no glass screen and no exemption; an exempt page
  that has a glass screen; and the clean page passing first.

Boundary: e2e/glass-entered.ts

Spec:

```ts
/** One control, or one element that holds words of its own, visible in the window on a glass screen at its first rest. */
export interface EnteredFact {
  /** A reading of the element for the fault: its tag, classes and words. */
  readonly who: string;
  readonly kind: 'control' | 'text';
  /** A move of the entrance was played on the element or on an element around it. */
  readonly entered: boolean;
  /** The element, or an element around it, has `data-kb-enter="none"`. */
  readonly out: boolean;
}
export interface EnteredRead {
  /** The page's name in e2e/glass-screens.ts and the width it was read at. */
  readonly name: string;
  readonly size: string;
  /** The page drew a glass screen. */
  readonly screen: boolean;
  /** Why the page is exempt from the check, where it is named so; null where it is not. */
  readonly exempt: string | null;
  readonly facts: readonly EnteredFact[];
}
export function enteredFaults(read: EnteredRead): string[];
```

`enteredFaults` returns one string for each fault, in this order, and an empty list where there is none. Every
string holds `read.name` and `read.size`. It changes nothing and gives equal results for equal arguments.

1. `screen` is false and `exempt` is null: one fault, holding the words `no glass screen`. Nothing else is judged.
2. `screen` is false and `exempt` is a string: no fault, whatever `facts` holds.
3. `screen` is true and `exempt` is a string: one fault, holding the words `exempt` and the exemption's text.
   Nothing else is judged.
4. `screen` is true and `facts` is empty: one fault, holding the words `nothing was read`.
5. `screen` is true and no fact has `entered` true: one fault, holding the words `nothing entered`. Nothing else is
   judged, so a screen whose entrance did not play is one fault and not one for each part.
6. Otherwise, one fault for each fact with `entered` false and `out` false, in the facts' order, holding the fact's
   `who` and its `kind`.

A fact with `out` true is never a fault, whether it entered or not. An exemption that is an empty string is a string.

Rule 5 is read as written: a fact that entered counts whether or not it is taken out, and a screen whose facts are all
taken out and none entered is `nothing entered` (the pack holds both). Left to the builder's tests, decided here: a
`name` or a `size` that is an empty string is judged as any other; the words around the required ones are the
builder's.

Acceptance: `tools/glass-entered.acceptance.test.ts` (node's own runner, with the engine's tests: `npm run test:engine`
takes `tools/*.acceptance.test.ts`, and Vitest's `e2e/**/*.test.ts` is for the builder's self-test beside the judgment)

## Task 5. The check, and the marks it asks for

Model: sonnet

**Files:**
- `e2e/glass-entered.spec.ts`, new. It sets no `reducedMotion`. For each of 1440 by 900 and 390 by 844, and each
  entry of `PAGES` (`e2e/glass-screens.ts`) with its `then` left off, two entries with the same `path`, `signedOut`
  and `asAdmin` read once under the first one's name:
  - before the page loads, an init script wraps `Element.prototype.animate` and keeps each element an animation
    filled backwards is made on (the glass's moves, `moves.ts`; motion's own are not);
  - `open(page, probe)`, which waits for `aria-busy` to go and the screen to rest;
  - in the page, inside the last `.kb-glass-screen` that is not `[data-kb-exiting]`: every `button`, `a[href]`,
    `input` not hidden, `select`, `textarea`, `summary` and `[role="tab"]` is a `control` fact; every other element
    with a text node of its own that is not blank, and that is not inside one of those controls, is a `text` fact.
    A fact is gathered only where the element is rendered and seen (`checkVisibility` with opacity and visibility,
    a box of some size that meets the window) and is not inside `.kb-visually-hidden`. `entered` is whether a kept
    element is the element or holds it; `out` is `closest('[data-kb-enter="none"]') !== null`;
  - `enteredFaults` (Task 4), and the test fails with the faults listed, one to a line.
  - `EXEMPT`, a record from a page's name to its reason, holds the entries of `PAGES` that draw no glass screen: the
    HUD's three and the hand's two, each "a board page: the HUD and the hand are the glass over the board, with no
    glass screen to enter". A name in `EXEMPT` that is not in `PAGES` fails a test of its own.
  - One test is the spec's own poison: it opens Sign in, and after rest appends a `button` to the glass screen,
    gathers again, and expects exactly one fault that names it.
- The marks. Run the spec; for each fault, mark the part with `data-kb-enter` on markup the screen already draws, in
  the engine's screen or in `instances/divided-world/ui/`. Expected from the probe: the profile's preview post
  (`engine/ui/profile-edit/ProfilePreview.tsx`) and the theme picker's preview (`engine/ui/account/ThemePicker.tsx`)
  as `picture`; a radio or a checkbox drawn hidden under a face (`engine/ui/characters/ClassCards.tsx`,
  `engine/ui/glass/Choice.tsx`) as `none`. A part that lands after its screen rested with nothing saying busy is not
  marked `none`: its screen says `aria-busy="true"` on the element that waits, until it lands.
- No screen gains an element, a wrapper or a class for its entrance. A part that should enter is never marked `none`
  to quiet the check; `none` is for what is meant to appear plainly, and each one is listed in the PR with its reason.
- The builder's tests: each marked screen's own test asserts its marks through `readEntrants`, as the glass
  entrances plan's Task 7 did.
- `e2e/cost.json` is not edited by hand: the new spec's tests are packed at the fallback price until the next
  refresh from a release run.

Acceptance: by eye: `node tools/test-e2e.mjs e2e/glass-entered.spec.ts` passing, its tail in the PR; and the PR's
recording, where the owner sees no control or text appear at once beside parts that are still arriving, and reads the
list of marks.

## Review focus

- A screen's entrance still open while one of its bodies swaps by something other than a press or a key: the
  screen's observer and `ScreenBody`'s own `enterScreen` could both play the arriving body. Whether any path reaches
  it, and whether the body's elements are then animated twice.
- A long page that fills in several commits while it says busy (a log, a full Season board): one `readEntrants` for
  each commit, each bounded by `MAX_ENTRANTS` and the rows-below-the-window rule; what a page of a thousand rows
  landing in ten steps costs on a phone.
- A screen that stays `aria-busy` for as long as it is up: the observer, the two listeners and nothing else are held
  until it is left, and a press inside still closes it.
- React replacing a part that has already entered with a new element while the entrance is open (a key that
  changes): the new element is fresh and enters again. Whether any screen does this in its first two seconds, and
  how it reads.
- The fuller fill: a form of many fields in a pane now ticks for each field. The gap bounds it at about 37 of a
  kind; whether it reads as a rush or as noise is the owner's to hear.
- `Entering.ended` now settles later than the last beat. Every caller that waits on it (`playFills`, the effects'
  cleanups) and every e2e wait that assumes the entrance is over at about 1.8 seconds.
- Controls that are now entrants and were pressable while clipped: a press on a control still waiting for its fade
  ends the entrance and lands (`keepPress`), as a press on a clipped pane does.
- The laid cases of the glass entrances' pack: any that a control by its tag changes is an amendment, not an edit.
- The check reads only what is in the window at rest. A part below it is not read by the entrance either; a screen
  taller than the window is covered for its first window alone.
