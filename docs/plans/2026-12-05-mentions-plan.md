Record, written 2026-12-05.

# @mentions: plan

Carries out `docs/plans/2026-12-05-mentions-design.md` (cited as §N) and closes #303. Tasks 1 to 6 are one PR from
`main`. Task 7 is a second, later PR (§6). Line numbers are as of `bd136e1`; a build reads each function by name.

**Migrations.** Each migration copies a function it replaces from the newest migration that defines it, found with
grep, never from a file named here, and takes the next free number at build time. SQL tests are
`supabase/tests/NNNN-name.sql`.

**Testing.** Every task goes test first: write the failing test, record its red run, then the code. During a task, run
only the changed code's tests. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in
the PR. No deployed database, bucket or connector is touched. SQL is tested against Postgres on localhost. No paid model
call is made.

**The layers.** Tasks 1 to 6 are the engine's. Task 7 is Divided World's.

**The masks** (§7).

- `suggest` is unchanged and answers alike to everyone.
- A mention's drawing turns on `api.characters`, which gives a face only to a debuted character, a public fact.
- `write_mentions` reads ids from the body and `characters.debuted_at` only. Its skips go through `write_alert` (staff,
  the acting account's own masks), so the post's reply is the same whoever owns the character named. Nothing it decides
  reads whether a row was written.

**Ways out** (§8). No state is added. An alert clears as every alert does, and the list shuts on Escape, blur or the
caret leaving the run.

**The grammar** (§1), used by every task: `@[NAME](UUID)`.

- `NAME` is 1 to `NAME_MAX_LENGTH` (`engine/rules/actions.ts`, 40) characters, none of them `]`, `\n` or `\r`.
- `UUID` is a well-formed UUID, case ignored, as the parser's `UUID` check reads one.
- The `@` stands at the start of the text or after a character that is not a Unicode letter or digit.

## Task 1. The parser and the walks

Model: sonnet

**Files:** `engine/bbcode/parse.ts`, `engine/bbcode/visible.ts`, `engine/bbcode/plain.fixtures.ts`,
`tools/bbcode-plain.mjs` (only if it needs a change to read the new field), `supabase/tests/0117-bbcode-plain.sql`
(regenerated).

**The parser.**

- Add `{ type: 'mention'; id: string; name: string }` to `BbNode`. The `id` is lowercased; the `name` is as typed.
- In `parse`'s main pass, where a `[` is read, test first whether the character before it is an `@` that is the last
  character of the text being gathered, with the character before that `@` not a letter or digit, and whether the
  grammar matches from the `[`. If so, drop that `@` from the pending text, emit the `mention` leaf and continue past
  the `)`. This comes before tag and Markdown shorthand matching, so `@[b](<id>)` is a mention.
- It is not matched while a `url` or an `ispoiler` is open (the same count `openISpoilers` and the open link use), and
  it cannot arise inside the raw tags, which never reach this test.
- The look-ahead is bounded by the grammar's length: 2 + 40 + 2 + 36 + 1 characters. So no input makes the pass
  quadratic. State that in the header beside `MAX_TAG`.
- Extend the header comment with one bullet for the mention, in the house style.

**The card walk.** In `visibleWalk`, `mention` is the case a `url` is: one `SEPARATOR` and no words. Extend the header's
"What counts" sentence.

**The plain words.** Add `plainWalk(nodes)`, which is `visibleWalk`'s text except that a `mention` gives `@` + `name`.
Build it as an option on the one walk, never a copy of it ("Two lists that must agree are one list"). The plain
fixtures' rule becomes `plain = collapse(plainText(parse(body)))`; say so in the fixtures file's header and in
`engine/bbcode/plain.test.ts`.

**Fixtures** (add to `plain.fixtures.ts`, then run `node tools/bbcode-plain.mjs`):

| Body | Expected |
| --- | --- |
| `hi @[Pipewrench II](<uuid>) there` | a mention and `hi @Pipewrench II there` |
| `@[x](<uuid>)` at the very start | a mention |
| `me@[x](<uuid>)` | text |
| `@[](<uuid>)` | text |
| a 41-character name | text |
| `@[a\nb](<uuid>)` | text |
| `@[x](not-a-uuid)` | text |
| `@[x](<UUID IN CAPITALS>)` | a mention, with the id lowercased |
| `@[b](<uuid>)` with Markdown on and off | a mention both times |
| `[code]@[x](<uuid>)[/code]` | code words, not in plain |
| `[url=https://a.b]@[x](<uuid>)[/url]` | text inside the link |
| `[ispoiler]@[x](<uuid>)[/ispoiler]` | text |
| `[b]@[x](<uuid>)[/b]` | a mention inside bold |

**Tests first** (`engine/bbcode/parse.test.ts`, `engine/bbcode/visible.test.ts`, `engine/bbcode/plain.test.ts`):

- Each row above, as a tree.
- `visibleWalk` gives a separator and no offset for the mention.
- `plainWalk` gives `@name`.
- A body of 100,000 `@[` pairs parses within the scale test's bound (`unquoted-corpus.test.ts` shows how).

## Task 2. The database: the plain words, the kind and the alert

Model: sonnet

**Files:** a new migration `NNNN_mentions.sql`, new `supabase/tests/NNNN-mentions.sql`, and
`supabase/tests/0117-bbcode-plain.sql` (from Task 1's fixtures).

Redefine each of these whole, from its newest definition:

- **`bbcode_walk`** (and `bbcode_plain`, if it holds its own copy of the walk): read a mention by the grammar where the
  TS parser does, giving `@` + name to the plain words. The Task 1 fixtures, regenerated, are the test. They must be
  red before this change.
- **The two checks**, `alerts_kind_check` and `account_preferences_toasts_check`, plus `set_preferences` and
  `settings_held`: each gains `'mention'`, last. Follow `0423_rulings_alerts.sql`'s header for how the four lists are
  redefined.
- **New `write_mentions(body text, about uuid, acting uuid) returns void`**, not security definer, executable by no API
  role:
  - Return at once on a null body.
  - Take the distinct lowercased UUIDs of the body's matches of the grammar's regex, in order of first appearance, at
    most 5. Use `regexp_matches(body, …, 'g')` with ordinality. The `@`'s preceding-character rule is part of the
    regex, `(^|[^[:alnum:]])@\[[^]\n\r]{1,40}\]\(([0-9a-fA-F-]{36})\)`, and the id is checked to be a UUID before the
    cast, so a bad one is skipped and never raises.
  - For each id that is a debuted character, `perform write_alert(id, 'mention', null, about, acting)`.
  - Header: §4's reasoning, including that `[code]` is not known here (accepted, as `write_framed`'s check accepts
    it).
- **`write_framed`**: its body ends with `perform write_mentions(body, about, acting)`. Move its early
  `if … framing is null then return` so that a null framing still reaches the mention scan. Its header says what was
  added and why here (§4).

**Tests first** (`supabase/tests/NNNN-mentions.sql`), driven through `post` as a player:

- A post naming another account's debuted character alerts its owner once, with kind `mention`, the Act and the
  character.
- The same id twice gives one alert.
- Six distinct characters give alerts for the first five.
- The poster's own other mask, a staff character, an undebuted character and an unknown UUID each write no row, and
  `post`'s reply is the same JSON in each case as for an alerted character.
- A malformed match (`not-a-uuid`) neither raises nor alerts.
- `me@[x](<id>)` does not alert.
- `start_thread` and `spin` each alert.
- `edit_post` adding a mention does not alert.
- A post that quotes and mentions the same character writes both a `quote` and a `mention` row.
- `set_preferences` accepts `toasts` with `mention`, and `settings_held` accepts it in `toastDefaults`.

## Task 3. The kind in the engine

Model: haiku

**Files:** `engine/rules/alerts.ts`, `engine/rules/alerts.test.ts`, `engine/ui/alerts/toast-kinds.ts`,
`engine/ui/alerts/words.ts` and its test, and `engine/ui/data/fake.ts`.

- **`engine/rules/alerts.ts`:** `'mention'` is appended to `WRITTEN_KINDS`.
- **`engine/rules/alerts.test.ts`:** the catalog list gains it.
- **`engine/ui/alerts/toast-kinds.ts`:** `TOAST_DEFAULTS` gains `mention: true`.
- **`engine/ui/alerts/words.ts`:** add `case 'mention'` beside `'framed'`, with the comment "Out of character and true:
  a post names this character. It never says who wrote it." Its line and detail:
  - line: `` `${row.name ?? 'Your character'} was mentioned` ``
  - detail: `['In ', { em: row.title }, act && act.seq !== null ? `, post #${act.seq}.` : '.']` when there is a title,
    else `[]`
  - ways: `postWay(act, row, ctx)`
- **`engine/ui/data/fake.ts`:** add `writeMentions(body, act)` beside `writeFramed`, mirroring Task 2 exactly: the same
  regex (exported from `engine/bbcode/parse.ts` as `MENTION_SCAN`, so the fake and the parser share one pattern), the
  first five distinct ids, debuted only, skipping staff and the acting account's own. Call it at each of the three
  places `writeFramed` is called (lines 2033, 2080, 2116).

**Tests first:**

- `words.test` gives the line and detail for a `mention` row.
- The fake's tests (`fake.test.tsx`) cover a mention alert heard live by the owner and none for one's own mask.

## Task 4. Drawing a mention

Model: sonnet

**Files:** `engine/ui/bbcode/render.tsx`, `engine/ui/bbcode/bbcode.css`, `engine/ui/thread/lines.tsx`,
`engine/ui/thread/Post.tsx`, `engine/ui/composer/Editor.tsx` (the preview), every other screen that hands
`quoteHead` to `BbCode` (grep for it), and `engine/ui/bbcode/Tags.board.stories.tsx`.

- **`BbCodeProps`** gains `mention?: (m: { id: string; name: string }) => ReactNode`. With none, a mention is drawn as
  the plain text `@name`, in bold (`<strong className="kb-mention">`).
- **`lines.tsx`** adds `MentionOf({ id, name })`, exported as `mentionOf`:
  - `useCharacter(id)` (the batched loader in `locate.tsx`).
  - Loaded: `<strong className="kb-mention"><CharacterLink id={id} character={c} name={'@' + c.name} /></strong>`,
    with the avatar at 1em.
  - Loading (undefined): the bold typed `@name`, with no avatar and no link.
  - Null (not a debuted character): the same bold plain `@name`.
- Every screen that passes `quoteHead` also passes `mention={mentionOf}`.
- **CSS:** `.kb-mention .kb-mini` sized to `1em` and set on the text's baseline, kept to the house style (no color
  beyond the board's link color).
- **Story:** a story in `Tags.board.stories.tsx` shows a mention mid-sentence, a wrapped one at a line end, and an
  unknown id.

**Tests first** (`render.test.tsx`, and a `lines` test where the quote head's are):

- An unknown id draws `@Typed` with no link.
- A debuted id draws the current name, not the typed one, linked to `/c/<id>`, with the accessible name `@Name`.
- The undebuted case's markup equals the unknown case's.
- A mention inside a layered (carded) post draws, and a cover never lands on it (the walk gives it no words).

## Task 5. The list at the caret

Model: sonnet

**Files:** `engine/ui/search/useSearchCombobox.ts`, a new `engine/ui/composer/mention.ts` (pure),
`engine/ui/composer/useMention.ts`, `engine/ui/composer/MentionList.tsx`, `engine/ui/composer/Editor.tsx`,
`engine/ui/composer/composer.css`, and `engine/ui/composer/Composer.stories.tsx`.

**The combobox core.** Split `useSearchCombobox` into:

- a core: querying, debounce, aborting a late reply, rows, the active index, and the live line's count;
- the input binding it already has.

The core takes the query from its caller rather than owning an input's value. `useSearchCombobox` keeps its exact
behavior on top of the core; its tests and `Combobox.test.tsx` stay green unchanged. This is the proof.

**`mention.ts` (pure):**

- `mentionQueryAt(text, caret)`: `{ start, query }` when the caret sits in an `@` run that may start a mention, else
  null. Section 1's preceding-character rule applies, the run has no line break, and the query is at most
  `NAME_MAX_LENGTH`.
- `mentionText(name, id)`: `@[` + name with every `]` removed + `](` + id + `) `.
- `afterChoosing(text, start, caret, name, id)`: `{ next, at }`.

**`useMention(boxRef, value, set)`:**

- Runs the core with `charactersSource(api)` and the query from `mentionQueryAt` on every change and caret move
  (`select`, `keyup`, `click`).
- Holds a "dismissed at `start`" mark set by Escape and cleared when the run ends.
- Closes the list on a query ending in a space after an empty reply, and on blur.
- Gives the textarea's ARIA attributes and a `onKeyDown` that the Editor calls first. While the list is open, that
  handler takes ArrowUp, ArrowDown, Enter, Tab and Escape, and calls `preventDefault`.
- Choosing calls the Editor's `set(next, at)`.

**`MentionList`:** a `role="listbox"` in the board's style. Each row is a small avatar and the name, one option. It is
placed by a mirror element copying the textarea's computed font, padding, border, width and wrapping, measuring the
caret's top and left. It flips above when the space below in the viewport is less than the list's height, and is
clamped inside the viewport's width.

**Editor:** wires `useMention` into the textarea and draws `MentionList` beside it.

**Tests first:**

- `mention.test.ts` holds `mentionQueryAt` against a table: `@`, `x @pi`, `me@pi`, `@pi\n`, a query of 41 characters,
  the caret before the `@`, and a name with a space.
- `mentionText` drops `]`.
- `Composer.test.tsx`, in jsdom with the fake API:
  - Typing `hi @pi` opens the list and announces the count.
  - ArrowDown then Enter writes `hi @[Pipewrench II](<id>) ` with the caret at the end, and a single Undo restores
    `hi @pi` (assert through the `execCommand` spy, as `Safety.test.tsx` does).
  - Enter with the list shut makes a new line.
  - Escape keeps `@pi`, and typing on leaves the list shut until a new `@`.
  - A press on a row chooses it.
  - Blur shuts the list.
  - `me@pi` never opens it.
  - The textarea carries `role="combobox"` and `aria-expanded` true while the list is open.
- `a11y` passes on the open list.

**Story:** the composer with the list open near the top of the box and near the bottom (flipped).

## Task 6. Proving it end to end

Model: sonnet

**Files:** a thread story or `test-world.tsx` scenario, and the screen docs that list composer behavior
(`engine/ui/screen-docs.ts`, `engine/ui/glass-docs.ts`, if the composer is described there).

- In the fake world, one account writes a post mentioning another account's character through the composer. The other
  account's Alerts page shows "… was mentioned", with the way to the post. The post draws the avatar and the current
  name.
- Then a rename of that character in the fake (`characters` row only) redraws the old post with the new name.
- The screen docs, if they describe the composer's keys, gain the `@` list in plain words.

## Task 7. Divided World toasts mentions (a later release)

Model: inline

A second PR, opened once Task 2's migration is applied to every Divided World database and the engine has shipped
(§6). In `instances/divided-world/settings.ts`, `toastDefaults` gains `'mention'`, and the sorted list in
`instances/divided-world/settings.test.ts` gains it.

## Review focus

- **A mention in raw contexts.** The parser and the SQL `bbcode_walk` must agree that a mention inside `[code]`,
  `[noparse]`, `[url]` or `[ispoiler]` is text, and the fixtures must cover each. `write_mentions`' raw regex alerts on
  a mention inside code anyway (accepted, §4). Check that it cannot alert on anything the grammar does not match.
- **Bodies already written.** An existing post that happens to hold `@[x](<uuid>)` text becomes a mention on its next
  render and in search. Check that no stock line the engine composes (engine/system's posts, the staff's words) emits
  that shape by accident.
- **Masks.** The SQL test must compare `post`'s full reply for an alerted, an own-mask, a staff and an undebuted
  mention. The drawn markup for undebuted and unknown ids must be equal.
- **Scale.**
  - The parser's look-ahead at `@[` is bounded, and a post of many `@[` stays linear.
  - `write_mentions` reads at most 5 ids, each one indexed lookup.
  - A thread with many mentions resolves them through the batched `characterLoader`, not one request each.
- **The combobox split.** `useSearchCombobox`'s behavior must be unchanged: its existing tests pass untouched.
- **Enter in the composer.** No path leaves Enter swallowed with the list shut: after Escape, after blur, after a reply
  arrives late.
