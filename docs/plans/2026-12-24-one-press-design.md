Record, written 2026-12-24.

# One press happens once (design)

A design session with the owner, out of #2584 and its PR #2590. The plan is `docs/plans/2026-12-24-one-press-plan.md`.

## 1. What is wrong

A press goes to the `act` function, which writes and answers. Where the answer is lost, the page cannot know whether the write happened. Today each
form looks for its effect: the play form reads the post's plays, the composer reads the thread for a post of the same words, the spin form reads the
threads spun from the Act, and a trade says to look at the Mine tab. Then it offers to send again, which writes a second time where the first landed.

A look is a guess. Four reviews of #2590 each found another way for it to be wrong: a play on the post shows its mask, its card and its Act, never
which press made it. #2590 stops guessing by saying "look first". That is honest, and it leaves the work to the player.

## 2. Decisions

- **D1. Every press through `act` carries an id of its own, not only a card's play.** The owner: "everything you do". Buying twice, posting twice and
  trading twice are the same fault through the same door. *Rejected:* plays alone, which leaves the fault everywhere else.
- **D2. The page finishes it quietly.** The owner: "finish it quietly". The page sends the same press again by itself for about ten seconds. If the
  first landed, its answer comes back; if it never arrived, it goes through now. *Rejected:* asking what happened and leaving the press to the player,
  who would then fix what the page could.
- **D3. After those ten seconds nothing is sent without a press.** When the connection is back the page asks what came of it, and the asking closes a
  press that never landed, so a copy still on its way is refused. So a play cannot land minutes later as a surprise, and no "maybe" is left.
- **D4. The answer is kept in the transaction of the write.** `act_once` claims the id, runs the write and keeps its answer, or does none of them. A
  refusal rolls the claim back. Two copies at once: the second waits on the claim and is given the first's answer. A prototype did this on the real
  `post` on 2026-12-24: a replay gave the same answer with one post written, a closed id refused a late copy, and two at once wrote one.
  *Rejected:* a check in the function before the write, which two copies can both pass. *Rejected:* an id argument on each of the 30 SQL functions,
  30 changes to say one thing. *Rejected:* PostgREST's pre-request hook, which can claim but cannot keep the answer, and is a setting an instance
  could lose.
- **D5. The words.** Approved by the owner, with "did go through" changed to "went through":

| When | The words |
| --- | --- |
| A play has no answer | No answer came back for your Whoops! What you filled in is kept. Playing it again is safe: it won't go through twice. |
| A reply has no answer | No answer came back. Your reply is kept. Sending it again is safe: it won't post twice. |
| A purchase or a trade has no answer | No answer came back. Trying again is safe: it won't go through twice. |
| Back online, it landed | Your Whoops! went through. |
| Back online, it did not | Your Whoops! didn't go through. What you filled in is kept. |
| Pressed again with new words, and the first had landed | That play landed, so playing this makes a second one. |

The same line for the others: "That reply was posted, so sending this makes a second one.", "That edit was saved, so saving this makes a second one." and "That thread was
posted, so starting this makes a second one." (or "spinning this"). An edit and a thread have their own last sentences: "Saving it again is safe: it won't save twice." and
"Starting it again is safe: it won't make two threads." All of them are the owner's, who dropped each "did" from the first drafts.

## 3. How it works

**The id** is a random UUID the page makes at the press. The request to `act` gains `request` (the id) and, on any copy after the first, `again: true`.

**The table** `requests` holds one row for each claimed id: the account, the id, a digest of what was asked, the answer, and when. It is private, with
row security and no grant. An id closed without landing has an empty digest. Rows older than seven days are deleted by a daily job.

**A copy marked `again`** is looked up before anything is decided, since the first may have spent the card or filled the post, and the rules would
refuse the copy for what the first did. If the look finds nothing, the action is decided and written through `act_once`. If it is then refused, the id
is closed before the refusal is said, and the closing says so if the first landed meanwhile. So a refusal of a resent press is always the last word.

**The digest** is of the request without `request` and `again`. An id sent with another request is refused.

**`settle`** is a new action: it closes the id, or gives the answer kept for it.

**What the page keeps.** An unanswered press is kept on the device for the account: its id, its action and when. It is settled when the browser says
it is online, when the page is seen again, when the page loads, and when the same form is pressed again. One older than six days is dropped, and the
words kept with it stay.

**A press again** settles the last one first. If that one landed the form says so and closes as it does for a play that landed, and nothing is sent. If
it did not, a new press goes out. Where the player changed the words after a press that landed, the words stay and the form says "That
play landed, so playing this makes a second one.", and the next press plays them.

## 4. What it leaves alone

- `saveEffect`: each save replaces the last, so an old one sent again would undo a newer one. It carries no id.
- `openAccount`, which already finds its own effect.
- `createInvite` and `reissueInvite`: their answer holds the invite's code, which the database keeps nowhere, and a kept answer would. They stay as they are.
- The other doors (avatars, outfits, trophy pictures, appeals to the staff). A later design may take them.

## 5. The rules it is held to

- **A response never proves a private fact.** The table answers only for the caller's own account, and an id of another account's reads exactly as one never
  sent. No id appears in an Act, an alert, a broadcast or a public read. What a caller learns is their own press's answer, which they would have had.
- **No player is ever stuck.** An unanswered press ends by its answer when the connection returns, by a press again, or after six days. Kept words can always be cleared.
- **Append-only.** No Act changes. `requests` holds transport, not play.
- **The layers.** All of it is the engine's. An instance adds nothing.
- **Portable.** Plain SQL and the `act` function. The table is not exported: it holds only the last week's answers, and an imported forum's pages have no press to ask after.
- **At a busy instance** a write gains one insert and one update on a row found by its key. The table holds a week of presses. The daily delete goes by an index, in batches.

## 6. Open

Nothing waits on the owner. The other doors are left for later (section 4).
