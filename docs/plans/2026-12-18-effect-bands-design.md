Record, written 2026-12-18.

# Effect bands: a visual order between kinds of effect

Issue #1828. A Present For You whose box holds Whoops! (or any salty card) plays Steel Chair's smoke puff from the box's
mouth as it opens. The gift then lands on the post, and its splat paints over the puff, so the smoke looks like it is
behind the ink. The owner's reading: stacking by play order is right for plays of one kind (a second splat over the
first), but between kinds of effect there is an intuitive visual order of its own. Smoke is above everything but a
curtain, whichever card drew it.

The design was settled with the owner on 2026-12-18 in three questions, each recorded below with its alternatives.

## 0. How effects stack today

`nestOrder` (`engine/ui/cards/Effects.tsx`) wraps each card's effect around the post's words, and an outer wrap paints
over an inner one. A few card flags move a card to a fixed place:
- Innermost: `redraws` (Console Slog), then the cards that write a tail (You Were Saying?).
- `beneath` (Graffiti): under every other effect on the words.
- `takeover` (Stick Around): outside them.
- Over the whole row: `coversRow` and `fillsRow` (It's Curtains, Tune It Out, Hot Box, Adflock), ranked by the
  instance's `rowOrder`. The fold (`foldsRow`) is outside all of them.

Every other effect on the words stacks by play order. Each card places its pieces with z-indexes of its own (Present's
layer 1, Whoops! 50 and 60, Graffiti 2, the foil and the sky -1), each inside its own wrap, so a z-index orders a
card's pieces against each other and never against another card's. The gift is played after the present, so its wrap
is outside, and the whole of the splat is over the whole of the present.

## 1. What gets a rank: each piece, by a named band (owner's choice: B)

Several cards draw more than one kind of thing:
- Present For You: a box, a lid that leaves, then confetti, smoke or a fizzle.
- Steel Chair: a dent in the words, then a chair on the floor, and an extinguisher's smoke.
- Glitter Bomb: settled flakes, then falling flakes.
- Heads Will Roll: a sky under the words, then the heads over them.

"Smoke goes over everything" is a rule about smoke, not about Present For You.

- A. One rank for each card: an instance list like `rowOrder`. It is simple and has a precedent, but all of a card's
  pieces share the rank, so Present's box and its smoke cannot stand in different places.
- **B. A named band for each piece (chosen).** The engine defines a short fixed list of bands, ordered bottom to top
  and named for what a thing physically is. Each piece of a card's effect says which band it is in. Within a band, play
  order still decides. The engine knows only the bands, never the cards, and the instance puts each piece in a band.
- C. Pairwise rules ("smoke beats splat"): exact, but the rules grow with each pair of cards and can contradict each
  other.

## 2. The bands, and every piece in them (owner's choice: the table as proposed)

Bottom to top. Within a band, a later play's piece lands over an earlier one's.

| # | Band | What it means | Pieces in it |
|---|---|---|---|
| 1 | `ground` | under the words | Feelin' Fab's foil and starbursts; Heads Will Roll's sky; Glitter Bomb's settled flakes; Console Slog's terminal, where it is a layer of its own under the redrawn words |
| 2 | words | the words and whatever lives in the line with them | the post's words; Steel Chair's dent; Autocorrect's tape; THIS's highlight; Laugh Track's places; You Were Saying?'s tail; Jimmy Wails's carousel; Whodunnit's closing line |
| 3 | `surface` | things on the post's face, flat to it | Whoops! ink; Graffiti's wall (lowest in the band, as `beneath` keeps it now); Kick Me's sign; THIS's drawn note; Present For You's box |
| 4 | `thrown` | solid things in front of the post, flying or at rest | Steel Chair's chair, on the floor too; Present's lid as it leaves |
| 5 | `air` | what floats in front of everything solid | Present's smoke puff and fizzle; Steel Chair's extinguisher smoke; Glitter Bomb's falling flakes |
| 6 | `reach` | what a reader catches or presses, over everything the engine lifts (the owner, #1911) | Heads Will Roll's heads |
| 7 | `screen` | the medium the post is seen through | Time Machine's tape: scanlines, tracking line and read-out |
| — | the row's layers | unchanged, ranked by `rowOrder` | Hot Box, Adflock, then the covers (Tune It Out, It's Curtains), then the fold |

The words are not a band the engine draws: they are the content area's own flow, and every piece in the table's
words row stays where it is today, in the line or in the flow under it. The engine draws the other six.

Present's confetti is thrown on one canvas for the page (`instances/divided-world/ui/confetti/canvas.ts`), above every
post, because it leaves the post. It stays there: above every band is what `air` asks of it.

The owner's three calls on the table:
1. **Stains and stuck-on things share one band** (`surface`). A splat thrown after a Kick Me sign covers the sign, and
   a sign taped after the splat sits on it. The alternative (stains always under stuck-on things) was not taken.
2. **Time Machine's tape is over the smoke** (`screen` above `air`): the whole post is watched as a recording.
3. **Steel Chair's chair stays `thrown` once it lies on the floor**, so it always stands in front of a splat.

## 3. How a piece gets into its band: engine-owned band layers (owner's choice: B)

- A. A z-index on each piece: the engine hands each effect its band's number plus a play-order offset. It is the
  smallest change, but it holds only while no wrap above a piece starts a stacking context of its own, and Steel
  Chair's dent, Time Machine and the foil all use CSS that does. One stray `filter` traps a card's pieces under its
  neighbors again, so it would need a check that fails the build on one.
- **B. The engine owns one layer for each band (chosen).** In each content area that holds a piece, the engine draws
  the band's layer, an empty absolutely placed box over the whole area at the band's z-index. In it, the engine gives
  each piece a slot of its own, ordered by play order, and the effect renders the piece into its slot (a React
  portal). A piece is never inside another card's wrap, so no card's CSS can trap it. The content area is still the box
  every piece fills ("An effect fills the post, border to border"), in a thread, on the front door, in the ORIGIN box
  and in a moment alike. Presses and keys reach the card's code through the portal as before.

### 3.1 The layers and the slots

- A band's layer is a direct child of the content area, `div[data-kb-band="<band>"]`. It is made when the first slot
  of that band is asked for in that area, and taken away when its last slot is dropped, so a post with no effect
  outside its words has none. It fills the area (absolute, inset 0), takes no pointer, and carries the band's z-index:
  `ground` -1, `surface` 10, `thrown` 20, `air` 30, `reach` 37, `screen` 40. The words' own positioned pieces sit below 10
  (`.kb-postbit-text > *` is 2), so `surface` is over all of them.
- What the engine lifts over a post's ink (`data-kb-over-ink`: the reactions row, the ORIGIN box, the History button, a
  moment's tag) stands at 15, over `surface` and under `thrown` (#1911, the owner's answer of 2026-12-18). Graffiti's
  Draw tile carries the mark and keeps a level of its own, 11, between the same two. A stain or a sticker never hides it, as before the bands. What is in front of the post (a chair, a head,
  smoke, falling glitter) and the tape pass over it. A moment's ring, tag and list stand at 16, one over what is lifted,
  as they stood one over it before.
