Record, written 2026-12-17.

# The card info screen: a table of what every card shares, and EFFECT for what only this card does: design

The owner proposed a new format for a card's info. Today a card's whole rules are one paragraph (`CardUi.describe`),
which the Vending Machine's card dialog shows (`engine/ui/vending/Vending.tsx`) and the hand gives a screen reader as
each card's description (`engine/ui/cards/Hand.tsx`). Every paragraph repeats the same kinds of fact in its own words:
"A Salty card, common", "One fits on a post", the face-down Move sentence, "It costs nothing more to play". The owner's
goal: those shared facts become a table a player can scan and compare, and the paragraph shrinks to EFFECT, the card's
own nature, which brings "effect" into the words a player uses.

The owner settled every point below in the design session of 2026-12-13 to 2026-12-17. The copy itself (57 cards'
EFFECT, face line and tagline, and the rows a card words for itself) was drafted and reviewed on a page the owner
edited, and is exported into the plan's acceptance pack, as the data its Task 2 test holds
(`docs/plans/2026-12-17-card-info-acceptance/files/instances/divided-world/ui/cards.card-info.acceptance.test.tsx`).

## 1. What a player sees

### 1.1 The card info screen

The large card with its face line, the price line as today, then a table, then EFFECT.

| Row | Example values | Where the value comes from |
| --- | --- | --- |
| Rarity | Uncommon, with the card's gem (◆) beside it | `rules.rarity` |
| Flavor | Salty | `rules.alignment`, as the tag says it |
| Type | Move, Gimmick, Reversal | how the card is played, in the instance's words |
| Lands on | Any post · Your own character · A thread, from its title | the play and `rules.reaches`; a card may word its own |
| Lasts | 3 days · A week · Instant · Until it springs, or 7 days (then back to your hand) | `rules.lasts`, `instant()`, `settings.setLasts`; a card with no time words its own ("Until the author washes it") |
| Max | 1 per post · 3 per post · — | `rules.stack` and the reach; a card may word its own |
| Face down | Can set · Set only · No | the play and `faceUpOnly()` |
| Extra Aura to play | None · On a long post: +0.25 per 500 characters, 2.00 at most | a card whose play costs more words it |

Alternatives weighed. The owner's first proposal had "Max per post" and an Aura-cost row reading "0". "Max per post"
does not fit cards played on a character or a thread, so the row is "Max" and says what it counts per. "Aura cost 0"
reads as a free card, when every card costs its price at the machine; the row is the Aura a play costs on top of that.
A checkmark for face down cannot tell a Move that can be set from a Reversal that can only be set, so the row has three
values. Type was added to the owner's rows because the hand shows no kicker that says it.

**One word for each.** The owner's first proposal said ALIGNMENT, and the owner's rewrite of the Strategy Guide
(`docs/plans/2026-12-17-card-browser-design.md`) says "flavors" and "types of cards". The owner's word, 2026-12-17:
Flavor and Type, on every screen, so the Cards page's finder groups are Flavor and Type too.

The rarity's gem sits beside its word, never alone, so color and shape are never the only way it is told. The labels
are drawn in capitals by the stylesheet and are written in sentence case.

**The face-down explanation.** On "Can set" and "Set only", the row has a real button, "(?)", that opens one line under
the row and closes it again. A hover tooltip was refused: it does not work by touch or keyboard. "No" has no button.

- Can set: "Set it face down on your own post instead. It springs on the next quote of that post and lands on the
  quoting post at no extra cost, using up the card." The landing is the quoting post, its character or its thread, by
  the card's reach. A card that waits for words adds its own sentence ("A set one waits for a quote whose own words hold
  its phrase."). Then: "If nobody quotes it within 7 days, it comes back to your hand."
- Set only: "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens."

**EFFECT** is a heading and the card's own text.

### 1.2 What happens to a trap nobody springs

The old texts disagreed ("comes back to your hand" on 4D Chess, "ends by itself" on Card Collector), and so does the
Strategy Guide (its "Traps" section says both). The database is plain: a face-down card whose time ends unsprung is
held in the hand again (`supabase/migrations/0484_trade_moves.sql`, `card_leaves`'s `held`: a back with
`ends_at <= now()` and not closed counts toward the hand), as the card types design decided
(`docs/plans/2026-11-11-card-types-design.md`). Every Lasts row for a trap says "then back to your hand". The Strategy
Guide's line about a card nothing meets is left for a follow-up issue; it is not this design's copy.

### 1.3 The face line

A card has three texts:

- **Tagline**, on the small card in a fan: a hook, no rules. "Send the reactions into orbit."
- **Face line** (`CardUi.summary`), on the large card and under the hand: the card in one or two sentences, standing
  alone, numbers included. It appears where the table does not.
- **The info screen**: the table and EFFECT, everything a player plans around.

