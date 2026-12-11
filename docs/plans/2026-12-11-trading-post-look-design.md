Record, written 2026-12-11.

# The Trading Post's look, and the menu's shared tab: design

A visual design session with the owner on PR #1552, which builds the Trading Post
(`docs/plans/2026-11-21-trading-post-design.md`, `docs/plans/2026-11-21-trading-post-plan.md`). The plan is
`docs/plans/2026-12-11-trading-post-look-plan.md`. The pictures the owner approved are in
`docs/research/2026-12-11-trading-post-look/`.

The owner's brief: "#1552 contains an implementation for the Item Trading Post; it has some issues preventing a merge
related to UI, namely navbar crowding. The limited navbar space will be one thing to solve, but the UI is also looking a
bit rough in general for this feature, which can be expected since I don't think any prototyping was done. Let's try to
make it look nice."

This design changes how the Trading Post is reached and drawn. It changes no rule of trading, no table, no function in
the database and no word of the log or the alerts. It amends section 7 of the Trading Post design (the page) and answers
issue #1561 (the menu).

## 1. What was wrong

Read from the PR's own screenshots and from the branch running beside the other glass pages:

- **The menu.** The Trading Post's own tab gives a player nine tabs and an admin ten. The bar was drawn for eight and
  nine. A player's bar drops to the tightest spacing and an admin's scrolls sideways at 1440 (#1561).
- **The rows.** Each offer is a flat teal panel the full width of the page, unlike any other glass pane. The cards, the
  game's best-looking pieces, are 28px thumbnails. Gives and Wants are two columns with nothing between them that says
  "swap". Take moves up and down from row to row, pushed by "You have what it asks".
- **The page.** Post an offer floats under the title with a gap under it, the filter is a bare select and checkbox, and
  two thirds of a desktop page is empty while Mine and Recently traded hide behind tabs.
- **The dialogs.** Post an offer is a form of fieldsets and number boxes, with no card in sight. Take is a list of
  sentences.

## 2. The menu: one shared tab

**Decided** (the owner, from three drawn bars, `menu-options.jpg`): the Vending Machine and the Trading Post share one
menu tab. Divided World calls it **Market**. A player's bar holds seven tabs and an admin's eight.

Weighed:

- *Fold Updates into Guide*, so the Trading Post keeps a tab of its own. The bar is then exactly full again, and the
  next page reopens the question.
- *Let it crowd.* Nine and ten tabs, every board's menu redrawn at the tightest spacing, an admin's bar scrolling at
  1440. The bar would stand past what it was designed for.

The shared tab is the only one that leaves room, and it groups two pages a player thinks of together: where items come
from.

**A tab that holds pages is the engine's, and its name is the instance's.** The menu becomes one list in one pure
module (`engine/ui/glass/menu.ts`): each entry is a tab, and an entry may hold pages. The bar, the strip, the direction
a screen change slides in and the specs all read that list (CLAUDE.md, "Two lists that must agree are one list"). The
engine names the group by its key, `market`; its words come from the instance's copy (`UiCopy.marketName`, beside
`shopName` and `tradingPostName`). A later tab that groups pages adds an entry and nothing else.

The shared tab's link opens the group's first page, the Vending Machine. It is current on every page of the group.

## 3. The strip

**Decided** (the owner, from `vending-1440.jpg`): on a page that belongs to a group, a slim strip sits under the menu
bar, starting under the group's tab, and holds the group's pages as links: Vending Machine, Trading Post. The current
one is marked as the glass marks the current (cyan ink and a bar; the glass language design, section 8). It is in the
same place on both pages.

Weighed:

- *The switch in each page's head.* The Trading Post's head has a tab slot, but the Vending Machine page has no such
  head, and its top right corner is the machine's: a switch drawn there overlapped it. The switch would sit in a
  different place on each page.
- *A drop-down from the menu tab.* It saves the height, and adds a new menu pattern to the bar and one more press to
  switch.

What the strip is:

- A `nav` of its own, named for the group ("Market"), whose links carry `aria-current="page"`. It is not a tablist: it
  moves between pages, as the menu does.
- Part of the bar. It is sticky with it, the bar's measured height (`--kb-glass-menu-height`) includes it, so nothing a
  page scrolls to hides under it, and it dims and goes inert with the bar while an overlay is open.
