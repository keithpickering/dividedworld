Record, written 2026-12-18.

# The hand's finder: plan

Carries out `docs/plans/2026-12-18-hand-finder-design.md`. Four PRs, each from `main` once the one before it has
merged. The acceptance pack is `docs/plans/2026-12-18-hand-finder-acceptance/`, and each PR's build lays its own tasks'
tests as its first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-18-hand-finder-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task of a PR, with the tail in the
PR. No database, bucket or connector is touched.

**Flags.** None. PR 1 is a pure module nothing calls. PR 2 is the chips, whole on both boards, each narrowing with its
way back in the same PR. PR 3 adds typing to a strip that already stands. PR 4 is stories. No PR leaves half a feature
a player can reach, and no PR puts a state in one PR and its way out in another.

**Release order.** No migration and no setting changes shape: one release for each PR.

**The layers.** Engine only: `engine/ui/cards/` (`hand-filter.ts`, `Hand.tsx`, `FinderChips.tsx`, `frame`'s hand
CSS) and `engine/ui/guide/CardBrowser.tsx`, which gives up its private `Chip` and `Group`. The chips' names are the
faces' `tag` and `kind`, which the instance already gives through `ui.cards` and `ui.copy.cardKinds`. No instance file
changes.

**The masks.** Nothing is sent. The filter reads the player's own hand in their own browser.

**Ways out.** Every narrowing names its way back (the design, section 3): a chip pressed again, Escape in the box, Show
every card, a chip dropped when the hand no longer holds its value, and a reload. The armed card is never filtered out.

## Task 1. The hand's filter, as a pure module

Model: sonnet
PR: 1

**Files:**

- `engine/ui/cards/hand-filter.ts` (new): the spec's exports. It builds on `findCards` (`engine/ui/cards/finder.ts`),
  giving each card `{ face, onSale: false, inPrint: true }` and a `Finder` with no rarity, sale or print narrowing, so
  the hand's search is the browser's exactly. `findCards` sorts by name; `filterHand` keeps the input's order by
  keeping the cards whose keys it returns. A card whose name holds every word (for `firstNamed`) is tested the way
  `findCards` tests it; `finder.ts` may export its `stripped` (or a `nameHolds(face, q)`) for that, and nothing else in
  it changes.
- The builder's own tests: `engine/ui/cards/hand-filter.test.ts`.

Boundary: engine/ui/cards/hand-filter.ts, engine/ui/cards/arc.ts, engine/ui/cards/faces.ts, engine/rules/cards.ts, engine/rules/types.ts

Spec:

```ts
// engine/ui/cards/hand-filter.ts (new)
import type { Alignment } from '../../rules/types.ts';
import type { Play } from '../../rules/cards.ts';
import type { ArcCard } from './arc.ts';

/** What the hand is narrowed by. The lists are in canonical order (ALIGNMENTS'; cast, set, use, keep) with no repeats. */
export interface HandFilter {
  readonly q: string;
  readonly flavors: readonly Alignment[];
  readonly plays: readonly Play[];
}
export const NO_HAND_FILTER: HandFilter; // { q: '', flavors: [], plays: [] }

/** Whether the filter narrows anything: text that is not blank, or any chip. */
export function filtering(filter: HandFilter): boolean;

/** A chip: the value it narrows by and the instance's word for it. */
export interface HandChip<T extends string> { readonly value: T; readonly name: string }
/** The chips the hand draws. */
export interface HandChips { readonly plays: readonly HandChip<Play>[]; readonly flavors: readonly HandChip<Alignment>[] }

/** The chips for what the hand holds. */
export function handChips(cards: readonly ArcCard[]): HandChips;

/** The filter with every chip value that `handChips(cards)` does not draw taken out; `q` is kept as given. */
export function prunedFilter(filter: HandFilter, cards: readonly ArcCard[]): HandFilter;

/** The cards the filter leaves in the hand, in the order given. */
export function filterHand(cards: readonly ArcCard[], filter: HandFilter, armed: string | null): readonly ArcCard[];

/** The key of the first card, in the order given, whose name holds every word of `q`; null for a blank `q` or none. */
export function firstNamed(cards: readonly ArcCard[], q: string): string | null;
```

