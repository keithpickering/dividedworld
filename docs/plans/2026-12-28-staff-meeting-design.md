Record, written 2026-12-28.

# The staff meeting, and what it is worth: design

A design session with the owner, tracked as #2779. The owner: "I remain not fully convinced that the extra price of Opus is translating
to higher quality gameplay." It also settles #510 (a blank successor throws away a paid answer) and #2185 (the never-amplify list is
named in every prompt and given in none). Its plan is `docs/plans/2026-12-28-staff-meeting-plan.md`.

It builds on the recap design (`docs/plans/2026-12-04-staff-recap-design.md`, which holds meetings on cause), the staff board threads
(`docs/plans/2026-11-24-staff-board-threads-design.md`, section 8, the minutes), the back-off (`docs/plans/2026-12-21-staff-loop-design.md`)
and the rehearsal (`docs/plans/2026-11-11-system-rehearsal-design.md`).

## 0. What was found

- **Nobody meets.** A staff meeting is one model, the Boss, alone. It answers in three or four structured turns: its moves, a bundle or a
  successor where it can afford or name one, its staff's orders, and itself. The minutes then say what "was argued", though nothing was.
- **What it costs.** In thirty days the deployed instance spent $4.87 on 51 Opus meeting calls. A meeting on the current Opus cost $0.33 to $0.50.
  The daily recaps, on Sonnet, cost about 13 cents a day, about what the meetings have averaged since 23 December.
- **The Boss's prompt was written for FanGaME.** The premise shared by every Boss held his wants (feuds, pettiness, being dumb), so ONTOPIC and
  QC-1000 were told to want what he wants. A trial on that prompt would have flattered him and measured the others wrongly.
- **The one comparison so far** was a simulated week for each model on 2026-11-12. Each made one move.
- **The list.** `SystemContent.realWorld` is read into a type in `engine/system/meeting.ts` and put in no prompt.
- **Time.** A held meeting takes 74 to 119 seconds, recaps included, against a limit of 130. There is no room in it for a talk.

## 1. What each office is told

**Decided:** the owner rewrote the three premises by hand, and accepted six suggestions of the session's. The Boss's premise holds the job and nothing about
what a Boss wants. What each Boss wants to change is in its own words, on its `boss` office line. The texts are in
`docs/plans/2026-12-28-staff-meeting-texts.md`, as the owner left them.

- *Weighed:* a premise with a shared want ("change the board") and one with a list of wants to draw from. The owner chose the job alone, and liked that
  "every one wants a change" of its own.
- Two shared paragraphs stay as they are and still end each premise: the tone passage and the bits passage.
- A title no longer names an office, since the office changes and the title does not: "Topicality Reviewer", "Submissions Desk", "everyone's favorite". A title on the board is
  written once, at the first seed, so the deployed profiles keep theirs until the owner changes them.
