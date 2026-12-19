Record, written 2026-12-19.

# The Lens wears its marks: design

A restyle of the Lens (`engine/ui/cards/Lens.tsx`; `docs/plans/2026-10-31-marks-and-the-lens-design.md`, section 2),
designed with the owner on 2026-12-19 from the owner's mockup. The Lens is in the glass, plain and out of character.

**Why.** A tab says its card's name, so three cards overflow the dock's tab row. The open tab can be cut off by the
fade, and then the open card's name is nowhere in view. The tabs also look unlike the marks the reader just pressed.

## 1. The tabs are the marks, larger

**Decided: a tab draws its kind's mark, with no words on it** (the owner's pick of three drawn treatments, "C, full
marks"). Each tab has the card's icon, the border in the ink its mark has, and what the mark says of the kind:

- the play count, `×3`, when the mark would show one;
- the spent look (gray border, gray icon) when every play of the kind is over.

The open tab is filled with a tint of its ink, as an open mark is, and keeps the bar along its lower edge.

Weighed:
- *Quiet*: gray hairline tabs, the open one underlined. Closest to the first mockup. Rejected because the tabs would
  not read as the marks, and an underline alone is a weak sign of which tab is open.
- *Ink only*: the ink border and the fill, with no count and no spent look. Rejected because, with the names gone, the
  count and the gray are what tell a reader which tabs still matter before pressing one.

**Decided: three of a mark's signs stay off the tab.** The progress edge and the gold notch are said in words in the
open tab (its State and its controls). The corner sign compares a play with the post it is on, so it belongs on the
post; a play's row already says "More reactions than the post".

**Decided: the two kinds with no icon use their mark's art.** A live card back's tab draws the back's cloud, and the
visit's tab draws the stopwatch with the face its mark has. The time left stays on the mark: the visit's tab says it
in words.

**This is the Lens's own exception to the glass's tab.** A glass tab's current mark is "never a fill"
(`engine/ui/glass/tabs.css`). These tabs stand for marks, and an open mark is filled, so the Lens's tabs follow the
marks. `Tabs` elsewhere is unchanged.

**The name is still the tab's name.** A screen reader hears each tab as its card's name, as today. The count and "all
ended" are the tab's description, so a reader hears what the look says.

## 2. The open card's name is a heading

**Decided: the tab's content starts with a heading, the open tab's name** (a card's, "Card back", or the visit's, "On a
visit"), in the display face, above the card's line. It is in the scrolling body, so it scrolls away with the rest and
the filled tab still says which card is open. The All grid draws no heading: it lists every name itself.

## 3. "All (n)" only where the tabs do not fit

**Decided: kept as it works today, with its measure corrected.** The button already shows only when the row overflows;
with name tabs three cards were enough. Its measure reads the row as All has narrowed it, so All can hold itself on the
bar once shown, even where the tabs would fit without it. From now on the tabs are judged against the room the row has
with All gone. The grid keeps its names, so it is also the key to the icons.

**#907 goes in the same plan.** A float being placed forgets where its tab row was scrolled, so the open tab can stand
out of view. All arriving on the bar also seems to narrow the row after the open tab was centered in it, which cuts the
tab's end off, on a phone too. Fewer rows will scroll, and those that do are the ones with the most cards.

## 4. A form names its own panel

**Decided: a report or an appeal has no tab.** It is one panel with nothing to switch to, and it has no card, so a tab
could only hold words. Its name becomes the heading in the bar, where every other glass dialog has its title. Focus
goes to the panel, and the panel is busy while the form's facts are read, as the tab was.

## 5. The controls stand in a box

**Decided: where the open card has controls, its State and its controls stand together in a bordered box labeled
"Controls"** (the owner's mockup), between the card's line and Who. The box is a `fieldset` with a `legend`.

**Decided: a card with no controls has no box** (the owner's answer). Its State stands as plain text in the same place.
Most cards have none, and a box labeled "Controls" around a status would be untrue. So the box always means there is
something here to press. The cost is that the box goes when a card's controls go (an ink washed off); its State stays.

Weighed: *a box on every card*, labeled "Right now". The layout would never change, but the box would no longer say
anything, and most cards would gain a border round one line.

## Masks, ways out, layers

- **Masks.** Nothing new is sent or read. The count and the spent look are what the post's marks already show everyone.
  A live back's tab is the same for every back and every reader, its setter included.
- **Ways out.** No state is added. A form closes by Esc and × as now, and the grid by its button and Esc.
- **Layers.** All of it is engine. Cards' icons and inks arrive by `CardUi.art` and `CardUi.tag`, as they do now.

## Open

Nothing.
