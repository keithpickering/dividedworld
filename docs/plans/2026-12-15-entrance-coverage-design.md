Record, written 2026-12-15.

# Entrance coverage: design

The glass entrances (`docs/plans/2026-12-15-glass-entrances-design.md`, built the same day) give every part of a glass
screen its own beat. The owner then saw "a few errant controls (text links, buttons, inputs etc) which appear on the
page instantly as other elements surrounding them take a few moments to appear", and asked for a check to pin them
down, what it would take to bring them in, and whether it could happen again "anytime a new glass screen is added".
This design answers all three. Its plan is `docs/plans/2026-12-15-entrance-coverage-plan.md`.

## 1. What was measured

A throwaway probe opened the thirty pages of `e2e/glass-screens.ts` (`PAGES`) at 1440 and 390 wide with motion on,
recorded every element a move was played on, and at rest listed each visible control that neither had a beat nor
stood inside a part that had one. Of 300 controls seen across the sixty runs, 169 had no beat, from three causes:

| cause | controls | where |
| --- | --- | --- |
| The reader does not know the control. It was on the page when the entrance was read, and no line of the reader's table fits it. | 56 | Sign in, Register, New character, Edit profile, Reach a person, the Trading Post; one each on the Strategy Guide and the Vending Machine |
| The whole screen landed late. The page mounts as an empty frame that says `aria-busy`, the entrance reads nothing, and the content lands after it with only the page's crossing. | 107 | the jobs, machine and trophies admin pages |
| One part landed late. The page entered, and this part mounted after the read. | 6 | the wardrobe, Settings › Account at 1440, the carousel's arrows on a phone's roster |

Six of the 169 are no fault: the Write an update form opens on a press. The same causes leave text bare too: field
labels and the class cards beside the unread controls, the profile's preview post, and, on a first load of Settings,
the whole body of each of the three sections opened, which landed 26 to 61ms after the read. Why the Settings body
lands after the read was not traced; section 4 makes it not matter.

The reader's table (`engine/ui/glass/entrants.ts`) knows panes, rows, tabs, tags, headings and paragraphs. A button, a
link or an input animates today only where it happens to stand inside one of those.

## 2. What the owner decided

Each was asked with its alternatives; the owner chose the recommendation each time.

1. **All three causes, and a check.** One rule: everything a player can read or press on a glass screen at its first
   rest has entered. Weighed and left: the roles and the check alone (the check would have to exempt late parts, and
   the three admin pages would go on popping in), and folding in #1733 (moving before a document lands, over
   skeletons), which reopens "stay, spin, then move", changes the router's central rule and needs about twelve
   skeleton screens. #1733 stays its own design. The late parts here are a different thing: a screen that is already
   shown and then reads something of its own.
2. **A late part enters when it lands.** The entrance stays open and takes up what arrives, with the beats it would
   have had, from the moment it lands. Weighed and left: holding the body until the screen stops saying it is busy
   (every screen would have to say so honestly, which the wardrobe and Settings do not, and a screen that never
   finished would need a way out of its own), and one plain fade for latecomers (an admin page that fills in late
   would never get its entrance).
3. **It closes when it rests and nothing is busy.** Weighed and left: a fixed window of about two seconds (a slower
   load pops in, which is the fault this began with), and never closing (every live update becomes a ceremony with
   sound, and collides with the stagger that rows brought by a press have).
4. **A control is known by what it is.** Any button, link, input, select, textarea, label or summary is a control,
   so a new screen's controls are covered with no marking. Weighed and left: the glass's own components alone (the
   sign-in inputs, the admin forms' fields and the Trading Post's checkbox have classes of their own and would each
   be marked by hand), and a fade for whatever no role claims with the block around it (unrelated things arrive as
   one lump, which the staged entrance was built to stop).
5. **The check holds controls and all visible text.** Weighed and left: controls alone (stray text and previews
   could still pop in unseen).
6. **A control inside a pane has its own beat.** It fades up in its turn, as the heading and the text beside it do.
   Weighed and left: riding the pane's unroll (the same button would behave differently by its container).

## 3. Controls

The reader's table gains one line, last: a `button`, an `a` with an `href`, an `input` that is not hidden, a
`select`, a `textarea`, a `label` or a `summary` is a `control`, the role the table already has (a fade of 300ms, a
step of 60, one text tick). Every earlier line wins, so a glass tab that is a button is still a `tab`.

A control found by that line is an entrant only where a beat of its own would not undo one that already works:

- **It rides with what carries it.** Inside a heading, a sentence, a tab, a tag, a figure, a picture or another
  control, it is part of that and has no beat: a link in a paragraph, an input in its label.
