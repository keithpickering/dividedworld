Record, written 2026-12-06.

# Button accents, and Fan Site's red, yellow and plain heads

## Design

The owner asked whether Fan Site's bolt-block buttons could take the colors of the letters in a Mario game logo (red,
green, yellow, blue, violet). A mockup on the demo world drew two ways of handing them out: a color per action (Quote red,
Spin Thread green, Edit yellow, History violet, Report blue) and colors cycling down the page. The owner found both too
busy: a row of five colors under every post pulls the eye from the post's own effects, which are where the game is. Three
things were kept:

1. **Primary buttons are red.** Send, Save, the new-thread form's Start thread, the held posts' bar and every other button
   the engine already marks primary (`data-kb-primary`) take a red bolt block: a red face, red rivets and a red bevel.
2. **The board's Start a thread opener is red too** (the owner's answer, 2026-12-06). It opens the new-thread form and is
   not that form's primary, so the engine gives it a mark of its own: the `create` accent.
3. **Search is yellow, everywhere** (the owner's answer, 2026-12-06): the banner's Search button and the search page's
   Search, which is that page's primary. The engine marks both with the `search` accent.

Every other button stays blue, the BBCode toolbar's included.

The owner also asked to **remove the bronze block from the column heads' cells** (`--kb-head-bg`'s first layer): it did
little. The heads keep the grid-of-squares texture, which is the same bar the current-page band already draws without the
block (`--kb-pager-here-bg`), so after this change the two are one value.

### The accent, in the engine

A Chrome button (`BoardButton`) takes `accent?: 'create' | 'search'`, written as `data-kb-accent`. An accent is a face a
theme may give a kind of button; it says what the button does, never how it looks, and each accent's default draws the
button exactly as it is drawn today, so no theme but Fan Site changes.

Tokens (engine/ui/tokens.css), each family with a face, a label, a label shadow, an edge, and a face and label under the pointer:

| Family | Drawn on | Defaults to |
|---|---|---|
| `--kb-button-create-{bg,fg,fg-shadow,edge,hover-bg,hover-fg}` | a plain button with `accent="create"` | the plain button's tokens |
| `--kb-button-search-{…}` | a plain button with `accent="search"` | the plain button's tokens |
| `--kb-button-primary-search-{…}` | a primary button with `accent="search"` | the primary button's tokens |

and `--kb-button-primary-edge`, the primary button's edge, defaulting to `--kb-button-edge`.

Weighed:
- *A color per action, or cycling colors* (the mockup): too busy beside post effects (the owner).
- *Mark the opener `primary`*: primary also means larger, bold and a second pixel in forced colors, and "a form's one
  primary button" is what primary says; the opener is no form's button. Rejected for an accent.
- *One accent family with `var()` fallbacks and no declared defaults*, so a primary search button falls back to the primary
  face: fewer tokens, but contrast.ts reads declared tokens and would have to guess which fallback a button takes. Declared
  families keep every pair a plain row of `PAIRS`. Chosen: declared families.

base.css draws each accent after the primary rule, with `:not(:disabled, [aria-disabled='true'])`, so a disabled accented
button still draws disabled, and a pressed one (the opener's `aria-expanded`) is dimmed by the same filter as any button.
In forced colors an accent changes nothing (forced colors replace face, label and edge).

The theme picker's miniature draws Start a thread on the `create` family, so a theme's tile shows the opener as the board
does.

contrast.ts holds each family's label on its face at rest, under the pointer and pressed, at 4.5:1, as it holds the
plain and primary buttons.

### Fan Site

- Primary: a red bolt block. Face the mockup's bright red (`#d42420`, a `#a01014` band, `#c01e22` below) under red rivets, its top highlight taken from the mockup's `#e8706a` (3.0:1 under white) to `#c84842` (4.7:1, 4.5:1 pressed) at the owner's word, edge `#f6a8a0` / `#480606`, white label on a
  black drop. Under the pointer, lighter.
- `create`: the primary's face, label and edge.
- `search` and `primary-search`: a yellow bolt block with a dark brown label (white on yellow cannot be read). Its rivets
  are an amber dark enough to see on the yellow and light enough to hold the label at 4.5:1, since contrast.ts reads every
  stop a face paints.
- `--kb-head-bg`: the bronze block layer is removed.
- The file's header comment says so.

### Rules this touches

No state, payload, Act or private fact is added. The forum's controls meet the usual contrast standard, held by
contrast.ts. Engine and instance: the accent is the engine's interface; its colors are the instance theme's.

### Open

Nothing.

## Plan

### Task 1: the accent in the engine

Model: inline

Files: `engine/ui/button/BoardButton.tsx` (`BoardButton`), `engine/ui/tokens.css`, `engine/ui/base.css` (after the primary
rules), `engine/ui/board/NewThread.tsx` (the toggle), `engine/ui/search/BannerSearch.tsx`, `engine/ui/search/SearchScreen.tsx`
(the submit), `engine/ui/contrast.ts` (`PAIRS`, `PRESSED_PAIRS`), `engine/ui/account/ThemePicker.tsx` (`SCOPE`),
`engine/ui/account/account.css` (`.kb-tp-btn`), `tools/theme-preview.mjs` (`OPTIONAL_TOKENS`).

Tests first:
- BoardButton writes `data-kb-accent` for an accent and nothing without one.
- The board's Start a thread toggle carries `create`; the banner's Search and the search page's Search carry `search`.
- contrast.ts: a sheet whose `--kb-button-create-fg` sits too close to `--kb-button-create-bg` fails (and the same for the
  search, primary-search and hover pairs); the engine's own tokens pass.
- The theme picker's miniature draws Start a thread on the `create` tokens.

### Task 2: Fan Site's faces and heads

Model: inline

Files: `instances/divided-world/ui/themes/fan-site.css`, in all three of its blocks alike.

Tests first, in `instances/divided-world/ui/themes.test.tsx`:
- Fan Site's primary and `create` faces paint red, its `search` and `primary-search` faces yellow, and its plain face
  stays the blue it is.
- Fan Site's `--kb-head-bg` paints no bronze (`#5a3a00`, `#6e4800`, `#2a1800`).
- The existing contrast and dark-block checks pass on the new file.

## Review focus

- Specificity: an accented button under the pointer, pressed, disabled and `aria-disabled` draws the accent's or the
  disabled face as intended, in House and in Fan Site.
- The search page's Search, primary and accented, keeps its primary size and weight.
