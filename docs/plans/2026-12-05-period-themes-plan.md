Record, written 2026-12-05.

# Period themes, a skin of its own for each: plan

The plan for `docs/plans/2026-12-05-period-themes-design.md`. The boards are
`docs/research/2026-12-04-period-themes/00-house.html` (House is its direction A, Factory) and `01-tributes.html`;
their generators, `gen.mjs` and `gen-tributes.mjs`, hold each sketch's values. The boards are references for the look,
not code to copy: they use a noise filter, see-through paint and web fonts, none of which a theme file may (the
design's section 3).

One release. No migration, no setting, no word a player reads. Every task tests first and shows its red run. Tasks 1 to
6 are the engine and the instance's fonts; tasks 7 to 12 are one theme each and may be built in any order after them.

## The tokens this adds

Each is added to `engine/ui/tokens.css` with the default shown, so a theme that sets none draws what it draws today,
except that Start a thread's icon becomes a glyph and so is hidden by default (Task 2).

| Token | Default | What it is |
|---|---|---|
| `--kb-font-logo` | `var(--kb-font-heading)` | the logo's face |
| `--kb-logo-weight`, `--kb-logo-style`, `--kb-logo-case` | `bold`, `normal`, `uppercase` | the logo's weight, slant and case |
| `--kb-logo-fg-2`, `--kb-logo-weight-2` | `var(--kb-logo-fg)`, `var(--kb-logo-weight)` | every second word of the name |
| `--kb-logo-edge-width`, `--kb-logo-edge-color` | `0px`, `currentColor` | an outline drawn under the fill (`-webkit-text-stroke` with `paint-order: stroke fill`) |
| `--kb-logo-rule` | `0 none` | a rule under the name (`border-bottom`) |
| `--kb-banner-pad` | `16px` | the banner's padding above and below its words |
| `--kb-banner-scene` | `none` | background layers drawn along the banner's foot, each an inline SVG with its position, size and repeat |
| `--kb-banner-scene-clear` | `0px` | how far the banner's foot is lowered so the words stand above the scene |
| `--kb-table-radius-tl`, `--kb-table-radius-tr` | `var(--kb-radius)` | a table's top corners |
| `--kb-button-font`, `--kb-button-style` | `var(--kb-font-body)`, `normal` | a button's face and slant |
| `--kb-button-edge-width` | `1px` | a button's border width; `--kb-button-edge` may now hold one to four colors |
| `--kb-button-pad`, `--kb-button-pad-small` | `0.35em 0.9em`, `0.25em 0.6em` | a button's padding |
| `--kb-button-skew` | `0deg` | a button's slant; its glyph and label are slanted back |
| `--kb-button-glyph` | `none` | a `display` value for the glyph: `none` or `inline-grid` |
| `--kb-button-disc-size`, `--kb-button-disc-radius` | `1em`, `0px` | the box the glyph sits in |
| `--kb-button-disc-bg`, `--kb-button-disc-fg`, `--kb-button-disc-edge` | `transparent`, `currentColor`, `transparent` | the disc's face, the glyph's ink, the disc's border |
| `--kb-folder-old`, `--kb-folder-new`, `--kb-folder-hot`, `--kb-folder-new-hot` | `none` | a theme's own drawing of each thread state, an inline SVG |
| `--kb-folder-art`, `--kb-folder-own` | `none`, `inline-block` | `display` values: which of the theme's drawing and the engine's folder shows |

A bar's material needs no token: `--kb-head-bg` and `--kb-bar-bg` already take layers of inline SVG and gradients.

## Task 1: the tokens, and the rules that read them

Model: sonnet

Files: `engine/ui/tokens.css`, `engine/ui/base.css` (`.kb-button` and its small, primary and pressed rules; `.kb-table`
and its four corner-cell rules), `engine/ui/frame/frame.css` (`.kb-banner`, `.kb-logo`, and the phone rules that set
the banner's padding), `engine/ui/frame/Frame.tsx` (the logo, line 111).

- `.kb-logo` reads the logo tokens. `Frame.tsx` writes `ui.copy.siteName` as one `<span>` per word with the spaces
  between them kept as text, so the link's accessible name is unchanged; an even word reads `--kb-logo-fg-2` and
  `--kb-logo-weight-2`.
- `.kb-banner`'s background becomes the banner art, then `var(--kb-banner-scene)`, then `var(--kb-banner-bg)`. Its
  padding is `--kb-banner-pad`, and its foot adds the larger of `--kb-banner-art-clear` and `--kb-banner-scene-clear`.
  Every rule that sets the banner's padding takes the same sum.
- `.kb-table`'s radius is the two top tokens then `--kb-radius` twice; the two top corner cells take one pixel less than
  their token, floored at 0, as `--kb-radius-inner` does today.
- `.kb-button` reads the font, style, edge width, padding and skew tokens; `border-color` takes `--kb-button-edge`.
  `.kb-button-glyph` (Task 2 writes it into the markup) is `display: var(--kb-button-glyph)`, a box of
  `--kb-button-disc-size` with the disc tokens, `flex: none`, and both it and `.kb-button-label` are slanted back by the
  skew.

Tests first:
- `e2e/chrome-button.spec.ts`: with `--kb-button-skew: -14deg` set on the root, a button's box is a parallelogram and
  its label's box is upright; a small button's target is at least 24px high and wide; the focus ring shows.
- `e2e/banner-height.spec.ts`: with a scene token and `--kb-banner-scene-clear: 44px`, the banner's foot is 44px lower
  and the logo's, the tagline's, the address's and the search box's boxes all end above the strip, at the desktop and
  phone widths and at 200% text size.
- `engine/ui/frame/Frame.test.tsx`: the logo's accessible name is the site name; each word is its own element.
- `engine/ui/tables.test.tsx`: no rule rounds a box a post's words draw from the table tokens (the ORIGIN box, a quote,
  code, a spoiler).

## Task 2: the board button and its glyphs

Model: sonnet

Files: new `engine/ui/button/BoardButton.tsx`, `engine/ui/button/glyphs.tsx`, `engine/ui/button/BoardButton.test.tsx`,
a story `engine/ui/button/BoardButton.board.stories.tsx`.

`BoardButton` renders the Chrome button: a `<button>`, or the router's `Link` when given `to`, or a `<span>` when given
`as="span"` (the record's current kind). Props: `glyph?: GlyphName`, `size?: 'small'`, `primary?: boolean`,
`className?` (added after `kb-button`), and the element's own attributes and `ref`, passed through. It writes
`<span class="kb-button-glyph" aria-hidden="true">` holding the glyph's SVG when a glyph is named, and the children in
`<span class="kb-button-label">`.

`glyphs.tsx` holds each glyph as one SVG in a 16 by 16 viewBox, drawn about the box's center so it sits in the middle
of a disc at any size, in `currentColor`, with `focusable="false"`. The names: `quote`, `spin`, `edit`, `history`,
`report`, `send`, `save`, `cancel`, `preview`, `start`, `refresh`, `down`, `follow`, `unfollow`, `search`, `boards`,
`play`, `appeal`, `vote`, `embed`, `go`, `sound`. Five are drawn in the boards' generators (`GLYPH` in `gen.mjs`):
`start` (there `new`), `send` (there `reply`), `quote`, `spin`, `edit`. The story shows every glyph, bare and on a disc,
at both sizes, for the owner's review in the PR.

Tests first (`BoardButton.test.tsx`): the accessible name is the label alone; the glyph is `aria-hidden`; no glyph
element is written when none is named; `to` renders a link, `as="span"` a span; `aria-pressed`, `aria-expanded`,
`aria-current`, `type`, `disabled` and a `ref` reach the element; `size` and `primary` write `data-kb-size="small"` and
`data-kb-primary`.

## Task 3: every site uses the board button

Model: sonnet

Each hand-written `className="kb-button…"` becomes a `BoardButton`. A site keeps its second class, its attributes, its
`ref` and its children exactly. The sites and their glyphs:

| File | Buttons | Glyph |
|---|---|---|
| `engine/ui/thread/Post.tsx` | Quote; Spin thread (two sites); Edit; Report | `quote`; `spin`; `edit`; `report` |
| `engine/ui/thread/SelectionQuote.tsx` | Quote | `quote` |
| `engine/ui/thread/lines.tsx` | History | `history` |
| `engine/ui/thread/Thread.tsx` | the new-posts bar (a link and a button) | `down` |
| `engine/ui/thread/Follow.tsx` | Follow this thread; Unfollow this thread | `follow`; `unfollow` |
| `engine/ui/composer/Composer.tsx` | Send and its two other labels | `send` |
| `engine/ui/composer/EditPost.tsx` | Save; Cancel | `save`; `cancel` |
| `engine/ui/composer/QuoteSomeone.tsx` | Cancel | `cancel` |
| `engine/ui/composer/Editor.tsx` | Preview; Embed; Keep as link | `preview`; `embed`; `go` |
| `engine/ui/composer/Toolbar.tsx` | the formatting buttons | none: each shows its own character |
| `engine/ui/composer/BarredNote.tsx` | Write an apology; See the move | `edit`; `go` |
| `engine/ui/spin/SpinForm.tsx` | the submit and its other labels; Cancel | `spin`; `cancel` |
| `engine/ui/board/NewThread.tsx` | Start a thread (its `<Icon name="start" />` goes); Start thread | `start`; `send` |
| `engine/ui/board/Board.tsx` | Show | `refresh` |
| `engine/ui/search/BannerSearch.tsx`, `engine/ui/search/SearchScreen.tsx` | Search | `search` |
| `engine/ui/frame/Frame.tsx` | Boards | `boards` |
| `engine/ui/modal.tsx` | Close | `cancel` |
| `engine/ui/bbcode/Video.tsx` | Play | `play` |
| `engine/ui/cards/Forms.tsx` | Appeal (two sites, the board's branch only) | `appeal` |
| `engine/ui/profile/Record.tsx` | the kind filter (a span and a link) | none |
| `engine/ui/characters/CharactersFailed.tsx` | Try again | `refresh` |
| `engine/ui/polls/Poll.tsx` | Vote or Change ballot; Withdraw; Show older ballots | `vote`; `cancel`; `down` |
| `engine/ui/polls/PollDraft.tsx` | Add a poll; Add option; Remove; Remove poll | `start`; `start`; `cancel`; `cancel` |
| `engine/ui/profile-edit/Cropper.tsx` | the five recrop and shape buttons | none: each is a sentence |
| `engine/ui/front-door/FrontDoor.tsx` | Sound: on or off | `sound` |

`start` leaves `engine/ui/board/Icons.tsx`'s `ICONS` once nothing reads it.

Tests first:
- A new guard, `tools/check-board-button.mjs` with `tools/test-board-button.mjs`, added once to `STEPS` in
  `tools/build.mjs`: no file under `engine/ui/` or `instances/` but `BoardButton.tsx` writes the class `kb-button` on an
  element (a class that only begins with it, such as `kb-button-row`, is let through). Poisons for its self-test: a
  `className="kb-button"` in a screen; one inside a template string with a second class; one in an instance's file.
- The existing tests and e2e specs that find these buttons by role and name pass unchanged; one that finds a button by
  its text node is moved to role and name.

## Task 4: the slot a theme's board icons are drawn in

Model: sonnet

Files: `engine/ui/board/Icons.tsx`, `engine/ui/board/icons.css`, `engine/ui/board/Board.tsx` (`ThreadRow` and
`Legend`), `tools/check-theme.mjs`, `tools/test-theme.mjs`.

`Icons.tsx` gains `Folder({ isNew, isHot })`: the engine's folder (`<Icon name={folderIcon(isNew, isHot)} />`) wrapped
with `display: var(--kb-folder-own)`, beside a 24 by 20 `<span class="kb-folder-art" data-kb-folder="…">` with
`display: var(--kb-folder-art)` whose background is that state's token, centered and not repeated. Both are
`aria-hidden`; `folderState`'s hidden text stays where it is. `ThreadRow` and the three lines of `Legend` use `Folder`.
Under `forced-colors: active`, `icons.css` shows the engine's folder and hides the art whatever the tokens say.

`check-theme.mjs`: a theme that sets any of the six folder tokens sets all six, with `--kb-folder-art: inline-block`
and `--kb-folder-own: none`, in every block it writes.

Tests first:
- `engine/ui/board/Icons.test.tsx`: `Folder` writes both drawings, each `aria-hidden`, with the state on the art.
- `e2e/boards.spec.ts`: with the six tokens set on the root, a thread row shows the art and not the folder; under
  emulated forced colors it shows the folder and not the art.
- `tools/test-theme.mjs`, poisons: a theme that sets three of the four drawings; one that sets the drawings and leaves
  `--kb-folder-own` out; one whose dark block sets them and whose `:root` does not.

## Task 5: the checks and the picker's miniature

Model: sonnet

Files: `engine/ui/contrast.ts`, `web/contrast.test.tsx`, `tools/check-theme.mjs`, `tools/test-theme.mjs`,
`tools/theme-preview.mjs`, `tools/test-theme-preview.mjs`, `engine/ui/account/ThemePicker.tsx` and its stylesheet.

- `contrast.ts`, `PAIRS`: `--kb-logo-fg-2` on `--kb-banner-bg` at 3. A second list, read only when the ground token
  resolves to something other than `transparent`: `--kb-button-disc-fg` on `--kb-button-disc-bg` at 3. `currentColor`
  as the disc's ink is read as the button's label color.
- `check-theme.mjs`: a theme that sets `--kb-banner-scene` sets `--kb-banner-scene-clear` as a plain pixel length;
  every layer of the scene is an inline SVG followed by a position and a size whose height is a pixel length no greater
  than the clear, so no part of a scene can stand behind the words. `--kb-button-glyph`, `--kb-folder-art` and
  `--kb-folder-own` may hold only `none`, `inline-grid` or `inline-block`. `--kb-button-skew` is an angle between
  -20deg and 20deg.
- `theme-preview.mjs`, `OPTIONAL_TOKENS`, and `ThemePicker.tsx`'s `SCOPE` and `BoardPreview`: the miniature draws the
  logo's face, weight, style, case, second-word color and rule, the table's top corners, and the button's radius and
  skew.

Tests first:
- `web/contrast.test.tsx`: a sheet whose second logo word fails on the banner is reported; a disc whose glyph fails on
  its face is reported; a sheet with no disc face is not.
- `tools/test-theme.mjs`, poisons: a scene with no clear; a scene layer taller than the clear; a scene layer with no
  size; a scene layer that is a gradient; `--kb-button-glyph: block`; `--kb-button-skew: 45deg`.
- `tools/test-theme-preview.mjs`: a theme's new tokens reach its preview resolved to literals.
- `engine/ui/account/ThemePicker.board.stories.tsx` shows the six tiles; `e2e/boards/2026-11-06-board-look/19-theme-picker.ts`
  and its two neighbors are re-shot.

## Task 6: three font files

Model: sonnet

Files: `instances/divided-world/ui/fonts/` (three `.woff2` files and `OFL.txt`), `instances/divided-world/ui/glass.json`
(`fonts`, where Silkscreen, the board's badge face, already sits), `instances/divided-world/licenses.json`.

Saira Stencil One (regular), Fredoka (the 700 weight as a static file) and Bungee (regular), each from its own project's
repository under the SIL Open Font License 1.1, subset to Latin as the bundled faces are. Each gets a `fonts` entry (its
`ink` measured as the others' were), a `licenses.json` entry shaped as Silkscreen's, and its copyright line in
`OFL.txt`. `applyGlass` (`engine/ui/glass/apply.ts`) already adds every listed face to the document.

If the build session's network cannot reach a font's repository, it stops this task, says which host refused, and asks
the owner; it does not substitute another face.

Tests first: `tools/test-licenses.mjs` and the font check in `instances/divided-world/ui/index.ts` (a `fonts` entry
whose file is missing throws) fail before the files are added and pass after.

## Tasks 7 to 12: one theme each

Each task rewrites one theme file in the new tokens, from the board's generator values, redrawn within the design's
section 3: every material is explicit lines in flat, opaque colors; a scene is a strip in `--kb-banner-scene` with its
clear; dim marks behind the words are part of `--kb-banner-bg` and held as ground. A dark-only theme sets every token
on `:root` and in both dark blocks alike. Each theme draws its four board icons where the table below gives it icons,
the hot ones with its own flame mark, for the owner's review in the PR.

For each: tests first are `web/contrast.test.tsx`, `instances/divided-world/ui/themes.test.tsx`,
`web/a11y.test.tsx`, `tools/check-theme.mjs` and `tools/check-theme-preview.mjs`, each run red on the first draft that
fails it and then green; the theme's board and thread are shot at 1440 and 390 into
`docs/research/2026-12-04-period-themes/` beside the sketch, and shown in the PR.

| Task | Model | File | What it takes |
|---|---|---|---|
| 7. House (Factory) | sonnet | `instances/divided-world/ui/theme.css`, light and dark | `--kb-banner-pad: 12px`; pinstripes and the swoosh as layers of `--kb-banner-bg`, the swoosh sized and placed in rem so it follows the text size; the logo in bold italic Verdana, title case, the second word at normal weight; pinstriped `--kb-head-bg`; top corners 9px; pill buttons (`--kb-button-radius: 999px`), title case, glyphs on a dark round disc. No color. `PRODUCT.md`'s "black, white and grays" holds. |
| 8. Blue Steel | sonnet | `themes/blue-steel.css` | a drafting grid as layers of `--kb-banner-bg`; Saira Stencil One, uppercase, the second word steel gray, an orange rule; `--kb-head-bg` fading from steel blue to pale left to right under ribs; top left corner 9px; tablet buttons in Silkscreen uppercase with an orange square chip; the folders with an orange star. |
| 9. Midnight | sonnet | `themes/midnight.css` | dim stars in `--kb-banner-bg`; two ridgelines as the scene; Fredoka 700, title case, a lavender glow with a dark shadow under it and no edge; wood grain lines in `--kb-head-bg`; top corners 6px; buttons with 6px corners and a gold round disc; star icons. Replaces the Midnight design's decision 3 in part (the design's section 2). |
| 10. Hot Debate | sonnet | `themes/hot-rod.css` | its logo, band and fire unchanged; `--kb-button-skew: -14deg`, italic, bare glyphs; flame and ember icons. |
| 11. Fan Site | sonnet | `themes/fan-site.css` | the level strip as the scene (a block tile repeated along the foot; the stacked blocks, the mushroom and the floating blocks all at the right edge, so on a phone none of them reaches the tagline, which the owner found the first sketch's floating blocks did); Bungee, red with a white edge; a gold block as the first layer of `--kb-head-bg`, at its left; beveled buttons (`--kb-button-edge-width: 2px`, four edge colors) with corner rivets in `--kb-button-bg`, Silkscreen uppercase, no glyph; mushroom icons with full dome caps. |
| 12. Minimal Green | sonnet | `themes/minimal-green.css` | `--kb-logo-case: lowercase` in its own sans. Nothing else changes; no glyph. |

`e2e/boards/2026-11-06-board-look/` compares the House theme's type and places. Task 7 moves the landmarks its changes
shift (the banner's height, the buttons' boxes, the table's corners) to new manifests beside this design's boards and
says which it moved.

## Review focus

- A player who already chose a theme sees its new look without choosing it; every theme's key is unchanged.
- A scene's colors are not held against the words. Whether the logo, the tagline, the address or the search box can
  reach the strip at 200% text, on a phone, with a long site name, or while a logo font is still loading and the name
  is set in its fallback.
- A slanted button: its focus ring, its 24px target, its pressed look, and its label at 200% text.
- Each converted site keeps its attributes, its `ref` and its second class (`kb-new-thread-toggle`,
  `kb-selection-quote`, which is portaled to the page's body, `kb-menu-button`, `kb-modal-close`, `kb-record-kind`).
- Under forced colors every theme shows the engine's folders and a button with no glyph disc painted.
- No box a post's words draw is rounded by the table tokens.
- A dark-only theme writes each inline SVG three times; the size of each theme file as served.
- No glass screen renders a board button; `Forms.tsx` keeps `GlassButton` on its glass branch.
