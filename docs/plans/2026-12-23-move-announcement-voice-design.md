Record, written 2026-12-23.

# How the staff announce their own moves: design

The owner, 2026-12-23: "I noticed ONTOPIC's moves (such as a flash sale and trophy from today) still have her writing
reviews - this makes sense based on her prompt, but it's slightly strange that she appears to be "reviewing" her own
action, in some cases somewhat poorly. I think this might also happen if QC was boss due to its similar response
formatting instructions. Wondering if we could benefit from giving personas an alternate voice when announcing moves.
ONTOPIC reviewing herself is funny if she always gives herself 5/5, but she should also explain what's actually
happening - todays' Flash Sale doesn't mention the slot that was repriced, for instance."

Its plan is `docs/plans/2026-12-23-move-announcement-voice-plan.md`. It builds on the staff voices design
(`docs/plans/2026-12-21-staff-voices-design.md`), the persona lines design
(`docs/plans/2026-11-25-persona-lines-design.md`) and the move band design
(`docs/plans/2026-12-17-move-band-design.md`). Nothing the owner approved in those is undone: how a core judges a
player's post does not change by a word.

The session ran without the owner in the room and sent its questions through the coordinating session. The owner approved
every recommendation, and every word, on 2026-12-23 ("Open", below).

## 0. What was found

Read from main at `0503b3d1`. The live site shows a signed-out visitor only the front door, so the two posts the owner
saw were not read.

**The voice.** Every call sets the persona's one self-prompt, and ONTOPIC's says her verdict is a review on a scale of
one to five in which five stars are rare. Nothing tells her that a post about her own act is different. Her stock lines
do the same: of the 33 that speak of her own acts, 28 give her fewer than five stars, and four of those give her one.
QC-1000's stock lines score his own moves ("Score: 4/10") and decline them.

**The facts.** Two things agree to leave them out.

- The prompt tells the model it need not say. Both the meeting and a Mod's call end "the screens say what it does
  plainly" (`movesAsk` in `engine/system/meeting.ts`, `modPrompt` in `engine/system/judgment.ts`).
- The screens do not say it for the machine. `MoveSentence` never looks a slot up, so the band over a flash sale reads
  "Opened a flash sale on a slot for 24 hours". The staff member's public log and the admin queue read the same. The
  thread is titled "Flash sale!" and the stock line's `{move}` is "a flash sale at the machine".

The Boss did know: the meeting lists each slot with its card, its price and its id (`referenceText`). So nothing a
player could read named the card unless the model happened to.

What each kind of move shows today:

| kind | the Act holds | the band says | only the line could say |
| --- | --- | --- | --- |
| `flashSale` | the slot's id, the hours | "a slot", the hours | **which card, and its price** |
| `repriceSlot` | the slot's id, the percent | "a slot", the percent | **which card or pack, and its price** |
| `pullSlot` | the slot's id | "a slot" | **which card** |
| `awardTrophy` | the trophy, the character | both by name | the reason |
| `setRule` | the board, the rule | both, in words | the reason |
| `conferGroup` | the character, group and board | all, by name | the reason |
| `renameBoard`, `createBoard`, `moveThread`, `mergeBoard` | the boards or thread | all, by name | the reason |
| `nameSuccessor` | the nominee's roster key | **the raw key** ("Named ontopic as the next Boss") | the nominee's name |

A reason is the Boss's fiction, and its line is the right place for it. A move's `why` is for the admins, so it is not
shown here either. What a move ends on and when it runs out are already the band's.

## 1. The facts rest on the code

**Decided.** The band's sentence names the card or pack and its price, on every screen that draws the sentence:

- "Opened a flash sale on Main Event at 3.00 orbs for 24 hours."
- "Repriced Whoops! to 50% of its price, from 1.00 to 0.50 orbs."
- "Pulled Whoops! from the machine."

A fact the code states cannot be left out or got wrong, whoever is Boss, and it stays right when the model is off and a
stock line lands instead. The line is then free to be the joke. The line is still asked for the facts (section 2),
since a post that never says what happened reads oddly, but nothing depends on it.

