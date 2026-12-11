Record, written 2026-12-11.

# The Trading Post's look, and the menu's shared tab: plan

Carries out `docs/plans/2026-12-11-trading-post-look-design.md`. The pictures it is built to are in
`docs/research/2026-12-11-trading-post-look/`; read that folder's README first, for what the pictures are not.

**Where it is built.** On PR #1552's branch, `claude/zealous-ritchie-5em1xi`, in that PR (the design, section 7). Every
path under `engine/ui/trading/` and every mention of the Trading Post below is that branch's, not main's. The build
merges main into the branch first. The acceptance pack is `docs/plans/2026-12-11-trading-post-look-acceptance/`, laid
as this plan's first commit on the branch (`node tools/acceptance.mjs lay
docs/plans/2026-12-11-trading-post-look-acceptance`). The PR's description gains this plan's tasks under the ones it
has, says `Closes #1561`, and its "Design questions" entry 1 is marked answered by this design.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched, and no migration is added or changed.

**Release order.** No migration and no setting changes shape: one release. `UiCopy.marketName` is the instance's copy,
shipped with the page that reads it.

**The layers.** Everything is engine except two lines: `marketName: 'Market'` in
`instances/divided-world/ui/index.ts` and its assertion in `instances/divided-world/ui/index.test.tsx`. The engine names
the group by its key, `market`, and never by Divided World's word.

**The world.** The glass, plain. Colors, lengths, type and edges are the glass's tokens (`engine/ui/glass/tokens.css`);
`tools/check-tokens` holds that. The mock's style sheets write raw values; none of them is copied.

**Copy.** Every string below passed `specs/player-copy.md`: plain glass, out of character. The log's and the alerts'
words are unchanged.

## Task 1. The menu is one list, and a tab may hold pages

Model: sonnet

