Record, written 2026-12-11.

# The Lens: Who opens when it fits, and each card says what it does: plan

Carries out `docs/plans/2026-12-11-lens-fit-and-about-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-11-lens-fit-and-about-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-lens-fit-and-about-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code (`npx vitest run <file>`, one Playwright spec). Run `npm run typecheck` and `npm run build`
once after the last task, with the tail in the PR, and `npm run mutate` before the PR is marked ready. No deployed
database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Task 1 is Divided World's copy. Task 2 is the engine's interface (`CardUi.summary` required) and the
fixtures that build a `CardUi`. Tasks 3 and 4 are engine UI and name no card.

**Masks.** The line is fixed copy chosen by the tab's kind. A live back's line is the same for every back, and a sprung
back shows its card only after the card is public. The fold decision reads the layout of what the Lens already shows.
No response, payload or timing is added.

**Ways out.** No state is added. Who stays a disclosure the reader can press either way.

## Task 1. Summaries any reader can read

Model: haiku

Files: the `summary` of each card in the table below, in `instances/divided-world/ui/cards/<key>/ui.ts`. Change the
`summary` and nothing else. Template parts (`${...}`) stay as they are, except where the table changes the words around
them. So Very Happy's summary is a getter (`get summary()`), and stays one.

| Card | New `summary` |
|---|---|
| 4d-chess | `` `Set face down on one of its player's own posts, naming a Move up to ${fourDChess.rarity} and a reaction. If that Move lands there, those reactions pay the card's player.` `` |
| autocorrect | `'Covers a phrase everywhere it appears in a post with other words.'` |
| blind-study | `"Hides a post's reaction totals from everyone but its author and the card's player."` |
| buzzkill | `` `Played on a post or a character. Ends one chosen Gimmick there, up to ${upTo}.` `` |
| card-collector | `` `Set face down on one of its player's own posts, naming a card up to ${cardCollector.rarity}. Catches that card when it is cast there, and takes it into the card's player's hand.` `` |
| cheap-shot | `` `Used on one of its player's own characters. That character's next Move within ${spanWords(cheapShot.lasts!)} can't be turned away or caught by a card up to ${upTo}.` `` |
| class-clown | `` `Used on one of its player's own characters. For ${spanWords(classClown.lasts!)}, each 😂 and each 🙄 on that character's posts pays ${earnWords(classClown)}.` `` |
| force-field | `` `Used on one of its player's own posts. Turns away cards up to ${forceField.rarity} for ${spanWords(forceField.lasts!)}.` `` |
| front-row | `` `Used on one of its player's own characters. For ${spanWords(frontRow.lasts!)}, each vote on a card that character plays pays ${earnWords(frontRow)}.` `` |
| good-vibes | `` `Used on a thread one of its player's own characters started. For ${spanWords(goodVibes.lasts!)}, casting a Salty card there costs ${priceAdd(goodVibes)} more.` `` |
| hall-pass | `"Set face down on one of its player's own posts. Ends the next Mod Bot visit to it when the visit starts."` |
| heat-magnet | `` `Used on one of its player's own characters. For ${spanWords(heatMagnet.lasts!)}, each negative vote on that character's posts pays ${earnWords(heatMagnet)}.` `` |
| hot-box | `'Fills a post with smoke. Readers wave it away to read, and it rolls back in.'` |
| jimmy-wails | `'Puts a sob story on a donation banner under a post, so anyone can send its author Aura.'` |
| kick-me | as now, with `Used on your post.` changed to `Used on one of its player's own posts.` |
| last-word | `` `Used on one of its player's own posts. Nobody can quote it for ${spanWords(lastWord.lasts!)}.` `` |
| laugh-track | `'Cues a studio audience to laugh, cheer or boo at chosen words, wherever they appear in a post.'` |
| line-cutter | `'Posts a reply right under a post, where it stays however long the thread grows.'` |
| mooch | `` `Names one kind of reaction on a post. For ${spanWords(mooch.lasts!)}, each new vote the post draws there pays the card's player a little, and costs its author nothing.` `` |
| overreaction | `"Adds a chosen emoji to one post's reactions, scored as the card's player says."` |
| pay-it-forward | as now, with `Set face down on your post.` changed to `Set face down on one of its player's own posts.` |
| pop-steal | `"Set face down on one of its player's own posts. The first common Sweet Move played on it is caught: it does nothing, and the card goes to the hand of the card's player."` (the old line said "the card goes to your hand": the caught card, taken by the setter) |
| publicity-tour | `` `Used on one of its player's own characters. For ${spanWords(publicityTour.lasts!)}, each positive vote on that character's posts pays ${earnWords(publicityTour)}.` `` |
| required-reading | `` `Used on one of its player's own posts. For ${spanWords(requiredReading.lasts!)}, each calm positive vote on it pays ${earnWords(requiredReading)}.` `` |
| rope-break | as pop-steal, with `Salty` for `Sweet` |
| so-very-happy | `` `Set face down on one of its player's own posts. The first ${springsOn()} lands, and whoever played it is locked out of the thread for ${lockedFor()}.` `` |
| stick-around | `'Holds a reader on the post until they check a sentence, or break free.'` |
| sugar-coat | `` `Used on one of its player's own posts. Turns away Salty and Pepperoni cards for ${spanWords(sugarCoat.lasts!)}.` `` |
| sweet-heat | `` `Used on one of its player's own characters. For ${spanWords(sweetHeat.lasts!)}, each excited vote on that character's posts, positive or negative, pays ${earnWords(sweetHeat)}.` `` |
| take-the-fall | `"Cast on another character's post. The next Mod Bot filing on it lands on the casting character instead."` |
| thick-skin | `` `Used on one of its player's own characters. For ${spanWords(thickSkin.lasts!)}, what that character loses from reactions is ${halved}.` `` |
| time-machine | `` `Played on a post. For ${spanWords(timeMachine.lasts!)} it shows as it was at a chosen earlier point, and no card up to ${timeMachine.rewind!.upTo} can be played on it.` `` |
| toll | `` `Used on one of its player's own posts. For ${spanWords(toll.lasts!)}, every reaction to a Move another player casts there pays the card's player too.` `` |
| whoopee-cushion | `` `Set face down on one of its player's own posts. The first ${whoopeeCushion.rarity} cast there lands, and every reaction to it pays the card's player ${cushionShare()}.` `` |
| whoops | `'Splats a post with ink. Readers scrub it; only the author can wash it.'` |

