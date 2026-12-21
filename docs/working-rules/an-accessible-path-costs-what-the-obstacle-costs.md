# An accessible path costs what the obstacle costs

Incident. In the core-loop design session of 2026-10-28 (docs/plans/2026-10-28-core-loop-design.md), the first
draft of the Whoops! card gave keyboard and screen-reader users a "wash it off" control that cleared the ink at once:
an accessibility path that skipped the card's whole cost. The owner caught it.

The owner's words. "The inconvenience must remain, so we should have a timer of some kind. It should not feel like a straightforward option to exploit accessibility features to get through things that are *supposed* to be tough to get through. There is a delicate balance to strike here, because accessibility is about maximizing usability, and a game (as opposed to a website) is about striking a balance between usability and difficulty. Any standard that prioritizes accessibility in a traditional sense will always lead toward 100% usability, 0% difficulty, which for a game is undesirable" (the owner, 2026-10-28).

Incident. Extended in the front-door design session of 2026-11-27 (docs/plans/2026-11-27-front-door-impact-design.md):
Brighter effects, which falls below the contrast standard and is opt-in on the board, was proposed as the front
door's default, since a visitor has no settings and the door's rainbows were dull at standard colors.

The owner's words. "I'd say it's forgivable to enable that for the front door just so people really get the full impact, considering the content is just a means to an end", and "Bright by default with the prefers-contrast check is acceptable" (the owner, 2026-11-27).

Incident. Extended in the House sky build of 2026-12-05 (docs/plans/2026-12-05-house-sky-masthead-design.md): the
House masthead was built a step deeper than its mockup's bright sky corner so that the site's name and tagline held
the banner's contrast pairs, and the owner found it lost the look. The name is a logotype, which WCAG's own contrast
criterion exempts; the tagline is not, and was held at 4.5:1.

The owner's words. "I think it loses a bit without the brighter blue. I would be willing to make an exception on contrast considering the stakes - the user who can't read it loses essentially nothing but the name of the site they already know they are on", and of the tagline, "the rule update in Claude.md should note that this is in effect decorative text, user understanding does not meaningfully fall from it being a bit harder to see" (the owner, 2026-12-05).

Incident. Extended in the window title bar design session of 2026-12-10
(docs/plans/2026-12-10-window-titlebar-design.md): the board gained a Windows 98 title bar whose gradient each player
chooses. Win98's own default, navy `#000080` to `#1084D0`, puts white words at about 4.0:1 on its light end, and black
words fail on its navy end, so no ordinary text color held the forum's 4.5:1 across the bar.

The owner's words. "Exempt it as decoration" (the owner, 2026-12-10, choosing among judging contrast only where the words sit, exempting the words as decoration, and allowing only pairs that hold 4.5:1 across the whole bar): the bar repeats the page's title, which the browser's tab and a screen reader already give.

Incident. Extended in the toolbar icons review of 2026-12-20 (#2099): the toolbar's icons were redrawn in IE5's
manner, and on a phone the title bar, at 26px with 24 by 22 caption buttons so that each met the 24 by 24 touch target,
stood larger than the toolbar. IE5's title bar was smaller than its toolbar. The buttons touch, so slop could not widen
them sideways, and the 18 by 16 drawing that keeps the bar smaller falls below the target.

The owner's words. "I'll accept the smaller target. These are not necessary UI controls: minimize and close are a Toy, and maximize is a fullscreen control that devices have already" (the owner, 2026-12-20).
