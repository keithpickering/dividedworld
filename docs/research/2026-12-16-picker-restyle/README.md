# The reaction picker's empty quadrants: three restyles, mocked

Record, written 2026-12-16. Pictures for the owner, who saw the 4×4 picker of
`docs/plans/2026-12-15-reaction-grid-design.md` built and found its quadrants mostly empty, and asked for options that
fill them while still leaving room for the kinds an Overreaction adds (up to three on a post, in any quadrant, so a
quadrant holds four to seven). A restyle would follow that build as its own design and plan.

Nothing here is product code, and no design or plan has been written from it. `mock.cjs` photographs the end-to-end
build's React board story (`npx vite web --mode e2e --port 5199`) with the picker open and one option's stylesheet laid
over it; the cards' kinds are stand-in tiles cloned into the picker. `sheets.cjs` lays the photographs side by side.
Each sheet shows four posts: no card kinds, one Overreaction in Hype, three spread over three quadrants, and three all
in Hype.

- `0-today-desktop.png`, `0-today-phone.png`: the build as it stands. A card's kind adds a row to every quadrant.
- **A, Stretch** (`a-stretch-desktop.png`, `a-stretch-phone.png`, `a-stretch.css`): a quadrant's tiles share its whole
  width, so it is always full. A card's kind takes a column of its own on the quadrant's inner side, and the house
  tiles narrow to make room; at seven kinds the tiles are today's 52px. On the phone the cards' kinds share a third row.
- **B, Hug** (`b-hug-desktop.png`, `b-hug-phone.png`, `b-hug.css`): the popover narrows to a tight 4×4 of 56px tiles,
  and the quadrants' names move out to the axis rows. Cards' kinds leave the grid for a strip under it, "Only on this
  post", each in its quadrant's colors over the quadrant's name.
- **C, Dock** (`c-dock-desktop.png`, `c-dock.css`): the popover and tiles keep their sizes. The house 2×2 holds the
  outer corner and the quadrant's name fills the inner half, large, until a card's kinds dock there. The phone's sheet
  has no room beside the house 2×2, so it stays as today.

In A and C a card's kind has a dashed edge, which the picker does not draw today.

What each leaves open:
- **A.** The tiles are no longer one size or the size of the row's. The arrow keys' columns no longer line up between
  a quadrant with cards' kinds and the one above or below it.
- **B.** The 2026-12-15 design rejected a narrower popover for losing the axes' spread, and the sheet's breakpoint is
  worked out again. A card's kind is told to be in its quadrant by color and name, not by place. "Only on this post" is
  new glass copy.
- **C.** With no cards' kinds the name is 40px, and it steps down to 24px beside docked kinds, so the name's size
  differs between quadrants on one post. The phone is unchanged, so the phone's quadrants still grow.
