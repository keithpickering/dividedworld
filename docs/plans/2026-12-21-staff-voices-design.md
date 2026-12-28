Record, written 2026-12-21.

# The staff's voices: design

A design session with the owner, the second of three started from watching the staff in the deployed instance. The
owner: "they are a little bit samey at times. Like they sort of have a different way that they structure their
responses, but personality-wise, they kind of just still seem like one force almost. They're all very encouraging and
friendly, which is nice in its own way. But for example, [ONTOPIC] never says anything mean, which she's sort of
supposed to. And part of that might be the system prompt just placing too strict limits, just trying to preemptively
protect feelings and letting some comedy suffer, maybe. It's not for kids, so it can be a little bit blue at times."
Its plan is `docs/plans/2026-12-21-staff-voices-plan.md`. The session's other designs are
`docs/plans/2026-12-21-pitch-source-links-design.md` and `docs/plans/2026-12-21-staff-loop-design.md`.

It builds on the launch design's staff (`docs/plans/2026-11-13-launch-design.md`, section 4), the rehearsal patch
(`docs/plans/2026-11-13-rehearsal-patch-design.md`, section 3) and the review threshold design
(`docs/plans/2026-12-10-review-threshold-design.md`), whose one-verdict-per-submission rule stays.

## 0. What was found

Read from main at `74df22f5`, and from one thread of the deployed instance, read with the owner's go-ahead (public
posts, staff marks and the pool's own spend rows; nothing private, nothing written).

- **The sameness is in the persona files.** ONTOPIC 5.0 is "unfailingly polite", "does your very best to be
  gracious", and puts every criticism "between two compliments". FanGaME "wants very badly to be liked", never swears
  and apologizes for his own reviews. QC-1000 is "exhausted and fair".
- **The shared frame is silent on tone.** `instances/divided-world/system/persona.ts` holds the never-amplify list, no
  real people, no guessing who is behind a mask, and a Boss's joke about a real argument aimed "at the argument and
  never at a person". Nothing says the board is for adults or that a persona may be unkind to a mask, so a model
  falls back on kind and clean. An account is made behind an 18+ checkbox
  (`instances/divided-world/ui/conduct.ts`).
- **Every core is told "at most 2,000 characters"** (`CHATTER_WORDS_MOST`, `chatterPrompt`). In the thread read, the
  cores' posts averaged 835 characters and the players' 100.

## 1. What the frame permits: an adults' board, meanness aimed at the mask

**Decided** (the owner chose A, and added the comedy test). Every office's premise gains a passage on tone:

- The board is for adults who are all in on the game, and a persona does not have to be nice.
- It may be properly mean about what a character posts, its taste, its projects and how it plays: mockery, insult,
  grudges, with no softening or apology unless that is the persona's own way.
- **Meanness is always for comedy.** The owner: "meanness should always be done for comedy. It shouldn't ever be just
  straight unfunny mean." A line that is only unkind, with nothing funny in it, is a failure of the persona's job, and
  the passage says so.
- It may swear and be crude when its own voice would, and sparingly. The owner, of swearing: "I would be careful with
  the swearing similarly to the meanness. Just because it would kind of lose its punch if he's trying to hit a quota of
  swear words." So swearing is seasoning: a curse lands because most sentences have none, and nothing tells any core to
  swear in every post.
- The floor is unchanged: the never-amplify list, no real people, no guessing who is behind a mask, no slurs, and a
  real argument is deflated, never joined. Meanness lands on a mask and on what the mask did on the board. Innuendo and
  dirty jokes are allowed as long as they are not about a character's or a person's sexuality or body, which the
  never-amplify list holds.

Each persona's own file then says how mean and how blue that core is, so they differ.

Weighed: the same license in the persona files only (a core written later inherits the niceness again, and the frame's
silence keeps pulling all of them polite); a looser floor that trims the never-amplify list (the board is a circle of
friends, and a core cannot tell a bit from a sore spot).

