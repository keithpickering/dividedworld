Record, written 2026-12-07.

# Fan Site's banner as a Mario tribute: design

The owner asked to take Fan Site's banner "to the next level as a detailed Mario tribute", in four parts: the masthead
lettering, dark hills with dot eyes behind the level strip, a closer mushroom (in the banner and the thread icons, one
drawing), and, as a bonus, a small platform game in the banner. The owner chose to have the first three built in the
same session and the game written as this design and its plan (`docs/plans/2026-12-07-fan-site-banner-plan.md`) for a
build session. Sections 1 to 3 record what was built. Sections 4 onward are the game's design. The decisions there
marked **open** waited on the owner; the owner's answers of 2026-12-07 are in section 8 and written into the sections
they settle. The same day the owner asked for three changes to what was built (section 9), and for the game to be built
in this session.

## 1. The masthead: a lettered stack (built)

The owner: "the two text shadows are a bit odd here. We could do better, like a combo of strokes + shadows, maybe some
gradients since this area would be Photoshop-designed in a real forum."

Before, the name was red with a 5px white outline and one hard navy shadow 3px down and right. The outline read as a
second shadow, and the offset shadow floated off the letters.

The name is now drawn as an image editor stacks a logo's layers, from the bottom:

1. a soft drop shadow (`2px 6px 7px`, black at 60%);
2. a navy extrusion: four hard shadows stepping one pixel down at a time, so the letters stand on a block;
3. the 6px white outline (`--kb-logo-edge-width`), which the extrusion now sits under;
4. a glossy red fill, light coral at the top to deep red at the foot with a hard break at the middle, as the theme's
   bolt-block buttons break theirs;
5. a thin dark-red inner edge over the fill, which parts the fill from the white outline.

The fill and the inner edge are new. CSS gives a text one fill and one stroke, so the engine draws each word a second
time over itself: `.kb-logo-word::after` writes the word's own text (`data-kb-text`, set by `Frame.tsx`) with an empty
alternative (`content: attr(data-kb-text) / ""`), so a screen reader hears the name once and a copy of the page holds it
once. The copy is clipped to the text with the fill as its background and draws its own edge. Four tokens drive it, all
drawing nothing by default:

| Token | Default | What it is |
|---|---|---|
| `--kb-logo-fill` | `none` | the fill over each word, a gradient as a rule |
| `--kb-logo-fill-2` | `var(--kb-logo-fill)` | every second word's fill |
| `--kb-logo-fill-edge-width`, `--kb-logo-fill-edge-color` | `0px`, `transparent` | an edge over the fill |

A word is an inline block, so the copy wraps where the word does when the name folds on a narrow screen. The name
stays decorative text held to no ratio (CLAUDE.md, "An accessible path costs what the obstacle costs").

## 2. Dark hills with dot eyes (built)

Two rows of dark navy mounds in the banner's scene (`--kb-banner-scene`), behind the level strip, as Midnight lays its
ridgelines: a far row (a big hill and a small one in a 560px tile) and a nearer, darker row (344px). Each hill has a
lighter rim and two dot eyes. The two widths share no small multiple, so the row does not look stamped. The hills rise
higher than the old strip did, so the scene's clear went from 48px to 56px: Fan Site's banner is 8px taller, and every
word still stands above the scene (`e2e/banner-height.spec.ts` holds that for any clear).

## 3. The mushroom (built)

The owner: the eyes were "a little too wide", the cap had no depth against the stem, and the side dots should be cut by
the cap's edge "to create the appearance of side-facing dots". No smile. The same drawing is the four thread icons
(`--kb-folder-old`, `-new`, `-hot`, `-new-hot`) and the banner's mushroom, in their own colors.

- The cap's underside curves up into the middle, so the stem reads as tucked under it.
- The stem carries the cap's shadow: a band of the outline color at 50% across its top, clipped to the stem.
- The cap has a shaded lower rim and a short highlight stroke at its upper left.
- The spots are clipped to the cap (`clipPath`, a reference inside the SVG, which `tools/check-theme.mjs` allows): a big
  spot on the crown and two side spots that the cap's edge cuts to half-moons.
