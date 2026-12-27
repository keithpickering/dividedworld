Record, written 2026-12-27.

# My log stays fast however large the instance grows (design)

A design session with the owner, who asked for it on 2026-12-27, out of #2464, #673 and the `log_page` item of #1420. The
plan is `docs/plans/2026-12-27-log-page-reads-plan.md`.

## 1. What is wrong

`log_page` is the slowest page the live instance serves: 305 calls since 2026-11-03, a mean of 2,194 ms, a most of
7,985 ms, 11,731 pages of memory a call (the owner's `pg_stat_statements`, old and new definitions mixed). A signed-in
call is cancelled at 8 seconds and is not counted.

It asks about 26 sources for up to 200 rows each, reads everything those rows name, and sends it all. Four faults
follow from that shape.

- **Some sources read the whole instance, or a player's whole history.** The ballots step reads every Act (#2464), and so
  does the poll closes step. The plays on a player's posts, the effects saved on them, the cards ended on them and the
  words written on them are found by walking every post the player ever wrote.
- **Most of what is read is thrown away.** The browser cuts the page where the first full source ends. On the test
  instances below it kept 508 rows of 1,629, and 826 of 2,674.
- **Every source is planned on every new connection**, whether or not the page has a line of it.
- **Older pages are another read.** "Show older lines" asks 22 views and up to 4 more reads. It never asks for ballots,
  poll closes, moved threads, trades or the class a card named, so those lines are missing from every older page; and
  joining the pages drops the draws, the washes and the scored-as rows that were already on screen.

Measured on Postgres 16 on one machine, on two made-up instances: *small* (100 accounts, 14,000 posts, about 25,000 Acts)
and *busy* (2,000 accounts, 220,000 posts, about 399,000 Acts). Each figure is `log_page` with the ballots and poll
closes steps already mended, since without that the page does not finish.

| Player | Small, new connection / warm | Busy, new connection / warm |
| --- | --- | --- |
| The heaviest | 797 / 620 ms | 1,207 ms / not measured |
| A typical one | 188 / 43 ms | 513 / 337 ms |
| A newcomer | 166 / 24 ms | 397 / 257 ms |

A newcomer with 17 lines pays 257 ms on the busy instance: that is the instance's size, not theirs.

## 2. What stands alone

The ballots and poll closes steps are a small fix of their own, sent to the coordinating session on 2026-12-27: pick the
200 rows first, then look up each one's poll and post. The ballots step went from 20.7 seconds to 28 ms for the heaviest
player on the busy instance. The coordinating session reports that the owner approved it the same day, and another
session builds it. The plan is written as if it had landed.

## 3. Decisions

- **D1. A page is the newest 200 lines, of any kind.** The owner's choice. The page stays the same size however many kinds
  of line the game adds. *Rejected:* today's rule, up to 200 of each kind cut at the first full one, whose page grows with
  every kind added. *A line* here is one row of a source; a settlement is one line whatever it holds.
- **D2. Older pages are the same read.** The owner: "fix it here". Every kind of line comes on every page, and nothing on
  screen goes when more arrives. One read replaces more than 20 for each press.
- **D3. A quiet character's tab fills itself in.** The log opens on the character being played, and the 200 are shared by
  all of a player's characters, so a quiet one's tab could open nearly empty. The owner: where the tab holds fewer than 20
  of that character's own lines, the page reads older ones by itself, at most 5 reads, and then the button is there as it
  is now. *Rejected:* each tab its own newest 200, which needs every kind of line filed by character and a read on every
  switch. *Rejected:* leaving it to the button.
- **D4. The names first, then the details.** The server finds which lines are the newest 200 by reading only each source's
  key and time, each through an index and none past 201. It then reads the details of those lines alone, and only the
  steps whose lines are on the page.
- **D5. A small kept list for what others did.** The owner agreed it. Where a line's character and its time are in
  different tables, no index can find the newest, so a table, `landed`, keeps one row for each: what happened, to which
  character, when. Section 4.
- **D6. The views stay the one definition of a line.** The details are read through the same `my_*` views as today, asked
  for by name. The views that walked a player's posts are written again over `landed`, with the same columns and the same
  rows. So the rule for whose line it is, and its words, stay written once.
- **D7. The name `log_page` stays.** The new read is `log_page(in_before, in_most)`, beside today's
  `log_page(in_before)`. A page open in a browser across the release goes on calling the old one, which goes a release
  later. *Rejected:* changing today's in place, which would end the log at 200 lines with no "Show older lines" in every
  tab still open.
- **D8. The summary always finds the newest settlement.** "While you were away" reads the newest settlement from the page.
  After a day of more than 200 lines the page would not hold it, and the summary would say nothing had settled. The
  answer says when the player's newest settlement was, and the summary reads from there when the page stops short of it.

### A kept list against a kept log

Three shapes were weighed.

- **Indexes and reshaped sources alone.** Nothing new to keep. Five new indexes serve every source whose character and time are
  in one table. The others stay a walk over a player's history: on the busy instance the plays source alone took 286 ms,
  and 269 ms for a newcomer. That grows for as long as the game runs.
- **A kept table of every log line.** One index range for a page. But each of about 30 kinds of line would need its
  trigger, its backfill and its check, and every kind added later would too. The names step it would replace takes 0.4 to
  14 ms once warm. And a table that held a line's words would freeze them, where the log says what is true now: a verdict that has come
  since, a card renamed.
- **Pointers for the ones that need them (chosen).** 14 kinds of row, no words.

## 4. `landed`

One row says that something landed: `what` it was, the `ref` that names it, the `character` it is about, `at` when, `held_at`
the moment that decides whose line it is, and, where another character did it, `by` and `by_at`.

**It holds no account.** A character can pass from one player to another, and a line belongs to whoever held it at the
moment. That is asked at the read, of the caller's own stretches, as the views ask it now. So a transfer changes no row,
and the table does not say who owns anyone.

**Append-only.** `landed` is not an Act and changes none. Every row can be made again from the Acts and the rows beside
them, by one function that defines it. A save moves its row when the effect is saved again, as the save itself does.

**The log never lies.** A row says only where to look. What the line says is read from the Acts when the page is asked
for. The fault a kept list adds is a row missing or left over, which would be a line missing or a line that finds nothing.
`landed_drift()` names every such row. The SQL suite runs it after every file, an import refuses an instance that drifts,
and an admin can ask a deployed one.

**An export** carries `landed` as it carries every table, and the import holds it to the Acts, as `play_post` is.

**Its cost.** On the busy instance five of the kinds made 141,843 rows, 38 MB beside 330 MB of Acts. A card played on
somebody writes one more row; a save writes one again; any other Act runs no trigger.

## 5. The page's edge

The names are merged and put newest first. If there are 200 or fewer, that is the last page. Otherwise the 201st line's time
is the edge: the page is every line newer than it, and the cursor is the edge itself. The next page starts at or before
the cursor, so a line is never skipped and never shown twice, and lines of one instant, which the log folds together, are
never split.

Where the newest 201 are all of one instant there is nothing newer than the edge. The page is then the whole of that instant,
however many lines, and the cursor is the microsecond before it. The server does this, so the browser no longer reads a
page twice.

## 6. What a player sees

- My log opens with the newest 200 lines and "Show older lines" where there are more.
- Older pages hold every kind of line.
- A quiet character's tab goes on reading until it holds 20 of that character's own lines, for at most 5 reads. The
  button shows it is busy meanwhile. If a read fails, it stops and says so, as a press does today.
- "Open my log" from the summary reads on in the same way until the settlement it names is on the page.
- "Nothing has settled for you yet" is said only where nothing has. Today a page with no settlement on it says so.
- No line's words change, and no new words are written.

**Not changed.** A Gimmick's "ended" line is made from the row of its play and shows once that row is read, so it can still
join the lines above it when an older page arrives. A pack, an appeal or a present whose other half is on an older page
is said in the plainer words the log already has.

## 7. Figures

The names step, the details through the views and the new shape, in a trial of the whole read on the same two instances.
The trial left out the details of a few rare kinds.

| Player | Small, new connection / warm | Busy, new connection / warm |
| --- | --- | --- |
| The heaviest | 111 / 61 ms | 107 / 63 ms |
| A typical one | 51 / 18 ms | 74 / 37 ms |
| A newcomer | 35 / 6 ms | 34 / 3 ms |

These are with the tables in memory. The first read of the busy instance after a rest, with another instance being read
beside it, took 1.75 seconds from disk. A page of the heaviest player's log went from 3.5 MB to 0.37 MB on the small instance.
The owner was told 0.05 seconds for the busiest player, from an earlier trial that read less; 0.11 on a new connection and
0.06 after is the better figure. A live server smaller than the test machine will be slower than all of these.

## 8. The rules

**A response never proves a private fact.** Every row the read returns is the caller's own, as today, and by the same rule. The two functions that read what no
client may (`log_keys`, `log_reached`) take no account: the first answers for the caller alone, and the second follows
public pointers of public Acts. `landed` is granted to nobody. It holds a character that played under a veil, as the Acts do, so
it is never read out: the views show such a play through `acts_public`, as now. The time a page takes follows the caller's
own history. The people a page names come with less than before: a name, not a face, which the log never drew.

**No player is ever stuck.** No state is added. A page that fails has the button to ask again.

**The layers.** All of it is the engine's. No instance's content is named, and no interface is added.

**A half-built feature is dark.** No flag. The kept list and the new read reach no player until the third PR, which grants the
read and moves the screens to it at once. The views written again in the second PR answer the same rows, so that PR stands
complete on its own.

## 9. Open

- Trades, letters to the Pound and Pound rows are read by account and were empty in the test instances. The first is indexed; the
  others are few for each player. The build measures them.
- The admin's hides on the log (`my_conduct_log`), the estimate and the Acts that cut a Gimmick are reads of their own beside this
  one, and are not taken up here.
- `boot` and `alerts` read about 4,000 pages a call each. They are other designs.
