Record, written 2026-12-17.

# The Roster Report's commentary ends on a sentence: plan

Carries out `docs/plans/2026-12-17-roster-commentary-cut-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-17-roster-commentary-cut-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-roster-commentary-cut-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Engine only.

## Task 1. The commentary is held to 400 and cut at a sentence

Model: inline

**Files:** `engine/system/roster.ts` (a new export `COMMENTARY_ACCEPT = 400` beside `COMMENTARY_MOST`, with a comment:
the prompt asks for `COMMENTARY_MOST`, the answer is held to this, a model's usual overshoot; `COMMENTARY_RULE`'s
`maxLength` becomes `COMMENTARY_ACCEPT`; `rosterCommentary` cuts with `cutAtSentence` from `./chatter.ts` in place of
`cutAtWord`, and records `maxLength(400)`; its doc comment says "at a sentence"), `engine/system/roster.test.ts` (the
cut case), `supabase/functions/settle/core.ts` (the buildability probe in `runRoster` uses `COMMENTARY_ACCEPT`, and
its import).

`roster.ts` importing `chatter.ts` makes no new cycle. `chatter.ts` does not import `roster.ts`, and no module
`chatter.ts` imports does either (check with `grep -rn "roster.ts" engine/system/`). If one does, the import is used
only inside a function, as the cycles noted at the top of `chatter.ts` are.

Boundary: engine/system/roster.ts

Spec:

```ts
// engine/system/roster.ts
export const COMMENTARY_MOST: 280;   // [holds]
export const COMMENTARY_ACCEPT: 400;
export const COMMENTARY_RULE: Rule;  // { type: 'object', fields: { commentary: { type: 'string', maxLength: 400 } } }
export function rosterCommentary(answer: unknown): { readonly text: string | null; readonly trims: readonly Trim[] };
export function rosterPrompt(...): { ...; readonly message: string; ... };
```

`rosterCommentary`:

| answer | text | trims |
| --- | --- | --- |
| `{ commentary: '  Short.  ' }` | `'Short.'` | `[]` (`[holds]`) |
| `{ commentary: '   ' }`, `{ commentary: 7 }`, `null`, `'text'` | `null` | `[]` (`[holds]`) |
| a commentary of exactly 384 characters (trimmed) | the whole of it | `[]` |
| a commentary of exactly 400 characters | the whole of it | `[]` |
| a commentary of 401 or more characters whose sentences end inside the first 400 | the text up to and including the last `.`, `!` or `?` (with any closing quote or bracket after it) that ends at or before character 400 and is followed by whitespace, trailing space removed | `[{ path: 'commentary', predicate: 'maxLength(400)', before: <trimmed length>, after: <cut length> }]` |
| a commentary of 401 or more characters with no sentence end between its 80th and 400th characters | cut to at most 400 characters (`cutAtSentence`'s fallback: the head, trailing space removed) | one trim as above |

The text a cut returns is never longer than 400 characters and is always a prefix of the trimmed answer.
Every edge the table does not name (a sentence ending exactly at character 80 or 400, a closing `)`, `]` or `'`, an
ellipsis, a lone surrogate at the cut) is `cutAtSentence(trimmed, 400)` as it stands on main: the cut is that
function's answer, and `after` is the cut text's length.

The case that brought this plan: an answer of
`'Ah, the Roster Report, where I am pleased to observe that Snuckles has at last wandered over to the side of the angels, and Spritey has descended into Jabronihood with a thoroughness I find genuinely thematic. Both moves are on topic for a season that is, after all, about where people end up when the music stops.'`
(well under 400) is returned whole, ending `stops.`

`rosterPrompt(...).message` still says `at most 280 characters` (`[holds]`), and `rosterPrompt(...).rules` is
`COMMENTARY_RULE`.

The builder's tests, each driven red first: the 384-character answer is returned whole; a 600-character answer of
short sentences is cut to its last whole sentence within 400 and records `maxLength(400)`; the probe in `runRoster`
uses `COMMENTARY_ACCEPT` (the settle test that builds an instance whose post limit holds 280 but not 400 characters
of commentary finds the window written skipped).

Acceptance: `engine/system/roster.commentary-cut.acceptance.test.ts`

## Review focus

- The report's first post must still fit `postMaxLength` with 400 characters of commentary on an instance with a small
  post limit. The probe in `runRoster` is the only guard, so check that it reads the same constant the cut does.
