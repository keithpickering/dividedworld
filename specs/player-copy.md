# Player copy: prepare, don't assign research

Current. The test for every word a player reads in the glass: card descriptions, the Strategy Guide, tips, Settings,
the Lens and the log. The owner settled it on 2026-11-27 (`docs/plans/2026-11-27-copy-pass-design.md`).

> In Super Mario Bros, you die by the first Goomba in 1-1, repeatedly, until you figure out how to jump. This is the
> purest example of game design, learning through experience. Our 1-1 is a message board at whatever state it is on
> that day, so not quite as predictable - the omochao-style explanations are forgivable for that reason. But
> generally we want to surprise and delight and prepare, not assign research.

## The test

A clause **stays** if a player could act on it before doing the thing (plan a play, spend, choose a setting), or
needs it to know what was done to them, how a state ends, or what is private.

A clause **goes** if it only tells what a player sees the moment they do the thing, or what no player would notice
either way. Such a clause is true, and it raises a question whose answer is boring.

- Goes: how an effect looks or sounds ("with a ta-da and confetti"), how fast a control works ("a coat at a pass"),
  what nobody would notice ("even where it covers another tag"), and a rare interaction the log or the Lens names
  when it happens ("a card your post's ward turns away never reaches it").
- Goes: a lead under a page's title that describes the page ("Each line names the Act that did it"), vouches for it
  ("Everything on this page is true") or says what is not on it ("It never says who reacted"). The owner, 2027-01-01: the
  screen already shows it. A page needs no lead.
- Stays: how a state ends ("which lasts until they leave the page"), what is private ("Anyone who read it before
  remembers"), what a player plans around ("It never stops a card set face down"), and the accessible path's
  existence where a player needs it to choose a setting ("shown as a caption").
- Forgivable: a tip or a hint that points at a control. The board is never the same 1-1 twice.

## Numbers

A relative amount, such as "20% more than normal", is intuitive in the right way. Exact rounding, caps and
settlement adjustments are not player copy. They wait for the Advanced Strategy Guide (#1257). Where a sentence
needs the reason a number exists, it says the reason in plain words, with no unexplained term.

## What the test never cuts

CLAUDE.md's honesty rules stand over this one:
- The log names which Act did a thing, what it changed and how much Aura moved, in plain words.
- The glass never bluffs about how the game works.

Cutting a true detail is fine. Making a sentence untrue is not, and neither is cutting what a player needs to step
back and see the game.

## Card words

The owner settled these on 2026-12-17 (`docs/plans/2026-12-17-card-info-design.md`, section 2).

**A card has three texts**, each for its own place:

- **Tagline**, on the small card in a fan: a hook, no rules. "Send the reactions into orbit."
- **Face line** (`CardUi.summary`), on the large card and under the hand: the card in one or two sentences, standing
  alone, numbers included, at most 120 characters (the build refuses a longer one; one over 85 is set smaller to fit
  the plate). It shows where the table does not, so it is the version that must work alone. "For a week, turns away
  cards played on the post, uncommon or lower."
- **The info screen**: the table of what every card shares (Rarity, Flavor, Type, Lands on, Lasts, Max, Face down,
  Extra Aura to play), then **EFFECT**, the card's own text: everything a player plans around.

**EFFECT says what only this card does.** It leaves out what a player would assume, what they see the first time they
play it, and what the table already says. It keeps what changes a decision, how a state ends, and what is private.
Leaving a fact out is not a lie; a sentence that becomes false is. Two cases from review: "any effect it had still
applies" read as a Gimmick working on after it ends, and "every player sees the same ads" was false, since each load
deals ads at random. A refusal a player meets harmlessly in play goes unsaid (an empty bar).

**Every number is read**, from the card's rules or the instance's settings, never typed, so the words follow an
instance whose settings differ.

**The standard wordings**, used the same way on every card:

- **"played"**, never "used" or "cast", for what a player does with a card: "If that card is played on your post, it
  goes into your hand instead of landing."
- **"uncommon or lower"** (and "rare or lower") for a card's reach over rarities: "Turns away every card played on the
  post, uncommon or lower."
- **"earns … more"** and **"earns you …"** for votes: "Each 😂 and 🙄 on your character's posts earns a vote more";
  "each matching vote on it earns you a vote."
- **"Only counts players who first react to the post while this card is active."** for a card that pays on reactions.
- **"permanently"** for what cannot come back by play: "After 24 hours, the author can choose to peel the tape off
  permanently."
- **"trap"**, the Strategy Guide's word, for a card set face down: "it never stops a trap."
- **Hype, Heat, Calm and Groan** as names, capitalized.
- A trap nobody springs **comes back to your hand**: "Until it springs, or 7 days (then back to your hand)."
