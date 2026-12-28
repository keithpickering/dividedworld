Record, written 2026-12-24.

# You Were Saying?: the words land in pieces (design)

Designed with the owner on 2026-12-24, from a cast that sat unfinished. The plan is
`docs/plans/2026-12-24-old-voice-pieces-plan.md`. The three looks shown to the owner are in
`docs/research/2026-12-24-old-voice-pieces/waiting-sign.html`.

## 1. The problem

A cast of "A rant" (300 tokens) took 7 minutes 30 seconds to show its words, with a bare cursor for all of it. What happened, read from
the instance's logs, its ledger and its queue:

- The `act` function writes a new cast's words itself, after it has answered the player. The platform ends an Edge Function's worker 150
  seconds after it started on the Free plan, whatever it is doing. This worker had already served requests for a minute when the cast
  came. The first model call took 56 seconds and came back short, and the worker was ended in the middle of the second
  (`WallClockTime`, at 150.0 seconds).
- What the first call had written was in the worker's memory only, so it was lost.
- The job stayed claimed for five minutes, so nothing else could take it. The minute job then wrote it from the start.

A 300-token call takes 50 to 56 seconds now, against a timeout of 60. A longer cast fails more often than a short one, and one slower
server would make every long cast fail.

The same day, casts had been failing in about five seconds, because the server's name was missing at the new DNS host. The server was
well, the name was put back, and that is no part of this design. It did show one thing this design changes: an outage of
five seconds was enough to refund a cast.

## 2. What was decided

**The words land in pieces** (the owner: "Pieces as they land"). The writer asks for about 75 tokens at a time, which takes about 10
seconds. Each piece is saved and shown when it comes, and types on after the words before it. A piece goes on in the middle of a
sentence, so the seams do not show.

**Between pieces the cursor types and eats dots** (the owner: "B: Dots"). The cursor stands at the end of the words, types up to five dots
in the tail's green, takes them back, and goes on. No words say so on the screen. Under reduced motion three dots stand still. A screen
reader is told once that it is still writing. A second cast waiting its turn on the post shows the same dots.

**Five minutes with no new words ends it** (the owner: "Five minutes"). The clock starts when the writer first takes the cast up, not while
the cast waits in line, and starts again with each piece. When it runs out, a tail with words keeps them and is done. A tail with none
refunds the card and its Aura, as today. Any words landed is a card played: there is no part refund.

**The author can stop it.** An author who erases the tail while it is being written stops the writing. An edit starts it over for the
new version, as today. An admin's end of the play stops it.

**A finished tail is as it is now.** It types in each time the post comes into view, History and moments show finished tails only, and
one text is stored for each version.

## 3. How it works

### 3.1 The queue keeps the words so far

`card_writes`, the queue's own row for a waiting cast, gains the words so far and when they last grew. It is a row that changes often
during play, beside the Act it belongs to and never in it, and it goes when the text is finished. `card_texts` stays append-only and
still takes one finished text for each version.

`save_card_piece` saves a piece for the worker that holds the claim, and tells the thread with the same `card_text` event a finished text
sends (the play and the version, and nothing else). The words shown only ever grow: a save that is not the old words with more after them is
refused.

`post_tails` gives a waiting row the words so far. While an admin has hidden that version of the post, it gives none, as it holds back a
finished text (0532).

### 3.2 A short claim, and tries that count crashes alone

A claim lasts two minutes and is renewed by each piece and before each call. A worker that dies costs two minutes and never the words.

`attempts` stays the claim's number, which is how one claim is told from the next. A new count, `tries`, counts the claims since
the last piece. A saved piece sets it to 0 and a claim given back takes its own off, so only a crash adds up, and three crashes with no
word between them end the job as they do now.

### 3.3 A worker hands on before it is ended

A worker knows its age. It starts a call only where the longest that call may take still fits the 150 seconds: that is until it is 80 seconds old,
with 60 seconds for the call and 10 to spare. After that it gives its claims back and asks the database to start a fresh worker, which
carries on from the saved words. If no fresh worker comes, the minute job is the fallback.

150 seconds is an engine constant, the shortest limit the platform has. A plan with a longer one only hands on earlier than it must.

### 3.4 The database starts the writer, not `act`

The trigger that queues a cast now also starts the `write` function when the transaction commits, the way a queued message starts the
`outbox` (`docs/plans/2026-12-13-outbox-kick-design.md`). So `act` no longer calls a model at all. The worker that answers players is never
the one a long cast uses up, and the cast is written by a worker that is usually new.

