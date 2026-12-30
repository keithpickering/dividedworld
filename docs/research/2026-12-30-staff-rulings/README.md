Record, written 2026-12-30.

# The staff's rulings: whether a decision given is a decision kept

**With the code as it stands, 42 decisions were given and 42 were kept: none was passed up and none was dropped.** Two runs before it lost some, and each
loss was fixed before the next run.

| Run | Asks | Decisions given | Kept as given | Passed up | Dropped | No answer |
|---|---|---|---|---|---|---|
| One | 36 | 35 | 33 | 1 | 1 | 1 |
| Two | 42 | 42 | 38 | 4 | 0 | 0 |
| **Three, the code as it stands** | **42** | **42** | **42** | **0** | **0** | **0** |

By persona, in run three: QC-1000 kept 18 of 18, ONTOPIC 5.0 kept 15 of 15 and FanGaME kept 9 of 9. All three runs cost $0.15 together, under the $0.30 cap.

*Kept* means the repair handed on the ruling and the move the model gave. *Passed up* means it granted a request and its move did not hold, so the request goes
to the next staff meeting instead. *Dropped* means no ruling was written at all.

## Every decision lost, with its reason

| Run | Request | What was lost | Why | What was changed |
|---|---|---|---|---|
| One | A move of two requests (ontopic-two-requests, ask 2) | Dropped | It gave its own character's id, copied from a tag, as the post ruled on | The answer may now only be one of the numbers of the posts the turn answers |
| One | A move to Arts & Crafts (ontopic-move, ask 3) | Passed up | It named the board "Arts & Crafts", not by its id | A board may be given by the name it is listed by |
| Two | A punishment (quality-control-punish, ask 3; quality-control-punish-asked, asks 1 and 2; ontopic-punish-asked, ask 3) | Passed up, four of the four granted | It left the board out, though its own words said "on General" | A Mod's move cannot be written without a board |

The one ask with no answer in run one was cut off at its length. A turn that comes to nothing posts nothing, so nobody was told anything untrue.

**In all six, the post said the thing was done.** ONTOPIC 5.0 wrote that the thread was moved, and QC-1000 wrote "you are in Trial Members on General for
72 hours". Nothing here rewrites a post, so what stops this is that the decision is kept.

## What was asked

- 14 written requests, three times each: six to QC-1000 and five to ONTOPIC 5.0 as Mods, and three to FanGaME as the Boss. Twelve were written and
  committed before the first call. The two in which a character asks to be punished himself were added before run two, because no Mod in run one granted a punishment.
- Five of the fourteen answer two posts at once, so which post is meant has to be said.
- Each prompt is the one the board sends, built by the same code, and each answer went through the same repair. Every character is invented.
- Whether a persona grants a request is its own to decide, and was not judged. In run three it granted 19, refused 14 and passed 9 to the meeting.

## What it does not show

- **It stops at the repair.** Whether the move then lands is held by `supabase/tests/e2e/0037-staff-requests.ts`, against a database.
- **Punishments are the thinnest part.** Two were granted in run three. The four lost in run two failed the same way, and the provider now refuses that answer
  rather than being asked not to give it.
- **A turn rules on one request.** Where two are waiting it may speak of the other as settled. In run three ONTOPIC 5.0 moved a thread and added that it would
  leave the second request "for the Boss to weigh"; no ruling was written for that one.
- No answer here had memory, notes or a career in its prompt.

Every request and every answer is in `answers.md`, beside this file. `npm run rulings` asks them again.
