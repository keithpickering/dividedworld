Record, written 2026-12-30.

# The alert icons: design

A design session on the owner's report of 2026-12-30: the icons of the Alerts page and the toasts were "custom drawn
from before we introduced an icon set", and "a couple of them don't make much sense (a negative looking icon for a
Feelin' Fab cast, an icon for warn points being added which I'm not sure what it is)". Its plan is
`docs/plans/2026-12-30-alert-icons-plan.md`. The sheet of every icon, today beside proposed, is
`docs/screenshots/alert-icons/sheet.png`; `docs/research/2026-12-30-alert-icons/` draws it.

**The owner's answers.** Five questions went to the owner with the sheet and a recommendation each, through the
coordinating session, which relayed on 2026-12-30: "Yep, approve the alert icons". All five recommendations stand, and
the sheet is approved as drawn. They are marked **(asked)** below.

## 1. What was there

`engine/ui/alerts/AlertIcon.tsx` draws one icon for each alert kind, for the rows and the toasts. The Log draws none.

- `cardOnYours` is a card with an X in the salty pink, for every card, sweet or salty.
- A warn-points alert is a `ruling` (sub `warning`), a tilted gavel. All 19 subs of `ruling` and both trap kinds share
  that drawing, so a ban, a letter chosen and a gift of gear look the same, in the pink of harm.
- `trophy` and `seasonNews` are the same cup.

## 2. What an icon says

The drawing says what happened. The ink says how it went for the player. The words beside them say both, so neither is
ever the only sign, and the icon stays decorative (`aria-hidden`).

**The ink (asked):**

| Ink | Means |
| --- | --- |
| salty (pink) | it went against you |
| ready (gold) | it went your way, or paid you; a hint keeps it |
| neon (cyan) | it happened |
| pale | news, real moderation, and a card an admin ended |

A row's diamond and a toast's border take the same ink, as today. Weighed: keeping an ink for each family of kinds,
which paints a chosen letter in the pink of a ban.

**A card on yours (asked)** shows the card's own mark (`CardUi.art.mark`, the picture it has on the post) in a square
frame: pink for a Salty card, cyan for Sweet and Pepperoni, the rule a mark's border already follows. Weighed: one card
icon colored by flavor, which says less and leaves two cards alike.

- Several cards in one row show a stack, pink only where every card in it is Salty.
- A card an admin ended shows its mark gray with a line across the frame, as a spent mark is gray on the post.
- The mark is drawn only for the card the row's words name. Where the play could not be read, or the card has no art,
  the stack stands in. No trap alert ever shows a mark: one of them ("your card got past a card set face down") must
  not name the card, and one rule for all of them cannot slip.

**Shared drawings.** Two alerts share a drawing only where they mean the same: the return arrow (a report, appeal,
letter, apology or card that came back to you), the lock (an admin closed your poll or your trade offer), the flag
(a report judged) and the scales (an appeal answered). How the last two went is in the ink and the words.

## 3. The drawings

**Phosphor Bold (asked)**, the board buttons' weight (`docs/plans/2026-12-06-phosphor-glyphs-design.md`). At 40px its
line is 3.75px and at 32px 3px, where today's are 2.75px and 2.2px; it stands up to the heavy text beside it.
Weighed: Regular, near today's weight, which would put two weights of one set in the product.

| Alert | Drawing | Ink |
| --- | --- | --- |
| `followed` | `chats` | neon |
| `quote` | `quotes` | neon |
| `quote`, a plain reply | `arrow-bend-up-left` | neon |
| `mention` | `at` | neon |
| `framed` | `user-sound` | neon |
| `cardOnYours`, one card | the card's mark | by flavor |
| `cardOnYours`, several, or a card not read | `cards-three` | neon; salty if all are Salty |
| `cardOnYours` `drew` | `paint-brush` | neon |
| `cardEnded` null, `onYours` | the card's mark, over; else `cards-three` | pale |
| `cardEnded` `refunded` | `arrow-u-up-left` | neon |
| `trapStruck` | `lightning` | salty |
| `trapStruck` `passed` | `arrow-arc-right` | ready |
| `trapSprang` | `trap-card` (own) | ready |
| `ruling` `warning` **(asked)** | `warning` | salty |
| `ruling` `ban` | `prohibit` | salty |
| `ruling` `fallTaken` | `shield-check` | ready |
| `ruling` `reportJudged` | `flag` | neon; salty if it backfired |
| `ruling` `appealAnswered` | `scales` | ready if overturned or reduced; salty if upheld or increased; else neon |
| `ruling` `reportRefunded`, `appealRefunded`, `letterRefunded`, `apologyReturned` | `arrow-u-up-left` | neon |
| `ruling` `grouped` | `identification-badge` | salty for a punishment group, ready for a favor, else neon |
| `ruling` `threadMoved` | `signpost` | neon |
| `ruling` `pollClosed` | `lock-simple` | neon |
| `ruling` `trophyReversed` | `trophy-slash` (own) | salty |
| `ruling` `gearGiven` | `t-shirt` | ready |
| `ruling` `letterChosen` | `user-plus` | ready |
| `ruling` `letterNotChosen` | `envelope-simple` | neon |
| `ruling` `reclaimLanded` | `user-check` | ready |
| `ruling` `reclaimDropped` | `user-minus` | salty |
| `ruling` `adopted` | `user-switch` | neon |
| `ruling`, any other | `gavel` | neon |
| `trophy` | `trophy` | ready |
| `beltBack` | `title-belt` (own) | ready |
| `beltLost` | `title-belt-slash` (own) | salty |
| `gift` | `gift` | ready |
| `tradeTaken` | `handshake` | ready |
| `tradeExpired` | `hourglass-medium` | neon |
| `tradeClosed` | `lock-simple` | neon |
| `settlement` | `coins` | ready |
| `hint` | `lightbulb` | ready |
| `update` | `newspaper` | pale |
| `seasonNews` | `megaphone` | pale |
| `conduct` `hide`, `hideUntilEdited`, `hideMoved` | `eye-slash` | pale |
| `conduct` `unhide` | `eye` | pale |
| `conduct` `approve` | `seal-check` | pale |
| `conduct`, any other | `shield-warning` | pale |

**Warn points (asked):** the warning sign. Weighed: a thermometer, which matches the board's warn meter and can be read
as heat.

**Four drawn by hand** in Bold's 24-unit line, since Phosphor has no true picture: a card going off, a title belt
(Phosphor's `belt` holds up trousers), a lost belt, and a trophy taken back. The two losses are the thing with
Phosphor's slash over it.

**The notices.** A notice about the player's own press shares the component, so it takes the same weight:
`check-circle`, `x-circle` and `question`, with today's shapes and inks. The sheet did not show these three; the build's
pictures do.

**The credit.** The drawings go in the folder that already carries Phosphor's license. The line on `/license` and in
`LICENSING.md` says "The button and alert icons" where it said the button icons.

## 4. Rules it is held to

- **The masks.** An icon is worked out in the reader's browser from the row and the public Acts its words are already
  made of. Nothing new is read, sent or stored: no kind, payload or schema.
- **The layers.** Engine, all of it. The card marks reach it through `InstanceUi.cards`, as they reach the post.
- **Ways out.** It adds no state.
- **The world:** the glass.

## 5. What is open

Nothing the owner was asked.