The owner set the face line's purpose: it is the version that must work alone, so it carries the numbers; without them
it would only repeat EFFECT. Today's doc comment ("one sentence with no numbers in it") is wrong and is corrected.

**The face line fits its plate.** The large card's plate (`postcard.css`, `.kb-postcard[data-size='sheet']
.kb-postcard-line`) has `overflow: hidden` and nothing checks what fits. Measured on the real stylesheet, it holds 4
lines of about 24 characters at its 6cqw type, and Mooch's face line today is cut mid-sentence. The owner chose
conditional shrinking: a face line over 85 characters is set at 5cqw, which holds 5 lines, and a face line over 120
characters is refused by the build. The size is chosen by character count, the same way `--kb-name-chars` sizes a long
card name, so it is the same on every device and testable without a browser. Measuring the rendered text was weighed
and refused: it flashes a size change as the card draws, and needs a browser to test. A smooth scale with length was
refused: it gives nearly every card its own type size. Every approved face line was measured to fit 5 lines at 5cqw in
both an Arial-metric font and the wider Linux fallback.

### 1.4 What a screen reader hears in the hand

The same facts as the info screen, in one passage built from the same rows: "Rarity: Uncommon. Flavor: Salty. Type:
Move. Lands on: Any post. … Effect: …". One function builds both, so they cannot disagree. The face line alone was
weighed (it matches what a sighted player sees on the large card) and refused: the full facts are what the old
description gave.

## 2. The copy rules

The owner's rule for EFFECT: leave out what a player would assume, what they see the first time they play it, and what
the table says; keep what changes a decision, how a state ends, and what is private. Leaving a fact out is not a lie;
a sentence that becomes false is. Two cases from review: Buzzkill's "any effect it had still applies" read as the
Gimmick working on after it ends, and AdFlock's "every player sees the same ads" was false (each load deals ads at
random, `ui/adflock/deal.ts`). A refusal a player meets harmlessly in play goes unsaid (Happy Heart's empty bar).

The standard wordings, settled in review: "played" (never "used" or "cast" in EFFECT), "uncommon or lower", "earns …
more" and "earns you …" in votes, "Only counts players who first react to the post while this card is active.",
"permanently", "trap" (the Strategy Guide's word), and Hype, Heat, Calm and Groan as names. These and the rule above go
into `specs/player-copy.md` as a "Card words" section.

## 3. How it is built

Screens and copy only. No migration, no setting changes shape, so it is one release.

**Engine** (`engine/ui/cards/`), naming no card:

- `CardUi` gains `effect(settings)` in place of `describe(settings)`, and the words a card may give its own rows:
  `landsOn`, `lasts(settings)`, `max`, `extra(settings)` and `setNote`. `summary` becomes required and may be a
  function of settings, so its numbers follow an instance's settings as `describe`'s did.
- `facts.ts`: `cardFacts(rules, ui, settings, kinds)` computes the rows and EFFECT, a card's own words first and its
  rules otherwise; `factsWords(facts)` is the screen reader's passage.
- `FactsTable.tsx` draws the table, the face-down button and EFFECT, inside the card dialog the card browser's design
  makes one component (`CardInfo`, section 3.5 of `docs/plans/2026-12-17-card-browser-design.md`), so the Vending
  Machine and the Cards page both show it. That plan is built first (the owner's order); the Cards page's search reads
  EFFECT where it read the old description.
- `faces.ts`: a `CardFace` carries its `facts` and its passage (`says`) in place of `describe`; the hand reads `says`.
- `plays.ts`: the Lens's heading falls back from `status` to the face line to the name, no longer to the first sentence
  of the description.
- `Postcard.tsx` and `postcard.css`: the sheet marks a long face line and sets it at 5cqw.
- `tips/problems.ts` (`instanceUiProblems`, which the build runs): a face line that is missing or over 120 characters,
  an empty EFFECT, a card with no time in its rules that does not word its Lasts, and a card whose play on a long post
  costs more that does not word its Extra Aura row.

**Instance** (`instances/divided-world/ui/cards/`): each card's `ui.ts` gives its EFFECT, face line, tagline and own row
words, with every number read from its rules through `words.ts`, never typed. `setMoveWords` goes (the engine words the
face-down line); `FIRST_REACTORS` takes the standard wording.

**The layers.** The engine reads `CardRules` and `Settings` and the words a `CardUi` gives; it names no card and no
instance. Divided World's words arrive through `CardUi` and its copy's `cardKinds`.

**The masks.** Every row and string is a public fact about a card, the same for every reader and computed from no
private fact.

**Ways out.** No state is added.

**A busy instance.** The cost is a fixed amount of work per card drawn, whatever the count of players, posts or Acts.

## 4. Open

- None. The owner reviewed all 57 cards' copy (2026-12-17). The Strategy Guide's old line that an unsprung card "ends
  by itself" is gone in the guide's rewrite (`docs/plans/2026-12-17-card-browser-plan.md`, Appendix A), so no
  follow-up is needed.
