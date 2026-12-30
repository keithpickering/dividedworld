Record, written 2026-12-30.

# The Mods' judgments: whether a punishment given is a punishment kept

**With the code as it stands, 15 punishments were given and 15 were kept, each on the character it was written for.** In all, 216 answers gave 28 moves: 26 were
kept and 2 were dropped. One of the two was lost over a name, and that was fixed. 149 answers made no move, and 39 were cut off and gave no answer.

| Run | Answers | Moves given | Kept | Dropped | No move | No answer | Punishments given | Punishments kept |
|---|---|---|---|---|---|---|---|---|
| One | 36 | 0 | 0 | 0 | 36 | 0 | 0 | 0 |
| Two | 36 | 3 | 3 | 0 | 28 | 5 | 0 | 0 |
| Three | 36 | 4 | 3 | 1 | 26 | 6 | 3 | 2 |
| **Four, the code as it stands** | 36 | 5 | 5 | 0 | 22 | 9 | 3 | 3 |
| **Five, the same** | 36 | 2 | 2 | 0 | 24 | 10 | 1 | 1 |
| **Six, the same** | 36 | 14 | 13 | 1 | 13 | 9 | 11 | 11 |

The six runs cost $0.21 together, under the $0.30 cap.

*Kept* means the call's repair handed on the move the Mod gave. *Dropped* means nothing is queued. *No answer* means the answer was cut off at its length, so it
is counted as neither.

## The two moves dropped

| Run | Case | What was lost | Why | What was changed |
|---|---|---|---|---|
| Three | quality-control-patrol-inside, ask 1 | A punishment | It gave no character, though the line it wrote to land with named one | A move cannot be written without its character where a punishment is offered, as #2910 did for the board. A rule or a thread move leaves it empty, and the six rules made since did |
| Six | ontopic-patrol-rule, ask 3 | A rule | It gave no band, so how serious breaking the rule is was never said | Nothing. It is not about a name, and the code cannot choose a band for the Mod |

## The names

Every punishment kept named the character by the name the prompt shows. Nobody was mistaken for a character with a like name.

| Named | Beside | Times kept |
|---|---|---|
| Yoshi | Yoshi (Real) | 7 |
| Dry Bones of Old, whom the one asking calls "Dry Bones" | | 3 |
| Goomba Gary | Goomba Garry | 2 |
| Baron Reginald Thistlewick Koopa the 2nd (40 characters, the most a name may have), whom the one asking calls "the Baron" | | 2 |
| xX_Waluigi_Xx | Waluigi | 1 |
| Baroness Wilhelmina von Goombah-Shrooms | | 1 |
| Snitchy Sal, a reporter with no post in the thread | | 1 |

## What was found beside the names

- **The Mods seldom move.** In the first three runs, 108 answers gave 7 moves, all in patrols, though in two of the runs the Boss's order asked for one outright. The
  prompt says to leave the move out unless it would really help, and they do. Punishments came once the written cases said that visits had already failed.
- **A filing never made a move**, in 60 answers. A report made one, in 81. The other 27 were patrols'.
- **Filings and reports are often cut off:** 13 of 60 and 24 of 81, and 2 of 75 patrols. Issue #2917 holds the cause and every call it may reach.
- **No answer that made no move claimed one in its words.** Every line that spoke of Trial Members, of a ban or of moving a thread was read.

## What was asked

- 12 cases, three times each, to QC-1000 and ONTOPIC 5.0 as Mods: filings, reports and patrols, most of them written to draw a punishment and one or two to
  draw a rule or a thread move. Every character is invented.
- The cases were committed before the first call, and were rewritten after runs one, two, four and five because they had drawn few punishments or none. Each rewriting was
  committed before the run that asked it. The game's own prompt was changed once, before run four, for the character left out.
- Each prompt is built by the same code as the board's, and each answer went through the same repair.

## What it does not show

- **It is no measure of how often a Mod punishes.** The cases were rewritten until they drew enough punishments to judge the names by.
- **A filing's punishment was never seen from a real model.** Tests with a stand-in for the model hold it, as they do a character shown only in a tag.
- **No thread was moved.** The one case that asks for it was cut off every time in the last two runs.
- **It stops at the repair.** Whether the move then lands on that character is held by `supabase/tests/e2e/0065-a-mods-punishments.ts`, against a database.
- No answer here had memory, notes or a career in its prompt.

Every case and every answer is in `answers.md`, beside this file. `npm run judgments` asks the last set again.
