# Gear in the Giftbox: Present For You gives as well as springs

Record, written 2026-11-28. A design session with the owner, a follow-up to Present For You
(`docs/plans/2026-11-27-season-two-cards-design.md`, sections 1.4 and 6), which is being built in #1279. The plan is
`docs/plans/2026-11-28-gear-in-the-giftbox-plan.md`. Its build starts after #1279 merges.

The owner's brief:

> Let's design Gear in the Giftbox in a session for a followup. This must have been my bad, but it's part of the idea: the
> receiver might receive an item in their inventory, not only a card sprung on the post. The Lens should show when the
> box was opened and what was inside (if it was a trap, the applied effect appears in the lens as normal as well). There
> should be those two outcomes at least, and potentially a third: a card simply given as an actual gift, not sprung. This
> creates an incentive to open the box even if the author isn't interested in any card being played on their post. As it
> stands, receiving a sweet play on the post is the only positive outcome.

## 0. Where it starts

What #1279 builds, read on its branch (`season-two-cards-tv-ads-present`, head `02b3f12`):

- **`CardRules.wraps`** (`engine/rules/cards.ts`): a wrapper is cast face up on a post with a second card, the gift.
  `giftProblem` and `giftChoices` hold the gift to a Move that is cast on a post. It may not be a wrapper or need words of
  its own, and its own `validateConfig` must take its configuration.
- **`gift_box`** (`supabase/migrations/0457_gift_boxes.sql`, with `tokens` added in `0458_gift_writes.sql`): `box`,
  `account`, `card`, `config`, `paid`, `tokens`, `at`. It is append-only, and only the giver's account reads it.
  `place_cast` writes it at the wrap. `play_card` writes two `played` ledger rows naming the box, one for the box's price
  and one for the gift's.
- **`open_gift(who, box)`** writes an `open_gift` Act on the box, payload `{box, did: 'landed' | 'returned', gift, why}`,
  then lands the gift through `place_cast` as the giver's play. A refused landing writes the open again as `returned`,
  with a `returned` card ledger row. `0458` refunds the gift's own price on a return (#1280). An admin's `reverse_card` of
  an unopened box writes a `returned` row too. An opened box is not an admin's to end.
- **The masks today.** The open Act of a returned gift holds `gift: null` and no card, so `my_returned_gifts` (`0458`) is
  the one read that names the card to the post's author. The public learns a gift only when it lands, as the giver's
  play.
- **The screens.** `ConfigFormProps.wrap` (`engine/ui/cards/types.ts`) gives the form the hand and the chosen gift.
  `PresentEffect` (`instances/divided-world/ui/present-for-you/Effect.tsx`) draws the box, the author's Open and the
  unwrap, and a box leaves the post once it is opened. `CardPlay.opened` (`engine/ui/cards/plays.ts`, from the open Act)
  keeps an opened box in the Lens as an ended row, whose note is `openedWords()`: "Opened by the post's author"
  (`engine/ui/cards/marks.ts`). That line names no time and nothing inside.
