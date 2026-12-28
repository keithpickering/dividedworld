Record, written 2026-12-28.

# Let staff really quote: plan

Carries out `docs/plans/2026-12-28-staff-quotes-design.md`. Its pack is `docs/plans/2026-12-28-staff-quotes-acceptance/`.

| PR | What | A player sees |
|---|---|---|
| 1 | `post_quotes`, the list of the posts a post quotes, with its backfill | Nothing |
| 2 | Everyone quoted is told | An alert for each character quoted, and for each a staff reply answered |
| 3 | Every quoted post's card can spring, wherever the quote is posted | A quote of three trapped posts can set off three cards |
| 4 | A reply waits on every staff character it quotes | Two staff quoted in one post may both answer |
| 5 | `placeQuotes`, which turns a persona's marker into a real quote | Nothing: nothing calls it yet |
| 6 | Staff quote | Staff replies with quotes in them |

**No flag.** Design, section 6. **Order.** PRs 2, 3 and 4 each copy functions the one before may have changed. PR 5 touches none of
them and may be built at any time.

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration takes the next free number above
main's newest when built; the numbers here leave 0690 to 0700 to `docs/plans/2026-12-27-log-page-reads-plan.md`. A function is changed from its newest
definition: replay the migrations and read it with `pg_get_functiondef`. Every function added is security definer only where it must be, pins
`search_path` ending in `pg_temp`, and is revoked from `public`, `anon` and `authenticated` unless its task says otherwise.

**Migrations and the release.** Each migration works with the `chatter` function that is deployed when it lands: no function
the edge function calls changes its arguments. Until PR 6 deploys, staff replies hold no quotes, so they spring no card (D7).

**The masks and the ways out.** Design, section 6.

## Task 1. The list of what a post quotes

Model: sonnet
PR: 1

**Files:** `supabase/migrations/0689_post_quotes.sql`; `engine/bbcode/visible.ts` (`outerQuotes`, beside `quotedActs`); `engine/bbcode/plain.fixtures.ts` (a new optional
`outer` field) and `engine/bbcode/plain.test.ts`; `tools/bbcode-plain.mjs` with `tools/test-bbcode-plain.mjs`, and the `supabase/tests/0117-bbcode-plain.sql` they make; `supabase/tests/0689-post-quotes.sql`;
`supabase/tests/0005-default-deny.sql`; `supabase/tests/e2e/0003-export.ts`.

- `bbcode_walk` (newest 0480) gains a last column, `outer_quotes text[]`: the Acts of the real quotes that stand in no other real quote, in the order they open, each once. Its frames already know when they are inside a quote. The type of
  its answer changes, so it is dropped and made again with the same grants; every caller reads its columns by name. `outerQuotes(nodes)` is the
  same in TypeScript, and one list of fixtures holds both.
- `post_quotes` is append-only, by the triggers `quote_refs` has. An `after insert` trigger on `acts`, for the kinds `post` and `spin` only, writes it. It runs after `acts_forged_quotes`, so it reads the
  verdict from the row's own payload.
- The backfill reads each post and spin with `[quote=` in its words or a target, by the function the trigger uses.
- `post_quotes_of(body text, target uuid, forged uuid[], staff boolean) returns uuid[]` is that function, and Task 3 asks it before the insert.

The builder's own tests also cover: the backfill, on a database built from the migrations before this one with rows written there; a post at the length limit with several hundred quotes, held to a budget; and a restore with triggers disabled.

Boundary: supabase/migrations/0689_post_quotes.sql, supabase/tests/setup/fixtures.sql, engine/bbcode/visible.ts, engine/bbcode/parse.ts

Spec:

```sql
table post_quotes (act uuid, n integer, quoted uuid)   -- n from 1, in order; an Act quotes a post once
```

```ts
// engine/bbcode/visible.ts
export function outerQuotes(nodes: readonly BbNode[]): string[]
```