- A Mod is told it stays "unless dismissed". Nothing dismisses a Mod yet (#1422). It reads as character, and promises nothing to a player.
- The old texts are kept as the trial's control, beside the rehearsal's content.

**The never-amplify list.** The engine puts the instance's `realWorld` list at the end of every persona's prompt, in every office, in one place
(`personaPrompt`). *Weighed:* the instance writing the list into its premises, which any new premise could forget.

## 2. A blank successor (#510)

**Decided:** a blank answer is repaired, and the part it came in is kept.

| When | What came | What happens |
|---|---|---|
| Any time | No name | Dropped and recorded. At the season's end the next Boss is chosen by rotation if nobody was named |
| Not the last week | A name | Dropped and recorded, as now |
| The last week | A name and no reason | It stands, with the reason "No reason given.", and the record says so |

## 3. The talk

**Decided:** before the Boss decides, the staff talk. Each speaks for itself: one call for each post, with its own whole persona, on the light tier.
*Weighed:* one model writing every part (cheaper, and it makes the staff sound alike), and a fixed two rounds.

- **Who attends.** The Boss and up to three others. Mods come first, since they "are the ones who really have a job to do"; a member has a seat only
  where one is left. With more Mods than seats, the one longest absent comes first.
- **Who speaks.** The Boss opens. Everyone else answers once, having read all of it. Then the floor is open. With each post a speaker gives a private choice from a fixed list:
  settled, more to say, or still disagree, and with whom. The one named speaks next.
- **How it ends.** Ordinary back and forth fades by the same odds a thread's does (`keepOdds`), set gentler. A disagreement does not fade: it goes on until somebody settles.
  The owner: "If we strike a passionate disagreement it would be unfortunate to put a one-post cap on it". Whatever happens, a talk ends at 12 posts.
- **What they know.** All of them see the digest. The Boss also sees the moves it may make and what it can afford. The others are told that only the Boss can act and that they can
  only lobby. So the talk can still settle on something that will not happen, and the trial counts how often.
- **Then the Boss decides alone,** in today's structured turns, having read the talk. Only legal moves stand, as now. The Boss then writes a **closing post**, which takes the place of the minutes. It is written
  after the repair and shown what survived it, so it cannot announce a move that was dropped.

A talk of six posts costs about a cent.

## 4. What players see

**Decided:** the whole talk is posted in the season's Staff Meetings thread, in order, as posts by those who spoke, once the moves are settled, with the closing post last.
*Weighed:* the closing post alone, and a summary.

- A Mod's orders and patrols are decided after the talk and are never in it, because they tell players what each Mod enforces.
- The choice given with each post (settled, disagree) is kept on the record and never shown.
- **The masks.** The talk reads what the meeting already reads: public play and the staff's own memories. It adds nothing about who owns a character or who reacted.
- **The log.** Staff posts are in character and may bluff. What a move did is still said by the move's own Act and the player's log.

## 5. Two runs, and what happens when one fails

**Decided:** the talk gets a run of its own, and the Boss decides in the next, minutes later. The first run is today's start: the recaps, and whether there is cause to meet.
Every held meeting is split this way, so one with nobody to talk to also gains the room.

| What fails | What happens |
|---|---|
| One speaker's call | That speaker's turn is skipped and the talk goes on |
| The talk's whole run, or it is ten minutes late | The Boss holds the meeting alone, as today, and writes minutes |
| The Boss's run | The meeting closes failed, as today, and the talk is not posted. A run that died without closing it is tried once more |
| Everything | The next day's slot closes the meeting left open, as today |

No player, character or post is put in a state by any of this. The one new state is a meeting's, and each row above is its way out.

## 6. The trial

**Decided:** the same saved meetings, held again by each setup, judged blind.

**Eight situations.** Four are real, saved on 2026-12-28 in `docs/research/2026-12-28-meeting-situations/`: a silent board, a player's cards covering an on-topic post, the Hardcore Belt changing hands
with a request to merge two boards, and FanGaME's last days. Two come from the rehearsal: a busy day with many characters, and a new Boss's first week. Two are written by hand: a feud that turns truly hostile,
and a pile of requests, some impossible.

**Six setups.**

| Setup | Who talks | Who decides | Prompts |
|---|---|---|---|
| `opus-old` | nobody | Opus | old |
| `opus` | nobody | Opus | new |
| `sonnet` | nobody | Sonnet | new |
| `haiku-talk-old` | Haiku | Haiku | old |
| `haiku-talk` | Haiku | Haiku | new |
| `haiku-talk-sonnet` | Haiku | Sonnet | new |

Each holds every situation three times: 144 meetings, for about $25 to $37. All four Bosses take turns in the chair, the same one for the same situation and repeat in every setup.
The recaps are left out, so the difference is the meeting's alone.

**Counted:** moves made and dropped, and why; words repeated between a setup's own meetings; how often a talk reaches 12 posts; how often one settles on something that never happens (a light model lists what was agreed, and the owner can
check its lists); and direct references to Portal or Valve, since the new Boss premise names them as a touchstone and asks for none. If they leak, the touchstone is described without the names.

**Judged by the owner:** pairs, without knowing which is which, showing the moves and the closing post alone. Each of the four cheaper setups is set against `opus`, the setup players will have by then, in all eight situations: 32 picks,
each "this one", "that one" or "a tie". Then the owner reads a few talks for whether they are fun.

**The rule, stated before any result:** a cheaper setup that wins or ties at least four of its eight pairs replaces Opus. Opus has to earn its price. If more than one does, the one with the most wins is chosen, and between
equals the cheaper. A talk the owner does not enjoy reading is not shipped, whatever it scored.

*Weighed:* a model as the judge (it favors its own kind and cannot say what is fun here), and whole simulated seasons (dear, and no two alike). The rehearsal's filler still cannot ask a request or answer a card in a way that tests
the staff's newer abilities, which is why the written situations exist.

## 7. The order

**Decided:** "prompts first, after a small check". The old and new prompts are run on four meetings and six chatter posts, and the owner reads them side by side. If they are good they ship at once, for the meeting and for everything else the staff
write. The talk, and any change of model, wait for the trial. If no setup with a talk wins, the talk is not built into the game.

The check costs under $5.

## 8. Layers, masks and flags

- **Engine:** who attends and who speaks (`engine/system/talk.ts`), the list in every prompt, the runs, the posts, the trial's tools. **Instance:** the premises, the office lines, the titles, the situations, the old prompts and the words
  counted as leaks. No new interface is needed: `offices`, `officeLines` and `realWorld` carry it all.
- **No flag.** This plan ends at the trial's result, and until then nothing calls the talk but the trial's tools. If a setup with a talk wins, a second plan builds sections 4 and 5 into the game, shaped by what the trial showed.
- **At a busy instance** a meeting costs the same: four seats, 12 posts and a bounded digest, however many Mods, characters or Acts there are.

## 9. Open

- **The recaps** cost as much as the meetings and are the next place to look for savings. They are not in this trial.
- **Dismissing a Mod** (#1422) is its own design.
