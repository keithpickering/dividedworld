Record, written 2026-12-16.

# The board's navigation click: design

The board draws as a Windows 95/98 window with a 2003 browser's toolbar
(`docs/plans/2026-12-10-window-titlebar-design.md`, `docs/plans/2026-12-06-browser-toolbar-design.md`) and makes no
sound of its own when it moves. The glass has its sounds (`docs/plans/2026-12-14-glass-sounds-design.md`). This design
gives the board one: a short click when it starts toward a page, as a browser of that time made. The owner,
2026-12-16: "Let's try to make a windows style click noise for navigation clicks in the Board".

The plan is `docs/plans/2026-12-16-board-click-plan.md`. The reference for the sound is the bench,
`docs/research/2026-12-16-board-click/bench.html`, as it opens; its README holds each hearing's words.

## 1. The sound

**Decided**, over two hearings of the bench. The first: "Click clack is closest", with a recipe to try (a triangle or
sine with a burst of white noise, a fast falling pitch, a short decay with no sustain, a resonant low-pass, and a
sample-rate reducer at eight bits). The second: "Knock knock is good. I like these values: triangle; pitch 2000 to 640
Hz in 5ms; decay 8ms; snap 60%; filter 5100 Hz, Q 1.7; second knock after 80ms at 1.65x pitch and 25% level; card 22
kHz, 8-bit; pitch 1.00".

So the click is two knocks. Each is a triangle wave whose pitch falls from its start to its end within 5ms, under an
envelope with no attack that is silent 8ms later, with a 2ms burst of white noise at its start, through a low-pass at
5100 Hz with a Q of 1.7. The second comes 80ms after the first, at 1.65 times its pitch and a quarter of its level.
The whole is held to 22,050 samples a second at eight bits. It is original: synthesized, no recording, and no copy of
any system's sound file.

Weighed, on the bench: one dry tick; two ticks 38ms apart ("Click-clack", the closest of the first six); the same two
16ms apart; a lower thock; a latch with a spring; a click that follows the finger (down at the press, up at the
release); the recipe once; and the recipe following the finger.

The recipe's 5ms release is not built: with no sustain, the envelope is silent at the end of its decay and a release
has nothing to act on. The owner was told on 2026-12-16 and chose the values above after.

## 2. What clicks

**Decided** (the owner, 2026-12-16: "Every move the board starts, silences look right"; "Defaults stand, same-page
jumps click"). The click plays once for every move the board itself starts, when the move goes ahead:

- a link on a board page, whether in the board's own furniture or in a post's words, when it is a path on this site;
- the toolbar's Back, Forward, Home, Search and Refresh;
- an address typed or chosen in the toolbar's Address;
- a move the board makes after a player's own press: to the thread a player has just made or spun, to a search's
  results, to a post's page from a thread's own jump;
- a link to somewhere on the page already open (a post further down the same thread page).

These are silent:

- **The browser's own Back and Forward**: no press happened on the board.
- **A move into the glass or out of it, and every move inside it**: the glass has `menu.open`, `menu.back` and its own
  cues.
- **A link that leaves the site**, which the browser follows. A link in a post written as a full address is left to
  the browser today even when it is this site's own (`engine/ui/bbcode/render.tsx`), so it is silent too; see Open.
- **A press that goes nowhere**: Reply, Quote, a reaction, Stop.
- **A move the board holds back**: where the board asks before leaving (an unsent draft), the click plays when the
  player chooses to leave, and never if they stay.
- **A typed address the board refuses.**
- **A correction of the address**, which the code makes with `replace` (a thread fixing its page number, the redirect
  into the welcome page): the player pressed nothing for it.
- **A page read again in place** after something on it changed (a Turn, an invite): that is the page's own doing, not
  a move. The toolbar's Refresh is a press, and clicks.
- **The document's first load**, and a load landing.

It plays at the press, when the toolbar's status pane starts to say "Opening page", not when the page arrives. A
second move while it still sounds starts it again from its beginning.

Weighed: links and toolbar buttons only (a typed address silent); the toolbar only (most navigation is links, so most
of the effect is lost); playing when the page arrives (the bench has both; the owner kept the press); and silence for a
jump within the page already open (the click would then mean "a page is loading"; the owner chose no exception).

## 3. Where it lives

- **The setting.** The interface bus, under Interface sounds and its volume, whose own words are "Sounds the board
  itself makes, apart from the game." That setting is off for a new account, so a board is silent until a player turns
  it on.
- **The caption.** None is shown: the click answers the player's own press (the glass sounds design, decision 5). Its
  slot still names one, as every slot must.
- **Loudness.** One constant in the instance sets it against the other sounds; the owner sets it by ear in the build's
  PR.

## 4. How it is built

- **The router says when a move starts.** Today it tells of a move only when it lands (`OnMove`). It gains a second
  telling, of each move the board starts, at the moment it goes ahead, with what started it: a `navigate`, the
  toolbar's Back or Forward, or the toolbar's Refresh. The toolbar's Back and Forward use the history as before, so
  the router is what tells a Back the toolbar asked for from one the browser made: the toolbar asks the router, and
  the router marks the popstate that answers.
- **One rule says which starts click**, a pure function of the start and of which paths are glass. The app gives the
  engine that predicate, as it does for `keepBoardPlace`.
- **One component plays it**, mounted once by the app: it listens for starts, asks the rule, and plays the instance's
  sound in a group of its own with one voice.
- **The file** is written by a seeded script beside it, the same bytes on every run and held by a test, as the glass's
  and the event band's are. The bench's numbers are the script's.

Weighed: a click handler on links and buttons (it would miss a typed address and the moves after a press, and click
for a guarded move that never happens); the toolbar playing its own Back and Forward at the press (a guarded Back
would click and then not move); a new glass cue (the glass's cue table is the glass's, and its voices' stacking rule
is about panes); and synthesizing in the page (weighed and left by the event band's design: a caption, a gain and a
preload are per file).

## 5. The rules

- **KayfaBB never knows which instance it runs.** The engine holds when a move starts, the rule and the player. The
  sound, its level and its caption are Divided World's, through `InstanceUi.sounds` and a new
  `InstanceUi.boardSounds`. An instance that names none has a silent board.
- **A response never proves a private fact.** Nothing here is a response. The click is local to the browser whose
  player pressed, is sent nowhere, and is computed from the address moved from and to and from what was pressed. The
  file is a public static file.
- **No player is ever stuck.** No state is added.
- **The fiction may lie; the log never does.** The click says nothing and claims nothing; it plays only when the board
  did start toward a page.
- **An accessible path costs what the obstacle costs.** The click carries nothing the screen does not show: the
  status pane and its polite status already say a page is opening.
- **Weigh a design at the scale of a busy instance.** One listener, one file of about 18 kB fetched once when the
  interface bus is on, and nothing that grows with players, threads or Acts.

## 6. Open

- **The level**, by ear, in the build's PR.
- **The caption's words** ("Page click"), which no player sees today.
- **A full address of this site in a post's words** leaves the app and loads the document again, silently. Whether
  such a link should move within the app is its own question, about links and not about sound.
- **A sound for a move that fails or is stopped** (the old browsers had none) is not designed.
