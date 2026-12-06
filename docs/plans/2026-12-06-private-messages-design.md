Record, written 2026-12-06.

# Private messages: design

A design session with the owner. Private messages are a classic forum feature the board does not have yet, and they
would be the first thing in the board's private world: the alerts design's table of the two worlds left that cell empty,
"an in-character private message would be the first" (`docs/plans/2026-11-02-alerts-design.md`, section 1 and Open).
The plan is `docs/plans/2026-12-06-private-messages-plan.md`.

The owner settled these before the session:

- **Per character.** A conversation is between characters, never players. "You can invite two characters to a
  conversation who turn out to be one player, and nothing in the game ever has to reveal that."
- **Three or more.** A conversation may hold more than two characters, "for the ability of 3+ characters to conspire
  together instead of capping it at two."
- **No cards and no reactions** on a private message.
- **The board, not the glass.** The screens are in the board's world and its House style
  (`docs/plans/2026-10-29-two-worlds-design.md`).

Each section below was put to the owner as one question with alternatives and a recommendation. Where the owner chose
the recommendation as put, the section says what was put.

## 1. Storage: tables of their own, not `acts`

**Decided** (the owner: "B is right"): a conversation and its messages live in tables of their own (`pm_conversations`,
`pm_messages` and the rows beside them), append-only on the model of `acts`, never in `acts` with a privacy flag.

Every signed-in player may read every Act (`supabase/migrations/0001_core.sql`, the policy `read on acts … using
(true)`), and about two hundred migrations read `acts`, a hundred and twenty-five of them through `acts_public`: the
digest, feeds, search, mentions, profiles, thread lists and what The System reads. Each was written knowing every Act is
public. A private message in `acts` would have to be left out by each of them, and by every reader written later, and a
reader that forgot would leak silently (a message in a digest, a message counted in a post count). In tables of their
own a message is private by default: a reader that never names the table cannot leak it, and no API role reads the
tables at all (section 9).

What is reused is what the owner pictured reusing: the BBCode parser and renderer, the postbit, the composer, quoting,
History, paging and the poll's rules and look. What is written again is small: a conversation's sequence counter, its
append-only guards, and its writers. A message is not an Act; it keeps the Act's rules (section 10).

Weighed: a private flag on threads in `acts` (most reuse, every reader a possible leak); `acts` behind a build check that
refuses any reader without a privacy filter (safer, but a guard over two hundred places for good, with a self-test for
each way a message could slip past it).

## 2. Shape: a conversation, dressed as a 2003 inbox

**Decided** (the owner: "C works"): underneath, a conversation is a private thread with a set of participants and
messages appended in order. On screen it reads as a 2003 PM system: an Inbox and Sent Items, each a table of
conversations with an envelope, a subject, the participants and the last message's time. The subject is set when the
conversation starts and never changes. Opening one shows its messages laid out as a thread is, under its participants.
Sent Items lists the conversations a character started. Dropping someone means starting a new conversation without
them; the old one stays whole.

Weighed: letters as phpBB 2 had them, each message standalone with its own To: line and "Re:" subject (most period, and
a reply can drop someone, but a three-way conversation is scattered across letters); conversations shown as a later
forum shows them (reads well, looks like 2010).

## 3. Who is in it, and the ways out

**Decided** (the owner: "Agreed as written"):

- **Starting.** Any debuted character may start a conversation with one or more other characters, up to the setting
  `pmParticipantsMax` in all (the starter included; Divided World seeds 8). The cap counts characters. Inviting one of
  your own other masks is answered exactly as inviting anyone else.
- **Adding.** Any participant may add a character, within the cap. The newcomer sees the whole conversation from its
  first message. A line in the conversation says *"Gloomba added Pipewrench."*
- **Leaving.** Any participant may leave at any time. A line says *"Wario left the conversation."* From then the
  character can neither read the conversation nor receive anything in it, until a participant adds it again. Leaving is
  the way out of a conversation a character did not want.
