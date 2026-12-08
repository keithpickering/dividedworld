# Obstacles block only what they cover: screenshots

A record, 2026-11-29. Four shots for the owner of what Task 8 of
`docs/plans/2026-11-29-obstacles-block-what-they-cover-plan.md` proves in a browser: a press or a selection reaches the
words an obstacle does not cover. Each was taken at deviceScaleFactor 2 against the e2e build (the in-memory fake) with
a Playwright script kept outside the repository, seeded as `e2e/obstacles.spec.ts` is: a post by Spritey, the cards
cast by a third player's character.

- `hot-box-desktop.png` (1280 by 800). Hot Box smoke over a post with a link. The mouse rests on the link, which
  clears a hole in the fog; the press landed there and the link took focus (the box around "defaults"). The words
  outside the hole stay under fog.
- `hot-box-phone.png` (390 by 844, touch). Console Slog under Hot Box. A first tap on the terminal cleared the smoke
  and typed nothing; the taps after it at the same spot landed and typed the post out inside the clearing.
- `whoops-desktop.png` (1280 by 800). Whoops! ink over nine paragraphs, each with a link. One stripe is scrubbed away
  with the mouse (line 5); the other lines stay inked. The selection runs from the scrubbed words down to the clear
  edge of line 8 and highlights only words not under ink, and the Quote button is offered.
- `whoops-phone.png` (390 by 844, touch). The same post with the line scrubbed by a finger (real touch events sent
  through the protocol). Link 5 and the words beside it are selected and readable; the lines above and below stay
  inked.

The link on a scrubbed or cleared line is the one a press reaches; the same press on a covered word does nothing.
