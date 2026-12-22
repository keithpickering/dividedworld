Record, written 2026-12-22.

# "A pair of Shades": plan

Carries out `docs/plans/2026-12-22-plural-item-names-design.md`, for issue #2355. One PR from `main`, two tasks. The
acceptance pack is `docs/plans/2026-12-22-plural-item-names-acceptance/`, laid as the PR's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-22-plural-item-names-acceptance`). The PR closes #2355.

**Starts after** #2371 (eyewear) and #2356 (party) have merged. Task 1 marks gear they add, and its acceptance tests
name that gear.

**No flag.** Every line changes in the one PR, so nothing half-built can be reached. **No migration**, seed change or
function change (design, section 1). No deployed database, bucket or connector is touched.

Every task goes test first: the builder's own failing test, its red run, then the code.

## Task 1. A gear can be spoken of as a pair

Model: sonnet

**Files:**
- `engine/rules/cosmetics.ts`: `GearRules.pair`, with its doc comment. `EventLine`'s comment says what a pair does to
  `{item}`.
- `engine/rules/instance.ts`: `cosmeticsProblems`, in the loop over `gear`; its tests in `engine/rules/instance.test.ts`.
- `engine/ui/copy-words.ts`: `withArticle` and `eventWords`, and their comments; tests in `engine/ui/copy-words.test.ts`.
- `engine/ui/events/RandomEvent.tsx`: `Dialog` passes `gear?.pair`; its header comment.
- `engine/ui/log/lines.ts`: `cosmeticRows`, the `found` and `granted` rows. `gearName` there gives a name alone, so
  `granted` reads the gear itself. Tests in `engine/ui/log/lines.test.tsx`.
- `instances/divided-world/gear.ts`: `pair: true` on the twenty-two pieces below.
- `instances/divided-world/events.ts`: its header comment. No line's text changes.
- `instances/divided-world/events.test.ts`: the guard, below.

**The guard.** `events.test.ts` fills each line with the gear's own `pair`, and its article check reads "a pair of" as
the right words before a pair. It gains two checks, each a function that returns a sentence or null, run over the real
content and driven red on a poison:

1. A gear whose name ends in "s" (any case, closing marks ignored) with neither `pair` nor an entry in `SINGULAR`, a
   list of names a person has said are one thing, empty today. It covers all of `instance.gear`. Poison: `Shades` with
   no `pair`. A second case shows that an entry in the list answers it.
2. A gear line that can draw a pair and has one word between "a" or "an" and `{item}`. Poison: "You find a loose {item}
   in a coat pocket." with `Shades`. The real `park-bench` line passes.

Write check 1 before marking any gear, and keep its red run over the real content: it names all twenty-two pieces.

Boundary: engine/rules/cosmetics.ts, engine/rules/instance.ts, engine/ui/copy-words.ts, engine/ui/events/RandomEvent.tsx, engine/ui/log/lines.ts, instances/divided-world/index.ts

Spec:

- `GearRules` gains `readonly pair?: true`: the gear is spoken of as a pair.
- `instanceProblems` has nothing to say of a gear with `pair: true` or with none (`undefined` is none) `[holds]`. For any other value it says
  `gear "<key>" has the pair setting <the value as JSON>; it is true or left out`, as in `gear "cap" has the pair
  setting false; it is true or left out`.
- `withArticle(name: string, pair?: boolean): string`. With `pair` true it is "a pair of " and the name, whatever the
  name's first letter: "a pair of Shades", "a pair of Orange Mittens", "a pair of 3D Glasses". With `pair` false or left
  out it is as today `[holds]`.
- `eventWords(line: string, item: string | null, pair?: boolean): readonly string[]` returns the parts around the name,
  as today. With `pair` true and the item "Shades", joined with the name:

| line | reads |
| --- | --- |
| "You find a {item} under a bench." | "You find a pair of Shades under a bench." |
| "An {item} fell." | "A pair of Shades fell." |
| "A {item}? Yes, a {item}." | "A pair of Shades? Yes, a pair of Shades." |
| "You find the {item}." | "You find the Shades." `[holds]` |
| "You found {item}." | "You found Shades." `[holds]` |
| "You find a loose {item}." | "You find a loose Shades." `[holds]` |

- With `pair` false or left out, or a null item, `eventWords` is as today `[holds]`.
- The Random Event dialog, for a found gear with `pair: true` named "Shades" and the line "A {item} fell out of a
  machine.", reads "A pair of Shades fell out of a machine.", and only "Shades" is in the `strong`. For a gear without
  the setting, and for a card, the dialog reads as today `[holds]`.
- The log, for a gear named "Shades", common, for Pipewrench:

| the row | `pair` | says |
| --- | --- | --- |
| found | true | "Something happened to Pipewrench: you found a pair of Shades (common gear)." |
| granted, 1 copy, no character | true | "An admin gave you a pair of Shades." |
| granted, 3 copies, through Pipewrench | true | "An admin gave you 3 pairs of Shades, through Pipewrench." |