- **A wrapper is not a control.** A label or a button that holds a part (a label around a glass tab, the Vending
  Machine's slot button around its shelf) is not an entrant; its parts enter as they do today.
- **A row keeps its fade.** In a row that holds no other part (a list item that is one link, or words and a link),
  the control rides with the row, which fades whole as today. In a row that holds parts, and so has no beat of its
  own, the control is an entrant.

Under a pane, a group or nothing, it is an entrant.

What changes on screens that work today: a control directly inside a pane (Settings' buttons, the Turn button of a
roster card) gains its own fade and tick after the pane starts to unroll, where it was revealed by the clip. The fill
is bounded as before (two ticks of a kind never closer than 34ms).

## 4. Late parts

`enterScreen` (`engine/ui/glass/enter.ts`) reads its screen once. It now also watches it. While the entrance is
open, every change to the screen's markup is read again with the same reader, and the entrants that stand in what
was added, and were not taken before, are a late batch. A batch is timed by the same rule as any entrance
(`entrance`, unchanged), full or brief as the screen's is, with an entrant whose parent already entered counted as
inside nothing.

- **A body part never starts early.** A batch with no part of the page's head starts 60ms after it lands. Where the
  screen's first read played a head, the body's start is 260ms, so a batch that lands before then is shifted to start
  there: a Settings section that lands 30ms after the read keeps the rhythm it would have had.
- **An empty screen gets its whole entrance.** A batch that holds a part of the head (an admin page filling in) is
  not shifted: it plays as the screen's entrance would have, from the moment it lands.
- **Late parts tick.** A late batch's fills are played from its landing, by the same player and under the same gap.

**Open and closed.** The entrance is open from the screen's mount. It closes at the first moment when none of its
animations is running, no element of the screen (the screen itself included) has `aria-busy="true"`, and at least the
body's start (260ms, by the feel's pace) has passed since it began. A press or a key inside the screen closes it at
once, as it ends the entrance today, and so does its stop (the screen leaving). Once closed it watches nothing, and
what arrives is an ordinary change: a Realtime row, a form a press opens, the rows `useEnterAdded` staggers.

A screen whose part lands after it has rested, with no busy mark while it waited, is not taken up. The check
(section 5) fails on it, and the screen says `aria-busy` while it waits, which is also what a screen reader needs.

`Entering.ended` settles when the entrance closes, which may now be after its last beat.

## 5. The check

A new e2e spec, `e2e/glass-entered.spec.ts`, opens every page of `PAGES` at 1440 and 390 with motion on, each read at
its first rest and before any press the list scripts for it (`then`); two entries that open the same address the
same way are read once. In the page it records each element a move is played on. At rest it gathers, inside the
glass screen and in the window, every control and every element that holds words of its own, and says of each
whether it entered (a move was played on it or on an element around it) and whether it is taken out
(`data-kb-enter="none"` on it or around it).

The judgment is a pure module, `e2e/glass-entered.ts`, with its self-test `e2e/glass-entered.test.ts` driven red on
each poison, as `e2e/glass-rest.ts` is. It faults:

- a control or text that neither entered nor is taken out;
- a page with a glass screen on which nothing was gathered, or nothing entered (a broken selector or a recorder that
  recorded nothing must not pass);
- a page with no glass screen that is not named exempt with a reason (the HUD's three entries and the hand's two are
  the board's pages), and a page named exempt that has one.

A part meant to appear plainly carries `data-kb-enter="none"`, which the reader already honors, and which a reviewer
sees in the diff. The board stories that draw a glass screen without `Page` play no entrance and are not read: the
check is over the pages a player reaches.

**Is it repeatable?** Yes, for every screen in `PAGES`, and `e2e/boards.spec.ts` already holds that list to the
boards. A glass page added without an entry there is not read by this or by any of the glass's other checks.

## 6. What is left for marks

With sections 3 and 4 built, the check says what remains, and the build marks those parts with `data-kb-enter` on
markup the screen already draws. From the probe: the profile's preview post and the theme picker's preview as
`picture`. A radio or checkbox inside a label that is a wrapper would have a beat of its own; where it is drawn
hidden under a face, it is marked `none`.

## 7. The rules this touches

- **An accessible path costs what the obstacle costs.** An entrance is no obstacle. Nothing is hidden from a screen
  reader, a late part is in the tree and pressable from its first frame, Off plays and watches nothing, and a press
  or a key still ends everything at once.
- **No player is ever stuck.** No state a player can be in is added. An entrance that stays open because its screen
  stays busy holds nothing back: every part is drawn and pressable, and it ends with a press, a key or leaving.
- **A response never proves a private fact.** Nothing is added to any response, payload, event or timing. Beats are
  computed in the browser from markup the player was already sent.
- **KayfaBB never knows which instance it runs.** The reader, the watching and the check are the engine's. An
  instance's own screens are marked through `data-kb-enter`, the interface that exists.
- **Weigh a design at the scale of a busy instance.** A re-read costs one pass over the screen's markup, bounded as
  the first read is (`MAX_ENTRANTS`, no row measured below the window), and happens only while the entrance is open.
  A change is read in the observer's callback, once for each commit of the page and before the next paint, so a
  long busy page that fills in several steps is read once a step.
- **A guard that has never been red is not known to work.** The judgment has its self-test with a poison for each
  fault, and the spec has one test that reads a page with a planted bare control and expects the fault.

## 8. Other people's tests

The glass entrances' pack (`docs/plans/2026-12-15-glass-entrances-acceptance/`) holds the reader to its table as it
was. Its cases use paragraphs, panes and classed elements, and none was found that a control by its tag would change.
If the build finds one, it is an amendment to that pack and the PR waits on the owner ("Built means the plan's tests
pass").

## 9. Open

- **Why Settings' body lands after the read** was not traced. Section 4 takes it up as a late part either way.
- **A switch between two bodies while the screen's entrance is still open** (a tab changed by something other than a
  press or a key): the screen's entrance and the body's own (`ScreenBody`) could both read the arriving body. A
  press or a key closes the screen's entrance first, so no player's path reaches it; the plan names it for review.
- **How the fuller fill sounds** on a form of many fields is the owner's to hear in the build's recording.
