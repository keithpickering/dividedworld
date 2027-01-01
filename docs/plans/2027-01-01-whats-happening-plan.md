Record, written 2027-01-01.

# What is happening: plan

Carries out `docs/plans/2027-01-01-whats-happening-design.md` (#3112, and #146). Its pack is `docs/plans/2027-01-01-whats-happening-acceptance/`. The pictures the owner approved are in `docs/plans/2027-01-01-whats-happening-mock/`.

| PR | What | A player sees |
|---|---|---|
| 1 | Presence knows more places, and a heartbeat on every page | Characters stay online while their player is on a profile, in search or on the glass |
| 2 | `/online` | See what everyone is doing |
| 3 | `/t/<thread>/posters` | The reply count opens who posted |
| 4 | The unread rule and marks, on a board | NEW ends after 90 days; Mark this board as read, with Undo |
| 5 | The index's folders | Folders, their key, Mark all as read |
| 6 | `/new` and `/following` | New posts, Threads you follow, two links on Alerts. Closes #146 |
| 7 | Statistics | The box under Who is online. Closes #3112 |

**No flag.** Each PR is whole by itself. A mark and its Undo land in the same PR.

**PR 7 waits on #3111's PR 2**, which makes `member_count()` and `/members`. If PR 7 is to be built first, its session tells the coordinating session, makes `member_count()` itself as Task 7 defines it, and leaves the link to `/members` out.

**No setting is added or changed.**

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration keeps its number unless main has taken it or gone past it, and then takes the next free one. A function is changed from its newest definition: replay the migrations and read it with `pg_get_functiondef`.
Every function added pins `search_path` ending in `pg_temp`, sets `plan_cache_mode` and `jit` as `index_page` does where it is a page read, is revoked from `public` and `anon`, and is granted to `authenticated` only where its task says a screen calls it.
Each new table has row level security on, no policy and no grant, a place in `supabase/tests/0005-default-deny.sql`, and rows in `supabase/tests/e2e/0003-export.ts` so that the export is shown to carry it. Each new call from a screen goes in `ALLOWED_RPCS` (`tools/check-web-reads.mjs`), and each function that asks who owns a character in `tools/check-owner-reads.mjs`.

**Every screen task** keeps `engine/ui/data/api.ts`, the fake (`engine/ui/data/fake.ts`) and the client (`web/src/data/supabase.ts`) in step, loads its whole document before the move as the other board routes do (`engine/ui/screen-docs.ts`, `routesFor` in `web/src/App.tsx`), exports a `Loaded*` helper from `engine/ui/loaded.tsx`, has a story on a desktop and a phone in light and dark, and draws the front door's sign-in state signed out as the board does.
A control that acts is a button and not a link, drawn as the page's links are, 24px high at the least.

**Words.** *Listed* is a thread `board_page_ids` would list on an open board: not in `unlisted_threads`, not the updates thread, its board not closed. A *mask* is a character. The *window* is `presenceWindow`.

## Task 1. Presence knows more places

Model: sonnet
PR: 1

**Files:** `supabase/migrations/1060_presence_places.sql` with `supabase/tests/1060-presence-places.sql`; `engine/ui/data/api.ts` (`PresencePlace`), `engine/ui/data/fake.ts` (`here`, `presenceAt`); `web/src/data/supabase.ts` (`here`); `engine/ui/presence/presence.ts` (`keyOf`, the poll taken out of `usePresence` into `useHeartbeat`, which both use); `engine/ui/profile/Profile.tsx`, `engine/ui/profile/Record.tsx`, `engine/ui/search/SearchScreen.tsx`; `web/src/App.tsx` (`Shell`).

- The three checks on `presence` are replaced: `place` and `board` are null exactly where `place_kind` is not `thread` or `board`, and the kinds are `thread`, `board`, `index`, `profile`, `search`, `new`, `online`, `elsewhere`.
- `here` takes the new kinds and throws away any `in_place` sent with them. It answers `{"names": [], "others": 0}` for a kind that has no box. `presence_box` is not changed and still refuses them.
- `useHeartbeat(place: PresencePlace | null): void` polls as `usePresence` does: at once, on a change of mask or visibility, and every `presencePollSeconds` while visible.
- `Shell` draws one heartbeat at `elsewhere` while a glass page is shown to a signed-in player. It does not start again between two glass pages. A leaving world's heartbeat stops with its screen.
- #3111 was told of `useHeartbeat`, for `/members`.

The builder's own tests also cover: the glass heartbeat through the app's shell, on an admin page and an ordinary one alike (the same call); a hidden mask writing no row; the board's and the thread's boxes unchanged by rows of the new kinds.

Boundary: supabase/migrations/1060_presence_places.sql, supabase/tests/setup/fixtures.sql, engine/ui/presence/presence.ts, engine/ui/loaded.tsx, engine/ui/data/api.ts

Spec:

```ts
export type PresencePlace =
  | { kind: 'thread'; thread: Id } | { kind: 'board'; board: Id }
  | { kind: 'index' } | { kind: 'profile' } | { kind: 'search' } | { kind: 'new' } | { kind: 'online' } | { kind: 'elsewhere' };
export function useHeartbeat(place: PresencePlace | null): void;
```

SQL, `here(in_kind text, in_place uuid, through uuid) returns jsonb`:

- For each of `profile`, `search`, `new`, `online` and `elsewhere`, a call through the caller's own mask leaves one `presence` row for it, of that kind, with `place` and `board` null, and answers `{"names": [], "others": 0}`.
- An `in_place` sent with one of those kinds is stored nowhere.
- A mask at any of them is named by `presence_box('index', null)`, and by no board's or thread's box.
- Moving from a thread to `elsewhere` keeps `online_since` and restarts `place_since`.
- A hidden mask (`presence_hidden`) leaves no row at any of them.
- A kind that is none of the eight is refused.
- `[holds]` `here` at a thread, a board and the index answers that place's box.

Screens, with the test world's fake and `here` watched:

- `useHeartbeat({ kind: 'elsewhere' })` in a component calls `api.here({ kind: 'elsewhere' }, <the HUD's mask>)` once at once, and again after `presencePollSeconds`. With `null`, or signed out, it never calls.
- A profile calls `here` with exactly `{ kind: 'profile' }`, and a record the same: neither sends whose it is. Search calls with exactly `{ kind: 'search' }`.

Acceptance: `supabase/tests/1060-presence-places.acceptance.sql`, `supabase/tests/1060-presence-places.holds.acceptance.sql`, `engine/ui/presence/heartbeat.acceptance.test.tsx`

## Task 2. Who is doing what

Model: sonnet
PR: 2

**Files:** `supabase/migrations/1065_online_page.sql` with its test; new `engine/ui/online/Online.tsx` and `online.css` with tests and stories; `engine/ui/index/Index.tsx` (the note of its `PresenceBox`), `engine/ui/presence/PresenceBox.tsx` (`note` takes a node); the api, fake, client, loader, route and loaded helper.

- `online_page(in_page integer)`, security definer, granted to `authenticated`, 50 to a page. It lists who `presence_box('index', null)` would count: the characters of `presence_listed` that are not staff, and the personas in session with the same filters, ordered by when each came online, then id.
- A place that is not listed is `elsewhere` in the answer. A persona's place is the newest listed thread among its rows of `presence_listed`, else `duty`.
- The page shows the HUD's mask, when it is on the page, as at this page whatever the answer says: its own heartbeat comes after the read.
- A name carries the staff chip as in the presence box. The page is as it was loaded: it does not change while it is open.
- Past one page, the board's pager, `/online?page=N`. A page past the end shows the last.

Boundary: supabase/migrations/1065_online_page.sql, supabase/tests/setup/fixtures.sql, engine/ui/loaded.tsx, engine/ui/data/api.ts

Spec:

`online_page(in_page integer) returns jsonb`:

```
{ "rows": [{ "id", "name", "staff", "group", "at": { "kind": ..., "thread"?: {"id","title"}, "board"?: {"id","slug","name"} } }],
  "total": n, "page": n, "unread": n }
```

- `at.kind` is one of `thread`, `board`, `index`, `profile`, `search`, `new`, `online`, `elsewhere`, `duty`. `thread` and `board` are present for a thread, `board` alone for a board, and neither for any other kind.
- A character last seen longer ago than the window, a hidden one, a retired one and one in the Pound are not listed, and `total` does not count them.
- A character in an unlisted thread, the updates thread, or a thread or page of a closed board has `at` exactly `{"kind": "elsewhere"}`.
- Rows are ordered by `online_since`, then id. `total` counts every page's rows. Page 0 reads as 1 and a page past the end as the last.
- A persona in session is listed once, where `presence_box('index', null)` names it; one not in session is not listed, whatever it posted. Its `at` is the newest listed thread it posted in within the window, else `{"kind": "duty"}`.
- Fifty rows to a page. `group` may be left out or null where there is none. `unread` is `my_alerts_unread()`.
- No key of the answer holds a time.
- A caller who is not signed in is refused.

```ts
export interface OnlineRow { readonly id: Id; readonly name: string; readonly staff: boolean; readonly group?: string; readonly at: OnlineAt }
export type OnlineAt =
  | { readonly kind: 'thread'; readonly thread: { readonly id: Id; readonly title: string }; readonly board: BoardRef }
  | { readonly kind: 'board'; readonly board: BoardRef }
  | { readonly kind: 'index' | 'profile' | 'search' | 'new' | 'online' | 'elsewhere' | 'duty' };
export interface OnlinePage { readonly rows: readonly OnlineRow[]; readonly total: number; readonly page: number; readonly unread: number }
// KayfaApi
onlinePage(page: number): Promise<OnlinePage>;
// engine/ui/loaded.tsx
export function LoadedOnline(): ReactNode;   // reads `?page=` from the address
```

`LoadedOnline`, with the fake's `onlinePage` answered by the test:

- The heading is "Who is online". Each row links the character to `/c/<id>` and says, by kind: "Reading <thread> in <board>", "Looking over <board>", "On the index", "Viewing a profile", "Searching", "Catching up on new posts", "Seeing who is online", "Elsewhere on the site", "On duty". A thread links to `/t/<id>?page=1` and a board to `/b/<slug>`.
- It calls `here` with `{ kind: 'online' }`.
- The viewer's own HUD mask, where it has a row, reads "Seeing who is online" whatever `at` says.
- With `total` over 50 there is a link "Page 2" to `/online?page=2`; with 50 or fewer there is none.
- Signed out, it shows the front door and never calls `onlinePage`.
- The index's Who is online box has a link "See what everyone is doing" to `/online`.

Acceptance: `supabase/tests/1065-online-page.acceptance.sql`, `engine/ui/online/online.acceptance.test.tsx`

## Task 3. Who posted in a thread

Model: sonnet
PR: 3, after none

**Files:** `supabase/migrations/1070_thread_posters.sql` with its test; new `engine/ui/posters/Posters.tsx` and its css with tests and stories; `engine/ui/board/Board.tsx` (`ThreadRow`'s reply count); the api, fake, client, loader, route and loaded helper.

- `thread_posters(in_thread uuid, in_page integer)`, security definer, granted to `authenticated`. It groups the thread's `post` and `spin` Acts by character, with the Acts that `post_veils_live` holds under an author's veil, read once for the thread, moved to the stand-in. It never calls `author_veil_covers` per post.
- The page's presence is the thread's (`{ kind: 'thread', thread }`).
- It may be built before PR 1: it uses `usePresence`'s heartbeat as it stands if `useHeartbeat` is not there yet.

Boundary: supabase/migrations/1070_thread_posters.sql, supabase/tests/setup/fixtures.sql, engine/ui/loaded.tsx, engine/ui/data/api.ts

Spec:

`thread_posters(in_thread uuid, in_page integer) returns jsonb`:

```
{ "thread": {"id","title"}, "board": {"id","slug","name"}, "rows": [{ "character": uuid, "name": text, "posts": n }], "total": n, "page": n, "unread": n }
```

- One row a character, `posts` counting its opening post and its replies, or the opening of a thread it spun. Cards, edits, unmasks and announcements are not counted.
- A staff character's posts count as any character's do. Every post has a character, so no row is without one.
- A post under an author's veil counts for the stand-in and not for its author. An author whose every post there is veiled has no row.
- Most posts first, then name, then id. Fifty to a page; `total` is the number of rows. Page 0 reads as 1 and a page past the end as the last.
- It answers for the threads `thread_page` answers for: an unlisted thread too, whose title anyone with its address already reads, and null for the updates thread and a thread that does not exist. `unread` is `my_alerts_unread()`. It refuses a caller who is not signed in.

```ts
export interface PostersPage { readonly thread: { readonly id: Id; readonly title: string }; readonly board: BoardRef; readonly rows: readonly { readonly character: Id; readonly name: string; readonly posts: number }[]; readonly total: number; readonly page: number; readonly unread: number }
// KayfaApi
postersPage(thread: Id, page: number): Promise<PostersPage | null>;
// engine/ui/loaded.tsx
export function LoadedPosters(props: { readonly thread: Id }): ReactNode;   // reads `?page=` from the address, and asks for that page
```

- The heading is "Who posted in this thread", with a link to the thread under it. Each row links the character to `/c/<id>` beside its number.
- With `total` over 50 there is a link "Page 2" to `/t/<id>/posters?page=2`; with 50 or fewer there is none. Signed out, it shows the front door and never calls `postersPage`.
- On a board's page, a thread's reply count is a link to `/t/<id>/posters` whose name begins with the number shown and ends "who posted in <title>". A thread with no replies has it too.

Acceptance: `supabase/tests/1070-thread-posters.acceptance.sql`, `engine/ui/posters/posters.acceptance.test.tsx`

## Task 4. The unread rule and the marks, on a board

Model: sonnet
PR: 4, after none

**Files:** `supabase/migrations/1075_read_marks.sql` with its test; `engine/ui/board/Board.tsx` (`ThreadRow`, `Loaded`), new `engine/ui/board/MarkRead.tsx` with its test (the button, the words and Undo, used again by PRs 5 and 6); the api, fake and client; the rehearsal pieces that count NEW, if any.

- `read_marks (account, board null, marked_at)`, one row for an account's every board (`board` null) and one for each board, by a unique index that takes null as a value.
- `unread_window()` answers 90 days. `read_mark(in_board)` is the later of the caller's two marks that cover a board, or null.
- `read_places(threads uuid[])` answers where the caller has read to in each: the last seq, where the thread's last post is no later than the mark; else the later of `reading.furthest_seq` and the seq of the last post made no later than the mark, found by one probe of `acts_recent_posts` (which leaves out the opening post: a thread begun by the mark has read at least to 1). With no mark it is `furthest_seq`.
- `board_page`'s `reading` holds those places, and it gains `as_of` (`now()`) and `new_since` (`now()` less the window). `thread_page`'s own `reading` is not changed: it is what has been read.
- `my_followed_threads` and `my_alerts_unread` leave out posts no later than the mark of the thread's board. `my_alerts` follows through the view.
- `mark_posts_read(in_board, in_at)` and `unmark_posts_read(in_board, in_at, in_was)`, security definer, granted to `authenticated`.
- On the page: a row is new when its place is before its last seq, its last post is after `newSince`, and after the mark made on this page, if one was. After such a mark, a row's first unread is the one after the last seq the row had at the mark.
- The button sends the later of `asOf` and the newest `lastAt` the page has been sent. It sits at the right above the list. A closed board and a board with no threads have none.

The builder's own tests also cover: the cost of `read_places` for twenty threads of a 50,000-post thread (probes, not scans); two marks at once; a mark made on another device between a mark and its Undo; a thread moved to another board, which takes its new board's mark.

Boundary: supabase/migrations/1075_read_marks.sql, supabase/tests/setup/fixtures.sql, engine/ui/loaded.tsx, engine/ui/data/api.ts

Spec:

SQL:

- `mark_posts_read(in_board uuid, in_at timestamptz) returns jsonb`: `{"at": ..., "was": ...}`, where `at` is the mark now in force for that row and `was` the one before it or null. `in_board` null is every board. An `in_at` in the future is taken as now. An `in_at` earlier than the mark in force changes nothing and answers that mark as both. A board that does not exist is refused, and so is a caller who is not signed in. A board's mark may be earlier than the one for every board: the later of the two counts. A closed board may be marked.
- `unmark_posts_read(in_board uuid, in_at timestamptz, in_was timestamptz) returns boolean`: puts `in_was` back and answers true where the mark in force is exactly `in_at`; else changes nothing and answers false. `in_was` null removes the mark.
- `board_page(slug, page, '{}')`: `reading` for a listed thread is an object of `thread` and `furthest_seq` as today, where `furthest_seq` is the place. `as_of` and `new_since` are times, and `new_since` is 90 days before `as_of`.
  - A never-read thread of five posts, marked after the third: its place is 3.
  - Marked after the last: its place is its last seq.
  - Read to 4 and marked after the third: 4.
  - A mark of another board moves nothing. A mark of every board moves every board's threads.
  - After `unmark_posts_read` the places are as before.
- A mark leaves `reading` and `thread_reads` as they were.
- `my_followed_threads` lists no thread whose every new post is at or before the mark, and lists one with a later post. `my_alerts_unread()` counts the same.
- `authenticated` cannot read or write `read_marks`, and one account's mark moves no other's places.
- A thread never read and not marked may be left out of `reading`, or be there at 0.
- `[holds]` With no mark, a thread read to 2 of 5 has the place 2.

```ts
export interface ReadMark { readonly at: string; readonly was: string | null }
// KayfaApi
markPostsRead(board: Id | null, at: string): Promise<Answer<ReadMark>>;
unmarkPostsRead(board: Id | null, mark: ReadMark): Promise<Answer<boolean>>;
// BoardPage gains
readonly asOf: string; readonly newSince: string;
```

`LoadedBoard`, on the fake:

- A thread with an unread post is marked new as today. One whose last post is more than 90 days old is not, though never read.
- A button "Mark this board as read". Pressed, no row is new, and the button's place says "Marked as read." with a button "Undo". Undo makes the same rows new again and brings the first button back.
- After a mark, a live row with a later post is new, and its "first unread" link goes to that post.
- A mark the server refuses leaves the rows and the button as they were, and says why.

Acceptance: `supabase/tests/1075-read-marks.acceptance.sql`, `supabase/tests/1075-read-marks.holds.acceptance.sql`, `engine/ui/board/mark-board.acceptance.test.tsx`

## Task 5. The index's folders

Model: sonnet
PR: 5, after 4

**Files:** `supabase/migrations/1080_index_unread.sql` with its test; `engine/ui/index/Index.tsx` (its header comment says why there was no NEW: it is rewritten) and `index.css`; `engine/ui/board/Board.tsx` (`Legend`, shared, without the hot key here); the api, fake and client.

- `unread_boards()`, security definer: for each open board, is there a listed thread with `last_at` later than the later of the window's start and the board's mark, and a last seq past the caller's place. Each board is searched in `last_at desc nulls last` order and stops at the first. It is called by `index_page`, and is not a screen's own read.
- `index_page` gains `new_boards`, the ids, and `as_of`.
- A board's folder is lit by `newBoards`, or by a live summary whose `lastAt` is later than the one shown and than any mark made on this page, and whose `lastCharacter` is none of the player's own.
- On a phone the folder stands at the left of the board's card, as drawn.

The builder's own tests also cover: the read's plan on a filled database (an index scan that stops), and the time of it for a reader of 4,500 threads.

Boundary: supabase/migrations/1080_index_unread.sql, supabase/migrations/1075_read_marks.sql, supabase/tests/setup/fixtures.sql, engine/ui/loaded.tsx, engine/ui/data/api.ts

Spec:

SQL, `index_page()`:

- `new_boards` is an array of board ids. A board is in it when a listed thread on it has an Act past the caller's place, its last no more than 90 days old. Whose Act it is does not matter: the page that posts one's own reads past it.
- It is not there when the caller has read to the end of every thread, when every unread thread's last post is over 90 days old, or when a mark of the board or of every board is no earlier than each unread thread's last post. A post after the mark puts it back.
- An unlisted thread and the updates thread never put a board there. A closed board is never there.
- It is the caller's own: another account's reading or mark changes nothing.
- `as_of` is the time of the read.

```ts
// IndexPage gains
readonly newBoards: readonly Id[]; readonly asOf: string;
```

`LoadedIndex`, on the fake:

- A board's row says "New posts" or "No new posts" to a screen reader, with the folder that matches, and a key under the table shows both.
- A live summary with a later post by another's character lights its board; one by the viewer's own character does not.
- A button "Mark all as read". Pressed, every row says "No new posts", and "Marked as read." with a button "Undo" takes its place. Undo lights the same boards.
- Opening a thread to its end and reading the index again puts its board's folder out, where that was its only unread thread.

Acceptance: `supabase/tests/1080-index-unread.acceptance.sql`, `engine/ui/index/index-folders.acceptance.test.tsx`

## Task 6. New posts, and Threads you follow

Model: sonnet
PR: 6, after 5

**Files:** `supabase/migrations/1085_new_posts.sql` with its test; new `engine/ui/new-posts/NewPosts.tsx` and its css with tests and stories; `engine/ui/board/Board.tsx` (`ThreadRow` moves to a file of its own, and takes the board's name and an Unfollow); `engine/ui/index/Index.tsx` (the New posts link); `engine/ui/alerts/Alerts.tsx` (two links in its lede); the api (`followed()` and `FollowedThread` go, since nothing uses them), fake, client, loaders, routes and loaded helpers. The PR says `Closes #146`.

- `new_posts_page(before_at, before_id)` and `following_page(before_at, before_id)`, security definer, granted to `authenticated`, 50 rows ordered `last_at desc nulls last, id desc`, from the row after the one named. Both read their ids first and `thread_list`'s columns for those alone.
- Followed is what `my_followed_threads` follows: threads the caller's characters started during their stretches, and threads chosen, less those unfollowed. A followed thread that `thread_list` leaves out is read from `thread_open`, which has the same columns, or from `threads` and its Acts where that leaves it out too.
- Both pages heartbeat at `{ kind: 'new' }`.
- Older is a link, `?before=<lastAt>,<id>`, so Back works. An address that cannot be read shows the newest.
- Unfollow takes the row off the page and moves focus to the next row's first link, else the heading. A refusal says why, in the row.
- Neither page changes by itself while it is open.

The builder's own tests also cover: a thread whose only unread posts are the caller's own, which is new here as on the index; the updates thread, followed.

Boundary: supabase/migrations/1085_new_posts.sql, supabase/migrations/1075_read_marks.sql, supabase/tests/setup/fixtures.sql, engine/ui/loaded.tsx, engine/ui/data/api.ts

Spec:

SQL, `new_posts_page(before_at timestamptz, before_id uuid) returns jsonb` and `following_page` with the same arguments:

```
{ "threads": [<a row of thread_list; for a followed thread that view leaves out, the same columns from thread_open, or from threads for the updates thread>], "boards": [{"id","slug","name"}], "reading": [{"thread","furthest_seq"}], "characters": [...], "as_of", "new_since", "older": {"at","id"} | null, "unread": n }
```

- `new_posts_page` lists every listed thread, on any open board, that Task 4's rule makes new for the caller, and no other, newest last post first. `boards` names each row's board.
- `following_page` lists every thread the caller follows, with new posts or none. One followed by default and then unfollowed is not there. Another account's follows change nothing.
- A followed thread is listed even where it is unlisted or its board is closed: the caller chose it.
- Both are newest last post first. `reading` holds places, as Task 4's. `characters` has each row's first and last character. `unread` is `my_alerts_unread()`.
- With 51 threads to list, the first answer has 50 and an `older`; the next, asked with it, has the one left and `older` null, and no thread is in both. Two threads with one last post time are both listed once.
- Both refuse a caller who is not signed in.

```ts
export interface ThreadsPage { readonly threads: readonly ThreadSummary[]; readonly boards: readonly BoardRef[]; readonly reading: Readonly<Record<Id, number>>; readonly characters: readonly Character[]; readonly asOf: string; readonly newSince: string; readonly older: { readonly at: string; readonly id: Id } | null; readonly unread: number }
// KayfaApi
newPostsPage(before: { readonly at: string; readonly id: Id } | null): Promise<ThreadsPage>;
followingPage(before: { readonly at: string; readonly id: Id } | null): Promise<ThreadsPage>;
// engine/ui/loaded.tsx
export function LoadedNewPosts(): ReactNode;
export function LoadedFollowing(): ReactNode;
```

On the fake:

- `LoadedNewPosts`: the heading "New posts", a navigation with "New posts" current and a link "Threads you follow" to `/following`, and a row for each new thread with its title, a link to its board and its "first unread" link. A button "Mark all as read", whose press empties the list of new rows and offers "Undo", which brings them back.
- With nothing new it says "Nothing new to read." and has no mark button.
- `LoadedFollowing`: the heading "Threads you follow", the same navigation the other way round, a row for each followed thread, a quiet one saying "No new posts", and a button "Unfollow" in each, named with the thread's title. Pressed, the row goes and `api.follow(thread, false)` was called. With none it says "You're not following any threads. Threads your characters start are followed for you."
- On either page, where the answer has an `older`, a link "Older" goes to the same address with `?before=<at>,<id>` (each part encoded for an address), and the page opened there calls the read with that `at` and `id`. Where `older` is null there is no such link. These cases may answer the read themselves.
- Signed out, both show the front door and call neither read.
- The index has a link "New posts" to `/new`.
- Alerts has a link "Threads you follow" to `/following` and one "Alert settings" to `/settings?section=notifications`.

Acceptance: `supabase/tests/1085-new-posts.acceptance.sql`, `engine/ui/new-posts/new-posts.acceptance.test.tsx`

## Task 7. Statistics

Model: sonnet
PR: 7, after 1, 5

**Files:** `supabase/migrations/1090_statistics.sql` with its test; new `engine/ui/index/Statistics.tsx` with tests and a story; `engine/ui/index/Index.tsx`; `engine/ui/board/Icons.tsx` and `icons.css` (an icon, `stats`, with its slot for a theme); the api, fake and client; `tools/import-instance.mjs` if the two tables need filling after an import. The PR says `Closes #3112`.

- It waits for #3111's PR 2, which makes `member_count() returns integer`: every row of `characters_public` but the stand-in, the adoption agency and the developer persona. The box sits below #3111's buddies box where that is on main.
- `newest` leaves out the three characters `member_count()` leaves out.
- `first_posts (character primary key, act, at)`, with an index on `(at desc)`. An insert trigger on `acts` writes a character's first `post` or `spin` in a thread that is neither unlisted nor the updates thread, and does nothing on a conflict. The migration fills it from the Acts there are, by `acts_entrances`.
- `online_count()` is the number of names and others `presence_box('index', null)` answers. `online_peak` is one row, `most` and `at`. `here` compares them when a character comes online (its row is new, or its `online_since` starts again), and writes only where the count is higher. The migration leaves it empty.
- `board_statistics()`, security definer, called by `index_page` and not by a screen. Posts are the sum of `character_post_counts_base`'s posts and spins, less those in unlisted threads and the updates thread. Threads are `board_counts` of open boards. The newest is the first row of `first_posts`, newest first, whose Act `author_veil_covers` does not hold.
- Numbers are grouped with commas and dates are the page's own short form, as on a profile.

The builder's own tests also cover: the migration's fill on a database built from the migrations before it; two characters coming online at once at a new peak; a post's cost with the new trigger; an import leaving both tables as they were exported.

Boundary: supabase/migrations/1090_statistics.sql, supabase/tests/setup/fixtures.sql, engine/ui/loaded.tsx, engine/ui/data/api.ts

Spec:

SQL, `index_page()` gains `statistics`:

```
{ "posts": n, "threads": n, "characters": n, "newest": {"id","name"} | null, "peak": {"count": n, "at": ...} | null }
```

- `posts` counts characters' opening posts, replies and spun threads' openings. Staff characters' posts count, and so do a post under a veil and one on a closed board. A card and an edit do not, nor does anything in an unlisted thread or the updates thread.
- `threads` is the sum of the open boards' thread counts as `boards` gives them.
- `characters` equals `member_count()`. Two characters of one account count as two.
- `newest` is the character whose first post is the latest. A character that has never posted is never named, however new, and neither is one whose only posts are in an unlisted thread or the updates thread. A staff character may be, except the stand-in, the adoption agency and the developer persona. A second post by an older one changes nothing. While the newest one's first post is under an author's veil, the one before it is named.
- `peak` is null before anyone has come online. After two characters come online it is 2; when one leaves and another comes, it is still 2 and its time has not moved; a third at once makes it 3. A hidden mask never counts.

```ts
export interface BoardStatistics { readonly posts: number; readonly threads: number; readonly characters: number; readonly newest: { readonly id: Id; readonly name: string } | null; readonly peak: { readonly count: number; readonly at: string } | null }
// IndexPage gains
readonly statistics: BoardStatistics;
```

`LoadedIndex`, with the fake's `indexPage` answering the statistics the test gives:

- A section "Statistics", after Who is online, reads "1,204 posts in 98 threads · 23 characters", where "23 characters" links to `/members`; "Newest character: <name>", linked to `/c/<id>`; "Most online at once: 9, on Dec 12, 2026".
- One is singular: "1 post in 1 thread · 1 character". With `newest` or `peak` null, that line is left out.

Acceptance: `supabase/tests/1090-statistics.acceptance.sql`, `engine/ui/index/statistics.acceptance.test.tsx`

## Review focus

- **A post in flight at a mark.** A post's time is when its transaction began, so one that commits just after the page was read, with an earlier time, is under the mark unseen. It is a matter of milliseconds, and the thread still lists it. Is it ever longer?
- **A reader with a very long past.** Each board's search passes over the threads read within 90 days. Does the planner keep the index order for `unread_boards()` and `new_posts_page` with a generic plan, on a board of 300,000 threads?
- **A player who has started thousands of threads.** `following_page` sorts all it follows.
- **The heartbeat's double.** During the crossing between the two worlds both may send one. The later one must be the page arrived at, and a glass page must not leave a board's heartbeat running.
- **What an admin's pages send.** Exactly what any glass page sends, at the same intervals.
- **The activity page's hidden places.** Is there any place, or any join that answers null, by which a title reaches the answer for a thread that is not listed?
- **The veil and the newest character.** Does `newest`, or `posts` beside a profile's own count, say who wrote a veiled post?
- **`acts` gains a trigger.** It runs on every post, and must cost one probe after the first.
- **Presence rows of the new kinds** beside the functions already deployed: the migration lands before the new client, and an old tab goes on sending the three kinds it knows.
- **Laid tests of earlier plans** that read `BoardPage`, `IndexPage`, `board_page`'s `reading` or `my_followed_threads`: one that this changes needs an amendment.
