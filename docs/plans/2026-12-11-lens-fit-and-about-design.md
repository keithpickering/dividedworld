Record, written 2026-12-11.

# The Lens: Who opens when it fits, and each card says what it does

Two changes to the Lens (`engine/ui/cards/Lens.tsx`; `docs/plans/2026-10-31-marks-and-the-lens-design.md`, section 2),
designed with the owner on 2026-12-11.

1. **Who opens when it fits.** Who (the plays section: "3 plays · Gloomba, Pipewrench, Mrs. Hooligan") starts folded on
   every Lens today (`useState(false)`, `Lens.tsx:1047`). From now on it starts unfolded on a tab whenever its rows fit
   in the Lens body without the body scrolling.
2. **The card's line.** At the top of the body, under the tab bar and above State, the open tab's card says in one
   sentence what it does: its `CardUi.summary`.

The Lens is in the glass (`docs/plans/2026-10-29-two-worlds-design.md`). Both changes are plain and out of character.

## 1. Who opens when it fits

**Decided: open while a play is live (the owner's answer on #1591, 2026-12-12, replacing "measured once per tab").**
When a card tab is first shown in a Lens, Who is unfolded if any of the kind's plays is up now: the plays Who draws
under "Up now" (`inForce`, or held by the moment the box shows). Where every play of the kind has ended, Who starts
folded. That default is set once, when the tab is first shown, and a play that arrives or ends later neither folds nor
unfolds it under the reader. Nothing is measured.

Why the measure went: the Lens's body already scrolls, so a tall tab costs the reader nothing a scroll does not fix.
Measured in a browser, the tab was decided before the card's own view (its State and Act, loaded with the card)
arrived, so the same post at the same size could open Who and then scroll on a first open and fold it on the second
(#1613). And a measuring pass that drew rows only to fold them fetched for them (#1598). Both go with the measure.

Weighed:
- *Measured once per tab* (the first decision): Who drawn unfolded, the body's `scrollHeight > clientHeight` read
  before paint, and Who folded where it would scroll. Built in #1591, then dropped on the owner's answer, for the two
  reasons above.
- *A count threshold* (unfold at N plays or fewer): predictable, but a narrow phone sheet would still scroll, and a
  tall screen would waste room. Rejected.
- *Measuring continuously*: the most faithful to "fits", but Who would fold and unfold under the reader's pointer as
  content changed. Rejected.

**Decided: the fold state is per tab.** Today one `unfolded` is shared by the whole Lens. From now on each tab sets its
own default the first time it is shown in the Lens, and a reader's press on a tab's Who holds for that tab until the
Lens closes. A tab with a live play opens unfolded, and a tab next to it whose plays have all ended stays folded.
Weighed: *the reader's press wins across tabs* (today's behavior after the first press). Rejected because it would make
one tab's choice fold another tab that fits.

**Decided: only Who.** Ended plays keep their compact one-line rows (`EndedRow`), and Who's default does not depend
on them. Weighed: *also unfolding every ended row whenever Who opens*. Rejected because those rows were made compact
so that history wouldn't crowd the plays that are up now, and a full row is one press away.

*(Record, superseded by the owner's answer above.)* The measure includes the card's line (section 2), State, Act and the
Report foot, which is everything the body holds. It is taken after the float has placed itself: the Lens's layout
effects run after those of the `Float` it renders, so the body's `max-height` is already set.

## 2. The card's line

**Decided: `CardUi.summary`, made required.** Every Divided World card already has a summary ("what the card does in
one sentence", the line on the face of a large card in the hand, `Hand.tsx`, `Postcard.tsx`). The field becomes
required on `CardUi`, so another instance's cards supply it too. The engine's fallback to the first sentence of
`describe` (`defaultView`, `plays.ts`) goes with the optional field.

**Decided: summaries are rewritten so that any reader can read them.** About thirty-five summaries speak to the caster
("Set face down on your post", "Used on your own character", "Splats a post in your ink"). That works in the hand and
reads wrong in a Lens on another player's post. Each is rewritten once, for both places. The owner's rule for the pass
is not to over-explain. A "your" that adds nothing is dropped ("in your ink" becomes "with ink", because the player
played the card). A neutral pronoun or "its player" is used only where the sentence needs it to say whose post or
character it is, or who is paid. Weighed: *a separate Lens-only field*. Rejected as two lines per card to keep in step.
The exact lines are in the plan, Task 1. The owner approves them in review.

**Decided: a live card back says how backs work.** A back's tab can't show its card's summary, because that would
reveal the card. A live back (and one taken back, which never showed its card) shows the engine's own line, the same
for every back: "A card set face down. It shows itself if something on this post springs it." The owner chose this
over showing no line on backs. A sprung back's tab shows the summary of the card it turned out to be, which is public
once it has sprung (`tabCard`, `Lens.tsx`). The owner's approved wording said "when". The plan says "if", because a
back that is taken back or runs out never shows itself, and the glass never bluffs.

**Where it shows.** It is the body's first content, under the tab bar, on a card's tab only. The visit's tab, the
report and appeal forms, and the All grid have no card, so they draw no line. It reads in the glass's secondary text
color (`--kb-glass-text-2`, as `.kb-lens-ends`), at the body's size and weight, held to the forum's contrast like any
glass text. It is a paragraph inside the tabpanel, so a screen reader meets it first after the tab's name.

## Masks, ways out, layers

- **Masks.** The line is fixed copy chosen by the tab's kind, and a live back's line is the same for every back. The
  fold decision is read from the layout of what the Lens already shows. Nothing new is computed from a private fact.
- **Ways out.** No new state. Who stays a disclosure the reader can press either way.
- **Layers.** The engine draws the line and holds the back's line. The instance's words arrive through `CardUi.summary`,
  an interface that already exists and is now required.

## Open

Nothing.
