Record, written 2026-12-11.

# Effect cues: plan

Carries out `docs/plans/2026-12-11-effect-cues-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-11-effect-cues-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-effect-cues-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node tools/test-sql.mjs <file>`, one Playwright spec). Run
`npm run typecheck` and `npm run build` once after the last task, with the tail in the PR, and `npm run mutate` before
the PR is marked ready. The SQL suite runs against Postgres on localhost; no deployed database, bucket or connector is
touched, and applying the migration to an instance is the owner's go-ahead.

**Supersedes #1398.** Once this plan's PR is merged, the build session's PR description says so, and the session
that dispatched it closes #1398 with a link to the design (the owner's word in the design session).

**Release order.** One migration (`0483_effect_cues.sql`) and no setting changes shape: one release. An already-loaded
old client degrades as the design's section 8 says.

**The layers.** Tasks 1 and 2 are the engine's data (SQL, the API, the fake, the Supabase adapter). Tasks 3, 4 and the
engine half of 5 are engine UI and name no card. The instance half of Task 5 and all of Task 6 are Divided World's,
reaching the engine through `CardUi.cue` and `EffectProps.followed`. Task 7 is the instance's voice guide.

**Numbers.** The migration is `0483`, above main's newest (`0482_titlebar_colors.sql`); if main moves first, renumber
it and its SQL test above the new newest (`tools/check-migration-order.mjs`).

## Task 1. The account's two lists, in SQL

Model: sonnet

**Files:** `supabase/migrations/0483_effect_cues.sql` (new). The SQL tests that name `cards_met` or `meet_card` today
are brought to the new shape: `supabase/tests/0045-cards-met.sql` (becomes the builder's own test of the two
functions, renamed `0045-cues.sql`), `0025-profiles.sql`, `0039-glass-preferences.sql`, `0072-tips.sql`,
`0073-tips-settings.sql`, `0099-boot.sql`, `0157-skim.sql`, and `supabase/tests/e2e/0003-export.ts`.

The migration, with a header comment in the house style naming the design:
- `account_preferences`: drop `cards_met`; add `cues_closed text[] not null default '{}'` and
  `cues_followed text[] not null default '{}'`.
- `close_cue(card text) returns jsonb` and `follow_cue(card text) returns jsonb`: `meet_card`'s body (0151's) on their
  own column, security definer, `signed_in_account()`, the same key pattern and refusal, the cap of 64 with its own
  words. Grants as `meet_card`'s: execute to `authenticated`, revoked from `public` and `anon`.
