Record, written 2026-12-19.

# As it landed: a plate and a ring around the whole row (design)

Issue #2002. The owner, 2026-12-19: the frame "going only around the post content area is a bit of an antipattern since
post effects can take the entire row"; the chamfered border "sort of just gets in the way of appreciating/understanding
the play as it looked at the time", as do the strip's lines, and "Nothing you do to this post is saved" is "a bit odd
because it's board-styled and not glass, even though it describes a state depicted in glass".

The plan is `docs/plans/2026-12-19-moment-plate-plan.md`. The mockups the owner chose from are the pictures in
`docs/plans/2026-12-19-moment-plate-pictures/`: the real pages, restyled in the browser.

## 1. What is wrong today

- The ring is placed over the content area, and several layers are drawn over the whole row (a card's row cover, a
  fill layer, the landing's flood), so the frame surrounds less than the moment draws.
- Under a row cover the frame vanishes. In a moment of an It's Curtains play, the shut curtain covers the ring, the tag
  and the strip, and everything in the row is inert: nothing on the post says it is a moment, and Reset and Back to now
  cannot be reached until the curtain is opened (`today-curtain-shut.png`). The same holds in a live ORIGIN box opened
  to As it landed.
- The chamfers cut into the play as it looked, and since 2026-11-21 everything the moment draws is clipped to them,
  which a live post never is.
- The tag covers the post's date. The strip is board small print about a state the glass draws.
- As it landed in the Lens breaks onto two lines while it loads, because its loader stands beside its label.

## 2. Decisions

Each was put to the owner with alternatives; the owner's choice is first.

### 2.1 The frame: a plate over the row, inside one ring

A glass bar, the **plate**, stands on top of the row, and one square ring in the play's ink surrounds the plate and the
row together (`plate-curtain-shut.png`, `plate-curtain-open.png`, `plate-phone.png`). The plate holds the label ("As it
landed"), the moment's time, Reset, Back to now and one line: "Nothing you do here is saved." The date bar, the words
and the foot are not covered by anything of the frame.

The plate is in the post and outside the row: a row cover makes every cell of the row inert
(`engine/ui/thread/cover.tsx`), and the plate's controls are the moment's way out. It takes its own height in the page.
The ring is drawn outside the row's edge, so no row layer covers it. The plate is flush to the ring on three sides: the
ring's box is the plate and the row, not the article (whose top carries the 4px spacer between posts, the gap in the
first mockup).

Weighed and not taken:
- **A.** The ring with the tag left on the date bar and the not-saved line as a caption in the foot. **B.** The ring
  with the foot replaced by the plate. Both put the controls inside the row, where a curtain covers them (the owner:
  "the curtain itself will cover it up").
- **C.** Corner brackets and a tab hung above the row. **D.** The ring and a tab hung above. The tab covers the post
  above.
- **E.** The plate under the row. On a phone the Lens sheet, which opens with the moment, covers it.

### 2.2 The page does not jump

When the plate appears the page scrolls by the plate's height, and scrolls back when it goes, so the row stays where
it was on screen (the owner: "so the page doesn't visibly jump when toggling between past and present"). The one case
it cannot cover: a moment closed after the reader has scrolled to within a plate's height of the page's top, where the
row moves up by what is left.

### 2.3 What the strip said

The plate keeps only "Nothing you do here is saved." What became of the play, "Also on the post then: …" and "What else
was on the post then wasn't recorded." move to the Lens, under the pressed As it landed in that play's row. A moment
shows only while its Lens is open (closing the Lens ends it), so the Lens is always there to say them. Not taken:
everything on the plate (it wraps to three lines, and the layout shift grows), and everything in the Lens (the
not-saved line can be scrolled off a phone's sheet while a reader scrubs).

### 2.4 The action row is unavailable

While a moment shows, the post's foot (Quote, Spin thread, Edit, History, Report, and any open panel) is inert and
dimmed. The owner: "The buttons fail to accurately describe what they would do on a Moment anyway - an
edit/quote/report/etc would apply to the post as it stands today, not during the moment. So the option should be
clearly unavailable". It also makes the plate's sentence true of everything inside the ring, which the glass's copy
must be. It keeps its place and height. Not taken: hiding it (a second change of height), and leaving it live with a
narrower sentence.

### 2.5 No mask

The moment's own clip is dropped. A moment draws as the live post did: an effect may leave the content area where that
is the joke, AdFlock's windows hang past the row, the thrown card enters from outside, and row layers are cut to the
row's corners as they are live. The plate stands above all of it, so its controls stay pressable whatever crosses it.
Not taken: cutting everything to the new ring (AdFlock's overhang and the card's flight would be cut, so those plays
would differ from how they looked), and a square cut at the content area (it lines up with no frame a reader sees).

### 2.6 The other places the frame is drawn

- **A live ORIGIN box opened to As it landed** (`plate-origin.png`): the ring around the whole box, the plate above its
  band, outside the box's row.
- **A rewind's present** (`plate-present.png`; "The present", "Back to the rewind"): the same ring and plate, with no
  Reset and no not-saved line, and its foot stays live, because it is the post as it stands now.
- **Stick Around's view**: the ring around the view's post box, the plate on top of it. A moment is there only if it was
  showing when the hold took over; it could not be staged for a picture.
- **A play-spun ORIGIN box, whose content the moment is**: the plate above the band, with no ring (the box frames it)
  and no Back to now. Reset moves from the band to the plate, the band no longer says "as it landed", and the box's
  foot keeps only the facts about the play. Not taken: leaving it for an issue of its own, and restyling the foot's
  strip as glass with nothing moved.

### 2.7 A held post

The cyan ring in the first mockups is Stick Around's hold frame, not a ring of the Lens. On a held post the moment's
ring replaces the hold's while the moment shows, and the hold's returns on Back to now; the hold still shows in the
post's marks and the Lens. Not taken: both rings (the stack of borders this design removes), and the hold's ring with
only the plate (the frame would lose the play's ink).

### 2.8 The Lens's loader

As it landed, while it reads, shows the loader alone, centered, with its label hidden and its width kept, as the
glass's buttons do (`engine/ui/glass/parts.css`). The owner: "it breaks the button to two lines, has been bugging me
for weeks". The rule that puts the two side by side is shared with Take back, which gets the same fix. The Lens's tabs
keep theirs.

## 3. The rules

- **An effect fills the post, border to border.** Unchanged, and CLAUDE.md is not edited: the rule says what an effect
  fills, and this design changes what the moment's frame surrounds. Each place that shows a post in a bordered box now
  also says where a moment's plate and ring go there.
- **The fiction may lie; the log never does.** The plate is glass, plain, never in character. With the foot inert,
  "Nothing you do here is saved." is true of all the ring holds.
- **No player is ever stuck.** The inert foot is the one state added to a post. It ends by Back to now on the plate, by
  As it landed pressed again, and by closing the Lens (Esc), each on the screen where the state shows. The plate is
  outside every layer that makes the row inert.
- **An obstacle blocks only what it sits on.** The frame covers no word. The plate and ring take no press but the
  plate's own buttons.
- **An accessible path costs what the obstacle costs.** The plate is a labeled group, first in the post; its buttons
  hold the glass's contrast and focus. The ring is a drawn line and takes `CanvasText` in forced colors. The inert foot
  leaves the tab order, as it leaves the pointer's.
- **A response never proves a private fact.** Nothing is read, sent or timed that is not today.
- **KayfaBB never knows which instance it runs.** All engine, but Stick Around's view and its hold ring, which are
  Divided World's and read the engine's mark on the framed box.

## 4. How it lands

Dark behind one engine flag, `moment-plate`, over five PRs, because the frame is one shared component and the thread,
the ORIGIN boxes and the Lens's lines would each show half of it alone. The loader is a PR of its own, live when it
merges. No PR puts the inert foot in one PR and its way out in another.

Two laid acceptance tests change in the PR that first draws the plate in tests (the flag is lit there): the tag-shake
test of the row-corners plan is removed (there is no tag), and the front door's moments test finds the post's words in
the post and not in the "As it landed" group, which is now the plate. Both are amendments, and that PR waits on the
owner.

## 5. Open

- Scroll correction inside Stick Around's view, whose box scrolls and not the page: not designed; the plate there
  takes its height with no correction.
- A row effect that leaves the row upward (AdFlock's overhang, the thrown card) crosses the plate. The plate is drawn
  above them; whether that reads well was not pictured.
