Record, written 2026-12-06.

# The board button's glyphs, from Phosphor: design

The 22 glyphs a Chrome button draws in its disc (`engine/ui/button/glyphs.tsx`) were drawn by hand for the period themes
(`docs/plans/2026-12-05-period-themes-plan.md`, Task 2). They do the job, but they read as drawn in a hurry beside the
themes around them. This design swaps them for Phosphor Icons (MIT), drawn more deliberately. The board's pixel icons
(`engine/ui/board/Icons.tsx`: the folders, the nav icons and Who's online) stay as they are, because they were drawn to
the owner's own brief in `docs/plans/2026-11-06-board-look-design.md`.

The mockup is `docs/research/2026-12-06-phosphor-glyphs/`: real buttons from `engine/ui/base.css` and each theme that
draws glyphs (Blue Steel, Hot Debate, Midnight), with today's glyphs beside Phosphor's Regular, Bold, Fill and Duotone,
and `ink.txt`, each drawing's ink measured against the rule the glyphs' spec holds. Its generator is `gen.mjs` beside it.

It is engine work only. It adds no state, no setting, no migration and no response computed from anything private, and
one line of plain glass copy (section 4).

## 1. The weight: Bold

Decided by the owner from the mockup. Bold's stroke is 24 units on Phosphor's 256 grid, 1.5 units on the glyph's 16,
the same weight as today's glyphs, so a button keeps its weight in every theme.

- **Regular** was too thin: under a pixel inside a disc of about 14px, and nearly gone in Hot Debate's bare glyphs.
- **Fill** is not one set: Phosphor's filled plus, x, check and code sit inside a solid square, so Start a thread,
  Cancel and Save would read as checkboxes.
- **Duotone**'s 20% second tone does not show at this size.
- **A theme choosing the weight** would ship every glyph twice and add a token, for a difference nobody asked for.

## 2. Which drawing for which glyph

The glyph names (`GLYPH_NAMES`) and every call site stay. Each name draws:

| Glyph | Used on | Phosphor |
| --- | --- | --- |
| `start` | Start a thread, Add a poll, Add option | `plus` |
| `send` | Post reply, Start thread | `paper-plane-right` |
| `quote` | Quote, Quote the selected text | `quotes` |
| `spin` | Spin thread | `arrows-split` |
| `edit` | Edit, Write an apology | `pencil-simple` |
| `history` | History | `clock-counter-clockwise` |
| `report` | Report | `flag` |
| `save` | Save | `check` |
| `cancel` | Cancel, Close, Remove, Withdraw | `x` |
| `preview` | Preview | `eye` |
| `refresh` | Show, Try again | `arrows-clockwise` |
| `down` | Show older ballots, the thread's held-posts bar | `arrow-down` |
| `follow` | Follow | `bell` |
| `unfollow` | Unfollow | `bell-slash` |
| `search` | Search | `magnifying-glass` |
| `boards` | the phone's Boards menu | `squares-four` |
| `play` | Play (a video) | `play` |
| `appeal` | Appeal | `scales` |
| `vote` | Vote | `envelope-simple` |
| `embed` | Embed | `code` |
| `go` | See the move, Keep as link | `arrow-right` |
| `sound` | Sound: on / off | `speaker-high` |

Four had two candidates in the mockup, and the owner took the second of each: the paper plane over a reply arrow for
`send`, the splitting arrow over a clockwise arrow for `spin`, scales over a speech bubble for `appeal`, and an
envelope over a checked box for `vote`.

## 3. Phosphor's frame, and the rule the glyphs keep

`e2e/chrome-button-glyphs.spec.ts` holds every glyph's ink centered on (8, 8) within half a unit and 1.5 units clear of
its 16-unit box. Our drawings were made to it; Phosphor's use more of the box. In Bold, 16 of the 22 picks come within
1.5 units of the edge (the eye, the code brackets, the speaker, the scales and the paper plane reach 0.2), two sit off
center (Play by 1.5 units, the paper plane by 0.75), and the splitting arrow sits on the tolerance's edge, 0.5.

**Decided (the owner, option B): keep Phosphor's own size, center each glyph, and test what the margin was for.** The
margin exists so a drawing never touches its disc's ring. So the spec now measures that directly: drawn at the 80% of
the disc that `--kb-button-glyph-size` gives by default, no ink reaches further than 0.45 of the disc's width from its
center, a pixel or so inside the ring at 0.5. The bound holds for a round disc, the tightest a theme draws (Midnight's);
Blue Steel's square disc is roomier, and Hot Debate's bare glyphs have no ring.

Measured (the session's own raster of each Bold drawing at 160px; `ink.txt` holds the full box of each weight):

- Today's glyphs reach 0.41 at most (`refresh`, `vote`), so the new bound holds today's set too.
- Every pick fits except `magnifying-glass`, whose handle reaches 0.462. It is drawn at 97% of Phosphor's size about
  the box's center (0.448), a stroke 3% thinner, which does not show. It is the only glyph scaled.
- `paper-plane-right` (0.439) and `flag` (0.429) fit as drawn.

Centering stays at half a unit on the ink's box, with one exception: `play` is centered by the weight of its ink, as
Phosphor draws it (its weight center is 0.05 from the middle; its box center is 1.5 off). The paper plane is not
excepted: by weight it sits 0.7 units left, so it is moved half a unit left instead, which puts its box center at 8.25.

Alternatives weighed:
- **Shrink the set to the old margin.** Every glyph at about 0.83 of its size. Phosphor's Bold is filled outlines, not
  strokes, so its lines would shrink to about 1.25 units and lose the weight Bold was picked for.
- **A scale per glyph that fails.** Strokes would differ from glyph to glyph, so the set would stop reading as one.

## 4. How the drawings arrive, and their credit

The drawings are copied, never imported ("This repository copies; it never imports" is about currents, but the same
reasoning holds for a dependency the engine does not need at build time). Each Bold drawing is one `<path>` with no
opacity, so its `d` is all that crosses. They live in a folder of their own, `engine/ui/button/phosphor/`, with
Phosphor's MIT `LICENSE` beside them, as `engine/system/tokenizers/gpt2/` carries its own; `glyphs.tsx` stays the
engine's and places them. `LICENSING.md` names the folder under "Files with their own terms".

The drawings ship to every reader's browser, and MIT asks that its notice travel with them. **Decided (the owner,
option A): the engine's own section on `/license` credits them**, so every instance carries the credit without
remembering to. The line, in the KayfaBB section after the source link:

> The button icons are from Phosphor Icons, copyright (c) 2023 Phosphor Icons, under the MIT License.

with "MIT License" linked to the license text Phosphor publishes
(`https://github.com/phosphor-icons/core/blob/main/LICENSE`). Alternatives weighed: Divided World listing it in its own
credits (every later instance would have to remember), and relying on the notice surviving in the bundle (it depends on
the bundler's comment settings).

## 5. What is open

Nothing the owner was asked. The review focus in the plan names what the tests cannot settle.
