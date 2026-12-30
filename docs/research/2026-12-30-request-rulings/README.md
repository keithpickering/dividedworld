Record, written 2026-12-30.

# A Boss's rulings on requests: whether a grant given is a grant kept

**In two staff meetings with five requests each, the Boss granted 8 and all 8 were kept: none was turned into a refusal. Four of the eight were thread moves.**
It refused the other two itself, and those were the two written to be worth refusing.

| Meeting | Requests | Grants given | Kept | Turned into refusals | Refused by the Boss |
|---|---|---|---|---|---|
| ONTOPIC 5.0 in the chair | 5 | 4 | 4 | 0 | 1 |
| CoolGuy in the chair | 5 | 4 | 4 | 0 | 1 |
| **Both** | **10** | **8** | **8** | **0** | **2** |

By kind: four thread moves, two renames, one new board and one merge, each kept.

*Kept* means the meeting would hand the database the grant and the move the Boss gave. *Turned into a refusal* means the Boss said yes, its move did not hold, and the
stock refusal would have been posted beneath the request (issue #2919). No grant was lost, so there is no reason to list and nothing was changed because of the run.

## What was asked

- Three meetings were written and committed before the first call, and **two were asked, once each**. The third, with QC-1000 in the chair, was not: every
  call is held at its dearest ($0.17) before it is sent, and a third did not fit under the $0.30 cap.
- The two asks cost $0.2504, about $0.125 each. The estimate beforehand was $0.11.
- Each meeting was held by the board's own code, and the call paid for is the one it builds for the part that rules on requests. Its other parts were answered with nothing,
  its digest was cut to the boards, the threads, the standout posts and the requests, and it was held without the vending machine.
- Every character is invented. Whether the Boss grants a request is its own to decide, and was not judged.

## What the answers show

- The thread was left blank in all four thread moves, as the prompt now asks. The code fills in the thread the request was made in.
- Every board was given by its id. So these answers never used the new reading of a board by its listed name, nor of a thread by its title or its request's number; the tests hold those.
- Asked to move another player's thread, CoolGuy refused and said to ask in that thread, which is what the prompt says to do.

## What it does not show

- **Two asks are too few for a rate.** Eight kept out of eight does not rule out a loss of one grant in four or five.
- **It does not show how often the old prompt lost a grant.** That prompt was not asked. The old code refused every thread move that did not give the thread's id. A request was shown without it, and the list of ids holds only the day's busiest threads; the tests show the refusal.
- **It stops where the meeting hands over to the database.** `supabase/tests/e2e/0037-staff-requests.ts` holds the rest: the move queued, the thread on its new board and the words beneath the request.
- **The digest was cut short.** On a board with more to read, the ask is longer and may be read less well.
- **The first Boss, FanGaME, was not asked, and only tests hold what follows.** It holds back thread moves, new boards and merges until its story reaches them. Since this trial, a meeting no longer offers a Boss a kind it holds back,
  and tells it to refuse such a request in its own words. No model has been asked with those words: what was left under the cap ($0.05) does not pay for another meeting.
- **The schema has changed since.** The kind of a move was any text, and is now one of the kinds on offer. All eight grants named one of those.

Every answer is in `answers.md`, with each id written as the board it stands for. `npm run requests` runs it again.
