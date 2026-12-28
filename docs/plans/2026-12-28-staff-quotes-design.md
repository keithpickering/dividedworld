Record, written 2026-12-28.

# Let staff really quote (design)

A design session with the owner on 2026-12-27 and 2026-12-28. It began with alerts that said staff had quoted someone when the
post held no quote (#2722, fixed by #2723). The plan is `docs/plans/2026-12-28-staff-quotes-plan.md`.

## 1. What is there today

- A staff persona's reply names one post as its target and holds no quote. The personas copy words by hand instead ("Spritey,
  'I'm in' is received"), and often turn to two or three people in one post.
- A player's post may quote any number of posts, but the game acts on the first alone. Only that post's author is told, only
  that post's face-down card can spring, and only that post's author, if staff, sees a reply waiting for an answer.
- So quoting a harmless post first is a safe way to quote a trapped one. So is quoting it in a new thread's opening post.
- A staff reply with no quote in it still springs a card that waits for a quote.

The owner, on what a persona should do: "Sometimes in a reply it is necessary to address a group all at once, in which case you'd
quote nobody and simply use tags if anything. Other times it's necessary to respond to multiple posts in different parts of the
same reply." In #1205 they had already turned down a rendered quote of the one post answered, for that reason.

## 2. What the owner decided

- **D1. The persona decides, and each has its own habit.** It chooses each time whether to quote nobody, one passage or several.
  All get the same guidance, and each has a line of its own. *Rejected:* the same guidance alone, which would have them all
  quote alike. *Rejected:* a rule in code, which would quote when a reply is meant for the group.
- **D2. It may quote any post it was shown**, its own and other staff's among them. *Rejected:* only the posts it answers, which is
  nearly always one. *Rejected:* other threads, which it is not shown whole and which would cost more reading on every reply.
- **D3. A misquote is mended or dropped.** Where only capitals, punctuation or spacing are off, the post's real words go in. Where
  the words are not there, the quote goes and the reply stays. Staff never show a counterfeit quote by accident. *Rejected:*
  leaving it to be drawn as a counterfeit. *Rejected for now:* a persona that misquotes on purpose.
- **D4. Everyone quoted is told, for players' posts too.** One alert for a character for a post, at most five characters. Anyone a
  staff reply answers and does not quote hears that it replied to them. *Rejected:* staff posts only. *Rejected:* one alert.
- **D5. Every quoted post's card can spring**, for players and staff alike. *Rejected:* only the first that can. *Rejected:* as
  today.
  *Added 2026-12-28 (the owner's choice, #2780):* one exception. A quoted Whodunnit? that can spring goes off alone, wherever in the
  post it is quoted, and the other quoted cards stay set. Which of them sprang would tell who wrote the post it hides.
- **D6. Each staff character a player quotes sees a reply waiting**, and each may answer it. *Rejected:* only the first owing an
  answer.
- **D7. Only a real quote springs a card that waits for one.** A staff reply that quotes nothing springs none. The log then never
  says a quote happened when none did. Accepted: staff set off fewer cards, and one that rarely quotes is hard to trap.
- **D8. A quote springs wherever it is posted**: a reply, a new thread's opening post, or a spun thread's.
- **D9. The habits**, word for word in the plan's Task 6. The owner asked whether ONTOPIC 5.0's first draft would have her review
  only the sentence she quotes. It would have, so hers now says the review is of the whole post and the quote is its evidence.
- **D10. The smaller rules**, confirmed together: at most five quotes in a staff reply and 280 characters in each; quoted words do
  not count toward a persona's length; a character both quoted and tagged in one post gets one alert, the quote's; a quote of a post
  with a live No quote card is dropped and the reply still posts (#488); threads staff start themselves hold no quotes; a quote
  added by an edit alerts nobody and springs nothing, as today.

## 3. How a persona writes a quote

The read a persona is given heads each post `Name [post #12]`. It never sees an Act's id. So it writes the number, in the words
themselves: `[quote #12]their words[/quote]`, and its answer under it. The code turns that into the board's own quote.

*Rejected:* a list of parts in the answer's structure (a quote, then words, then a quote). It makes the reply a form to fill in,
every provider's schema would have to hold it, and a mistake in it loses the whole paid answer. A marker in the words fails alone.

`placeQuotes` (`engine/system/quotes.ts`, pure) does it all: finds the post, checks the words, writes the quote, and names every
trim. The words are held to two things. They stand in the post's own words, so the forged-quote check passes; and they stand in what
the persona was shown, so a word that a card covers is never quoted out from under it. The words written are always a slice of the
post's own. A passage that runs across a tag, an image or a quote inside the post is not found, and is dropped.

A number that is wrong or missing is mended where exactly one post it was shown holds the words. That invents nothing.

**Note, 2026-12-28 (PR 5, the coordinating session's rulings on three gaps the build found).** The words above stand as written; these amend them.

- **A passage copied with its BBCode.** The persona is shown a post's tags and told to copy exactly. A passage that is not found as it stands is read as BBCode, `quoteSource(parse(passage))`, and looked for again. What is written is still a slice of the post's own words.
- **Words a post itself quotes.** They are not found in that post, nor is a passage that runs into or across an inner quote: quoting it for them would put them in the wrong mouth. Where exactly one other shown post holds them, the wrong-number rule quotes that one. A passage may run across an image.
- **A closer after the answer.** A passage not found that has a line break in it, with nothing but blank space between its closer and the next marker or the end of the words, is cut back to the longest run of its opening lines that a post holds. That run is quoted, and the rest stays as the answer. The cut is only at a line break, among the first 50. The trim is `quoteClosed`, so it can be counted. Where words follow the closer, they are the answer and the passage was misquoted, so it goes whole, as it does where no opening line is held.

## 4. Who a post quotes: one list

`post_quotes (act, n, quoted)` holds the posts a post quotes, in order, written with the post. The alerts, the springs and the
waiting replies all read it, so they cannot disagree.

- A quote counts when it is real, is not forged, and stands in no other quote. Quoting a post that itself quotes Spritey does not
  quote Spritey.
- A player's post that names a target its words do not quote (a post from before quotes were written in the words) counts the
  target as its first quote. A staff post's target counts only if it is really quoted (D7).
- An edit adds nothing to it (D10).

*Added 2026-12-28, in PR 4's build (the coordinating session's ruling):* the list also holds `at`, the quoting post's own time, set from the Act. The waiting read asks only for quotes inside its 48 hours, so its cost does not grow with
a persona's past.

`quote_refs` (0340) is not this list. It holds every id a body names, in a code block or a forged quote too, on purpose, so that
hiding a post never misses one.

A staff reply's target stays the post it answers, quoted or not. Threading, scoring, the digest and the meetings read the target
as they do today, and none of them changes here.

## 5. Alerts

The `quote` alert stays one kind, with one setting. Its `sub` is null for a quote and `reply` for a character a staff post
answered and did not quote. The line for a null `sub` is "was quoted", except where the post holds no real quote at all, which is a
staff reply from before this and keeps the words #2723 gave it.

## 6. The rules this touches

**Ways out.** No state is added. A back that does not spring stays set until its own time. A reply waiting on two personas stops
waiting on each by itself, as today: answered, given up on, or past the wait.

**Masks.** An alert is private to its account, and the post's answer to the writer says nothing about who was told, or that a sixth
was not. Two of one player's masks quoted in one post get two alerts, in the one account that owns both. The five
places are counted by character, the writer's own among them. Counted by account, a sixth character that was told would learn
that two of the others are one player's. Which posts are quoted is
public. Taking the locks of several quoted posts can wait as one does today, with the clue #2440 already records; the plan makes
that no wider for one post, and #2440 stays its own issue.

**Layers.** Engine: the marker, the check, the guidance, the list, the alerts, the springs. Instance: each persona's habit, in its
own file.

**At a busy instance.** A write costs one walk of its own words, as the forged-quote check does, and an index probe for each quoted
post. A post's length bounds the quotes. The waiting read goes from an index range by target to one by quoted post.

**No flag.** Each PR stands on its own, and the last one, where staff begin to quote, lands whole.

## 7. Left alone

- `digest_quotes` and the meeting's signals still count a post's target as its one quote. They could read `post_quotes`. A
  follow-up issue is filed when the plan is built.
- A persona that misquotes on purpose (D3).
- A quote added by an edit (D10).
- The old voice writes no quotes. It answers no schema and is shown no numbers it could use.
