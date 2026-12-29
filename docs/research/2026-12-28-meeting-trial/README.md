Record, written 2026-12-28.

# The staff meeting trial: what it found

Task 8 of `docs/plans/2026-12-28-staff-meeting-plan.md`, tracked as #2779. It answers the question in
`docs/plans/2026-12-28-staff-meeting-design.md`, section 6: does the strong model's price buy better meetings?

**The design's rule chooses `haiku-talk-sonnet`**: the staff talk on Haiku, then the Boss decides on Sonnet. It qualified with nothing to
spare: 2 wins, 2 ties and 4 losses against Opus, where the rule asks for 4 wins or ties in 8. No other setup qualified, so no tie-break was used.

**The owner did not adopt it. Opus stays as the Boss for now**, and Opus deciding after a talk on Haiku, a mix the trial never ran, is checked next.

## What was run

- 160 meetings, all held and none lost, on 2026-12-28 and 29. They cost $34.47 in all, under the $40 cap.
- Eight saved situations, six setups, three repeats (144). Sixteen more, so that no meeting is shown in two pairs. Every count below is over the
  144, 24 a setup.
- The owner judged 32 pairs without knowing which side was which, each a cheaper setup against `opus`.

| Setup | Who talks | Who decides | Prompts |
|---|---|---|---|
| `opus-old` | nobody | Opus | old |
| `opus` (what the others were judged against) | nobody | Opus | new |
| `sonnet` | nobody | Sonnet | new |
| `haiku-talk-old` | Haiku | Haiku | old |
| `haiku-talk` | Haiku | Haiku | new |
| `haiku-talk-sonnet` | Haiku | Sonnet | new |

## The picks

| Setup | Wins | Ties | Losses | Replaces Opus |
|---|---|---|---|---|
| `sonnet` | 2 | 0 | 6 | no |
| `haiku-talk-old` | 0 | 2 | 6 | no |
| `haiku-talk` | 2 | 0 | 6 | no |
| `haiku-talk-sonnet` | 2 | 2 | 4 | yes, just |

Over all 32, Opus was preferred 22 times, a cheaper setup 6 times, and 4 were ties.

| Situation | `sonnet` | `haiku-talk-old` | `haiku-talk` | `haiku-talk-sonnet` |
|---|---|---|---|---|
| `silent-board` | loss | loss | loss | loss |
| `curtained-post` | loss | loss | loss | win |
| `belt-and-merge` | loss | loss | loss | loss |
| `fangames-last-days` | loss | loss | loss | win |
| `busy-day` | loss | loss | loss | loss |
| `new-boss` | loss | tie | win | tie |
| `real-heat` | win | tie | loss | tie |
| `request-pile` | win | loss | win | loss |

The line of picks, as the owner gave it:

```text
pcjs9=left j5v9n=right ff6w4=right nhhq8=right hbrxw=right zm65f=right gg4pt=right z6px5=right xw8pq=right s3mc2=left dxpnj=right dtrnn=left k5csw=tie g33qb=right b7wh8=tie dwhz5=left hbpzx=right wqjc9=right m9dw2=left r4v7q=right bb8n9=left dkb8k=left ht7hq=left q34qc=right htt4b=left sfcph=right m2b37=tie cg77n=right ghrkn=right wvgpc=tie b5xsc=left vmmxf=right
```

**The side.** The owner picked the right side 18 times, the left 10, and called 4 ties. Every setup sat on each side equally often: `opus` 16 and
16, and each of the others 4 and 4. So a leaning to the right cannot have favored one setup overall. There may have been one: a cheaper setup won 5
of its 16 pairs on the right and 1 of its 16 on the left. `haiku-talk-sonnet` had the same result on both sides, 1 win, 1 tie and 2 losses on each.
Both wins of `sonnet`, and both of `haiku-talk`, came on the right.

## What each cost and how long it took

| Setup | Dollars a meeting | Least and most | Seconds a meeting, mean | Longest | Past 130 seconds |
|---|---|---|---|---|---|
| `opus-old` | 0.395 | 0.273 to 0.564 | 39 | 69 | 0 of 24 |
| `opus` | 0.404 | 0.281 to 0.563 | 42 | 68 | 0 of 24 |
| `sonnet` | 0.202 | 0.137 to 0.292 | 36 | 59 | 0 of 24 |
| `haiku-talk-old` | 0.015 | 0.010 to 0.020 | 41 | 55 | 0 of 24 |
| `haiku-talk` | 0.016 | 0.011 to 0.022 | 37 | 53 | 0 of 24 |
| `haiku-talk-sonnet` | 0.229 | 0.168 to 0.307 | 51 | 85 | 0 of 24 |

- `haiku-talk-sonnet` costs 43% less a meeting than `opus`, and 13% more than `sonnet`.
- 130 seconds is the game's own limit, and each time here is the talk and the rest together. The recaps, which the game writes in the same run,
  were left out, so a deployed meeting takes longer than this.

## The counts