- The ORIGIN box is the exception: it stands at 35, over `air` and under `screen` (the owner's answer on #1911 of
  2026-12-18). Falling glitter over the box while the opening post's rainbow is under it would read as a fault, so what
  falls or is thrown on the opening post (glitter, a chair, a puff) passes under the box, as the post's ground does. The
  tape is the medium the post is seen through and stays over it.
- What a reader catches or presses on the post stands over the box: the `reach` band, at 37, over the box (35) and under
  `screen` (the owner's answer on #1911 of 2026-12-18). Heads Will Roll's heads are the post's reactions row while the card
  is on, and they orbit the area's center, where the box stands, so in `thrown` they would be hidden and unpressable there.
  The acceptance amendment `amendments/01-effect-bands.acceptance.test.tsx` names the sixth band.
- The content area is the stacking context the bands compare in: each element marked `data-kb-content-area` is
  positioned and isolated (`isolation: isolate`), so `ground`'s -1 lies over the area's own background and under its
  words, and never behind the next post. Where an area is already positioned, this changes nothing of its layout.
- A slot is `div[data-kb-band-slot]` in its band's layer, filling it, taking no pointer. A piece that takes presses (a
  head, the Kick Me sign if it has a control) sets its own `pointer-events`. Slots carry no z-index: their order in the
  layer is their paint order. The order is: `beneath` slots first, then by the play's `playedAt`, then the play's id,
  then the piece's name. Asking twice for the same band, play and piece gives the same slot, counted, and the slot goes
  when it has been dropped as many times.
