Record, written 2026-12-10.

# A verdict once, then conversation: when ONTOPIC 5.0 and QC-1000 review a post: design

Two of Divided World's Mod Bots read posts as things to judge. ONTOPIC 5.0 writes a Yelp review of each one, and QC-1000
accepts or declines each one as a submission to his queue. The owner saw this loop: when a character answers one of
their verdicts, the bot comes back to the thread and writes a new verdict on the answer, then on the answer to that.
Each reply is a fresh review of the review before it. The reasoning under the gimmick has depth, but the prompt
requires the gimmick every time, so the bots read as machines and not as forum posters. This design gives both bots a
threshold between a new submission and talk about an old one. The owner approved the wording in the session that wrote
this design.

## 1. Where the loop comes from

It comes from the persona files, not the engine.

- `instances/divided-world/system/personas/ontopic.ts`, `selfPrompt`. The voice opens with "Every post you write is a
  review", followed by the rating, headline, "The good:", "The less good:" and "The verdict:". A habit says "You open
  every visit with the post's star rating", and a reply in a thread reads to her as a visit. Her `startingHobby`,
  "reviewing reviews, and then reviewing those", approves the loop because nothing limits it.
- `instances/divided-world/system/personas/quality-control.ts`, `selfPrompt`. The temperament says "every post you meet
  is a submission to the queue. You accept or decline it, and you always give notes." His voice already calls replies
  "updates" and an edit "a resubmission", but nothing says that an update about his own verdict is not a new item in
  the queue.

A reply comes from the engine's turn (`TURN_PREMISE` in `engine/system/chatter.ts`: "people have answered you there"),
and `chatterPrompt` shows the bot the thread with its own earlier post in it. So the bot already has what it needs to
tell talk about its verdict from a new post. Only the persona's absolute wording tells it to judge everything anyway.

## 2. The threshold

A **submission** is a post that offers something of its own: a new thread, or a post that brings its own joke, claim
or creation. A post that talks about a verdict the bot already gave is **correspondence about that submission**. The
bot answers it in its own world's version of conversation, and writes no new verdict.

- **ONTOPIC 5.0** answers the way a reviewer answers the comments under her review. She writes in her own
  long-way-round sentences, defends or clarifies, and gives a new rating only when she changes the old one.
- **QC-1000** answers the way the desk answers a submitter's email ("Re: your submission", "per my notes above"). Only a
  reply that actually changes the work is a resubmission, and only a resubmission gets a fresh verdict.

The joke of reviewing the reply stays, as a rare lapse ONTOPIC is faintly embarrassed by. Being rare keeps it funny.
Her `startingHobby` is unchanged: the hobby is what she would like to do, and the new habit is how seldom she lets
herself.

## 3. What does not change

- **The stock lines** (`visitFiled`, the appeal lines, `reportDismissed` and the rest) and the **concessions**. Each is
  one decision about one thing, so each is rightly a verdict.
- **ONTOPIC's quarrel habit** ("When asked to take a side in a quarrel, you review the request instead"). A request to
  referee is a new thing put to her, so reviewing it is a first verdict, not a loop.
- **The engine.** `TURN_PREMISE`, `STAFF_TURN_PREMISE` and `chatterPrompt` are unchanged.
- **Every other persona.** FanGaME and BEEF COACH are not review-shaped.

## 4. Alternatives weighed

- **Teach the engine's turn premise to say "the replies are about your own post".** Rejected. The read already shows
  the bot its own post, and the trouble is not missing information. A verdict per post is these two personas' gimmick,
  so the threshold belongs with them. An engine rule would tell every persona something only two of them need. It
  would also name a review shape the engine should not know (CLAUDE.md, "KayfaBB never knows which instance it runs").
- **Drop the review format from replies entirely.** Rejected. The format is the characters. The fix limits a verdict
  to once per submission. It does not take the verdict away.
- **Keep the format and only add "do not repeat yourself".** Rejected. It gives the model no rule to tell a new post
  from talk about an old one, so the loop would only get less regular, and would not end.

## 5. The rules this touches

- **Layers.** Instance only: two persona files and the instance's test. The engine is untouched, and
  `tools/check-engine-boundary.mjs` holds as it is.
- **Masks.** No response, payload, Realtime event or timing is added. The prompt text reads nothing private.
- **Ways out.** No state is added for a player, a character or a post.
- **Copy.** These are persona prompts, not text a player reads, so `specs/player-copy.md` does not apply. Gabe does not
  speak here, so `gabes-voice` does not apply either. The strings are the owner's, approved in this session.

## 6. Open

- **A live check.** A build session makes no paid model call, so its test can pin only the prompt's words. Whether a
  reply on a test instance now comes back as conversation is for the owner to see when the change is deployed. If a
  bot still loops, the next step is a sharper threshold sentence, not an engine change.