`handChips`:

| Rule | |
| --- | --- |
| `plays` | One chip for each play some held card has, in the order cast, set, use, keep; `name` is the `kind` of the first card (in the order given) with that play. |
| `flavors` | One chip for each alignment some held card has, in `ALIGNMENTS`' order; `name` is that card's `tag`. |
| A face with `unknown` | Gives no chip. |
| A group with fewer than two chips | Is `[]`. Cards all Moves give `plays: []`. |

`filterHand(cards, filter, armed)`:

| Case | Result |
| --- | --- |
| `filtering(filter)` is false | `cards`, the same array. |
| Otherwise, a card | Stays if its key is `armed`, or if `findCards` would show it for `{ q, flavors, plays }` with no rarity, sale or print narrowing: every word of `q`, case-blind and punctuation-blind, in its name, tag, kind, rarity, tagline, summary or effect; its alignment among `flavors` when any; its play among `plays` when any. |
| A face with `unknown` | Leaves unless it is `armed`. |
| Order | The order given, never sorted by name. |
| `group` | Renumbered from 0 in order over the groups that remain: an `ArcCard`'s group stays "the index of its group among the groups present". |
| `held` and `face` | Unchanged. |

`prunedFilter(filter, cards)`: `flavors` keeps only values among `handChips(cards).flavors`, `plays` only values among
`handChips(cards).plays`; a group drawn as `[]` keeps none. `q` is unchanged. A filter with nothing to take out comes
back equal (`toEqual`) to the one given.

`firstNamed(cards, q)`: words as `filterHand` splits them, matched against the name alone; a face with `unknown` never
matches.

Acceptance: engine/ui/cards/hand-filter.acceptance.test.ts

## Task 2. The chips, on the desktop strip and the phone sheet

Model: sonnet
PR: 2

**Files:**

- `engine/ui/cards/FinderChips.tsx` (new): `Chip` and `Group`, moved from `engine/ui/guide/CardBrowser.tsx` unchanged in
  what they draw (a `GlassButton` `size="s"` with `aria-pressed`; a `role="group"` with `aria-label` and the group's
  name shown `aria-hidden`). `Group` takes a `className` so the hand's can be styled apart; the browser's class
  (`kb-cb-group`) stays where it is drawn. `CardBrowser.tsx` imports them; its tests stand unchanged.