- The eyes are tall ovals 2.2 units apart on a stem about 11 wide (they were 3.4 apart).

## 4. The game: what it is

A toy on the banner, found by pressing the mushroom. While Fan Site is on, the level strip along the banner's foot is a
level, laid out at random on each load from a few shapes: ground with endless pits, floating blocks, steps and walls.

- **First press:** the mushroom starts walking, away from the nearer wall. It walks until it meets a wall, then turns,
  as a mushroom does in the games. It walks off ledges and falls.
- **Press while walking:** it jumps and keeps its speed across, so a jump carries it over a pit or onto a block.
- **A pit:** it falls out of the banner's foot and comes back where it started, standing, after a short beat. The pit is
  endless. Nothing is lost and nothing is recorded.

It is an Easter egg: no copy names it (CLAUDE.md, "The fiction may lie; the log never does", lets the glass leave a
hidden thing out), and once found it works as described here.

### What it is not

- **No Act, no request, no storage.** It touches no data, sends nothing, and keeps nothing between loads. Its random
  layout is drawn in the browser. So it computes nothing from a private fact (CLAUDE.md, "A response never proves a
  private fact"), and there is no state a player can be stuck in.
- **Not the engine's.** The engine offers a place for a theme's toy. The game, its levels and its drawing are Divided
  World's (section 6).
- **No score, no enemies, no sound.** Those are follow-ups the owner may ask for, each a separate concern.

## 5. How it behaves

**Tiles.** The level is a grid of 16px tiles across the banner's width and four rows high: the ground row (the strip
that is there today) and three above it, counted from the banner's right edge so the scene's blocks and the toy's sit on
the ground's own grid (section 9). The rows above the ground fit inside the scene's 64px clear, so no block ever stands
behind the name, the tagline or the search box. Floating blocks sit in the top row, two tiles above the ground, so the
mushroom (20px tall) walks under them. Each run of ground has a wall at both ends of the banner, so the
walk always turns somewhere.

**Layouts.** A layout is drawn from a seeded source on load: a run of segments chosen from a short list (flat ground, a
pit two or three tiles wide, a step up and down, a row of floating blocks with a `?`-colored one among them, a two-high
column). The rules every layout keeps, each a test:

- the mushroom's start is on solid ground, at least three tiles from any pit;
- no pit is wider than a running jump clears (three tiles), so every part of the level can be reached;
- no column is higher than a jump clears from the ground beside it (two tiles);
- floating blocks are in the top row only, with nothing under them, so the mushroom can pass beneath;
- the rightmost 12 tiles hold the stacked blocks today's scene draws there, so the banner looks as it does now until
  the mushroom is pressed;
- the same seed and width give the same layout.

**Width.** The banner is about 1200px at a desk and 360px on a phone. A layout is drawn for the width it has. When the
width changes (a phone turned, a window resized), the layout is drawn again from the same seed for the new width and
the mushroom goes back to its start.

**Physics.** A fixed step of 1/120 s, catching up on real time, at most 8 steps per frame. Walking speed 3 tiles a
second. A jump reaches 2.5 tiles. Gravity and the jump speed are fixed so that a running jump spans 3.5 tiles. A
collision is a box against the tile grid, resolved across then down. Numbers are in the plan, in one place.

**Frames.** The loop runs only while the mushroom moves. It stops when the mushroom stands, when the page is hidden, and
when the banner is scrolled out of view.

**Presses.** The mushroom takes presses only while it stands on something. In the air it takes none and lets presses
through to whatever is under it, so it never catches a press meant for the search box it passes over. A press is judged
where it lands, as a post's cover is (CLAUDE.md, "An obstacle blocks only what it sits on").

**Bumps.** A jump that meets a block from below stops the rise, and the block gives a nudge: it rises 4px and settles back
over 160ms. Nothing else happens. A `?` block is only a color.

**Reduced motion.** With motion reduced (the device's setting or the player's), the toy is off: the banner draws the
theme's still scene, as it does today, and no mushroom takes a press (the owner's answer, 2026-12-07). The toy is not a
game obstacle, so it owes no accessible path of equal cost; it is a moving picture, and reduced motion turns moving
pictures off.

