Record, written 2026-12-17.

# The card info screen: a table of what every card shares, and EFFECT for what only this card does: plan

Carries out `docs/plans/2026-12-17-card-info-design.md`. One PR from `main`, built after the build of
`docs/plans/2026-12-17-card-browser-plan.md` has merged (the owner's order, 2026-12-17): that plan makes the card
dialog one component, `CardInfo` (`engine/ui/cards/CardInfo.tsx`), for the Vending Machine and the Cards page, and this
plan puts its table and EFFECT in that dialog. Its acceptance pack is
`docs/plans/2026-12-17-card-info-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-card-info-acceptance`). The approved copy is the
`COPY` list in the pack's Task 2 test (`instances/divided-world/ui/cards.card-info.acceptance.test.tsx`): the owner's, exported from the review page, and
never edited by the build. A string in it that the build finds wrong is an amendment, which the PR lists and the owner
merges.

The engine's tests take `engine/ui/test-world.tsx` (`testInstance`, its settings and stand-in cards) for an instance, as
every engine acceptance test may.

Every task goes test first: the builder's own failing test, its red run, then the code. Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** Screens and copy only: no migration, no setting changes shape. One release.

**The layers.** Tasks 1, 3, 4 and 5 are engine (`engine/ui/cards/`, `engine/ui/tips/problems.ts`,
`engine/ui/cards/CardInfo.tsx`, `engine/ui/cards/finder.ts`, `engine/ui/guide/CardBrowser.tsx`) and name no card. Task 2 is Divided World's copy (`instances/divided-world/ui/cards/`), carried
to the engine by `CardUi`. Task 6 is a spec.

**The masks.** Every row and string is a public fact about a card, the same for every reader. Nothing here reads who
owns, reacted to or played anything.

**Ways out, scale.** No state is added. The work is a fixed amount per card drawn.

**Order.** `describe` stays on `CardUi`, unused by the end of Task 4, until Task 5 removes it from the type and every
card. Task 2 lays the copy before Task 3's checks hold every card to it, so the build is green after each task.

## Task 1. `cardFacts` and `factsWords`, and the words a card gives its own rows

Model: sonnet

**Files:** `engine/ui/cards/facts.ts` (new), `engine/ui/cards/types.ts` (`CardUi`: `effect`, `landsOn`, `lasts`, `max`,
`extra`, `setNote`, all optional in this task), `engine/ui/cards/facts.test.ts` (new, the builder's).

`cardFacts` reads the rules through `playOf`, `reachesOf`, `instant` and `faceUpOnly` (`engine/rules/cards.ts`), the
rarity and alignment words through `rarityName`, `gemOf` and `alignmentTag`, and the type through `playWord`
(`engine/ui/cards/faces.ts`). It names no card. While `effect` is optional, a card with none is a mistake `cardFacts`
throws on, naming the card's key.

Builder's tests, each driven red first: every row of the table below on a stand-in card; a card's own words winning on
each row it can word; `factsWords` on a card with and without an explanation.

Boundary: engine/ui/cards/facts.ts, engine/ui/cards/types.ts, engine/ui/cards/faces.ts, engine/rules/cards.ts, engine/rules/types.ts

Spec:

```ts
// engine/ui/cards/facts.ts
export type FactKey = 'rarity' | 'alignment' | 'type' | 'landsOn' | 'lasts' | 'max' | 'faceDown' | 'extra';
export interface Fact {
  readonly key: FactKey;
  /** Sentence case; the screen draws it in capitals. */
  readonly label: string;
  readonly value: string;
  /** The rarity row only: the gem's glyph (`gemOf`). */
  readonly gem?: string;
  /** The face-down row only, where its value is 'Can set' or 'Set only'. */
  readonly explain?: string;
}
export interface CardFacts { readonly rows: readonly Fact[]; readonly effect: string }
export const FACT_LABELS: Readonly<Record<FactKey, string>>;
export function cardFacts(rules: CardRules, ui: CardUi, settings: Settings, kinds?: CardKinds): CardFacts;
export function factsWords(facts: CardFacts): string;

// engine/ui/cards/types.ts, CardUi gains (optional in this task):
readonly effect?: (settings: Settings) => string;
readonly landsOn?: string;
readonly lasts?: (settings: Settings) => string;
readonly max?: string;
readonly extra?: (settings: Settings) => string;
/** A sentence the face-down explanation adds for a Move that waits for words when set. */
readonly setNote?: string;
```

`FACT_LABELS`: rarity `Rarity`, alignment `Flavor`, type `Type`, landsOn `Lands on`, lasts `Lasts`, max `Max`,
faceDown `Face down`, extra `Extra Aura to play`. `rows` holds all eight, in that order, every time.

Each row's value, where the card gives no words of its own for it (`ui.landsOn`, `ui.lasts(settings)`, `ui.max`,
`ui.extra(settings)`, which always win):

