# The glass language session's reference board

Record, written 2026-12-03. The board the glass language design session
(`docs/plans/2026-12-03-glass-language-design.md`) drew with the owner, as the owner approved it after five rounds:
"This is good! Remaining feedback is much more minor." It is the reference for how the glass looks from that design
on. It amends the look of the boards in `docs/research/2026-10-29-two-worlds/`, which stay the reference for what
each screen holds.

`glass-look.html` is one page, not one screen at a fixed size. Open it in a browser; the switch at the bottom left
changes between three screens drawn in the look:

- **Season**: a title lockup with a fact strip, a row of tabs, and a pane holding a table whose row under the pointer
  is lit.
- **My characters**: cards with art, where only a card's name plate lights, and a pane of stats and actions.
- **Settings**: tabs down the side and an options list.

Under the screen stands a specimen of the HUD's top edge with the same seam, parked on the aura tab.

What it settles, by the design's sections: the air and its two lights (§3, §4), the frosted pane and its edge (§5),
the light that follows the pointer (§6), the seam (§7), and the four meanings of cyan (§8): ink and a bar for the
current, a border for the primary action, a fill only under the pointer or the keys.

What it is not:

- **Not code to copy.** Its shader draws the drifting air on every frame; the build draws each layer once and slides
  it (the design, §4). Nothing in it is a token, its numbers are starting values, and its lengths are the mock's own.
- **Not compared by a machine.** It is not in `e2e/boards.spec.ts`'s folders and has no manifest. The plans say what
  is built and what holds it.
- **Not the words.** Its sample names, figures and labels are placeholders.

It loads Anton and Barlow Condensed from the instance's own files (`instances/divided-world/ui/fonts/`), so it is
opened from a checkout. The air needs WebGL; without it the page shows the ground alone, as the build does.

The rounds before it, and the variants the owner turned down (flat plates, bevels on every element, flat with brighter
fog), are in `.impeccable/mocks/glass-language/`, with the source this board was built from
(`glass-look.src.html`).
