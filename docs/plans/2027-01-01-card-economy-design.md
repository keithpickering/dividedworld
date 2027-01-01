Record, written 2027-01-01.

# Cheaper commons: a good play should be an easy yes

The plan is `docs/plans/2027-01-01-card-economy-plan.md`. No product code was changed by the session that wrote this.

The owner asked how hard it is to fill orbs and how many cards a player can really collect: "0.02 per reaction, even with
the activity multiplier, is feeling stingy", and "Common cards should be truly common (not prohibitively expensive) if
we're going to support the many stacked effects we show off in our videos."

## 1. What it should feel like

The owner's words, 2027-01-01:

- "it's possible for any committed player to fill a whole thread with goop, but it of course creates a certain reputation."
- "Boosting or defacing somebody's post is a huge way to get reactions and/or make a character well-known, so it shouldn't
  be exactly uncommon."
- Commons "shouldn't feel like junk, to the point where people will toss commons around without even thinking and they
  flood every thread. But people also shouldn't have to think twice about whether to make a great play."
- "A stack of 2 or 3 effects is normal, a true pile-on will naturally be reserved for the most remarkable posts: this is
  less of a per-thread quota and more serendipitous."

So nothing here counts or limits effects in a thread. It sets what one play costs against what a player earns.

## 2. What was decided

| | Was | Is |
|---|---|---|
| Every common but Feelin' Fab and THIS | 1.00 | 0.50 |
| Feelin' Fab and THIS | 0.20 | 0.20 |
| Booster (five cards) | 3.00 | 2.50 |
| Crowd pay, for each Act reacted to, up to 10 a day | 0.02 | 0.04 |
| A Random Event's weight for a card (line 70, gear 3) | 3 | 5 |
| Whoops!'s charge on a long post | 0.25 per 500 characters, at most 2.00 | 0.25 per 1,000, at most 1.00 |
| Autocorrect's charge for what it covers | 0.25 per 50 characters, at most 2.00 | 0.25 per 100, at most 1.00 |

The owner agreed to these as "the milder version, with the halved surcharges". The rates are halved by doubling the
step, since half of 0.25 is no whole number of hundredths.

Uncommon, rare and legendary prices stay. So do the vote (0.10), the crowd floor, the multiplier and the wallet's cap.

## 3. The arithmetic

