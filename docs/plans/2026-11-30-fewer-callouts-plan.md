Record, written 2026-11-30.

# Fewer card callouts, and smaller ones: plan

Carries out `docs/plans/2026-11-30-fewer-callouts-design.md`. The engine changes (Tasks 2 and 3) and the instance's
content (Task 1) are separate: the engine learns no card's name.

## Task 1. The hints the screen already shows go

Model: inline

Files: the `ui.ts` of `adflock`, `autocorrect`, `below-the-fold`, `console-slog`, `graffiti`, `heads-will-roll`,
`hot-box`, `its-curtains`, `tune-it-out`, `whoops`, `feelin-fab`, `feelin-glam`, `steel-chair`, `this`, `overreaction`
and `laugh-track` under `instances/divided-world/ui/cards/`; the instance tests that assert those hints
(`instances/divided-world/ui/index.test.tsx`, `instances/divided-world/ui/cards/its-curtains/ui.test.tsx`,
`instances/divided-world/ui/cards/tune-it-out/ui.test.tsx`); `engine/ui/cards/types.ts` (the `hint` doc comment).

- Tests first, and run them red: each listed card's test asserts `hint` is `undefined`; Laugh Track's asserts
  `'A Laugh Track. Turn on Game sounds in Settings to hear it.'`. Add one test in `index.test.tsx` naming the fifteen
  cards that give no hint and the fourteen that keep one, so a card moved between the lists is a test change.
- Then remove the fifteen `hint` lines and set Laugh Track's. A hint read nowhere else (check each `ui.ts` for another
  use of the string) goes with its line.
- `types.ts`: `hint`'s comment says it is for a rule the screen cannot show, and that a card whose effect shows the
  player what to do gives none (the design's section 2).

## Task 2. The Lens line on the first mark ever

Model: sonnet

Files: `engine/ui/cards/Callout.tsx`, `engine/ui/cards/Marks.tsx`, `engine/ui/cards/callout.test.tsx`.

- Tests first, in `callout.test.tsx`, run red:
  - A page whose only mark is a card with no hint, for an account with `first-card` unseen: a bubble shows with the card's
    name and the `first-card` line, and no hint paragraph.
  - The same with `first-card` seen: no bubble.
  - Got it on it: the bubble goes, `meetCard` is not called, and `first-card` is done.
  - Opening the Lens from its mark: the bubble goes and does not come back when the Lens closes; `first-card` is done.
  - A page with a hintless mark before a hinted unmet one, `first-card` unseen: the first in document order carries the
    line; after Got it on the hintless one, the hinted one shows its hint alone.
  - Tips off: no bubble for either kind.
- Then the code:
  - `createCalloutStore`: an entry records whether its card gives a hint. `shows(entry)` is: open, `met` read, and
    either the card gives a hint and its kind is unmet and not hidden, or it gives none and the store's `lens` flag is set.
    Add `setLens(unseen: boolean)` to `CalloutStore`, which rescans as `setOpen` does. Registration still compares the
    new mark with the chosen one alone.
  - `CalloutProvider`: reads `tips.unseen('first-card')` with `useSyncExternalStore` on `tips.subscribe` and hands it to
    `setLens` in a layout effect, beside `setOpen`. If `note` or `done` does not notify the tips store's listeners, make
    them notify (and test that in `engine/ui/tips/store.test.tsx`).
  - `useCallout(kind, hint, el)` registers every mark, passing whether `hint` is set.
  - `Callout`'s `hint` becomes optional: with none, the name and the `first-card` line show, and the line's paragraph is
    the one the mark is described by (`id`). Got it calls `tips.done('first-card')` and, only with a hint,
    `store.meet(kind)`; with none it hides the bubble for the page.
  - `Marks.tsx`: render the bubble when chosen, with or without a hint. When the Lens opens on a mark whose bubble is
    the hintless kind, call `tips.done('first-card')`, so it does not return on close.
  - The header comment of `Callout.tsx` says what changed: which marks offer themselves, and the hintless bubble.

## Task 3. Post-sized

Model: inline

Files: `engine/ui/cards/marks.css`.

- `.kb-marks .kb-callout`: `font-size: var(--kb-size-body)`. `.kb-callout-name`: `font-size:
  var(--kb-glass-size-phone-body)`. `.kb-callout .kb-callout-panel`: padding `0.5rem 0.8rem 0.65rem` (and the comment
  over it, which names the old numbers). `.kb-callout-hint`: margin `0.2rem 0 0.5rem`. Got it keeps its 24px minimums.
- Test: in `e2e/callout.spec.ts`, the phone test that measures the bubble also asserts the hint's computed font size is
  the post body's, so a later token change that grows it is caught.

## Task 4. The e2e and the stories

Model: sonnet

Files: `e2e/callout.spec.ts`, `e2e/whoops.spec.ts`, `e2e/laugh-track.spec.ts`, `e2e/obstacles.spec.ts`,
`e2e/hold.spec.ts`, `e2e/post-layers.spec.ts`, `e2e/glitter.spec.ts`, and any story that shows a callout on a card that no
longer gives a hint (`engine/ui/cards/Marks.board.stories.tsx`, `engine/ui/cards/Reach.board.stories.tsx`).

- Run the e2e specs above first and record which fail. For each, the spec says what it is about: a spec about the
  callout's place keeps its subject on a card that still gives a hint, or on the hintless bubble where that is the
  subject; a spec about a card that no longer gives a hint asserts the Lens-line bubble on the first mark (an account
  with `first-card` unseen) or no bubble (seen). Do not delete an assertion to make a spec pass: say what it now checks.
- Take a phone screenshot of a hinted bubble and of the hintless one at 390 wide, before and after, for the PR.

## Review focus

- An account that already met cards (and saw `first-card`) sees no new bubble: check the store with `first-card` seen.
- A hintless card's effect that calls `met()` on first use must not end or spend anything (`useMeet` stays a no-op).
- The Lens-only bubble on a card back: the back's name is the face-down wording, and nothing in it names the setter's card.
- A page with many hintless marks: registration stays a compare with the chosen mark, never a scan per mark.