- **Ignoring.** A character may ignore another character. An ignored character cannot start a conversation with it or
  add it to one. A character may also turn private messages off ("Accept private messages: on / off"), which refuses
  every start and every add naming it. The refusal says so in character, naming the character that refused ("Wario
  isn't accepting messages from you"): it says what the target chose, never who owns it. Ignoring is also the way out of
  being added back: a character you ignore cannot pull you in again.
- **No one left.** When every participant has left, the conversation is kept, since nothing is destroyed, and no one can
  open it.

Weighed: only the starter may add (closer to vBulletin, but the starter becomes a gatekeeper and a conspiracy loses
"bring in my friend"); a newcomer sees only what came after it was added (safer for the others, less of a decision).

**Decided in planning:** a Mod Bot cannot be ignored, and turning private messages off does not refuse a Mod Bot
(section 4): no 2003 board let a member ignore a moderator. The way out of a Mod Bot's conversation is to leave it.

## 4. The System: it sends, and it does not read players' conversations

**Decided** (the owner: "Agreed A"):

- **The System never reads a conversation between characters.** No message goes into a model's prompt, a ruling, a
  digest or The System's read of the board. So no public ruling can quote or hint at a private word, and the model's
  cost grows with public play, never with private chatter.
- **A Mod Bot may send.** Mod Bots are characters (`characters.staff_kind = 'bot'`, `supabase/migrations/0043_staff.sql`),
  so a Mod Bot may start a conversation with a character, as the classic "You have received a message from a
  moderator". Its words are posted model text, which "The System acts" allows.
- **The fiction may bluff.** A Mod Bot may say in character that the mods read PMs. Settings says plainly that they do
  not (section 8).

Weighed: The System reads every conversation as part of the state of play (the paranoia made real, but a public ruling
built on a private word leaks it, and the safety that makes conspiring fun is gone); The System has nothing to do with
private messages (loses one of the most period touches).

**Decided in planning, for the owner to confirm in review.** "A Mod Bot replies when answered" needs the Mod Bot to read
the conversation it is in. So the line is drawn at participation: The System reads a conversation only where one of its
Mod Bots is a participant, and only to write that Mod Bot's part. A player who writes to a Mod Bot knows the Mod Bot
reads it. The settings sentence says so (section 8).

**What this plan builds of it.** The engine's storage holds a Mod Bot as a participant, and two service-only writers let
The System start a conversation as a Mod Bot and send a message in one it is in. No event calls them yet, and no Mod Bot
reads or replies: which events send a Mod Bot's message (a warning, a word before a ban, an appeal's answer) and how it
answers belong to the staff design's parts, each in a later design. Until that design, a player cannot start a
conversation with a Mod Bot or add one, since a conversation no one will ever answer is a message into nothing; a player
may reply in a conversation a Mod Bot started, and leave it. The refusal is in character ("Moderators don't take
private messages"). The design that gives a Mod Bot its replies decides whether players may then write to one first.

## 5. Polls

**Decided** (the owner: "Agreed A"): any participant may attach a poll to a message, as a post may carry one
(`docs/plans/2026-11-20-polls-design.md`): public or secret ballots by its author's choice, one ballot per participating
character, a change is a new ballot, closing by its time or by its author. A character that leaves keeps the ballot it
cast and cannot cast another while it is out; a character added later may vote. The rules are `engine/rules/polls.ts`'s
(the draft's checks and the counts), reused as they stand; the storage is the conversation's own. The look is
`engine/ui/polls`'s.

Weighed: polls in a later design of their own (a smaller plan, but the poll is designed already and the private one
copies it); no polls.

## 6. Real moderation: a report opens the conversation, and nothing else does

**Decided** (the owner: "A works"): a participant may **Report to admins** any message in a conversation, and any
version of one in its History, through the same glass layer and form a post has
(`docs/plans/2026-11-02-conduct-design.md`, sections 1 and 2). Then:

- The admin handling the report sees the conversation as it stood at the report: every message and line up to the
  reported one's report time, including what came before the reporter joined, and nothing after.
- The admin's opening is a row of the report's record: which admin opened it, and when.
- The outcomes are the six the conduct design has. A hide covers a message version as it covers a post version: a
  layer, never a deletion.
- No admin can list or open conversations otherwise.
- The code of conduct and Settings say so plainly (section 8).

Weighed: admins may read any conversation at any time, said plainly (honest, and how most forums worked, but the admins
here are friends in the game, and it weakens the safety that makes conspiring worth it); a report shows the reported
message alone (the most private, but harassment needs its context to be judged).

**Not required** (the owner): that an admin with a character in the conversation may not take its report. "With only one
admin it would make conversations with any of that admin's characters unactionable."

## 7. What a conversation shows, and to whom

**Decided** (the owner: "Looks good including receipts"):

- **Each mask its own inbox.** The board shows the inbox of the mask the player acts through, as though each mask were
  its own forum login; switching masks shows the other's. The banner's navigation shows **Messages**, with the current
  mask's unread count beside it ("Messages (2)").
- **One alert across a player's masks.** A new alert kind, `message`, tells the player which of their masks has unread
  messages and in which conversation ("New private message for Pipewrench"). It is derived, as `followed` is: one per
  conversation with unread messages, computed when Alerts or the HUD's count is read, never a row per message. Its live
  nudge is a broadcast on the account's private channel. A message from one of the player's own masks never raises it.
  The owner: the arrival is "an alert about the board, which aligns with other alerts like quotes, reports etc."
- **Reading is per mask.** Opening a conversation marks only the mask it was opened through as having read it, never a
  sibling mask in the same conversation: marking both would mark them in the same instant, a pair computed from one
  account holding both, as the presence migration forbids (`supabase/migrations/0041_presence.sql`).
- **Read receipts.** The participant box shows each participant's last read ("Gloomba · read Dec 6, 9:20 PM", or "not
  yet read" for the latest message). Like a post's time, it is a clue built from each mask's own activity.
- **Presence.** A mask on the Messages pages is in the index's "Who is online", as on any board page, and no place is
  named.
- **No public trace.** A message is in no post count, profile, search, feed, digest, settlement or read of The System's,
  and earns no Aura. A mention in a message is drawn as a mention is, and writes no `mention` alert: the conversation's
  own alert covers its participants, and a character outside it hears nothing.
- **Quotes stay inside.** A message may quote a message of its own conversation, or a public post. A message's id is
  never resolved outside its conversation: a public post that names one in a quote shows it as a quote of nothing, as
  any id that names nothing is shown, so the board never vouches for a private word.
- **Live.** A message sent is broadcast on the private channel of each participant's owner, one event per participating
  character, from the outbox after the sender's answer, so neither the answer nor its timing depends on who owns whom.

Weighed: no receipts (quieter; the owner kept them for the drama); an inbox across all of a player's masks (it would
show the player's masks side by side, which is fine for the player but unlike a forum login).

## 8. The screens

**Decided** (the owner: "Layout looks right"), in the board's world and the House style. The shaped brief (impeccable's
`shape`, run with the owner) is the plan's, and is quoted there whole.

- **Ways in.** The banner's **Messages** (signed in, acting through a mask). A **PM** button on a post's bar beside
  Quote, and **Send a private message** on a character's profile, each opening Compose with that character in To:; neither
  shows for the mask the player acts through, and both show for the player's other masks as for anyone's.
- **Routes.** `/messages` (Inbox), `/messages/sent`, `/messages/new?to=…`, `/messages/:id` (paged as a thread is,
  `?page=N#m-M`).
- **The glass.** Each mask's switch for private messages and its ignore list are in My characters, beside its other
  switches, plainly. The alert is drawn in Alerts as the others are. Report to admins is the conduct layer's.
- **Settings and the code of conduct** say, plainly: *"Private messages are private. The System never reads a
  conversation between characters; a Mod Bot reads a conversation it is in. Admins read one only when someone in it
  reports it to them, and then only up to that report."*

Asked in the shape step (the owner): the arrival is the glass alert and the header count, never a popup; no folder-full
bar, since there is no limit and a bar would describe a mechanic that is not there; a To: name that cannot receive is
refused at Send, naming it, with the draft and the other names kept, never greyed out in the picker, which would show
who has ignored you as you type.

## 9. The masks

Every response, payload, event and timing the change adds, and how none is computed from a private fact:

- **Reads go through the mask.** No API role reads a `pm_` table. Every read is a function given the character the
  caller acts through (`through`), which checks that the caller plays it and that it is a participant now. A
  conversation that does not exist and one the mask is not in are answered alike ("not found"), so a player acting
  through A learns nothing of a conversation only their B is in.
- **Writes count characters.** The cap counts characters. An invite, an add or a start naming one of the caller's own
  masks is answered as any other. A refusal reads public facts and the target's own choice (ignored, messages off, a
  Mod Bot, the cap), never who owns the target.