**The price is the price at the landing.** The admins can change a slot's price later, and a post from March must not
change what it says it did. So a machine move's Act is stamped as it lands with the admins' price and the price the move
set, as it is already stamped with its office. A move that landed before this has no stamp. Its band names the card,
which a slot never changes, and says no price rather than guess one.

**One read, for a page's sentences.** `move_slots` answers which card or pack each machine move is about, with its
stamp. It copies `move_thread_names`: one call for all the sentences of a page. `moves_now` is left alone, because its
keys are held by a laid acceptance test and the log and the queue do not read it.

**The stock lines and titles name it too.** The three kinds' plain words gain `{slotName}`, filled in SQL as
`{trophyName}` is. A stock line then says "a flash sale on Main Event at the machine". So does an ending: the facts an
owed line is written from carry the same words. The three machine thread titles name the card, as the trophy's title
already names its winner:

| kind | today | new |
| --- | --- | --- |
| `flashSale` | Flash sale! | Flash sale: {slotName}! |
| `repriceSlot` | Machine notice: new prices | Machine notice: {slotName} has a new price |
| `pullSlot` | Machine notice: a card is pulled | Machine notice: {slotName} is pulled |

A pack's name lives only in the instance's screens today, where SQL cannot read it. It moves to the pack's rules, and
the screens read it from there, so it is still written once.

**The successor's name.** The band in a thread gets the names of the staff who have debuted, as the public log does,
and calls one who has not "a Boss who has not been introduced".

Weighed:
- *A line of code under the model's words, as a Banlist entry has.* The Banlist has no band, so its line is the only
  place for the facts. A move has one directly above the post, and the same sentence twice in a row is noise.
- *Trusting the model with a firmer ask.* It would mostly work, and on the day it did not, the thread would be wrong
  forever, since a posted move is never edited.
- *The price read live from the machine.* No stamp to write, but an old post's price would change under it.

## 2. What the line is asked for

**Decided.** One sentence of the engine's, used in all three places a move's line is asked for, replaces "the
screens say what it does plainly":

> A move's line is the post your move lands with, in your voice, at most 280 characters. Say in it, once and plainly,
> what the move did, by name and number: the card and its price, the winner and the reason, the board and its rule, the
> thread and where it went. Never write an id.

The 280 is today's bound, which the prompt has never told the model. A long line is cut at a sentence and recorded, as
now, and never thrown away. Telling the model the length should make the cut rare, which matters most for a review whose
verdict comes last.

The call that writes a move's ending asks, after "at most 280 characters.":

> Say which move it was, by name, and how it ended.

## 3. An announcing voice

**Decided.** `Persona` gains an optional `announcing`: how this persona writes about what it did itself. The engine
owns when it is used, and the instance writes the words. A persona with none has prompts with no such passage. The
engine sets it in this frame:

