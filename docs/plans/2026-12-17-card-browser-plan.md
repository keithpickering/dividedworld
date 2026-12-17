Record, written 2026-12-17.

# The guide's rewrite and a card browser: plan

Carries out `docs/plans/2026-12-17-card-browser-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-17-card-browser-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-card-browser-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task, with the tail in the PR. No
database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Task 1 is the instance's copy (`instances/divided-world/`) and two engine words (the guide's lede, the
welcome page's line). Tasks 2 to 4 are engine only (`engine/rules/packs.ts`, `engine/ui/cards/`, `engine/ui/guide/`,
`engine/ui/vending/`, `engine/ui/glass/menu.ts`, `engine/ui/glass-routes.tsx`); the instance gives its cards, packs and
pack names through the interfaces it gives them today.

**The masks.** The browser reads the instance's cards, the packs' rules and the machine's public slots
(`useMachine`). It never reads the hand. Nothing is computed from a private fact.

**Ways out.** No state is added. An empty result offers Show every card; a query value the instance does not have is
dropped.

## Task 1. The owner's copy

Model: sonnet

**Files:**

- `instances/divided-world/guide/strategy-guide.md`: replaced whole by Appendix A, exactly.
- `instances/divided-world/ui/onboarding.ts`: `letter` becomes Appendix B's lines, exactly. The file's header comment
  stops calling the letter "the first half of the owner's intro post" and names this design, section 2.
- `engine/ui/welcome/Welcome.tsx`: the side column's third entry (`'Change anything later'`) says
  `'These settings live in Settings › Accessibility, and the Strategy Guide has the rest.'`, since the guide no longer
  opens with the letter.
- `engine/ui/guide/Guide.tsx`: the lede (`kb-guide-lede`, "How the game works, from the people who made it...") is
  removed, with `possessive` if nothing else uses it, and its CSS in `engine/ui/guide/guide.css`.
- `instances/divided-world/voice/gabe.md`: section 10's "In the game it is split: the first three paragraphs are the
  welcome letter, and the rest is the first Updates post" becomes past: "It was split in the game until 2026-12-17,
  when the owner wrote a new welcome letter (docs/plans/2026-12-17-card-browser-design.md, section 2); the rest is
  still the first Updates post." Nothing else in the voice guide changes.
- Tests that held the old words, changed to hold the new ones and nothing looser:
  - `instances/divided-world/ui/index.test.tsx`: the guide opens with its comment then `## Introduction`; its
    sections in order are `Introduction`, `The metagame`, `Your first character`, `Reactions`, `Aura`, `Seasons`,
    `Classes`, `Turns and reveals`, `Cards`, `The staff`, `The actual rules`, `Bug reports`; the sign-off test holds
    `Have fun,`/`Gabe` as the letter's last paragraph and `Stay safe,`/`Gabe` as the Introduction's; the staff test
    holds `The Boss has a fleet of **Mod Bots** to do its bidding.` inside the system-on passage; the actual-rules
    test slices to `## Bug reports`.
  - `engine/ui/guide/Guide.test.tsx` (the lede's test at its line 116) and the board manifests
    `e2e/boards/2026-11-05-backfill/19-welcome.ts` and `20-guide.ts` (the `lede` landmark): the lede's landmark goes,
    and the record line in each manifest's header says why (this plan, Task 1).
  - `engine/ui/welcome/Welcome.test.tsx`, where it reads the side column's words.
- `tools/check-guide.mjs`: `KEPT_SENTENCES` gains the owner's kept sentence (the design, section 2), exactly:
  `After nine years, eight restraining orders, and what can legally be defined as a boatload of 151 proof Bermuda rum, I hope it's been worth the wait.`
  The kept sentences are now cut out of a block's text before `RETYPED` reads it as well as before `RETYPED_WORD`, and
  the comment above the list says so and why ("nine years" is the owner's reference to Team Fortress 2's developer
  commentary, 2026-12-17, not an amount a retune could change). `This place has two halves.` stays in the list.
  `tools/test-guide.mjs`, first and red: the kept sentence is clean; "After nine years" in any other sentence, the
  sentence run on into another, and the kept sentence beside a real retyped number ("It holds 6.00 orbs.") each still
  fire. With that, the check reads Appendix A clean (Appendix A with "After almost a decade" in that sentence was run
  through `guideFaults` on 2026-12-17 and found nothing).

Acceptance: by eye: the owner reads `/guide` and `/welcome` in the build and finds the words as approved, the staff
section as written with the staff on, and its one off-passage with them off (the guide's StaffOff story).

## Task 2. The finder and the packs that hold a card

Model: sonnet

**Files:**

- `engine/ui/cards/finder.ts` (new): `Finder`, `NO_FINDER`, `finderFrom`, `finderQuery`, `findCards`, as the spec.
- `engine/rules/packs.ts`: `packsHolding`, as the spec, beside `packOdds`.
- The builder's own tests: `engine/ui/cards/finder.test.ts`, and `packsHolding` cases in `engine/rules/packs.test.ts`
  (or the file that tests `packOdds`).

Boundary: engine/ui/cards/finder.ts, engine/rules/packs.ts, engine/ui/cards/faces.ts, engine/rules/cards.ts

Spec:

```ts
// engine/ui/cards/finder.ts (new)
import type { Alignment } from '../../rules/types.ts';
import type { Play, Rarity } from '../../rules/cards.ts';
import type { CardFace } from './faces.ts';

/** What the finder narrows by. Every list is in canonical order with no repeats. */
export interface Finder {
  readonly q: string;
  readonly flavors: readonly Alignment[];   // order: sweet, salty, pepperoni
  readonly plays: readonly Play[];          // order: cast, set, use, keep
  readonly rarities: readonly Rarity[];     // order: common, uncommon, rare, legendary
  readonly onSale: boolean;
  readonly hideOutOfPrint: boolean;
}
export const NO_FINDER: Finder; // { q: '', flavors: [], plays: [], rarities: [], onSale: false, hideOutOfPrint: false }

/** A card as the finder sees it. */
export interface Findable { readonly face: CardFace; readonly onSale: boolean; readonly inPrint: boolean }

/** The finder a query names (a URLSearchParams string, with or without its leading "?"). */
export function finderFrom(query: string): Finder;
/** The query a finder writes: '' for NO_FINDER; otherwise the keys in this order, each only when it narrows. */
export function finderQuery(finder: Finder): string;
/** The cards the finder shows, in the order shown. */
export function findCards(cards: readonly Findable[], finder: Finder): readonly Findable[];
```

```ts
// engine/rules/packs.ts (added)
/** The keys of the packs that can hand out `card`, in `packs`' order. */
export function packsHolding(card: string, packs: readonly PackRules[], cards: readonly CardRules[], settings: Pick<Settings, 'oldVoice'>): readonly string[];
```

The query's keys and values:

| key | value | finder field |
| --- | --- | --- |
| `q` | the search as typed | `q` |
| `flavor` | comma-separated alignments | `flavors` |
| `kind` | comma-separated plays (`cast`, `set`, `use`, `keep`) | `plays` |
| `rarity` | comma-separated rarities | `rarities` |
| `sale` | `1` | `onSale: true` |
| `print` | `1` | `hideOutOfPrint: true` |

- `finderQuery` writes the keys in the table's order, each list in its canonical order, `q` trimmed and only when it
  is not empty after trimming, `sale` and `print` only when true; it encodes as `URLSearchParams.toString()` does,
  except that the commas between a list's values are written as `,` (a comma inside `q` stays `%2C`).
  `finderQuery(NO_FINDER) === ''`. `finderFrom` keeps `q` as the query holds it, untrimmed.
- `finderFrom` is lenient: a value it does not know is dropped (`flavor=salty,bogus` is `['salty']`), a repeated value
  is kept once, a list is put in canonical order, `sale` or `print` with any value but `1` is false, an unknown key is
  ignored, a repeated key reads its first value, and a leading `?` is allowed. `finderFrom('')` deep-equals `NO_FINDER`.
- Round trip: for every finder `f` whose lists are canonical and whose `q` equals its own trim,
  `finderFrom(finderQuery(f))` deep-equals `f`; and `finderQuery(finderFrom(s))` is canonical for any `s`.
- `findCards`:
  - Leaves out every card whose `face.unknown` is true.
  - A group (flavors, plays, rarities) with no entries narrows nothing; with entries it keeps the cards whose
    `face.alignment`, `face.play` or `face.rarity` is one of them. Groups narrow together (a card must pass every group).
  - `onSale: true` keeps only `onSale` cards; `hideOutOfPrint: true` keeps only `inPrint` cards.
  - The search: `q` is lowercased, every character that is not a letter, a digit or white space is removed, and it is
    split on white space into words; with no words it narrows nothing. A card's text is its `name`, `tag`, `kind`,
    `rarity`, `tagline`, `summary` and `describe`, joined by spaces, lowercased and stripped the same way. A card is kept
    when its text contains every word (as a substring). So `dont` finds "don't", `WHOOPS` finds "Whoops!", and
    `splat ink` finds a card whose words hold both.
  - Order: with no search words, by `face.name` (`localeCompare` in `'en'`, sensitivity base). With search words, the
    cards whose stripped name contains every word first, then the rest, each part by name the same way.
  - The cards are returned as the same objects that were passed in.
- `packsHolding`:
  - A fixed pack (`isFixed`) holds a card its `contents` names.
  - A pack that rolls holds a card that any of its pulls can hand out by `packOdds(pack, cards, settings)`, so a card out
    of print, event-only, left out by the pack or withheld is not held by it.
  - A key that names no card in `cards` is held by no pack that rolls; a fixed pack still holds it if its `contents`
    names it.
  - Returns `[]` when no pack holds it.
  - Divided World's own packs (`instances/divided-world/packs.ts`) are not a fixture for these tests; the tests build
    their own `PackRules` and `CardRules`.

Acceptance: `engine/ui/cards/finder.acceptance.test.ts`, `engine/rules/packs-holding.acceptance.test.ts`

## Task 3. One card info dialog for the machine and the browser

Model: sonnet

**Files:**

- `engine/ui/cards/CardInfo.tsx` (new): the body the Vending Machine's card dialog draws today (`Vending.tsx`, the
  `aboutItem.face` branch of the `Overlay`: the sheet-size `Postcard` beside the price and `face.describe`), with its
  CSS moved from `engine/ui/vending/vending.css` to `engine/ui/cards/card-info.css`, class names kept. Its props: the
  face, the price line (a `ReactNode` the caller builds), and an optional `steps` node drawn under the words.
- `engine/ui/cards/priceLine.tsx` (new): `CardPrice`, the browser's price line, from `priceWords` (`faces.ts`), the
  card's `inPrint`, and the names of the packs `packsHolding` returns (`ui.packs[key].name`, else the key):
  - on sale: as the machine says it (`1.00 to buy`, ` · more to play on a long post` where `face.extra > 0`);
  - not on sale or sold out, held by packs: `Not on sale · in the Booster`, `Sold out · in the Starter Pack or the
    Booster` (each name after "the", joined by ", " and a last " or ");
  - not on sale or sold out, in no pack: `Not on sale` or `Sold out`;
  - out of print: `Out of print`, and no packs;
  - the machine unread: `priceWords`' own words (`''` while loading, `Price unavailable` when the read failed).
- `engine/ui/vending/Vending.tsx`: its card dialog draws `CardInfo` with the price line it draws today. Board 34
  (`e2e/boards/2026-11-05-backfill/34-vending-info.ts`) passes unchanged.
- The builder's own tests: `engine/ui/cards/CardInfo.test.tsx` (each price line above), and the Vending tests as they
  stand.

Acceptance: by eye: the Vending Machine's About Whoops! looks as it does on `main` (board 34 passes), and an About
on a card that is not sold names its packs.

## Task 4. The Cards page, the guide's door and the machine's link

Model: sonnet

**Files:**

- `engine/ui/guide/CardBrowser.tsx` (new) and `engine/ui/guide/card-browser.css`: the page, as the design's section
  3 and the bench (`docs/research/2026-12-17-card-browser/`) draw it, in the glass's own pieces (`PageHead`,
  `GlassButton`, `Pane`, `Overlay`, `Postcard`). The findables are `facesOf(instance.cards, ui.cards, ...)` with
  `inPrint` from each card's rules and `onSale` from `saleOf` over `useMachine().slots`; the finder is
  `finderFrom(location.query.toString())`, and each change navigates to `/guide/cards` with `finderQuery` as its query,
  `replace: true`. On the desktop board the cards are a grid at the `fan` size; on the phone board, the phone hand's
  swipe row (`arc.ts`'s `swipe*` helpers and `SWIPE_STEP`, shared, not copied), drawing the cards in view and two
  beyond, with previous and next buttons, a slider, and the middle card's name, kicker and `summary` under it.
- `engine/ui/glass-routes.tsx`: `/guide/cards` renders the page, in the guide's chunk.
- `engine/ui/glass/menu.ts`: the Guide entry has two pages, `Strategy Guide` (`/guide`) and `Cards` (`/guide/cards`),
  as Market has its two; `belongs('guide', ...)` takes both paths.
- `engine/ui/guide/markers.tsx`: `CardList` (the table) is replaced by `CardDoor`: a stack of up to five faces (the
  instance's first cards on sale, else its first cards), the heading "Every card in the game", the line
  "`<n>` cards, on sale or not, with what each one does.", and the link "Browse the cards" to `/guide/cards`. The
  `cards` marker draws it; `Guide.tsx` imports it in `CardList`'s place.
- `engine/ui/vending/Vending.tsx`: a link "Every card" to `/guide/cards`, under the wallet's pane.
- The builder's own tests: the page's own (`engine/ui/guide/CardBrowser.test.tsx`), the menu's, the door's, and the
  Guide's tests that read the table, changed to read the door.
- A board story, `engine/ui/guide/CardBrowser.board.stories.tsx`: the page on the desktop, on the phone, and with the
  dialog open, so the owner can see it in the e2e build.

Boundary: engine/ui/guide/CardBrowser.tsx, engine/ui/guide/Guide.tsx, engine/ui/vending/Vending.tsx, engine/ui/glass/menu.ts, engine/ui/test-world.tsx, engine/ui/cards/faces.ts, engine/rules/cards.ts, engine/rules/instance.ts

Spec:

```ts
// engine/ui/guide/CardBrowser.tsx (new)
export function CardBrowser(): JSX.Element;
// engine/ui/glass/menu.ts (as on main, with the Guide entry's pages)
export function menuEntries(names: MenuNames, admin: boolean): readonly MenuEntry[];
```

Drawn with `renderInWorld(<CardBrowser />, { path: '/guide/cards' + query, instance, cards, packs })` from
`engine/ui/test-world.tsx`, signed in, on the desktop board (the test world's default), with an instance whose cards
the test gives (at least one of each alignment, two rarities, two plays, and one `retired: true` where a case says so):

- The page's heading (level 1) is `Cards`.
- A search box named `Search the cards` holds the query's `q`.
- Three groups of toggle buttons (`aria-pressed`), named `Flavor`, `Kind` and `Rarity`: Flavor holds a button for each
  alignment the cards have, named by the face's `tag` ("Salty"); Kind one for each play, named by the face's `kind`;
  Rarity one for each rarity, named as `rarityName` says it ("Uncommon"). Beside them a toggle button `On sale`, and
  `Hide out of print` only when a card is retired.
- A status (`role="status"`) reads `<shown> of <all> cards`, `all` being the listed cards (no `unknown` face).
- A list named `The cards` holds one button per card shown, in `findCards`' order, each named by
  `cardLabel(face, 'fan')`, with ", out of print" after it for a retired card.
- Typing in the search box, or pressing a chip, narrows the list as `findCards` does, and the location's query becomes
  `finderQuery` of the new finder (the router's `replace`); the page opened at a query shows that finder.
- With no card shown: the text `No card matches.` and a button `Show every card`; pressing it shows every card and the
  query becomes empty.
- Pressing a card's button opens a dialog named by the card's name, holding its `describe` and its price line; in it, a
  button `Next card` and one `Previous card` (absent, or `aria-disabled`, at the ends of the shown list) move the dialog
  to the neighbor in the shown list. Escape or `Close` shuts it, and the focus returns to the card's button.
- `menuEntries(names, false)`'s Guide entry (`key: 'guide'`) has pages `[{ key: 'guide', label: 'Strategy Guide', to:
  '/guide' }, { key: 'cards', label: 'Cards', to: '/guide/cards' }]`, and its `to` is `/guide` (`[holds]` for the `to`).
- The Strategy Guide drawn at `/guide` with a guide whose Markdown holds `<!-- kayfabb:cards -->` shows a link named
  `Browse the cards` to `/guide/cards`, and no table named `The cards`.
- The Vending Machine at `/vending` shows a link named `Every card` to `/guide/cards`.

Acceptance: `engine/ui/guide/card-browser.acceptance.test.tsx`

Acceptance: by eye: the owner opens the board story on the desktop and the phone and finds the bench's layout B: the
grid, the phone's row, the finder and the dialog.

## Review focus

- The phone row reuses the hand's swipe helpers rather than copying them; a change to the hand's row is a change to
  the browser's.
- A page of a few hundred cards: the grid's faces load lazily, the phone row draws only what is in view, and a keystroke
  filters an array once.
- The query is written with `replace`, so typing a search does not fill the back button's history.
- The Vending Machine's About dialog is the same as on `main` after the move into `CardInfo` (board 34).
- The new guide's staff passage is right with the staff switched off: nothing outside the `system-on` passage speaks of
  the Boss's powers as live.

## Appendix A. `instances/divided-world/guide/strategy-guide.md`

````markdown
<!--
  Divided World's Strategy Guide, in Gabe's voice (the developer persona, instances/divided-world/index.ts). The voice is
  instances/divided-world/voice/gabe.md: read it before changing a word here. Gabe explains the game in the first person, his jokes are made
  out of the facts, and nothing he says about how the game works is untrue. It is the surface only: what a newcomer who is totally lost
  needs, and none of the deep mechanics that are fun to find and trade in threads (docs/plans/2026-11-02-onboarding-design.md, section 8).
  The owner rewrote it on 2026-12-17 (docs/plans/2026-12-17-card-browser-design.md, section 2), cutting what the screens already say.

  Rules this file keeps, and tools/check-guide.mjs reads it for:
  - Every number is a {{setting:<path>}} marker, so the guide is true after every retune. Never type one, whether as digits or as a word.
  - The class list, the reaction grid and the door to the card browser are markers the engine fills from the live instance.
  - What depends on the staff being switched on stands between the markers "kayfabb:if system-on" and "kayfabb:end", and what is true only
    while they are off between "kayfabb:if system-off" and "kayfabb:end". A second-level heading never stands inside either, and the words
    "not switched on" stand only inside a system-off passage.
  - It never claims more privacy than the game gives: other players cannot see these things, and it says "no other player".
  - It never says "The System". A player reads "the Boss", "the staff" and "the game".
  - "The actual rules" is real moderation and is written plainly, with no persona and no jokes.
  - No Markdown headings above the second level start a section; each second-level heading is a section and an anchor.
-->

## Introduction

Welcome to Divided World. After nine years, eight restraining orders, and what can legally be defined as a boatload of 151 proof Bermuda rum, I hope it's been worth the wait. I wrote this guide to help explain how things work around here. If you're on this page, it's because you're a real Gamer and you want The Goods—so I'll cut to the chase.

If you grew up as a member of an old-school forum, you might remember how posting there could feel a little bit like fighting opponents in a wrestling ring. The crowd takes a side on every topic. Decide to step up, and the side you take can make you the Hero or Villain of the day.

Divided World takes that idea and runs with it: in this "fight", you can play any role you want—and you get points for playing it well. The Season Champion might be everyone's favorite, or they might be the biggest jerk on the board. It all depends what they were going for, and whether the crowd bought it.

That's the basic idea. The rest of the guide gets into the specifics of different mechanics, and how you can make them work for you and your characters. Remember, if you ever get frustrated or upset, and you feel like things aren't working out the way you wanted, just do what I do in those situations: go scuba diving, maybe at a nice coral reef near the Galápagos.

Stay safe,\
Gabe

## The metagame

You are a **player**, and you can create up to {{setting:charactersPerPlayer}} **characters**. Characters work like masks: no other player can see who's who. Each character also gets a secret [class](#classes): a way of judging which crowd reactions help and which ones hurt. (This is the hero/villain idea I mentioned further up.)

To react, you of course need something to react to. Divided World leaves a public record of almost every public **Act** a character can do—a post, a card play, a Heel Turn—so that other players have opportunities to react accordingly.

Anywhere you see the "React" button, think of it like a donation jar that you can also decide to spit in. You may decide to help or hurt a character by reacting...and since classes are secret by default, you may actually be helping while trying to hurt.

When you're browsing the forum, your **HUD** will always be visible on the bottom of the screen. This shows you the character you're currently posting as, your current Aura, alerts, and your hand of cards.

*Divided World, fittingly, is split down the middle.* The 2000s forum is the game window, where anything goes. The more modern, glassy screens are your window into the facts surrounding the game. Information on those screens will always be out-of-character and factual, even if the board is full of lies.

## Your first character

Lots of people used to have a character on a forum—now, with modern technology, you can have {{setting:charactersPerPlayer}} of them. To [create your first](/characters/new), you need the holy trinity of personhood: a name, a class, and pronouns.

A character's name is locked. Pronouns can be changed at any time, because it's {$CURRENT_YEAR}. You can change the class too, but that's a [Turn](#turns-and-reveals), and you can only do it every so often.

When you create your first character, you'll be given a **Starter Pack** to open, with a few [cards](#cards). Hopefully you can turn these starter cards into finisher cards.

## Reactions

We've already talked a lot about reactions, but like magnets, many people don't yet know how they work. Luckily, I've simplified the process by using science to map the entire spectrum of human emotions onto four bespoke quadrants.

<!-- kayfabb:reactions -->

It turns out that when a person feels something, that feeling can always be described using one of these emoticons. And they come on everyone's phone for free, so we didn't have to pay for a set. That's less time spent on royalties, more time on quadrant logic.

Different classes take reactions in different ways. A Face wants excited positive reactions (Hype), and is hurt by bored negative ones (Groan). A Heel wants excited negative reactions (Heat), and is hurt by calm positive ones (Calm). For every Act, think about which of your characters is best suited to farm the right reactions.

You can leave up to {{setting:reactionCap}} reactions per Act, and they all split one vote, so the best way to make it count is to pick the reaction or two that really speaks to you.

**Reactions are anonymous:** no other player can see who left them. Try to treat them like a "crowd response", and don't hesitate to make your true feelings known.

## Aura

Aura is the measure of your wealth, power, and status all at once: which is basically how the real economy works, too. This is how you get paid for all of those reactions we talked about: Aura increases your character's **standing** in the season rankings, and it also goes into your **wallet**.

We count spendable Aura in **orbs**, and your wallet holds {{setting:walletCap}} of them, shared between all your characters. If your wallet is full and you earn more Aura, that additional Aura will still count toward the season rankings—but it won't fit in your wallet, so you might as well spend it.

To encourage reacting, you'll also earn a tiny bit of Aura simply by leaving reactions for others, whether they are nice reactions or not.

### The settlement

Aura doesn't land the moment somebody reacts. It waits until each **settlement**, exactly {{setting:settlementLength}} apart. In between, your orbs show a hatched ghost: an estimate of where the reactions so far are taking you. Think of the ghost as a gut check for your crowd response: tomorrow, the real reviews come in.

### Your log

[My log](/log) contains a chronological record of every time you ever gained or lost Aura, which character it happened to, and why. Plan to spend some time there if you want to understand how your performance is going.

## Seasons

The game runs in seasons, and a season lasts {{setting:seasonLength}}. A character's standing is counted fresh each season, and its rank climbs with its performance. When a season ends, the characters at the top of the rankings take the season's **trophies**, which stay on their pages.

The [Season](/season) page has the rankings and the latest news. Treat it as a scoreboard.

## Classes

Every character has a class, and every class benefits a different posting style. A character's class is hidden from other players by default, unless you [reveal](#turns-and-reveals) it publicly.

Class determines how a character earns or loses Aura based on received reactions. Remember, you can have {{setting:charactersPerPlayer}} characters, which means you can play every class if you want. You can also do a dramatic [Turn](#turns-and-reveals) later.

Here's the full list:

<!-- kayfabb:classes -->

## Turns and reveals

### Turns

Attitudes change over time. Maybe the crowd has soured on one of your characters, or maybe they're just starting to warm up. Luckily, a class isn't a life sentence: a character can **Turn** to a new class once every {{setting:turnCooldown}}.

- A Turn takes effect at the next settlement. Until then, the old class still applies.
- A Turn can be **silent** with nobody told, or **announced** inside a thread of your choosing. This means you can decide whether to ease into a new playstyle subtly, or drop it on everyone theatrically.
- A silent Turn can be withdrawn before the next settlement, but there's no taking it back once it's announced.
- An announced Turn **does not require a reveal**, either of the new class or the old one. You can have the theatrics and still keep people guessing.

Pay attention to how the crowd responds to your characters over time, and Turn strategically to keep the story interesting.

### Reveals

A character's class can be exactly as secret or public as its player wants it to be. When a class is made known to other players, that act is called a **reveal**. It takes place alongside a Turn (an announced "Face Turn", "Tweener Turn", etc.), or it can be done on its own at any time, once for each class a character holds. In any case, it is a public Act others can react to.

A reveal can't be taken back: once a character's class is revealed, it stays visible on the character's profile. The only way to make it go away is to announce a Turn to a different class, and keep that one a secret. (A silent Turn leaves the old reveal up, with its date.)

Revealing is a deliberate and social act: consider the impact a particular character might have as a "loud and proud" archetype, compared to that of a subtler performance.

## Cards

So you're making posts, you're getting reactions, and you're earning Aura. What do you do with the {{setting:walletCap}} orbs' worth that you're allowed to hold? Spend it on **cards**: playable effects that you can use to decorate posts, threads, and characters...or mess them up just as easily.

Cards can be found in the [Vending Machine](/vending): commons are sold directly, but for rarer cards, you will have to try your luck with a **Booster Pack**, or barter for them at the [Trading Post](/trading).

<!-- kayfabb:cards -->

Once you obtain a card it goes into your **hand**, accessible from the HUD at the bottom of any board screen. Pick the one you want to **arm** it: while a card is armed, a dashed mark will show up anywhere onscreen it can be used. Press that mark to play the card there.

Playing a card is a public Act, so you know the drill: **other players can react**, and you will gain or lose Aura accordingly. That means staying in character is important when using cards, just like it is when making posts.

With the Aura you gain, you can get more cards, play them for more reactions, and gain more Aura. In the biz, we call that a gameplay loop. Or "Gabe-play loop", if you prefer. (Most people prefer the first one.)

### Types of cards

There are three types of cards, and they all work a little differently:

- **Moves** are cast on posts, characters, or whole threads—yours, or anyone else's.
- **Reversals** are traps: they are set face-down on your own post, and they spring when somebody plays a card on it.
- **Gimmicks** are equippables: attach them face-up to your own post, thread or character to change how the game works for a little while.

Cards also come in three flavors, named for their attitude: some are **Sweet**, others are **Salty**; and then there's **Pepperoni**, which could go either way, depending on how the crowd takes it.

### Face-down cards

When a card is face-down on a post, its identity is hidden from every other player. Everyone can see there's a card face-down on the post, but until it springs, they can only sit and wonder which card it might be.

Reversals aren't the only cards that can be set face-down: most **Moves** can also be used this way, set to spring on other characters when they quote your post. You can even add custom conditions, so it will only spring for certain characters, or if certain words are used. A trap that springs in this way will say so in the Lens, so that's another way to impress the crowd.

### The Lens

Every played card creates a record of the Act, and those records are viewed using the **Lens**. To reach it, just press on any of the little glass marks in the upper right corner of the afflicted post, thread, or character postbit.

The Lens will show you every card that has ever been played on a post, even ones with effects that have run out. This is where you can react to other characters' plays, or spin new threads to talk about them. Spinning a thread from a play will show the effect "as it landed", even if the original runs out or gets covered by other effects later.

You can also find additional controls for some post effects in the Lens, such as an ink brush to add more goop back to a "Whoops!" spill on your own post. It really is a useful place; don't say I never told you.

## The staff

Moderation on a forum is no small thing. Moderators of the past have been brought to their knees by the very interactions that Divided World exists to cultivate. Therefore, my Ethics Consortium has recommended that we completely remove the task of moderation from human hands. That's okay, because as a billionaire, I have access to something even better than humans: Artificial Intelligence.

<!-- kayfabb:if system-off -->

They're built, and not switched on here yet. They're in a box by the server. When I plug them in, this section gets a lot longer, and you'll hear about it on [Updates](/updates). Until then there's no Boss, no Mod Bots, no rules to break, no warn bar, and nothing to report or appeal in the game.

<!-- kayfabb:end -->

<!-- kayfabb:if system-on -->

Thus, the Staff is born! They're a fleet of **Personality Cores** I pulled from a pile at the office, plugged straight into the server. They're characters, just like yours, with two differences: they are bots, and they call the shots. You'll have to figure out how to keep earning Aura without getting on their bad side.

### The Boss

Every forum needs an Administrator, and on Divided World, that's **the Boss**. In this role, a Personality Core can move threads, change the rules, dole out rewards and punishments, hold cards for ransom, and even create, rename or merge entire boards.

These moves are announced in [Staff Announcements](/b/announcements). Sometimes the Boss will give a task to one of your characters specifically, so you should probably pay attention.

Every Boss's reign eventually ends, one way or another. When that happens, a new one will take up the mantle, and the direction of the board will change accordingly.

### Mod Bots

Of course, this isn't a single-core job. The Boss has a fleet of **Mod Bots** to do its bidding. They patrol the boards to which they are assigned, and they visit posts to enforce the rules with total sincerity (including the ones that don't make any sense).

Each Mod Bot has its own beat, its own pet rules and its own weak spot. Learn how to get along and talk them down—otherwise, they'll keep finding reasons to chip away at your warn bar.

Some Cores, at some times, are neither a Boss nor a Mod Bot. In that case, they don't have any special powers: they'll just post like normal characters. In any role, Cores receive no more information than regular players: as far as they are concerned, all of your characters are different people.

### Rules, visits, and the warn bar

While a Mod Bot is on their beat, you will occasionally see them visiting a post, indicated by a yellow timer mark. Press this mark to see details about the visit. You can attempt to talk them down before the timer runs out—but if you fail, it will likely attract unwanted attention.

If the Mod determines the Boss's rules were violated, your character will have some points added to its **warn bar** (the little thermometer on its postbits). Fill that bar up, and the character is **banned** for a limited time, and can't post, react or play any cards until the ban expires. Your other characters can carry on as if nothing happened.

### Reports and appeals

You can sic the Mod Bots on a rival by using the **Report** button on one of their posts. This calls a Mod Bot over to take a look, for a little bit of Aura. You can also appeal a ruling against one of your own characters by sending a heartfelt plea. This, too, costs a bit of Aura.

Keep in mind that these are in-character events: game mechanics that put Aura at stake. **If somebody is breaking the actual code of conduct, you should [contact an admin](/contact) (a real one) instead.**

<!-- kayfabb:end -->

## The actual rules

The Boss's rules are a game mechanic. The actual rules are in the [code of conduct](/conduct), and they apply to people, not to characters.

The point of the game is to play a hero or a villain, and put on a good show. In this game, we are the performers as well as the crowd. If somebody is genuinely hurt, that degrades the experience. Real issues will be handled with real moderation, up to and including hiding the content and banning the account.

## Bug reports

I may be Gabe, but even I'm not perfect. If you see something that isn't working the way it's supposed to, that's another good reason to [contact an admin](/contact).
````

## Appendix B. The welcome letter's lines (`onboarding.letter`)

```ts
  letter: [
    '## Hi, I\'m Gabe.',
    '',
    'You might know me as the creator of some of your favorite games, such as "Half-Life 1½". But I don\'t do that anymore: now, I live on a boat, and I make forums.',
    '',
    'I\'m so glad you decided to sign up for Divided World. Everyone else here is super lame, but you actually seem really cool.',
    '',
    'There are just a few things left to sort out: select a Board theme and your preferred settings, and then you\'ll be ready to make your first character.',
    '',
    'Have fun,\\',
    'Gabe',
  ].join('\n'),
```
