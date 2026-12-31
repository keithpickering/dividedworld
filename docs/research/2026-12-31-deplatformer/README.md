Record, written 2026-12-31.

# The Deplatformer bench

The playable mockup for the Deplatformer card's design session: a post becomes a clockwork tower, and each reader climbs to the star
to read it. `index.html` is the page, `bench.js` draws and plays it, `sim.js` is the tower and the body (no drawing), `snap.js`
pictures the post, and `data.js` holds the game's own chair, materials, faces and sounds (`make-data.mjs` writes it). It needs a web
server and loads three.js 0.187.0 (MIT) from a CDN. `climb.mjs` is a bot that climbs towers with no drawing.

## Settled with the owner

- **Touching a reaction takes it.** It orbits the reader's character for the 5 seconds every reaction waits, then sends for real. A chair or a long
  fall in that time knocks it loose and nothing is sent. Three to a post, as everywhere. Weighed: carrying three and sending them at
  the end, and sending on touch with no undo. The owner: "A sounds good".
- The reactions are dealt a quadrant at a time, so no quadrant is rarer: which ones pay turns on the author's class.

## Measured, all in headless Chromium with no GPU

- **A live post becomes a texture.** A copy of the row in an SVG's `foreignObject`, drawn to a canvas, is taken by WebGL. Under a copy
  of the main directives of the site's Content-Security-Policy (`style-src 'self'`, `img-src` with `data:` and `blob:`) it works from a `data:` URL; from
  a `blob:` URL the canvas is tainted and refused. Tried on two of the board's stories: one compared by eye with the live row matched but for where two lines
  wrapped. The bench's own post took 69 to 85 ms.
- **Not tried:** Safari, Firefox, any phone, any real GPU.
- **Towers can be climbed.** The bot climbed 264 of 270 (12, 18 and 28 platforms), in a median of 13, 18 and 28 seconds. In the six it did not,
  the platform it stopped at came within a jump at some point of its swing, so the bot's timing is the likely cause. A person takes longer; nobody has been timed.
- In a browser: keys, two thumbs at once, a reaction sent after 5 seconds, a chair knocking one loose, the star and the opened post.

## The bench's own choices, none of them settled

- The camera stays outside the tower and looks in, so a phone needs a stick and one button.
- The character wears the reader's avatar. The column wears the author's.
- Six kinds of platform: still, a belt (its words scroll), a lift, a slider, one that sinks, one that turns.
- Hot Box is fog, Feelin' Fab the sky and the texture, Autocorrect tape that peels off when stepped on, Whoops! ink that is slippery on
  every third platform, and Steel Chair the game's own chair, thrown at the reader every 4 to 8 seconds.
- A hit throws the reader off the tower. There are no checkpoints.
- The tower stands in the post's row, 600 px tall at most, with a button that fills the screen.

## For the design

- A tower could be climbed by the bot in the reader's browser before it is shown, and dealt again where the bot fails, so no reader is given one that cannot be won.
- The path without sight, or without quick hands, is not in this bench.
