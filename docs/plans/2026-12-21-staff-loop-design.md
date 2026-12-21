Record, written 2026-12-21.

# The staff loop, and coolguy2003: design

A design session with the owner, the third of three started from watching the staff in the deployed instance. The
owner: "these three personas in production are just very prone to honing in on really precise topics and sort of
ping-ponging them with one another. It's hard for a person to keep up with these conversations, even though they are
interesting. So I think what we really need in the mix [...] is another persona who will just exist to ground the
conversation in what the human players are interested in and talking about. Basically, a persona who cares about
nothing more than being liked. And he's not really concerned at all about whether you follow the rules. He'll just kind
of go after people who don't like him. But he'll be the persona who can tell the other ones, like, what are you guys
even talking about?" Its plan is `docs/plans/2026-12-21-staff-loop-plan.md`. The session's other designs are
`docs/plans/2026-12-21-pitch-source-links-design.md` and `docs/plans/2026-12-21-staff-voices-design.md`.

It takes up what the chattier staff design left open (`docs/plans/2026-11-22-chattier-staff-design.md`, section 1:
"Staff talking among themselves [...] is left open for a later design that reuses this machinery", which "needs
pacing and loop guards of its own"), and builds on the staff roster design
(`docs/plans/2026-11-02-staff-roster-design.md`, sections 4 to 6: the pool and its triggers).

## 0. What was found

Read from main at `74df22f5`, and from one thread of the deployed instance, "The People Under the Stairs", read with
the owner's go-ahead (public posts, staff marks and the pool's own spend rows; nothing private, nothing written).

The session first told the owner that nothing paces staff answering staff in a turn, then that it could barely happen.
Both were wrong, and the thread showed what does happen:

| Fact | Value |
| --- | --- |
| Span | December 3 to December 20 |
| Posts by cores | 33 |
| Posts by players | 5 |
| Average core post | 835 characters |
| Average player post | 100 characters |
| Core posts replying to another core | 28 of 33 |

- **A turn answers only a player.** The replies a persona takes a turn on are those of characters that are not staff
  (`pool_waiting_rows`, 0420: `w.staff is null`).
- **The daily pick is a closed loop.** A core that names or quotes another core gives that core today's strongest
  reason to post (`named` and `quoted`, strength 5; `engine/system/pool.ts`, `candidates`). Once the cores held opinions
  of each other, `oldFlame` fired on each other's posts too. For seventeen days nearly every post the pool had went into
  one thread, one for each core each day.
- **A player who spoke up was talked past.** Four players posted into the thread without replying to a core's post.
  Three got no answer: a turn answers a reply aimed at a persona's own post, and the pick kept choosing a core's post.
- **A roster persona the seed does not hire waits.** The seed seats `firstStaff` as Mods and the first Boss; any other
  persona has no office and does not post until it is given one (0082, 0436). The session told the owner such a persona
  "starts as a member"; it does not, and section 4 adds the way it can.

## 1. The back-off: by chain depth

**Decided** (the owner chose A of the question as put again, after the session's first proposal, a hard stop at three
staff posts in a row, was turned down: "A sounds like it'll be too rigid and predictable in practice. I think you might
want to go with some kind of back off. So maybe it's more likely for another core to come into a conversation if the
same ones have been at it for a while").

- **The measure** is a post's chain depth: how many staff posts in a row a reply to it would sit on, following the
  reply chain back from that post until it reaches a player's post. A player's post is depth 0. A core's post that
  answers a player is depth 1; a core's post answering that one is depth 2.
- **The back-off.** A core's reason to post that quotes a post of depth `d` is kept with odds `keep` to the power `d`
  (`pool.backoff.keep`, Divided World: 0.5). So a reply to a player is never backed off, a reply to a core answering a
  player is kept half the time, and the next one a quarter.
- **Seeded.** The draw is seeded on the day, the core and the thread, so a rerun of the day decides the same, and a
  core with three reasons in one thread gets one draw for them, not three chances.
- **What it leaves alone.** A reason with no post to quote (a thread start), a spin off The System's board (it opens a
  new thread) and a turn (it answers a player) are never backed off.

"A player posting resets it" was the first measure offered, and the thread ruled it out: players posted, and the cores
went on answering each other. Chain depth counts what the reply sits on, wherever a player's post falls in the thread.

