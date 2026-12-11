Record, written 2026-12-11.

# A theme named in the address: design

A signed-out visitor sees the front door in the house theme, at the device's light or dark. This design lets the address
name the board theme and mode to show instead, so the owner can link to the front door in any of the instance's themes:

`/?theme=midnight`, `/?theme=house&mode=dark`, `/t/abc?theme=fan-site`

It was settled with the owner in one session, from a question asked in chat ("Can we accept a query string on the front
door to display it with an arbitrary one of the six board themes?").

## 1. What was decided

**Two parameters, `theme` and `mode`.** `theme` is a theme's key as the instance's `InstanceUi.themes` lists it
(Divided World's are `house`, `blue-steel`, `midnight`, `hot-rod`, `fan-site`, `minimal-green`). `mode` is `light` or
`dark`. Either may come alone. Neither name is read by any route today, so neither collides.

**Signed out only, on every page.** The parameters count wherever the address carries them while nobody is signed in:
the front door at `/`, `/b/…`, `/t/…` and `/c/…`, and the glass pages in the same frame (which ignore board themes
anyway). Weighed: only the addresses that draw the front door. That needs the app to know which routes those are, a
second list beside the routes that drifts the first time a route is added. The owner chose every signed-out page.

**Signed in, the account wins.** A signed-in player's look is their saved preference, whatever the address says. A
visitor who signs in from a themed address gets their account's look; one who signs out at a themed address gets the
address's.

**Only while the address carries it.** The look is the address's, not the visit's: a move to an address without the
parameters shows the device's look again (the house theme, the device's mode), and Back to the themed address shows its
theme again. Weighed: keeping it for the rest of the visit. That needs a store for it and a way to end it, and a link
meant to show one theme would leak into the next page the visitor opens. The owner chose the address alone.

**Never remembered for the loading screen.** Each apply of a look today remembers its colors for the next first load's
splash (`engine/ui/frame/splash/remember.ts`). A look from the address is not remembered, so opening `?theme=hot-rod`
once does not make the next plain visit load in Hot Debate's colors. The first frame of a themed visit is still the
splash in the remembered colors (the house theme's, for a visitor), and the app's first apply turns it to the address's
theme; the splash script is not taught to read the address, because it has no colors for a theme it has never seen.

**Unknown values fall back.** A `theme` the instance does not offer shows the house theme, as an unknown saved theme does
today (`resolveAppearance`). A `mode` other than exactly `light` or `dark` follows the device. A theme with one mode
keeps it whatever `mode` says, as it does for a saved preference: only the house theme has both.

## 2. The rules this touches

- **The layers.** All of it is engine and composition root. The engine reads two parameter names of its own and keys
  from `InstanceUi.themes`; it never names an instance or a theme.
- **The masks.** Nothing is read from the server or computed from a private fact. The look is a function of the address
  alone; signed out, the board loaders answer a marker with no request, so the parameters are never sent.
- **Ways out.** No state is added for a player, a character or a post. A visitor leaves the address's look by moving
  to any address without it, or by signing in.
- **Accessibility.** Each theme is one a player can pick in Settings and holds the same standards there. The front door
  still draws card effects at full colors unless the device asks for more contrast; a theme does not change that.
- **Copy.** None: no word a player reads changes.

## 3. Open

Nothing.
