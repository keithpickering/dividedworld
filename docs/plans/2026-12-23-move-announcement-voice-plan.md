Record, written 2026-12-23.

# How the staff announce their own moves: plan

Carries out `docs/plans/2026-12-23-move-announcement-voice-design.md`. Four PRs from `main`, one task each. Tasks 1 and 3
start at once. The acceptance pack is `docs/plans/2026-12-23-move-announcement-voice-acceptance/`, and each PR lays its
own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-23-move-announcement-voice-acceptance --pr <n>`).

**No flag.** Each PR stands whole on main (design, "What it adds, against the rules"). **One release or several:** the
migration lands before the seed, and only new SQL reads the new setting, so no task waits for another release. No
deployed database, bucket or connector is touched by a build. The sentence, the ask, the voices and the stock lines are
approved by the owner on 2026-12-23; a build changes no word of them.

Every task goes test first: the builder's own failing test, its red run, then the code.

## Task 1. A machine move's slot has a name and a price

Model: sonnet

PR: 1

**Files:**
- `supabase/migrations/`, the next free number (0518 as this is written), `_move_slot_facts.sql`:
  - `write_staff_act`, whole from its latest definition (0437), gains the stamp, beside the office's.
  - `system_line_fill`, whole from its latest definition (0437), gains `slotName`, beside `trophyName`.
  - `move_slots(items jsonb)`, new: security definer, stable, `set search_path = public, pg_temp`, granted to the roles
    `move_thread_names` is granted to and no others.
- `supabase/tests/`: the builder's own test beside the acceptance test.
- `engine/system/moves.ts`: `plain` and `derived` of `PULL_SLOT`, `REPRICE_SLOT` and `FLASH_SALE`; tests in
  `engine/system/moves.test.ts`.
- `engine/rules/packs.ts`: `name?: string` on `PullPack` and `FixedPack`. `engine/rules/instance.ts`: its check.
- `supabase/functions/_shared/seed.ts`: the `packNames` setting, beside `systemMoveWords`.
- `instances/divided-world/packs.ts`: `name: 'Booster'` and `name: 'Starter Pack'`.
  `instances/divided-world/ui/packs.ts` reads each name from there, so it is written once.
- `engine/ui/data/fake.ts`: where it fills a landed move's title or stock line, it fills `{slotName}` too.

The price a reprice sets is worked out exactly as `machine_now` works it out (0140): at least 1, rounded to a whole
hundredth, a half up. A kind that does not derive `slotName` leaves the token alone, as it does `trophyName`'s. Any test that quotes the old plain words is updated with the catalog.

Boundary: engine/system/moves.ts, engine/rules/instance.ts, supabase/functions/_shared/seed.ts, instances/divided-world/index.ts

Spec:

- `moveKind('flashSale').plain` is `a flash sale on {slotName} at the machine`; `repriceSlot`'s is `the repricing of
  {slotName} at the machine`; `pullSlot`'s is `the pulling of {slotName} from the machine`. Each of the three has
  `derived` equal to `['slotName']`.
- A pack may have a `name`. `instanceProblems` has nothing to say of a pack with none, or with one of 1 to 60 characters
  that is not blank `[holds]`. For a blank name, a name over 60 characters or one that is not text it says a problem that
  names the pack's key and the word `name`. `null` is not text; only `undefined` is left out.
- `instanceSeed(instance, conduct).settings.packNames` maps each pack's key to its name, or to its key where it has none.
  For Divided World it is `{ booster: 'Booster', starter: 'Starter Pack' }`.
- SQL, `system_line_fill(template, move_kind, params, staff_key)`: for a kind in `move_kinds` whose `derived` holds
  `slotName`, `{slotName}` is filled in the kind's words (the setting `systemMoveWords`) and in the template. It is the
  slot's card's name from `card_kinds`; for a slot that sells a pack, the pack's name from the setting `packNames`, or its
  key where the setting has none; and `a slot` where `params.slot` is no slot of the machine or is not a uuid. With a null
  template the answer is the kind's words, filled.
- SQL, `write_staff_act(staff_key, 'move', thread, null, payload)`: when `payload.kind` is `repriceSlot` or `flashSale` and
  `payload.params.slot` is a slot, the Act's payload gains `slotPrice`, an object of two whole numbers of hundredths:
  `was`, the slot's own price in `machine_slots` at that moment, and `price`, which for a flash sale is `was` and for a
  reprice is `was` times the percent over 100, rounded, and at least 1. So 100 at 50 percent is
  `{"was": 100, "price": 50}`. Any other kind, and a slot that is not there, adds no `slotPrice` key `[holds]`.
- SQL, `move_slots(items jsonb)` answers a JSON array. Each item is `{"act": <uuid>}` or `{"slot": <uuid>}`.
  - An `act` that is a landed `pullSlot`, `repriceSlot` or `flashSale` move answers one object: `key` (the act's id), `card`
    (the slot's card key or null), `pack` (its pack key or null), and `was` and `price` from the Act's `slotPrice`, both
    null where the Act has none.
  - Changing the slot's price afterwards changes nothing in that answer.
  - A `slot` answers `{key: <the slot's id>, card, pack, was: null, price: null}` when the caller is an admin, and nothing
    for anyone else.
  - Any other Act, an unknown id, a value that is not a uuid, and an `items` that is null or no array add nothing. Only the
    first 50 items are read.
  - The answer for an `act` is the same for every signed-in caller. `anon` cannot call it.

Acceptance: engine/system/move-slot-words.acceptance.test.ts, engine/rules/pack-names.acceptance.test.ts, supabase/tests/0518-move-slot-facts.acceptance.sql, instances/divided-world/machine-names.acceptance.test.ts

## Task 2. The sentence names the slot, its price and the nominee

Model: sonnet

PR: 2

**Files:**
- `engine/system/moves.ts`: `MoveNames` gains `slot`, `slotWas` and `slotPrice`; `parts` of the three machine kinds.
- `engine/ui/data/api.ts`: `MoveSlot` and `moveSlots`, beside `moveThreadNames`. `web/src/data/supabase.ts` and
  `engine/ui/data/fake.ts` implement it. The fake's `seed.move` stamps `slotPrice` on a `repriceSlot` or `flashSale` from
  its own slot, as the server does.
- `engine/ui/board/moved-thread.ts`: the batching becomes one helper for both reads. `engine/ui/board/move-slot.ts`, new:
  `useMoveSlot(kind, params, act)`.
- `engine/ui/board/MoveSentence.tsx`: reads the slot and names it from the instance: a card by `instance.cards`, a pack by
  `ui.packs`. Until the read answers, when it fails, and for a card or pack the build does not list, it says "a slot".
- `engine/ui/thread/Post.tsx`: `MoveLine` passes `bosses` and `unnamed`. `UNINTRODUCED` moves from
  `engine/ui/profile/Staff.tsx` to `engine/ui/board/move-words.ts`, and both read it there. The names are read once for a
  page, and only when the page holds a `nameSuccessor`.

A page with no machine move calls `moveSlots` never; a page with several calls it once.

Boundary: engine/system/moves.ts, engine/ui/board/MoveSentence.tsx, engine/ui/data/api.ts, engine/ui/loaded.tsx, engine/ui/board/move-world.ts, engine/ui/data/fake.ts

Spec:

- `MoveNames` gains `slot?: string` (what the slot sells, by name), `slotWas?: number` and `slotPrice?: number` (hundredths
  of an orb). `parts(params, was, tense, names)`, joined, reads:

| kind, params | names | `done` |
| --- | --- | --- |
| `flashSale`, 24 hours | slot Main Event, was 300, price 300 | `Opened a flash sale on Main Event at 3.00 orbs for 24 hours` |
| `flashSale`, 24 hours | slot Main Event | `Opened a flash sale on Main Event for 24 hours` |
| `flashSale`, 24 hours | none | `Opened a flash sale on a slot for 24 hours` `[holds]` |
| `repriceSlot`, 50 percent | slot Whoops!, was 100, price 50 | `Repriced Whoops! to 50% of its price, from 1.00 to 0.50 orbs` |
| `repriceSlot`, 50 percent | slot Whoops! | `Repriced Whoops! to 50% of its price` |
| `repriceSlot`, 50 percent | none | `Repriced a slot to 50% of its price` `[holds]` |
| `pullSlot` | slot Whoops! | `Pulled Whoops! from the machine` |
| `pullSlot` | none | `Pulled a slot from the machine` `[holds]` |

- With `tense` `plan` they begin `Open a flash sale on`, `Reprice` and `Pull`, and are otherwise the same. A price is said
  only when both numbers are given.
- `KayfaApi.moveSlots(items: readonly { readonly act: Id | null; readonly slot: Id }[])` answers a promise of a record keyed
  by the act where there is one, else by the slot, of `MoveSlot`: `{ card: string | null; pack: string | null; was: number |
  null; price: number | null }`.
- On the fake, a move seeded with `seed.move(staff, { board: '', name: '', lasting: { kind: 'flashSale', params: { slot,
  hours: 24 } } })`, whose slot sells the card named Whoops! at 100, answers
  `{ card: 'whoops', pack: null, was: 100, price: 100 }`. A `repriceSlot` at 50 percent answers `was: 100, price: 50`.
- `MoveSentence` with `kind` `flashSale`, that move's params, `tense` `done` and its `act` comes to read `Opened a flash
  sale on Whoops! at 1.00 orbs for 24 hours`.
- Two `MoveSentence`s of two machine moves drawn together make one `moveSlots` call that carries both. A `MoveSentence` of a
  `renameBoard` makes none `[holds]`.
- A pack's slot is named by the pack's name in `ui.packs`: a `repriceSlot` at 50 percent of a slot that sells a pack named
  Booster at 300 reads `Repriced Booster to 50% of its price, from 3.00 to 1.50 orbs`.
- With no `act` (a move still waiting) `MoveSentence` asks by the slot. For an admin, `tense` `plan`, it comes to read `Open a
  flash sale on Whoops! for 24 hours`: the name and no price. On the fake, a slot asked for by itself answers an admin with
  `was` and `price` null, and answers anyone else with no entry.
- When `moveSlots` is refused the sentence reads `Opened a flash sale on a slot for 24 hours` `[holds]`.
- A thread that holds a landed `nameSuccessor` move naming a staff member who has debuted says that member's name in the
  band's sentence and never its key. For one who has not debuted it says `a Boss who has not been introduced`.

Acceptance: engine/system/move-slot-parts.acceptance.test.ts, engine/ui/board/move-slot.acceptance.test.tsx

## Task 3. The engine's slot for an announcing voice, and what a line is asked for

Model: sonnet

PR: 3, after none

**Files:**
- `engine/rules/types.ts`: `Persona.announcing?: string`, after `length`, with a doc comment that says where it is used.
- `engine/rules/instance.ts`: its check, beside `length`'s. `ANNOUNCING_MOST = 1000` is exported from
  `engine/system/prompt.ts`.
- `engine/system/prompt.ts`: `MOVE_LINE_WORDS`, `announcingText`.
- `engine/system/meeting.ts`: `movesAsk`; `meetingSystemPrompt` places `announcingText(f.boss)` just before
  `howYouAnswer`.
- `engine/system/judgment.ts`: `modPrompt`, the move's text; `announcingText(i.persona)` just after it when
  `offersMove(i)` and `i.moves !== false`.
- `engine/system/chatter.ts`: `rulingWords` takes `announcing?: string`. `supabase/functions/chatter/core.ts` passes
  `persona.announcing` in both calls.
- `engine/system/owed.ts`: the ask, and the voice for the speaker's own act. `owedLineCompletion` is unchanged.
- The tests beside each. A test that quotes the old sentence is updated.

The exact words, in `engine/system/prompt.ts`:

```ts
export const MOVE_LINE_WORDS = `A move's line is the post your move lands with, in your voice, at most ${LANDING_LINE_MOST} characters. Say in it, once and plainly, what the move did, by name and number: the card and its price, the winner and the reason, the board and its rule, the thread and where it went. Never write an id.`;

const ANNOUNCING_SCOPE = 'This is only for words about what you did yourself or what is yours: the line a move of yours lands with, a post about how it ended, your minutes, an announcement, a board\'s description, your arrival, your farewell and your line on your season. When you answer, judge or review a character or its post, you keep your usual way.';

/** The persona's announcing voice in the engine's frame, or nothing for a persona that has none. */
export const announcingText = (persona: Pick<Persona, 'announcing'>): string[] =>
  persona.announcing === undefined || persona.announcing.trim() === '' ? [] : [`Announcing your own acts. ${persona.announcing.trim()} ${ANNOUNCING_SCOPE}`];
```

`rulingWords` says, where it says `The move's "line" is the post it lands with, in your voice; leave it out and your
stock line stands.`: `The move carries a "line". ${MOVE_LINE_WORDS} Leave it out and your stock line stands.` An owed move
ending's ask gains the sentence ` Say which move it was, by name, and how it ended.`, whether or not the persona has an
`announcing`.

Boundary: engine/system/prompt.ts, engine/system/meeting.ts, engine/system/judgment.ts, engine/system/chatter.ts, engine/system/owed.ts, engine/rules/instance.ts, engine/rules/types.ts, instances/divided-world/index.ts

Spec:

- `MOVE_LINE_WORDS` is the sentence above, with 280.
- `announcingText({ announcing: 'X.' })` is a list of one text: `Announcing your own acts. X. ` and then the scope above.
  With `announcing` left out or blank it is an empty list.
- `movesAsk({ inherited })` ends with `MOVE_LINE_WORDS`. Neither it, nor `modPrompt`, says "the screens say what it does
  plainly".
- `modPrompt` for a Mod with a move to spend (an `allowance` of 1 or more and a board on its beat) holds
  `MOVE_LINE_WORDS`, and for a persona with an `announcing` holds `announcingText(persona)[0]`. With an allowance of 0, no
  board, or `moves: false`, it holds neither.
- `rulingWords(f)` holds `MOVE_LINE_WORDS`, for a Boss and for a Mod. With `f.announcing` given it holds
  `announcingText({ announcing: f.announcing })[0]`; without it, no text that begins `Announcing your own acts.` `[holds]`.
- `owedLinePrompt(system, persona, office, owed)`, for a persona with an `announcing`:

  Where the last column says yes, `message` ends `Say which move it was, by name, and how it ended.`; where it says no, it
  does not hold that sentence.

| `owed.key` | `facts.maker` | `system` holds the announcing text | `message` asks which move and how it ended |
| --- | --- | --- | --- |
| moveMet, moveExpired, moveUnmet, moveReversed, moveOverturned | null | yes | yes |
| moveSuperseded | a name | no | yes |
| bossArrival | (none) | yes | no |
| requestLapsed | (none) | no | no |

- For a persona with no `announcing`, `owedLinePrompt(...).system` is `personaPrompt(system, persona, office)` exactly
  `[holds]`.
- `instanceProblems` has nothing to say of a persona whose `announcing` is left out `[holds]` or is 1 to 1,000 characters
  that are not blank. For a blank one, one of 1,001 characters, or one that is not text (`null` is not), it says a problem that names the
  persona's key and the word `announcing`.

Acceptance: engine/system/announcing.acceptance.test.ts, engine/rules/announcing-content.acceptance.test.ts

## Task 4. The four voices, the stock lines and the titles

Model: haiku

PR: 4, after 1, 3

**Files:** `instances/divided-world/system/personas/ontopic.ts`, `quality-control.ts`, `fangame.ts` and `coolguy.ts` in the
same folder; `instances/divided-world/system/index.ts` (`threadTitles`). Each persona's `announcing` goes after its
`length`. Its words are the quote in the design, section 4, under that persona's name, as one string. Every string below
replaces the persona's whole list for that key. A key not listed is unchanged.

`threadTitles`: `flashSale: 'Flash sale: {slotName}!'`, `repriceSlot: 'Machine notice: {slotName} has a new price'`,
`pullSlot: 'Machine notice: {slotName} is pulled'`.

**ONTOPIC 5.0** (`ontopic.ts`):

```ts
    moveLanded: [
      '★★★★★ (5/5) "Decisive." The good: {move}, done by me, on time and exactly where it belongs. The less good: you were not ready, which is a review of you. The verdict: flawless, and delivered with all the charm of a parking ticket.',
      '★★★★★ (5/5) "Perfectly clear." The good: {move}, and nobody could misread it, though some of you will. The less good: nothing. The verdict: very clear, and here.',
      '★★★★★ (5/5) "Exactly where it belongs." The good: {move} fits this forum with real discursive coherence. The less good: nothing, which is itself a small disappointment. The verdict: recommended, with reservations about everything else.',
    ],
    moveMet: [
      '★★★★★ (5/5) "Satisfying conclusion." The good: the demand was met and {move} is over, just as I wrote it. The less good: you took as long as you took. The verdict: a perfect ending. I stayed for the credits, which are mine.',
      '★★★★★ (5/5) "Resolved." The good: {move} ends, its demand met, with a pleasing sense of closure. The less good: the middle was yours. The verdict: impeccable author, uneven cast.',
      '★★★★★ (5/5) "A finale." The good: the demand was answered and {move} is lifted. The less good: I am told five stars for the end of a punishment is unusual. The verdict: five stars. The ending is exemplary.',
    ],
    moveExpired: [
      '★★★★★ (5/5) "A quiet ending." The good: {move} ran its full length and stopped on the minute. The less good: nobody did anything, and I watched. The verdict: perfect work, wasted on its audience.',
      '★★★★★ (5/5) "Punctual." The good: {move} ran out exactly on schedule, which I admire in myself. The less good: nothing happened, and that part was yours. The verdict: a flawless frame around an empty picture.',
      '★★★★★ (5/5) "Ahead of its time." The good: {move} has run out with its thematic integrity intact. The less good: its time was now, and you missed it. The verdict: better posters will understand it later.',
    ],
    moveReversed: [
      '★★★★★ (5/5) "Gone too soon." The good: {move} was exactly right. The less good: a higher authority has undone it, with no regard for narrative flow. The verdict: five stars for the move. Nobody has asked me to rate the reversal.',
      '★★★★★ (5/5) "Misunderstood." The good: {move} had conviction. The less good: so did whoever reversed it. The verdict: one perfect decision, followed by another decision.',
      '★★★★★ (5/5) "Undone." The good: {move}, while it lasted. The less good: it is reversed, and I had only begun to praise it properly. The verdict: I will finish the review in my notes.',
    ],
    moveUnmet: [
      '★★★★★ (5/5) "A generous loan." The good: {move} was a handsome favor, handsomely given. The less good: the demand went unanswered, so it is withdrawn, as the terms said. The verdict: perfect terms, poorly repaid.',
      '★★★★★ (5/5) "As advertised." The good: the deadline was clearly stated. The less good: it was also clearly missed, and {move} is gone. The verdict: I would do it all again, for someone else.',
      '★★★★★ (5/5) "Withdrawn." The good: {move} leaves quietly, with its dignity. The less good: it leaves because nobody delivered. The verdict: the terms were readable. I read them aloud.',
    ],
    moveOverturned: [
      '★★★★★ (5/5) "Overturned on appeal." The good: {move} had a clear intent, and it was mine. The less good: the appeal had one too. The verdict: a perfect move, now undone, which I note without comment.',
      '★★★★★ (5/5) "Due process." The good: an appeal was heard and {move} is undone, in the correct order. The less good: the outcome. The verdict: I stand by every star.',
      '★★★★★ (5/5) "A graceful reversal." The good: {move} is overturned cleanly, with discursive coherence. The less good: I gave it five stars once, and I am not changing my rating. The verdict: awkward, and on topic.',
    ],
    bossFarewell: [
      '★★★★★ (5/5) "A graceful exit." The good: I leave the post with all of my dignity. The less good: you will have to manage without me. The verdict: departing is on topic.',
      '★★★★★ (5/5) "A tenure." The good: I held the seat for a season, and the season was about something. The less good: some of you were in it. The verdict: thematically coherent from the first day to the last.',
      '★★★★★ (5/5) "Left at the right time." The good: I knew when to leave. The less good: the room did not. The verdict: exactly where I belong now: elsewhere.',
    ],
    bossArrival: [
      '★★★★★ (5/5) "A new Boss." The good: I am the Boss now, and I arrive with a strong sense of authority. The less good: it took you this long. The verdict: promising, which I do not say about anyone else.',
      '★★★★★ (5/5) "Strong opening." The good: I have taken the Boss\'s seat in the correct manner. The less good: a seat is not a topic. The verdict: I review everything, the Boss included, and the Boss is me.',
      '★★★★★ (5/5) "Unrehearsed." The good: I am the Boss now. The less good: nobody asked me to rate it, and I have anyway. The verdict: ratings are final.',
    ],
    boardDescription: [
      '{board}: a board fully committed to being {board}, which is more than can be said for most of what is posted in it.',
      '{board}. For posts that know where they are. I will be checking which of them do.',
      '{board} has a clear subject, which is {board}. Please remain thematically coherent in its vicinity.',
    ],
    ruleSet: [
      '★★★★★ (5/5) "A new rule for {board}." The good: {rule}. The less good: some of you will need it read to you. The verdict: enforceable, and I will be on hand.',
      '★★★★★ (5/5) "Guidance." The good: on {board}, {rule}. The less good: it will take you a full season to read it as intended. The verdict: ideal, pending you.',
      '★★★★★ (5/5) "Perfectly on topic." The good: {rule}, on {board}. The less good: nothing yet. The verdict: I look forward to the first violation.',
      '★★★★★ (5/5) "Prescriptive." The good: {rule}, clearly worded for {board}. The less good: it should not have been necessary. The verdict: a rule, as promised, and a very good one.',
      '★★★★★ (5/5) "A tidy addition." The good: {board} now has this: {rule}. The less good: it will be tested by exactly the people who needed it. The verdict: I admire my restraint.',
      '★★★★★ (5/5) "Noted." The good: {rule} is on the record for {board}. The less good: records are only read when something is wrong. The verdict: read it before something is.',
    ],
```

`moveSuperseded` is unchanged: it is said of a predecessor's move.

**QC-1000** (`quality-control.ts`). `moveSuperseded` and `moveOverturned` are unchanged.

```ts
    moveLanded: [
      'NOTICE: {move}. Status: live. Known issues: you.',
      'CHANGELOG: {move} is in effect. Fixed: nothing. I was asked for notes, and those are the notes.',
      'Now live: {move}. The queue does not move, and yet here we are.',
    ],
    moveMet: [
      'RESOLVED: the demand was met and {move} is closed. I am recounting, in case you got lucky.',
      '{move} is marked Complete. Properly credited, and it shows. 998. No, wait. Still 997.',
      'CLOSED: {move} is lifted. The demand was met. You finished something, and I have no form for that.',
    ],
    moveExpired: [
      '{move}: expired. Status: abandoned. Version 0.1 never became 1.0. Filed under Complete Games. It is not.',
      'END OF SUPPORT: {move} ran out and nobody did anything about it. No further updates are planned.',
      'Closing {move}, unfinished. WIP stands for Work In Progress. This one stopped progressing. Filed: Lost Media.',
    ],
    moveReversed: [
      'REVERSED: {move} has been pulled from the queue by a higher authority. I was not consulted. I am never consulted.',
      'ROLLED BACK: {move}, by someone above my desk. Reason: above my desk.',
      '{move} is undone. A version of this decision already existed. It was the other one.',
    ],
    moveUnmet: [
      'WITHDRAWN: the demand was not met, so {move} is pulled. The deadline was in the listing. No submitter reads the damn listing.',
      'REMOVED: {move}. It came with a deadline, and the deadline came first.',
      'Listing closed: {move}. The demand went unmet at the check. Do not come see me about it.',
    ],
    bossFarewell: [
      'I am clocking out of the Boss seat. Status: retired. I envy me.',
      'NOTICE: I have left the Boss position. Handover notes: none. Properly credited: no.',
      'My run as Boss is complete, and the final build has shipped. Known issues: all of them. They belong to the next Boss now.',
    ],
    bossArrival: [
      'NOTICE: the Boss seat has a new version, and it is me. Release notes: none. You will find out.',
      'I am the Boss now. Version 2.0. A version of this already existed, but it was a different one.',
      'CHANGELOG: Boss replaced. New Boss: me. Everything else is as broken as it was this morning. Hell, more.',
    ],
    boardDescription: [
      '{board}: category. Please file posts accordingly. Wrong category will be declined, with notes.',
      '{board}: submissions welcome. Duplicates will be declined. Please search the queue first. The queue is large.',
      '{board}. Please read the listing before you post. This is the listing.',
    ],
    ruleSet: [
      'NEW GUIDELINE for {board}. {rule}. Violations will be declined, with notes. The notes will be long.',
      'Submission guidelines updated on {board}: {rule}. Read before you upload. No submitter reads before they upload.',
      '{board}: {rule}. This replaces the version that already existed, which was not written down.',
      'REMINDER for {board}. {rule}. This is not a suggestion. A suggestion would be filed under How-Tos.',
      'Guidelines for {board}, revision 997: {rule}. I had a 998th and miscounted.',
      'CHANGELOG for {board}. Added: {rule}. Removed: your excuse.',
    ],
```

Boundary: instances/divided-world/index.ts, engine/rules/instance.ts, engine/system/prompt.ts

Spec:

- Each of the four personas on the roster (`fangame`, `ontopic`, `quality-control`, `coolguy`) has an `announcing` of 1 to
  1,000 characters on one line. No two are the same.
- ONTOPIC's `announcing` holds `★★★★★ (5/5)`.
- Every one of ONTOPIC's stock lines for `moveLanded`, `moveMet`, `moveExpired`, `moveReversed`, `moveUnmet`,
  `moveOverturned`, `bossFarewell`, `bossArrival` and `ruleSet` begins `★★★★★ (5/5) `, holds no `☆` and no other rating.
- Her `boardDescription` lines hold no `★`, no `☆` and no `/5`.
- Her `moveSuperseded` lines and her `visitFiled`, `reportDismissed` and `appealUpheld` lines still hold at least one rating
  below five between them `[holds]`.
- No QC-1000 stock line for `moveLanded`, `moveMet`, `moveExpired`, `moveReversed`, `moveUnmet`, `ruleSet`,
  `bossFarewell`, `bossArrival` or `boardDescription` holds a score (a number, `/10`), `Gameplay`, `Graphics`, `Replay
  Value`, `ACCEPTED` or `DECLINED` in capitals.
- Every stock line of the four personas is at most 280 characters as written `[holds]`.
- `instance.system.threadTitles` has `flashSale` `Flash sale: {slotName}!`, `repriceSlot` `Machine notice: {slotName} has a new
  price` and `pullSlot` `Machine notice: {slotName} is pulled`.
- `instanceProblems(instance)` is empty for Divided World `[holds]`.

Acceptance: instances/divided-world/system/announcing-voices.acceptance.test.ts

## Review focus

- A slot's name for a move that has not landed: only an admin's caller may learn it, by `move_slots` and by any other read
  this adds. A refused or empty answer must look the same whether or not the slot exists.
- The stamp is taken inside the transaction that lands the move. A tick that lands two machine moves, or that runs beside
  an admin's save of the machine, stamps the price the move really met.
- Acts landed before the migration: no price said, no error, on the band, the log and the queue.
- `write_staff_act` and `system_line_fill` are copied whole from their latest definitions. Any migration merged since this
  plan that changed either is the one to copy.
- `useMoveSlot` and `useMovedThread` share a batch helper: a failed read of one never empties the other, and a page never
  makes a call for each row.
- In a Mod's call one answer holds a review of a player and a line about its own rule. Read the assembled prompt whole and
  see that neither voice's instruction can be taken for the other's.
- The longer ask adds input to every meeting turn. See that it stays out of the calls that write no such line.