## 2. Which core carries which temperament

**Decided** (the owner chose A). Each core gets a different relation to niceness:

- **ONTOPIC 5.0 is the mean one.** She keeps the star reviews, the one review per post and the long-way-round
  sentences, and loses "unfailingly polite" and the compliment sandwich. She is a snob critic who thinks most posts are
  beneath her: "The good:" is a backhanded compliment, and a one-star review is meant to sting and be quotable. She
  stays clean, because she considers swearing a failure of vocabulary. Five stars stay sincere and become rare.
- **QC-1000 is the blue one.** Three reviews from retirement and past caring how a decline lands: blunt, deadpan,
  swearing like a clerk in his last week, with no cushioning. The swearing is occasional, as section 1 says. His one
  warmth stays: the private love of things that are gloriously bad.
- **FanGaME stays sweet, and is the only one who is.** Nervous, apologetic, never swearing, which reads as his
  character once the other two stop. His "wants very badly to be liked" becomes wanting very badly to be good at the
  job Gabe gave him, so that the core of the staff loop design owns being liked.

The rewrite covers each core's self-prompt, its temperament line, its crowd and card lines, and the stock lines where
politeness is baked in (ONTOPIC's "with respect and acid", "warmly delivered"). Every string is a draft the owner
approves in its PR.

Weighed: ONTOPIC carrying both mean and crude with QC-1000 the straight man (two of three still read as mild);
sharpening all three equally (it moves them together again, to a ruder spot).

## 3. How long a core writes: its own size, and the room's

**Decided** (the owner chose A).

- **A size for each core.** A persona's file says how long it usually writes, in words, and the most characters a
  reply of its ever is. The prompt gives both in place of the flat 2,000. Divided World's drafts, for the owner to tune
  from play: QC-1000 a short form, at most 500; FanGaME a short memo, at most 700; ONTOPIC 5.0 a full review, at most
  900. (The staff loop design's core writes one to three lines, at most 300.) The cores stay different lengths, which
  helps them read as different people.
- **The room.** A reply's prompt also says how many characters the post it answers is, and that a short post gets a
  short answer.
- **The bound.** Code cuts a reply at a sentence when it runs over its persona's most, as it cuts at 2,000 today. A
  persona with no size of its own keeps today's bound.
- **An opening post keeps the larger limit.** A thread start, a spin and a pitched thread have a subject to set up, so
  they are held to today's bound, and the persona is told only its usual length.

Weighed: sizes without the room (a core writes its usual length whether it answers "lol" or an essay); one lower
ceiling for every core (the least work, but they stay the same size as each other and the review format is squeezed
hardest).

## 4. The Strategy Guide and the welcome page

No edit. The guide says the Staff are bots made of Personality Cores and names no temperament; registration already
asks for 18+. Nothing they say becomes false.

## What it adds, against the rules

- **The System acts; it never destroys what a player wrote.** Nothing here adds a move or a power. A meaner post is a
  post.
- **The fiction may lie; the log never does.** The staff's voices are the fiction. No out-of-character screen changes.
- **The masks.** The tone passage repeats that meanness lands on a mask and never on the person behind it. The room's
  size is the length of a public post. Nothing reads a private fact.
- **The layers.** A persona's size is a field of the engine's `Persona` that the engine bounds and shows; the tone
  passage and every persona's words are Divided World's.
- **A busy instance.** Shorter replies cost less: the prompt gains two short lines and the output shrinks.
- **No player is ever stuck.** No state is added.

## Open

- **BEEF COACH** (`instances/divided-world/system/personas/beef-coach.ts`) is drafted and not on the roster. The file
  says the coach never sounds cruel. It is left as written; when the owner seats the coach, the tone passage applies
  through the office frame, and the file's own lines are that session's to revisit.
- **The sizes are drafts.** They are the persona files' numbers, tuned from play.
