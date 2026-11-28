Record, written 2026-11-28.

# Refusals read as sentences: plan

Carries out `docs/plans/2026-11-28-refusal-sentences-design.md`. There are four tasks, in order, all engine, with no
migration and no setting reshaped, so everything ships in one release.

## Task 1: `sentence` and `RefusalLine`

Model: sonnet

Files: new `engine/ui/glass/RefusalLine.tsx` and `engine/ui/glass/refusal-line.test.tsx`; `engine/ui/glass/index.ts`;
`engine/ui/player.tsx`; `engine/ui/cards/faces.ts`.

Tests first, in `refusal-line.test.tsx`. Run them red before the code exists.
- `sentence('that Turn was announced already', [])` → `'That Turn was announced already.'`
- `sentence('something went wrong. Try again', [])` → `'Something went wrong. Try again.'`
- Text that is already a sentence comes back the same: `"You're offline, so this was not sent."`, `'Done!'`,
  `'Really?'`, `'Wait…'`.
- Trailing spaces are trimmed before the period: `'no such board  '` → `'No such board.'`
- Nothing inside changes: `'that did not send: no such board'` → `'That did not send: no such board.'`
- A name that opens the text keeps its case: `sentence('bob is locked out', ['bob'])` → `'bob is locked out.'`;
  `sentence('bob: gone', ['bob'])` → `'bob: gone.'`; `sentence('bobby is here', ['bob'])` → `'Bobby is here.'` (a name
  matches only when a space or a non-letter follows it).
- Text that starts with something other than a lowercase letter keeps it: `'"whoops" is face down'` →
  `'"whoops" is face down.'`; `'3 cards at most'` → `'3 cards at most.'`
- The empty string stays empty (no lone period).
- `RefusalLine` renders `<p role="alert">` with the sentence, passes `className`, `id` and `data-*` through, and draws
  nothing for `null` or `''`. Inside a `PlayerProvider` whose characters include `bob`, `bob is locked out` renders
  unchanged. With no `PlayerProvider` and no `KayfaProvider` it still renders, capitalized.

Code:
- `export function sentence(text: string, names: readonly string[]): string` in `RefusalLine.tsx`, written as the design's
  2.1 and 2.2 say.
- `export function RefusalLine({ children, as = 'p', ...rest }: { children: string | null; as?: 'p' | 'div'; className?: string; id?: string } & DataAttributes)`.
  The names come from `usePlayerIfAny()?.characters.map((c) => c.name)` and from each card in
  `useKayfaIfAny()?.instance`'s rules: its key, and its name where the rules carry one. Memoize them on those two
  inputs.
- `engine/ui/player.tsx`: add `export function usePlayerIfAny(): Player | null`, the way `useKayfaIfAny` sits beside
  `useKayfa`.
- `engine/ui/cards/faces.ts`: `plainRefusal(error)` becomes `sentence(error, [])` re-exported under its old name for one
  task. Task 3 replaces its callers and deletes it.
- Export `RefusalLine` and `sentence` from `engine/ui/glass/index.ts`.

## Task 2: the catch-all, and a throw after the write

Model: sonnet

Files: `supabase/functions/act/core.ts` (`handleAction`'s try/catch, around the `writing = true` line);
`supabase/functions/act/core.test.ts`; `engine/ui/data/api.ts`.

Tests first, in `core.test.ts`, red before the code:
- An unexpected throw before the write (the existing cases at the old lines 52 and 59) answers
  `{ status: 500, body: { error: 'something went wrong. Try again' } }`.
- A test that holds the words equal to `BROKE` from `engine/ui/data/api.ts`, as the `NOT_RUN` test does.
- A `DatabaseError` without the refusal hint, thrown by the write itself → the same 500 `BROKE` answer.
- The write returns, and the broadcast builder for its rpc throws: use a test-only rpc name with a throwing entry in
  `BROADCASTS`, or inject it the way the existing tests stub the service client. The answer is 200 with the write's
  body and `broadcasts: []`, and the error is logged (`console.error` spied).
- The write throws a plain `Error`, not a `DatabaseError` or a `TransportError` → 503 with
  `'no answer came back, so this may have gone through: look before you try again'`, without `sent: false`.

Code:
- `engine/ui/data/api.ts`: `export const BROKE = 'something went wrong. Try again';` beside `NOT_RUN`, with a one-line
  comment that `core.ts` mirrors it.
- `core.ts`: hold the rpc's result outside the try. Once it has returned, build the broadcasts in a try of their own
  that logs and answers `[]` on a throw. In the outer catch, after the refusal and transport branches, answer
  `LOST_ANSWER`'s words (typed, as `NOT_RUN` is) when `writing` is true and the error is not a `DatabaseError`;
  otherwise answer `BROKE`. Keep `console.error('act failed', …)` on both paths.

## Task 3: every refusal line through `RefusalLine`

Model: sonnet

Files: every `.tsx` under `engine/ui/` and `instances/*/` (tests and stories aside) with `role="alert"` or
`role: 'alert'`. `grep -rn "role=\"alert\"\|role: 'alert'" engine/ui instances --include=*.tsx | grep -v "test\|stories"`
lists them, about 72 lines in 45 files. Also `engine/ui/cards/faces.ts`, and the tests that assert a refusal's rendered
text.

For each site:
- A line that shows refusal text, raw or with a prefix, becomes `<RefusalLine className=… id=…>{text}</RefusalLine>`.
  Keep the site's class, `id`, `data-kb-tone` and `aria-*` wiring (`SignIn`'s `errId` is pointed at by its field's
  `aria-describedby`). A `div` wrapper with its own children (the `Tips` refusal with its Dismiss button) keeps the
  `div` and puts the text in `RefusalLine` with `as="p"`, moving `role="alert"` onto the `p`.