- Nested areas: an ORIGIN box inside a post's words is an area of its own, and a piece in the box finds the box's area
  (`bodyOf` already does, `engine/ui/cards/body.ts`). A host in a row's layer or cover has no area (`bodyOf` returns
  null) and uses its own element as before.
- Where there is no content area (Stick Around's lifted view, History), the slot is made in the effect's own host
  element, which the card already positions. The order and z-indexes are the same.
- A takeover that moves the words without remounting them (Stick Around lifts their element into its view with
  `appendChild`) says so through the engine's `BandPlace` context, whose value it changes when it moves them (#1910,
  the owner's answer of 2026-12-18). `useBand` reads it, and when it changes it moves the slot it holds, the same
  element with its holds, into the band's layer of wherever the host now stands: the host's own element in a view
  with no area, the area's layer again once the words are home. The piece in the slot is never remounted, so a
  canvas keeps its pixels and a reader's unsaved scrubbing. A host moved by nothing that says so is not followed.

### 3.2 What a card does

A card that draws a piece outside the words asks for its slot with `useBand(host, band, key)` and renders the piece
into it with `createPortal`. `key` names the play (`play`, `at`) and, where a card draws two pieces of one play in one
band, the piece. `beneath` is passed by Graffiti. The card drops its own z-indexes between pieces of different bands;
z-indexes inside one piece (Steel Chair's nearer chair over a farther one) stay the card's.

A card whose plays on a post share one world asks for one slot for all of them with `useSharedBand(host, band, plays,
piece?)` (#1912, the owner's answer of 2026-12-18: a reusable ability, since future effects may work this way too).
The slot is keyed by the earliest of the plays (by `playedAt`, then id) when the first is given, so it stands among
other cards' slots where that play does, and it is kept for the effect's life: a play that comes later, runs out or
is reversed never moves it, since moving it would draw the whole world again. Steel Chair is its first user: its
chairs share one physics run and stand over each other by depth. The cost is in the order between cards: a chair
played after another card's `thrown` piece, where an earlier chair is on the post, stands where the earliest chair
does, behind that piece. The chairs among themselves still stack by depth.

### 3.3 What is not changed

- `nestOrder` keeps the words' wrapping: what redraws, writes and wraps the words is unchanged, and so is the cover
  contract (`An obstacle blocks only what it sits on`): what a cover covers is said by the card's cover model, never
  by where its picture is in the page.
- The row's layers, `rowOrder`, the fold and a play's landing (`Landing.tsx`) are unchanged. They are above every band.
- No Act, no setting, no payload, no Realtime event changes. No state is added that a player, a character or a post can
  be put in.

## 4. Tab order and assistive tech

A piece portaled into a band layer moves in the DOM: `ground` stays before the words if the layer is the area's first
child, and the other bands follow the area's flow. A piece that takes focus (Heads Will Roll's heads, Whoops!'s and
Graffiti's hold-to-scrub controls are the kit's, not the piece's) is then reached after the post's words and its
signature, in band order. That is the order a reader meets them in, so it is kept. The engine puts `ground`'s layer
first in the area and the other four after its flow. Every decorative piece stays `aria-hidden` as it is today.

## 5. The rules

- **The layers.** Bands, layers, slots and `useBand` are engine (`engine/ui/cards/effect-bands.ts`), naming no card. Which
  band a piece is in is the instance's, in each card's effect.
- **An effect fills the post, border to border.** A band layer fills the content area, so every piece still fills or
  is placed against the bordered box it is shown in.
- **An obstacle blocks only what it sits on.** Unchanged: the gate reads the cover models, not the layers.
- **A response never proves a private fact.** Nothing is read from the server; the order is computed from the plays'
  own public `playedAt` and ids.
- **No player is ever stuck.** No state is added.
- **Weigh a design at the scale of a busy instance.** A post wears at most one layer per band, made only while a piece
  asks for it: at most six empty boxes on a post with effects, none on a post without. Slot order is a sort of the
  slots in one layer, a handful at most.

## 6. Open

None. The owner settled the three questions above.
