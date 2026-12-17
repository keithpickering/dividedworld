# The move band's bench

Record, written 2026-12-17. A prototype made for the owner, who noticed that Staff Announcements still draws a move's
end as one line in the forum's own style ("A move has ended: its demand was met.") and asked for a mockup of the
solution the event band (#1735) and the debut band gave reveals, Turns and debuts.

`bench.html` opens in a browser by itself. It is the debut band's bench
(`docs/research/2026-12-15-debut-band/bench.html`) with its class stories taken out and the moves put in: the window,
the air, the pane, the seams and the steel-and-glass synth are copied unchanged. It holds no engine code and imports
nothing.

## The second version

After the first version, the owner chose one live band at each move, in front of its post, in place of its tag; the
star as whoever holds the move now; the band turning over live when the move ends; and a slim glass strip in the end's
and the keep's place. `bench.html` was rewritten to that shape the same day: its "Case" menu is now the move's state
(in force, ended, kept), "The end's place" compares the strip with a board line and today's line, and "The end arrives
live" shows a turnover. The design is `docs/plans/2026-12-17-move-band-design.md`. The section below describes the
first version, as it was.

## What the bench shows

- **A move ends** (`move_end`): the band in place of today's line. The eyebrow says "Move ended" with the Act's date and
  permalink. The headline is the move's label, as the move's own tag says it ("The Boss renamed this board"). The plate
  row is the move as it stood (a steel chip holding its way out, with a meter along its foot) and how it ended (a plate
  of bare steel). The line is the move in one sentence, then when it landed and ended. The foot is a link to the move
  and Replay; the Act has no reactions today, and the band adds none.
- **Five stories**, by how the move ended:
  - **met**: the last count lands, the meter fills and lights, a blade cuts the chip, "Demand met" slams.
  - **expired**: the clock along the chip drains, the chip goes hollow where it stands, "Ran out" settles with no hit.
  - **reversed** and **overturned**: the plate drops onto the chip like a stamp and cuts it.
  - **unmet**: a light runs the meter twice and finds it short; the chip is cut; "Stripped" slams.
  - **superseded** and **spent** (a handover): the chip goes hollow and slides back; the plate mounts hollow.
- **A move lands** and **a move is kept** are offered for the owner to weigh: the same band in front of the move's own
  post, in place of its tag, and in place of "… kept a move of an earlier Boss."
- **The star**: the avatar of the staff who moved, or an emblem of the move's kind with no face.
- **Today's line instead**, for comparison.

## Choices the bench made, for the owner to weigh

- No class color anywhere: the outcome plates are bare steel, told apart by their word and their cap's pattern, so a
  move band is never read as a class. The air stays the house's, and thins after an expiry or a handover.
- The sounds are stand-in shapes in the event band's steel and glass, with no third that could be heard as a class's
  chord: met rises (D G A D), expired falls and fades, a reversal is one heavy D over its octave, stripped is a
  minor-second clang, a handover two soft strikes, a landing a power chord, a keep one note struck twice.
- The words are the engine's where it has them (`engine/ui/board/move-words.ts`, `engine/system/moves.ts`); "Move
  ended", "Move kept", "Demand met", "Ran out", "Set aside", "Used up" and "Kept" are the bench's placeholders. The memos
  under the band are FanGaME's stock lines (`instances/divided-world/system/personas/fangame.ts`), with a stand-in name
  for the move.

## Found on the way

Today's line (`MoveEndLine` in `engine/ui/thread/lines.tsx`) cannot say which move ended, and it has no words for
`unmet` or `overturned`: both read "A move has ended: it was reversed." `endedWords` in
`engine/ui/board/move-words.ts` has the right words for each.