Every other card's summary already has no "you" or "your", and stays as it is.

Boundary: instances/divided-world/ui/cards.ts

Spec:
- `cardsUi` (the instance's `CardUi` list, `instances/divided-world/ui/cards.ts`): for every entry, `summary` is a
  non-empty string with no word "you", "your", "yours" or "yourself" in any letter case (whole words: "Present for
  You" is a name and no summary holds it). The summary is read through the property, so a getter counts.
- `[holds]` every entry has a `summary` (a string, not undefined).

Acceptance: `instances/divided-world/ui/summaries.acceptance.test.tsx`; and by eye: the owner reads the table above in
review and approves each line.

## Task 2. `CardUi.summary` is required

Model: haiku

Files:
- `engine/ui/cards/types.ts`: `readonly summary?: string` becomes `readonly summary: string`. Its comment says it is
  also the Lens's line under the tab bar, and is written so that any reader can read it, with no "you" or "your".
- `engine/ui/cards/faces.ts:141`: `summary: ui?.summary ?? describe`. Keep the `?? describe` for `ui` undefined (a key
  with no UI entry); nothing else changes.
- `engine/ui/cards/plays.ts`, `defaultView`: its state stays `status ?? summary ?? first sentence ?? name`. The first
  sentence now serves only a call with no `ui`, so update its comment to say so. Its behavior doesn't change.
- Every test, story and fixture that builds a `CardUi` without a `summary` (about 36 files: find them with
  `npm run typecheck` after the type change) gains `summary: 'x'` or a line that fits the test's card. A test that
  asserts the first-sentence fallback for a `ui` that lacks a summary moves to a `ui` of `undefined`.

No acceptance test: the type check is the test. `npm run typecheck` is red after the type change and green after the
fixtures.

Acceptance: by eye: the owner reads `npm run typecheck`'s passing output in the PR, run after the type change and the
fixtures.

## Task 3. The card's line under the tab bar

Model: sonnet

Files:
- `engine/ui/cards/lens-words.ts`: add `LENS_BACK_ABOUT` and `lensAbout` (Spec).
- `engine/ui/cards/Lens.tsx`, `Lens`: on a card's tab (not `onVisit`, not `onForm`, not while `gridOn`), the body's
  first content after `.kb-lens-fade-top` is `<p className="kb-lens-about">{about}</p>`, where
  `about = lensAbout(ui.cards, card, here.plays)`. Nothing is drawn when it is null. Update the module comment's list
  of rows: the line, then State, Act and Who.
- `engine/ui/cards/lens.css`: `.kb-lens-about` takes `color: var(--kb-glass-text-2)`, the body's size and weight, and
  `margin: var(--kb-glass-space-xs) 0 0`.

Boundary: engine/ui/cards/lens-words.ts, engine/ui/cards/Lens.tsx, engine/ui/cards/Marks.tsx, engine/ui/cards/plays.ts, engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:
- `export const LENS_BACK_ABOUT = 'A card set face down. It shows itself if something on this post springs it.'`
  (`lens-words.ts`).
- `export function lensAbout(cards: readonly Pick<CardUi, 'key' | 'summary'>[], kind: string, plays: readonly CardPlay[]): string | null`
  (`lens-words.ts`):

  | `kind` | `plays` | Returns |
  |---|---|---|
  | a card key with an entry in `cards` | any | that entry's `summary` |
  | a card key with no entry in `cards` | any | `null` |
  | `CARD_BACK` (`'kb:card-back'`, a live kind of backs) | any | `LENS_BACK_ABOUT` |
  | a sprung back's kind (`'kb:card-back:<spring>'`) whose play has `revealed.card` = K, K with an entry | the post's plays | K's `summary` |
  | a sprung back's kind with no revealed play among `plays` (taken back) | the post's plays | `LENS_BACK_ABOUT` |
  | a sprung back's kind whose revealed K has no entry | the post's plays | `null` |
  | `VISIT_KIND` (`'visit'`), `REPORT_KIND` (`'report'`), `APPEAL_KIND` (`'appeal'`), none of them a card | any | `null` |

  It never returns the summary of a card that a live back hides.
- In the Lens (opened from a post's mark in a thread drawn with `test-world.tsx`): on a card's tab, the tabpanel's first
  paragraph is the card's summary, and it comes before the State line in document order. Moving to another tab
  (arrow keys or a press) shows that tab's summary in its place. On a live back's tab, it is `LENS_BACK_ABOUT` and the
  hidden card's summary is nowhere in the Lens. While the All grid shows, and on the visit's tab, no `.kb-lens-about`
  is drawn.
- `[holds]` the State line still shows the card's status (the line is added, nothing replaced).
- A sprung back's tab in the Lens shows the summary of the card it became. The line comes back on a card's tab when the
  All grid closes. A card with no `CardUi` entry is not tested in the Lens, only through `lensAbout`.

Acceptance: `engine/ui/cards/lens-about.acceptance.test.tsx`; and by eye: in the Lens board stories (the engine's Marks
board and Whoops!'s Lens board) the owner checks
the line under the tab bar on a card, on a live back and on a sprung back, docked and as a sheet.

## Task 4. Who opens when it fits

Model: sonnet

Files:
- `engine/ui/cards/Lens.tsx`, `Lens`: `const [unfolded, setUnfolded] = useState(false)` becomes a per-kind record,
  `useState<Readonly<Record<string, boolean>>>({})`. For the open card tab, `unfolded = folds[card] ?? true`. A
  `useLayoutEffect` keyed on `card` (and run only on a card's tab, with the grid closed) sees `folds[card] === undefined`,
  reads `body.current`, and sets `folds[card] = !(body.scrollHeight > body.clientHeight)`. `onToggle` flips
  `folds[card]`. The effect lives in `Lens`, the parent of `Float`, so it runs after `Float` has placed itself and set
  the box's `max-height`. Update the comment on `Who` ("Whether Who is unfolded is the Lens's…") and the module
  comment's "folded until opened" to say what is now true.
- Existing tests, stories and e2e specs that press Who to open it (`whoButton()` in `lens.test.tsx` and the files
  `grep -rln "plays\? · " engine instances e2e` lists): in jsdom the body never scrolls (both heights are 0), so Who
  now opens unfolded there. Each such test drops the press that opened it, or stubs the body's heights where it is
  about folding. An e2e spec that opened it in a real browser keeps whatever its layout gives: assert the state rather
  than pressing blind.

Boundary: engine/ui/cards/Lens.tsx, engine/ui/cards/Marks.tsx, engine/ui/cards/plays.ts, engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

The body is the Lens's `role="tabpanel"` element. "Scrolls" means its `scrollHeight` is greater than its
`clientHeight` when measured, which a jsdom test sets with `Object.defineProperty` on the element or on
`HTMLElement.prototype`.

- A card tab first shown in a Lens whose body, drawn with Who unfolded, does not scroll: Who's button has
  `aria-expanded="true"` and the play rows are present, with no press.
- A card tab first shown whose body scrolls with Who unfolded: Who's button has `aria-expanded="false"` and no play row
  is drawn.
- The decision is made once per tab per Lens. After a tab has been decided, a change of the body's heights followed by
  a redraw (a play added to the post through the fake, a re-render) neither folds nor unfolds it.
- Per tab. Tab A decided unfolded, tab B decided folded. Moving A → B → A shows A unfolded, B folded, A unfolded. The
  reader presses B's Who to unfold it, moves to A and back, and B is still unfolded. Pressing A's Who folds A only.
- A new Lens decides again. Close the Lens (Esc), make the body scroll, and open the same mark: Who is folded.
- Ended rows (`button.kb-lens-compact`) start folded (`aria-expanded="false"`) whether or not Who opened by itself.
- `[holds]` pressing Who's button flips its `aria-expanded`.
- A tab is decided by the heights in force when it is first shown. The redraw in the once-per-tab case is a live play
  arriving on the post through the fake. "Unfolded" means Who's play rows (`[data-kb-play]`) are drawn in the
  tabpanel, and "folded" means none is.

Acceptance: `engine/ui/cards/lens-fit.acceptance.test.tsx`; and by eye: in the Lens board stories the owner opens a
post with two plays (Who open) and one with many (Who folded), docked and as a sheet, and checks nothing jumps after
the first paint.

## Review focus

- The measure is taken in `Lens`'s layout effect, after `Float` places the box. If `Float` places again later in the
  same frame (a `ResizeObserver` firing after the box grows) and changes `max-height`, the first measure could be
  stale. Check on a phone sheet whose height depends on its content.
- Images in Who's rows (avatars) without a fixed size could make the body grow after the measure, and the body then
  scrolls with Who open. That is accepted (decided once), but check that faces have fixed sizes so it doesn't happen
  in practice.
- A Lens on a post with very many plays draws every row once, for the measure, before it folds. Check that this first
  draw doesn't fetch anything (older pages, moments) that a folded Who would not.
- The copy pass changes what the hand's sheet says too (`Hand.tsx`, `Postcard.tsx`). Check that each line still reads
  well there.
