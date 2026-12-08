Record, written 2026-11-28.

# Refusals read as sentences: design

A light design session with the owner on the error messages players see. The owner's words: "I am getting "the action
could not be completed; try again" when trying to make a thread. Additionally the error messages that appear in this
area could stand to be a bit nicer (capitalized, etc)". The thread failure itself (live_lists_flush under safeupdate)
is a separate bug with its own build, and this design does not cover it.

## 1. What a player sees today

A refusal reaches the screen in the server's own words (`Refusal.error`, `engine/ui/data/api.ts`). Most of them are SQL
`raise exception` texts: there are about 5,200 across the migrations, counting every redefinition. The rest come from the
edge functions' `refused(...)`. They are written lowercase with no final period, for example:

- you hold no "whoops" card; the Vending Machine sells them
- that Turn was announced already
- your characters cannot react to each other

About 72 `role="alert"` lines in `engine/ui` and `instances/*/ui` show them: the composer, the new-thread and spin
forms, card forms, the Lens, the hand, Vending, the account screens, the admin screens and the tips. Only the card
screens and Vending pass the text through `plainRefusal` (`engine/ui/cards/faces.ts`), which capitalizes it and adds a
period. Every other line shows it raw. Several screens build a sentence around the text: `SpinForm` puts "The thread
title " in front of it, and `Report` writes "That did not send: …. What you typed is still here."

When the act function meets an error it did not expect, it says "the action could not be completed; try again"
(`supabase/functions/act/core.ts`, the last line of `handleAction`'s catch).

## 2. Decisions

### 2.1 One display point, not the sources (owner: "One display point")

Weighed:
- **One display point (chosen).** A shared glass part, `RefusalLine`, draws every refusal line and turns its final text
  into a sentence. The sources stay as they are, and the prefixes screens put in front keep working, because the
  sentence is made from the whole line.
- **At the source.** This would rewrite every SQL and edge text in sentence case with a period, in a migration that
  redefines hundreds of functions, and change every screen that wraps a refusal in a sentence of its own. That is a lot
  of change, and it guards nothing a new `raise exception` couldn't undo.
- **Both.** Deferred along with rewording (2.3).

A sentence is made like this (`sentence(text, names)`). If the first character is a lowercase letter, and the text does
not start with one of the known names (2.2), that letter is capitalized. If the text, with trailing spaces trimmed,
does not end in `.`, `!`, `?` or `…`, a period is added. Running it on text that is already a sentence changes
nothing, so the lines that are already sentences ("You're offline, so this was not sent.", Report's line) pass through
it unchanged. Nothing inside the text changes: a lowercase word after a colon or a semicolon stays lowercase.

`plainRefusal` folds into `sentence`, so one function holds the rule. The parsers that read the raw text
(`fieldOfRefusal` in `PlayForm`) still read it raw.

### 2.2 A name that opens the line keeps its case (owner: capitalize, but "fake it" from the store)

About 56 SQL refusals start with a character's or a card's name ("% is locked out of this thread until …"). A mask a
player named in lowercase would be capitalized there. The owner pointed out that the names are mostly in the UI's store
already. So `RefusalLine` reads the names it can get without any request:
- the player's own characters (`PlayerContext`, through a `usePlayerIfAny` beside `usePlayer`, because the sign-in and
  admin screens may draw without a player);
- each card's key and name in the instance's rules (`useKayfa().instance`).

When the text starts with one of those names, followed by a space or a non-letter, the first letter is left alone. A
name the store does not hold, such as another player's mask that is not on screen, is capitalized like any other first
word. That is accepted as the small cost the owner chose, and it is open below.

The masks: the names come from the player's own store and the instance's public rules, and they decide only the case of
one letter in text the server already sent. Nothing is requested, sent or timed.

### 2.3 Casing only, no rewording (owner: "Casing only")

This pass rewords no refusal. For example, it does not swap "whoops" for the card's display name. Rewording is left to
a later copy pass, which would work at the source and use `specs/player-copy.md`'s test.

### 2.4 The catch-all, short and never a trap (owner: "Keep it short")

The catch-all becomes "something went wrong. Try again", which shows as **Something went wrong. Try again.** The words
are typed in `core.ts` and mirrored as `BROKE` in `engine/ui/data/api.ts`, beside `NOT_RUN`, with `core.test.ts` holding
the two equal, the way `NOT_RUN` is held today.

"Try again" has to be true wherever it shows: Acts are append-only, so resending a write that landed makes a duplicate.
So `handleAction` sorts an unexpected throw by where it happened:
- **Before the write was sent, or a `DatabaseError` from the write.** A refused statement rolls its transaction back,
  so nothing was written. The answer is `BROKE` (500).
- **After the write returned.** For example, building the live updates (`live(...)`) threw. The write landed, so the
  answer is the write's own 200 body with no broadcasts, and the error is logged. The player sees what they did. Other
  viewers' pages catch up on their next read.
- **Any other throw while the write was in flight.** The write may have landed. The answer is the existing
  `LOST_ANSWER` words ("no answer came back, so this may have gone through: look before you try again"), with status
  503 and no `sent: false`, the same answer a transport failure after sending gets today.

### 2.5 A check keeps every new line on the display point

`tools/check-refusal-lines.mjs`, driven red first by `tools/test-refusal-lines.mjs`, reads every tracked `.tsx` under
`engine/ui/` and `instances/*/ui/` and `instances/*/cards/`, leaving out tests and stories. It refuses an element with
`role="alert"` (a JSX attribute, or `role: 'alert'` in an object spread onto one) anywhere but inside
`engine/ui/glass/RefusalLine.tsx`, except where the line just above it carries
`{/* refusal-line: <reason> */}` or `// refusal-line: <reason>` with a reason that is not empty. Such a line is either
not a refusal (a gift's reveal, an offline notice drawn by a part of its own) or it shows `sentence(...)` itself, as the
hand's `CalmRegion` does. A marker with no reason is refused too, so an exemption always says why.

## 3. Layers and worlds

All of this is engine. `RefusalLine` and `sentence` live in the glass's parts and are exported from
`engine/ui/glass/index.ts`. An instance's card forms use them as the engine's own screens do. The line adds no look of
its own: each site keeps its class (`kb-notice` with `data-kb-tone="refusal"` on the board, `kb-acct-refusal`,
`kb-lens-note` and the rest in the glass), so the board stays in the house style and the glass in its own. No screen or
flow is added.

## 4. Ways out and masks

No state is added, so there is no new way out to name. The catch-all now leads only to a resend that cannot make a
duplicate (2.4). The name lookup is local and changes nothing that is sent (2.2). The answer that drops broadcasts
after a landed write changes only what this request's caller gets, and only when the server meets a bug.

## 5. Open

- A refusal that starts with a name the store does not hold is still capitalized (2.2). If that turns out to matter,
  the server could mark a leading name in the refusal's `code` or a field of its own.
- Rewording the most common refusals at the source, such as card keys shown as their display names (2.3).
- Whether toasts and alerts that carry server words (the `Alerts` list, `MoveNotice`) should pass through `sentence` too.
  They are not refusal lines, and the check does not cover them.
