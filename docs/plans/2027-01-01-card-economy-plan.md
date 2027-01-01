Record, written 2027-01-01.

# Cheaper commons: plan

Carries out `docs/plans/2027-01-01-card-economy-design.md`. One task, one PR, instance content only: no engine code,
migration, setting shape, grant or edge function changes. The acceptance pack is
`docs/plans/2027-01-01-card-economy-acceptance/`.

**The PR waits on the owner's yes.** It changes what play earns and costs, and it adds an acceptance amendment.

**The masks, ways out.** No response, payload, event or timing is added, and no state.

## Task 1. The numbers

Model: sonnet

**Files:**

- `instances/divided-world/cards/`: `price` is 50 in `autocorrect.ts`, `below-the-fold.ts`, `hot-box.ts`, `hype-up.ts`,
  `kick-me.ts`, `overreaction.ts`, `pop-steal.ts`, `required-reading.ts`, `rope-break.ts`, `steel-chair.ts`,
  `stick-around.ts`, `whoopee-cushion.ts`, `whoops.ts` and `you-were-saying.ts`. Any comment there that states an old price
  is corrected (`whoops.ts`'s header says 0.25 per 500 characters, never more than 3.00 in all: now 0.25 per 1,000, never
  more than 1.50).
- `instances/divided-world/machine.ts`: `BOOSTER_PRICE` is 250, and the header's "on sale at 3.00".
- `instances/divided-world/settings.ts`: `crowdPayEach: 4`; `cosmetics.events.outcomes.card: 5`; `'whoops.lengthStep': 1000`,
  `'whoops.mostAdded': 100`, `'autocorrect.volumeStep': 100`, `'autocorrect.mostAdded': 100`. Their comments follow:
  - `crowdPayEach`: no longer Minus World's ratio; twice it, so that reacting is worth a player's while (name the design).
  - `crowdPayMost`: at most 0.40 orb a day, near a common a day from reacting alone.
  - `crowdFloor`: still a fifth of a vote, but no longer what crowd pay pays for giving.
  - `cosmetics`: gear is about one event in twenty-six and a card about one in sixteen.
  - Console Slog's: its charge keeps its own numbers and is no longer "priced by length as Whoops! is".
