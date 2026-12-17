Record, written 2026-12-17.

# The guide's rewrite and a card browser: design

## 1. The ask

The owner, 2026-12-17, with a rewrite of the welcome letter and the Strategy Guide: "I have some rewritten copy, most
substantially the Strategy Guide, from which I have cut quite a bit which I believe speaks for itself. Open to feedback
especially if I am claiming anything outright untrue. Most notable is the removal of the giant table of every Card,
which is just not really sustainable. I think this should be given a more substantial UI: the same modal as opened by
the vending machine info icons, but accessed from a format that shows all cards. Maybe a fan format, like the mobile
hand, with a search bar to filter the results? This will need a visual prototype."

The prototype is `docs/research/2026-12-17-card-browser/` (`card-browser.html`): every card's real face, a fan and a
grid, search, chips and the info dialog.

## 2. The copy

The owner's text is kept as written, with these changes, each checked against the code on 2026-12-17 and agreed by the
owner ("You can correct spelling/grammar and also whatever other logical issues you found"):

| The draft said | The code | The guide now says |
| --- | --- | --- |
| A Heel "is hurt by bored positive ones" | No quadrant is bored and positive; a Heel is hurt by Calm (`instances/divided-world/classes/heel.ts`) | "hurt by calm positive ones (Calm)", and each quadrant named as the picker names it |
| Reversals "spring when other characters interact with your post" | A set card springs on a card cast on its post, or for Hall Pass a Mod Bot's visit; reactions, replies and quotes never spring a Reversal (`engine/rules/cards.ts`) | "set face-down on your own post, and they spring when somebody plays a card on it" |
| The Boss can "create or destroy entire boards" | No move destroys a board; `mergeBoard` closes one and keeps it (`engine/system/moves.ts`) | "create, rename or merge entire boards" |
| "removal of offending content and/or permanent IP bans" | No address is stored; an admin hides a post (append-only) and suspends or bans an account (`supabase/migrations/0340_conduct.sql`) | "up to and including hiding the content and banning the account" |
| A face-down card is "hidden from everybody except the player who set it" | The guide never claims more privacy than the game gives (gabe.md, section 5) | "hidden from every other player" |
| A reveal goes away if you "Turn to a different class, and keep that one a secret" | The profile drops a reveal only after an announced Turn; a silent Turn leaves it up, dated (`engine/ui/profile/Profile.tsx`) | "announce a Turn to a different class, and keep that one a secret", and a sentence on the silent Turn |
| A reveal "can be done at any time between Turns" | Once while a class is held (`supabase/migrations/0147_reveal_once.sql`) | "on its own at any time, once for each class a character holds" |
| "an ink brush to add more goop back to a Whoops! spill" | Only the post's author has Write in ink (`instances/divided-world/cards/whoops/Effect.tsx`) | "... spill on your own post" |
| The Report button "summons a visit on demand" | A Mod judges a report and may dismiss it or turn it on the reporter (`supabase/migrations/0107_reports.sql`) | "calls a Mod Bot over to take a look" |
| A ban: "can't post or play any cards" | It also stops reacting (`supabase/migrations/0104_warn_bar.sql`) | "can't post, react or play any cards" |
| Gimmicks go on "your own post or character" | Also a thread your own character started | "your own post, thread or character" |
| "six", "three", "21 days", "1 day", "three months", "six orbs", "16" | Every number is a setting marker (CLAUDE.md, gabe.md section 5, `tools/check-guide.mjs`) | `{{setting:…}}` markers; "these emoticons" for the grid's count, which no setting holds |
| "has two halves", "the one or two reactions" | The check refuses a fraction, and a number beside "reactions" | "is split down the middle", "the reaction or two" |
| "After nine years" | The check refuses a number beside a unit word | Kept: the owner's reference to Team Fortress 2's developer commentary ("that can stay in as an exemption", 2026-12-17), so the whole sentence joins the check's `KEPT_SENTENCES`, which now spare a kept sentence from the retyped-number rule as well as the fraction rule; the same words in any other sentence still fire |
| "Pronobluns", "It take place", "..", `[Turn](#turn)` | A typo, a slip, a stray, an anchor that names no section | "pronouns", "It takes place", removed, `#turns-and-reveals` |

Kept on the owner's word: "Everyone else here is super lame" (a joke every reader is told, so it mocks nobody), "hold
cards for ransom" (the Boss's `pullSlot`, a card's slot pulled until a demand is met), and "Stay safe, Gabe" closing
the Introduction where the guide used to end on "Have fun".

The staff's section keeps both passages (`kayfabb:if system-on` and `system-off`): the owner's text is the system-on
passage, and the system-off one is the guide's sentence as it stands, so the guide is true with the staff switched off.
Its four parts (the Boss, Mod Bots, Rules, Reports) are third-level headings inside the passage, since a second-level
heading may not stand inside one.

