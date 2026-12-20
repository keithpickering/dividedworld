Record, written 2026-12-20.

# A glass link's tap, a board button's click and a post's stamp: design

Two gaps the owner heard on 2026-12-20. A text link in the glass is the one press there that makes no sound: "Glass
screens/panes don't have a click navigation noise like the 'browser' does. Could use a bit of a modern click/chit to
match the rest of the glass without being annoying." And a post landing on the board, "an important gameplay moment",
makes none either: "maybe a bit crushed 'mail send' whoosh or something like that".

Asked about Send's own press, the owner widened the second gap into the board's buttons as a whole: "JavaScript was not
very common on these boards, especially not for async content. So pretty much every button was a new page load. This
tells us that we might want to use the navigation click for buttons in general ... the press is the action dispatched
and the whoosh/land is the outcome." So this design has three parts: the glass link's tap (section 2), the board
button's click (section 3), and a post's stamp (section 4).

The plan is `docs/plans/2026-12-20-press-and-landing-sounds-plan.md`. The reference for the two new sounds is the bench,
`docs/research/2026-12-20-link-and-post-sounds/bench.html`; its README holds the owner's hearing.

## 1. What the owner decided

1. **The tap is Chit** ("I like chit/stamped, default slider values"): a click at 2800 Hz, Q 7, peak 0.12, 16ms, in
   the glass set's script, at no trim.
2. **The landing is Stamped, at the bench's opening values**: air swept up, then a rubber stamp. Weighed on the bench:
   Swish, Away, Thrown, Into the slot, Tube and Knocked in.
3. **The sound is on the outcome**, the post landing, never at the press ("Whoosh on the outcome is right").
4. **Another player's post that slides in takes the same sound** as one's own: both enter with the same 220ms slide.
5. **No caption**, for one's own post or another's (decision 13).
6. **The post appears on the stamp** ("Your rec makes sense"), 224ms after the sound starts, not as the air starts or
   after the sound has ended.
7. **Send's press plays the board's click.** The click, the air and the stamp are not too many: one is the action, the
   others its outcome.
8. **A board button clicks where a 2003 board would have loaded a page for it** (rule A, "A is right"); section 3.
9. **The "N new posts" bar clicks, and nothing lands** ("Click only"): its posts appear at once with no slide.
10. **Posts close together share a stamp** ("Agree with rec"): a post that comes while a whoosh is still building
    appears on that whoosh's stamp; one that comes after the stamp starts a whoosh of its own. Weighed: one voice
    restarted, which cuts the earlier post's stamp before it lands; every post layered; a queue, which holds the tenth
    of a burst back nearly three seconds.
11. **Under reduced motion, the stamp alone**, and the post appears at once with it ("Agreed"). This is the glass's
    rule: "with motion off or reduced, only the seat is heard" (`docs/plans/2026-12-14-glass-sounds-design.md`, decision 7).