- **The logs** (`engine/ui/log/lines.ts`). The author's "A present on your post", "You opened a present" and "A present
  went back" rows. The giver's wrap row, and their return row. Their "Your present was opened" row is written but never
  shown, because no ledger row names the landed gift (#1288).
- **Gear** (`docs/plans/2026-11-04-cosmetics-design.md`, `supabase/migrations/0205_gear.sql`): an account's wardrobe is
  `gear_ledger`, with rows in only (`found`, `granted`). `gear_held` is `count(*)`. A copy is worn by at most one mask.
  The wardrobe is read by its own account alone (`my_wardrobe`). The Trading Post plan
  (`docs/plans/2026-11-21-trading-post-plan.md`, Task 2) will add rows out and make `gear_held` the ins minus the outs.
  That plan is not built yet.
- **A hand** has no limit (`card_held` counts; nothing caps it).

## 1. What a box holds

**Decided** (the owner chose the recommendation): a box holds one of three things, chosen at the wrap.

- **A Move to spring**, as #1279 builds it: it lands on the post as the giver's play when the box is opened.
- **A card to give**: any card the giver holds, of any rarity and any type, a Present For You included. It goes into the
  author's hand when the box is opened. A Move may be wrapped either way. The giver chooses at the wrap, in the form,
  between "Play it on the post" and "Give it to {author}". An out-of-print card (`retired`) is not wrapped to give.
- **A piece of gear**: one unworn copy from the giver's wardrobe. It goes into the author's wardrobe, unworn, when the box
  is opened.

Every box looks the same from outside, whatever it holds. Its Act, its payload and its price say nothing of the
contents, so an author never knows before opening whether a box will play something on their post or hand them
something. That uncertainty is the incentive to open the brief asks for.

Weighed: a Move always springs, so only Reversals and Gimmicks could be given (it never lets a giver hand over a Move);
Moves and gear only (it leaves the card gift for later).

`gift_box` gains `how` (`'spring'` or `'give'`) and `gear`. A row holds a card or a gear, never both, and a gear is
always given. Rows #1279 wrote are `spring` (the column's default). No row is edited.

## 2. Gear in a box

**Decided** (the owner chose the recommendation).

- **Only an unworn copy** is wrapped, as on the Trading Post. A copy a mask wears is used. The engine never strips a mask
  itself: if a mask's one Mustache vanished the minute a Mustache box went up, the engine would have tied that mask to
  the giver. To wrap it, the player takes it off on the dress-up page first, which is their own public move. The wrap
  takes `set_outfit`'s own lock for the account, so a wear and a wrap at once cannot both use the last free copy.
- **The price is the box's 1.50 alone.** Gear has no Aura price anywhere: it is found or granted, never sold. The giver
  gives up the copy. Weighed: a fee by rarity (it puts an Aura price on gear that it has nowhere else).
- **Its moves are gear ledger rows**: `wrapped` (out, at the wrap, naming the box), `given` (in, to the opener's account,
  naming the open) and `unwrapped` (in, back to the giver, naming an admin's end). `gear_held` and `my_wardrobe` count
  the ins minus the outs. This is the Trading Post plan's shape: an `act` column, rows out taken off. Whichever plan
  builds first lays it down, and the other adds its kinds to it.
- **Its way out.** An unopened box waits, with the copy inside it, until the author opens it or an admin ends it. An
  admin's end gives the copy back to the giver, unworn. A copy that arrives is unworn and wears like any other.

## 3. A card given, not sprung

**Decided** (the owner chose the recommendation): any held card, the box's price only.

- At the wrap the card leaves the giver's hand by #1279's `played` row naming the box. It carries no gift price
  (`gift_price` 0): it is not played anywhere.
- At the open it goes into the opener's hand as a card ledger row of a new kind, `given`, at price 0, naming the open Act.
  `card_held` counts it as a row in.
- An admin's end of an unopened box returns it to the giver, as #1279's `returned` row already does.
- **Hand limits** do not arise: a hand has none. **Rarity**: any. The giver spends a card they hold, so a box is never a
  free transfer: it costs its 1.50 every time. The Trading Post stays a market. Its "no gift, no begging" rule is about
  offers, and a present is a play on a post, settled by the room like any other. Weighed: commons and uncommons only;
  the card's machine price on top.

## 4. The open is public, and the Lens says what was inside

**Decided** (the owner chose the recommendation): once a box is opened, what was inside is public for every outcome.

- **The open Act names it.** Its payload gains `inside` (`{card}` or `{gear}`) and `how`, and `did` gains `'given'`. So
  it becomes `{box, did: 'landed' | 'returned' | 'given', how, inside, gift, why}`. A Move that went back is named too,
  which #1279 kept between the author and the giver. That makes `my_returned_gifts` redundant, so it retires, and so does
  the author's read of it (`returnedGifts`, `LogData.gifts`). The PR's open design question 1, whether the author's log
  names a returned card, is answered by this: it does.
- **It is told first, to both.** The wrap form says that once the box is opened, everyone can see what was inside. The
  author's box says the same beside Open. Making the contents public shows that the giver held the item (a private fact
  of the wardrobe and the hand). The giver makes that public by choosing to wrap, as a reveal does ("A response never
  proves a private fact"). Once the author has opened, that their account received it is public too. A mask that later
  wears the same rare hat is a clue from public play, never proof, which the cosmetics design already allows.
- **The opened box keeps its mark.** #1279's Lens already keeps an opened box as an ended row, so the room can still
  react to it. It is a Pepperoni play settled by its reactions. Its note becomes, in the glass's plain voice:
  - "Opened by {author}, {ago}: it held {Card}, played on this post."
  - "Opened by {author}, {ago}: it held {Card}, which could not land: {why}. It went back to {giver}."
  - "Opened by {author}, {ago}: it held {Card}, given to {author}."
  - "Opened by {author}, {ago}: it held {Gear}, given to {author}."
  A sprung Move also draws its own tab, as any play does. The engine reads the names from the instance's cards and gear.
  It names no card or item itself.

Weighed: public except a returned Move (two sources of truth for one fact); only the author sees what was inside (the
room could not see what it was reacting to).

## 5. What the post shows at the open

**Decided** (the owner chose the recommendation): the reveal, then the box leaves.

- The author's unwrap lifts the item out of the box. A given card shows its face, gear shows its default view, and a
  sprung Move lands and draws as itself, as now. One line goes under it: "You got {Card}. It's in your hand." or "You got
  {Gear}. It's in your wardrobe."
- Then the box leaves the post and frees its effect slot, as #1279 does. The mark stays, and the Lens keeps the record
  (section 4). A reader who was not watching finds it from the mark.
- Reduced motion shows the item at once, with no lift.
- In a moment or in History, the box is drawn as it was then, with no control, as #1279 draws it.

Weighed: an emptied box that stays under the post for good (it takes room on the post forever); a reveal that stays for
a day (a timer for a picture the Lens already keeps).

## 6. The logs

Each player's log stays true ("The fiction may lie; the log never does"), and it names only what that player may know.

- **The author**, on the open. "You opened a present": "You opened a present from {giver} on {post}: it was {Card},
  and it's in your hand now." The same with gear and "your wardrobe". The sprung and returned rows stay as #1279 has them,
  and a returned row now always names the card, read from the open Act.
- **The giver.** The wrap row names what they wrapped and how ("You wrapped {Card} to give in Present For You", "You
  wrapped {Gear} in Present For You"), with what comes back: "If an admin ends the box, it comes back to you. Nothing
  comes back for a box left unopened." On the open, "Your present was opened": "{author} opened your present on {post}:
  {Card} landed." / "…: {author} got your {Card}." / "…: {author} got your {Gear}." The return row stays as built.
- **#1288 is fixed here**: the giver's line is read from the box's own ledger row and the open Act, which is public and
  now carries the whole outcome. No ledger row is added for a landing, and `card_held` does not move.
- **No new alert.** A giver's alert on an open would be a new value in a closed list (`ALERT_KINDS`), which takes two
  releases (`docs/plans/2026-11-27-release-order-design.md`). The log carries it. It is left open (section 10).

## 7. Mod Bots

**Decided** (the owner chose the recommendation): a Mod Bot still never gives a box. A present from The System would make
an item from nothing, which is a reward in The System's fixed list of choices and a question of the economy. It is open
for a design of its own (section 10).

## 8. Ways out

| State | Way out |
|---|---|
| An unopened box holding gear | The author opens it (the copy goes to their wardrobe); an admin ends it (the copy goes back to the giver, unworn) |
| An unopened box holding a card to give | The author opens it (the card goes to their hand); an admin ends it (the card goes back to the giver's hand) |
| A copy worn and wanted in a box | The giver takes it off on the dress-up page; the form lists only free copies and says so |
| A given item received | Nothing to escape: holding it is a reward, as a found item is |
| A Move to spring | As #1279 |

## 9. The masks

- **Box and price.** The box's Act and payload carry no hint of the contents, as in #1279. A give box and a spring box
  cost the same 1.50 to the public eye. A sprung Move's own price is in the giver's ledger alone.
- **The wrap's refusals** ("You hold no free {Gear}", "{Card} is out of print, so it can't be given") come from the
  caller's own hand and wardrobe. Only the caller can trigger them, and they tell the caller what they already know.
- **The form's wardrobe** is `my_wardrobe`, the caller's own.
- **The open Act names what was inside**, which both players were told before acting (section 4). Nothing else becomes
  public. No other holding of either player shows, and neither does how many copies the giver had left.
- **Timing.** `open_gift` for a given card or gear adds rows only. It takes the locks #1279 takes (the opener's account,
  the post, the box, its `gift_box` row) and never the giver's account, so the open's time does not wait on what the
  giver is doing.
- **The gear wrap's lock** is the caller's own account's outfit lock, so it waits only on the caller's own wear.

## 10. Open

- **A Mod Bot's present**, from a fixed list the instance names, with a cap and no Aura: a design of its own.
- **An alert to the giver** when their present is opened, over two releases.
- **The art for the reveal**: the item's own picture is used. A ribbon or a burst behind it is the owner's call in review.

## 11. The layers

- **Engine:** `gift_box.how` and `.gear`; the gear ledger's rows out and in; the card ledger's `given`; the wrap in
  `place_cast` and `play_card`; `open_gift`'s third outcome and `inside`; `reverse_card`'s gear return; `giftProblem` and
  `giftChoices` by `how`; `ConfigFormProps.wrap`'s wardrobe and `how`; `CardPlay.opening`; the Lens's opened words; the
  log rows. None of it names a card, an item or an instance.
- **Instance:** Present For You's form, effect and reveal, its words (summary, hint, describe, the form, the post's lines).
  The cards' and gear's names and art come through `Instance.cards`, `Instance.gear` and `InstanceUi.gear` as now.

## 12. A busy instance

A wrap adds one `gift_box` row and at most two ledger rows. An open adds one Act and at most one ledger row, plus a sprung
landing's own reads. `gear_held` becomes a signed count over the account's own rows, which the `(account)` index already
reaches. The Lens reads the open Act where #1279's `cardEnds` already reads it. The giver's log reads the opens of the
boxes on its own page, batched by page through `cardEnds`, a read that is public. Nothing here grows with players,
characters or Acts beyond the rows each box writes.