- On a phone it is a third row under the menu's strip of tabs, its links side by side at full width.
- Drawn only on a page of a group. Every other page's bar is as it is today, less one tab.

It costs about 50px of height on those two pages. The Vending Machine's board and the booster packs' machine board are
redrawn with it, and every board's menu is redrawn with the shared tab.

## 4. The page: a list and a rail

**Decided** (the owner, `page-1440.jpg`): the page's three tabs are gone at desktop width. Open offers are the page's
list. A rail to its right holds **Post an offer** on top, then **Your offers**, then **Recently traded**. The owner on
the first drawing: "Looking much better. Let's give the 'Your Offers' and 'Recently Traded' asides more visual
rhythm/alignment between the rows, similar to the main table. And reduce the line height here too." The second drawing,
which he approved, is the one kept.

Weighed: *keeping the three tabs and restyling the rows.* Each tab would be a full-width list, the page would stay two
thirds empty at desktop, and the strip and the page's own tabs would be two rows of the same control.

World: the glass, plain, as the Trading Post design's section 7 has it. Nothing here is in character.

### The list

- **The bar over the list.** "Show" and the item filter (the glass's own select), then "Only ones I can fill" as a
  bordered toggle. The drawing's "14 open offers" is not built: no read gives a total, and none is added for it.
- **A row** is a glass pane with the panel's cut corner, the same pane the Season table sits on. Left to right: Gives,
  a swap mark, Wants, and the row's one action, centered on the row's height so it stands in one line down the list.
- **An item** is the card's own face at 52px wide (gear and a sealed pack as their own art at that height), the count
  in the display face, and the name. The face is decoration; the count and name are the line, as today.
- **A group want** ("any 2 Sweet cards") is a dashed card outline in the group's color with ANY on it, the count, and
  the group's words. Where the group names an alignment the outline takes that alignment's color; otherwise the pane's
  edge color.
- **Take** is a secondary button. On a row the reader's hand fills, it is the primary button, a gold rule runs down the
  row's left edge, and "You have what it asks" stands under the button in gold. The reader's own offer has the "Yours"
  tag, the tag the Season table uses, in Take's place.
- A side of more than four lines folds to "+N more", as today.

### The rail

- **Post an offer**, the page's primary button, the rail's full width. At the cap it is off with its reason under it, as
  today.
- **Your offers**, a pane. Its head says how many of the most are open ("1 of 5 open"). Each row is the offer in small
  (34px faces), then the time left and Withdraw, which asks once in place, as today.
- **Recently traded**, a pane. Each row is the trade in small and how long ago. It shows the five newest; "Show more"
  reads on, 25 at a time, inside the pane.
- **One grid for every rail row**: face, words, swap mark, face, words. So faces, marks and words stand in columns down
  both panes, with a rule between rows. The count is bold and the name follows it; a two-line name is set tight (line
  height 1.15), so its second line stays with its first.
- An offer with more than one line on a side shows its first line and "+N more" in the rail; the full offer is in the
  list.
- The rail is 440px wide and stays in view while the list scrolls, until it is taller than the window.

The TRADED stamp the Trading Post design allowed as a nod is not drawn: the pane's heading says it.

### The phone

One column. The page's three parts are behind a switch of three, **Open**, **Yours** (with the count) and **Traded**,
under Post an offer. It is a tablist, the one place the page keeps one. A row stacks Gives over Wants with Take the full
width; the swap mark is not drawn.

### What the address says

`/trading?tab=mine` and `?tab=recent` still work, because alerts link to them. On a phone the address picks the
switch's part. At desktop width, where all three are on the screen, it moves focus to that pane's heading. The page's
document no longer depends on the tab: one load reads the first page of open offers, the reader's own offers and the
first page of recent trades, side by side.

### States

Every state the Trading Post design names is kept, drawn in the new parts:

| State | Where it shows |
| --- | --- |
| No open offers | in the list's place: "No open offers. Post the first." |
| None match the filter | in the list's place, with the filter still above it |
| "Only ones I can fill" still looking | under the list: the reads so far, and "Keep looking" |
| No offers of your own | in Your offers: "You have no open offers." |
| Nothing traded yet | in Recently traded: "Nothing has been traded yet." |
| At the cap | Post an offer off, the reason under it |
| A read failed | in that part alone, with "Try again"; the other two parts stand |
| Signed out | as the glass's other pages |

## 5. The dialogs

**Decided** (the owner, `post-1440.jpg` and `take-1440.jpg`: "this looks all good", with one fix on the phone's
stepper).

### Post an offer

Two halves side by side, **You give** and **You want**; on a phone, one over the other.

- **You give** is a tray of everything the reader holds free to trade. Each tile is the item's face at 64px, its name, a
  stepper and "3 in hand". A tile with a count above zero is lit with the cyan border, the glass's mark for the chosen.
  The half's head repeats what is chosen in words ("2 Whoops!, 1 Hot Box"). Gear and sealed packs are tiles in the same
  tray under their own small headings. A worn copy says so on its tile, with the link to the dress-up page, and a pack
  is offered one at a time, as today.
- **You want** is the list of lines: a face (or the dashed ANY card), the name, a stepper, and a button that removes
  the line. Under it, two buttons: **Add an item** and **Add "any of…"**, each of which opens the pickers the form has
  today, in place, as a new line. The half's head says how many lines of the most are used.
- **The foot**: what happens, in one sentence ("What you give leaves your hand now. It comes back if you withdraw the
  offer, or when it expires on Dec 18."), then Cancel and **Post offer**. Post offer is off with its reason beside it
  while the offer is wrong, as today.

### Take this offer

**You get** on the left: the offer's gives, each a 64px face, count and name. A swap mark. **You give** on the right:
one block for each line the offer asks.

- A group line's block is headed by the line ("Any 2 Sweet cards") with its tally in gold when met ("2 of 2 picked"),
  and lists every held item that matches, each with a stepper, prefilled by the rules' fill.
- An exact line's block shows the item and its tally, with no stepper.
- A short line's tally and border are Salty pink, and what is missing is said once in words where Take's reason is, as
  today.
- **The foot**: "The trade happens at once and can't be undone.", then Cancel and **Take**.

### The stepper

A new glass part: a minus button, the count, a plus button, in one bordered group. The count is still a field that can
be typed into, and each button is named for what it changes ("One more Whoops!"). At a bound a button is
`aria-disabled`, never `disabled`. In a tile the stepper is the tile's width less the same margin on each side, so it
sits centered at every width (the owner: "Increment input in the mobile 'Post an offer' has slightly more spacing on
the left than the right").

The dialog's title has more room under it than the first drawing gave.

## 6. The rules this touches

- **No player is ever stuck.** No state is added. The strip is a second way between two pages. Every way out the
  Trading Post design names stands where it stood: Withdraw in Your offers, the missing line named in Take, the
  dress-up link on a worn copy.
- **A response never proves a private fact.** No read, payload or event is added. The page makes the three reads the
  PR's tabs made one at a time, all on every load, whatever the reader holds. "Yours", "You have what it asks" and Your
  offers are computed from the reader's own hand and offers and shown to that reader alone, as in the PR.
- **KayfaBB never knows which instance it runs.** The menu's list, the strip, the stepper and the page are engine. The
  group's name reaches the engine through `UiCopy.marketName`; Divided World supplies "Market".
- **An accessible path costs what the obstacle costs.** Nothing here is an obstacle. The page, the strip and the dialogs
  hold to the usual standards: every control named and reachable by key, focus visible, contrast held, text to 200%.
  The card faces in rows, tiles and rail rows are decoration with empty alt text; the words beside them are the content.
- **Weigh a design at the scale of a busy instance.** A load makes three bounded reads where the PR made one or two:
  open offers (25), the reader's own (at most the cap), recent trades (25). Each is the PR's own indexed read. The list
  and Recently traded page by keyset as before. The tray in Post an offer grows with the kinds a player holds, and
  scrolls inside the dialog.

## 7. Where it is built

On PR #1552's branch, in that PR. That PR cannot merge until #1561 is answered, this design answers it, and the page it
restyles exists nowhere else. Building it there means main never holds the nine-tab bar or the first page
(CLAUDE.md, "Nobody is waiting on a hotfix").

## 8. Open

- **The mutation check on #1552** (#1559) is not this design's and still waits on the owner.
- **Whether the hand or the dress-up page joins Market.** Not asked and not designed. The group's list would take
  another page without a new control.
