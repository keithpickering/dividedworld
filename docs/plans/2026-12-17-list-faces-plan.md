Record, written 2026-12-17.

# Faces beside names in the lists: plan

Carries out `docs/plans/2026-12-17-list-faces-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-17-list-faces-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-list-faces-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code (`npx vitest run <file>`, one SQL test). Run `npm run typecheck` and `npm run build` once
after the last task, with the tail in the PR, and `npm run mutate` before the PR is marked ready. No deployed database,
bucket or connector is touched.

**Release order.** One release. The migration adds a key to rows and removes none; the client maps a missing key to
`null` (Task 2), so either order of deploy works.

**The layers.** All engine. No instance supplies anything.

**Masks.** Each read adds `character_profiles.avatar_square` for the row's character, the same for every caller (an
avatar is public). The neon edge is drawn from the player's own rows on their screen (`usePlayer`, boot); no request
says which rows are theirs. Nothing is computed from a private fact.

**Ways out.** No state is added.

## Task 1. The reads carry the face

Model: sonnet

Files: `supabase/migrations/0492_list_faces.sql`, new. Each function below is redefined from its latest definition
(the highest-numbered migration that defines it; `admin_awards` and `season_page` keep the settings 0368 gave them:
`plan_cache_mode`, `jit`), with one key added and nothing else changed. Each keeps its security (definer or invoker)
and volatility. A screen function stays one under `supabase/tests/e2e/screen-functions.ts`'s guard.
- `standings_page` (0368): the returned table gains a last column `avatar_square text`.
- `results_page` (0368): the same.
- `season_page` (0368): its `st` and `rs` CTEs name the new column in their column lists, so the `standings` and
  `results` documents' rows carry `avatar_square`.
- `season_news` (0445): every element of `detail.top`, `detail.debuts` and `detail.turns`, in every kind that has them
  (the results, a tally, a roster entry, an announcements landing), gains `avatar_square`. The tally's and the roster's
  entries are copied from stored payloads, so the key is joined at read time, never written into them.
- `admin_awards` (0368): every element of `awards` gains `avatar_square`, the awarded character's.
- `search_threads` and `search_posts` (0393): their `people` CTEs read `avatar_square` with the name, and every element
  of `results` gains it. A hit with no character (staff-authored) has `null`.

`avatar_square` is the value in `character_profiles` for that character when the read runs, or `null` where the
character has no profile row or no avatar. In `results_page`, `season_page`'s results and `season_news`'s `top`, it is
the character's face now, though the row's name is the one frozen at the season's end.

`supabase/tests/e2e/0028-cold-read-budget.ts` measures `results_page`, `season_page` and the search reads. If an added
join moves a measured value past its budget, re-measure on Postgres 17 as the file's own header says, and put the old
and new values in the PR.

Boundary: supabase/migrations/0492_list_faces.sql

Spec:
- For a character with an avatar (`character_profiles.avatar_square` set) and one with none:
  - `standings_page(0, 50)` and `results_page(<season>, 1)` return `avatar_square` on each row: the URL for the first,
    `null` for the second.
  - `season_page('standings', null, null, 1)`: each element of the document's standings rows has `avatar_square` as
    above. `season_page('results', <season>, null, 1)`: the same for its results rows.
  - `season_news(null, 20)`: each element of `detail.top` of a results item, and of `detail.debuts` and `detail.turns`
    of a tally item, has `avatar_square` as above.
  - `admin_awards(null, 20, null)`, called as an admin: each element of `awards` has `avatar_square`, the awarded
    character's.
  - `search_threads` and `search_posts`, for a query matching both characters' posts: each element of `results` has
    `avatar_square`, its `character`'s.
- A character whose avatar changes after its season ended: `results_page` returns the new URL, and the row's `name` is
  still the frozen one.
- `[holds]` Every key each read returned before is still returned, with the same value.

Acceptance: `supabase/tests/0492-list-faces.acceptance.sql`, `supabase/tests/0492-list-faces.holds.acceptance.sql` (the
holds case: a SQL test file is one case)

## Task 2. The face in the API, the fake and the adapter

Model: haiku

Files:
- `engine/ui/data/api.ts`: `readonly face: string | null` (comment: "Its character's square avatar now, a URL, or null
  where it has none.") on `Standing`, `SeasonResultRow`, `SeasonResult`, `TallyName`, `AdminAward`, `PostHit` and
  `ThreadHit`.
- `engine/ui/data/fake.ts`: each read that builds those rows sets `face` from the character's current square avatar
  (`seed.avatar`'s `square`, `CharRec.square`), else `null`: `ranking` and `standingsPage`, `resultsPage` (the stored
  rows keep their frozen name; `face` is read when the page is read), `seasonPage`, `newsItems` (top, debuts, turns),
  `adminAwards`, and `searchHit`. `seed.seasonResults` and seeded news turns take no face: it is always read.
- `web/src/data/supabase.ts`: `toStanding`, `toResult`, `toTallyNames`, `toPostHit`, `toThreadHit` and the awards map in
  `adminAwards` set `face: r.avatar_square ?? null`.
- Every test literal of those types (`npm run typecheck` finds them: `web/src/data/supabase.test.tsx`,
  `engine/ui/data/fake.test.tsx`, `engine/ui/season/Season.test.tsx` and others) gains `face`.

Boundary: engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:
- In a test world, a character given an avatar with `seed.avatar(c, { square: 'sq.webp' })` and one given none:
  `standingsPage(0, 50)`, `resultsPage(1, 1)`, `seasonPage(...)`'s standings and results rows, `seasonNews()`'s
  `top`, `debuts` and `turns` entries, `adminAwards()`'s `awards` and `searchThreads(...)`/`searchPosts(...)`'s hits
  each have `face: 'sq.webp'` for the first and `face: null` for the second.
- An avatar seeded after `seed.seasonResults` is the face `resultsPage` returns.

Acceptance: `engine/ui/data/list-faces.acceptance.test.tsx`

## Task 3. `ListFace`

Model: inline

Files:
- `engine/ui/glass/Avatar.tsx`: `Avatar` takes `lazy?: boolean`; with it, its `img` has `loading="lazy"` and
  `decoding="async"`.
- `engine/ui/glass/ListFace.tsx`, new, and `engine/ui/glass/list-face.css`, new (comment: the faces in the lists,
  `docs/plans/2026-12-17-list-faces-design.md`, section 2).
- `engine/ui/glass/list-face.css`: `.kb-list-who` is `display: inline-flex; align-items: center; gap:
  var(--kb-glass-space-xs); white-space: nowrap; vertical-align: middle`. `.kb-list-face` is 1.75rem square with
  `border: var(--kb-glass-line-edge) solid var(--kb-glass-text-2)`, `flex: none`; with `data-kb-own`, the border color
  is `var(--kb-glass-neon)`; with `data-kb-size='card'`, 4.5rem square and `var(--kb-glass-line-frame)`. The letter
  (`.kb-avatar-none`) is at `var(--kb-glass-type-label-size)`, and 2rem in a card face.

Boundary: engine/ui/glass/ListFace.tsx, engine/ui/glass/Avatar.tsx

Spec:
- `ListFace({ src, name, own, size })`: `src: string | null`, `name: string`, `own: boolean`, `size?: 'line' | 'card'`
  (default `'line'`). It renders one `span` with classes `kb-avatar kb-list-face`, `aria-hidden="true"`,
  `data-kb-own=""` only when `own`, and `data-kb-size="card"` only for `'card'`.
  - With a `src`: its one child is an `img` with that `src`, `alt=""`, `loading="lazy"`.
  - With `null`: no `img`; its text is the name's first code point (`'🎉Party'` gives `'🎉'`).
- `ListWho({ src, name, own, children })`: a `span.kb-list-who` holding a line `ListFace`, then `children` (the name's
  link). Its accessible name is the children's alone.
- `[holds]` `Avatar` without `lazy` renders its `img` with no `loading` attribute.

Acceptance: `engine/ui/glass/ListFace.acceptance.test.tsx`

## Task 4. The standings and the results

Model: sonnet

Files: `engine/ui/rankings/Rankings.tsx`, `Rankings`: in `th.kb-rankings-name`, the name's `Link` is wrapped in
`ListWho` with `src={s.face}`, `name={s.name}` and `own` true where the row is the player's own (`mineHere`; for a
results row, the player's own by id from `mine`). The highlight's hidden words and the Yours tag stay after it. Update
the module comment: each row's name has its character's face (the list faces design).

Boundary: engine/ui/rankings/Rankings.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:
- On the season page's Rankings tab (`RankingsScreen`, standings) and a finished season's results, every row's name
  link (`a.kb-rankings-link`) has a `.kb-list-face` as its previous element sibling, and the two share a
  `.kb-list-who` parent.
- That face's `img` has the row's character's avatar URL, or there is no `img` and its text is the name's first letter.
- The face has `data-kb-own` exactly on the rows that carry Yours.
- The row's name link is still its only focusable element, and its accessible name is the character's name.

Acceptance: `engine/ui/rankings/rankings-faces.acceptance.test.tsx`

## Task 5. Season news

Model: sonnet

Files: `engine/ui/season/Season.tsx` and `engine/ui/season/season.css`.
- The podium (`Pane.kb-season-podium`): a card `ListFace` (`size="card"`, `src={r.face}`, `own={own.has(r.character)}`)
  first among the card's own content. The card becomes a two-column grid: the face spans the rows of the left column,
  and the place, the name, the standing and Yours stack in the right. The Pane's face and edge spans
  (`.kb-glass-pane-face`, `.kb-glass-pane-edge`) are left where the Pane puts them; the grid rule names only the
  content. On the phone the cards stack one to a row as today, the face still beside the text.
- `profile()` (the debut, Turn, roster and announcement names): its `GlassLink` is wrapped in `ListWho` with
  `src={n.face}` and `own` from `own`.

Boundary: engine/ui/season/Season.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:
- On the News tab, a results item's podium: each card holds exactly one `.kb-list-face[data-kb-size="card"]`, with
  the character's avatar URL or its first letter, and `data-kb-own` exactly where the card carries Yours.
- A tally item's debut and Turn names: each name's link has a line `.kb-list-face` as its previous element sibling.
- `[holds]` The podium's name link, the standing and the class are as before.

Acceptance: `engine/ui/season/season-faces.acceptance.test.tsx`

## Task 6. Alerts' character tag

Model: inline

Files: `engine/ui/alerts/Alerts.tsx`, the row: where `characterOf(row)` is one of the player's characters and boot's
`faces` holds it, the `Tag.kb-alerts-who` starts with a `ListFace` (`own`, `src` that face's `avatarSquare`, `name` that
character's name), then the tag's words. `engine/ui/alerts/alerts.css`: `.kb-alerts-who` with a face is an inline flex
box, centered, with `var(--kb-glass-space-xs)` between; its face is 1.35rem and has no border of its own inside the
tag's edge.

Boundary: engine/ui/alerts/Alerts.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:
- A row about one of the player's characters: its `.kb-alerts-who` tag's first element child is a `.kb-list-face`
  with `data-kb-own`, showing that character's avatar URL or its first letter.
- A tag reading "All yours" or "Everyone": no `.kb-list-face`.
- `[holds]` The tag's text is the same words as before.

Acceptance: `engine/ui/alerts/alerts-faces.acceptance.test.tsx`

## Task 7. Admin Trophies' Recent awards

Model: inline

Files: `engine/ui/admin/Trophies.tsx`, `Recent`: the To cell (`<td>{a.to}</td>`) holds `ListWho` with `src={a.face}`,
`name={a.to}`, `own` where the character is one of the admin's own (`usePlayer().characters`), and the name.

Boundary: engine/ui/admin/Trophies.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:
- Each award row's To cell holds a `.kb-list-who` with a line `.kb-list-face` (the awarded character's avatar URL, or
  its first letter), then the character's name. A reversed award is drawn the same.

Acceptance: `engine/ui/admin/trophies-faces.acceptance.test.tsx`

## Task 8. Search's authors

Model: inline

Files: `engine/ui/mini.tsx`, `Mini`: takes `src?: string | null`; the picture is `src` where given, else
`character?.avatarSquare`. `engine/ui/search/SearchScreen.tsx`, `Author`: passes `src={hit.face}`.

Boundary: engine/ui/search/SearchScreen.tsx, engine/ui/mini.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:
- On the search page, in both the Threads and Posts views, a hit by a character with an avatar has, in its
  `.kb-search-who`, a `.kb-mini` whose `img` has that URL; a hit by one with none has the first letter, as today.
- `[holds]` `Mini` given a `character` and no `src` draws `character.avatarSquare` as today.

Acceptance: `engine/ui/search/search-faces.acceptance.test.tsx`

## Task 9. Stories and pictures

Model: sonnet

Files: the board stories `engine/ui/rankings/Rankings.board.stories.tsx`, `engine/ui/season/Season.board.stories.tsx`,
`engine/ui/alerts/Alerts.board.stories.tsx` and `engine/ui/admin/Trophies.board.stories.tsx`: `seed.avatar` gives most characters a square picture and leaves at least one without, so each
story shows a picture and a letter. The pictures are small stand-in images made for the stories (as other stories'
avatars are), never anyone's real picture. Photograph each story at 1440 wide, the Rankings stories also at the phone's
390, at `deviceScaleFactor: 2`, into `docs/research/2026-12-17-list-avatars/built/`, and add a line to that folder's
README naming them. Search has no board story, and Task 8's tests stand for it here.

Acceptance: by eye: the owner compares the photographs with the mockups (`a-results-inline.png`, `a-standings-inline.png`,
`c-news-podium.png`, `d-alerts.png`, `e-admin-trophies.png`). Rows are the height they were in `0-results-today.png`,
names stay beside their faces at 390 wide, the podium's faces sit inside their cards, and own faces are edged in neon.

## Review focus

- Each redefined SQL function is the latest definition with one key added: a body copied from an older migration would
  silently undo a later change. Compare each against its latest definition.
- The joins' cost at a busy instance's scale: one keyed lookup per row of a page of at most fifty, and the cold-read
  budgets (`0028-cold-read-budget.ts`) where they moved.
- `season_news`'s tally and roster entries come from stored payloads: the face must be joined at read, and nothing is
  written back into an Act's payload ("Append-only").
- Masks: the neon edge must come only from the player's own rows on the client; no read takes the caller into account
  to compute `avatar_square`.
- A face never makes a row taller and never separates from its name at the phone's width.