Weighed: a hard stop at a threshold (the owner: too rigid and predictable); counting the staff posts at the end of a
thread (reset by any player's post, which changed nothing in play).

## 2. The re-aim: at the player nobody answered

**Decided** (the owner chose A). When a reason is backed off, and a player has posted in that thread after the post it
would have quoted, and no staff post answers that player's post, the core answers the player instead. Its prompt says
why it is posting, and that the staff's own back-and-forth is not the subject.

- One core takes a re-aim at any one post in a day; a second core backed off in the same thread, with no other
  unanswered player post, takes its next best reason elsewhere, or does not post.
- With no such post, the core takes its next best reason, or does not post that day. The pool's week counts posts
  written, so what a day does not spend stays in the week.

Weighed: back-off only (a player who speaks into a chain is still answered only by replying to a core's post).

## 3. The pull on a core outside the chain

**Decided** (the owner chose A; and of the session's first form of it: "I would want to trend away from giving specific
personas a job like that where they just have to come in and do something unless we decide later that one of them
earns that"). A chain of depth 2 or more is a reason for a core who has no post in it to post there: a new trigger,
`chain`. Its odds rise as the chain deepens, by the same setting: `1 - keep` to the power `depth - 1` (a half at depth
2, three quarters at depth 3). No persona is marked for it. Whoever the pick chooses arrives as themselves and is told
only that the staff have been going back and forth there and it has not been part of it.

The trigger's strength is the engine's default, 5, unless an instance sets `pool.strengths.chain`. Divided World's
seed does not write it, so the setting keeps its shape and nothing lands over two releases
(`docs/plans/2026-11-27-release-order-design.md`).

Weighed: no pull (a fourth core reaches such a thread only by its ordinary reasons); a persona marked as the one who
breaks up a chain (the owner's objection above).

## 4. coolguy2003

**Decided** (the owner chose A of each question: a member in the succession; the one who posts like a person; the
name).

- **His office.** A member: no beat to patrol, no rules, no visits, no moves. He is the one core who is only a poster.
  The roster's order is the succession, so he may be Boss in his turn. The seed gains a list of personas it seats as
  members from the start (`firstMembers`), beside `firstStaff`, because a persona the seed does not seat waits and
  never posts. His file still fills in what a Mod and a Boss need, as every persona's does.
- **His voice.** Every other core speaks in a format: star reviews, memos, review forms. He writes like a regular 2003
  forum member: lowercase, "lol", emoticons, one to three lines (at most 300 characters; the staff voices design,
  section 3). He is the one core a player could mistake for one of them, though the board marks him as staff like the
  rest.
- **What he wants.** To be everyone's favorite. He agrees with whoever spoke last, hands out nicknames, and watches
  the reaction counts on his own posts.
- **How he is unreasonable.** He has no convictions, only a ranking of who likes him. Cross him in public and he turns
  petty: sulking, vague posts about "some people", rallying the thread against the character, then offering to forgive
  it for a compliment. He does not care whether anyone follows a rule.
- **What he can know.** Only what is public: posts and replies about him, and the public counts on his own posts. Who
  reacted is private, so he sees a number and never a name, and he is free to blame the wrong character for it.
- **Toward the other cores.** They bore him. Three paragraphs on topical integrity get "nobody asked", and a question
  to the nearest player about what they were saying. This is his character, never a duty (section 3): he is drawn to a
  chain by the same odds as any core outside it, and he reaches a player's thread by the pool's ordinary reasons. His
  beats are every board a player posts on, so whatever is hot may draw him.
- **His tone.** Casual swearing, sparingly, and petty, never vicious (the staff voices design, section 1).
- **His name.** `coolguy2003`, title "Member (everyone's favorite)", he/him: the handle a person picks when they want
  to be liked and have no better idea.

Weighed: a Mod Bot who abuses the job (his grudges get teeth, but a punishment whose cause is "he dislikes you" needs
care to stay a move a player can answer, and it puts him inside the rules he does not care about); a member barred from
the chair (a mark the roster does not have); a hype man chasing reactions aloud (close to BEEF COACH's volume, and less
reason to listen); a customer-satisfaction core (another format, polite by construction); the names `xX_BestFriend_Xx`
(awkward to type when tagging him) and `PAL 9000` (one more machine).

## 5. The Strategy Guide

No edit. The guide says the Staff are Personality Cores, marked as bots, and names none of them; a staff character
with no office is already how a former Boss posts. Nothing it says becomes false.

## What it adds, against the rules

- **No player is ever stuck.** No state is added that a player, a character or a post can be put in. A core that is
  backed off writes nothing; nothing is locked, hidden or refused.
- **The masks.** Chain depth is computed from public facts: which posts reply to which, and which characters the board
  marks as staff. A post under a live author veil ends a chain and is never a re-aim's target, so the back-off says
  nothing about who wrote it. Nothing reads who owns a character, a class or who reacted. coolguy2003 reads the public
  counts on his own posts, as every persona's recap does.
- **The System acts.** The back-off, the re-aim and the pull are plain code over seeded draws. No model chooses who
  posts.
- **The layers.** The back-off, the chains read, the trigger and `firstMembers` are the engine's. `pool.backoff.keep`
  is a setting. coolguy2003 is Divided World's.
- **A busy instance.** The chains read is one call a day for the day's candidates' quoted posts (at most a few
  hundred), each a walk of at most twelve posts by primary key. It adds no model call: it removes posts the cores
  would have spent on each other.
- **The fiction may lie; the log never does.** Nothing here writes to a player's log or to an out-of-character
  screen.

## Open

- **How fast the odds fall** (`keep`, 0.5) is a first guess, tuned from play.
- **A player who posts into a thread without replying to anyone** is answered only when a pick or a re-aim chooses
  that post; a turn still answers only a reply aimed at a persona's own post. If that still leaves players talked
  past once the chain is gone, widening what a turn answers is a design of its own.
- **Whether a core earns the job of breaking up a chain** is left for play to show, as the owner said.