| Row | Value |
| --- | --- |
| rarity | `rarityName(rules.rarity)` ("Uncommon"); `gem` is `gemOf(rules.rarity)` |
| alignment | `alignmentTag(rules.alignment)` ("Salty") |
| type | `playWord(playOf(rules), kinds)`: "Move" for a cast with Divided World's kinds, "Cast" with none |
| landsOn, a set card | `Your own post` |
| landsOn, a use card | by its first reach: post `Your own post`, character `Your own character`, thread `A thread your character started` |
| landsOn, a cast with one reach | post `Any post`, character `A character, from any of its posts`, thread `A thread, from its title`, board `A board` |
| landsOn, a cast with several | each reach as `a post`, `a character`, `a thread`, `a board`, joined with ` or `, first letter capitalized: `A post or a character` |
| lasts, a set card | `Until it springs, or <setLasts> (then back to your hand)`, `<setLasts>` as a lowercase span: `7 days` |
| lasts, an instant card (`instant(rules)`) | `Instant` |
| lasts, a card with `rules.lasts` | the span, capitalized: `A week` (7 days or 1 week), `A day`, `An hour`, `3 days`, `2 weeks` |
| lasts, any other card | none: `cardFacts` throws an Error that names the card's key |
| max, an instant card | `—` (U+2014) |
| max, any other | `<stack> per <noun>`, stack `rules.stack ?? 1`; noun `post` for a set card, else each reach's noun (`post`, `character`, `thread`, `board`) joined with ` or ` |
| faceDown | `Set only` for a set card; `No` for a use card or `faceUpOnly(rules)`; else `Can set` |
| extra | `None` |

The lowercase span, for a count of 1: `a day`, `a week`, `an hour`; 7 days is `7 days` here (the sentence reads "within
7 days"). The capitalized span turns 7 days into `A week`.

`explain` on the face-down row:

- `Can set`: `Set it face down on your own post instead. It springs on the next quote of that post and lands on <where>
  at no extra cost, using up the card.`, then ` <setNote>` where the card gives one, then ` If nobody quotes it within
  <setLasts>, it comes back to your hand.` `<where>`: `the quoting post` if the card reaches a post; else `the quoting
  post's character` if it reaches a character; else `the quoting post's thread`. `<setLasts>` is the lowercase span.
- `Set only`: `Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.`
- `No`: no `explain`.

`effect` is `ui.effect(settings)`.

`factsWords(facts)`: each row as `<label>: <value>.`, with ` <explain>` after it where the row has one, then
`Effect: <effect>`, all joined with single spaces. A value that already ends in `.`, `!` or `?` takes no second period.
Example: `Rarity: Common. Flavor: Salty. Type: Move. Lands on: Any post. Lasts: No limit. Max: 1 per post. Face down:
Can set. Set it face down … it comes back to your hand. Extra Aura to play: None. Effect: Folds the post under a bar. …`

Acceptance: `engine/ui/cards/facts.acceptance.test.ts`

## Task 2. Divided World's 57 cards in the new words

Model: sonnet

**Files:** every `instances/divided-world/ui/cards/<key>/ui.ts` (`effect`, `summary`, `art.tagline`, and the own-row
words below), `instances/divided-world/ui/cards/words.ts` (`setMoveWords` removed once unused; `FIRST_REACTORS` takes
the standard sentence; new helpers as numbers need them), each card's `ui.test.tsx` that pins the old words, and the
caption-levels amendment below.

The copy is the `COPY` list in `instances/divided-world/ui/cards.card-info.acceptance.test.tsx`, as the pack lays it. For each card, under Divided World's default settings:
`effect(settings)`, `summary` and `art.tagline` equal its `effect`, `summary` and `tagline`, and `cardFacts`'s rows equal
its `rows` and its face-down `explain` its `faceDownNote` (`null` where the row is `No`). Every number in a string is read
from the card's rules or the settings through `words.ts` (`spanWords`, `earnWords`, `orbs`, `shareWords` and their
kind), as today's `describe` reads them; none is typed. `describe` stays on each card in this task, unchanged.

