# The Effects Deck's end card, a mock-up

Record, written 2026-12-24. The end card was the glass's page heading, cut off at its sides. The owner asked for a plate of its own, "an
appealing layout overall that includes the divided world coin", and movement "like our card titles throughout". Two layouts were put to
the owner, the coin beside the title and the coin above it. The owner chose this one: "go with the stacked one, line across the screen.
Looking great".

- `end-card.mp4`: what the owner approved, 4 s. Its haze is the filmed card's preview with the old plate painted out, so it is softer than
  the real one.
- `end-card.webp`: the card at 3 s.
- `end-card.html`: the drawing alone, without the haze. Open it in a browser; it plays as the page loads.

The coin's middle line runs on across the whole picture. The two plates are the card titles' (`instances/divided-world/ui/deck/label.css`),
and wipe in as they do.

## The board's themes above the line

The owner then asked for one more touch: "As the line shows up to divide the screen, a quick circular mask (similar to card landings) reveals a
top half of the screen that then quickly cycles between all our different board skin headers/backgrounds". They approved this mock-up the same
day: "this looks really nice!"

- `end-card-skins.mp4`: what the owner approved, 5 s. `end-card-skins.webp`: the card at 4 s. `end-card-skins.html`: the drawing alone.
- `skins/`: each theme's banner as the page draws it, without its words, with only that theme's own sheet on the page (see issue #2585).

The half above the line opens in a circle from the coin's middle, 0.18 s in, and each theme opens over the one before it, 0.34 s apart, each
circle taking 0.42 s: Fan Site, Midnight, Hot Debate, Minimal Green, Blue Steel, House. House stays to the end. The order goes from dark to
white once only, so nothing that large flashes. Hot Debate's flames move. Fan Site's level stands still here, and may move in the real card.
Minimal Green shows its boards bar at its foot, since its banner alone is black.

## The film's own flames

Hot Debate's fire on the site is adapted from a work under CC BY-SA 3.0, and whether its share-alike terms would reach a film is not a question to
leave open. The owner chose flames of the film's own, with "that webby 90s-00s gif look if so - not necessarily low resolution, but something
more like real simulated fluid". `instances/divided-world/ui/deck/flames.py` simulates burning gas and writes `flames.png` beside it: 36 frames, one above another with
the first at the top, each 640 by 200 (202 in the file, its top and bottom rows drawn twice), 30 a second, on black, in 64 colors, and joining at the sides. It takes nothing from the site's fire. The same
versions of numpy, scipy and pillow give the same bytes. `end-card-own-flames.mp4` is the card with them: a frame's pixel is one of 1920, so the
fire is 200 high there, 80 of the banner's, and its first frame is at 0.86 s, as Hot Debate opens.

The mock-ups with the earlier fire (`end-card-skins.mp4`, `end-card-skins.webp` and `skins/fire.png`) are kept as the record of what was approved, and are
no part of the film. Their fire is adapted from "Animated fire" by Nevit Dilmen, 2008 (https://commons.wikimedia.org/wiki/File:Animated_fire_by_nevit.gif),
under CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/), and is offered under that same license. Changes: the site's own adaptation of it
(`instances/divided-world/ui/themes/hot-debate/CREDITS.md`), its 24 frames enlarged 2.5 times and put in one strip.

## The order, changed

The owner approved the flames ("yes, use these flames, nice work") and asked for one change: Minimal Green's circle could not be seen opening over Hot Debate,
since both are black. Midnight and Hot Debate change places: Fan Site, Hot Debate, Midnight, Minimal Green, Blue Steel, House, at the same times. So
the flames' first frame is at 0.52 s. The clips above show the first order.