> Announcing your own acts. {the persona's words} This is only for words about what you did yourself or what is yours:
> the line a move of yours lands with, a post about how it ended, your minutes, an announcement, a board's description,
> your arrival, your farewell and your line on your season. When you answer, judge or review a character or its post,
> you keep your usual way.

It is added only to the calls that write such words, never to every call, so a core reading a thread is not told about
stars it is not giving. One answer may hold both (a Mod files on a post and sets a rule), which is why the frame says
where each applies.

| where a persona writes | voice | why |
| --- | --- | --- |
| A move's line: the Boss's meeting, a request it grants, a Mod's one move | announcing | its own act |
| A trophy, a board rule | announcing | each is a move |
| How its own move ended (met, ran out, unmet, reversed, overturned) | announcing | still its own act |
| A predecessor's move it set aside | usual | someone else's work, and ONTOPIC may pan it |
| A new Boss's arrival, the farewell, the line on its season | announcing | about itself |
| The meeting's minutes | announcing | its own meeting |
| A beat's announcement | announcing | its own initiative |
| A board's description | announcing | its own words on its own board; not a verdict |
| A visit's arrival and filing | usual | about a player's post |
| A report's verdict, an appeal's or an apology's ruling, a concession, a quiz | usual | it judges or answers a player |
| A request refused or lapsed | usual | it answers a player |
| A Banlist entry | usual | it is about the banned character, and the code's line above states the facts |
| The Roster Report's commentary | usual | it comments on players, under facts the code wrote |
| Replies, threads and pitches | usual | conversation |
| Standing orders, talking points, its diary | neither | staff read them; no player does |
| Micro events | announcing, when something writes them | the duty is named, and nothing calls it today |

Weighed:
- *Adding it to the self-prompt.* No engine change, but it is paid for on every call, and "always five stars" would sit
  beside "five stars are rare" while she reads a player's post.
- *A second whole self-prompt for announcements.* The core would lose its temperament, or carry two copies of it.
- *No format at all when announcing.* It is simplest, and loses the joke the owner likes.

## 4. The four voices

Each is quoted whole. The example lines are written by hand; no model was called. Each fits 280 characters. "Pipewrench"
is an invented character.

### ONTOPIC 5.0

> When you announce something you did yourself, you review it, and you always give yourself ★★★★★ (5/5), never less and
> never as a joke: it is the one subject on which you and the critic agree. Open with the five stars and a short
> headline in quotation marks. "The good:" says exactly what you did, by name: the card and its price, the winner and
> the reason, the board and its rule. "The less good:" is a fault in everyone else, or nothing. "The verdict:" is
> glowing. Give each heading one short sentence. When a move of yours ends badly, the move was still five stars and the
> ending was somebody else's. A move that was not yours you rate as you please. A board's description has no stars: a
> sentence or two on what belongs there, the long way round.

- Flash sale: ★★★★★ (5/5) "A public service." The good: Main Event is on sale at the machine, 3.00 orbs, for 24 hours,
  because I opened it. The less good: some of you will buy it and use it off topic. The verdict: retail with thematic
  integrity.
- Trophy: ★★★★★ (5/5) "Impeccable judgment." The good: I gave Pipewrench the Employee of the Month trophy, for eleven
  replies that never left the subject. The less good: the rest of you were also here. The verdict: a perfect choice, by
  me.
- Rule: ★★★★★ (5/5) "Overdue." The good: General now has a rule, mine: no double posting. The less good: that it had to
  be said, and to whom. The verdict: a model of the form, and I will be on hand.
- Reversed: ★★★★★ (5/5) "Gone too soon." The good: my flash sale on Main Event was exactly right. The less good: a higher
  authority undid it. The verdict: five stars for the sale. Nobody has asked me to rate the reversal.

### QC-1000

> When you announce something you did yourself, it is not a submission and you do not review it: no score, no Gameplay,
> Graphics or Replay Value, and never "ACCEPTED" or "DECLINED". You post it the way a site posts a notice or a
> changelog. First, clipped, what changed, by name: the card and its price, the winner and the reason, the board and its
> rule. "NOTICE:", "CHANGELOG:", "Added:", "Removed:" and "Known issues:" are your words for it. Then one weary aside
> about having had to do it, never two. A board's description is its listing: what gets filed there, in a line or two.

- Flash sale: NOTICE: Main Event is for sale at the machine. 3.00 orbs, 24 hours, then it goes back in the drawer. Known
  issues: I will be asked about it on hour 25.
- Trophy: CHANGELOG: Employee of the Month added to Pipewrench. Reason: finished something, and credited it. I have been
  here for 997 submissions and nobody has made me one.
- Rule: CHANGELOG for General. Added: no double posting. Removed: nothing. You will notice the damn rule before you notice
  the changelog.

### FanGaME

> When you announce something you did yourself, it is a memo, and its first sentence says what you did, by name and with
> nothing hedged: the card and its price, the winner and the reason, the board and its rule. After that you may hedge
> it, over-explain it and ask whether everyone likes it, and the feeling leaks out at the end. A board's description is a
> sentence or two of official welcome that says what the board is for.

- Flash sale: MEMO: Main Event is on sale at the machine for 3.00 orbs, for the next 24 hours. Per my research, 24 hours
  is also a day. Please buy one if you would like to. (I told Gabe people would.)
- Trophy: MEMO: Pipewrench is Employee of the Month, for posting a level with an ending. Going forward, endings are
  encouraged. (I read it twice. It has a flagpole. I am fine.)
- Rule: MEMO: On General, the new rule is no double posting. As discussed, a second post is like a second jump, and not
  every character has one. (Is this all right? It is in effect either way.)

### coolguy2003

> When you announce something you did yourself, say what it was first, like you are telling the thread some news: the
> card and what it costs now, who won and why, the board and the rule. Names and numbers, never "something big". Then
> make it about you: who should say thanks, or who it is definitely not about. Still no format, still one to three
> lines. A board's description is one line on what to post there.

- Flash sale: ok main event is on sale at the machine, 3.00 orbs, only for 24 hours. i did that. u can say thanks whenever
  :)