The 25 cards that word their own rows (every other row is computed, Task 1):

| Card | Own words |
| --- | --- |
| adflock, below-the-fold, feelin-fab, heads-will-roll, line-cutter, overreaction, steel-chair, stick-around, this | `lasts` |
| autocorrect, console-slog, whoops, you-were-saying, its-curtains, laugh-track, present-for-you | `lasts`, `extra` |
| graffiti, hot-box, tune-it-out | `lasts` |
| cheap-shot | `lasts` |
| jimmy-wails | `lasts`, `max` |
| mooch | `max` |
| off-day | `lasts`, `max` |
| take-the-fall | `landsOn`, `lasts` |
| ultra-happy-heart | `landsOn` |

`setNote`: autocorrect and this (`A set one waits for a quote whose own words hold its phrase.`), laugh-track (`A set
one waits for a quote that says its first phrase.`).

**The caption-levels amendment.** `instances/divided-world/ui/sounds.caption-levels.acceptance.test.ts:53` asserts
Laugh Track's `describe` holds the old caption sentence. Its EFFECT now says `Captions show every sound unless a reader
turns them off.` Write `docs/plans/2026-12-11-caption-levels-acceptance/amendments/<NN>-sounds.caption-levels.acceptance.test.ts`
(the next number), asserting `effect` holds the new sentence, with its README line. The PR lists it and waits on the
owner (CLAUDE.md, "Built means the plan's tests pass").

Boundary: instances/divided-world/index.ts, instances/divided-world/ui/index.ts, instances/divided-world/ui/cards.ts, engine/ui/cards/facts.ts

Spec:

The copy, which the test holds as data (it is the owner's, exported from the review page; this spec does not repeat
it), one entry per card:

```ts
{ key: string, name: string,
  rows: { rarity, alignment, type, landsOn, lasts, max, faceDown, extra: string },
  faceDownNote: string | null, effect: string, summary: string, tagline: string }