**Keyboard and screen readers.** The owner chose (a), 2026-12-07. The two ways weighed:

- **(a, the default)** The mushroom is a real button, named in plain words ("Mushroom"), after the search box in the tab
  order. Enter and Space press it. It costs a keyboard reader one tab stop on every page while Fan Site is on, and a
  screen reader hears one more button in the banner.
- **(b)** The toy is pointer-only and hidden from assistive technology, as the scene is today. No tab stop is added, but a
  keyboard player cannot find the egg.

(a) is chosen as the default because the forum's rule is that what can be pressed can be reached, and an Easter egg
that keyboard players can never find is the kind of quiet exclusion that rule exists to prevent. The button's name
does not explain the toy, so it still has to be found.

## 6. The layers

**Engine.** `ThemeOption` (`engine/ui/types.ts`) gains `toy?: BannerToyLoader`, a function that imports the toy's
module, so a theme that has a toy costs other themes nothing. When the theme on the page has one, `Frame.tsx` mounts it
in a layer over the whole banner (`.kb-banner-toy`), clipped to it and taking no press itself (only the standing
mushroom does), and marks the banner `data-kb-toy`. The level sits along the layer's foot. The rest of the layer is
room for a jump. While the banner is so marked, frame.css draws `--kb-banner-scene-under-toy` in place of
`--kb-banner-scene`: the scene's background with the things the toy draws taken out. Its default is
`var(--kb-banner-scene)`. Before the toy's module loads, and if it fails to load, the banner draws its scene as today.

The engine hands the toy its box (width and height in CSS pixels), whether motion is reduced, and a `random()` source.
In the e2e build that source is seeded, as `docs/plans/2026-12-06-deterministic-e2e-design.md` lays out for chance.
Until that design's `engine/ui/chance.ts` lands, the toy takes `seededRng` (`engine/ui/shine/seeded.ts`) with a seed
from the page in the e2e build and from `crypto` otherwise. The toy names no instance, and the engine names no game.

**Instance.** `instances/divided-world/ui/fan-site-toy/`: the level shapes and generator (`level.ts`, pure), the physics
(`body.ts`, pure), and the drawing (`Toy.tsx`). The drawing uses the tiles and mushroom of section 3, written once in a
TypeScript module that both the toy and a generator of the theme's tokens read, so the scene and the toy cannot drift
apart. Fan Site's entry in `instances/divided-world/ui/index.ts` names the toy.

## 7. Weighed and set aside

- **A canvas.** A canvas would draw the level in one element, but it would draw it again in each frame and would need
  its own pixel-ratio handling. The level is a few dozen tiles that never change after load, so it is drawn once as an
  SVG, and only the mushroom moves (a transform on one element).
- **The theme drawing the toy in CSS.** A theme file holds only tokens and fetches nothing (`tools/check-theme.mjs`), and
  motion with collisions is not something tokens can describe.
- **Fixed hand-made layouts.** The owner asked for "a few simple block layouts, randomized on page load". Hand-made
  layouts would fit one width. Segments fit any width and still look made, so the generator draws from hand-made
  segments rather than fully at random.
- **Growing the clear for higher jumps.** A jump higher than the clear would carry the mushroom behind the name.
  Instead the jump is drawn over the name for a moment. The toy's layer is clipped to the banner, and the mushroom takes
  no press in the air, so it cannot catch a press on the name or the search box.

## 8. The owner's answers, 2026-12-07

1. Reduced motion turns the toy off.
2. The mushroom is focusable: a real button.
3. A block bumped from below gives a small visual nudge and nothing more. The owner noted the floating blocks had to
   move up for the mushroom to pass under them; they are in the top row (section 5).

## 9. Changes to what was built, 2026-12-07

The owner, on the first build: "would like to see more of the hills, they're only peeking up a bit"; on the name, "the
inner shadows are still breaking up the white shadow and preventing it from being a complete outline. Let's focus less
on Photoshop-designed and more on just making a nice Mario-y logo"; and "the stacked blocks on top of the floor should
line up with the floor itself (real tileset grid)".