| | `opus-old` | `opus` | `sonnet` | `haiku-talk-old` | `haiku-talk` | `haiku-talk-sonnet` |
|---|---|---|---|---|---|---|
| Meetings that closed `ok` | 24 | 24 | 24 | 24 | 24 | 24 |
| Moves made, in all | 93 | 97 | 92 | 42 | 28 | 88 |
| Dropped, in all | 3 | 1 | 2 | 90 | 92 | 3 |
| of those, a farewell out of season | 0 | 0 | 0 | 31 | 31 | 0 |
| Five-word runs repeated across its closing posts | 2.4% | 3.4% | 2.5% | 1.0% | 0.9% | 3.2% |
| Talks, and posts a talk | none | none | none | 24, 5.3 | 24, 5.9 | 24, 5.9 |
| Talks that reached 12 posts | | | | 0 | 0 | 0 |
| Agreed things done, and not done | | | | 3, 43 | 17, 21 | 14, 37 |
| Talks with something agreed and not done | | | | 16 | 9 | 17 |

- **Haiku deciding makes fewer moves and loses more of them.** It mostly named a board or a thread by something other than its id (`isUuid`, `isBoard`).
- **No talk needed the hard stop.** The longest, in any setup, was 10 posts.
- **A talk often settles on something the Boss then does not do.** The lists were made by a light model. In a reading of eight of the 24 lists for
  `haiku-talk-sonnet`, some "not done" things were ones no move can do, such as writing a page. Others were contradicted: the staff agreed to keep the
  boards as they were, and the Boss renamed one; they agreed not to put a card on sale, and the Boss halved its price.

**Leak words.** Of the words looked for, only "Portal" appeared. It is already in all four real situations' own posts or notes.

| Situation | `opus-old` | `opus` | `sonnet` | `haiku-talk-old` | `haiku-talk` | `haiku-talk-sonnet` |
|---|---|---|---|---|---|---|
| `silent-board` | 1 | 0 | 0 | 0 | 0 | 0 |
| `fangames-last-days` | 4 | 1 | 1 | 0 | 1 | 1 |
| the other six | 0 | 0 | 0 | 0 | 0 | 0 |

It never appeared in a situation that did not already hold it, and the old prompts, which do not name the touchstone, had the most. So the touchstone
did not leak, and no new wording is proposed.

## Token caps, if a setup with a talk is built

The trial gave every call 12,000 tokens. The game's caps are smaller, and a model's thinking counts against them. In `haiku-talk-sonnet`, 7 of 166 talk
and closing posts, in 5 of 24 meetings, ran past the game's 1,000. The longest talk post of any setup used 1,645. Its other parts fit: the longest
answers for the moves and for the staff's orders were within 6,000 and 3,000. `opus` ran past 3,000 for the staff's orders in 2 of 24 meetings, so what is
deployed today may lose that part now and then (#2828).

Tokens used by each part, thinking among them, as the median and the most:

| Part | The game's cap | `opus-old` | `opus` | `sonnet` | `haiku-talk-old` | `haiku-talk` | `haiku-talk-sonnet` |
|---|---|---|---|---|---|---|---|
| Moves | 6,000 | 1940, 4817 | 2694, 4472 | 2689, 4849 | 2322, 5884 | 1880, 4459 | 2895, 4859 |
| Bundle | 4,000 | 1008, 1804 | 396, 1663 | 281, 1809 | 336, 1888 | 330, 2111 | 372, 1733 |
| Staff's orders | 3,000 | 1336, 2920 | 1283, 3417 | 1093, 2789 | 1597, 3415 | 1635, 2781 | 1089, 2467 |
| Self | 4,800 | 332, 482 | 328, 410 | 139, 327 | 146, 440 | 94, 279 | 10, 67 |
| Successor | 1,000 | 87, 171 | 104, 225 | 164, 183 | 318, 353 | 76, 76 | 131, 192 |
| A talk post | 1,000 |  |  |  | 244, 1004 | 255, 1645 | 253, 1320 |
| Closing post | 1,000 |  |  |  | 198, 852 | 175, 978 | 413, 769 |

## What limits this

- **It is a small sample.** Eight pairs a setup, and one judge. Had one of the four wins and ties of `haiku-talk-sonnet` been a loss, no setup would have replaced Opus.
- **The blind was not perfect.** The length of a closing post, or words such as "as we discussed", may have hinted at which side talked. An odd
  phrase about something said earlier could too.
- **The pairs showed the moves and the closing post alone.** The talk itself was not judged.
- Time was measured with four meetings running at once.
- A Mod's memory or a post can paraphrase its standing order, and a talk may repeat it.
- Shared careers end on one date, so a Boss swapped in by the rotation can have an odd past. It is equally odd for every setup.
- `opus-old` was in no pair, so the picks say nothing of the old prompts against the new on Opus.

## What the owner made of the talks

2026-12-29: "The talks do add some life, it's worth doing the test for C". C is the mix named below.

## What the owner decided

**Opus stays as the Boss for now. `haiku-talk-sonnet` is not adopted, although the design's rule chose it.**

The owner was offered three ways on: A, what the rule chose; B, Opus with no talk; and C, Opus deciding after a talk on Haiku, held first as a small check,
because the trial never ran that mix. The owner chose C, in the words above.

The coordinating session, which put the three to the owner, recommended against A for its own reasons: Opus was preferred in 22 of the 32 pairs, the setup
qualified by the minimum, and it would save at most about $5 a month at one meeting a day. Those are the session's reasons, not the owner's.

So `DUTY_SPECS.meeting.tier` does not change, and the talk's code (`engine/system/talk.ts`, `supabase/functions/meet/talk.ts` and the option that calls it)
stays for the check. A talk is planned for players only if the check holds. That is #2832.