### 3.5 Three at once, on the whole board

The server answers one request at a time, so a second request waits inside the first one's time. A claim now takes a bound on how many jobs
may be held at once across every worker, and the writer passes 3. Three pieces of about 14 seconds fit one call's 60. Casts on up to
three posts take turns piece by piece, and the rest wait in line with their dots.

### 3.6 Where the voice stops by itself

A call that comes back under `cardWriteFullShare` of what it asked for was ended by the voice: it had begun a new post, which is where the
frame stops it. The next call then opens a new paragraph, as a top-up does today, at most `cardWriteTopUps` times. Both settings keep
their names, values and shapes. A call that used its length is carried straight on from.

A piece can end in the middle of a word. That last part is dropped before it is shown, and the next call writes the word whole. The last
piece keeps its end, as a tail does today.

### 3.7 The scrubber reads across the seam

Each piece is checked together with the words before it, so a listed word, an address or a phone number split over two pieces is still
caught, and is caught before the second part is shown. A piece that hits twice ends the tail at the words before it. A first piece
that hits twice refunds, as now.

### 3.8 An outage is waited out

A call that fails to reach the server, or whose answer breaks off, gives the claim back for 15 seconds and the minute job tries again,
until the five minutes run out. Today it refunds after about five seconds.

## 4. Weighed

- **Save between calls, and show nothing until the end.** It fixes the lost work and still leaves a reader looking at a cursor for a minute.
- **Stream the words token by token.** The smoothest to watch. It holds a connection open for the whole text, sends every reader an event a
  second, and can show a word before the scrubber has read it.
- **Pay for the 400-second limit.** It moves the wall and leaves the loss behind it. A busy instance would meet it again.
- **Move the writer onto the voice's own server.** No limit at all, but every instance would have to run a worker of its own beside its model.
- **A table of pieces.** Rows nobody reads once the text is finished.
- **Words, or a progress bar, for the sign.** Shown to the owner, who chose the dots. A bar promises a length the voice may not reach.
- **A part refund for a tail that ended early.** The owner chose none. The caster got words.

## 5. The rules

- **The layers.** The queue, the writer, the data a page reads and the settings are the engine's. The dots and how the frame carries on are
  Divided World's card. One field is added to the interface between them, `WriteFrameInput.onward`, and one value to `Written`.
- **The masks.** The words so far, the event and its timing come from the play, the post and the server's speed. All of it is public, and every
  reader gets the same answer. Nothing reads who owns a character.
- **Append-only.** No Act is changed. The queue's row holds the state, as section 3.1 says.
- **Ways out.** The one state is a tail being written. It ends by itself at its length or after five minutes with no new words; by the author's
  erase or edit; or by an admin's end. If no writer runs at all, the cast waits in line and is written when one does, the page
  says the job is late (`WriteLateNote`), and the author's and the admin's ways out still work.
- **What an effect fills.** The dots are part of the tail, which follows the words. They take a fixed width, so the post's height does not move as they
  come and go.
- **An accessible path.** The erase is unchanged: the same hold at the same rate, over the words that are there.
- **Cost.** Each piece is one model call and one ledger row, priced at zero on this server. "A rant" makes about 4 rows where it made 1 to 4.
- **A busy instance.** A piece costs one row update and one event for its thread, whose open pages each read that one post again. Pieces come at the server's speed, so
  the whole board makes about one every 10 seconds however many casts wait. A long line is a slow server, which is the instance's to grow.

## 6. Found on the way

- `finish_card_write` puts its event straight in the outbox and starts no drain, so since 0490 a finished tail has been announced by
  the outbox's minute job or found by the page's own polling. This plan sends it through `broadcast_later`, with the pieces.
- `supabase/functions/write/core.ts` says the function's limit is longer than a five-minute claim. It is half that.

## 7. Open

- The two new settings, the size of a piece and the quiet time, are optional, with 75 tokens and five minutes where an instance names none.
- The numbers are starting points: 75 tokens, five minutes, three at once, 450 milliseconds a dot.
- Whether a kick reaches a new worker or one already running is the platform's choice. The design works either way: a worker too old to start a
  call claims nothing, and the minute job follows. The build reads the logs after the first long cast on a deployed instance, with the owner.
- The Mod Bots' own posts in the old voice still make one long call. That is out of scope here.