**Files:** `engine/ui/glass/menu.ts` (new), `engine/ui/glass/menu.test.ts` (new, the builder's own).

A pure module: no React, no import but types. It is the one list of what the menu bar holds. `MenuBar.tsx`'s `TABS`,
`ADMIN` and `tabIndex` are replaced by it in Task 2.

Boundary: engine/ui/glass/menu.ts

Spec:

```ts
/** The instance's words for the tabs the engine does not name itself. */
export interface MenuNames { readonly market: string; readonly vending: string; readonly trading: string }

/** A page the menu reaches: `key` is the engine's name for it, `label` its words, `to` where its link goes. */
export interface MenuPage { readonly key: string; readonly label: string; readonly to: string }

/** A tab of the bar. `pages` is empty for a tab that is one page, and holds two or more for a tab that groups pages. */
export interface MenuEntry extends MenuPage { readonly pages: readonly MenuPage[] }

/** The bar's tabs in order, for a player (`admin` false) or an admin (`admin` true). */
export function menuEntries(names: MenuNames, admin: boolean): readonly MenuEntry[];

/** Where `path` stands in `entries`: the tab's index and, in a tab that groups pages, the page's index. */
export function menuPlace(entries: readonly MenuEntry[], path: string): { readonly entry: number; readonly page: number };
```

`menuEntries` returns, in this order:

| # | key | label | to | pages |
| --- | --- | --- | --- | --- |
| 0 | `alerts` | `Alerts` | `/alerts` | none |
| 1 | `market` | `names.market` | `/vending` | `vending`, `trading` (below) |
| 2 | `characters` | `My characters` | `/characters` | none |
| 3 | `season` | `Season` | `/season` | none |
| 4 | `log` | `My log` | `/log` | none |
| 5 | `guide` | `Guide` | `/guide` | none |
| 6 | `updates` | `Updates` | `/updates` | none |
| 7 | `settings` | `Settings` | `/settings` | none |
| 8 | `admin` | `Admin` | `/admin/queue` | none; present only when `admin` is true |

The `market` entry's pages, in order: `{ key: 'vending', label: names.vending, to: '/vending' }`,
`{ key: 'trading', label: names.trading, to: '/trading' }`. A group's `to` equals its first page's `to`. So a player's
list has 8 entries and an admin's 9. Keys are unique across entries, and across the pages of one entry.

`menuPlace(entries, path)` takes a pathname with no query or hash. It returns `{ entry, page }`:

- `entry` is the index of the entry `path` belongs to, or -1 where it belongs to none.
- `page` is the index of the page within that entry's `pages`, or -1 where the entry has no pages or `entry` is -1.

A path belongs to:

| entry | paths |
| --- | --- |
| `alerts` | exactly `/alerts` |
| `market` | exactly `/vending` (page 0) or exactly `/trading` (page 1) |
| `characters` | exactly `/characters`, or any path starting `/characters/` |
| `season` | exactly `/season` |
| `log` | exactly `/log` |
| `guide` | exactly `/guide` |
| `updates` | exactly `/updates` |
| `settings` | exactly `/settings` or exactly `/invites` |
| `admin` | exactly `/admin/queue`, or any path starting `/admin/` |

| entries | path | result |
| --- | --- | --- |
| player | `/alerts` | `{ entry: 0, page: -1 }` |
| player | `/vending` | `{ entry: 1, page: 0 }` |
| player | `/trading` | `{ entry: 1, page: 1 }` |
| player | `/characters/new` | `{ entry: 2, page: -1 }` |
| player | `/charactersX` | `{ entry: -1, page: -1 }` |
| player | `/invites` | `{ entry: 7, page: -1 }` |
| player | `/wardrobe` | `{ entry: -1, page: -1 }` |
| player | `/` | `{ entry: -1, page: -1 }` |
| player | `/admin/jobs` | `{ entry: -1, page: -1 }` |
| admin | `/admin/jobs` | `{ entry: 8, page: -1 }` |
| admin | `/admin/queue` | `{ entry: 8, page: -1 }` |
| admin | `/trading` | `{ entry: 1, page: 1 }` |

Read from "exactly": `/admin` alone, and a path under a tab that is not listed as a prefix (`/alerts/x`, `/vending/x`,
`/trading/x`, `/updates/1`, `/settings/x`, `/invites/x`), belong to no tab. `entry` is an index into the list
`menuPlace` was given, whatever that list holds.

Not decided, and so not tested; the build may do either: a trailing slash (`/alerts/`), letter case (`/Alerts`), an
empty path, empty or repeated `names`, and a hand-built list that differs from `menuEntries`' output. The router hands
the bar a pathname as the routes write it, so none of these reaches the function in the app.

Invariants: `menuEntries` returns a new, equal list on each call and does not depend on anything but its arguments;
an admin's list is a player's list with the `admin` entry appended; `menuPlace` reads only the `entries` it is given
(an entry it is not given is never matched, which is the `/admin/jobs` row for a player).

Acceptance: `engine/ui/glass/menu.acceptance.test.ts`

## Task 2. The bar draws the list, and a group's strip under it

Model: sonnet

**Files:** `engine/ui/glass/MenuBar.tsx` (`TABS`, `ADMIN`, `tabIndex` and the `named` field go; `Bar` maps
`menuEntries`; `GroupStrip`, new), `engine/ui/glass/MenuBar.test.tsx`, `engine/ui/glass/shell.css`,
`engine/ui/glass/Page.tsx` (the slide's direction reads `menuPlace`), `engine/ui/glass/nav.ts` (its comment; `trading`
stays), `engine/ui/types.ts` (`UiCopy.marketName`), `engine/ui/tips/problems.ts` and its test (`instanceUiProblems`
refuses an empty `marketName`, as it does `tradingPostName`), `engine/ui/test-world.tsx`,
`instances/divided-world/ui/index.ts` and `index.test.tsx` (`marketName: 'Market'`),
`e2e/glass-menu-count.spec.ts`, `e2e/a11y.spec.ts`.

- `Bar` calls `menuEntries({ market: copy.marketName, vending: copy.shopName, trading: copy.tradingPostName }, admin)`
  and `menuPlace(entries, path)`. A tab is current when its index is `place.entry`. The Admin tab keeps its jobs mark
  (`AdminTab`), found by the entry's key `admin`.
- `density` counts entries: a player's 7 and an admin's 8 are both `many`. The `most` step and the sideways scroll at
  the boards' width stay in the stylesheet as the fallback for a bar that grows past eight.
- **The strip** (`GroupStrip`): where `place.page >= 0`, a second `nav`, `aria-label` the group's label, inside the
  bar's element after the list, holding one `Link` for each of the entry's pages, the current one with
  `aria-current="page"`. It is a pane of the bar's kind with the bar's seam moved under it. Its links are the glass's
  tab look at the small size, skewed with upright words. Its left edge starts under the group tab's left edge at the
  boards' width (measured as the seam's hot spot is), and at the page's inset on a phone, where its links share the
  width equally. Because it is inside the bar's element, the bar's measured height, its stickiness, its dimming under
  an overlay and its `data-kb-pending` handling cover it with no second mechanism.
