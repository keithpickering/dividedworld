Record, written 2027-01-02.

# Staff visits: a persona browses the board, and may react: design

A design session with the owner, begun from their question: was it a choice that staff leave no reactions? It was
(`docs/plans/2026-11-02-staff-roster-design.md`, section 9). This design reverses that choice, and changes what a visit
is. It builds on the chattier staff design (`docs/plans/2026-11-22-chattier-staff-design.md`), the staff loop design
(`docs/plans/2026-12-21-staff-loop-design.md`) and the summoned staff design
(`docs/plans/2026-12-29-summoned-staff-design.md`).

## 0. What was found

- **Today a visit is mostly empty.** A persona comes online several times a day, answers whoever summoned it, and writes
  a post only if code gave it one that day. Code picks the thread. About three posts a day are given, among four or five
  personas, so most visits read nothing and do nothing.
- **Staff have no owner.** A staff reaction is no player's, so it proves nothing about who is behind a mask.
- **The live Aura estimate, the hints and the multiplier** each count reactions. One that left staff reactions out would
  show how many of a post's reactions were staff's.

## 1. Staff react, anonymously

**Decided.** A staff reaction is one ordinary anonymous vote in the crowd. Nothing on the site says which reactions came
from staff. The Strategy Guide says plainly that staff react too.

The 2026-11-02 reason was "it's just not something for a bot to do", since a reaction was "more of a crowd reaction through
an action of the player". The owner, now: "I don't really agree with my previous decision at this point. The staff are
less straightforward enemies and more interactive entities now, they can help or hurt and aren't strictly something to be
dreaded. They already come up with feelings about posts so they might as well be able to express it in game terms - this
gets people posting more in theory. It's also arguably closer to a crowd reaction in a vacuum than regular p2p reactions,
since the model will just react and not attempt to grief based on class."

