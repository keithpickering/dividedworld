Record, written 2026-12-30.

# The Mods' answers cut off at their token cap, before and after

**At the old caps 21 of 72 answers were cut off and lost. At 2,300 tokens (`CHATTER_TOKENS`) none of 144 was.** Of the
filings, reports and patrols alone, 9 of 36 were cut off before and none of 72 after.

The same written cases were asked at both caps, for issue #2917. The three runs cost $0.17 together, under their $0.30
cap.

| Call | Old cap | Cut off before | Cut off after | Tokens billed after (least, median, most) | Of them thinking |
|---|---|---|---|---|---|
| Filing | 1,000 | 2 of 6 | 0 of 12 | 611, 1193, 1717 | 450, 862, 1303 |
| Filing, an old voice's move | 600 | 6 of 6 | 0 of 12 | 593, 923, 1441 | 305, 652, 1198 |
| Report | 1,000 | 6 of 9 | 0 of 18 | 655, 1024, 1302 | 549, 748, 1028 |
| Patrol | 1,500 | 1 of 21 | 0 of 42 | 217, 677, 1431 | 158, 612, 1073 |
| Apology | 600 | 0 of 6 | 0 of 12 | 134, 473, 538 | 0, 304, 365 |
| Adoption | 600 | 0 of 6 | 0 of 12 | 300, 418, 581 | 221, 330, 480 |
| Quiz question | 600 | 0 of 6 | 0 of 12 | 83, 141, 337 | 0, 0, 232 |
| Owed line | 400 | 5 of 6 | 0 of 12 | 119, 603, 853 | 0, 455, 759 |
| Roster | 400 | 1 of 6 | 0 of 12 | 89, 95, 327 | 0, 0, 238 |

The longest answer took 1,717 of the 2,300 tokens, so the new cap has a quarter to spare over anything seen here.

## The cause

**It is the model's thinking, and this time it was measured.** The provider's usage block counts the output tokens spent
thinking, which the game's adapter does not keep. In the 21 answers cut off, thinking took from 77% to all of the
tokens, and 8 of them were nothing but thinking. Apart from its thinking, a whole answer took 59 to 482 tokens, and
every call's old cap would have held its own. What the model thought is not shown, so why it thinks longer on some cases
than others is not known.

## The moves

| Filings, reports and patrols | Answers | Moves given | No move | Cut off |
|---|---|---|---|---|
| At the old caps | 36 | 11 | 16 | 9 |
| At 2,300, first run | 36 | 19 | 17 | 0 |
| At 2,300, second run | 36 | 18 | 18 | 0 |

- **More moves came through, and the two report cases that were always cut off are why, with one filing.** The bad-faith reporter was punished 6 times of 6, and the thread was moved 5 times of 6. The filing that was cut off twice of three made its move 6 times of 6.
- Patrols, which were seldom cut off, gave 11 moves in 21 answers before, and 9 and 10 after.
- One move was dropped in each of the first two runs, each a rule that did not say how serious breaking it is. The earlier record found the same.
- An old voice's move, asked alone, came 12 times of 12, where none had come before.

**This does not say how often a Mod acts on the real board.** The cases were written to draw a move.

## What an answer costs

Most of an answer's price is its prompt, so letting it finish costs little. These are the means of every answer, those
cut off among them.

| Call | Tokens before | Tokens after | Dollars before | Dollars after |
|---|---|---|---|---|
| Filing | 878 | 1,177 | 0.00105 | 0.00120 |
| Filing, an old voice's move | 600 | 994 | 0.00089 | 0.00109 |
| Report | 947 | 1,002 | 0.00109 | 0.00112 |
| Patrol | 861 | 773 | 0.00103 | 0.00099 |
| Apology | 461 | 438 | 0.00052 | 0.00051 |
| Adoption | 384 | 428 | 0.00032 | 0.00035 |
| Quiz question | 203 | 161 | 0.00031 | 0.00029 |
| Owed line | 352 | 506 | 0.00050 | 0.00058 |
| Roster | 153 | 136 | 0.00040 | 0.00039 |
| All | 622 | 671 | 0.00077 | 0.00079 |

The patrol, the apology, the quiz question and the roster came out cheaper by chance: they were seldom or never cut off,
so the cap changed little for them.

## The Roster Report's length

The prompt asks for at most 280 characters, and nothing else holds the length (the owner's answer on #1928). At 2,300
tokens the 12 were 221 to 331 characters, and 2 were over 280. At the old cap the 5 that came whole were 240 to 281.

## The time an answer takes

The longest took 9 seconds. A player waiting on a report has 45.

## What it does not show

- **It is a small sample:** two written cases of each call but the report (three) and the patrol (seven), asked three times before and six times after. Every character is invented.
- **The meeting's successor asked alone was not asked again, and keeps its cap of 1,000.** In the staff meeting trial it took 225 tokens at most on the Boss's models and 353 at most on the light one.
- No prompt here had memory, notes or a career in it, as a Mod's on the board may. The prompts there are longer, and so may the thinking be.

The cases were committed before the first call. Every answer is in `answers.md`, beside this file.
`npm run caps -- --run <name>` asks them again, and `npm run caps -- --was --run <name>` at the old caps.