- **Reads mark one mask.** A read marks `through` alone.
- **Alerts and broadcasts.** The derived alert reads the caller's own marks and own masks. Broadcasts go to every
  participant's owner, one per character, queued and sent after the answer.
- **Receipts and presence** are each mask's own activity, a clue the game keeps.
- **An admin's read** of a reported conversation names characters as the board does, and the admin's screen shows true
  authors as real moderation already does.

## 10. Append-only

A message is never edited in place. An edit is a new row pointing at its message, shown in History; an add, a leave, a
poll, a ballot and a close are each rows of the conversation too. The derived rows (who is in it now, each poll's
latest ballots, each mask's read mark, the conversation's last activity) are state the rows above point at, kept beside
them, as `threads.next_seq` and `poll_latest_ballots` are. A hide is a conduct decision layered over a version.

## 11. Ways out

- A conversation a character does not want: **Leave**, at once, on its screen.
- Being added back: **Ignore** the adder, or turn messages off, in My characters.
- A Mod Bot's conversation: **Leave** it.
- A message refused at Send: the refusal names who cannot receive it; remove the name and send, on the same screen.
- A hidden message version: the conduct design's ways out (its author's edit, or an admin's unhide).
- A poll: closes by its time or its author, as a post's does.

## 12. The layers and the releases

- **Engine:** the tables, writers and reads; the `message` alert kind; the screens, the routes and the ways in; the glass
  switches; the conduct report on a message; the Mod Bot writers. Words a player reads are the engine's defaults, which
  an instance may replace through `InstanceUi.copy`.
- **Instance:** `pmParticipantsMax` in its settings seed; whether `message` toasts, in its toast defaults; its own words
  where it replaces the defaults.

A new value in a closed list (`ALERT_KINDS`) lands over two releases
(`docs/plans/2026-11-27-release-order-design.md`), as `mention` did: the first release carries the migration and the
functions that accept `message`; a later one has Divided World toast it.

## 13. Open

- **A Mod Bot's replies, and whether a player may write to one first:** the design of the first event that sends a Mod
  Bot's message.
- **Searching one's own messages.**
- **Rate limits on starting conversations,** if spam between masks ever matters.
- **Cards that touch private messages** (a leak, an intercepted letter): a later card design, which would have to answer
  section 7's "no public trace".
