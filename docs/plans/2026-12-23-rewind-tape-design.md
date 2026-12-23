Record, written 2026-12-23.

# The rewind's tape covers what the rewind brought back (design)

A rewind (Time Machine) draws a post as it stood at an earlier moment, cards included
(`docs/plans/2026-12-22-time-machine-moments-design.md`). Two things are left over from it. A full-screen card, Stick Around, is not part
of what the rewind shows. And the tape, the VHS effect that says "this is a recording", lies over the post's body alone, so a card that
stands outside the body or over it comes back with no sign of the rewind on it.

## 1. What the owner decided

- **What comes back works, full-screen cards included.** "If an obstacle like Whoops or AdFlock is functional under the VHS effect, one
  would suppose Stick Around should be playable too, but the VHS effect should extend to its entire window." It holds for every later card
  of the type, so it is a rule of `CardUi.takeover` and not of Stick Around.
- **The tape covers whatever the rewind brought back, out to that thing's own edge.** Below the Fold's bar, a curtain, a TV, the panel of a
  full-screen card. A full-screen card's panel stays the glass panel it is, over the page; the tape goes on the glass ("We can mock up just
  adding the tape effect to the glass modal").
- **A card played after the rewind stays clean**, so the tape also says what is from the past.
- **Checking Stick Around's box lets the reader go for the rest of the rewind.** Breaking free still lasts the visit.
- The look is the mock-ups' (`docs/research/2026-12-23-rewind-tape/`), with the band shivering on the bar too.

## 2. Where the tape goes

| What the rewind brought back | The box the tape fills | Where the read-out stands |
|---|---|---|
| a card on the words or the body | the content area, as now | top right, as now |
| a card that fills the row (AdFlock, Hot Box) | the row | where it stands with no such card |
| a card that covers the row (It's Curtains, Tune It Out) | the row | the row's top left |
| a card that folds the row (Below the Fold) | the bar, open or shut | on the bar after the post's number while it is shut; on the body while it is open |
| a full-screen card (Stick Around) | its panel | in the panel's title bar |

**Why it leaves the content area.** Each of these cards already does. A curtain is drawn over the row and a bar replaces it. The tape is
the medium the thing is seen through, so it goes as far as the thing and stops at its edge. AdFlock's windows hang past the row, and what
hangs past has no tape.

**A correction on the way.** AdFlock and Hot Box draw in a layer over the row, which is over the body's tape, so today their ads and smoke
are the one clean thing on a rewound post. The row's tape puts that right.

**One tape, one read-out.** A tape is never drawn over a tape: while the row or a panel has one, the body's is not drawn. There is one
read-out at a time, on the outermost thing the reader sees: the panel, else a shut bar, else a shut cover, else the body. The hidden line a
screen reader is given, `Showing this post as it was on <date>`, goes with it, so it is never inside something shut.

**Narrow screens.** Under 600 px the bar and the panel have room for the word (`PLAY`, `REW`) and not the date. The hidden line keeps the date.

**What the reader presses.** The tape takes no pointer anywhere. Every button, mark and link under it is pressed as before.

**Reduced motion** is as it is: no band and no streaks, the noise still, the read-out standing.

## 3. A full-screen card in a rewind

It is drawn from the picture, as every other card is, and it holds whoever it would have held:

- **Never the post's author, nor the caster of the full-screen card.** The caster of the Time Machine is held like anyone.
- **A reader who had checked the box before the rewind is held again.** The rewind shows the post as it was.
- **Checking the box** lets the reader go until the rewind ends, on every device. It saves nothing about the card itself, as nothing done in a
  rewind does: when the rewind ends, a reader who never checked the box on the post itself is held by it again.
- **Breaking free** lasts the visit, as now, and a reader who broke free of the post earlier in the visit is not caught by the rewind.
- **Return to present** shows the post as it is, so the rewind's hold is let go while it is shown. That is the rewind's own way out for a
  reader, and it stays.
- **"As it landed" still never holds anyone.** It is a look at a moment that one reader opened, not the post as everyone sees it. A History
  version is the same.

Stick Around has no time limit, so it is nearly always still on the post when a rewind is cast. What changes for a player is mostly that the
box is asked again, and that the panel has the tape.

**Kept where.** A release is one row today, `effect_releases (account, play)`. The rewind is itself a play, so letting go of a rewind is a
release of the rewind's play. Weighed against a table of releases under rewinds: that names each card let go of, and it needs a migration
and a change to every function that reads a page. With one row, a post with two Stick Arounds asks for both boxes, and the row is written at
the second; a reader who reloads between them starts from the first. That is rare and costs a few seconds, so the row it is. No migration.

## 4. The layers

All of the holding, the pieces and the release are the engine's. The engine never learns a card's name. The interfaces it adds
(`engine/ui/cards/types.ts`):

- `EffectProps.brought`: the pieces a rewind brought back outside the body, given to the effect of the card that rewinds.
- `EffectProps.panel`: how a full-screen card drawn from a rewind says where its panel is.

The tape and the panel are Divided World's (`instances/divided-world/ui/time-machine/`, `instances/divided-world/ui/stick-around/`).

## 5. The rules it is held to

- **Ways out.** No state is added. A held reader has the box, Break free, Esc and Return to present. The rewind ends in 3 days or by an admin.
- **Private facts.** `brought` is computed from public plays. A release is the reader's own row, read by them alone, never counted or sent
  to anyone. Whether the reader is the author or the caster is read on the reader's own screen, as now.
- **Append-only.** No Act changes. A release has always been a row of its own.
- **Accessible paths.** The hold's are unchanged and cost what they cost.
- **A busy instance.** A rewound post has one tape over its row in place of the one over its body, and one more on a bar. Nothing is read
  that is not read now.
- **Rewinds cast before there were pictures** are drawn as they are today.

## 6. Open

Nothing.