- A site that needs a string rather than an element (`Hand`'s `CalmRegion`, `Machine`'s composed `words`, `Vending`,
  `play.tsx`, `Lens` at its `plainRefusal` call) calls `sentence(text, names)` and carries the marker
  `// refusal-line: shows sentence() itself` (or the JSX comment form) on the line above its `role`. The names come from
  a small `useRefusalNames()` hook exported from `RefusalLine.tsx`, so these sites get the same names the line uses.
- An alert that shows no server words (a reveal, a gift, an offline notice the screen writes itself) keeps its markup
  and carries the marker `refusal-line: <what it is instead>`.
- Delete `plainRefusal` from `faces.ts` once nothing calls it.

Tests: run `npm run test:ui` (or the vitest project that covers `engine/ui` and `instances`) before the change and
keep its output. After the change, every test that asserted a lowercase refusal on screen fails. Update each to the
sentence form; never loosen one to a case-insensitive match. A test that fails for any other reason is a regression,
and its root cause is found before anything moves.

## Task 4: `check-refusal-lines`

Model: sonnet

Files: new `tools/check-refusal-lines.mjs` and `tools/test-refusal-lines.mjs`; `tools/build.mjs` (`STEPS`).

Model it on `tools/check-privacy-copy.mjs`: files read from git (`git ls-files`), parsed with the TypeScript parser, and
the detection exported pure for the self-test. It reads every tracked `.tsx` under `engine/ui/` and `instances/`,
leaving out `*.test.*` and `*.stories.*`, and refuses:
- a JSX attribute `role="alert"` (or `role={'alert'}`), and a property `role: 'alert'` in an object literal, unless the
  file is `engine/ui/glass/RefusalLine.tsx` or the source line just above the attribute's own line holds
  `refusal-line:` followed by a reason that is not empty;
- a `refusal-line:` marker with no reason.

Each problem names the file, the line and what to do ("draw it with RefusalLine, or mark it `refusal-line: <why>`").

Self-test first (`test-refusal-lines.mjs`), each poison run through the exported detector and expected to fail with
its file and line:
1. `<p role="alert">{refusal}</p>` in a plain file.
2. `<CalmRegion {...(x ? { role: 'alert' } : {})}>` with no marker.
3. A marker with an empty reason: `{/* refusal-line: */}` above `<p role="alert">`.
4. A marker two lines above the attribute instead of one.
And the passes: the same `<p role="alert">` with a reasoned marker on the line above; any `role="alert"` inside a file
named `engine/ui/glass/RefusalLine.tsx`; `role="status"`.

Watch the self-test fail before the detector exists, then pass. Run the check on the tree before task 3 has landed
(stash it, or run it on main) and record that it is red, naming the sites; then green on the branch. Add the two lines
to `STEPS`, the test immediately before the check, and run `node tools/test-build-steps.mjs`.

## Review focus

- Text from the server that starts with something the design did not foresee: a `%` that becomes a number, a URL, a
  BBCode tag, a quoted name. `sentence` capitalizes only a leading lowercase letter, so check the 56 name-led SQL
  refusals (`grep -rhoE "raise exception '%[^']*'" supabase/migrations | sort -u`) for any that read wrong with a
  capital.
- A screen that showed a refusal's raw text inside its own sentence and now gets a second period or a capital mid-line,
  because a site wrapped `RefusalLine` around only the server's part rather than the whole line.
- The after-write branch in `core.ts`: any path where the write committed but the answer still says `BROKE`, which
  would invite a duplicate Act; and any path where it did not commit but answers 200.
- `SignIn` and the other forms whose field points at the refusal's `id` through `aria-describedby`: the `id` must still
  land on the element that holds the words.
- Each site marked `refusal-line:` as "not a refusal": does it in fact never show server words?