- **Hills.** The hills stand behind the words, not only under the clear: the far row rises about 90px, the near row
  about 64px. They are darker than the banner's ground, so the words over them only gain contrast.
- **The name.** The dark inner edge over the fill is gone (`--kb-logo-fill-edge-width: 0px`), and so is the hard gloss
  break. The name is a soft red fill, an unbroken white outline, a dark navy ring round the white (eight 2px shadows), and
  a navy drop under it, as the games' title letters are drawn. The fill hook of section 1 stays in the engine.
- **The grid.** The ground strip is tiled from the banner's right edge, as the stacked blocks are placed, so the blocks
  sit on the ground's columns at any banner width. The floating blocks move up to the top row, on the grid's rows, and
  the clear grows from 56px to 64px (the banner is 8px taller again).

## 10. The name again, 2026-12-07

The owner, on the second build: "there is a dark shadow that is thicker than the white outline. Which makes the white
outline incomplete. That issue exists in both rounds, but the earlier round had some shine on the red that was nicer
overall".

The white outline was the word's own stroke, half of which lies inside the letter, and the navy ring was a set of text
shadows. Drawn in Chromium, the navy came up against the red and the white showed only in places. The name is now three copies of each word, stacked:

- the word itself, stroked wide in navy (`--kb-logo-edge-width: 0.42em`), with the drop under it;
- a band (`.kb-logo-word::before`, `--kb-logo-band-width: 0.28em`, `--kb-logo-band-color`), the word stroked and filled
  in white;
- the fill (`.kb-logo-word::after`), with section 1's glossy gradient and dark-red inner edge back.

So the white runs whole round every letter, with a thinner navy edge outside it. The widths are in em, so the phone's
smaller name keeps the same proportions. The band is the engine's, and none by default. Under forced colors neither copy
is drawn.

## 11. More to do, 2026-12-07

The owner, on the built toy: tile the hills as a real tiled background, part the name from the tagline, give the yellow
blocks something to do, and, as a bonus, coins. The owner's answers to this section's four questions are written in.

**Hills.** Section 2's two rows at widths that share no multiple are gone. The hills are one tile, 384px (24 of the
ground's tiles) by 96px, holding both rows, repeated across the banner from its right edge as the ground is. A hill that
crosses the tile's edge is drawn at both ends of it, so the seam is not seen; the repeat is, which is the early web's
tiled look the owner asked for. At a desk the tile repeats about three times.