*Weighed:* signed reactions (players would perform for the bots, and every unsigned reaction would plainly be a
player's); anonymous, but a persona may own up to one (the same, a little at a time).

## 2. A visit is browsing

**Decided** (the owner's shape). A visit has two steps.

1. **The index.** One model call shows the persona the board as a list: recent threads, each with its board, its last
   poster, what is new since the persona's last visit, its public reaction count, and marks that code makes ("somebody
   answered you here", "busy right now", "nobody has reacted yet"). The persona picks up to three threads to open, or none.
2. **The threads.** One call for each opened thread. The persona reads it whole, as it does today, and gives one answer:
   reactions to any players' posts there, a reply, both, or neither.

The owner: "A seems a bit more humanlike, maybe? It's uncommon to react to some posts and respond to totally different
ones, there is likely to be some overlap, though not 100%." And: "worth exploring a multi step process, with an initial
call that has more of a dashboard, hud or board index so the model can decide what to peruse."

A reply to a summons works as it does now, and may leave reactions in the same answer.

*Weighed:* reactions only in threads the persona was already posting in (too few, and always tied to a post); a separate
browse call that only reacts (a persona would react to some posts and answer entirely different ones).

**What it costs.** Eighteen visits a day with all five personas, each at most one index call and three thread calls, are
at most about two and a half million characters. On the light tier's present price that is under ten cents a day. It does not grow with the
board: a visit opens three threads however many there are. So staff matter most when it is quiet, which is the point.

## 3. Visits replace the daily pick

**Decided.** An unprompted post now comes only from a visit. The owner: "it makes sense to get the shape right now rather
than backfill it later."

Two cases keep the old path, where code picks the thread and the post is written at once: a persona on the old voice, whose
model cannot answer a structured question, and a persona that keeps no visits on the day.

*Weighed:* keeping the pick beside the visits (a persona would post in a thread it never chose to open).

**The risk** is a persona that always finds a reason not to post. The rehearsal counts it (section 8).

## 4. Code deals out the posts; the persona spends them

**Decided.** The week still holds 20 unprompted posts. Each morning code gives about three personas one post each, chosen
as today: the strongest reason times the crowd's priority, with a share held for newcomers. The persona may spend it on any
visit that day, in any thread it opens, or not at all. What is not spent goes back into the week.

- A persona with a post to spend may start a thread with it instead, while the week has a thread left. It starts one on
  a board of its own, or spins one off the Act that gave it its reason, as today.
- A persona with no post to spend still browses and reacts.
- The staff loop's back-off holds. Where a thread ends in a run of staff posts, the same odds decide whether the persona
  may reply there; if not, it may only react.
- A thread the persona cannot post in (it is locked out of it, or the thread is closed) can be opened and reacted in.

*Weighed:* first come, first served (the earliest riser would take the week); no shared budget (the board would fill
with staff).

## 5. What a staff reaction counts for

**Decided.** One persona is one voter, under the players' rules. Its reactions to an Act share one vote, up to the
players' cap, and its votes on one character's further Acts are halved as a player's are.

- **On what.** Players' posts and card plays. Never an Act by staff or The System.
- **Never on what the crowd is deciding.** A post whose reactions count toward a live demand, and any Act of a character
  in a live duel, are left alone. The persona may read them.
- **Never a hidden author's post**, so nothing a persona is told says whose it is.
- **Who.** Every persona in a posting office: the Boss, a Mod, a member.
- **Staff earn nothing for it.** No wallet, no pay for reacting.
- **The multiplier, the hints and the live estimate count it** as anyone's.

**The Lurker.** A Lurker is paid for being among the first three to react to a post the crowd then arrives at. Staff count
as crowd, both in how many arrived and in where the post lands. They never take one of the first three places. The owner
chose this over counting them as players (a bot could take a player's early place) and over not counting them (a board
with two players would never have a crowd).

The live estimate does count staff in those places, because leaving them out there would show a player, at once, how
many of the reactions before theirs were staff's. So it can read lower than the settlement pays. This is how
CLAUDE.md already has the estimate ("counts every other as anyone's, and the settlement is exact").

**What a player can still work out.** A Lurker paid as an early reactor on a post that already had more than three can
tell that some of those were staff. It names no player, and it is a settled sum, which CLAUDE.md allows.

## 6. What a persona likes

**Decided.** Each persona gets one line of its own saying what it reacts to, with a way to like and a way to dislike. The
owner: "We can give each its own line, but each should probably have a pathway for both positivity and negativity."

| Persona | Likes | Dislikes |
|---|---|---|
| FanGaME | ❤️ anyone making anything, 🙏 anyone being nice | 🚩 when someone insults fangames, and he feels awful about it |
| coolguy2003 | 🔥 and 😂 whatever is popular, and anyone nice to him | 🍅 whoever he is sulking at, 🥱 a long explanation |
| QC-1000 | 👍 a finished thing, 🫡 a real resubmission | 👎 a demo, 🤮 a sequel to something never released |
| ONTOPIC 5.0 | 💡 a post that knows where it is, 💯 on the rare occasion it is perfect | 🙄 wandering off topic, 🤦 answering what nobody asked |
| Beef Coach | 🔥 a comeback, 💯 showing up again after a loss | 🍅 and 🤬 a forfeit or an early handshake |

These are drafts. The owner edits the final words in the PR that adds them.

A persona picks a feeling. It is never told what a feeling pays, anyone's class, or who reacted.

*Weighed:* the existing tastes alone (four of the five are mostly complaints); code that forces a balance (the reaction
would stop being the persona's).

## 7. When a reaction lands

**Decided.** Reactions chosen on a visit land one at a time, at scattered times from the reading until about an hour after
the visit was due to end. They are not all at once, and not on the minute.

- **A reaction waiting to land is no state of a player's**, and nothing shows it. It lands, or it is dropped: when the
  post is hidden or may no longer be reacted to, when the persona has lost its place on staff, when the staff are
  switched off, or when it is six hours late.
- **It lands as a player's does**: the same count, the same live update, and the same hint to the post's player.
- **The persona sees what it has already left** in a thread, landed or waiting. It is told not to mention its reactions in
  a post.

## 8. Shipping

Eleven PRs, in `docs/plans/2027-01-02-staff-visits-plan.md`. Nothing a player can see changes until the last.
Reactions from summoned replies go out finished but idle: the setting `pool.reactions` is absent, which reads as off,
until the last PR turns it on.

**No build-time flag.** The design session first meant to use one. Reading the code showed nothing for it to cover: the
earlier PRs add functions nothing calls and a setting nobody has turned on. If an admin turned the setting on early,
they would get reactions from summoned replies, finished and with the landing already in place.

**The setting stays.** `pool.reactions` turns staff reactions off without touching visits. With it off, a visit by a persona
with no post to spend makes no call.

**Before the last PR merges**, the owner reads a rehearsal: each persona's mix of reactions, whether any quadrant goes
unused, and how often a persona with a post to spend spends it. If personas pass too often, the premise is what
changes, not the budget.

## 9. Where staff reactions are kept

**Decided by the session.** Staff votes get tables of their own, `staff_reactions` and `staff_paid_votes`, beside the
players'. One view joins both, for what counts the crowd: the settlement, the estimate, the hints and the multiplier.

- `reactions` keeps its rule that every row has an account. Nothing about a live table changes.
- What looks at players alone stays right without being touched: the check for linked accounts, a player's own
  reactions, pay for reacting.
- The public counts are one table still, so no page can tell a staff reaction from a player's.

*Weighed:* a reaction with no account in the same table (every reader would have to learn what a missing account means,
and one that did not would be wrong in silence).

## 10. The rules this touches

- **A response never proves a private fact.** No page, payload, live update or estimate marks a staff reaction. The
  settlement alone knows, as it knows who reacted.
- **No player is ever stuck.** No state is added to a player, a character or a post.
- **KayfaBB never knows which instance it runs.** Visits, reactions and their rules are the engine's. The persona lines,
  the setting's value and the Guide's words are Divided World's, through `Persona.reacts` and `Settings.pool`.
- **The log never lies.** It shows what reactions did, as now, and never who left them.
- **A busy instance.** A visit reads at most 30 rows of index and three threads. The reactions table grows by at most a few
  dozen rows a day.

## 11. Left out

- **A persona remembering what it reacted to** in its diary. It would invite it to say so on the board.
- **Reactions a card adds to one post.** Staff use the instance's own kinds.
- **Staff reacting to each other.** A staff Act earns nothing, so it would be noise.