- The same rows for a gear named "Headband" with no setting: "you found a Headband (common gear)", "An admin gave you a
  Headband." and "An admin gave you 3 Headbands, through Pipewrench." `[holds]`
- In Divided World, each of these twenty-two gear has `pair: true`, by name (a plural piece merged later may too): Shades; Headphones, Blue Headphones, Green
  Headphones, Purple Headphones, Yellow Headphones; Round Glasses, Rose-Colored Glasses, Green Round Glasses, Purple
  Round Glasses; Aviators, Amber Aviators, Blue Aviators, Red Aviators; 3D Glasses; Taped Glasses, Red Taped Glasses,
  Blue Taped Glasses, Green Taped Glasses; Devil Horns, Purple Devil Horns, Blue Devil Horns.
- No Divided World gear with "Monocle" in its name has the setting `[holds]`.
- Divided World's `park-bench`, `lost-and-found` and `vending-slot` lines, filled with Shades as the gear is marked,
  begin "You find a pair of Shades under a park bench.", "Someone left a pair of Shades in the lost and found." and "A
  pair of Shades falls out of a vending machine,".

Acceptance: `engine/ui/pair-names.acceptance.test.ts`, `engine/ui/events/dialog-pair-names.acceptance.test.tsx`, `engine/ui/log/log-pair-names.acceptance.test.tsx`, `instances/divided-world/gear-pair-names.acceptance.test.ts`

## Task 2. Every article before a card's name suits it

Model: sonnet

**Files:**
- `engine/ui/copy-words.ts`: `SAID_AS_CONSONANT` and `SAID_AS_VOWEL`; rows in `engine/ui/copy-words.test.ts`.
- `engine/ui/log/lines.ts`: the `caught` row with no spring, and the `gimmickEnded` row of a cut play. The file has
  three `cardName` helpers that fall back to "a card". Every `withArticle(cardName(…))` in the file goes through one
  helper that says "a card" for a key the instance cannot name. The builder's tests cover the rows the Spec does not:
  a pierce past a Ward, a cast that was caught, and a card that sprang.
- `engine/ui/cards/lens-words.ts`: `pierceWords`, `cutByWords`; tests in `engine/ui/cards/lens-words.test.ts`.
- `instances/divided-world/ui/cards/its-curtains/ui.ts`: `logPlay`; its test beside it.

Boundary: engine/ui/copy-words.ts, engine/ui/log/lines.ts, engine/ui/cards/lens-words.ts, instances/divided-world/ui/cards/its-curtains/ui.ts

Spec:

- `withArticle` says "a Honolulu Shirt", "a Unanimous Vote", "a Uranium Ring" and "a USB Stick". It still says "an
  Honorary Cap", "an Honest Mistake", "an Uninvited Guest", "an Umbrella Hat" and "an Usher Cap" `[holds]`.
- `pierceWords('Autocorrect')` is "Played on an Autocorrect", and `pierceWords('Autocorrect', 'Force Field')` is "Played
  on an Autocorrect, past Force Field". `pierceWords('Cheap Shot')` is "Played on a Cheap Shot" `[holds]`.
- `cutByWords('Overreaction')` is "Ended early by an Overreaction". `cutByWords('Buzzkill')` is "Ended early by a
  Buzzkill" `[holds]`.
- The log's row for a card a player's set card caught, where the spring's Act is not among the loaded Acts:

| the caught card | says |
| --- | --- |
| named "Autocorrect" | "A card set face down caught an Autocorrect; it went to your hand." |
| named "Whoops!" | "A card set face down caught a Whoops!; it went to your hand." `[holds]` |
| a key the instance does not have | "A card set face down caught a card; it went to your hand." |

- The log's row for a play on a post that another card ended early says "An Overreaction ended it early." where the
  ending card is named "Overreaction", and "A Buzzkill ended it early." where it is named "Buzzkill" `[holds]`. Where the
  instance does not have the ending card, it says "A card ended it early."
- It's Curtains' `logPlay({ fabric: 'emerald' }, {})` is "It hung an Emerald curtain over the post.", and for `'red'` it
  is "It hung a Red curtain over the post." `[holds]`

Acceptance: `engine/ui/articles.acceptance.test.ts`, `engine/ui/log/articles.acceptance.test.tsx`, `instances/divided-world/ui/cards/its-curtains/article.acceptance.test.tsx`

## Review focus

- Search again for `withArticle`, `eventWords` and a literal "a " before a gear's name: a caller that has the gear and
  does not pass its `pair` still says "a Shades", and no type error shows it.
- Gear merged between this plan and the build: the guard names any plural one, and it is marked or listed in the same PR.
- The guard's check 2 sees one word between the article and the name, not two.
- `log_page` rows written before the change still read well, since they hold the gear's key.