```

For every card of `instance.cards` (Divided World's, `instances/divided-world/index.ts`), with its `CardUi` from
`cardsUi` and kinds from `instanceUi.copy.cardKinds`, under `instance.settings`:

- the copy has exactly one entry with its key, and names no other key;
- `cardFacts(rules, ui, settings, kinds).rows` map to the entry's `rows` by key, value for value;
- the face-down row's `explain` is the entry's `faceDownNote`, and is absent where `faceDownNote` is `null`;
- `cardFacts(...).effect` is the entry's `effect`;
- `ui.summary` (called with `settings` where it is a function) is the entry's `summary`;
- `ui.art.tagline` is the entry's `tagline`.

Acceptance: `instances/divided-world/ui/cards.card-info.acceptance.test.tsx`

## Task 3. The face line: required, measured, and sized to fit

Model: sonnet

**Files:** `engine/ui/cards/types.ts` (`summary` required, `string | ((settings: Settings) => string)`; its doc
comment says what section 1.3 of the design says: the card standing alone, numbers included, at most 120 characters),
`engine/ui/cards/faces.ts` (`FACE_LINE_MOST`, `FACE_LINE_ROOMY`, `faceLineOf`; `faceOf` resolves `summary` under its
settings), `engine/ui/cards/Postcard.tsx` (`data-kb-line="long"` on a sheet whose face line is over
`FACE_LINE_ROOMY`), `engine/ui/cards/postcard.css` (that sheet's line at `font-size: 5cqw; line-height: 1.28`, and the
comment above the sheet's rule rewritten), `engine/ui/cards/plays.ts` (`defaultView`), `engine/ui/tips/problems.ts`
(`instanceUiProblems`) and their tests.

The face line's length is counted in code points (`[...s].length`), so an emoji is one.

Builder's tests, each driven red first: the four new problems, each planted on a stand-in card in
`engine/ui/tips/problems.test.ts`; the sheet's attribute at 85 and 86 characters; the stylesheet's rule for the
attribute; `defaultView` with a function `summary` and no settings.

Boundary: engine/ui/cards/faces.ts, engine/ui/cards/Postcard.tsx, engine/ui/cards/plays.ts, engine/ui/tips/problems.ts, engine/ui/cards/types.ts, engine/rules/cards.ts, engine/rules/types.ts

Spec:

```ts
// engine/ui/cards/faces.ts
export const FACE_LINE_MOST = 120;
export const FACE_LINE_ROOMY = 85;
/** The face line under `settings`: `summary` called where it is a function. */
export function faceLineOf(ui: Pick<CardUi, 'summary'>, settings: Settings): string;
```

`Postcard` at `size="sheet"`: the root element has `data-kb-line="long"` when `[...face.summary].length >
FACE_LINE_ROOMY`, and no `data-kb-line` attribute otherwise. At any other size it never has one.

`defaultView(rules, ui, settings?, ...)`: `state` is `ui.status` (as today), else the face line (a string `summary`, or
a function `summary` called with `settings`; a function with no `settings` is skipped), else `rules.name`. It never
reads `describe`.

`instanceUiProblems(ui, instance)` adds, for each card of `ui.cards` (its rules from `instance.cards` by key, settings
`instance.settings`), each as its own string that holds the card's key:

| The card | A problem that holds |
| --- | --- |
| its face line is empty | `face line` |
| its face line is over `FACE_LINE_MOST` code points | `face line` and its length |
| its `effect`, where it has one, is empty under the settings | `effect` |
| its rules have no `lasts`, it is not a set card, not `instant`, and it gives no `lasts` words | `lasts` |
| its play on a very long post costs more than 0 (as `faceOf`'s `extra` reads it) and it gives no `extra` words | `extra` |

A card with a face line of exactly 120 code points, a set card with no `lasts`, an instant card with no `lasts`, and a
card with `rules.lasts` and no own `lasts` words raise none of these.

Acceptance: `engine/ui/cards/face-line.acceptance.test.tsx`

## Task 4. A card's face carries its facts, and the hand reads it

Model: sonnet

**Files:** `engine/ui/cards/faces.ts` (`CardFace`: `facts` and `says` in place of `describe`; `faceOf`; the plain faces),
`engine/ui/cards/Hand.tsx` (the visually hidden description reads `face.says`), `engine/ui/cards/Hand.board.stories.tsx`
(the same), `engine/ui/cards/finder.ts` (the search reads a card's EFFECT, `face.facts?.effect`, where it read
`describe`; the card-browser plan's finder section otherwise unchanged), every other reader of `face.describe` the
typecheck finds, and their tests.

**The finder's amendment.** The card-browser plan's laid `engine/ui/cards/finder.acceptance.test.ts` builds faces with
a `describe` and searches it. Write `docs/plans/2026-12-17-card-browser-acceptance/amendments/<NN>-finder.acceptance.test.ts`
(the next number): its faces carry `says` and, where a case searched `describe`, `facts` whose `effect` holds the same
words, and the case that names `describe` as a searched field names the effect. Nothing else in it changes. Its README
line, and the PR lists it and waits on the owner (CLAUDE.md, "Built means the plan's tests pass").

Boundary: engine/ui/cards/faces.ts, engine/ui/cards/facts.ts, engine/ui/cards/types.ts, engine/rules/cards.ts, engine/rules/types.ts

Spec:

```ts
// engine/ui/cards/faces.ts, CardFace gains, and loses `describe`:
/** The card's info screen: undefined on a face with no card of its own (`unknownFace`, a withdrawn card). */
readonly facts?: CardFacts;
/** What a screen reader is told about the card: `factsWords(facts)`, or a plain face's words. */
readonly says: string;
```

- `faceOf(rules, ui, settings, kinds)`, for a card with a `CardUi`: `facts` deep-equals `cardFacts(rules, ui, settings,
  kinds)`, `says` is `factsWords(facts)`, and `summary` is the face line under `settings`.
- `unknownFace(key, back)`: no `facts`; `says` is `A card this machine no longer has`.
- A withdrawn card's face: no `facts`; `says` is its refund line, as `describe` held it.
- No `CardFace` has a `describe` key.

Acceptance: `engine/ui/cards/faces.card-info.acceptance.test.ts`

## Task 5. The facts table in the card dialog, and `describe` gone

Model: sonnet

**Files:** `engine/ui/cards/FactsTable.tsx` (new), `engine/ui/cards/facts-table.css` (new, the glass's tokens only),
`engine/ui/cards/CardInfo.tsx` (the card-browser plan's dialog: the card's words, `face.describe`, give way to
`FactsTable` with `face.facts`, under the price line, at heading level 3 under the dialog's title; so the Vending
Machine and the Cards page both show it), `engine/ui/guide/CardBrowser.tsx` (the finder's `Kind` group is named
`Type`, the word the table and the Strategy Guide use; the query's key stays `kind`), `engine/ui/cards/types.ts`
(`describe` removed; `effect` required), every card's `ui.ts` (`describe` removed), `engine/ui/cards/plays.ts` and
`faces.ts` (any `describe` left), and their tests.

**The Cards page's amendment.** The card-browser plan's laid `engine/ui/guide/card-browser.acceptance.test.tsx` gives
its stand-in cards a `describe`, finds the dialog's words by it, and names the group `Kind`. Write
`docs/plans/2026-12-17-card-browser-acceptance/amendments/<NN>-card-browser.acceptance.test.tsx`: its cards carry an
`effect` with the words their `describe` held, and no `describe`; the dialog is found holding that effect; the group is
`Type`. Nothing else in it changes. Its README line, and the PR lists it and waits on the owner.

The screen is the glass (`docs/plans/2026-10-29-two-worlds-design.md`), in its tokens: a ruled table, labels in the
glass's small capitals, the value in body text, the gem beside the rarity word, the "(?)" a small round glass control
with a visible focus ring and a 44px target, the explanation a line under the row, then `Effect` as a heading and its
text. It reads at the dialog's phone width with no sideways scroll: below 600px each row stacks its label over its
value.

Builder's tests, each driven red first: the component's structure below; the dialog draws it for a card and not for a
pack.

Boundary: engine/ui/cards/FactsTable.tsx, engine/ui/cards/facts.ts, engine/ui/cards/types.ts

Spec:

```tsx
// engine/ui/cards/FactsTable.tsx
export function FactsTable(props: { readonly facts: CardFacts; readonly headingLevel?: 2 | 3 | 4 }): JSX.Element;
```

- A `table` with one row for each of `facts.rows`, in order. Each row has a row header (`th` with `scope="row"`) whose
  text is the row's `label`, and a cell whose text holds the row's `value`.
- The rarity row's cell holds the gem in an element with `aria-hidden="true"`, so the cell's accessible text is the
  value alone.
- The face-down row, when it has an `explain`, holds in its cell, after the value (so the row header's name stays its
  label), a `button` (`type="button"`) whose accessible name is
  `What face down means for this card`, with `aria-expanded="false"` at first. While it is false the `explain` text is
  not in the document's accessible tree; a press sets it to `true` and shows the `explain` text, and a second press
  sets it back and hides it. Enter and Space press it, as for any button. A face-down row with no `explain` has no
  button.
- After the table, a heading at `headingLevel` (default 3) whose text is `Effect`, then the `effect` text.
- No other button.

Acceptance: `engine/ui/cards/FactsTable.acceptance.test.tsx`; and by eye: the owner opens a card in the Vending Machine and
on the Cards page, on a phone and a desktop: the table reads in the glass, the (?) opens and closes its line, and the large card's face line
fits whole, a long one at the smaller size.

## Task 6. The card words in the copy spec

Model: inline

**Files:** `specs/player-copy.md` (a "Card words" section).

What design section 2 says: the rule for EFFECT (what stays and what goes, and that a sentence may leave a fact out
but never become false), the three texts a card has and what each is for (section 1.3), the 120-character face line, and
the standard wordings, each with its example. The PR quotes the section for the owner.

Acceptance: by eye: the owner reads the section in the PR.

## Review focus

- A number in a card's EFFECT, face line or own row words that is typed rather than read from its rules or settings:
  it agrees with the copy today and drifts the first time an instance's settings change.
- A card whose Lasts words claim an end the card does not have ("No limit" on a card the author can clear), which the
  checks cannot see: the copy is the owner's word, and the reviewer reads the card's rules beside it.
- `cardFacts`'s Can set explanation on a Move that reaches only a character or a thread (Glitter Bomb, Off Day, Feelin'
  Glam, Main Event): the landing it names is the one the spring takes.
- The face line's size step at 85 code points on a card whose line wraps to a fifth line in a narrow font: the sheet
  at 5cqw holds five lines, and nothing measures it.
- What a screen reader hears in the hand: one passage per card, read on focus, long for a card with an explanation;
  the reviewer listens once with a screen reader or reads the accessible description in the test.
