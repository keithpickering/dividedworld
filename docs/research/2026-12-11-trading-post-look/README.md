# The Trading Post's look: the session's reference pictures

Record, written 2026-12-11. The pictures the Trading Post look session
(`docs/plans/2026-12-11-trading-post-look-design.md`) drew with the owner and the owner approved. They are the
reference for how the Trading Post, its two dialogs and the menu's shared tab look. They amend section 7 of
`docs/plans/2026-11-21-trading-post-design.md` (the page's layout) and nothing else of that design.

Each picture was drawn inside the running app built from PR #1552's branch at `edafe6a4`, with the page's body replaced
by hand-written markup that uses the glass's own panes, buttons, tags and the cards' own faces. So the glass around the
mock is the real glass, and what is inside it is a drawing.

- `menu-options.jpg`: the menu bar at 1440 three ways, each for a player and then an admin. Rows 1 and 2 are the PR's
  nine and ten tabs. Rows 3 and 4 are the one shared tab the owner chose. Rows 5 and 6 fold Updates into Guide, which
  the owner turned down.
- `page-1440.jpg`, `page-390.jpg`: the Trading Post. The strip under the menu, the list of open offers, and the rail
  (Post an offer, Your offers, Recently traded). On the phone the rail's two panes are behind the Open, Yours and
  Traded switch, which the picture shows on Open.
- `post-1440.jpg`, `post-390.jpg`: Post an offer.
- `take-1440.jpg`, `take-390.jpg`: Take this offer.
- `vending-1440.jpg`, `vending-390.jpg`: the Vending Machine page under the shared tab, with the same strip.
- `page.mock.css`, `dialogs.mock.css`: the styles the drawings used.

What they are not:

- **Not code to copy.** The two style sheets are the mock's own: their class names are not the build's, their lengths
  and colors are starting values, and where they write a raw color or a pixel length the build uses the glass's tokens.
- **Not compared by a machine.** They are in no folder `e2e/boards.spec.ts` reads and have no manifest.
- **Not the words or the data.** The offers, counts, times and labels are samples. The plan holds the words.
- **Behind the dialogs**, the menu still shows the PR's nine tabs. The dialogs were drawn before the strip; read the
  menu from the page pictures.
- **On the phone pictures of the page**, the menu strip above the page is the real phone menu with the shared tab.
