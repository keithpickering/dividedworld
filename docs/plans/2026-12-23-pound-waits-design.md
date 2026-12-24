Record, written 2026-12-23.

# The Pound's two waits: a character given up is gone for a while

Adds two waits to the Pound (`docs/plans/2026-12-21-the-pound-design.md`). The plan is
`docs/plans/2026-12-23-pound-waits-plan.md`. No product code was changed by the session that wrote this.

The owner's aim, 2026-12-23: "create the risk vs. reward of putting a character out to sea vs. playing more than six",
since a short wait makes it easy "to just cycle characters in and out". They settled the shape, relayed by the
coordinating session:

1. After a player takes a character back, they can't give that same character up again for a week.
2. After a player gives a character up, they can't take it back for three days. Letters can be written and the agency
   can rule in that time, so somebody else may get it. The old player may write a letter for it like anyone.

Both lengths are settings. The confirmation for giving up says the three days plainly.

## 0. What was read

Main at `ef4ae35a`; PR 7 of the Pound (#2520, migration 0540: `give_up`, `reclaim`, `played_by`, `retire_character`);
and PR 8's branch, which held its laid tests and stubs and none of its code yet. What this says of PR 8 is read from its
Spec and its tests.

## 1. What was decided

**The take-back wait.** From the moment a character is given up, its player can't take it back until the wait ends.

- **A reclaim inside the wait is refused, with the time it opens** (question 2). It is refused whether or not a file is
  open. Weighed: remembering it, to land by itself. That suits cycling, since a player could ask as they give up and
  forget it. It would also need a scheduled job, a public Act nobody pressed for, and an answer for a roster that filled
  meanwhile.
- **Once the wait has ended, `reclaim` is PR 8's, unchanged.** With no file unruled it lands at once, given a slot. With
  one unruled, it waits on that file and lands when the file closes, unless somebody is chosen or the roster is full.

| When the wait ends | What a reclaim then does |
|---|---|
| No file was ever opened, or every file has been ruled | Lands at once, given a slot |
| A file is open | Waits for its close |
| A file has closed and is not ruled | Waits for the ruling, or for the file to go stale |
| The character was adopted during the wait | It is no longer theirs: "that character is not yours to take back" |

**Letters can't hold a character for long.** A new letter opens a new file after each ruling, so files can follow one
another. A reclaim asked once the wait has ended waits only on the file then unruled, and lands in the same transaction
that closes it, before another letter can open the next. So after the wait the old player waits at most one file:
`pound.fileHours` to its close and `pound.staleHours` with no ruling. In Divided World that is six days after the give-up
at the latest, plus the staff run's own interval, and no number of letters adds to it. What letters can do is get the
character chosen for somebody, which is the risk the owner wants.

**The give-up wait.** From the moment a character comes out of the Pound, it can't be given up until the wait ends.

- It follows a character that was taken back, by a reclaim that landed at once or on a file's close.
- **It follows an adoption too, whoever was chosen** (question 1). The owner had first agreed to taking back alone, and this
  closes a way around both waits: give a character up, write the letter for it, win it back a day later for 0.50, and give
  it up again at once. Weighed: following only the old player's own win. A stranger could then read who won. An adopted
  character given up inside the week would prove its new player is not the old one, since the old one could not have.
  Following every placement reads the public placement alone.
- It does not follow creating a character, nor an admin's restore. Neither is a return from the Pound. A player who makes
  a character, gives it up and makes another meets the three days for each one they want back, and the week after it.
- A character that came out by an admin's retirement has no wait after its restore, in either direction.

## 2. The clocks

| Wait | Runs from | Read from |
|---|---|---|
| Take back | The open stay's beginning, the time of its `give_up` Act | `pound_stays.at` |
| Give up | The end of the character's latest stay, where it ended as `reclaim` or `adoption` | `pound_leaves.at` |

Both are moments the Pound already writes under the character's lock. Nothing new is stored: a wait is the moment plus the
setting as it stands now, so a retune changes waits already running, and a wait ends with no job to end it. It is open at
the very moment it ends. A reclaim that already waits on a file is never undone by a longer wait set after it was asked.

## 3. Races

`give_up` and `reclaim` read the wait after they hold the account's row and the character's, by `clock_timestamp()`.

- **A give-up and a reclaim at once.** The second reads the stay or the leave the first wrote, and is refused by its wait.
- **A reclaim and the first letter, as the wait ends.** PR 8's locks decide the order. Either the character is back and
  the letter is refused, or the file opens and the reclaim waits on it.
- **A reclaim and a close.** One before the wait ends is refused and the close goes on. One after it is PR 8's race.
- **A close that lands a waiting reclaim** starts the give-up wait at that leave.

## 4. The settings

An optional group of its own, beside `pound`:

```ts
readonly poundWaits?: { readonly takeBack?: Span; readonly giveUp?: Span };
```

It can't be two more fields of `pound`: the laid tests of the Pound's PR 1 hold that group to exactly its five, in the
engine and in Divided World. With no group, or with a wait left out of it, there is no such wait and every function
answers as PRs 7 and 8 wrote it. So no laid test needs an amendment. Divided World sets `takeBack` to 3 days and `giveUp`
to 7 days. A span is in hours, days or weeks and at most 60 days long, so that a mistyped setting can't hold a character
for years.

`screen_settings` shows the group, since the dialog, the panel, the letter form and the Strategy Guide say its lengths.

One release is enough: it is a new, optional group, and an old function drops a group it does not know.

## 5. The masks

- **A refusal's time goes only to the character's own player.** `reclaim` asks first whether the caller has the open stay,
  and a stranger gets the words they get today, before a wait or a lock is read. `give_up` refuses a stranger in
  `played_by`'s words first. So does `played_by`, whose words for a waiting character change only for its own player.
- **The two times on My characters** come from `my_characters`, which holds the caller's own rows.
- **The Pound page and the Pound thread say nothing new.** Neither says when a character's player could take it back. The
  give-up's time and the instance's settings are public, so anyone can work it out, and nothing else.
- **What an Act now implies.** That a reclaim came three days after its give-up, and that a give-up came a week after a
  placement, holds for every character alike. Under question 1's A it tells a stranger nothing of who adopted.
- **No function is added that a player could call with somebody else's character.** The view writes the two reads itself.

## 6. Ways out

| State | Its way out | Where it says when |
|---|---|---|
| Given up, inside the wait | The wait ends by itself; or it is adopted; or an admin retires it, and can restore it at once | The dialog before, the panel, the refusals |
| Wait ended, a file unruled | PR 8's: one reclaim, and the file's close | The panel, as Task 13 of the Pound |
| Back, inside the give-up wait | The wait ends by itself. The character plays as any other meanwhile. An admin may retire it | Beside "Take it back" before, the letter form before, the panel, the refusal |
| A full roster, every character in its give-up wait | The first wait to end frees the player to choose; at most a week | Each character's panel |

An admin's `retire_character` and `restore_character` read neither wait.

## 7. The words

For the owner (question 3). Lengths come from the settings and times from the clock; "3 days" and "7 days" are Divided
World's.

| Where | Words |
|---|---|
| The dialog "Give up {name}?" | "Its slot frees now. Another player can adopt it, with a class of their own choosing. You can't take it back for 3 days. After that you can, unless somebody has adopted it." |
| Panel, inside the take-back wait | A disabled button "Take it back · opens Dec 26", and "You can take {name} back from Dec 26, 4:10 PM, unless somebody adopts it first." |
| Panel, beside "Take it back" | "Once it's back, you can't give it up again for 7 days." |
| Panel, inside the give-up wait | A disabled button "Give up · opens Jan 2", and "{name} came out of the Pound less than 7 days ago. You can give it up from Jan 2, 4:10 PM." |
| The letter form | "If you're chosen, you can't give it up for 7 days." |
| `reclaim`, refused | "you can take that character back from 2026-12-26 16:10 UTC, unless somebody adopts it first" |
| `give_up`, refused | "that character came out of the Pound too recently; you can give it up from 2027-01-02 16:10 UTC" |
| Anything else done through a character inside the take-back wait | "that character is in the Pound; you can take it back from 2026-12-26 16:10 UTC, unless somebody adopts it first" |
| The Strategy Guide | "Once you give a character up, you can't take it back for {{setting:poundWaits.takeBack}}, and somebody else might get it in the meantime. I'm told this is called a consequence. When a character does come out of the Pound, whoever has it is keeping it for at least {{setting:poundWaits.giveUp}}." |

The two buttons follow the Turn's, which says "Turn · opens Dec 5" while its cooldown runs. Both open by themselves on a
page left open. The third refusal replaces "you can take it back from My characters", which would be false during the
wait; that sentence stands once the wait has ended, and wherever no wait is set.

## 8. Where it fits

- **Dark.** Everything here is behind the Pound's own flag, `the-pound`, until PR 16 of the Pound lifts it. No function
  gains a grant.
- **The SQL and the settings** land after the Pound's PR 8 and before its PR 9, whose `my_characters` is then copied with
  the two times in it.
- **The data layer and the screens are built once.** The Pound's PR 12 lays and builds this plan's Task 2 with its own,
  and its PR 13 this plan's Task 3. Those tests are apart from the Pound's pack because that pack's tests run with no
  waits set, and hold how the screens read then.
- **The Pound's PR 16** writes the Guide's sentences above into its section. Its e2e walk gives up and takes back in one
  sitting, so its world sets no waits.
- PRs 10, 11, 14 and 15, and the re-debut, change in nothing.

**At a busy instance.** Each wait is one read of the character's latest stay, by `pound_stays_by_character`, and of its
leave by key. `played_by` runs on every write, and reads the wait only once it is refusing. `my_characters` reads both for
the caller's own characters. The waits also lower how often the Pound's thread is written to, which the Pound plan's
review focus asked about.

**The layers.** Engine: the waits, the refusals and the screens' words. Instance: the two lengths and the Guide's
sentences, through `Settings.poundWaits` and the guide.

## 9. Questions for the owner

Sent to the coordinating session on 2026-12-23. The plan is written on the recommendations, marked A.

1. **Does the week also follow a character that leaves the Pound by a letter?** **A (recommended):** yes, whoever was
   chosen. B: only when the old player wins it back. C: no, taking back alone.
2. **A reclaim asked inside the three days.** **A (recommended):** refused, with the time it opens. B: remembered, and it
   lands by itself.
3. **The words** of section 7.

**Answers** (the owner, 2026-12-23, relayed by the coordinating session): A to all three. They read and approved the
dialog, the panel's lines, the letter form's line and the Guide's sentences as section 7 has them. They were told that the
refusals say the same with the exact time, and have not yet read those lines word for word; the PR of this design quotes them.

The owner approved the three refusals word for word, as section 7 has them, on 2026-12-24.
