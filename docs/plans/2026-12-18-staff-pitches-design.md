Record, written 2026-12-18.

# Staff-pitched threads: design

A design session with the owner, started from two questions: "Can we give Staff some ability/encouragement to create
entirely new threads if they feel like it: not just spins or references to previous events, but whole new
discussions?" and "Is there some API/feed that we could use to find recent relevant events to reference for these
purposes?" Its plan is `docs/plans/2026-12-18-staff-pitches-plan.md`. Each section was decided one question at a time;
where the owner chose the recommendation as put, the section says so.

It builds on the staff roster design (`docs/plans/2026-11-02-staff-roster-design.md`, sections 4 and 5: the pool and
its one thread a week), the chattier staff design (`docs/plans/2026-11-22-chattier-staff-design.md`: sessions, talking
points, the digest's conversations) and the System design's outside feed (`docs/plans/2026-10-30-the-system-design.md`,
section 4) and real-world list (section 13).

## 0. What was found

Read from main at `c9987567`, and again at the session's end; nothing in the staff machinery moved between.

- **A staff thread start is almost always a spin.** `pool.threadsWeekly` (1 for Divided World) goes to the day's
  highest-scoring pick (`engine/system/pool.ts`, `pick`, `startThread: i === 0 && threadsLeft > 0`). A pick scores from a
  trigger, and a trigger nearly always has an Act, so `onePick` makes the start a spin of it
  (`supabase/functions/chatter/core.ts`, `spins = mayStart && p.act !== null && p.thread !== null`). A plain start on a
  beats board (`beatsBoard`) happens only for the Boss's meltdown stumble, a pick with no thread.
- **A plain start has no subject.** The prompt says only "You are starting a thread" and "There is no thread yet; yours
  will be its first post" (`engine/system/chatter.ts`, `chatterPrompt`).
- **Outside material reaches only the meeting.** `instances/divided-world/system/feeds.ts` lists three RSS feeds;
  `engine/system/feed.ts` keeps item titles only (no link followed, no description kept), and `renderDigest` shows them
  in its "Outside" section. No chatter call sees them.
- **`write_staff_thread`** (0089) writes a staff thread on any board by slug, with none of a player's board checks
  (`not_the_systems`, `lock_board_start`, `not_closed`, as `start_thread` runs them, 0395).
- **A staff note belongs to a post** (`staff_notes.act` is not null, 0085).

### The feeds, tested from the session's container (2026-12-12 and 2026-12-18)

| Source | Answer |
|---|---|
| Nintendo Life, Rock Paper Shotgun, Ars Technica Gaming (today's three) | 200; 25, 100 and 20 items |
| itch.io `games/newest/tag-fangame.xml`, `games/newest/tag-mario.xml` | 200; 36 items each, new fangame releases, noisy |
| itch.io tag URLs without `newest/` | 429 |
| Reddit `.rss`, any subreddit | 403, 404 or 429: Reddit refuses unauthenticated server fetches |
| GameBanana `api.gamebanana.com/Rss/Featured` | 200; 10 items, all games, mostly off-topic |
| SMW Central, Romhacking.net, Super Mario Wiki | 403 behind bot protection |
| Wikipedia's REST "on this day" | 200; 34 events, none about games, nearly all on the real-world list |
| Wikidata SPARQL, games on Nintendo and Sega platforms by month-day | 200 in about a second, noisy with re-release dates; the first-release form timed out at 60 s |
| Wikidata, studios and publishers founded (exact day) and designers' birthdays | 200; about 1,000 and 360 rows |
| Wikipedia's "YYYY in video games" (raw wikitext) | 200, rate limited after a few pages; dated sections: Hardware releases (a table), Major events (a table), Events and Business (bullets), Lawsuits, Deaths, and release tables |

The meeting gives a feed 5 seconds (`FEED_TIMEOUT_MS`), so nothing slow or rate-limited can be read live.

## 1. Who chooses a staff thread's subject: the meeting pitches

**Decided** (the owner chose A). The meeting, which already reads the whole digest and the outside feed in its one
strong-tier call, may pitch a thread in its staff part: a persona, a board and a subject. That persona's light-tier
call writes the thread in its next session. No extra strong-tier call; the strong tier chooses, the light tier speaks,
as talking points already do.

Weighed: plain code drawing a feed item for the daily pick (a random draw with no reading of the board, and only
outside material could become a thread); a persona proposing its own subject from its notes (outside material reaches
it only through what the meeting already said).

## 2. An allowance of its own

**Decided** (the owner chose A, with 2 a week). A setting, `pool.pitchesWeekly` (Divided World: 2, bounds 0 to 7): the
pitched threads a UTC week (Monday to Sunday, as `pool_week` counts) may start. A meeting pitches at most one. A pitch
spends the week only when it is written; a pass, a lapse or a drop gives its room back. The meeting is told how many
the week has left, and is told not to pitch when none. `threadsWeekly` stays the spins' alone. A pitched thread spends
nothing of the pool's weekly posts (`pool.weekly`) or its daily characters (`pool.charsPerDay`): it has its own
allowance, and its one call lands in the ledger as every call does.

Weighed: one allowance shared with spins (a busy week of spins starves new discussions); one pitch every N days (a quiet
stretch cannot save its room for a busy news day).

## 3. What a pitch holds

**Decided** (the owner chose A). A pitch is `staff` (a persona in a posting office), `board` (section 8), `subject` (one
line, at most 200 characters: what the thread is about and the angle), `interest` (section 6) and an optional `source`:
the id of an item the meeting was shown, from Outside or On this day (section 4). With a source, code copies that
item's text, as written, onto the pitch, and the persona's call is given it beside the subject, so the light tier works
from the headline itself, not the meeting's retelling of it.

Weighed: subject only (a news pitch reaches the persona only as a paraphrase); the meeting writing the finished thread
(strong-tier output tokens, and an opening that is not the persona's voice).

## 4. The sources

**Decided** (the owner chose A, and widened it). Two additions:

- **Two feeds.** `itch.io/games/newest/tag-fangame.xml` and `itch.io/games/newest/tag-mario.xml` join Divided World's
  `feeds.ts`. `feed.ts` reads them as they are.
- **A calendar of gaming history**, committed as instance content and read with no fetch. The owner: "it would probably
  be ideal to store all kinds of notable events in gaming history, not only games and release dates." Each entry is a
  month-day, a year, a kind, the names it involves, a short line and the article it came from. The meeting is shown the
  day's entries as an **On this day** section beside Outside, each with an id a pitch may name.

Weighed: itch.io only (loses the retro anniversaries that suit the community); Wikidata live (slow, fragile, the
re-release noise stays). Reddit, GameBanana and the community sites stay out: they refused or answered off-topic.

## 5. What the calendar holds

**Decided** (the owner chose A, with the change below). The kinds: `release` (a game's first release in a region),
`hardware` (a launch), `event` (shows, awards, milestones), `business` (acquisitions, foundings, closures, exits),
`legal` (suits between companies, and companies against fans and projects), `memorial` and `birthday` (designers and
other people of the industry, from Wikidata). An entry dated only to a month or a season is not kept.

The session first proposed leaving deaths and lawsuits out under the real-world list. The owner asked what the
realistic risk was: "this rule exists to stop the staff from accidentally joking about tragedies that players report
about their real lives, since it might not always be clear that's the case. This seems like a different scenario,
historical events involving people not on the board." The risks, as found:

- **Lawsuits** are low risk and good material (Nintendo against fan projects, Atari against Philips). Only a suit about
  a person's conduct falls under the list's other lines (harassment, court cases about real people), and it is left out.
- **Deaths** risk tone, not confusion: a persona built to be unreasonable, opening a thread on a beloved person's
  death in its own voice. So a `memorial` is shown only once the death is at least `memorialYears` old (Divided
  World: 10), judged by the year the meeting runs in, and section 6 holds who may speak of it.

The real-world list's line "real tragedies, deaths and illnesses, including any among the community" becomes "real
tragedies, deaths and illnesses among the community, or recent ones". It is instance content, so no rule is asked
about.

Weighed: releases and hardware only (loses most of the history the board would argue about); deaths like any other
kind (exposed to the tone risk).

## 6. Who judges the fit: the meeting proposes, the persona may pass

**Decided** (the owner chose B). The session proposed that a memorial be written with the persona dropping its act. The
owner: "'drop the act' is a little far: maybe the move is to determine if a persona is on staff that could speak about
the topic appropriately, and skip it if not. This might be a good idea in general, not just for deaths, so it looks like
cores are choosing to post about their own interests."

So every pitch, of any source or none, is fit to a persona's own interests:

- **The meeting matches.** It is shown each posting persona's temperament (as today), its current hobby (its memory's
  `hobby`) and its beats, and is told to pitch only a subject that falls in a persona's interests and that the persona
  could speak about in its own voice without making light of what deserves care; and to pitch nothing when no persona
  fits. The pitch's `interest` names which of the persona's interests it comes from, in one line for admins (at most
  120 characters).
- **The persona may pass.** Its own call, with its whole self-prompt, career, memory, notes and talking points, is
  given the pitch and answers write (a title and an opening post) or pass (a reason). A pass gives the room back. Its
  reason is read by the persona's later calls with its notes (a note belongs to a post, and a pass has none, so
  `staff_notes_recent` returns pass reasons beside notes), and by the meeting in the digest's Pitches section
  (section 9). One light call per pass.
- A persona whose voice is the old completion model (`voice: 'oldVoice'`) writes no title, so it is never pitchable.

Weighed: the meeting alone (it sees a summary of each persona, not its self-prompt); personas choosing from a shelf of
subjects the meeting stocks (undoes section 1's matching, and a longer prompt every session).

## 7. The calendar's words

**Decided** (the owner chose A). Wikipedia's sentences are CC BY-SA 4.0, which does not fit Divided World's offer
(AGPL-3.0-or-later or CC BY 4.0); Wikidata is CC0; facts are nobody's. So an entry is stored as facts in the calendar's
own flat words: release, hardware, founding and birthday lines from templates ("Sony acquires Naughty Dog." is the
register), and event, business, legal and memorial lines drafted once from the extracted facts, never copied: no line
shares a run of eight words with its source's sentence, which the drafting checks. The facts are extracted by a script
run by hand, never at build time, slowly enough for Wikipedia's rate limit, with its pages cached outside the
repository. The owner reviews the file in its PR. The calendar's loader says where its facts were drawn from.

Weighed: Wikipedia's sentences under a CC BY-SA declaration (a carve-out from the instance's terms); Wikidata only
(loses the event, business and legal history).

## 8. The board: the meeting names it

**Decided** (the owner chose A). The pitch names a board by slug, from the boards a thread may be started on now (not
The System's own board, not closed or closing), which the meeting is shown. When the thread is written, the board is
checked as a player's new thread's is (`not_the_systems`, `lock_board_start`, `not_closed`); if it fails, the thread
goes on a board of the persona's beats; if none takes it, the pitch is dropped and its room given back. A board the
meeting names that it was not shown is recorded and left blank, so the beats decide.

Weighed: beats only (a thread lands on a board unrelated to its subject); the persona choosing (prompt tokens on every
pitch, and a judgment better made by the meeting).

## 9. How long a pitch waits, and what the meeting learns

**Decided** (the owner chose A). A pitch is written in its persona's next session (a session open in a pool round). One
still open when the next meeting is applied lapses, and its room goes back. The digest gains a part, **Pitches**: the
pitches of the last seven days, each with its persona, subject and state: written (its thread, its replies and the
public count of reactions on it), passed (the reason), lapsed or dropped (why).

Weighed: a fixed wait and no section (the meeting cannot tell a flop from a pitch never made); pitches queuing to the
allowance (a stale headline posted days late, one quiet persona holding the week).

## 10. The Strategy Guide

**Decided** (the owner): no edit. "It already clarifies that the Staff are not human players." Nothing the guide says
becomes false.

## What it adds, against the rules

- **No player is ever stuck.** A pitch is staff state, never a player's, a character's or a post's, and each ends:
  written, passed, dropped, or lapsed at the next meeting. A pitched thread is a thread like any staff thread.
- **The masks.** Nothing reads who owns a character, a class or who reacted. The pitch, the calendar, the feeds, a
  persona's hobby and beats, and a thread's reply count and public reaction count are public or The System's own rows.
- **The layers.** The calendar's shape, its day lookup and its checks are the engine's (`SystemContent.calendar`); its
  entries and `memorialYears` are Divided World's, as its feeds are. The extraction script is the engine's and names no
  instance.
- **A busy instance.** At most one pitch a meeting and one light call a pitch; the calendar lookup reads one day of a
  file held in memory; the Pitches part reads seven days of pitches. Nothing grows with players, characters or Acts.
- **The System acts.** The pitch is a fixed shape the code repairs and bounds; its free text is a subject a persona
  may decline, never a choice the code reads. A pitched thread destroys nothing.

## Open

- The calendar's size: releases are the bulk. The plan holds the file under a budget by limiting releases to the
  platforms Divided World names; if the owner wants more or fewer, the extraction's platform list is the dial.
