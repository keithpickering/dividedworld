# The Fan Site banner coin's four-frame prototype

Record, written 2026-12-07. A first look at a new coin for the Fan Site banner toy, before any change to the toy: Divided
World's coin (`instances/divided-world/ui/icon/coin.svg`) redrawn in yellow alone across the whole 16px tile, turning in
four stepped frames (front, three-quarter, side, the three-quarter mirrored) where today's coin is squeezed by a CSS
`scaleX` spin.

- `coin-prototype.html`: open it in a browser. It shows each frame large and the coin spinning on a strip of the
  banner's sky and ground at 1x, 2x and 3x, in two styles (vector, and hand-placed 16px pixel grids) and two palettes
  (A, pale over gold; B, gold over amber), beside today's coin. A slider sets the time a frame shows.
- `prototype.png`: the page with the spin paused, at the 150ms default.

No choice is made here; the owner picks a style, a palette and a speed.
