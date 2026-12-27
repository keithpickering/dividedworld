Record, written 2026-12-27.

# The Aura multiplier: a reaction is worth more when reactions are scarce

The plan is `docs/plans/2026-12-27-aura-multiplier-plan.md`. No product code was changed by the session that wrote this.

The owner asked, 2026-12-27, whether the Aura from reactions scales with how many players there are and how much they
post: "despite great efforts of a small handful of players to make many posts as many characters, aura might be quite
scarce with only so many reactions to go around". They suggested "a formula that takes into account the last week or so
of average activity". It is flat today: a vote is `vote` hundredths whatever the board is like.

## 1. What was decided

**Each settlement sets a multiplier, and the next settlement counts everything by it.**

    multiplier = 4 ÷ ((reactions + 4 × 10) ÷ (posts + 10)), in steps of 0.05, held between 0.25 and 3

`posts` is how many posts players' characters made in the seven days before, and `reactions` how many reactions those
posts drew.

| Question | The owner's answer | What was weighed against it |
|---|---|---|
| What should stay the same as the group changes? | What an average post earns | What a player earns in a week, which would pay the same for posting less |
| What is measured? | The reactions everyone can see, for each post | How many players react to a post. That is private, and a multiplier that moved with it would tell everyone |
| Whose posts? | Players' characters' only | Staff posts too. On the test instance those drew most of the reactions, and players' posts almost none |
| What does it multiply? | Everything a settlement moves, gains and losses | Gains alone, which would make losing Aura cheaper in a quiet week |
| How far may it go? | 0.25 to 3 | No limits |
| What of a week with hardly any posts? | Ten imaginary posts with four reactions each are mixed in, so an empty board stands at 1 | None, so one post with no reactions would send it to its limit |
| When does it change? | At a settlement, for the whole of the next window | As the window settles, so no player could know it in time to play around it |
| Where is it shown? | My log | The HUD and an announcement on the board |

Crowd pay and every price stay as they are. Crowd pay is for reacting, which is what a quiet board is short of, and a price
that moved would undo the point.

**Noted 2026-12-27, the owner's answer (#2728).** The rank thresholds and the 6.00 wallet cap stay fixed too. A run of
windows at 3 climbs the ranks three times as fast and fills the wallet sooner, and that is meant.

The numbers are one setting, `auraMultiplier`, so the season review can change them with a row. An instance that leaves it
out has no multiplier. Both limits at 1 also hold it at 1.

**Four is a guess.** The test instance could not say: its 103 posts by players' characters drew two reactions in all. #529
is where it is measured once there are players.

## 2. What is counted, exactly

- Posts and spun threads (`post` and `spin`) by a character that is not staff, made in the `days` before the settlement's
  end.
- Every reaction on those posts from before that end. So a reaction on an older post is not counted.
- A post whose totals a card is hiding (Blind Study) is left out whole, and counts again at the next settlement after they
  show.

The count is read as of the window's end and not of the run, so a run that catches up on missed days sets each day's
multiplier from that day.

## 3. A vote that moves

A player who reacts on Monday and adds another reaction on Tuesday moves part of one vote: Tuesday's settlement takes back
part of what Monday's paid and pays it again elsewhere. At Tuesday's multiplier that would leave somebody with Aura they
never earned, or charge them for more than they were given.

**A vote keeps the multiplier it was first paid at, as it already keeps its weight.** So a take-back is what was paid, to
the hundredth.

It is worked out from the settlements, and not stored on the vote: the settlement that first paid a vote is the one whose
window holds its first reaction that counts for whoever is paid. (One left while the character was in the Pound counts for no author, but can
count for the player of a card on the post.) Weighed: a column on `paid_votes`. It would be a second statement of what the settlements
already say. It would also have to hold two answers for such a vote.

**The log says this rule in one place and never on a line.** A line that said "at Monday's 2×" would tell a post's author that
whoever reacted today is somebody who reacted on Monday. So the breakdown says how votes that move are counted, on every
settlement, whether or not one did.

## 4. The Tweener

Two of its rules span windows.

- **Splitting the room** pays the change in the smaller of hype and heat since the last settlement. Each vote standing on
  the post is read at its own multiplier, and the smaller side is the one worth less so read, so what one settlement ends at is what the next begins at, and nothing is made
  or lost between them.
- **The debate's refund** (`tweener.outvoted`) gives back shrugs, one for each player debating. Today it is the smaller of
  the two counts at one price. With votes at several prices, each debating player cancels one vote's worth of shrugs,
  **dearest first**. So the refund never falls because the multiplier did, a new shrug never lowers it, and at a single
  price it is today's sum.

No other class's rule needs a change, since each is paid once for a thing that happened in the window or by the vote.

## 5. The masks

The multiplier is one number for everybody, from posts and reaction totals anyone could count. It uses no player, owner or
class. The log's other addition is that number on each settlement's line. What a window's sum could tell before, it tells
now and no more: dividing by a public number adds nothing.

**Noted 2026-12-27, after the final review of PR 2 (#2727).** That is not so where windows counted at different
multipliers. A moved vote's take-back is at its first multiplier, so its size can say which earlier window the vote came
from: with one hype vote paid at 3 and another at 1, taking back half of one is -15 or -5. It never says who left it.
The owner accepted this, as part of the exception for a settled sum in "A response never proves a private fact", and the
take-back stays as section 3 has it.

The rule of section 3 is the one place a private fact came near a screen, and it is said to everyone alike.

## 6. Ways out

No state is added that a player, a character or a post can be in. A multiplier lasts until the next settlement.

## 7. Where it shows

All of it is the glass.

- **My log, beside the lead**: the figure and a sentence (`docs/research/2026-12-27-aura-multiplier/`). The owner chose it
  over a line in the table.
- **Each settlement's line**: "Scored as a Heel for Oct 29, at 1.5×: …". A settlement from before this says nothing.
- **The summary**, "While you were away": the same, in its heading.
- **The estimate** already has it in, since it is the settlement run early.
- **The Strategy Guide**, in the owner's own words of 2026-12-27.

Two of the readout's words were changed after the owner approved the mock. It said "everything your class earns or loses",
and a card's payout is not a class's. It also said "this week", which would be false the day an admin changed the setting's
days, so it says "lately".

## 8. The layers

The formula, the count, the screens and the setting's rule are the engine's. The numbers and the Guide's paragraph are Divided World's.

## 9. A busy instance

The count is once a settlement: a week of posts by `acts_posts_by_time` and its spun-thread counterpart, then each post's
reactions by `reactions_window`. A settlement already reads more than that. The settlement's input gains one small
row for each past settlement that counted at something other than 1, as it already reads the gaps between them.

## 10. Open

- Whether four is right: #529.
- A small group still has trouble with two class rewards that need a crowd: the Lurker's early call needs three other
  players, and the Tweener's debate needs three. The owner was told and has asked for no change.