There is no play to measure: on 2027-01-01 the deployed instance held 144 posts by players' characters and 8 reactions on
them (#529 is where it is measured). So simulated communities were run through the real `settle` with Divided World's
classes and settings, and the multiplier worked from each run's own last seven days.

The model: 30 players over 28 days, half casual (1 post and 4 Acts reacted to a day, one mask), four in ten regular (3 and
10, two masks), one in ten heavy (8 and 20, three masks). Every mask is a Face. A reacting player leaves one reaction, or
two a quarter of the time; 45% land in the favored quadrant, 15% in the hostile one. That comes to 3.9 reactions a post.
No income from cards played and no spending on appeals, reports or letters is counted. The mix of players and of reactions
is a guess.

Orbs a week:

| | Casual | Regular | Heavy |
|---|---|---|---|
| Was | 1.5 | 4.0 | 7.8 |
| Is | 2.0 | 5.4 | 9.2 |
| Is, on a quiet board (1.1 reactions a post) | 1.1 | 3.1 | 7.8 |
| Is, at 60% favored and 10% hostile | 2.3 | 6.7 | 12.8 |
| Is, at 30% favored and 20% hostile | 1.6 | 3.9 | 5.9 |

Cards a week, with everything spent and all four Random Events met each day (at most 1.1 found cards was, 1.8 is):

| | Casual | Regular | Heavy |
|---|---|---|---|
| Was (boosters, 0.60 a card) | 4 | 8 | 14 |
| Is (0.50 a card either way) | 6 | 13 | 20 |

- **One common** was 1.8 days of a regular's income, and is about 16 hours of it.
- **Stacks are social.** Two or three effects are usually two or three players, each out 0.50.
- **Goop is a commitment.** A full wallet buys 12 commons where it bought 6, and a regular is about 8 days filling it again.
- **How often a post carries cards** went from about one in 10 to about one in 7, if six cards in ten end on posts in
  stacks of two or three. That is the roughest number here.
- **A bigger community does not earn more a head.** The multiplier holds an average post's pay, so prices had to move;
  growth would not have fixed this.

## 4. Why these and not others

- **Prices and crowd pay, not the vote.** A larger vote would also speed every rank and every standing. A price and crowd
  pay are in no standing (`docs/plans/2026-11-20-crowd-pay-design.md`, section 2).
- **Crowd pay at 0.04.** It pays for reacting, which is what a quiet board is short of. It now reaches 0.40 a day, about
  half of a regular's income, where the crowd pay design kept it under half. A heavy poster still earns most of theirs from
  the crowd. The ten-Act cap stays, so it cannot grow past that.
- **The booster at the price of five singles.** A single was the worst deal in the machine (1.00 against 0.60 a card in a
  pack). Now a single is for the card a player wants, and a pack is for a chance at a rarer one.
- **The surcharges.** On a 4,000-character post Whoops! would have cost 0.50 and then 2.00 to play. The posts most worth
  gooping would have been the ones a player thinks twice about. That play is now 1.50 in all.

Weighed and not chosen:

- **Commons 0.50, booster 2.00, crowd pay 0.05, event weight 8** (the session's first proposal): up to 18 cards a week for a
  regular and about one post in five stacked. The owner's "flood every thread" is nearer there.
- **Commons near 0.25, booster 1.50:** effects in most active threads, and commons as junk.
- **Leaving Whoops! and Autocorrect's charges:** a cheap card whose real price is the post's length.

## 5. What stays as it is

- **Console Slog's charge** (0.25 per 500, at most 2.00). It had Whoops!'s numbers, but it is a rare, and a rare may cost
  more to land. Its settings are its own already, so the two simply stop matching.
- **You Were Saying?, Laugh Track, It's Curtains and Cut to Pieces** charge for what the player chooses to add, not for how
  long somebody else's post is.
- **Good Vibes** still adds 0.25 to a Salty play. Against a 0.50 card that weighs more than it did, which suits it.
- **An appeal (0.50), a report (0.25) and a letter (0.50)** keep their prices. Each now costs about what a common does.

## 6. How it reaches a deployed instance

The release's seed writes the code's settings over every row an admin has not tuned. On 2027-01-01 the three rows this
changes (`crowdPayEach`, `cosmetics` and `economy`) were untuned on the deployed instance, so the next release brings them.

**The seed never changes a machine slot that is there** (`seed_instance`; a slot's price is an admin's), so the new prices
reach a new instance by its first seed and a running one by an admin. That rule is right and stays. The plan's last section
is the step that carries the prices over, on the owner's word.

The deployed machine already differed from the code: Hype-Up was 1.50, Heat Magnet 1.50 (hidden), and It's Curtains (1.50)
and Console Slog (1.00) were on sale. Hype-Up is a common and goes to 0.50 with the rest. The others are an admin's choices
and are left alone.

No migration, grant, policy or setting's shape changes. The settlement after the release pays its whole window at the new
crowd pay, which only ever pays more.

## 7. The rules

- **No player is ever stuck.** No state is added.
- **A response never proves a private fact.** Nothing new is computed from one. Crowd pay stays in the wallet alone.
- **The layers.** All of it is Divided World's numbers, and words the screens already work out from them. No engine code.
- **The glass tells the truth.** The Strategy Guide names none of these numbers ("a tiny bit of Aura simply by leaving
  reactions for others" is still so). The cards' own words read the settings.
- **A busy instance.** Nothing's cost grows.

## 8. Open

- **Whether the guesses hold.** #529 measures reactors a post and orbs a player from the settlement ledger. Look again after two
  or three weeks of real play; every number here is a setting or a slot's price, so no deploy is needed to move one.
- **Whether reacting pays too much beside posting**, from the same measure.
