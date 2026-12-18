Record, written 2026-12-17.

# The pool never replies on The System's board; it spins out: design

## 1. The ask

The owner, 2026-12-17, with a screenshot of FanGaME's post #14 in "Season 2: Staff Meetings": "Interesting quirk from
a persona, he is replying to a character - but in a post in the staff meetings thread within staff announcements. May
need more control over which threads which responses are written into?"

## 2. What happened

- Post #13 is ONTOPIC's minutes of the Dec 15 meeting. They name FanGaME, Johnny and Spritey ("Johnny is owed a kind
  line", "Spritey's questions are owed an answer").
- The pool's `named` trigger made FanGaME a candidate in the thread where the name appeared
  (`engine/system/pool.ts`, `candidates`), quoting the minutes. FanGaME replied there, thanked the Boss, and gave Johnny
  his kind line in a thread Johnny cannot post in and may never read.
- The thread is on The System's own board (`boards.is_system`, `0013_system_board.sql`), where players post nowhere.
  7 of its 16 posts were pool posts: QC-1000 on Dec 3, 4, 5 and 16 (`named`), FanGaME on Dec 16 (`named`), ONTOPIC on
  Dec 6 (`quoted`) and Dec 17 (`oldFlame`, the thread being among the day's hottest). The minutes thread
  (`docs/plans/2026-11-24-staff-board-threads-design.md`, section 8) was meant as one post a day, a record.

The same path is open to every trigger whose thread can be on that board: `named`, `quoted`, `legacy` (a move's own
thread), `successorStumbles` (a reversal), `seasonTurn` (the arrival post), and the hot triggers (`homeTurf`,
`oldFlame`, `hotOnBeat`), whose hot threads may include System threads.

## 3. What was decided

**A pool post never lands in a thread on The System's board. A candidate whose thread is there may only spin a new
thread off the post that set it off, onto the players' board, as the day's thread start. Where it cannot, it is
dropped, and the persona falls back to its next candidate or posts nothing.**

- **Spin it out.** The persona's reaction is kept and lands where players can answer: a new thread on a players'
  board, the quoted post (the minutes, say) shown in its ORIGIN box. The owner chose this over dropping such
  candidates outright (simplest, but the reaction is lost) and over turning a name in the minutes into a thread-less
  start (it loses the anchor to the post).
- **On the players' board.** The spin names no board, so `write_staff_spin` places it where `spin_board` puts any spin
  off a System post: `players_board()` (`0444_spin_board.sql`). That is where a player's own spin of the same post
  would land, and every player sees it. The owner chose this over the persona's beat (which may have nothing to do with
  the subject) and over the board where the named character last posted (new reads, and no answer when there is none).
- **Only as the day's start, or not at all.** A spin is a thread start, so it takes the week's thread budget
  (`threadsLeft`) and needs a voice that can give a title (`chat`). A must-spin candidate that is not the day's start
  pick, or that can never start (old voice, no thread left this week, no Act to spin off), is dropped. The persona's
  next-best candidate stands in. The owner chose this over spinning outside the budget, which a busy week could turn
  into many threads.
- **A guard where the post is written.** The pick is kept for the persona's session and written later
  (`keepThePicks`, then `onePick`). Where the written path finds a pick whose thread is on The System's board and the
  post would not be a spin (a voice changed since, a pick kept before this release), it skips with its reason and
  writes nothing.

The minutes themselves are unchanged. The Boss may still name personas and players in them, and its talking points
remain how it tells a persona what it wants (`staff_points`).

## 4. How it works

- **Which threads.** A new read, `system_threads(ids uuid[]) returns uuid[]`, answers which of the given threads are
  on The System's board. The pool asks it once a run, with the distinct threads of the day's signals, a set bounded by
  the signals themselves (each list is capped where `pool_signals` builds it). `onePick` asks it for its one thread.
  `pool_signals` is not reshaped.
- **`candidates`** takes the set in its context (`systemThreads`, absent meaning none). A candidate whose thread is in
  it is marked `mustSpin`. It is dropped where its persona's voice is not `chat` or it has no Act.
- **`pick`** is unchanged when no candidate must spin. With `threadsLeft` at 0, must-spin candidates are removed first.
  Otherwise the picks are made as today. A must-spin pick anywhere but first is removed and the picks are made again,
  until none sits past first. Each candidate's tie-breaker is drawn once, as today, so the day's seed still picks the
  same.
- **Where a pick posts** becomes one pure function, `placePick` in `engine/system/pool.ts`: spin, start, reply or skip,
  with the skip's reason. `onePick` calls it in place of its inline `wantsStart`, `mayStart`, `spins` and `board`.

## 5. The rules

- **No player is ever stuck.** No new state. A dropped candidate is a post that is not written.
- **The masks.** A thread's board is public. Nothing new reads who owns a character, a class or who reacted.
- **The System acts; it never destroys what a player wrote.** Nothing is removed. The minutes and the posts already in
  the thread stay.
- **The fiction may lie; the log never does.** A skip is recorded on the run's record in plain words, as every skip is.
- **The layers.** Engine only: `engine/system/pool.ts`, `supabase/functions/chatter/core.ts` and one migration. Which
  board is The System's is the engine's `is_system`; no instance is named.
- **Weigh a design at the scale of a busy instance.** One extra read a run over the signals' threads (a primary-key
  probe each), and one a written pick. `pick`'s re-run is bounded by the number of must-spin candidates, each removed
  once.
- **Release order.** One release: the migration lands before the function deploys, and the old function never calls
  the new read.

## 6. Open

- The pool posts already in the Staff Meetings thread stay as they are. Nothing here touches them.
- Whether the minutes should stop naming players (so the Boss's asks of a persona go only through talking points) is
  a prompt question for a later session, if the spin-outs read badly.