12. **A new thread and a spin**: one click at the press, which covers the move to the new thread, and the still stamp
    when the thread shows its opening post. **An edit**: the click at Save, and no stamp ("we don't need a landing
    sound for an edit").
13. **Every glass text link press taps** ("Agree with rec"), a link that leaves the glass for the board included, except
    a link to another site. The glass's stacking rule already says a leaving pane layers under the press that dismissed
    it (glass sounds design, decision 6).
14. **The interface bus** ("Yep interface is right"), under Interface sounds, with the board's click: the press and its
    outcome stay under one switch. A new player has Interface sounds off, and hears neither until they turn it on.

## 2. The glass link's tap

A new glass cue, `link`, in the hand voice, varying by nothing, uncaptioned, as every cue a press makes is. It plays at
the press of a text link in a glass page's content column (the `main` of `engine/ui/glass/Page.tsx`): a `GlassLink`, a
router `Link` drawn there, and a link in words the column renders. One listener on the column hears every such press,
so no screen marks its links and a link added later sounds without a change.

A press taps when it is a plain click (no modifier, the main button; `plainClick` in `engine/ui/glass/keys.ts`) or a
keyboard activation, of an `<a>` with an address on this site, that is not `aria-disabled` and is not inside an element
marked `data-kb-cue`. A control that sounds a cue of its own carries that mark: a `GlassButton` drawn as a link, a
`Tabs` tab drawn as a link. The menu bar is outside the column; its tabs and strip already sound, and its Back to the
board plays `menu.back`, unchanged.

After the tap, the glass sounds as it does today: a screen's pane layers over it when the screen arrives, as over a
tab's note, and `menu.back` layers under it when a link leaves for the board.

Weighed: a cue in `GlassLink` alone, which leaves the column's plain links and its words' links silent (the owner chose
every link); and a prop on each link, which a link added later forgets.

Divided World names `link` as `glass.link`, a file the glass set's script writes (`link.wav`):
`s.click(0, 2800, 7, 0.12, 0.016)`. It is far quieter than the set's loudest file, so the set's one constant does not
move and no other file changes. Its slot is `glass('link', 'Link tap')` at `GLASS_LEVEL`.

## 3. The board button's click

The board's click (`docs/plans/2026-12-16-board-click-design.md`) plays today for every move the board starts. A press
of a board button that loads (rule A) now plays it too, at the press, in the same group (`board.navigate`, one voice,
5ms fade, no caption), with the same key (`ui.boardSounds.navigate`).

**Which buttons load.** A `BoardButton` drawn as a `<button>` clicks unless it says `press="quiet"`. One drawn as a
link (`to`) does not click itself, since the move it starts clicks; one drawn as a span is no press. A disabled or
`aria-disabled` button does not click. The audit of today's buttons, by what a 2003 board would have done:

| Loads (clicks) | Quiet |
| --- | --- |
| Send, Save (an edit), Start thread, a spin's submit, Search (the banner's and the screen's) | the editor's formatting toolbar, Embed and Keep as link (they change the words in the box) |
| Quote, Quote the selection, Edit, Spin thread, Report, Start a thread, Write an apology | Add a poll, Add option, Remove (an option), Remove poll (they build the form) |
| Preview, Cancel (an edit, a spin, Quote someone), History | a video's Play |
| Follow and Unfollow, a poll's Vote and Withdraw, Show older ballots | the frame's Boards menu (a menu on the page) |
| the "N new posts" bar, the board's Show, Try again, an Appeal's opener | the modal's Close |
| | the front door's sound switch |
| | the portrait cropper's buttons: it is a glass screen (`/characters/edit`), so the board's click is not its sound |

A post's foot has no Reply button: the quick reply sits at the thread's foot, and its Send is the press.

**A press covers the move it starts.** In 2003 a button was one form post and one page load: one click. Where a press
starts a move, the press's click is the move's:

- A move started before the press's task ends (a search's submit, the new-posts bar's link) is not clicked by the
  move: the press marks itself, and `navClicks` answers `false` while the mark stands. The mark is cleared when the
  task ends.
- A move a press starts after the server answers (a new thread, a spin, a reply whose page is not loaded) is asked with
  `navigate(to, { clicked: true })`, which `MoveStart` carries as `clicked`, and `navClicks` answers `false` for it.

**The cropper**: a glass screen drawing board buttons is a gap of its own; it is left quiet here and filed as a
follow-up.

## 4. A post's stamp

**The sound.** Stamped: 280ms. Air swept from 500 to 4200 Hz at Q 1.2 over its first 224ms, loudest at 45% of that;
at 224ms the stamp, a sine falling from 170 to 58 Hz over 0.16s, a 50ms burst of noise low-passed at 700 Hz and a click
at 1300 Hz, each at the bench's landing weight of 70%; brought to the board click's peak, then through the click's card
(22 kHz at 8 bits). Its still render is the stamp alone at time 0, at the same constant. Both are files of the board's
set, written by `instances/divided-world/ui/sounds/board/make.mjs`, and play at `LAND_LEVEL`, a knob of their own (-3
dB against the click, the bench's opening level, for the owner to set by ear).

**The interface.** `InstanceUi.boardSounds` gains `land?: { key, still, leadMs }`: the full sound's key, the still
render's, and how far into the full sound the stamp falls (224 for Divided World). The engine knows nothing of the
sound but that number.

**When a post lands.** In a thread, at the foot of the last page:

- one's own reply, when the server accepts it (`posted` in `engine/ui/thread/Thread.tsx`): the press clicked; this is
  the outcome. A refusal or no answer lands nothing; the refusal line speaks for it. A reply found after no answer
  lands then.
- another player's post heard live, when it is released to slide in.

Not here: posts shown from the bar (decision 9), an edit (decision 12), a page read, a post shown on a page opened
later, a reaction, a card's play.

**How posts share it** (decision 10), one rule in a pure module, `engine/ui/thread/post-landing.ts`. With motion: a post
that lands while a stamp is still ahead joins it and appears at that stamp, with no sound of its own; otherwise it plays
the full sound now and appears `leadMs` later, and that stamp is now ahead. Under reduced motion: a post plays the still
render and appears at once, unless a stamp is ahead (it appears at it) or one fell less than `leadMs` ago (it appears at
once, with no sound). At most one stamp a `leadMs` window, however busy the thread.

**When nothing is heard, nothing waits.** Where the instance names no `land`, or the interface bus is off, a post
appears at once, as today, and nothing plays.

**A new thread, a spin, and a reply on another page** (decision 12): the press clicked; when the server answers, the
form says the thread it made is to land (`expectLanding(thread)`, in `post-landing.ts`) and moves there with
`{ clicked: true }`. The thread, when it first shows that thread's page ready, takes the expectation and plays the still
render once. The expectation is in memory, taken once and forgotten after 15 seconds, so Back, Forward and Refresh never
replay it.

## 5. What the rules ask

- **KayfaBB never knows which instance it runs.** The engine holds the cue name `link`, the `boardSounds.land` shape,
  the press rule and the landing rule. Divided World names the files, their levels and the stamp's 224ms.
- **A response never proves a private fact.** Nothing is sent and nothing is a response. A stamp is played from a
  public Act that has already reached the reader's thread; one's own and another's are the same sound, in the browser of
  the reader alone. The hold is local to the reader.
- **The fiction may lie; the log never does.** The sounds claim nothing.
- **No player is ever stuck.** No state is added. A post held for its stamp appears within `leadMs`.
- **An accessible path costs what the obstacle costs.** No obstacle is added. A reader who reduced motion hears the stamp
  with no wait. No caption: the owner's decision 5, which departs from the glass's rule that a sound nobody pressed for
  is captioned, because the thread's polite live region already says "New post by <name>" for every post that arrives.
- **Weigh a design at the scale of a busy instance.** A busy thread hears at most one stamp each 224ms (section 4), with
  one timer for the thread. The link tap is one listener on the glass column, not one per link.

## 6. Open

- The portrait cropper draws board buttons on a glass screen and sounds no glass cue (section 3): a follow-up issue.
- A link in a post's words written as a full address of this site leaves the app (the board-click design's Open); it
  stays as it is.
