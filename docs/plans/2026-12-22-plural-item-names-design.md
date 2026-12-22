Record, written 2026-12-22.

# "A pair of Shades": design

For issue #2355. The plan is `docs/plans/2026-12-22-plural-item-names-plan.md`. It changes words on two screens and in
a few card lines, never what an event, a gift or a card does.

## 1. What happens today, checked against main

A Random Event can say "You find a Shades under a park bench." Six pieces of gear on main have plural names (Shades and
the five Headphones), and two open PRs add sixteen more.

Every article before a gear's name is written in the browser. The database holds an event's line with `{item}` still in
it (`event_lines`), and the seed sends a gear's key, rarity and `eventOnly` alone (`supabase/functions/_shared/seed.ts`).
No SQL and no Edge Function fills a name in after "a". So there is **no migration, no seed change and no function
change**.

| Place | Says today | Function |
|---|---|---|
| The Random Event dialog | "You find a Shades under a park bench." | `eventWords`, called by `engine/ui/events/RandomEvent.tsx` |
| The log, a find | "you found a Shades (common gear)" | `cosmeticRows` in `engine/ui/log/lines.ts` |
| The log, an admin's gift of one | "An admin gave you a Headphones." | the same |
| The log, an admin's gift of several | "An admin gave you 3 Headphones." | the same |

These name a gear with no article, and stay as they are: the alert ("An admin gave Pipewrench gear"), presents ("You got
Shades from a present"), trades ("2 Shades"), the wardrobe, the profile's "Wearing" row and the admin page.

## 2. What the owner settled

The game writes "a pair of" before a plural item's name. The names do not change. A gear item gets an optional setting
that says it is spoken of as a pair.

## 3. What is decided

1. **The setting is `GearRules.pair?: true`** (`engine/rules/cosmetics.ts`), the shape `eventOnly` already has. It is
   true or left out, and `instanceProblems` says so of anything else. The engine learns no name: the instance marks its
   own gear.
2. **`withArticle` stays the one source of the article.** `withArticle(name, pair)` gives "a pair of Shades", and
   `eventWords(line, item, pair)` takes its article from it. "A {item}" becomes "A pair of Shades", capital kept. A
   caller passes the gear's `pair`. Considered and not taken: finding plurals from the final "s" (it would misread
   "Compass"), and a free-text article for each gear (more than anything needs).
3. **Several copies are "3 pairs of Headphones".** It follows from the setting: "3 Headphones" beside "a pair of
   Headphones" would count two different things.
4. **Only an article just before the name changes.** What a line reads as for a pair:

   | The line | Reads |
   |---|---|
   | "You find a {item}" | "You find a pair of Shades" |
   | "A {item} falls out" | "A pair of Shades falls out" |
   | "You find the {item}" | "You find the Shades" |
   | "You found {item}" | "You found Shades" |
   | "You find a loose {item}" | "You find a loose Shades", which is wrong |

   The last is wrong, and the engine does not try to mend it: it cannot tell "a loose {item}" from "a sofa {item}". No
   gear line is written so today (`pocket`, "a loose {item}", finds a card). Divided World's check refuses one that can
   draw a pair, and its writer rewords the line.
5. **The guard** is in `instances/divided-world/events.test.ts`. A gear whose name ends in "s" must have the setting, or
   be listed there as singular by a person. It covers every gear, event-only ones included, since the log and an admin's
   gift name them too. It does not cover cards: a card's name is a title ("Good Vibes"), and a card is one thing. A
   plural that does not end in "s" is not caught.
6. **Twenty-two pieces get the setting:** Shades, five Headphones, thirteen pieces of eyewear (#2371) and three Devil
   Horns (#2356). The three monocles do not.

## 4. The issue's other two boxes

Both fit, and the build closes #2355.

- **A fixed "a" before a card's name.** Four lines write one: two in `engine/ui/log/lines.ts`, and `pierceWords` and
  `cutByWords` in `engine/ui/cards/lens-words.ts`. All take `withArticle`. Of these, only "A card set face down caught
  a …" can read wrong in Divided World today, since it can name any Move. The others name only Buzzkill and Cheap Shot.
- **One more, found by searching.** It's Curtains' log line says "It hung a Emerald curtain over the post."
- **A card the instance no longer knows.** The log's `cardName` falls back to "a card", so `withArticle` over it says
  "an a card". The log's card lines that take an article say "a card" there instead.
- **Names the general rule misreads.** `withArticle` learns the issue's four: Honolulu, Unanimous, Uranium and USB.

**Left as they are.**
- The season page writes "was a" before a class's name in a chip. No class here begins with a vowel.
- "Shades is in your wardrobe now" (the log, for a present) has no article. It treats every gear's name as a label.

## 5. The rules

- **Layers.** The setting, its check and the words are engine; the marks, the guard and the curtain's line are Divided
  World's. `Instance.gear` carries the marks across.
- **Masks.** Nothing is computed from a private fact: the words come from committed content.
- **Ways out.** No state is added.
- **Scale.** Nothing grows with players or Acts.
- **Old rows.** A log row holds a gear's key, so finds made before this read the new way too.
- **Release order.** No setting in the database changes, so nothing is split over two releases.
