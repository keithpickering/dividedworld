Record, written 2027-01-01.

# What is happening: new posts, folders on the index, who is doing what, and the board's statistics: design

A design session with the owner on #3112. It also closes #146: the list of threads you follow is a tab of the New posts page. The plan is `docs/plans/2027-01-01-whats-happening-plan.md`.

## 0. What was found

Read from main and measured on a local database filled for it: 300,001 threads on six boards, about 642,000 Acts, 3.3 million reading rows, 3,000 accounts, 9,000 characters and 5,000 of them online. The times are warm, with jit off.

| Read | An ordinary reader | Heavy readers | Worst made |
|---|---|---|---|
| Does each board have anything unread, over all history | 1 to 4 ms | | 1,766 ms (an account that read every thread) |
| The same, over the last 90 days | 0.7 ms | 10 to 14 ms (50 threads a day), 40 ms (200 a day) | 110 to 190 ms (every thread ever) |
| The same, after everything was marked read a day ago | under 5 ms | | 5 to 7 ms |
| The 51 newest threads with unread posts, 90 days | 0.2 ms | 9 to 32 ms | 98 ms |
| The index as it is today | 42 ms | | |
| Who is online and where, first 50 of 5,000 | 7 to 12 ms | | |
| How many are online, of 5,000 | 8 to 9 ms | | |
| Who posted, in a thread of 50,000 posts | 23 to 24 ms | | 244 to 251 ms (asking about a veil post by post) |

- **The cost of unread follows one person's reading, not the instance's size.** A board is searched from its newest thread back and the search stops at the first thread with something unread, so it passes only over threads this player has read. The window bounds how many those can be. So no count is stored, no job runs, and nothing is written when somebody posts.
- **The list must be ordered as its index is** (`last_at desc nulls last, id desc`). In another order the same read scanned the whole table, at 75 ms.
- **A veil is looked up once for the thread, never per post.** That is the difference between the two figures in the last row.

## 1. One rule for unread

**Decided.** A thread is unread for a player when something was posted in it after the place they have read to, and its last post is at most **90 days** old and later than any mark that covers it (section 2). The rule is the same on the index, a board, New posts and Threads you follow. A board is unread when any thread it lists is.

