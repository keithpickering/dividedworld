# A card browser: a bench

Record, written 2026-12-17. A mockup for the owner, not a change to the engine and not a design.

The owner's ask, while rewriting the Strategy Guide: "Most notable is the removal of the giant table of every Card,
which is just not really sustainable. I think this should be given a more substantial UI: the same modal as opened by
the vending machine info icons, but accessed from a format that shows all cards. Maybe a fan format, like the mobile
hand, with a search bar to filter the results?"

## What is here

- `card-browser.html`: the bench, one file with nothing to fetch. Open it in a browser.
- `bench.src.html`: its source. `build.mjs` packs it with `cards.json`, the faces under `faces/` and the glass's two
  typefaces into `card-browser.html`.
- `faces/`: each of the instance's 57 cards as the engine's `Postcard` draws it at the sheet's size (276px),
  photographed from the end-to-end build on 2026-12-17 and saved as WebP. They are pictures of the cards as they stood
  that day, and go stale as the cards change.
- `cards.json`: each card's name, flavor, kind, rarity, price and words, read from the guide's card table and from
  `facesOf` (`engine/ui/cards/faces.ts`) on the same day.

## What it shows

The switch at the bottom left changes the screen (desktop, a 390px phone), the layout and the page.

- **Fan.** The cards on the desktop hand's arc, or the phone hand's row with its middle card upright, one card in the
  middle at a time. A press on another card, the arrow keys, a wheel, a drag or the slider under it turns the fan; a
  press on the middle card, or Read the whole card, opens the info dialog.
- **Grid.** The same cards in rows at the hand's fan size, to compare. A press opens the dialog.
- **Search and chips.** Search reads a card's name and its words; the chips narrow by flavor, kind, rarity and On sale.
  A search with no result says so and offers Show every card.
- **The dialog.** The Vending Machine's card info (`engine/ui/vending/Vending.tsx`), with the slot left out, since the
  browser holds cards that have no slot, and a step to the card either side.
- **Guide › Cards.** Where the guide's table stood: a door to the browser.

## What it is not

Not code to copy, and not the glass as built: its ground, panes and dialog are drawn by hand after the screenshots of
the Vending Machine on the same day, and its words are placeholders for a design to settle.
