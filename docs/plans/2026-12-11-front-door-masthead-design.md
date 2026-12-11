Record, written 2026-12-11.

# The front door's masthead: design

Two notes the owner gave while trying the address's theme (`docs/plans/2026-12-11-address-theme-design.md`) on the
front door, filed as #1568 and #1569 and settled with the owner in one session.

## 1. What was decided

**The phone front door keeps the room a theme leaves for its scene (#1568).** The owner saw Fan Site's toy covered by
the logo and asked for taller banners on the themes that draw something along the banner's foot. The cause is one rule:
the front door's phone banner (`engine/ui/front-door/front-door.css`, inside `@media (max-width: 40em)`) sets its own
padding and adds only the art's clear (`--kb-banner-art-clear`), where every other banner rule in `frame.css` adds
`max(--kb-banner-art-clear, --kb-banner-scene-clear)`. A theme whose foot is a scene and not art (Fan Site's 64px,
Midnight's 34px) loses its clear on the phone front door, and the name sits on the scene and the toy drawn over it. Hot
Debate's foot is art, its clear is counted, and its banner is right. At a desk the front door uses `frame.css`'s rule and
every theme is right.

So the phone front door adds the same `max(...)` as every other rule. On a 390px phone Fan Site's front-door banner goes
from 65px to 129px, Midnight's from 65px to 99px; Hot Debate's stays 105px.

Weighed:
- *Also more headroom on the front door for every theme with art or a scene*, since its name is larger than the forum's.
  The screenshots showed the larger name already clear of the foot once the clear is counted, and Hot Debate (whose clear
  was counted all along) already right. The owner chose the fix alone.

**The logo is not a link on the page it would link to (#1569).** The masthead's name links home (`/`). On the front door
that is the page itself, and following it reloads the front door without the address's theme, which the owner found odd
and said "doesn't really need to be a link in this context". At `/`, signed in or out, whatever the address's search
says, the name is drawn as text with the same look; on every other page it links home as now. A screen reader hears the
site's name rather than a link to the page it is on, and Tab skips it there.

Weighed:
- *Only on the signed-out front door.* Narrower, but leaves the signed-in board index at `/` linking to itself, which
  does nothing either.
- *Keep the link and carry `theme` and `mode` on it while signed out.* It is still a link to the page itself, and every
  other link a visitor follows drops the theme anyway, as the address-theme design chose ("Only while the address
  carries it").

## 2. The rules this touches

- **The layers.** Both changes are engine (`engine/ui/front-door/front-door.css`, `engine/ui/frame/Frame.tsx`). The
  scene and art clears stay each theme's tokens; no instance name enters the engine.
- **An accessible path.** The name is decorative text on the masthead, held to no contrast ratio; as plain text it keeps
  that look. The forum's ways home are unchanged off `/`, and at `/` there is nowhere for the name to take a reader.
- **No player is ever stuck; the masks.** No state, response, payload or timing is added.

## 3. Open

Nothing.