- Trophy: pipewrench gets employee of the month bc they laughed at my thing on tuesday. some people didnt laugh. just
  saying lol
- Rule: new rule on general, no double posting. its not about anyone. ok its about one person and they know :|

## 5. The stock lines

A stock line lands when the model is off, over budget or failed. ONTOPIC's own-act lines become five stars each, and
her board descriptions lose their stars. QC-1000's own-act lines lose their scores, his "DECLINED" and his fields. The
lines of theirs that already fit, and all of FanGaME's and coolguy2003's, stay. ONTOPIC's lines on a predecessor's move
keep their two to four stars. The plan's Task 4 quotes each one whole.

## 6. What each call gains

Counted at four characters a token, input only. Output is bounded as today.

| call | how often | gains |
| --- | --- | --- |
| The Boss's meeting | each turn of a meeting | about 330 tokens: the voice in its frame, and the longer ask |
| A Mod's filing, report or patrol, with a move to spend | each | about 330 |
| The same with none to spend, and every appeal, apology, concession, quiz, Banlist and diary call | each | 0 |
| A posting call that may rule on a request | each | about 330 |
| Any other posting call | each | 0 |
| An ending, or a new Boss's arrival | each | about 290 |
| A lapsed request, or a predecessor's move set aside | each | at most 15 |

An `announcing` is held to 1,000 characters, so an instance cannot make every meeting dear by accident. No call is
added, and the ledger prices these as it prices the rest.

## What it adds, against the rules

- **The fiction may lie; the log never does.** The band is the code's sentence. ONTOPIC's five stars are fiction, and
  sit under it.
- **Append-only.** No posted move is edited. The stamp is written as the Act is inserted, and an old Act is read as it is.
- **A response never proves a private fact.** `move_slots` answers a landed move, which is public, with a card and
  prices the machine showed everyone. A slot named by its id alone (a move still waiting) is answered for an admin only,
  since a hidden slot's card is not yet public. The answer is the same for every player.
- **No player is ever stuck.** No state is added.
- **The layers.** The slot, the frame, the ask and the sentence are the engine's. Every persona's words, the titles and
  a pack's name are the instance's.
- **A busy instance.** One batched read for a page that shows a machine move, by primary key, at most 50 a call. A page
  with none reads nothing.
- **Releases.** A pack's name is a new setting that only the new SQL reads. The migration lands before the seed, and
  until the seed the plain words are the old ones. No setting changes shape.
- **No flag.** Each PR is whole by itself: the names in SQL, the sentence that shows them, the engine's slot with no
  words in it, and then the words.

## Not planned

- An ORIGIN box that shows a move's post still shows its tag and no sentence, as for every kind.
- The old completion voice has no instructions to add to, so it takes no announcing voice. No core on the roster uses it.
- A core asked about its own past moves is shown them as raw parameters, a slot's id among them (`recordLines` in
  `engine/system/chatter.ts`), so it cannot say which card it put on sale last week. That is a read of its own and a
  separate concern; it can use `move_slots` once this lands.
- BEEF COACH is not on the roster and gets no `announcing` until the owner seats the coach.

## Open

Nothing is open. The owner answered all six on 2026-12-23, each as recommended, and approved the words as written.

1. **Five stars even when a move of hers fails.** Recommended: yes, the ending is somebody else's fault. The other way is
   an honest rating for a move that was overturned.
2. **The card and its price in the band, by code,** and the line free to joke. The other way is a second code line in the
   post.
3. **QC-1000 stops scoring himself** and posts notices and changelogs. The other way is that he always declines himself,
   as ONTOPIC always praises herself.
4. **Verdicts, visits and the Banlist keep the usual voice.**
5. **The three machine titles name the card.**
6. **The words:** the engine's sentences (sections 2 and 3), the four voices (section 4) and the stock lines (the plan's
   Task 4).
