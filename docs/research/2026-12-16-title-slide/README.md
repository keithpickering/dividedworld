# The page title's entrance: a bench

Record, written 2026-12-16. A mockup for the owner, not a change to the engine and not a design.

The owner's ask: "Can we try adjusting the H1 animation on pause menu screens? With the nature of the bar behind it and
the skew, it seems like it should slide in from the left rather than the bottom like other elements. Let's try mocking a
prototype up to see how it looks".

## What is here

- `title-slide.html`: the bench, one file with nothing to fetch. Open it in a browser.
- `build.mjs`: packs a snapshot of the screens, the glass's fonts, the engine's entrance, `bench.css` and `bench.js`
  into `title-slide.html`.
- `engine.entry.ts`: what the bench takes from the engine, bundled as it stands on the day: `readEntrants`
  (`engine/ui/glass/entrants.ts`), `entrance` (`engine/ui/glass/entrance.ts`), `move` (`engine/ui/glass/moves.ts`) and
  the feels' tokens (`engine/ui/glass/motion-tokens.ts`).
- `bench.js`: plays the entrance and holds the title's moves. `bench.css`: the bench's own bar.

## How real it is

The screens are the app's own markup and style rules at 1440 by 900, taken on the day by the glass entrances bench's
`docs/research/2026-12-15-glass-entrances/capture.cjs` (its README says what a snapshot keeps). The entrance over them is
the engine's own reader, beats and keyframes, so every part but the title arrives as it does in the app, with the
screen's own slide (`engine/ui/glass/motion.ts`, `screen`) beneath it. Only the title's move is the bench's.

Not real: the haze is a still; one size, no phone layout; only the menu's five captured tabs work; the old screen does
not leave (the new one replaces it at once); no sound; and a late part (the entrance's open window) never lands, since
the snapshot is at rest.

## The title's moves

Each is played on the title's words over the beat the engine gives the title today: 600ms from 160ms on Smooth, half
that on Snappy, 300ms at once on a return to a screen. Each moves by `translate` or a clip alone, so the title keeps its
lean, and ends on the words' own resting style.

| Move | What it does |
| --- | --- |
| Rise (today) | The engine's `rise`: up from 110% of its own height below. |
| Slide | In along the slab from wholly outside the window's left edge. |
| Drift | A short slide from the left, 140px, with a fade: the mirror of the band's `drift`. |
| Wipe | The words stay put; a leaning edge uncovers them left to right, as the slab and a head's tabs arrive. |
| Slam | Slide's path with the band's `slam` timing: in at speed, 12px past its place, and back. |

## Seen while making it

The slab's `wipe` runs its right inset from 100% to `CLEAR`'s -100%, so the slab is whole at half the move's progress,
about 70ms into its 480ms on the feel's ease. The same clip is all that could mask the title's rise, and it is clear
before the title starts: today the title comes up over the strip and the page under the slab, from no mask.

## The bar

**Title** chooses the move. **Motion** is Smooth, Snappy or Off. **Visit** is the first sight of a screen (the full
entrance) or a return to it (the brief one). **Speed** slows playback to a half or a quarter. **Replay**, or `r`; `1`
to `5` choose a screen, as the menu's tabs do. The readout is the title's beat and when the screen comes to rest.

## Making it again

```
npx vite build web --mode e2e && npx vite preview web --port 4173 --strictPort
node docs/research/2026-12-15-glass-entrances/capture.cjs /tmp/title-slide
node docs/research/2026-12-16-title-slide/build.mjs /tmp/title-slide
```
