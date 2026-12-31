Record, written 2026-12-30.

# The alert icons: plan

Carries out `docs/plans/2026-12-30-alert-icons-design.md` (§N below). One task, one PR. The acceptance pack is
`docs/plans/2026-12-30-alert-icons-acceptance/`; the build lays it as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-30-alert-icons-acceptance`).

Test first: the builder's own failing test, its red run, then the code. No migration, no setting, no flag: the change is
complete in one PR. **The world:** the glass. **The layers, the ways out and the masks:** §4.

## Task 1. Every alert says what happened, and how it went

Model: sonnet

**Files:**

- `engine/ui/button/phosphor/alerts.ts` (new): `PHOSPHOR_BOLD_ALERTS`, the path data of §3's Phosphor drawings that
  `paths.ts` does not hold, copied path for path from `@phosphor-icons/core` 2.1.1's `assets/bold/`, headed as
  `paths.ts` is. `quotes`, `flag`, `scales`, `eye` and `envelope-simple` come from `paths.ts`.
- `engine/ui/alerts/icons.ts` (from the pack's stub): `lookOf`, §3's table as code. A card row reads its play from
  `ctx.acts`; an ended card reads the `card_end`'s target, a card's play or a lockout's spring (`payload.card` on
  either). A plain reply is `words.ts`'s own `plainReply`, exported, so the icon and the words cannot disagree.
- `engine/ui/alerts/AlertIcon.tsx`: `AlertIcon({ look, className })` draws a look. A glyph is one
  `svg viewBox="0 0 256 256"`, `aria-hidden`, `focusable="false"`, in `currentColor`. A card is a
  `span[aria-hidden]` with `data-kb-card`, and `data-kb-over` where it is over, holding the mark as an `img alt=""`.
  `SHAPES` and today's drawings go. The four own drawings are the ones in
  `docs/research/2026-12-30-alert-icons/sheet.cjs` (`OWN`), unchanged. The head comment is rewritten.
- `engine/ui/alerts/alert-icon.css` (new, imported by `AlertIcon.tsx`): `[data-kb-ink]` to `--kb-alert-ink`, once for
  both places, and the card's frame: `--kb-glass-line-frame` in `currentColor` on `--kb-glass-field`, the mark at 72%;
  over, the mark gray at 0.6 and a line corner to corner.
- `engine/ui/alerts/alerts.css`, `engine/ui/alerts/toasts.css`: the lists of kinds go, and the row, its diamond, the
  toast's border and the icon read `--kb-alert-ink`. `--kb-alerts-ink` and `--kb-toast-ink` go. Sizes stay 40px, and
  32px on the phone. The forced-colors rule for a notice stays.
- `engine/ui/alerts/Alerts.tsx`: a row takes `lookOf(item.rows, ctx)` and carries `data-kb-ink` beside `data-kb-kind`.
- `engine/ui/alerts/Toasts.tsx`: a toast holds its look, worked out where its words are; a notice's comes from its
  outcome (`worked` neon `check-circle`, `didNot` salty `x-circle`, `unknown` ready `question`). The toast carries
  `data-kb-ink`.
- `engine/ui/license/License.tsx` and its test, `LICENSING.md`: §3's credit.
- `engine/ui/alerts/Alerts.board.stories.tsx`: `Rulings` also shows a Sweet card, a Salty card and a batch.
- `engine/ui/alerts/Toasts.test.tsx`: the tests that read `SHAPES` or a stroke are rewritten and listed in the PR. Three
  outcomes still differ from each other and from every alert.

Boundary: engine/ui/alerts/icons.ts, engine/ui/alerts/AlertIcon.tsx, engine/ui/alerts/Alerts.tsx, engine/ui/alerts/Toasts.tsx, engine/ui/data/api.ts, engine/ui/types.ts, engine/rules/types.ts, engine/rules/alerts.ts, engine/ui/test-world.tsx, engine/ui/context.tsx, engine/ui/router.tsx

Spec:

`icons.ts` exports `ALERT_GLYPHS` (every glyph's name), `AlertGlyph`, `AlertInk` (`neon`, `salty`, `ready`, `pale`),
`AlertLook` and `lookOf(rows, ctx)`. `rows` is one row, or the rows of a batch, newest first. `ctx` is
`{ instance: { cards, groups? }, ui: { cards }, acts }`, a part of `WordsContext`. A look is `{ ink, glyph }`, or
`{ ink, card, over }` where `card` is the key of a card whose mark is drawn.

1. Each line of the design's table (§3) that is not a card's mark gives that glyph and that ink. An unknown or null sub
   of `ruling` or `conduct` gives the "any other" line. A `quote` with sub `reply` is the plain reply,
   and so is one with a null sub whose Act names a target and whose body holds no real quote, as `wordsFor` reads it. A
   null sub whose Act is not read, or quotes a post, is a quote.
2. A `cardOnYours` (sub null) whose play is in `acts` with a card in both `instance.cards` and `ui.cards`: that card,
   not over, salty for a Salty card and neon for a Sweet or Pepperoni one.
3. The play not in `acts`, or its card missing from `ui.cards` or from `instance.cards` (the words then say "A card"):
   `cards-three`. The ink is still the card's where `instance.cards` holds it, else neon.
4. Two or more `cardOnYours` rows: `cards-three`, salty only where every play is read and Salty, else neon. Several
   `drew` rows, or several `gift` rows, look as one does.
5. `cardEnded` with sub null or `onYours`: the Act is a `card_end` whose target is the card's play. That card, over,
   pale. Where the target is a `spring` (a lockout), the card is the spring's `payload.card`. Where either is not in
   `acts`, or the card is missing from `ui.cards` or `instance.cards`: `cards-three`, pale.
6. No trap look ever has a `card`, whatever the Acts hold, and the `passed` look is the same whether or not `acts` holds
   the set it passed.
7. `reportJudged` reads the Act's `payload.verdict`: `backfire` is salty; `visit`, `dismissed` or no Act is neon.
   `appealAnswered` reads `payload.verdict`; with no Act it is neon. `grouped` reads `payload.params.group` and that
   group's `tone` in `instance.groups.conferred`; with no Act, or a group with no tone, it is neon.
8. `AlertIcon` draws each of `ALERT_GLYPHS` as an `svg` that is `aria-hidden="true"`, not empty, and like no other's.
   A card look draws an element with `aria-hidden="true"` and `data-kb-card` the key, holding an `img` whose `src` is the
   card's `art.mark` and whose `alt` is empty; `data-kb-over` is there only when it is over.
9. On the Alerts page, the row of a Sweet card played on the player's post has `data-kb-ink="neon"` and that card's
   mark; a Salty one has `salty` and its own; a warning has `salty` and the `warning` drawing, which is what
   `<AlertIcon look={{ ink: 'salty', glyph: 'warning' }}>` draws. The row's accessible text has the words alone.
10. A toast for a Sweet card on the player's post has `data-kb-ink="neon"` and the card's mark. A notice with outcome
    `worked`, `didNot` or `unknown` has `data-kb-ink` `neon`, `salty` or `ready`, and the `check-circle`, `x-circle` or
    `question` drawing.

`AlertIcon` finds the marks through `useKayfa().ui.cards`.

Acceptance: `engine/ui/alerts/icons.acceptance.test.ts`, `engine/ui/alerts/alert-icons.acceptance.test.tsx`

The PR carries pictures of the `Rulings` story and of three toasts at 1440 and 390 wide, and of the three notices, beside
`docs/screenshots/alert-icons/sheet.png`.

## Review focus

- A path copied wrong or from another weight: each `d` compared with the package's file.
- An alert that names a card its words do not, above all a face-down one.
- A toast worked out before its Acts are read, or after a read failed: it shows the stack and never waits.
- A new `ruling` sub added later falls to the gavel in silence.
- A mark's own colors on the frame's ground in the high key and in forced colors.
- Any end-to-end test or board manifest that reads the old kind lists' inks.
