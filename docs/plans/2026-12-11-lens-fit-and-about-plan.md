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

## Task 4. Who opens while a play is live

Model: sonnet

*Amended 2026-12-12 on the owner's answer on #1591 (design section 1): Who's default is no longer measured. The task
as first written measured the body once per tab; see the design for why it was dropped.*

Files:
- `engine/ui/cards/Lens.tsx`, `Lens`: the per-kind record `useState<Readonly<Record<string, boolean>>>({})` stays, and
  `onToggle` flips `folds[card]`. The `useLayoutEffect` that measured the body goes. A card tab's default is set once,
  when the tab is first shown in this Lens: unfolded if any of the kind's plays is up now, by the same test `Who` uses
  to draw its "Up now" rows (`inForce(p, now, keeping)`, or held by the box's moment, `then`), folded otherwise. Record
  it in `folds` so a later arrival or end does not change it. Update the comments on `Who` and in the module comment.
- Existing tests that stub the body's heights to drive the measure drop the stub; a test about folding makes its plays
  ended instead. The e2e specs and boards already assert Who's state rather than press it, and stay.

Boundary: engine/ui/cards/Lens.tsx, engine/ui/cards/Marks.tsx, engine/ui/cards/plays.ts, engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

"Up now" is what Who draws under its Up now heading: a play in force at the page's clock, or one a moment's box holds.
"Ended" is every other play of the kind. "Unfolded" means Who's button has `aria-expanded="true"` and its play rows
(`[data-kb-play]`) are drawn in the tabpanel; "folded" means `aria-expanded="false"` and none is drawn.

- A card tab first shown in a Lens with at least one play of its kind up now: Who is unfolded, with no press.
- A card tab first shown whose plays of its kind have all ended: Who is folded.
- The body's heights play no part: a tab with a live play is unfolded even where the body scrolls, and a tab of ended
  plays is folded even where it fits.
- The default is set once per tab per Lens. After a tab is first shown, a live play arriving on the post (through the
  fake) does not unfold a folded tab, and a redraw does not fold an unfolded one.
- Per tab. Tab A with a live play, tab B with only ended plays. Moving A → B → A shows A unfolded, B folded, A unfolded.
  The reader presses B's Who to unfold it, moves to A and back, and B is still unfolded. Pressing A's Who folds A only.
- A new Lens sets the defaults again. Close the Lens (Esc) on a tab the reader folded, and open the same mark: Who is
  unfolded again while its play is still up now.
- Ended rows (`button.kb-lens-compact`) start folded (`aria-expanded="false"`) whenever Who is unfolded.
- `[holds]` pressing Who's button flips its `aria-expanded`.

Acceptance: `engine/ui/cards/lens-fit.acceptance.test.tsx`, as amended (`amendments/01-lens-fit.acceptance.test.tsx`
in the pack); and by eye: in the Lens board stories the owner opens a post with a live play (Who open) and one whose
plays have all ended (Who folded), docked and as a sheet, and checks nothing jumps after the first paint.

## Review focus

- *(Amended 2026-12-12.)* The first three lines here were about the measure, which is gone. In their place: Who's
  default reads the same "up now" test Who draws its rows by, so a tab never opens with Who unfolded and no live row in
  it, or folded over a live one. Check the two cannot disagree, including in a spun thread's ORIGIN box (`then`).
- A Lens on a post with very many live plays now draws all of them unfolded on its first show. Check that the rows
  are bounded by what the page holds (older plays still page only on a press).
- The copy pass changes what the hand's sheet says too (`Hand.tsx`, `Postcard.tsx`). Check that each line still reads
  well there.
