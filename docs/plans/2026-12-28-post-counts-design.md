Record, written 2026-12-28.

# The staff's post counts stay quick all season (design)

Out of #2704 (`site_activity`, `digest_boards`) and F2 of #491 (`handoff_facts`). The owner approved starting it on
2026-12-28 and answered its two questions the same day, both through the coordinating session. The plan is
`docs/plans/2026-12-28-post-counts-plan.md`.

## 1. What is wrong

Three reads count posts for the staff AI and the admins' queue. Each reads a post through `acts_public`, which works out
everything a reader would see of it (its author, its newest edit, its quotes), and then uses only that it exists.

| Read | Counts | Who asks |
| --- | --- | --- |
| `site_activity` | public posts in the meeting's window, and the median whole day since the season began | each daily meeting |
| `digest_boards` | posts on each board over `digestBoardDays` (21) days | each daily meeting |
| `handoff_facts` | posts on each board over a season | a meeting in the farewell window, a new Boss's meetings and appeals for `inheritanceGraceDays`, each load of the admins' queue for each open handover to-do, and once at each handover |

Both issues hold on main at 1fa40996.

## 2. What the counts need

- **Every post has a character.** The constraint `acts_character_null` lets only other kinds go without one. A veiled
  post is shown under the stand-in, so it is counted too. So the two board counts are every post, on the board its thread is on now.
  (One edge differs: with no stand-in seeded, today's board counts drop a veiled post, and the new ones count it. Every seeded instance has the stand-in.)
- **A hidden post is counted by the two board counts and left out of `site_activity`.** That is so today and stays so, by
  the owner's answer.
- `acts_posts_by_time` already holds each post's time and thread. Nothing else is needed but the hidden ones, and those are
  found from the admins' decisions, which are few.

## 3. Decisions

- **D1. Recount from the index each time.** Nothing new is stored, so nothing can go out of step when a post is hidden,
  shown, edited or moved, and export, import and the Acts are as they were. No index is added, so the cold-read budget (#2784) is not touched.
  - *Rejected for now:* **a kept count for each board and day.** A season would be about 2,600 rows however many people
    post. In exchange, a hide, an unhide, an edit of a hidden post and every move of a thread must each correct old
    counts, beside players' writes, with a nightly check for what a trigger missed. It can come later behind the same functions, with no caller changed.
  - *Rejected:* **compare with the last few weeks and not the season.** It bounds the read, but changes what the staff call a normal day.
- **D2. The outgoing Boss's facts are the copy saved at the handover** (`handover_facts`, 0448), in the admins' queue and
  in what the new Boss is handed. They say how the season stood when the seat changed: a board renamed, merged or closed, or a move ended,
  after the handover does not change them. `arc_plot` reads that copy already.
  - **No saved copy:** the facts are worked out on the spot, as today. That is so where the seat had no outgoing Boss.
  - **A saved copy older than a fact the queue shows:** the saved facts stay, and only the missing ones are worked out on
    the spot. Without this, a missing list would read as an empty one, "no boards were made", which could be false.
    No saved copy lacks a fact today: `handoff_facts` has had the same seven since 0337.
  - **Copies 0448 made for handovers before it** say how things stood when 0448 was applied, not at the handover. They are left as they are.
- **D3. The season still open is worked out each time** (`handoffFacts` in the farewell window): it has no saved copy, and is quick after D1.

## 4. What it costs

A prototype of both, on Postgres 16 on localhost, warm, true statistics, `jit` off, no parallel workers. *Busy*: 740 posts a day,
88 days into a season, 131,720 posts, 12,000 threads, 30 boards. *Ten times*: 7,400 a day, 873,200 posts, 60,000 threads. One post in 200 has been hidden. Pages are 8 kB.

| Read | Busy, today | Busy, after | Ten times, today | Ten times, after |
| --- | --- | --- | --- | --- |
| `site_activity` | 982,000 pages, 2.0 s | 4,400, 0.02 s | 10,444,000, 27 s | 45,900, 0.16 s |
| `digest_boards` | 49,000, 0.3 s | 800, 0.01 s | 631,000, 3.3 s | 2,200, 0.03 s |
| `handoff_facts` | 202,000, 1.4 s | 2,200, 0.02 s | 2,657,000, 14 s | 5,800, 0.1 s |

The answers were the same as today's functions' on both. The whole SQL suite passed with the prototype applied but for two
files: `0050-digest.sql`, which lists the functions the digest's role may call (Task 1 adds one), and
`e2e/0028-cold-read-budget.ts`, which refuses Postgres 16. So the cold-read budget was **not** checked, and CI's Postgres 17 is where it is read.

**It still grows through a season**, by about one page of index for each 200 posts and a few pages for each hidden post, and starts again with the next.
Index pages newer than the last vacuum cost a look at the post's own page too, about one for every 24 posts.

**The limit.** On a server just started, `site_activity` at ten times busy read 9,532 pages from disk. At the 1.2 ms a page of
#1197's live disk that is about 11 s, past the 8 s statement limit. This is an estimate: no deployed database was read. About two thirds of it is finding the
hidden posts, so an instance that hides fewer has more room. A read of the busy forum is about a tenth of it.

**Ways to lower that cold cost, storing nothing.** None is taken.
- *Skip the days already past.* They cannot be known without being read or stored.
- *A quicker look-up of hidden posts.* A decision does not hold its post's time, and an index on `acts` that gave it is what #2784 has no room for.
- *Ask for the season in stretches*, a statement each, so each has its own 8 s. It works, but the median would move into the
  meeting's code, and one read would become several that must agree. It is the first thing to try if an instance nears the limit, before kept counts.

## 5. The masks

Nothing new reaches a player. The counts are of public posts, by day and by board, and the same whoever wrote them. No
owner, class, reaction or account is read. The two new helpers are granted to `service_role`, and one also to the digest's role, and to no player.

## 6. Layers, ways out and flags

All of it is engine. No setting, screen or copy changes. No state is added that a player, a character or a post can be in. There is no flag, since neither PR
puts anything new in a player's reach.
