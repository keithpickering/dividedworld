# Gear in the Giftbox: the plan

Record, written 2026-11-28. Carries out `docs/plans/2026-11-28-gear-in-the-giftbox-design.md`. It builds on #1279's
Present For You and starts once #1279 has merged. Read the files below on main then, not on #1279's branch. Take each
migration's number from main at build time, the next free after #1279's `0458`. Eight tasks, in order: the database,
the rules and the act function, the screens' engine, the logs, the card, the browser checks, then the words. Each task
goes test first, with its red run shown. Postgres on localhost only. No task touches a deployed database, bucket or
connector, and none edits an Act already written. Run `npm run typecheck` and `npm run build` once after the last task,
and put the tail in the PR. No setting changes shape, so nothing here is split over two releases.

**The coordination with the Trading Post.** `docs/plans/2026-11-21-trading-post-plan.md` (Task 2) gives `gear_ledger`
an `offer` column, rows out, and `gear_held` as the ins minus the outs. Before Task 1, read main. If that plan has
landed, add this plan's kinds to its shape, and its sum of ins and outs is the one used. If it has not, Task 1 lays the
shape down as written here, and the Trading Post's build adds its kinds to it. Say which in the PR.

## Task 1. The database: gear rows out and in, and a box that gives

Model: sonnet