- The 90 days are the engine's own number in one SQL function, not a setting: no instance has asked for another.
- A thread that `board_page` does not list (an unlisted thread, the updates thread, a closed board's) lights no folder and is in no list of new posts. A player who chose to follow such a thread still sees it in their own list of followed threads, as in Alerts today.
- To a new player everything recent is new, as on any board.
- "First unread" goes to the first post past the player's place, or past the mark where that is later, so a thread marked read at post 300 opens at 301 and not at 1. The 90 days never move it.

Weighed: 30 days (cheaper, and a player back from a month away would miss things); no limit (1.8 seconds for the heaviest reader); marking old threads read by a job (writes for every account, for a cost the window already bounds).

## 2. Mark as read, with Undo

**Decided.** "Mark all as read" is on the index and on New posts, "Mark this board as read" on a board. It happens at once. In its place the page then says "Marked as read." with **Undo**, until the player leaves the page.

- A mark is one time per account, for all boards or for one board, in a private table (`read_marks`). It writes nothing per thread and nothing to `reading`, whose rows also count views.
- The page sends the time it was read at, or the time of the newest post it has shown since, whichever is later. A post nobody has shown the player is not marked read.
- A mark also clears the alerts for posts in followed threads, since they say the same thing. No other alert is touched.
- **The way out** is Undo, which puts the earlier mark back. After the page is left, every thread is still on its board and opens as before. Undo does nothing if a later mark has replaced the one it was for.

Weighed: asking first ("Are you sure?"), a question for a harmless thing; no way back.

## 3. The index

**Decided**, as drawn. Each board has the folder its threads have, lit when something is unread, with a key under the table. "New posts · Mark all as read" sits above the table at the right (at the left on a phone). Under Who is online, and under #3111's buddies box, is **Statistics**.

- A board's folder lights while the page is open when its summary arrives with a newer post by someone other than the player's own characters. The browser works that out from what it already has: nothing about the viewer is sent or broadcast.
- Statistics reads "1,204 posts in 98 threads · 23 characters", then "Newest character: Gloomba", then "Most online at once: 9, on Dec 12, 2026". The characters link to the member list.
- Posts are those by characters, opening posts and spun threads' openings included, in listed threads. Threads are the sum of the boards' own counts.
- Characters is #3111's `member_count()`.
- **The newest character** is the one that most recently made its first post. A character made in secret and not yet used is never named. One whose first post is under an author's veil is skipped while the veil lasts.
- **Most online at once** is counted whenever a character comes online, exactly as Who is online counts: characters and the personas in session, and nobody hidden. It starts from the day it ships.

## 4. New posts, and Threads you follow

**Decided.** `/new` lists every thread with unread posts across every board, newest first, 50 to a page with Older. Its rows are the board's own with the board's name added. `/following` is its second tab: every thread the player follows, quiet ones too, newest first, each with Unfollow. Both pages are the player's own, and nobody else can read them.

- Alerts gains two links: "Threads you follow", and "Alert settings", to Settings › Notifications. #146 asked for both.
- Weighed: a page of its own for followed threads, away from the other list of threads to read; leaving #146 apart, which would have built the same row twice.

## 5. Who is doing what

**Decided.** `/online`, opened from Who is online by "See what everyone is doing", lists every character online with what it is doing, longest online first, 50 to a page. It shows no times.

| Where the player is | The page says |
|---|---|
| A thread, or its list of who posted | Reading *the thread* in *the board* |
| A board | Looking over *the board* |
| The index | On the index |
| A profile or its record | Viewing a profile |
| Search | Searching |
| New posts, or Threads you follow | Catching up on new posts |
| This page | Seeing who is online |
| Any glass screen, and any place that is not listed | Elsewhere on the site |
| A persona in session | Reading the thread it last posted in, if that was within the window; else On duty |

- **The glass is one place.** An admin's screen, the shop and the settings are all "Elsewhere on the site", and the server is not told which. So a character no longer drops offline while its player is on the glass, and nothing says who is an admin.
- **A profile is not named.** The owner chose this over "Viewing Gloomba's profile": a player looking at one of their own masks through another would give both away. Naming every profile but one's own would point straight at them. The server is not told whose profile it is.
- Nor is it told what was searched for.
- An unlisted thread, the updates thread and a closed board's threads are "Elsewhere on the site" in the answer itself, so the page never holds their names.
- A character that hides being online is not listed, and nothing says that somebody is missing.

## 6. Who posted in a thread

**Decided.** A thread's reply count, wherever a row shows it, opens `/t/<thread>/posters`: each character that posted there and how many posts, most first, 50 to a page. A post under an author's veil counts for the stand-in.

## 7. Masks

What is added, and why none of it answers from a private fact:

| Response | Computed from | Who sees it |
|---|---|---|
| A board's unread folder, the two lists, the marks | The caller's own reading, marks and follows | The caller alone |
| The activity page | `presence`, less the hidden; the kind of place only | Every signed-in player |
| Statistics | Counts of characters and of public Acts | Every signed-in player |
| Most online at once | Who is online's own count | Every signed-in player |
| Who posted | Public posts, as the veils show them | Every signed-in player |

- Nothing counts players, and no amount changes because two characters share one.
- The marks and the lists are refused to a visitor, and their time depends only on the caller's own reading.
- Two masks of one player may be online together for the five minutes after a swap, as they may be today in Who is online. That is a clue of play, which the rule leaves to play.
- No Realtime event is added or changed.

## 8. Layers, world and looks

Everything is the engine's. An instance supplies what it does already: its folder art, its boards and its personas. All five screens are board world, in the house style, and every one is made of pieces the board has (its ruled table, folders, legend, presence box and pager). The pictures the owner approved are in `docs/plans/2027-01-01-whats-happening-mock/`.

## 9. Agreed with #3111

Both designs record this.

- #3111 owns characters, profiles, the member list at `/members`, the buddy list and the index's buddies box. It does not change `here`, `presence_box` or `presence`.
- This design owns `index_page`'s shape, the statistics, unread, marks, the activity page, who posted, and where presence is recorded.
- On the index: Who is online, then buddies, then Statistics.
- A character hiding its online status is in no list or count taken from presence.
- A member is every public character but the stand-in, the adoption agency and the developer persona. `member_count()` is made by #3111's PR 2. If the statistics are built first, the function moves here and #3111 is told.
- Migrations: #3111 has 1020 to 1050 and this has 1060 to 1090.

## 10. Order

Seven PRs, each whole by itself, so there is no flag: no PR shows a player half of something, and a mark and its Undo land together. The statistics come last, since they wait on #3111. The plan has the order.

## 11. Open

Nothing. #302 (smilies) is not touched.