- Each strip link names its own load (`usePendingControl`), as a tab does.
- **Screen changes.** `Page.tsx` slides by the tab's index today. It compares `entry` first and `page` second, so
  Vending Machine to Trading Post slides forward and back as two tabs did.
- Signed out the bar holds Back alone, as today: no strip.
- **Specs.** `e2e/glass-menu-count.spec.ts`: a player's 7 and an admin's 8 on one row at 1440, with no scroll; its 834
  cases keep their meaning with eight. A new case: on `/vending` and on `/trading` the strip holds two links, the
  current one is the page's, the bar's height is the same on both, and a focused control scrolled to from the page's
  foot stands clear of the strip. `e2e/a11y.spec.ts`: the menu-bar case reads the new counts; the strip's links pass
  the focus-ring and contrast cases the tabs pass.

Words: the tab is the instance's `marketName` ("Market"); the strip's links are `shopName` ("Vending Machine") and
`tradingPostName` ("Trading Post").

Acceptance: by eye: on the Netlify preview at 1440 and on a phone, `/vending` and `/trading` each show the Market tab
current and the strip under it in the same place, as `vending-1440.jpg`, `vending-390.jpg` and the top of
`page-1440.jpg` draw them; every other page's bar has seven tabs and no strip; as an admin, eight tabs fit on one row
at 1440.

## Task 3. The boards' menus are redrawn

Model: sonnet

**Files:** the boards that draw the glass's menu bar: `grep -rln 'Vending Machine' docs/research --include=*.html`
(18 files on the branch today, of which the ones with a menu bar are changed), and their manifests under `e2e/boards/`
(`grep -rn "within: 'menu'" e2e/boards`; eight name the Vending Machine tab). `e2e/boards/07-vending.ts`,
`e2e/boards/2026-11-07-booster-packs/01-machine.ts` and their boards for the strip.

- In each board's menu bar the Vending Machine tab becomes Market; the tab count drops by one; nothing else in the bar
  moves but what that makes move. In each manifest the landmark `menu-vending` becomes `menu-market` with the name
  `Market`, and the comment that lists the tabs is brought up to date.
- The two Vending Machine boards (and their phone drawings) gain the strip under the bar, drawn as Task 2 builds it,
  and everything below it moves down by its height. Their manifests gain the strip's two links as landmarks.
- A board is a record of what a session drew. Each changed board's HTML gains one comment line at its top saying that
  its menu was redrawn on 2026-12-11 for the shared tab, by this plan.
- `e2e/boards.spec.ts` passes for every board when the task is done. No board is added to `PENDING`.

Acceptance: by eye: the owner opens `docs/research/2026-10-29-two-worlds/07-vending.html` and one other glass board
from a checkout and sees the Market tab, and on the Vending Machine board the strip, where the app draws them.

## Task 4. The page: a list and a rail

Model: sonnet