Files: one new migration, `supabase/migrations/NNNN_giftbox_gives.sql`; the tests `supabase/tests/NNNN-giftbox-gives.sql`,
and additions to `supabase/tests/0457-gift-boxes.sql`, `supabase/tests/0005-default-deny.sql` and
`supabase/tests/e2e/0003-export.ts`. Each function is copied whole from its latest definition on main (find it across
the migrations, not only #1279's), with the change named in the header, as `0457`'s header does.

1. **`gear_ledger`** gains `act uuid references acts(id)` and the kinds `wrapped` (out), `given` and `unwrapped` (in).
   `act` is set exactly for those three. The inline kind check is dropped by its generated name, found in
   `pg_constraint`. `gear_held(who, gear)` becomes the rows in minus the rows out, and `my_wardrobe` counts the same way.
   `set_outfit` already reads `gear_held` and is unchanged.
2. **`card_ledger`** gains the kind `given` (in, price 0, `act` set). `card_ledger_check`'s list of kinds that name an Act
   gains it, and `card_held` counts it as a row in.
3. **`gift_box`** gains `how text not null default 'spring' check (how in ('spring', 'give'))` and
   `gear text references gear_kinds(key)`. `card` becomes nullable, with a check that exactly one of `card` and `gear` is
   set and that `gear is null or how = 'give'`. No row is updated: #1279's rows read as `spring`.
4. **`play_card` and `place_cast`** take `gift_how text default 'spring'` and `gift_gear text default null`. The old
   signatures are dropped, and the new ones add trailing defaults, so every caller works as it did.
   - **A card to give**: the card is held (`card_held`, as for the box), its kind is not `retired_at`, and `gift_price`
     is 0 and `gift_tokens` null. Its configuration is `{}`. The `played` row naming the box takes it out of the hand, as
     #1279's does. A `wraps` card may be given.
   - **Gear**: `gift_card` is null and `gift_how` is `give`. The wrap takes `set_outfit`'s lock for the account
     (`pg_advisory_xact_lock(hashtext('kayfabb.outfit'), hashtext(who::text))`) after the account's row, then refuses
     "You hold no free {name}" unless `gear_held` minus the copies the account's characters wear is at least 1. It writes
     a `wrapped` gear row naming the box. No gift card ledger row is written.
   - A box a trap catches at the wrap holds nothing, as now: no `gift_box` row and no gear row.
   - The refusals' words are the engine's (`giftProblem`, Task 2), so the form and the server say the same.
5. **`open_gift`** writes `how` and `inside` on the open Act: `{card: key}` or `{gear: key}`, for every outcome,
   `returned` included. For `give`, it writes `did: 'given'`, and then either a `given` card ledger row or a `given` gear
   row for the opener's account (`who`), naming the open, at price 0. It lands nothing and calls no `place_cast`. The
   locks stay as #1279's, and the giver's account is not locked. The answer's `did` may be `given`.
6. **`reverse_card`** of an unopened gear box writes an `unwrapped` gear row for the giver, naming the end, in place of
   the `returned` card row (which stays for a card).
7. **`my_returned_gifts`** is dropped, with its grant. The open Act now names the card (design section 4).
8. **The export** carries the new columns and rows. `0003-export.ts` gains a gear box opened, a card box opened, and an
   unopened gear box, and the round trip still compares equal.

**Tests first.** These go in `NNNN-giftbox-gives.sql`:
- `gear_held` falls by one at a gear wrap and rises at an `unwrapped`. The opener's rises by one at the open.
- A wrap of the one copy a mask wears is refused, in the words above.
- Two wraps of the last free copy, in two sessions, give one box and one refusal. This one goes in
  `0457-gift-boxes-race.sql`'s pattern.
- A given card's open writes `did: 'given'` with `inside`, and `card_held` for the opener rises by one, at price 0.
- A returned Move's open Act names its card.
- An admin's end of a gear box returns the copy, unworn.
- A row with both `card` and `gear`, or `gear` with `how = 'spring'`, is refused.
- An update or a delete of a new gear row is refused.
- `my_returned_gifts` no longer exists.

`0005-default-deny.sql` keeps `gift_box` and the ledgers unreadable to every account but their own.

**Poisons.** Make `gear_held` count `count(*)` again, and the "falls by one at a wrap" case must fail. Drop the outfit
lock, and the race case must fail.

## Task 2. The rules, the act function and the fake

Model: sonnet

Files: `engine/rules/cards.ts` (`giftProblem`, `giftKindProblem`, `giftChoices`), `engine/rules/actions.ts` (`wrapped`),
`supabase/functions/act/core.ts`, `engine/ui/data/api.ts`, `engine/ui/data/fake.ts` (the wrap and `openGift`, at
`asGiver`), `web/src/data/supabase.ts`; the tests `engine/rules/cards.test.ts`, `engine/rules/actions.test.ts`,
`supabase/functions/act/core.test.ts` (or wherever the act function's gift cases live on main),
`engine/ui/data/fake.test.ts`.

- **The gift is one of three** (`engine/rules/cards.ts`), a type the engine exports:
  `Gift = { kind: 'card'; card; config; how: 'spring' | 'give' } | { kind: 'gear'; gear }`.
  - `giftProblem(wrapper, gift, …)` keeps #1279's checks for `how: 'spring'`.
  - For `how: 'give'` it refuses a `retired` card only: "{Card} is out of print, so it can't be given".
  - A gear gift has no rules problem. Whether it is held and free is the database's.
  - `giftChoices(wrapper, hand, settings)` returns, for each card, `{card, spring: boolean, give: boolean}`. The form
    lists a card that can go either way once, with the choice beside it.
- **`wrapped`** (`actions.ts`) reads `gift` as one of the three shapes and sends `gift_card`, `gift_config`, `gift_how`
  and `gift_gear`. It refuses anything else as `'gift', 'is a card to play or give, or a gear'`.
- **The act function** checks a card gift with `giftProblem`, and sends no `gift_price` for `give`. `open_gift`'s
  broadcast is unchanged: the open Act, and the gift's play when one landed.
- **The fake** mirrors Task 1 exactly: the gear rows, the outfit's free count, `did: 'given'`, `inside`, the admin's end
  and the retired refusal. It drops `returnedGifts`. `api.ts` loses `returnedGifts`, and `supabase.ts` loses its call.

**Tests first.** Each shape is refused or taken in `actions.test.ts`. In `cards.test.ts`, a retired card is refused to
give and taken to spring when it is a Move, and a Present For You can be given but not sprung. The fake's open of a gear
box moves its `wardrobe()` and the opener's. Its open of a card box moves `hand()`. Its returned open names `inside`.

## Task 3. The screens' engine: the form's wardrobe, and the Lens's opened words

Model: sonnet

Files: `engine/ui/cards/types.ts` (`ConfigFormProps.wrap`, `CardPlay`), `engine/ui/cards/PlayForm.tsx`,
`engine/ui/cards/plays.ts` (`endMark` and where `opened` is set), `engine/ui/cards/marks.ts` (`openedWords`),
`engine/ui/cards/Lens.tsx`; the tests `engine/ui/cards/forms.test.tsx` (or the wrap cases' file on main),
`engine/ui/cards/lens.test.tsx`, `engine/ui/cards/lens-words.test.ts`.

- **`ConfigFormProps.wrap`** gains `wardrobe: readonly { gear: string; free: number }[]`, the caller's own
  `my_wardrobe` with each item's free count (held minus worn). Only items with `free > 0` are given. `gift` becomes the
  `Gift` of Task 2, or null. `PlayForm` reads the wardrobe once when the form opens for a wrapper, sends the gift as its
  own argument, and adds no gift price for `give` or gear. Its status words come from `giftProblem`, as now.
- **`CardPlay.opening`**: `{ at: string; by: Id; did: 'landed' | 'returned' | 'given'; inside: {card} | {gear};
  why: string | null }`, set beside `opened` from the open Act's payload in `plays.ts`. An older open Act with no
  `inside` sets no `opening`. `opened` stays `true`, so every filter on it is untouched.
- **`openedWords(opening, names)`** says the four lines of design section 4. `{ago}` uses the Lens's own time words.
  The names come from the instance's cards and gear by key. Where `opening` is absent it says "Opened by the post's
  author", as now. `Lens.tsx` passes it for each opened play.

**Tests first.** The Lens of an opened box says each of the four lines, from a fake world. A post with an opened gear
box still has its mark, and its Who row can be reacted to. The form for a wrapper lists only free copies, and says so
when none is free.

## Task 4. The logs

Model: sonnet

Files: `engine/ui/log/lines.ts`, `engine/ui/log/useLog.ts`, `engine/ui/log/useBoxOpens.ts`; the tests
`engine/ui/log/lines.test.tsx` and `engine/ui/log/useBoxOpens.test.tsx`.

- **The author's rows** (design section 6): "You opened a present" for `given`, card and gear. "A present went back"
  names the card from `inside`. `LogData.gifts` and its read go.
- **The giver's rows.** The wrap row names a gear wrap and a card to give. "Your present was opened" is read from the
  box's own `played` row and the open Act whose `targetActId` is the box, for `landed` and `given`. This closes #1288.
  The giver's log fetches the open Acts of the boxes on its page through `cardEnds`, batched by page, and
  `useBoxOpens` does so for the giver's boxes as it does for the author's. No ledger row is added, and `card_held` does
  not move.
- **The gear wrap's row** has no Aura beyond the box's, and says what comes back: "If an admin ends the box, it comes
  back to your wardrobe. Nothing comes back for a box left unopened."

**Tests first.** Drive each end to end through the fake, not with hand-built rows: wrap as the giver, open as the author
with `openGift`, render both `logRows`. This is #1288's check, and it is red before the change. Write one case per
outcome: landed, returned, a card given and gear given. A third account's log of the same events holds no row about
the box.

**Poison.** Make the giver's row read a ledger row naming the landed play, as #1279 did, and the landed case must fail.

## Task 5. Present For You gives

Model: sonnet

Files: `instances/divided-world/ui/present-for-you/ConfigForm.tsx`, `Effect.tsx`, `present.css`,
`instances/divided-world/ui/cards/present-for-you/ui.ts`, `instances/divided-world/cards/present-for-you.ts` (its
header comment); the tests `ConfigForm.test.tsx`, `Effect.test.tsx`, `instances/divided-world/cards/present-for-you.test.ts`.

- **The form** is the glass's play form, as #1279's. It has two groups:
  - "From your hand": each card with its face. A card that can do both has a two-option choice, "Play it on the post"
    and "Give it to {author}". A card that can only be given says "Given to {author}".
  - "From your wardrobe": each item's default view, with "{n} free".
  When nothing can be wrapped it says "You hold nothing a present can hold." When gear is held but all of it is worn,
  it adds "Gear your masks wear can't be wrapped: take it off on the dress-up page first." The cost row names a sprung
  Move's price as now, and nothing for a gift.
- **The box** is unchanged outside. The author's line beside Open gains "Once you open it, everyone can see what was
  inside."
- **The reveal** (design section 5). On `did: 'given'`, the unwrap lifts the card's face (`CardArt`) or the gear's default
  view (`InstanceUi.gear`). It sits inside the post's content area ("An effect fills the post, border to border": the
  reveal is placed against the box, which is where the box already sits, and fills nothing). The line goes under it, and
  focus goes to the line as #1279's does. Reduced motion shows the item at once. A moment draws no reveal.
- **The words** in `ui.ts`: summary, hint and describe for three outcomes (the strings are in Task 7).

**Tests first.** The form lists a Move with both options, a Reversal with give alone, and a free gear. It hides a worn
one and says why. The given reveal shows the item and the line, and moves focus. Reduced motion has no lift.

## Task 6. Browser checks

Model: sonnet

Files: `e2e/season-two-cards.spec.ts`, `e2e/boxes.ts`.

- One case per outcome on a thread: the author opens a gear box, the reveal shows, and the Lens's row says "given to".
  The same for a card box, and for a sprung Move (both tabs). A returned Move's Lens names it.
- A second reader's page, open on the thread, sees the box leave and the mark stay, with the Lens's words. It sees no
  reveal.
- The axe check on the form with both groups.

Each new case has a `KB_POISON` that plants the defect it exists to catch, and names the assertion it fails at, as
#1279's cases do.

## Task 7. The words

Model: sonnet

Read every new string against `specs/player-copy.md` and "The fiction may lie; the log never does", in American
English, and list them for the owner in the PR. The drafts, from the design:

- Summary: "Wraps a card or a piece of gear in a box on a post. Only the post's author can open it."
- Hint: "A present for this post's author. Only they can open it, and once they do, everyone can see what was inside."
- Form: "Choose what to wrap: a Move to play on the post when it's opened, a card to give, or a piece of gear. Only the
  post's author can open it. Until then no other player sees what's inside; once it's opened, everyone can."
- Describe: rewrite #1279's for the three outcomes. Keep its price sentences, and add "A card or a piece of gear given
  in a box goes to the author when they open it; if an admin ends the box first, it comes back to you."
- The Lens, the post and the logs: design sections 4 to 6.

## Review focus

- Acts an instance already holds: #1279's open Acts have no `inside` or `how`. Check that each reader (`plays.ts`, the
  Lens, the logs, the export) takes them as before.
- `gear_held` as a signed count: every reader of the wardrobe (`set_outfit`, `my_wardrobe`, the cosmetics pages, the
  Trading Post if it has landed) agrees on one count, on an instance with only `found` and `granted` rows.
- The race for the last free copy: a `set_outfit` and a wrap at once, and two wraps at once.
- A mask slipping: the wrap's refusal and its timing come from the caller's own wardrobe. No public payload names the
  contents before the open. After it, nothing beyond `inside` shows.
- The giver's log read: its batch of `cardEnds` stays bounded by the page, on a giver with many boxes.
- `open_gift` for `give` never calls `place_cast`, so no landing check, ward or trap meets a gift that is given.
