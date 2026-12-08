Record, written 2026-11-29.

# Shorter sound captions: plan

Carries out `docs/plans/2026-11-29-shorter-captions-design.md`. Instance content only; the engine is not touched.
Task 2 needs Below the Fold's sounds on main (PR #1365, from `docs/plans/2026-11-29-below-the-fold-sounds-plan.md`).
If #1365 has not merged when the build reaches Task 2, the build session asks the owner before going on.

## Task 1. Steel Chair's and It's Curtains' captions

Model: haiku

Files: `instances/divided-world/ui/sounds.ts`, `instances/divided-world/ui/index.test.tsx`,
`instances/divided-world/ui/steel-chair/Effect.tsx`, `instances/divided-world/ui/steel-chair/Effect.test.tsx`.

- Tests first, and run them red:
  - `index.test.tsx`, the slot `TABLE` (about line 1564): change the captions to `steel-chair.hit` `'Chair clangs'`;
    `steel-chair.settle-1`…`4`, `steel-chair.can-settle-1`, `2` and `steel-chair.ladder-settle-1`, `2` `'Clatter'`;
    `steel-chair.extinguisher-hit` `'Extinguisher thunks'`; `steel-chair.extinguisher-settle-1`, `2` `'Clunk'`;
    `steel-chair.extinguisher-hiss` `'Extinguisher hisses'`; `its-curtains.whoosh` `'Curtain whooshes'`. Inks, levels
    and loops are unchanged.
  - Add a test beside it: every landing slot (`steel-chair.settle-*`, `steel-chair.can-settle-*`,
    `steel-chair.ladder-settle-*`) has the same caption and the same ink, so the caption stack counts them on one line.
  - `steel-chair/Effect.test.tsx` (about line 1270): the can's hit is captioned `'Can bangs'`, and its settles pass no
    override (`[undefined]`), as the ladder's do; rename the test to say so. The ladder's hit is `'Ladder clangs'`
    (its test title says "Ladder clangs").
- Then the code:
  - `sounds.ts`: `const CLATTER = 'Clatter';` replaces both `CLATTER` and `LID_LANDS`. Update the comment on
    `LID_LANDS` so it says the lid's takes land out of sight a beat after the can, and share the landing's caption.
    Then apply the captions above to the slots, with `const CLUNK = 'Clunk';` for the two extinguisher settles.
  - `steel-chair/Effect.tsx`, `SOUNDS`: the can becomes
    `{ hit: 'steel-chair.hit', settle: 'steel-chair.settle', settles: 4, hitCaption: 'Can bangs' }`, and the ladder's
    `hitCaption` becomes `'Ladder clangs'`. The comment above `SOUNDS` still holds.
- Tidying, in the same task: `e2e/captions.spec.ts` line 66 and line 86 say `'A steel chair clangs'` and
  `'A chair clatters to the floor'` as sample text. Change them to `'Chair clangs'` and `'Clatter'`, so the e2e shows
  the instance's words. The engine's unit fixtures (`engine/ui/audio/sound.test.tsx`,
  `engine/ui/audio/Captions.board.stories.tsx`) are the engine's own sample text, and stay.
- Green: `npx vitest run instances/divided-world/ui/index.test.tsx instances/divided-world/ui/steel-chair/Effect.test.tsx`,
  then `npm run typecheck` and `npm run build:ci`.

## Task 2. Below the Fold's captions

Model: inline

Files: `instances/divided-world/ui/sounds.ts`, and the test #1365 added that pins Below the Fold's captions
(`instances/divided-world/ui/index.test.tsx`, beside "Steel Chair and Laugh Track name the sounds their effects play",
and the slot `TABLE` if #1365 added rows there).

- Test first, red: `below-the-fold.open` is captioned `'Door creaks open'`; `below-the-fold.close` and
  `below-the-fold.slam` are captioned `'Door slams'`. The ink stays `var(--kb-salty)`.
- Then `sounds.ts`: `SLAMS` becomes `'Door slams'`, and the open slot's caption becomes `'Door creaks open'`.
- Green: the same tests, `npm run typecheck` and `npm run build:ci`.

## Review focus

- A merged "Clatter" line counts only when the text and the ink both match: check that no landing slot, and no
  override in `SOUNDS`, still carries other words or another ink.
- The can's landing now passes no `caption` override: check that `Effect.tsx` spreads nothing for an absent
  `settleCaption`, so the slot's "Clatter" is said.
- Nothing outside these files should still show an old Steel Chair or It's Curtains caption to a player: check the
  Strategy Guide, onboarding tips and the card faces for quoted caption text.