**Files:** `engine/ui/glass-docs.ts` (`TradingDoc`, `loadTrading`, `tradingKey`) and `glass-docs.test.tsx`,
`engine/ui/trading/TradingPost.tsx` and its test, `engine/ui/trading/Lines.tsx`, `engine/ui/trading/names.tsx`
(`ItemArt` at a given width, the cards' own face), `engine/ui/trading/trading.css`, `engine/ui/trading/address.ts`,
`engine/ui/trading/test-trading.tsx`, `e2e/glass-screens.ts`, `e2e/a11y.spec.ts`, `e2e/glass-ceilings.json`.

- **The document.** `TradingDoc` holds all three parts: `rows` and `next` (open offers), `mine` (the reader's own, with
  `open` and `openMost`), `traded` and `tradedNext`. `loadTrading` makes the three reads side by side:
  `tradingPage('open', null, false, null)`, `tradingPage('mine', null, false, null)`, `tradesRecent(null)`. `tab` stays
  in the document as what the address asked for, and `tradingKey` no longer depends on it, so a change of `?tab=` is
  not a new load. A part whose read failed is null in the document and the other two stand; the page draws "Try again"
  in that part.
- **The layout** (the design, section 4; `page-1440.jpg`): the page head with no tabs; then a two-column grid, the list
  and a 440px rail, one column on a phone.
- **The list.** The bar over it (the item filter as the glass's select with "Show" as its label, "Only ones I can
  fill" as a bordered toggle that is still a checkbox). Each row is a `Pane` with the panel cut: Gives, the swap mark
  (an inline SVG, `aria-hidden`), Wants, the action. Items by `ItemArt` at 52px with the count in the display face and
  the name; a group want as the dashed ANY card. The fill state, the Yours tag (`Tag`, tone `yours`), the fold at four
  lines and "Show more offers" as the design says. A row's spoken name is unchanged ("Take: 2 Whoops! for 1 Stick
  Around").
- **The rail.** Post an offer (primary, full width; the cap's reason under it). Your offers and Recently traded, each a
  `Pane` with the panel cut, a head, and rows on one shared grid (34px face, words, mark, face, words; a rule between
  rows; line height 1.15). Withdraw asks once in place, as `MineRow` does today. Recently traded shows five and "Show
  more" reads on by `tradedNext`. The rail is sticky under the bar while it is shorter than the window.
- **The phone.** The switch of three, a real tablist (`Tabs`, at its small size, with the count on Yours), under Post
  an offer; one part shows at a time; a row stacks, Take full width, no swap mark.
- **The address.** `?tab=mine` and `?tab=recent`: the switch's part on a phone; at the boards' width, focus moves to
  that pane's heading once the page has drawn (the headings take `tabIndex={-1}`).
- **After a move.** A post, a take or a withdrawal reads the parts it changed again: the list and Your offers after a
  post or a withdrawal; all three and the hand after a take.
- **States**, by the design's table. Their words: "No open offers. Post the first." / "No offers match. Try another
  item." / "You have no open offers." / "Nothing has been traded yet." / "That didn't load." with "Try again".
- `e2e/a11y.spec.ts`'s Trading Post cases follow the page: the clipped-content check at 390 and 1440, text at 200%,
  each part's controls reachable by key. `e2e/glass-ceilings.json` is measured again for `trading`.

Acceptance: by eye: on the preview, `/trading` at 1440 reads as `page-1440.jpg` (rows as glass panes with card faces
and Take in one line down the list; the rail's two panes with their rows in columns; a two-line name set tight) and on
a phone as `page-390.jpg`, with the Open, Yours and Traded switch moving between the three parts; an alert about the
reader's own offer opens the page on Your offers.

## Task 5. The stepper, and the two dialogs

Model: sonnet

**Files:** `engine/ui/glass/Stepper.tsx` (new) and its test, `engine/ui/glass/parts.css`,
`engine/ui/glass/Parts.board.stories.tsx` (the stepper beside the other parts), `engine/ui/trading/PostOffer.tsx`,
`engine/ui/trading/TakeOffer.tsx` and their tests, `engine/ui/trading/trading.css`.

- **`Stepper`**: `{ value: string, onChange(next: string), min: number, max: number, label: string, fewer: string,
  more: string }`. A group named `label`: a minus button named `fewer`, a text field (`inputMode="numeric"`) named
  `label`, a plus button named `more`. The value stays a string, so a count can be cleared and typed again, as the
  form's drafts work today. A button at its bound is `aria-disabled` and does nothing. Arrow Up and Down in the field
  step it. In forced colors its borders are system colors. Its three parts share the group's width (`1fr auto 1fr`), so
  it is centered wherever it is stretched.
- **Post an offer** (the design, section 5; `post-1440.jpg`, `post-390.jpg`): the dialog is wider (68rem at most); two
  halves, one over the other on a phone. The tray of tiles (64px face, name, `Stepper`, "3 in hand"; lit at a count
  above zero; cards, then gear, then sealed packs, each kind under a small heading where the reader holds any; a worn
  copy's line and dress-up link on its tile; a pack is a tile with a checkbox in the stepper's place). The wants as
  lines with `Stepper` and a remove button named for the line; "Add an item" and "Add "any of…"" add a line whose
  pickers are the selects the form has today. The foot's sentence and buttons. `offerProblem` still decides whether
  Post offer is off and what its reason says.
- **Take this offer** (`take-1440.jpg`, `take-390.jpg`): You get, the swap mark, You give with one block per line. A
  group line's matches each have a `Stepper` bounded by what is held; an exact line has none. The tally is gold when
  met and Salty pink when short. `picksProblem` still decides Take. The picks sent are the ones on the screen.
- Focus: opening a dialog, removing a line and closing it move focus as they do today; the tests that hold that stay
  and are brought to the new markup.
- The dialog's body starts 20px under its title bar.

Words: "You give" / "You want" / "You get"; "3 in hand"; "2 of 4 lines"; "the taker picks which"; "Add an item";
"Add "any of…""; "What you give leaves your hand now. It comes back if you withdraw the offer, or when it expires on
{date}."; "Post offer"; "2 of 2 picked"; "The trade happens at once and can't be undone."; stepper buttons "One more
{name}" and "One fewer {name}"; the remove button "Remove {line}".

Acceptance: by eye: on the preview at 1440 and on a phone, Post an offer and Take read as the four dialog pictures; a
stepper in a tile has the same space on its left and right at 390; an offer can be posted and taken with the keyboard
alone.

## Task 6. The screenshots and the PR

Model: inline

**Files:** `docs/screenshots/trading-post/` (every picture taken again from the finished page, at 390 and 1280, plus
`vending-strip-1280.png` and `vending-strip-390.png`), the PR's description.

The PR's description lists this plan's tasks and reviews, says `Closes #1561`, and names the pictures. The mutation
question (#1559) is left as it stands.

Acceptance: by eye: the pictures in `docs/screenshots/trading-post/` show the finished page, dialogs and strip.

## Review focus

- The bar's measured height now includes the strip on two pages: a focused control or a link's target scrolled to on
  `/vending` or `/trading` must stand clear of it, and the height must settle before the page first scrolls.
- A load makes three reads. One failing must leave the other two parts drawn, and a slow one must not hold the page:
  what does the page show while only some have answered, and does the cold-read budget for `trading_page` still hold?
- After a take, a post or a withdrawal the parts that changed are read again. A second press, a retry after a lost
  answer, or a move made in another window must not leave the list, Your offers and the hand disagreeing.
- Nothing the page shows may differ with who posted an offer: the rail's Your offers and the list's Yours tag come from
  the reader's own reads, and Recently traded rows carry no account, character or pack id into the markup or a key.
- The boards are records. Each redrawn menu must be marked as redrawn, and no board's own subject may move except by
  the strip's height on the two Vending Machine boards.
- `menuEntries` is the only list: no spec, story or stylesheet may keep a second count or order of the tabs.
