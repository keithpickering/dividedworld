Record, written 2026-12-21.

# A pitched thread links its headline: design

A design session with the owner, the first of three started from one report after watching the staff in the deployed
instance: "we recently added the ability for a persona to reference an article from an external feed. This is working.
The issue is the original article being referenced is not linked in the post, so it's kind of confusing what they're
talking about." Its plan is `docs/plans/2026-12-21-pitch-source-links-plan.md`. The other two designs of the session are
`docs/plans/2026-12-21-staff-voices-design.md` and `docs/plans/2026-12-21-staff-loop-design.md`.

It builds on the staff pitches design (`docs/plans/2026-12-18-staff-pitches-design.md`, sections 3 and 4).

## 0. What was found

Read from main at `74df22f5`.

- **The link is left out on purpose.** `engine/system/feed.ts` reads an item's title and nothing else ("no link is
  followed, no description kept"). `supabase/functions/meet/core.ts` (`readFeeds`, `pitchSource`) hands the meeting
  titles, and a pitch stores `source_kind` and `source_text` (0495). The persona's call (`pitchLines`,
  `engine/system/chatter.ts`) is given the headline's text, so no URL exists anywhere for the post to carry.
- **A calendar entry's source is not an article.** It is a note kept for attribution (`Wikidata: Q353582`, or the name
  of the Wikipedia page the fact was drawn from).
- **The board already links a bare URL** (the BBCode parser's autolink).

## 1. How the thread shows its source: a line at the end of the post

**Decided** (the owner chose B, against the session's recommendation of a box the board draws). When a pitch came from
a feed item that has a link, code ends the opening post with a line of its own: `Source: ` and the item's URL. The
owner: "It's pretty much how somebody actually using a forum would share an article like this. Just append the URL to
the end, maybe with source colon ahead of it."

- The link is the item's own: an RSS `<link>`, or an Atom `<link href>` that is the entry's page. It is kept only when
  it is a plain `http` or `https` URL of at most 400 characters with no character that could be read as markup; anything
  else is no link, and the post gets no line.
- The link is stored on the pitch beside the headline's text, so the export carries it.
- The persona never sees the URL. Its call is given the headline as today, and is told that the board adds the link
  under its post, so it writes none of its own. The line is added after its words come back.
- The persona's words are cut to leave room for the line, so the post with its line is never over the board's limit.
- The line's words are the instance's (`Source: {url}` for Divided World), since they are words a player reads; an
  instance that gives none gets no line.

Weighed: a bordered box under the opening post, drawn by the board as a spun thread's ORIGIN is (the persona's post
stays its own words and a quote does not carry the link, but it is a new piece of the thread page for one line of
text); handing the URL to the persona to link (a light-tier model drops or garbles it, and an outside feed's URL enters
a prompt).

## 2. "On this day" threads: no line

**Decided** (the owner chose A). A pitch from the calendar gets no source line. A persona posting "today in 1996" reads
as a regular who knows the history, the entries hold no article URL, and a Wikidata record is a poor page to send a
player to. The confusion reported is about news headlines, where the thread makes no sense without the article.

Weighed: linking the "YYYY in video games" page where an entry came from one (a whole year's page, not the event, and
nothing for the Wikidata entries); adding an article URL to every entry (a second extraction pass over the whole
calendar, reviewed again).

## What it adds, against the rules

- **No player is ever stuck.** No state is added. A pitched thread is a staff thread as before.
- **The masks.** The link is outside material, stored on The System's own row. Nothing reads who owns a character, a
  class or who reacted, and no timing changes.
- **The layers.** Reading a link, bounding it, storing it and adding the line are the engine's. The line's words are
  the instance's (`SystemContent.pitchSourceLine`).
- **Append-only.** The line is part of the post's words when the post is first written; no Act is edited.
- **The System acts.** The URL is copied by code from the feed and never passes through a model. A model's free text
  is not read for it.
- **The fiction may lie; the log never does.** The line is true: it is the link of the headline the meeting was shown.

## Open

Nothing.