- `outerQuotes(parse(body))` lists the Act of each real quote that stands inside no other real quote, lowercase, in the order they open, each once. A quote inside bold, a list or a spoiler is listed. A quote inside a quote is not. A tag in code or noparse is none.
- A post by a player's character has one row for each Act `outerQuotes` lists in its words, numbered in that order, without the posts its `forged` payload names, and only where that Act exists.
- A post by a player's character whose target is not among those has the target as row 1, and the others after it.
- A post by a staff character has rows for its words alone. Its target makes none.
- A spin has rows for its words alone. Its origin makes none.
- A post in which one Act is quoted twice has one row for it, at the first place.
- `n` runs 1, 2, 3 with no gap, whatever was left out.
- An edit writes no row, and changes none.
- No row is updated, deleted or truncated: each raises.
- `anon`, `authenticated` and `service_role` cannot read or write it.

Acceptance: `supabase/tests/0689-post-quotes.acceptance.sql`, `engine/bbcode/outer-quotes.acceptance.test.ts`

## Task 2. Everyone quoted is told

Model: sonnet
PR: 2

**Files:** `supabase/migrations/0691_quoted_told.sql`; `supabase/tests/0691-quoted-told.sql`, and the suites that count one alert for a quote (`supabase/tests/0600-staff-mentions.sql`, `0610`'s, `0480-mentions.sql`);
`engine/ui/alerts/words.ts` (`plainReply`); `engine/ui/data/fake.ts` (`derivedAlert`, and `seed.staffPost`'s `answers`, which takes one id or a list); `engine/ui/alerts/words.test.tsx`.

- `quote_alerts(written uuid, acting uuid, answered uuid[] default '{}')`: the one writer. It reads `post_quotes` in order, then the Act's target if a staff character wrote it, then `answered`. Each author is told once, the first five characters, counted by character and never by account. A character
  quoted has `sub` null; one answered and not quoted has `reply`. `post` (0402), `start_thread` (0395), `spin_written` (0444) and `staff_post_alerts` (0610) call it. `staff_quote_alert` (0610) goes, and its two callers (`boss_request_reply`, `pay_owed_line`)
  call this.
  *Added 2026-12-28, in the build:* `staff_quote_alert` stays as a call of `quote_alerts`, since a line being paid by the old body as the migration commits would be settled unsaid on a dropped function. Task 3's migration drops it.
- `write_mentions` (0600) leaves out a character that has a `quote` alert for the same Act (`alerts_by_act`), so the quote's alert is written before the tags are read: before `write_framed` in the three player writers, and first in `staff_post_alerts`.
- `write_staff_turn` (0600) tells every reply it answers. Its arguments stay as they are.
- `plainReply`: `sub` is `reply`, or the post has a target and its words hold no real quote at all. `replierOf` follows it, so the page asks for the writer's name on every such row.
- In the fake, an answered character that the post does not quote has `sub` `reply`. The Settings sentence for Quotes is true as it stands.

Boundary: supabase/migrations/0691_quoted_told.sql, supabase/tests/setup/fixtures.sql, engine/ui/alerts/words.ts, engine/ui/data/api.ts

Spec: an alert here is a row of `alerts` with the Act, the character it is about and that character's owner.

- A player's post that quotes posts by three characters writes three alerts of kind `quote`, `sub` null, one for each. So do the opening post of a new thread and a spun thread's.
- Two posts by one character, quoted in one post, write one alert.
- A post that quotes six characters writes alerts for the first five, in the order they are quoted.
- A quote of the writer's own post, of another character of the same account, or of a staff character writes no alert. Each still takes one of the five places, so that being told never says who plays the others.
  *Added 2026-12-28, in the build:* an Act `acts_public` serves without its real character (a post under a live author veil, its author's other Acts on it, a ballot in a secret poll) takes a place of its own, never its
  character's. Merged with a post by that character it would leave room for a sixth, whose alert would say whose the hidden Act is. Its character is still told once.
- A character quoted and tagged in one post has the `quote` alert and no `mention` alert. A character only tagged has the `mention` alert as before.
- A quote inside a quote tells nobody. A forged quote tells nobody by this kind (its `framed` alert is as before).
- A staff post with a target it does not quote writes `quote` with `sub` `reply` to the target's author. One that quotes its target writes `sub` null, once.
- `write_staff_turn` that answers replies by two characters and quotes one of them writes `sub` null to that one and `reply` to the other.
- A turn that quotes nobody writes `reply` to the author of every reply it answers.
- The characters quoted, then the target's, then the other answered replies' in the order given, share the five places: a turn that quotes four and answers three others tells the four and the target's author.
- A tagged character with no `quote` alert for the post has the `mention` alert as before: one quoted sixth, only inside another quote, or only by a forged quote.
- An outcome post still writes none.
- `wordsFor`, for a row of kind `quote`: with `sub` `reply`, "Thwomp replied to Spritey's post" where the page's names hold the writer, and "Spritey's post got a reply" where they do not. With `sub` null, "Spritey's post was quoted" where the post's words hold any real quote, whichever post its target is. With `sub` null and a target and no real quote, the `reply` words.
- `replierOf(row, act)` is the post's `character` for every row that says the `reply` words, a `sub` `reply` row of a post that quotes its target or has none among them, and undefined for the others.

Acceptance: `supabase/tests/0691-quoted-told.acceptance.sql`, `engine/ui/alerts/quoted-words.acceptance.test.ts`

## Task 3. Every quoted post's card can spring

Model: sonnet
PR: 3

**Files:** `supabase/migrations/0698_quotes_spring.sql`; `supabase/tests/0698-quotes-spring.sql`; an e2e race beside `supabase/tests/e2e/0033-staff-turn-race.ts`; the suites whose staff reply springs a back with no quote in its words (`supabase/tests/0135-face-down-moves.sql`,
`0162-no-quote.sql`, `0304-post-veils.sql`, `0413-rewind.sql`, `0512-duel-face-down.sql`), each given a real quote where the case is about a quote.

- `lock_for_quotes(poster uuid, in_thread uuid, in_board uuid, quoted uuid[]) returns uuid[]` is `lock_for_quote` (0512) for a list, taking each step's rows for every quoted post in one statement, in id order: the quoted posts that hold a live back, the plays of their author veils, the characters, the board, the
  backs by `play`, the thread, the count rows by character. `in_thread` is null for a thread not made yet. The setter's character row is left alone for a post under a live author veil, as now. `lock_for_quote` calls it with one, since the gift writers (0463) use it.
- `spring_quotes(written uuid, held uuid[]) returns jsonb` asks `spring_traps('quote', …)` for each row of `post_quotes`, in order, and answers the first that sprang. Each spring reads what the one before it did, so the room on the post and a card's stack are held as they are for any two plays.
- `post`, `start_thread` and `spin_written` ask `post_quotes_of` for the list before they insert, lock it, and spring after. The verdict is staged first (`forged_verdict_stage`), as `post` does now. In `start_thread` and `spin_written` the locks come after `lock_board_start` (an advisory lock that is tried, never waited for) and before the thread is made.
- `spring_traps` (0540) lands a card on a `post` alone today. A spun thread's opening post is a `spin`, which a cast already lands on, so its `lands` asks `post_kind(f.by_kind)`.
- `write_staff_act` does the same from the body's quotes. Its target alone locks nothing and springs nothing. A target with a live No quote is kept, since a reply that quotes nothing breaks no rule, and `acts_quote_guard` asks about a staff post's target only where the words quote it.

*Added 2026-12-28, in PR 2's build:* this migration also drops `staff_quote_alert(uuid)` (0691 kept it, Task 2), and `supabase/tests/0691-quoted-told.sql` stops calling it.

*Added 2026-12-28, in this task's build:* five things differ from the lines above.

- **The locks come before `lock_board_start`.** That key is tried and never waited for, but `lock_board_closing`, which `system_tick` calls to land a move that closes a board, waits for everyone who holds it. A start that held the key while it waited for a row the tick
  holds (the count row of a persona that set a back, say) would deadlock with the tick, and a player's thread could be lost. With the locks first, a start holds the key only once its waits are over. One refused then has written and sprung nothing.
  `supabase/tests/e2e/0057-quotes-spring-race.ts` holds it, and deadlocks in the plan's order.
- **The answer carries every spring.** `sprung` is the first, as before, and `sprungMore` is the rest, in the order quoted, where more than one sprang. `supabase/functions/act/core.ts` sends each to its thread, for a post, a new thread, a spin and an apology. The function and the
  migration may be released in either order: the older function sends the first spring, and the rest ride unread on the post's own Act (a spring is public), and the newer one finds no `sprungMore` on an older database. Until
  both are out, a reader sees the other springs on the next load.
- **The body is walked once for the write.** Each back reads its quote's words out of the quoting body, and a walk for each made a post that quotes many backed posts cost their number times its own length: 13.5 s for 300. The walk is now made once and handed to each back: `bbcode_walk` answers
  every quoted Act's excerpt when asked (`every_quoted`, `excerpts`), and `spring_traps` and `spring_facts` take the walk as an optional last argument. 300 now takes 2.7 s, most of it `phrase_probe`, which still folds the body once for each back.
- **A quoted Whodunnit? goes off alone** (the owner's choice, #2780). When a post quotes one that can spring, it springs, wherever in the post it is quoted, and every other quoted card stays set for a later quote. Of two, only the earliest quoted is asked and the other stays set, even
  where the first cannot spring: a second landing in its place would tell the first one's setter who its Who kept out. One whose own conditions are not met changes nothing for the other cards, which spring as usual. The other cards' conditions and setters are weighed against the quoting post's author, so which of them sprang beside the veil said who that author was. Two paths on main are left (#2769): an author
  who springs their own Whodunnit? alone, and a veil cast later on a post where the author's own back sprang.
- **A forged quote in a staff post is judged at the clock's time**, not the transaction's, since a staff Act is dated by the clock: at the transaction's, a post written after the tick began read as forged, and sprang nothing.

The builder's own tests also cover: two posts that quote the same two trapped posts in opposite orders, at once, with no deadlock; a quote racing a take-back of one of three backs; and a post of several hundred quotes with no back, held to a budget.

Boundary: supabase/migrations/0698_quotes_spring.sql, supabase/tests/setup/fixtures.sql

Spec: a back that waits for a quote is a Move set face down (`face_down`). It "springs" when a `spring` Act names it.

- A player's post that quotes three posts, each with such a back whose conditions it meets, springs all three, and each lands its card.
- A post that quotes a post with no back and then one with a back springs that back.
- A back whose conditions the post does not meet stays set, and the others spring.
- The opening post of a new thread, and of a spun one, springs the backs of the posts it quotes, and their cards land on it. A spin's origin is not quoted by being spun: its back stays set.
- A quote inside a quote springs nothing. A forged quote springs nothing.
- A staff post with a target and no quote in its words springs nothing on the target. One that quotes the target, or any other post, springs that post's back.
- A staff post with no quote whose target has a live No quote is written, with its target.
- A player's post that quotes a post with a live No quote is refused as before, whichever quote of the post it is, and nothing is written or sprung.
- Two backs whose cards both take the quoting post's last place: the first quoted lands, and the second stays set.

Acceptance: `supabase/tests/0698-quotes-spring.acceptance.sql`

## Task 4. A reply waits on every staff character it quotes

Model: sonnet
PR: 4, after 2

**Files:** `supabase/migrations/0694_quotes_wait.sql`; `supabase/tests/0694-quotes-wait.sql`; `supabase/tests/0415-chattier-staff.sql`, `0419-chattier-second-follow-ups.sql`, `0420-hot-posts.sql`; `supabase/tests/fixtures/digest-busy-week.sql` and `tools/measure-digest.mjs` where they write `pool_answered`;
`engine/ui/data/fake.ts` (the waiting replies the presence box reads).

- `pool_waiting_rows`, `pool_waiting_in_thread` and `pool_waiting_in_board` (0420) find the replies to a persona's post through `post_quotes (quoted, act)` in place of `target_act_id`. The cap of 200 stays inside, after every filter. The persona's post and the reply are in one thread, which the write already asks, and a row that a turn could never answer is no longer listed.
- `pool_answered` gains `staff`, filled from its turn for the rows there are, and its key becomes `(reply, staff)`. The table is append-only, so the migration fills the column in the way 0421 filled one, or by making the table again.
- A given-up attempt counts for the persona whose attempt it was: `pool_attempts.staff`.
- `write_staff_turn` refuses a reply this persona answered already.

*Added 2026-12-28, in the build (the coordinating session's rulings on two gaps):*

- `post_quotes` gains `at`, the quoting Act's own `created_at`, and the index `(quoted, at, act)`. Without the time, each read fetched every quote a persona's post ever had to see its date, where the read by target it
  replaces stopped at the wait's 48 hours. A trigger sets it from the Act on every insert, so every writer goes on naming `(act, n, quoted)`.
- `pool_answered.staff` is set by a trigger from the row's own turn. A `write_staff_turn` already running as the migration commits names no staff, and its paid answer would be lost without one.
- The three waiting reads answer a row for each of the persona's posts a reply quotes, so that the presence box can stop at the first; `pool_waiting` lists a reply once, and `write_staff_turn` and `record_turn_attempt` count replies.
- `rule_request` (0424) refused any request with no target. A post that quotes the Boss or a Mod only in its words now waits on them, so their turn would have posted and its ruling been refused: a player told yes in
  words, and nothing done. It now also takes a post with no target that quotes a post of the staff member who rules, in the same thread. Every request it took before it still takes.
- Two staff may each rule on one post that quotes both. `rule_request` always allowed it, but nothing in play reached it before this task, since a reply waited on one of them. Each ruling is a row of its own. A move already
  made for the request, by either of them or by a meeting, is granted once: a second grant of the same move names it, and queues, spends and posts nothing. It is the same move when it is of the same kind and about the same thing
  (the thread, the rule and its board, the member and the group and its board, the board, or a new board's name); the first stands whatever length, band or destination the second named. Before, a meeting wrote the second grant as a refusal and the Boss told the player no. Another move of the Boss's, or one that ended, was held or was refused as it landed, is still
  refused, and another Mod's other move is made and paid for as its own. A copy no meeting rules on still lapses in the log, and
  the player who was given the move is not told that it lapsed (#2765). This changes `rule_request`, `requests_ruled` and `system_tick`, and adds `move_about` and `request_granted`.

The builder's own tests also cover the plan of the waiting read on an instance with many quotes of one persona's post, and a turn of each of two personas for one reply at once.

Boundary: supabase/migrations/0694_quotes_wait.sql, supabase/tests/setup/fixtures.sql

Spec: `pool_waiting(staff_keys text[], since timestamptz)` answers an entry for each persona and thread, `{staff, thread, heat, replies: [{act, author, at}]}`.

- A player's post that quotes posts by two personas in its thread is waiting on both.
- When one of them answers it by `write_staff_turn`, it is no longer waiting on that one and still waits on the other, who may then answer it.
- The same persona answering it again is refused, and nothing is written.
- A post that quotes one persona's two posts is waiting once.
- A reply the provider refused once for one persona (`record_turn_attempt` with `refused`) stops waiting on that one and still waits on the other. So does one rejected twice for one persona (`rejected`).
- A quote inside a quote, and a forged quote, wait on nobody. A post in another thread than the one it quotes waits on nobody.
- A staff character's post waits on nobody.

Acceptance: `supabase/tests/0694-quotes-wait.acceptance.sql`

## Task 5. The marker becomes a quote

Model: sonnet
PR: 5, after none

**Files:** `engine/system/quotes.ts` and its test; `engine/system/read.ts` (`ReadPost` gains `own`: the post's body before its cards' covers and its quotes' markers).

`placeQuotes` finds a passage by its letters and digits: both sides are folded (NFC, lowercase, everything that is neither a letter nor a digit left out), with the place of each kept, so a match gives the slice of the source. The source is `quoteSource(parse(own))`. The words
go through `asTyped`. `Trim` is `engine/system/validate.ts`'s, imported as a type. `quoteSource` cuts a run of one letter to eight, so the passage is cut the same way before it is looked for.

Boundary: engine/system/quotes.ts, engine/bbcode/parse.ts, engine/bbcode/quoted.ts

Spec:

```ts
export const QUOTES_MOST = 5;
export const QUOTE_WORDS_MOST = 280;
/** A post the persona was shown. `own`: its body as written. `body`: its body as shown (covers and quote markers in it). */
export interface QuotablePost { readonly act: string; readonly seq: number; readonly own: string; readonly body: string }
export function placeQuotes(words: string, o: { readonly posts: readonly QuotablePost[]; readonly wordsMost: number; readonly postMaxLength: number }):
  { readonly body: string; readonly said: string; readonly trims: readonly { path: string; predicate: string; before: number; after: number }[] }
```

`body` is what is posted. `said` is the persona's own words alone, with no quote in it. Every trim's `path` is `words`.

- **The marker.** `[quote #12]passage[/quote]` names the post with `seq` 12. `[quote=12]`, `[quote=#12]`, `[quote post #12]` and `[QUOTE #12]` read the same. Any other opener (`[quote]`, `[quote=Spritey]`, one with an Act's id) names no number.
- **What is written.** `[quote=<act>]<words>[/quote]` on a line of its own: a blank line before it where words come before, and the words after it on the next line. Words with no marker come back as they were, trimmed, with no trims.
- **The words.** Where the passage differs from the post in capitals, punctuation or spacing alone, the post's own words are written. A match begins and ends at a word's edge: `cat` is not found in `concatenate`. A passage with no letter or digit in it is matched as `quoteNorm` leaves it. The words written hold against `quoteSource(parse(own))` (`holds`, `quotePieces`, `quoteNorm`), so the board draws them as real.
- **Both places.** The passage must be in `own` and in `body`. Words a card covers, and the words a card wrote over them, are not found.
- **Not found.** The marker and its passage go, and the words around it stay, with the trim `quoteFound`.
- **The wrong number.** Where the named post does not hold the passage, or no post is named, and exactly one of `posts` holds it, that one is quoted. Where none or several do, it is not found.
- **Too long.** A passage past 280 characters is cut at a word to 280 or fewer and followed by `…`, with the trim `quoteLength(280)`.
- **Too many.** The sixth quote found and those after it go, their answers staying, with the trim `quotes(5)`.
- **The length.** `wordsMost` bounds `said`, never the quotes. Past it the words are cut at a sentence as `cutAtSentence` cuts, and every quote after the cut goes, one with no words left under it among them. The trim is `maxLength(<wordsMost>)`. Its `before` and `after` are the lengths of `said`.
- **The board's limit.** `body` is never past `postMaxLength`: the last quote goes, then the one before, until it fits, with one trim `maxLength(<postMaxLength>)` for however many went.
- **A broken marker.** An opener with no closer goes and the words after it stay. A closer with no opener goes. An opener inside a passage goes and is no part of it. Whether a trim is written for these is the build's choice.
- **What is left.** Where a marker or a quote is taken out, no more than one blank line stands in its place.
- **No posts.** With `posts` empty no quote is written.
- A quote may end the post where nothing was cut.
- Words that would read as a tag are written so that they show as typed.
- The input is not changed, and the same input gives the same answer.

**Note, 2026-12-28 (PR 5, the coordinating session's rulings on three gaps the build found).** The words above stand as written; these add to them.

- **A passage copied with its BBCode.** The persona is shown a post's tags and told to copy exactly. A passage that is not found as it stands is read as BBCode, `quoteSource(parse(passage))`, and looked for again. What is written is still a slice of the post's own words.
- **Words a post itself quotes.** They are not found in that post, nor is a passage that runs into or across an inner quote: quoting it for them would put them in the wrong mouth. Where exactly one other shown post holds them, the wrong-number rule quotes that one. A passage may run across an image.
- **A closer after the answer.** A passage not found that has a line break in it, with nothing but blank space between its closer and the next marker or the end of the words, is cut back to the longest run of its opening lines that a post holds. That run is quoted, and the rest stays as the answer. The cut is only at a line break, among the first 50. The trim is `quoteClosed`, so it can be counted. Where words follow the closer, they are the answer and the passage was misquoted, so it goes whole, as it does where no opening line is held.

Acceptance: `engine/system/quotes.acceptance.test.ts`

## Task 6. Staff quote

Model: sonnet
PR: 6, after 3, 4, 5

**Files:** `engine/system/chatter.ts` (`chatterPrompt`, `RepairFacts`, `repairChatter`); `supabase/functions/chatter/core.ts` (`repairAnswer` and its two reply callers) and its tests; `supabase/migrations/0750_staff_quotes_kept.sql`; `supabase/tests/0750-staff-quotes-kept.sql`;
`instances/divided-world/system/personas/` (all five); `instances/divided-world/rehearsal/` (a scenario of three replies by three characters, one addressed to the group).

**The guidance**, one line of `chatterPrompt` after the line on tags, for a reply to a thread it is shown (`!startThread`, no `pitch`, a read with posts):

> To quote a post you are shown, write [quote #12]their exact words[/quote], with the post's own number, and your answer on the line under it. Copy only the words you are answering, exactly as they stand, at most 280 characters. Quote when different parts of your post answer different characters or different points: each quote goes right before the part that answers it, at most 5 in one post. When you speak to everyone at once, or your whole post makes one point, quote nobody; a tag is enough.

The numbers come from `QUOTE_WORDS_MOST` and `QUOTES_MOST`.

**The habits**, one line added at the end of each persona's `habits`, before a closing "A post of yours…" line where there is one, word for word:

- `coolguy.ts`: "You almost never quote anybody. When you do it is a few words, to laugh at them or to agree with them."
- `quality-control.ts`: "When a post makes several claims, you quote the ones you have notes on, one at a time, each note under its line. A post with one thing to say gets no quote."
- `ontopic.ts`: "Your review is always of the whole post. When one sentence decided it, you may quote that sentence under 'The good:' or 'The less good:' as your evidence, and the rest of the review carries on around it."
- `fangame.ts`: "When several people have answered, you quote each one before replying to them, so nobody feels left out."
- `beef-coach.ts`: "When a post is begging for a fight you coach it line by line, a quote and a shout for each, the way the quote pyramid was meant to be done."

**The repair.** `RepairFacts` gains `quotable?: readonly QuotablePost[]`. `repairChatter` puts every answer's words through `placeQuotes`: with the read's posts for a chat persona's reply, and with none otherwise (a thread start, a spin, a pitch, the old voice), so a marker written where no quote is offered never reaches the board. An answer whose `said` is blank fails
`nonEmpty`, as blank words do. The turn and the pool's reply pass the posts of the read they were given.

**No quote.** `without_unquotable(body text) returns text` takes out each `[quote=<act>]…[/quote]` of a post with a live No quote, and the line break after it. `write_staff_act` asks it about a post's body before it reads the quotes. It is needed at the write because the card may land while the model answers.

Boundary: engine/system/chatter.ts, engine/system/quotes.ts, supabase/migrations/0750_staff_quotes_kept.sql, supabase/tests/setup/fixtures.sql, instances/divided-world/index.ts, instances/divided-world/system/personas/beef-coach.ts

Spec:

- `chatterPrompt(input).system` holds the guidance, word for word as above, for a reply whose read has a post. It does not for a thread start, a spin, a pitch or a reply with no post shown.
- `repairChatter({words}, {…, quotable})` for a reply answers `answer.words` as `placeQuotes` makes its `body`, bound to the persona's `wordsMost`, with its trims in `trims`.
- With `askedTitle`, or with no `quotable`, `answer.words` holds no `[quote`, whatever was written.
- Words that are only a quote answer `ok: false`, path `words`, predicate `nonEmpty`.
- Each of the five personas' `selfPrompt` holds its own line above. BEEF COACH is not in the roster yet, so its file is read.
- `write_staff_act`, for a post whose body quotes two posts of which one has a live No quote, writes the post with the other quote and the words, and the first quote gone. Where every quote goes, the words alone are written. A body with no such quote is written as given. The post keeps its target.

*Added 2026-12-28, after the owner read the rehearsal's replies:* FanGaME keeps his habit in a reply to the whole group too. His own line ("you quote each one before replying to them") wins there over the shared guidance ("quote nobody"), so his quotes in such
a reply are right. BEEF COACH's line stays as it is, to be looked at again when they join the roster.

*Added 2026-12-28, in the build:* four things go beyond the lines above.

- **The posts are read again before a quote is written.** Where an answer holds a quote, the turn and the pool's reply read the quoted posts once more, and quote only from posts as they stand then: one edited, hidden or covered while the model answered is not quoted, and the words are
  posted. Where that read fails, the answer is posted with no quote.
- **`CHATTER_TOKENS` is 2,300, from 1,500.** Its own sum held a reply's words, note and JSON, and not the quotes a reply may now hold. The rehearsal had a reply cut off at the old cap, which loses a paid answer.
- **A staff post that springs cards goes out live**, its own Act first and then each spring, as a player's does (#2759).
- **A write that meets a No quote or a deadlock is made again without the quote.** `write_staff_act` looks at the words before
  the insert, and again (three looks at most) where a No quote that landed since refuses it. Where the quotes' locks deadlock with
  the tick (#2759), the chatter writes the reply once more with no quote.

Acceptance: `engine/system/chatter-quotes.acceptance.test.ts`, `supabase/tests/0750-staff-quotes-kept.acceptance.sql`, `instances/divided-world/quote-habits.acceptance.test.ts`, and by eye: the rehearsal's replies by each persona, for whether each quotes as its line says, a reply to the group quotes nobody, and ONTOPIC 5.0 still reviews the whole post

## Review focus

- **An instance that already holds Acts.** Task 1's backfill: its time and lock on the live one, and whether a post it lists begins to wait on a second persona, so that a burst of answers follows the release. The wait is two days at most.
- **Lock order.** `lock_for_quotes` against every other writer that takes two of the same rows: a cast, a take-back, a veil, a board's close, another quote. A deadlock here is a player's post lost.
- **A crowd of springs.** One post that sets off many cards at once: the post's effect limit, a lockout that lands from the first while the rest are still to be asked, and how the thread shows them.
- **The masks.** Whether a writer can tell, from the answer or its delay, that a quoted character is their own player's, that a sixth was not told, or which quoted post held a back. #2440's clue, for a list.
- **Two lists that must agree.** `outerQuotes` and `bbcode_walk`'s column on broken markup, past the nesting cap, and with a forged quote between two real ones.
- **A model's own way of writing it.** Markers no rule here names, quotes in a language with no spaces, a passage of one common word, and a passage that is in the post twice.
- **Cost.** Two personas answer where one did. The day's ceiling on characters still holds.
- **A paid answer.** That no path through the quotes can lose one: a post edited or hidden while the model answered, a No quote that landed meanwhile, and a quote of a post in a language the fold empties.