- `drop function meet_card(text)`.
- `restore_tips()` (0069's, whole): sets `cues_closed = '{}', cues_followed = '{}'` where it set `cards_met`.
- `preferences_answer` (0482's, whole): `'cues_closed', to_jsonb(kept.cues_closed), 'cues_followed',
  to_jsonb(kept.cues_followed)` in place of `'cards_met'`.
- `boot()` (0482's, whole): `a.cues_closed, a.cues_followed` in place of `a.cards_met`.

Boundary: supabase/migrations/0483_effect_cues.sql

Spec: called as a signed-in account (`tests.become`), with `tests.account(name)` from the fixtures.

| call | answer |
| --- | --- |
| `close_cue('whoops')` on a fresh account | `preferences_answer`'s object: `cues_closed` `["whoops"]`, `cues_followed` `[]`, every other key at its default; no `cards_met` key |
| `close_cue('whoops')` again | the same answer; the list still `["whoops"]` |
| `follow_cue('autocorrect')` | `cues_followed` `["autocorrect"]`; `cues_closed` unchanged |
| `follow_cue('4d-chess')` | kept (a key may open with a digit) |
| either, with `'Whoops'`, `''`, `null`, `'-up'`, `repeat('a', 41)`, `'bad key'` | refused, `sqlerrm` exactly `a card is named in lowercase words joined by hyphens` |
| `close_cue` of a 65th key | refused, exactly `at most 64 cues are kept as closed`; a key already held is still accepted |
| `follow_cue` of a 65th key | refused, exactly `at most 64 cues are kept as followed` |
| `set_preferences(smoke => 'low')` | leaves both lists as they were, and answers them |
| `restore_tips()` | both lists `[]`, `tips` `'on'`, `tips_seen` `[]` |
| `boot()` | `preferences` holds `cues_closed` and `cues_followed` as the row holds them, and no `cards_met` |
| `meet_card('whoops')` | no such function (`undefined_function`) |
| `close_cue`/`follow_cue` as `anon` | refused: permission denied |
| another account | reads none of the first account's row, and its calls touch its own row alone (`[holds]` for the read) |

The column `account_preferences.cards_met` no longer exists.

Acceptance: `supabase/tests/0483-effect-cues.acceptance.sql`

## Task 2. The preferences and the API carry the two lists

Model: sonnet

**Files:** `engine/ui/data/api.ts` (`Preferences`, `DEFAULT_PREFERENCES`, `PreferencesPatch`'s `Omit`, the `Api`
interface: `closeCue`, `followCue` in place of `meetCard`), `engine/ui/data/fake.ts` (the two methods; `restoreTips`;
`setPreferences` ignoring both lists in a patch), `web/src/data/supabase.ts` (the preferences reader, line ~132; the
select list, line ~2362; the two calls to `close_cue` and `follow_cue`), `web/src/demo.ts` (line ~100),
`engine/ui/account/preferences.ts` (the `kept` object, line ~185), `engine/ui/thread/Thread.tsx` (the `cardsMet` state
becomes the two lists), and every test that names `cardsMet` or `meetCard` (`engine/ui/data/fake.test.tsx`,
`engine/ui/account/Settings.test.tsx`, `web/src/data/supabase.test.tsx`, `engine/ui/cards/callout.test.tsx`).
`engine/ui/cards/Callout.tsx` keeps working until Task 5 removes it: its met list is `cuesClosed`, and Got it calls
`closeCue`.

Boundary: engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts

Spec:

```ts
// engine/ui/data/api.ts
export interface Preferences {
  // ...every field as on main, except cardsMet, which is gone...
  /** The cards whose cue this account closed with ✕ (close_cue); at most 64, read by its own account alone. */
  readonly cuesClosed: readonly string[];
  /** The cards whose cue this account followed (follow_cue); at most 64, read by its own account alone. */
  readonly cuesFollowed: readonly string[];
}
// DEFAULT_PREFERENCES has cuesClosed: [] and cuesFollowed: [].
export interface Api {
  // ...meetCard is gone...
  closeCue(card: string): Promise<Answer<Preferences>>;
  followCue(card: string): Promise<Answer<Preferences>>;
}
```

The fake (`createFake({ instance })`, `fake.seed.account(name)`, `fake.signInAs(id)`) answers as the SQL does:

| call | answer |
| --- | --- |
| `closeCue('whoops')`, signed in | ok, `cuesClosed` `['whoops']`, `cuesFollowed` `[]` |
| `closeCue('whoops')` again | ok, still `['whoops']` |
| `followCue('autocorrect')` | ok, `cuesFollowed` `['autocorrect']`, `cuesClosed` unchanged |
| either with `'Whoops'` or `'-chess'` | refused, `a card is named in lowercase words joined by hyphens` |
| `closeCue` of a 65th key | refused, `at most 64 cues are kept as closed`; a held key still ok |
| `followCue` of a 65th key | refused, `at most 64 cues are kept as followed` |
| either, signed out | refused, `sign in with an account first` |
| `setPreferences({ smoke: 'low' })` | both lists unchanged; a stray `cuesClosed` or `cuesFollowed` in the patch is ignored |
| `restoreTips()` | both lists `[]`, `tips` `'on'`, `tipsSeen` `[]` |
| `preferences()` after the above | the lists as kept; no `cardsMet` key on the object |
| `'meetCard' in fake` | false |

Acceptance: `engine/ui/data/preferences-cues.acceptance.test.tsx`

## Task 3. The cue store: which cue shows, and when

Model: sonnet

**Files:** `engine/ui/cards/cues.ts` (new: `createCueStore`, `CUE_LESSON`, `CUE_DELAY_MS`, `CueMemory`, `CueHandlers`,
`CueStore`), `engine/ui/cards/cues.test.tsx` (the builder's).

A pure store, no React, as `createCalloutStore` was: it decides, and nothing else does. Timers are `setTimeout`, so
tests drive them with fake timers. Document order is read from the registered elements
(`compareDocumentPosition`). Its file comment carries the design's sections 5 and 6 (pacing) in brief, and "At a busy
instance's scale": a mark registers only while its card's cue is due, and registering compares with the current
candidate alone.

Boundary: engine/ui/cards/cues.ts

Spec:

```ts
export const CUE_LESSON = 2;
export const CUE_DELAY_MS = 1500;
export type CueMemory =
  | { readonly kind: 'account'; readonly closed: readonly string[]; readonly followed: readonly string[] }
  | { readonly kind: 'page' };
export interface CueHandlers {
  /** Write that the account closed `card`'s cue. Called only with account memory. */
  readonly close: (card: string) => Promise<unknown>;
  /** Write that the account followed `card`'s cue. Called only with account memory. */
  readonly follow: (card: string) => Promise<unknown>;
  /** A cue was shown (the page's tip budget is spent). */
  readonly shown?: () => void;
}
export interface CueStore {
  /** What the page read; null (the default) while nothing is read: then no cue is due. */
  setMemory(memory: CueMemory | null): void;
  /** Whether the tips allow a cue now (on, no spotlight, no held screen). True until told. */
  setOpen(open: boolean): void;
  /** Offer a mark of `card` whose cue is due; `el` places it in document order. Returns its withdrawal. */
  register(id: string, card: string, el: Element): () => void;
  /** A registered mark's post entered or left view. A mark starts out of view. */
  setInView(id: string, inView: boolean): void;
  /** The id of the mark whose cue shows now, or null. */
  showing(): string | null;
  /** Called on every change of `showing()`. */
  subscribe(listener: () => void): () => void;
  /** ✕ on `card`'s cue. */
  close(card: string): void;
  /** The reader carried out `card`'s call to action (EffectProps.followed). */
  followed(card: string): void;
  /** The Lens was opened from `card`'s mark: its cue shows no more on this page. */
  hide(card: string): void;
  /** Whether `card`'s cue is still due: memory read, not closed, not followed, and fewer than CUE_LESSON cards followed. */
  due(card: string): boolean;
}
export function createCueStore(handlers: CueHandlers): CueStore;
```

Due (`due(card)`):
- memory null: false.
- account memory: false when `card` is in `closed` or `followed`, or was closed or followed through this store, or when
  the cards in `followed` together with those followed through this store number `CUE_LESSON` or more; else true.
- page memory: the same, counting only what was closed and followed through this store.
- `hide` does not change `due`.

Showing:
- A mark shows when it is registered, its card is due and not hidden, the store is open, it has been in view without a
  break for `CUE_DELAY_MS`, and no other mark shows. At `CUE_DELAY_MS - 1` after entering view it does not show yet.
- Leaving view before then resets its clock: re-entering needs the full `CUE_DELAY_MS` again.
- Of several marks whose clocks have run, the one earliest in document order shows. One shows at a time.
- When the showing mark stops showing for any reason, the next eligible mark shows `CUE_DELAY_MS` after that moment, or
  after its own entry into view, whichever is later.
- The showing mark leaving view, being withdrawn, its card being hidden, or the store closing (`setOpen(false)`) stops it
  showing without closing or following its card, and calls no handler. After `setOpen(true)`, a mark still in view
  shows `CUE_DELAY_MS` after the reopening.
- `shown` is called once each time a mark starts showing.
- Every listener is called on each change of `showing()`, and not otherwise.

Close and follow:
- `close(card)`: the card is no longer due; if its mark shows, it stops; with account memory `handlers.close(card)` is
  called once (never again for that card on this store); with page memory no handler is called. A card not due: no
  call, no change.
- `followed(card)`: when the card is due, it is no longer due, its showing mark stops, and with account memory
  `handlers.follow(card)` is called once; with page memory no handler is called. Not due (memory null, closed,
  followed, lesson done): no call, no change. Followed counts whether or not its cue was showing.
- Once `CUE_LESSON` different cards are followed, no card is due and nothing shows, whatever is registered.
- Another mark of a closed or followed card never shows.
- A handler's promise that rejects is swallowed; the store behaves as if it had succeeded.
- `setMemory` with new lists keeps what was closed and followed through this store.

Acceptance: `engine/ui/cards/cues.acceptance.test.tsx`

## Task 4. The cue and its gestures

Model: sonnet

**Files:** `engine/ui/cards/Cue.tsx` (new: `Cue`, `CueGesture`, `CUE_GESTURES`), `engine/ui/cards/cue.css` (new,
`/* world: glass */`), `engine/ui/cards/gestures.tsx` (new: the seven drawings), `engine/ui/cards/types.ts` (`CardUi.cue`,
with the design's section 2 rule as its doc comment), `engine/ui/cards/Cue.board.stories.tsx` (new: every gesture, at
desktop and phone widths, light and dark, reduced motion, forced colors).

The cue's look is the glass tooltip's (`engine/ui/glass/tooltip.css`): `--kb-glass-field`, a 2px `--kb-glass-sweet`
border, `--kb-glass-type-label-size` at `--kb-glass-weight-strong`, `--kb-glass-font-body`; then the gesture, the words
(`white-space: nowrap`), a 1px rule in the accent at 40%, and the ✕ at a 24px minimum target. A tail, a 10px square
turned 45° in the same border, points right at the mark (`data-kb-side="left"`) or down at it (`data-kb-side="above"`).
Forced colors: `CanvasText` border and text on `Canvas`. The mockup the owner chose is the design's section 6.

The gestures are inline SVG on a 24 by 24 view box, stroked in `currentColor` (the accent) at a 2px stroke with round
caps and joins. The owner chose each drawing on the bench, `docs/research/2026-12-11-cue-gestures/01-bench.html`, from
three candidates; four are the design's section 4 drawings, and `tap`, `sweep` and `turn` are the owner's later choice
over them. The build copies each chosen drawing's markup below and its rules and keyframes from the bench's stylesheet
(the classes named here, with `g-root`, `.d`, `.f`, `.pc` and `.al`), renaming the classes to the engine's `kb-` names,
and redraws none of them:

| gesture | bench pick | what it draws | bench classes |
| --- | --- | --- | --- |
| `scrub` | A. Wave | a wave draws left to right behind a dot | `sa-p`, `sa-dot` |
| `peel` | A. Curl | a strip from the side; its end lifts and curls back | `pa-r` |
| `tap` | B. Two rings | a dot presses; a ring opens from it, then a second, fainter one | `t-dot`, `tb-r1`, `tb-r2` |
| `sweep` | C. Waft | three wavering lines draw one after another, with no arrowhead | `wc-1`, `wc-2`, `wc-3` |
| `turn` | C. Clicks | a knob whose pointer clicks through three stops, each stop's dot lit in turn | `uc-n`, `uc-1`, `uc-2`, `uc-3` |
| `type` | A. Three keys | three keys, each pressed in turn | `ya-k`, `ya-1`, `ya-2`, `ya-3` |
| `catch` | A. Ring | a dot flies in, leaving three trail dots, and a ring closes on it | `c-t1`, `c-t2`, `c-t3`, `ca-ring`, `c-dot` |

```html
<!-- scrub -->
<path class="d sa-p" pathLength="1" d="M2.5 13.5q2.125-7 4.25 0t4.25 0 4.25 0 4.25 0"/>
<circle class="f al sa-dot" r="2" style="offset-path: path('M2.5 13.5q2.125-7 4.25 0t4.25 0 4.25 0 4.25 0')"/>
<!-- peel: five nested segments, each turned -34deg about its own start -->
<path d="M2.5 18H13"/>
<g class="pa-r" style="transform-origin:13px 18px"><path d="M13 18h2.1"/>
<g class="pa-r" style="transform-origin:15.1px 18px"><path d="M15.1 18h2.1"/>
<g class="pa-r" style="transform-origin:17.2px 18px"><path d="M17.2 18h2.1"/>
<g class="pa-r" style="transform-origin:19.3px 18px"><path d="M19.3 18h2.1"/>
<g class="pa-r" style="transform-origin:21.4px 18px"><path d="M21.4 18h2.1"/></g></g></g></g></g>
<!-- tap -->
<circle class="pc tb-r2" cx="12" cy="12" r="10"/>
<circle class="pc tb-r1" cx="12" cy="12" r="6"/>
<circle class="f pc t-dot" cx="12" cy="12" r="2.6"/>
<!-- sweep -->
<path class="d wc-1" pathLength="1" d="M3 7.5c4-2 7 2 11 0"/>
<path class="d wc-2" pathLength="1" d="M6 12.5c4-2 8 2 15-.5"/>
<path class="d wc-3" pathLength="1" d="M3 17.5c4-2 7 2 12 0"/>
<!-- turn -->
<circle cx="12" cy="14.5" r="5.5"/>
<path class="uc-n" d="M12 14.5v-3.6"/>
<circle class="f uc-1" cx="4.4" cy="9.2" r="1.3"/>
<circle class="f uc-2" cx="12" cy="4.8" r="1.3"/>
<circle class="f uc-3" cx="19.6" cy="9.2" r="1.3"/>
<!-- type -->
<rect class="ya-k ya-1" x="1.5" y="9.5" width="5" height="5" rx="1"/>
<rect class="ya-k ya-2" x="9.5" y="9.5" width="5" height="5" rx="1"/>
<rect class="ya-k ya-3" x="17.5" y="9.5" width="5" height="5" rx="1"/>
<!-- catch -->
<circle class="f c-t1" cx="6.2" cy="4.9" r=".8"/>
<circle class="f c-t2" cx="9.3" cy="6" r="1"/>
<circle class="f c-t3" cx="11.9" cy="8.4" r="1.2"/>
<circle class="pc ca-ring" cx="14" cy="13" r="5.8"/>
<circle class="f al c-dot" r="2.2" style="offset-path: path('M3.5 5C8 4 12.5 7 14 13')"/>
```

Each loops every 1.6s: the drawing fades in, acts from about 10% to 60% of the loop, holds its last frame, and fades
out from 88%. A part's own style is its last frame and its animation plays up to it, so under
`prefers-reduced-motion: reduce` and under Motion Off (the root's motion mark, as other glass motion reads it) the
rule is `animation: none` on the drawing and its parts, and the last frame stands still. No part uses
`vector-effect: non-scaling-stroke`. The dots of `scrub` and `catch` ride their paths with `offset-path`, which the
bench was checked with in Chromium alone: the build checks both in Firefox and WebKit (Playwright's), and where one
does not place the dot, says so in the PR and waits on the owner.

Boundary: engine/ui/cards/Cue.tsx, engine/ui/test-world.tsx

Spec:

```ts
export type CueGesture = 'scrub' | 'peel' | 'tap' | 'sweep' | 'turn' | 'type' | 'catch';
export const CUE_GESTURES: readonly CueGesture[]; // exactly these seven, in this order
export interface CueProps {
  /** The words' element's id: the mark names it as its description. */
  readonly id: string;
  readonly words: string;
  readonly gesture: CueGesture;
  readonly onClose: () => void;
}
export function Cue(props: CueProps): JSX.Element;
```

Rendered with `renderInWorld(<Cue ... />)`:
- the element whose id is `id` has exactly the text of `words`;
- one button, accessible name `Close tip`, `type="button"`; pressing it (click, or Enter and Space with it focused)
  calls `onClose` once a press;
- one `svg` with `aria-hidden="true"` and `data-kb-gesture` equal to `gesture`, for every gesture in `CUE_GESTURES`;
- the root carries `data-kb-cue`; nothing rendered has `role="status"`, `role="alert"`, `role="tooltip"` or
  `aria-live`, and nothing takes focus on mount (`document.activeElement` is unchanged);
- the accessible text of the whole cue is the words and the button's name alone (the drawing adds none).

Acceptance: `engine/ui/cards/Cue.acceptance.test.tsx`; and by eye: the owner reads the Cue board stories and checks
that each gesture is the drawing picked on the bench (this task's table), reads as its motion at 24px, loops calmly,
stands still under reduced motion on its last frame, and matches the mockup's cue.

## Task 5. The cue replaces the callout

Model: sonnet

**Files, engine:** `engine/ui/cards/Cue.tsx` (`CueProvider`, `useCue`, as `CalloutProvider` and `useCallout` were:
`CueProvider` takes `memory: CueMemory | null` and builds the store with `api.closeCue`/`api.followCue` and the tips'
`spend('cue')`), `engine/ui/cards/Marks.tsx` (`Mark`: register through `useCue` when `cardUi?.cue` and the strip hangs
from a post's date row; draw `<Cue>` after the button while chosen, `aria-describedby` naming the words' id, the ring
`data-kb-cued` on the mark; `hide(kind)` when the Lens opens from it), `engine/ui/cards/marks.css` (the callout's rules
go; the cue's place in the strip: right edge 8px left of the mark's left, centered on it; above when the row's text would
lie under it, measured by `Cue.tsx` from the row and set as `data-kb-side`), `engine/ui/cards/Effects.tsx`
(`BoundEffect`: `followed` in place of `met`, bound with `useFollowed(card)` to the page's cue store; a still or moment
effect gets a no-op), `engine/ui/cards/types.ts` (`EffectProps.followed` in place of `met`; `CardUi.hint` gone),
`engine/ui/tips/store.ts` (`calloutOpen` becomes `cueOpen`, the group `cue`; its file comment), `engine/ui/tips/keys.ts`
(`first-card` gone), `engine/ui/tips/problems.ts` (the cue checks below), `engine/ui/thread/Thread.tsx` (`CueProvider`
with `{ kind: 'account', closed, followed }` when signed in, else null), `engine/ui/front-door/FrontDoor.tsx`
(`CueProvider` with `{ kind: 'page' }` round the thread, so a visitor's cues need no account), and the view watching: a
cued mark's post's content area is watched with one `IntersectionObserver` per page (thresholds enough to judge "at
least half its height, or half the window's, whichever is less"), reporting `setInView`. **Removed:**
`engine/ui/cards/Callout.tsx`, `engine/ui/cards/callout.test.tsx`, `e2e/callout.spec.ts`, and the callout's stories and
cases in `Marks.board.stories.tsx`, `Reach.board.stories.tsx` and `engine/ui/tips/*.test.tsx`.

**Files, instance:** each of the ten cards' `instances/divided-world/ui/cards/<key>/ui.ts` gains its `cue` (the design's
section 3 table, words and gesture exactly) and every card's `hint` goes; `instances/divided-world/ui/onboarding.ts` loses
`first-card` and its file comment's "card callouts"; `instances/divided-world/ui/index.test.tsx` and the cards' own tests
that named a hint.

The motion: the cue enters by `clip-path` from its right edge (from behind the mark) over 250ms on the glass's overlay
easing token, the mark's ring with one 120ms bump; reduced motion a 150ms opacity fade and no bump; Motion Off neither.
No element of the page moves when a cue enters or leaves.

Boundary: instances/divided-world/ui/index.ts, instances/divided-world/index.ts, engine/ui/tips/problems.ts, engine/ui/tips/keys.ts

Spec: the instance.

| card | `cue.words` | `cue.gesture` |
| --- | --- | --- |
| `whoops` | `Scrub the goop!` | `scrub` |
| `autocorrect` | `Peel the tape!` | `peel` |
| `adflock` | `Close the ads!` | `tap` |
| `hot-box` | `Part the smoke!` | `sweep` |
| `its-curtains` | `Open the curtain!` | `tap` |
| `below-the-fold` | `Unfold the post!` | `tap` |
| `console-slog` | `Type it yourself!` | `type` |
| `tune-it-out` | `Change the channel!` | `turn` |
| `heads-will-roll` | `Catch an emoji!` | `catch` |
| `graffiti` | `Tag the wall, or scrub it!` | `scrub` |

- No other card in `instanceUi.cards` has a `cue`, and no card has a `hint` key.
- `TIP_KEYS` does not hold `first-card`, and `instanceUi.onboarding.tips` has no `first-card` key.
- `instanceUiProblems(instanceUi, instance)` is `[]` (`[holds]`).
- `instanceUiProblems` refuses a card's cue, with exactly these words, where `<key>` is the card's key:
  - empty or blank words: `the card "<key>" has a cue with no words`;
  - more than 6 words (split on spaces): `the card "<key>"'s cue is <n> words, over the 6 a cue holds`;
  - a gesture not in `CUE_GESTURES`: `the card "<key>"'s cue names the gesture "<gesture>", which the engine does not draw`.

Spec, continued: on the front door (the e2e build: `/?fixture=boards&story=boards-00-front-door--front-door` at 1280 by 900, and
`--front-door-phone` at 390 by 844, `bypassCSP`). A post is an `article` holding a mark `.kb-mark[data-kb-card="<key>"]`.
The cue is found by its text. "In view" is the post's article scrolled so that its whole content area is in the window
(`scrollIntoView({ block: 'center' })` where it fits). Each case on both sizes unless named:

- Whoops!'s post in view: no text `Scrub the goop!` is visible at 1000ms after scrolling it in; it is visible by 3000ms.
- Placed: the cue's box lies left of the Whoops! mark (its right edge at or left of the mark's left edge), its vertical
  middle inside the mark's top and bottom, and its left edge inside the post.
- No reflow: the Whoops! article's height and the next article's top are the same, within 1px, before the cue enters
  and while it shows.
- The Whoops! mark's `aria-describedby` names an element whose text is `Scrub the goop!` while it shows, and names
  nothing (or nothing with that text) after it is closed.
- Keyboard: with the mark focused, Tab focuses a button named `Close tip`; Enter on it hides the cue and focus is on
  the Whoops! mark.
- ✕ lasts the page: after closing, scrolling the post out of view and back and waiting 3000ms shows no `Scrub the goop!`;
  after a reload, it shows again.
- Scrolled away: while it shows, scrolling the post out of view hides it; scrolling back shows it again within 3000ms.
- The Lens: pressing the Whoops! mark opens the Lens (a dialog); after it is closed (Escape), no `Scrub the goop!` shows
  on that page within 3000ms.
- Under reduced motion (`reducedMotion: 'reduce'`), the cue shows by 3000ms as above.
- No cue (`[holds]`): Laugh Track's post and the post with Overreaction, Feelin' Fab and Steel Chair, each in view for
  3000ms, show no button named `Close tip` inside their article.

Acceptance: `instances/divided-world/ui/cue-words.acceptance.test.tsx`, `e2e/cues.acceptance.spec.ts`; and by eye: the owner
checks the entrance on a phone and a desktop (the unroll from behind the mark, the bump, the gesture starting once the
cue has landed), and that a signed-in thread with a Whoops! play shows the same cue.

## Task 6. Each cued effect says when it is followed

Model: sonnet

**Files:** the ten cued cards' effects, each calling `followed()` at the moment in the design's section 3 table, once per
mount, and never in a moment or a still: `instances/divided-world/cards/whoops/Effect.tsx`,
`instances/divided-world/cards/autocorrect/Effect.tsx`, `instances/divided-world/ui/adflock/Effect.tsx`,
`instances/divided-world/ui/hot-box/Effect.tsx`, `instances/divided-world/ui/its-curtains/Effect.tsx`,
`instances/divided-world/ui/below-the-fold/Effect.tsx`, `instances/divided-world/ui/console-slog/Effect.tsx`,
`instances/divided-world/ui/tune-it-out/Effect.tsx`, `instances/divided-world/ui/heads-will-roll/Effect.tsx`,
`instances/divided-world/cards/graffiti/Effect.tsx` (paths as found; an effect whose file differs is named in the PR).
The seven other cards that call `met` today stop: `laugh-track`, `kick-me`, `present-for-you`, `blind-study`,
`steel-chair`, `time-machine`, `whodunnit`. Each effect's own test gains a case: its gesture calls `followed` once,
and mounting, scrolling into view or opening it without the gesture calls nothing. Where today's `met` fired on sight
(Heads Will Roll on entering view, AdFlock on its ads opening, Console Slog on mount), it moves to the gesture.

Boundary:

Spec: on the front door, through the browser (as Task 5's; an e2e test imports no module, so the boundary is empty):

- Whoops!: once its cue shows, a pointer drag in a zigzag across the middle of the ink, without pressing ✕, hides the
  cue within 1000ms.
- Followed before its cue: Autocorrect's post scrolled into view and a strip lifted (pointer down on a strip's end and
  dragged up) within 1000ms of arriving; no `Peel the tape!` shows within the next 3000ms.
- Below the Fold: its post in view and its bar pressed before the cue enters; no `Unfold the post!` shows within 3000ms.
- One followed is not the lesson: a fresh page, Whoops! followed by a scrub, then It's Curtains' post in view: `Open the
  curtain!` shows within 3000ms.
- Two followed is: a fresh page, Whoops! scrubbed and Below the Fold's bar pressed, then It's Curtains' post in view for
  3000ms: no `Open the curtain!`; and Autocorrect's post in view for 3000ms: no `Peel the tape!`.
- A close is not a follow: a fresh page, Whoops!'s cue closed with ✕ and Below the Fold's bar pressed, then It's
  Curtains' post in view: `Open the curtain!` shows within 3000ms.

Acceptance: `e2e/cues-followed.acceptance.spec.ts`; and by eye: in each of the six cards' board stories not on the
front door (AdFlock, Hot Box, Console Slog, Tune It Out, Heads Will Roll, Graffiti), signed in with no cues closed or
followed, the cue shows and the card's gesture hides it.

## Task 7. Gabe's guide allows the cue its exclamation mark

Model: inline

**Files:** `instances/divided-world/voice/gabe.md`, section 3, after the "Dry" bullet: "**A card's cue** is a call, not
a sentence: a few words and an exclamation mark (`CardUi.cue`)." Section 9's checklist is unchanged.

Acceptance: by eye: the owner reads the line in review.

## Review focus

- Accounts on a test instance that hold `cards_met` lose it: the migration drops the column, by the design's choice.
  Check that nothing else (an export reader, a fixture, `tools/rehearse`) still names it.
- An old client loaded before the migration calls `meet_card`, which is gone: its refusal must be swallowed where the
  callout calls it, and its preferences reader must fall back on a missing `cards_met`. Read both on main before the
  build removes them.
- The view watching at a busy thread: one observer per page, only cued marks whose card is still due are observed, and
  nothing is observed once the lesson is learned. A store that rescans every mark on each intersection callback would
  pass every test and cost a long thread.
- `followed` firing on sight: an effect that calls it on mount or on entering view (today's `met` on Heads Will Roll,
  AdFlock and Console Slog) would end the lesson with nobody having worked anything. Each of the ten must call it on
  the gesture alone.
- A cue in a spun thread's ORIGIN box or on a postbit strip: the design shows none there; `useCue` must not register
  from those strips.
- Focus order: the cue is in the strip after its mark, so its ✕ follows the mark; a strip that renders marks in a
  different DOM order from their visual order would break that.