- The tests that pin the old numbers, found by making the change on main at `c93cefea`. Change each expectation first and show
  its red run. Where a test only needs a play that costs something, lengthen its post; never loosen an assertion.
  - Node's: in `instances/divided-world/`, `settings.test.ts`, `machine.test.ts`, and under `cards/` `cards.test.ts`,
    `autocorrect.test.ts`, `console-slog.test.ts` ("its price is the same as Whoops!'s for the same
    post" becomes a test of Console Slog's own numbers), `hot-box.test.ts`, `kick-me.test.ts`, `pop-steal.test.ts`,
    `required-reading.test.ts`, `rope-break.test.ts`, `steel-chair.test.ts`, `whoopee-cushion.test.ts` and `whoops.test.ts`;
    and the tests under `supabase/functions/` on the seed and on a play's price.
  - Vitest's: `instances/divided-world/ui/index.test.tsx`, `ui/cards/autocorrect/ui.test.tsx`, `ui/cards/whoops/ui.test.tsx`
    and `ui/cards/kick-me/ui.test.tsx` beside it (its post must be over 1,000 characters for a cast to cost anything), and
    `web/src/data/backend.test.tsx` (a seeded wallet's balance).
  - Playwright's: `e2e/glass-hover.spec.ts` presses "Buy Booster · 3.00" and "Buy Whoops!, 1.00 orb, common Move".
  - Then look for any other: run the whole build and the e2e suite.
- The amendment, `<NN>-cards.card-info.acceptance.test.tsx` in `docs/plans/2026-12-17-card-info-acceptance/amendments/`, its
  line in that folder's `README.md`, and the laid `instances/divided-world/ui/cards.card-info.acceptance.test.tsx` to match.
  `<NN>` is the next free number when the build starts (08 on 2027-01-01).

**The amendment.** The laid test pins each card's words, and two cards' `extra` lines say the old charge. They become, and
nothing else changes:

- Autocorrect's: `+0.25 per 100 characters it covers, 1.00 at most`
- Whoops!'s: `On a long post: +0.25 per 1000 characters, 1.00 at most`

Console Slog's keeps its words. Its README line, written on one line: `<NN>
instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): the owner's decision of 2027-01-01
(docs/plans/2027-01-01-card-economy-design.md) halves what Whoops! and Autocorrect charge for length, so those two cards'
extra lines say the new numbers. Nothing else changes from the amendment before it.`

Boundary: instances/divided-world/index.ts, instances/divided-world/settings.ts, instances/divided-world/machine.ts, instances/divided-world/cards/index.ts, engine/rules/cards.ts

Spec:

All amounts are in hundredths of an orb.

- **Singles.** `machine` sells each of these fourteen cards, `availability` `onSale`, at 50: `autocorrect`, `below-the-fold`,
  `hot-box`, `hype-up`, `kick-me`, `overreaction`, `pop-steal`, `required-reading`, `rope-break`, `steel-chair`,
  `stick-around`, `whoopee-cushion`, `whoops`, `you-were-saying`. It sells `feelin-fab` and `this` at 20 [holds].
- **No common costs more than 50.** True of every card whose `rarity` is `common`.
- **The rarer prices stay** [holds]: no uncommon is under 100, no rare under 300 and no legendary under 500.
- **The booster** is the first slot, on sale, at 250: the price of five 50-hundredth singles, and it has five pulls.
- **Crowd pay.** `defaults.crowdPayEach` is 4. `defaults.crowdPayMost` is 10 [holds].
- **Random Events.** `defaults.cosmetics.events.outcomes` is line 70, gear 3, card 5, with no other outcome.
- **What is left alone** [holds]: `defaults.vote` 10, `crowdFloor` 2, `walletCap` 600, and in `defaults.economy`
  `consoleSlog.perLength` 25, `consoleSlog.lengthStep` 500, `consoleSlog.mostAdded` 200.
- **Whoops!'s charge**, by `playPrice(defaults, target, config, [])` on a post of the given length: 999 characters, 0; 1,000, 25;
  1,999, 25; 2,000, 50; 4,000, 100; 20,000, 100.
- **Autocorrect's charge**, by `playPrice` with the config `{ phrase: 'cats' }` on a post whose text is the word `cats` written
  n times with single spaces between: 24 times (96 characters covered), 0; 25 (100), 25; 50, 50; 100, 100; 1,000, 100.
- **Both charges still follow the settings** [holds]: with `economy` changed so that `whoops.perLength` is 10, a 2,000-character
  post's charge is 10 for each whole `whoops.lengthStep` in it, up to `whoops.mostAdded`. Autocorrect's is
  `autocorrect.perVolume` for each whole `autocorrect.volumeStep` characters covered, up to `autocorrect.mostAdded`.

Acceptance: `instances/divided-world/card-economy.acceptance.test.ts`

## After the release that carries it

Not a build session's work. The release changes the settings but no slot already in a running machine (the design, section 6).
Once the release has landed, a session asks the owner and then sets the prices, or the owner does it on the admin's Machine
page. It is fifteen slots: the fourteen cards of the Spec's first line to 50 and the Booster to 250. By SQL:

```sql
update machine_slots set price = 50 where card in ('autocorrect', 'below-the-fold', 'hot-box', 'hype-up', 'kick-me',
  'overreaction', 'pop-steal', 'required-reading', 'rope-break', 'steel-chair', 'stick-around', 'whoopee-cushion', 'whoops',
  'you-were-saying');
update machine_slots set price = 250 where pack = 'booster';
```

Read the slots before and after: fourteen rows and one change, and no slot's availability or place moves. An instance first
seeded from this code needs none of this.

## Review focus

- **The amendment** changes two strings and nothing else.
- **A test made to pass by loosening it.** Each changed expectation is a new number, never a weaker assertion.
- **A second telling.** No current copy (the Strategy Guide, onboarding tips, the welcome letter, a card's words, a persona's
  prompt) states an old number.
- **The window the release lands in.** Crowd pay is priced at settlement from the row, so the engine's figure and
  `apply_settlement`'s must both read the new one; a run between the functions' deploy and the seed reads the old row in both.
- **A play under way.** A price shown before the release and charged after it can only be lower. Check that a refund gives back
  what was paid and not today's price.