**The tagline.** The engine gains `--kb-tagline-gap` (none by default), a space between the name and the tagline. Fan Site
sets 1em (of the tagline's size), since its name's navy edge (0.42em) runs below the name's own box.

**Yellow blocks.** A `?` block bumped from below while lit goes dark: a dim blue, darker than the theme's blocks, so a
lit block and a spent one are told apart at a glance. A new mushroom rises out of its top over 0.8 s, cut at the block's
top and drawn small enough to fit inside it at first, growing to its size as it comes out (the owner, on the first build), then walks away from the side the bumper came from (the owner's answer). It is a mushroom as
the first one is: a button named "Mushroom" in the tab order (the owner's answer), which jumps when pressed, turns at a
wall, falls off ledges, and is not pressable in the air. A spent block bumped again only nudges.

- **Mushrooms meet.** Two mushrooms whose boxes overlap while moving toward each other both turn; one standing still
  stays, and the other turns. They pass through each other up and down, and two that already overlap and move apart are
  left to part, so none is ever caught turning in place.
- **A pit.** The first mushroom comes back where it started, as before. One that rose from a block is gone, and the block
  it rose from lights again (the owner's answer), so it can be brought out again. While a gone mushroom's button had
  focus, focus goes to the first mushroom.
- **Bounded.** There are never more mushrooms than the level has `?` blocks, plus the first.

**Coins.** Once a mushroom first walks, after a beat of 1 s a spinning coin appears on a tile a mushroom can reach: an
empty tile no more than two above a top a walker can stand on from the ground (the ground, a step, a column; not a
floating row's top, which only a risen mushroom reaches), with every tile between empty, and never in the two tiles over a
`?` block, where a mushroom rises. It is never drawn over the banner's own words or controls: the engine hands the toy
their boxes (below). A moving mushroom that touches it collects it with a sparkle (a few small twinkles round its tile that flash and fizzle out in turn, without turning, as in the classic games), and a new one appears on another such
tile, as the food does in Snake. Nothing is counted (the owner's answer) and nothing is kept. Where no tile qualifies, no
coin is drawn.

**What the engine hands the toy, again.** `BannerToyProps` gains `clear`: the boxes, in the layer's pixels, of the
banner's own content (each child of the banner but the toy's layer, with a size), measured as the layer is. The toy keeps
coins out of them, and a mushroom takes presses only while it stands or walks and its drawing overlaps none of them. This
replaces the rule that kept the search box safe by the mushroom being in the air: a mushroom risen onto a floating row
walks at the search box's height at a desk and the Boards button's on a phone, and must not catch their presses. The rule is about where a press lands, so it holds pointer presses only: a mushroom keeps its place in the tab order and Enter or Space presses it wherever it is drawn, which is the keyboard's way to it. The
engine still names no game: the boxes are its own banner's.

**Masks and ways out.** Nothing here reads or sends anything; every state ends by itself or by a press (a dark block by
its mushroom's fall, a coin by a touch, a new width resetting everything as before; focus on a risen mushroom that goes, by a pit or a new width, moves to the first).

## 12. Sounds, 2026-12-07

The owner supplied four ElevenLabs sound effects for the toy: a jump (a rising sweep), a bump (a short thud), an item
rising (stepped pulses over about 1.9 s) and a coin. They are in `instances/divided-world/ui/sounds/` as
`banner-toy-*.mp3`, their trailing silence cut at an MP3 frame without re-encoding, listed in `sounds.json` as the other
ElevenLabs sounds are, and played through the engine's `useSound` (no engine change: a play already takes a `rate`).

- **When.** A press that makes a mushroom jump plays the jump; a press that starts it walking, or one in the air, plays
  nothing. Every bump plays the bump. A mushroom rising plays the rise at twice its speed, an octave up (the owner's
  answer), about 0.95 s against the 0.8 s rise. A coin collected plays the coin.
- **Which setting.** The owner chose Interface sounds: Settings calls them "sounds the board itself makes, apart from the
  game", and the toy is a theme's, not a card's. These are the board's first interface sounds, and settle what the engine
  left open: an interface sound is captioned only while it is heard, so with sound off the toy puts nothing in the
  caption bar. The interface volume's preview is the coin. Both settings are off by default, so the toy is silent until
  a player turns Interface sounds on.
- **Levels.** Each is brought to the game's -18 LUFS. The bump and the coin are shorter than the loudness meter's 400 ms
  gate, so their levels come from the files looped ten times (`sounds.ts`).
- **Every sound a file.** The bump, at 4 KB, fell under the bundler's inlining limit and was built into the script as a
  `data:` URL, which the page's `connect-src` refuses to fetch, so it would never have sounded. `web/vite.config.ts` now
  inlines no sound, however small, and `e2e/csp.spec.ts` holds that no built script or stylesheet carries one.

## 13. Landing on another mushroom, 2026-12-07

The owner found that a mushroom falling onto another passed through it: mushrooms met only side to side, so several
could stand in one place. Now a mushroom that comes down onto another's top lands on it.

- **The squash.** The one landed on is squashed for 140 ms (`SQUASH_MS`): at most a quarter of its height
  (`SQUASH_DEPTH`) at the middle of the beat, spreading a little wider as it flattens, then springing back. The squash
  is drawn only; neither body's box changes, so nothing else in the world depends on it. The one on top rides it down
  and up again, and holds its place on the carrier while the carrier keeps walking.
- **The bounce.** As the carrier springs back, the one on top is thrown up at a jump's speed (`BOUNCE`), plus the
  carrier's own speed up if the carrier was rising. A mushroom jumping under one that is falling, or one landing on
  another's head in mid-air, is the "great heights" the owner asked for: the bounce adds to the carrier's jump, so a
  pair can climb higher than either can jump alone. The bounce has its own sound (below).
- **Which lands.** A mushroom lands when its feet were at or above the other's top a step before and now are not, while
  the two overlap across. A mushroom jumping up into another's feet makes that one land on it, the same as a fall.
  A mushroom never lands where it would stand inside a tile, and a mushroom carrying one is not landed on, so they
  never stack more than two. Two that end up deep in each other another way (one risen out of a block into a walker)
  are parted: the higher one lands on the lower, or, side by side, the one behind turns.
- **While perched.** A mushroom riding another takes no presses (as a rising one does not) and is not counted as
  overlapping. If its carrier falls into a pit, rises into a ceiling or goes, it falls on its own. A carrier jumping
  into a ceiling stops there with its rider, and the bounce follows.

Nothing here reads or sends anything, and every new state ends by itself within 140 ms.

**The bounce's sound.** The owner supplied a fifth ElevenLabs sound for the bounce, under the same terms as the other
four. It is `banner-toy-bounce.mp3`, cut at an MP3 frame at 0.74 s, where its tail has faded below -55 dB, without
re-encoding, and listed in `sounds.json` like the rest. It is an interface sound like the toy's others, captioned
"Mushroom bounces", and at 0.74 s it is long enough for the loudness meter, so it needs no level of its own. A bounce plays it and never the jump.

## 14. A minigame: a coin count and a game over, 2026-12-07

The owner found the toy fun enough to make it a small game with a few rules: coins are counted, coins go higher as the
game goes on, and the game can be lost. This reverses section 8's answer that nothing is counted. The count lives on
the page alone: nothing is sent or kept, and a reload, a new width or a game over starts it again.

- **The count.** The world counts the coins collected this game. At the first coin a counter appears in the banner's
  top-right corner: a still coin and "×1", lettered white on the banner's dark sky (a contrast well over 4.5:1, since,
  unlike the name and tagline, it is information). It sits above the search box at a desk and above Boards on a phone,
  is kept clear of the banner's content as the coins are, and coins are never placed under it. For a screen reader it is
  a polite status, "Coins: 3"; coins come seldom enough that announcing each is not chatter. It is empty, and shows
  nothing, while the count is 0.
- **Higher coins.** The first three coins of a game (`EASY_COINS`) are placed as before: within a plain jump of a top a
  walker reaches from the ground. From the fourth on, a coin may be on any empty tile in open sky over a solid top (the
  ground, a step, a column or a floating row; never over a pit), up to the banner's top, every such tile equally likely
  (the owner's answer). All of them are reachable: a bounce off a walking mushroom reaches about four tiles up, one off
  a jumping mushroom past the banner's top (section 13). A high coin never strands a lone mushroom: a lone one can
  always bump a lit block for a partner, since every block's mushroom that falls lights it again.
- **Game over.** The game is lost the moment no mushroom is on the banner: every one gone to a pit, none standing,
  walking, in the air, rising or perched. The count goes back to 0 and the counter goes. A coin placed high for the
  lost game moves to an easy tile, since the new game's first coins are easy. Every block is lit by then, since each
  block's mushroom has fallen. Game over plays Laugh Track's chiptune boo (the owner's choice, until a sound of its
  own), on the interface bus with the toy's other sounds.
- **The first mushroom's return.** It still comes back where it started, 0.7 s after a pit. While any other mushroom
  is on the banner it comes back already walking, away from the nearer edge as a first press sends it, so it needs
  looking after like the rest; a waiting, standing first mushroom was a life no pit could take, and a game could never
  be lost while it waited. After a game over it comes back standing, as the page starts, so a new game waits for a
  press. Rising from a free block instead was weighed and set aside: once every block is dark there is no free block,
  and the first mushroom would wait for one, unseen.

**Masks and ways out.** Nothing here reads or sends anything. A game over ends itself: the first mushroom is back
within 0.7 s, standing, and a press starts the next game.

## 15. A four-frame coin, 2026-12-07

The owner asked for a new coin: Divided World's coin (`instances/divided-world/ui/icon/coin.svg`) in yellow alone, filling
the whole tile, turning in a few frames as a sprite does rather than squeezed smoothly by CSS. The prototype and the
choices made from it are in `docs/research/2026-12-07-fan-site-coin/`.

- **The drawing.** Hand-placed 16px pixels (the owner chose these over a vector drawing), in palette A: the top half
  pale yellow, the bottom gold, the seam a white glint over a gold bar, a dark dot above and a pale dot below, so the coin
  reads as the division sign it is in the logo. The rim is darker gold with a light edge, and the toy's ink outlines it.
- **The turn.** Four frames, front, three-quarter, side, and the three-quarter mirrored, each shown for 200 ms (the
  owner's choice), with no motion between. Every row of every frame is centered on the tile, so the coin stays put as it
  turns; to keep the three-quarter frame centered with a thin rim, its face is a pixel wider and its dots sit half a pixel
  off the face's middle (the owner's call). The counter shows the front frame, still.
- **Its box.** A mushroom collects the coin by touching its box, which follows the drawing: as wide as the coin is on
  average as it turns (12px of 16), centered, and as tall as its fill. It was 0.6 of a tile wide, as the old coin was.

## 16. The first coin from the start, 2026-12-07

The owner asked for the first coin to be on the banner when the toy starts, rather than a beat after the mushroom first
walks: it is a nice bit of scenery, and a hint that there is a game. So a world begins with its first coin already out,
placed as any first coin is (an easy tile, within a plain jump; clear of the banner's content, the counter and the two
tiles over a `?` block; not on the mushroom), and so does the world a new width starts again. The beat between the first
walk and the first coin (section 11) is gone, and with it the countdown that timed it. Where no tile is open for a coin,
none shows until one is, as before. Nothing else changes: the coin is collected and counted as in section 14, and the
mushroom still waits for a press.

## 17. A bump collects the coin above, 2026-12-09

The owner asked that a coin on the tile just above a block be collected when that block is bumped from below, as a
touch would collect it: counted, with its shine and sound, and a new coin placed elsewhere. Any block a mushroom can
bump counts, plain or `?` (a coin never sits over a `?` block, section 11, so in play it is a plain one), and only the
tile directly above the bumped block: a coin two tiles up, or over the next block along, stays.

## 18. Holding a mushroom, many at once, and no stray highlight, 2026-12-10

The owner asked for three changes, settled with the owner the same day; the plan is Tasks 14 to 16 of
`docs/plans/2026-12-07-fan-site-banner-plan.md`.

**A hold holds it in place.** Today a press acts on release (a click). The owner chose **grab on down**: a pointer down
on a standing or walking mushroom (one that takes a press, section 11) freezes it where it is. Let go within `TAP_MS`
(200ms) and it is an ordinary press from that spot, as a click is today: a stander walks, a walker jumps, at the moment
of release. Hold longer and letting go only resumes what it was doing: a walker walks on the way it faced, a stander
stands; it does not jump. Weighed and set aside: *act on down, then hold* (snappier, but a down on a walker jumps it, so
a walker could never be held), and *hold only stops, tap as now* (a quick tap would freeze for a frame, then act late).

While held, a mushroom is `held` in body.ts: it does not move, collects no coin (it is not moving), and is to the others
what a standing one is: walkers meeting it turn, and one landing on it perches and bounces as on a stander (section 13).
A mushroom in the air, rising, perched or gone cannot be grabbed, as it takes no press. A held one alone needs no
frames. The drawing does not change: the stop is what shows.

**Its ways out** (CLAUDE.md, "No player is ever stuck"): a hold ends at the pointer's release, at a cancelled pointer
or lost capture, when the page is hidden, when the key's button loses focus, and when a new level starts the world
again. Each but the release within `TAP_MS` ends as a long hold does: it resumes, with no press.

**Keys.** The owner chose that Space and Enter hold as a pointer does: key down grabs the focused mushroom, a release
within `TAP_MS` presses, a longer one resumes. Key repeat is ignored. A click that came from neither a pointer nor a key
(a screen reader's activation) is still a plain press.

**Many at once.** The owner chose per-pointer grabs: each finger (or a mouse beside a touch, or a pen) grabs the
mushroom under it, captured to that pointer, and a second pointer on a mushroom already held is ignored. Presses and
releases change the world between frames and the next frame steps them together, so two fingers lifted together jump
two mushrooms on the same physics step, at exactly the same moment. The mushroom stops the browser's own touch handling
on itself (`touch-action: none`, no long-press menu), so a hold neither scrolls the page nor opens a menu; a touch that
starts anywhere else on the banner scrolls as before.

**No stray highlight.** Rapid presses chase a moving mushroom, so the second or third press of a run lands on the banner
beside it, and the browser reads a double or triple click there as a word or paragraph selection. The owner chose to
fix it in the toy alone, leaving the name and tagline selectable by a drag: the toy's layer and its pieces take no
selection, a pointer down on a mushroom starts none (its default is prevented; the button is focused by hand, without
scrolling), and a mouse down that is the second or later of a click run (`detail` of 2 or more), inside the toy's layer,
within `MULTI_CLICK_MS` (800ms) of a pointer down on a mushroom, has its default prevented, so it selects nothing. A
double click on the name with no mushroom pressed still selects a word.

**Layers and masks.** All of this is the instance's toy; the engine is unchanged. Nothing reads or sends anything.

## 19. A bump launches the mushroom above, 2026-12-10

The owner asked that a mushroom on the tile just above a block be launched upward when that block is bumped from below,
as section 17 does for a coin. It plays no sound of its own: the bump's sound is the sound. The owner's answers, the same
day, each the recommended choice of two or three:

- **How hard: a small hop.** It leaves at `LAUNCH`, half a jump's speed, so it tops out about 0.6 tiles up: a knock
  from below, plainly not a jump. Weighed: a full jump's height (2.5 tiles, which would reach the higher coins), and
  70% of a jump (about 1.2 tiles).
- **Who: standing, walking and held.** Any mushroom whose foot is on the block's top (its `y` is the block's row plus
  one) in one of those three modes. A held one is knocked out of its hold: it flies with its old `resumeVx`, as a
  long hold let go would, and its pointer's or key's release later does nothing (the toy already swallows the click
  after a handled release, Task 15). Weighed: a held one stays pinned. A mushroom in the air, rising, perched or gone
  is not on the block's top and is not launched; one perched on a launched one rides it up, as on any rising carrier
  (section 13).
- **Over it: any part.** Its box overlaps the bumped block's column across, as section 17's "tile just above" does for
  the coin. One standing across two blocks is launched by a bump of either. Weighed: only its middle over the block.
- **Sideways: its own.** A walker keeps its speed across and lands walking; a stander goes straight up and lands
  standing. Weighed: knocked away from the bumper, as a risen mushroom walks off.

The launched mushroom is `jumping`: it collects a coin it touches, bumps a block it rises into, and lands on another as
any jumper does. A lit `?` block bumped with one standing on it both spends (a new mushroom rises out of its top, under
the launched one) and launches; the riser is cut at the block's top and touches nothing while it rises, so the two do
not meet until it walks.

**Ways out and masks.** No new state: a launch ends as a jump does, on landing or in a pit. Nothing reads or sends
anything. All of it is the instance's toy; the engine is unchanged.

## 20. No focus ring after a mouse press, 2026-12-10

The owner reported that since section 18 was built (#1516), a mushroom pressed with a mouse at a desk shows its focus
ring, which the owner wants only when a keyboard is in use. The cause: section 18 prevents a pointer down's default, so
the press starts no selection, and that also stops the browser focusing the button on its own (a mouse's focus shows no
ring). The toy then focuses the button by script, and Chromium counts a script's focus as one that shows a ring. The
fix passes `focusVisible: false` to that focus, so a pointer's focus shows none and a key's (Tab, then Enter or Space)
still does, as the rest of the forum's focus rings do (CLAUDE.md, "An accessible path costs what the obstacle costs":
focus for a keyboard is kept). A browser that does not know the option may still show the ring after a press; the ring
for a keyboard is never lost.

The two places that hand focus to the first mushroom when the focused one is taken away (a pit, a new level) are left
as they are: a script's focus there follows whether the focus it replaces showed a ring.