- `engine/ui/cards/Hand.tsx`:
  - State: `filter` (`HandFilter`, from `NO_HAND_FILTER`). The cards drawn are
    `filterHand(arc, prunedFilter(filter, arc), armed)`; `groups`, `order`, `slots`, `stack`, `inView` and the phone's
    `middle` read the drawn list, not `arc`. The pruned filter is what the chips show as pressed, so a chip the hand no
    longer holds is never shown pressed or narrowing (the design, 2.6 item 3).
  - Sealed packs are drawn only while `!filtering(...)`.
  - The strip, `<div className="kb-hand-finder" role="group" aria-label="Filter your hand">`, before the `ul`: a `Group`
    named `Type` with a `Chip` for each of `handChips(arc).plays`, and one named `Flavor` for `flavors`, each group only
    where it has chips. While filtering, a `CalmRegion` with `role="status"` says `{shown} of {total} shown`, where
    `shown` is the cards drawn and `total` is `arc.length`, and ` · 1 sealed pack hidden` (`{n} sealed packs hidden`
    for more) where packs are set aside. Drawn on both boards: on the Main board it floats above the arc, its height
    above the arc's front row set by `arcSlots` over the whole hand's places (`placesOf(np, arc.map(...))`), never the
    drawn list's (2.6 item 1); on the Phone board it is a row under `kb-hand-bar`. With no group drawn the strip is not
    drawn (until Task 3 adds Find on the desktop).
  - With filtering on and no card drawn: in the `ul`'s place a `Pane` (as `kb-hand-empty` is drawn) saying
    `No card in your hand matches.` and a `GlassButton` `Show every card` that sets `NO_HAND_FILTER` and focuses the
    first card's button. The existing empty hand ("No postcards in your hand...") is unchanged and is what shows when
    the hand holds nothing.
  - On a change of the filter on the Phone board, the row brings its first drawn card to the middle (`center`), at once
    under `instant`.
  - Keys on the Main board (`onKeys`, and a handler on the strip): Tab from the last card goes to the strip's first
    button, Shift+Tab from the first card to the strip's last button; Tab from the strip's last button goes to the
    first card, Shift+Tab from the strip's first button to the last card. With no strip drawn the cards wrap as today.
    The phone's Tab stays the dialog's (`Hud.tsx`'s `trapTab` already takes every button in the drawer).
  - The header comment says what the strip is and cites the design.
- `engine/ui/frame/frame.css`: the strip's place on each layout (`kb-hand-finder`), a glass pane at the browser
  finder's scale.
- The builder's own tests, in `engine/ui/cards/Hand.test.tsx`: its test "Tab from the last wraps to the first" changes
  to the new order where a strip is drawn and stays as it is for a hand of one type and one flavor.

Boundary: engine/ui/cards/Hand.tsx, engine/ui/test-world.tsx, engine/ui/cards/faces.ts, engine/ui/cards/arc.ts

Spec:

`Hand`'s props are unchanged. Rendered alone (open), with `held`, `faces`, `vendingHref` and `onClose`:

| Given | Then |
| --- | --- |
| A hand holding Moves and Reversals, Sweet and Salty | A group named `Filter your hand` holds a group `Type` with toggle buttons named by the faces' `kind` (the faces `Hand` is given) and a group `Flavor` with `Sweet`, `Salty`, each `aria-pressed="false"`, in canonical order. |
| A hand whose cards all share one play | No `Type` group. |
| A hand whose cards all share one play and one flavor | On the Phone board no `Filter your hand` group. |
| `Salty` pressed | It is `aria-pressed="true"`; only Salty cards are drawn as `li.kb-hand-card`; a status says `{n} of {m} shown`, `n` the cards drawn and `m` the kinds held (`2 of 5 shown` for two Salty kinds among five). |
| `Salty` and then `Cast` pressed | Only Salty cards played by casting are drawn. |
| `Sweet` and `Salty` pressed | The cards of either flavor are drawn. |
| A chip pressed again | It is unpressed, and the hand is drawn as before. |
| A filter on, with the armed card outside it | The armed card is still drawn. |
| A filter on, with a sealed pack | No pack's button is drawn, and the status ends ` · 1 sealed pack hidden`. |
| Chips that draw no card (`Sweet` and a type no Sweet card held has) | `No card in your hand matches.` and a button `Show every card`; pressing it unpresses every chip and draws every card. |
| Nothing pressed | No status saying `shown`. |
| `held` changes so that no Sweet card is held, with `Sweet` pressed | The Flavor group has no Sweet chip, and every card held is drawn. |
| `open` becomes false and true again, with `Salty` pressed | `Salty` is still pressed. |
| Main board: focus on the last card, Tab | The focus is on the strip's first button. |
| Main board: focus on the strip's last button, Tab | The focus is on the first card's button. |
| Phone board, `Salty` pressed | The first Salty card is the row's middle (`data-kb-middle`). |

Acceptance: engine/ui/cards/hand-chips.acceptance.test.tsx

## Task 3. Typing to find a card, and Find, on the desktop

Model: sonnet
PR: 3

**Files:**

- `engine/ui/cards/Hand.tsx`:
  - The strip on the Main board ends with a `GlassButton` `size="s"` named `Find a card` (a magnifier icon,
    `aria-hidden`), drawn whenever the hand holds a card, so the strip stands on the desktop even with no chip group.
  - A search box, `<input type="search" aria-label="Find a card in your hand">` in the strip, drawn while `searching`
    (state). Its value is `filter.q`; each change writes it.
  - A keydown on the drawer's cards, chips or Find (not the box): a key with `e.key.length === 1`, not `' '`, no Ctrl,
    Meta or Alt, not composing, sets `searching`, writes `filter.q` to that character, focuses the box and prevents the
    key's default. Find sets `searching` with the text as it is and focuses the box. Main board only.
  - In the box: Escape (prevented, so `Hud.tsx`'s board Escape skips it, which it does for a prevented key) clears
    `q`, closes the box and focuses the first drawn card; Down, or Enter, focuses `firstNamed(drawn, q)`'s card, else
    the first drawn card; Enter with exactly one card drawn calls `onPick` with its face (where `onPick` is given)
    instead. Left and Right are the box's. A blur from the box with `q` blank closes it.
  - `q` clears and the box closes when `open` becomes false. The chips do not.
  - The box and Find stand inside the `Filter your hand` group, at its end, the box before Find, so Task 2's Tab order
    takes them as the strip's last controls with no change to it.
  - The header comment says what typing does and cites the design.
- `engine/ui/frame/frame.css`: the box floats in the strip.
- The builder's own tests, in `engine/ui/cards/Hand.test.tsx`.

Boundary: engine/ui/cards/Hand.tsx, engine/ui/test-world.tsx, engine/ui/cards/faces.ts, engine/ui/cards/arc.ts

Spec:

On the Main board, the hand rendered alone (open), with `onPick` a spy:

| Given | Then |
| --- | --- |
| Focus on a card, the key `w` typed | A search box named `Find a card in your hand` holds `w` and has the focus; only cards matching `w` are drawn. |
| Then `hoops` typed | The box holds `whoops`; the cards drawn are those whose name or words hold `whoops`, in the hand's order. |
| Focus on a card, Space | No search box; the card is pressed (`onPick` called with its face). |
| Focus on a card, Ctrl+F or Meta+K | No search box. |
| Text typed, Escape | No search box; every card is drawn; the focus is on the first card's button; the event's default was prevented. |
| Text typed matching two cards, the second by name and the first only by its words, Down | The focus is on the second card's button (the name match). |
| Text typed matching exactly one card, Enter | `onPick` is called once with its face. |
| Text typed matching two cards, Enter | `onPick` is not called; the focus is on the name match's button. |
| `Find a card` pressed | A search box with the focus, empty; every card is drawn. |
| Text typed, then `open` becomes false and true | No search box; every card is drawn. |
| A chip pressed and text typed, then `open` becomes false and true | No search box; the chip is still pressed and the cards it leaves are drawn. |
| The Phone board, focus on a card, `w` typed | No search box and no `Find a card` button. |
| Text that matches nothing | `No card in your hand matches.`; `Show every card` clears the text, closes the box, and draws every card. |

Acceptance: engine/ui/cards/hand-search.acceptance.test.tsx

## Task 4. The stories

Model: inline
PR: 4

**Files:**

- `engine/ui/frame/HandArc.stories.tsx`: a story `BigHand`: the hand open holding twenty or more kinds across every play
  and flavor the test instance has, enough for the arc's back rows; and `BigHandSearching`, its play function typing
  `wh` into the open hand.
- `engine/ui/cards/Hand.board.stories.tsx`: the phone sheet holding the same hand, with `Salty` pressed in a play
  function.

Acceptance: by eye: on the desktop stories, the strip floats above the arc's top row without covering a card's name,
stays put as chips re-lay the arc, and the typed box floats in it legibly in light and dark; on the phone story, the chip
row sits under the sheet's heading and the narrowed row centers its first card.

## Review focus

- Tab order on the Main board: the new wrap through the strip must not break the HUD's own focus on opening (`Hud.tsx`
  focuses the armed card, else the first card) or leave a way for Tab to escape the drawer.
- A keystroke while the hand is open must reach the box only when the focus is in the drawer; a key typed in a compose
  field, the address field or any other input on the page never opens it.
- Escape's order: the box's Escape must win over `Hud.tsx`'s (armed card put back, then the hand closed), and a
  composing IME's Escape belongs to the IME.
- The phone row's measuring (`measure`, `centers`) runs again when the drawn cards change while the sheet is open, so a
  filtered row never poses against the old hand's centers.
- `filterHand` returns the same array when nothing narrows, so the arc's memoized work is not redone for every render of
  an unfiltered hand.