The welcome letter is the owner's new one. The guide no longer opens with it (its first section is the Introduction),
so the welcome page's line "this letter is the first section of the Strategy Guide" goes, and the guide's lede ("How
the game works, from the people who made it...") is cut from the engine. The voice guide's reference sample stays as a
sample; its sentence saying the intro post is split into the welcome letter and the first Updates post becomes past.

## 3. The card browser

### 3.1 Where it lives (decided: its own glass page)

The Guide tab gets two pages, as Market has the Vending Machine and the Trading Post: **Strategy Guide** at `/guide`
and **Cards** at `/guide/cards`. The guide's Cards section shows a door where the table stood (the `cards` marker now
draws it): a small fanned stack of faces, "Every card in the game", and a button to the page. The Vending Machine has
an "Every card" link beside its wallet.

Weighed: an overlay over the guide or the machine (no address to link, and its info dialog would stack on it); the
browser inline in the guide (a search and a fan in the middle of prose). A page has an address, a back button, and a
query a player can paste into a thread.

### 3.2 The layout (decided: B)

On the desktop board (`useBoard().board === 'main'`), a grid of faces at the hand's fan size (150px), in rows. On the
phone board, the phone hand's swipe row (`engine/ui/cards/arc.ts`'s `swipe*` helpers, `SWIPE_STEP`), the middle card
upright and larger, its name, flavor, kind and rarity and its one-line summary under the row, with the previous and next
buttons and a slider. A press on the middle card, or "Read the whole card", opens the info dialog; a press on another
card brings it to the middle.

Weighed: the fan on both (the owner's first idea; at 57 cards it shows one at a time, a fine way to look at a card and
a slow way to find one); both with a toggle (two layouts to keep for one job).

### 3.3 Which cards (decided: all, out of print marked)

Every card in `instance.cards`, sorted by name, in print or not. A card out of print (`inPrint`, `engine/rules/cards.ts`)
says so on its face's label and in its dialog. A chip, **Hide out of print**, is drawn only while the instance has an
out-of-print card. A face the instance no longer has (`CardFace.unknown`, a withdrawn card) is never listed.

### 3.4 The finder

A search box ("Search the cards") and chips: Flavor (each alignment), Kind (each way of playing a card the instance's
cards have, in the instance's words), Rarity (each rarity a card has), On sale, and Hide out of print. Within a group the
chips widen (any of them); across groups they narrow (all groups). A search matches every word typed, case-blind and
punctuation-blind, against a card's name, flavor, kind, rarity and words; a card whose name holds every word stands
first. A status line says how many cards are shown of how many. With none shown, the page says "No card matches." and
offers **Show every card**, which clears the search and the chips.

The finder's state lives in the page's query, written as it changes, replacing the history entry:
`/guide/cards?q=splat&flavor=salty&kind=cast&rarity=rare&sale=1&print=1`. A query value the instance does not have is
dropped, so a stale or hand-typed link opens a narrower or a full view, never an error. #1852 asks whether the hand
takes the same finder later; `finder.ts` is written to be shared.

### 3.5 The info dialog

The Vending Machine's card info (`engine/ui/vending/Vending.tsx`, the `aboutItem.face` branch) moves into one
component, `CardInfo`, used by both screens. In the machine it is as today: the kicker "Slot E1 · Move", the price.
In the browser the kicker is the card's kind and rarity, and the dialog steps to the previous and next card shown.

Its price line reads the machine's live slots (`useMachine`, `priceWords`): a price ("1.00 to buy", "· more to play on
a long post" where it applies), "Sold out", or "Not on sale". For a card not on sale or sold out, it adds the packs that
can draw it, by the packs' own rules (`packOdds` for a pack that rolls, `contents` for a fixed one): "Not on sale · in
the Booster", "Sold out · in the Starter Pack or the Booster". An out-of-print card says "Out of print" and no packs.

### 3.6 What it does not do

It does not show what the reader holds: that is the reader's own and harmless, but it belongs with #1852's question
of the hand's finder, and it would make the page a second hand.

## 4. The rules

- **The layers.** All engine: the page, the finder, the dialog, the door and the link. The instance gives the cards,
  the packs and their names as today. The copy of section 2 is the instance's (`instances/divided-world/guide/`,
  `ui/onboarding.ts`); the browser's words are the glass's plain ones, never Gabe's.
- **The masks.** The page reads the instance's card list, the packs' rules and the machine's public slots. Nothing in
  it is computed from a private fact; it does not read the hand.
- **Ways out.** It adds no state. An empty result names its way out (Show every card), and a query that names nothing
  falls back to more cards, never to an error.
- **A busy instance.** The page's cost grows with the instance's cards, not with players. At a few hundred cards the
  grid lazy-loads its faces (`loading="lazy"`) and the phone row draws only the cards in view and two beyond, as the
  hand does (`engine/ui/cards/Hand.tsx`). The finder is a filter over an array of at most that many, per keystroke.
- **Accessibility.** The grid is a list of buttons, each named as the hand names a card (`cardLabel`); the phone row
  is the hand's row, keyboard-turnable; the chips are toggle buttons in labelled groups; the status line is polite live
  text; the dialog is the glass's `Overlay`, returning focus to the card that opened it.

## 5. Open

- None. The hand's finder is #1852.
