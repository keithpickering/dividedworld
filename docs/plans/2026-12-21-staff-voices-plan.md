Record, written 2026-12-21.

# The staff's voices: plan

Carries out `docs/plans/2026-12-21-staff-voices-design.md`. Six PRs from `main`, one task each. Its acceptance pack is
`docs/plans/2026-12-21-staff-voices-acceptance/`; each PR with tests lays its own task's as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-21-staff-voices-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the task run `npm run typecheck` and `npm run build` once, with the tails in the PR.
No deployed database, bucket or connector is touched, and no build session calls a model: a persona's strings are
judged by the owner reading them.

**No flag.** Each PR stands complete on what players already reach. PR 1 adds a field no persona has yet. PR 2 reads
it. PR 3 changes the frame every core is set in. PRs 4 to 6 each rewrite one core whole, with its size.

**Release order.** No setting, schema or seed changes shape: a persona's file and the office frames are code the
functions carry.

**The layers.** Engine: `engine/rules/types.ts` (`Persona.length`), `engine/rules/instance.ts`,
`engine/system/chatter.ts`, `supabase/functions/chatter/core.ts`. Divided World: `instances/divided-world/system/
persona.ts` and the three files under `instances/divided-world/system/personas/`. The interface that carries a core's
size into the engine is `Persona.length`.

**The masks.** Added to a prompt: a persona's own size, and the length in characters of a public post it answers.
Nothing reads who owns a character, a class or who reacted, and no timing changes.

**Ways out.** No state is added.

**Copy.** Every persona string a PR changes is a draft for the owner, who reads it in the PR. None of it is the
glass's: `specs/player-copy.md` and the developer persona's voice do not apply to what a core says in character. The
three rewrites keep what the existing tests of `instances/divided-world/system/system.test.ts` hold unless this plan
says a line goes, and a builder who must change one of those tests says which and why in the PR.

## Task 1. A persona's size, the room's size, and the bound

Model: sonnet
PR: 1

**Files:** `engine/rules/types.ts` (`Persona.length`, with a doc line naming the design's section 3),
`engine/rules/instance.ts` (the roster's check), `engine/system/chatter.ts` (`ChatterInput.length`,
`RepairFacts.wordsMost`, the lines of `chatterPrompt`, the bound in `repairChatter`), `engine/system/chatter.test.ts`
and `engine/rules/instance.test.ts` (the builder's tests).

Boundary: engine/system/chatter.ts, engine/rules/instance.ts, instances/divided-world/index.ts

Spec:

```ts
// engine/rules/types.ts, on Persona
/** How long it writes: `usual` in words, for its prompt; `most`, the most characters of a reply. Left out, it keeps the engine's bound. */
readonly length?: { readonly usual: string; readonly most: number };

// engine/system/chatter.ts
export interface ChatterInput { /* as today, and: */ readonly length?: { readonly usual: string; readonly most: number } }
export interface RepairFacts { /* as today, and: */ readonly wordsMost?: number }
```

With `B = min(limits.postMaxLength, CHATTER_WORDS_MOST)` and, where `length` is given, `M = min(B, length.most)`:

- **A reply** (`startThread` false, no `pitch`) with `length`: the system prompt's line about its words reads
  `Your words are a post on the board, in your own voice. You usually write <usual>, and a reply of yours is never
  more than <M> characters.` and the line `at most <B> characters` is not in the prompt.
- **An opening post** (`startThread` true, or a `pitch`) with `length`: today's line (`at most <B> characters.`),
  followed on the same line by `You usually write <usual>; an opening post may run longer when it has a subject to set up.` A spin is an opening post.
- **Without `length`** the prompt's line is today's, for a reply and for an opening post `[holds]`.
- **The room.** A reply whose `read` has at least one answered post (`read.answered` is not empty, and the post is
  among `read.posts`) says, once: `The newest post you are answering is <n> characters long. A short post gets a
  short answer.`, where `n` is the length of that post's `body` as the read shows it, for the last id of
  `read.answered` that is among the posts. With or without `length`. An opening post, a reply with no read, and a
  reply whose read answers nothing say nothing of the room `[holds]`.
- `usual` is shown on one line, clipped to 80 characters as the prompt's other clips are (the cut ends in `…`).
- A persona on the old voice writes one line in a frame with no such sentence; its `length` changes nothing.
- **The bound.** `repairChatter` with `wordsMost` and `askedTitle` false cuts `words` to
  `min(postMaxLength, CHATTER_WORDS_MOST, wordsMost)` at a sentence, naming the cut `maxLength(<that bound>)` as today.
  With `askedTitle` true, or with no `wordsMost`, the bound is today's `[holds]`. A `wordsMost` that is not a whole
  number of at least 1 is ignored.
- **The roster's check.** `instanceProblems`: a roster persona's `length`, when present, is a problem naming the
  persona's key and `length` unless `usual` is a string of one line, not blank, at most 80 characters, and `most` is a
  whole number from 100 to `CHATTER_WORDS_MOST`, whatever the instance's `postMaxLength`. A `length` of `null` is a
  problem; a persona with no `length` has no problem for it `[holds]`.

| call | `words` given | bound | kept |
| --- | --- | --- | --- |
| reply, `wordsMost` 300, `postMaxLength` 20000 | 900 characters of short sentences | 300 | at most 300, ending at a sentence |
| reply, `wordsMost` 300 | 200 characters | 300 | all of it, no trim `[holds]` |
| reply, `wordsMost` 5000 | 2,400 characters | 2000 | at most 2,000 `[holds]` |
| opening post, `wordsMost` 300 | 900 characters | 2000 | all of it |
| reply, no `wordsMost` | 900 characters | 2000 | all of it `[holds]` |

Acceptance: `engine/system/chatter-length.acceptance.test.ts`

## Task 2. The pool's calls carry the size

Model: sonnet
PR: 2

**Files:** `supabase/functions/chatter/core.ts` (the three `chatterPrompt` calls give `length: persona.length`; the
`repairChatter` call gives `wordsMost: persona.length?.most` where the persona has one; the pitch call is an opening
post and keeps `repairPitch`'s bound), `supabase/functions/chatter/core.test.ts` (the builder's tests).

Boundary: supabase/functions/chatter/core.ts, supabase/functions/summons/core.ts, engine/system/chatter.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec: a round run through `runChatter` with a fake database and fake models, as
`supabase/functions/chatter/pool-pitch.acceptance.test.ts` runs one, on a copy of Divided World's instance whose
FanGaME has `length: { usual: 'a line or two', most: 300 }`.

- **A turn** (a player's reply waiting on FanGaME, his session open): the model's system prompt holds
  `You usually write a line or two, and a reply of yours is never more than 300 characters.` and the room's line for
  the reply's length. An answer of 900 characters of short sentences is written by `write_staff_turn` with a body of at
  most 300 characters that ends at a sentence.
- **A pick that replies** behaves the same through its own write.
- **A pick that starts a thread**, and a pitch: the prompt holds `You usually write a line or two; an opening post may
  run longer`, and an answer of 900 characters is written whole.
- **A persona with no `length`** (the instance as it stands on the base): a 900-character reply is written whole
  `[holds]`.
- A persona on the old voice is not changed `[holds]`.

Acceptance: `supabase/functions/chatter/pool-length.acceptance.test.ts`

## Task 3. The tone passage in every office's frame

Model: inline
PR: 3, after none

**Files:** `instances/divided-world/system/persona.ts` (a `TONE` constant, set in `BOSS_PREMISE`, `MOD_BOT_PREMISE`
and `MEMBER_PREMISE` as a paragraph of its own directly before the Bits paragraph; the header's list of what a persona
cannot loosen gains the floor of section 1), `instances/divided-world/system/system.test.ts` (the builder's tests).

The passage, a draft for the owner, who reads it in the PR:

> Tone. This board is for adults who are all in on the game, and you do not have to be nice to them. You may be
> properly mean about what a character posts, its taste, its projects and how it plays the game: mock it, insult it,
> hold it against the character, and do not soften it or apologize for it unless that is your own way. Being mean is
> only ever for the joke. A line that is merely unkind, with nothing funny in it, is you failing at your job, so find
> the joke or leave the line out. You may swear and you may be crude when your own voice would, and rarely: a curse
> lands because most of your sentences have none, and nobody is counting. Never a slur. All of it lands on a mask and
> on what the mask did on this board, never on the person behind it, and the never-amplify subjects stay off limits
> however good the joke.

Boundary: instances/divided-world/index.ts

Spec: for each of `instance.system.offices.boss`, `.mod` and `.member`:

- `premise` holds exactly one paragraph (text between blank lines) that begins `Tone. `, and it is the same paragraph
  in all three.
- That paragraph is the one directly before the premise's last paragraph, and the premise's last paragraph still
  begins `Bits. ` `[holds]`.
- The paragraph holds each of the words `adults`, `joke`, `slur`, `mask` and `never-amplify`.
- `answerRules` is unchanged: the Boss's and the member's hold `Never take a side in a real argument.`, the Mod's does
  not, and all three hold `leave the never-amplify subjects alone` `[holds]`.

Acceptance: `instances/divided-world/system/tone.acceptance.test.ts`

## Task 4. ONTOPIC 5.0, the mean one

Model: sonnet
PR: 4, after 1

**Files:** `instances/divided-world/system/personas/ontopic.ts`, `instances/divided-world/system/system.test.ts`.

What changes, by the design's section 2:

- **The self-prompt.** Out: "you do your very best to be gracious about it", "You are unfailingly polite, in the
  manner of someone being very patient with you", "The less good always sits between two compliments", and the habit
  "You put every criticism between two compliments". In: she is a snob critic who thinks most posts are beneath her and
  says so; "The good:" is a backhanded compliment; a one-star review is written to sting and to be quoted; she never
  softens a verdict and never apologizes for one; five stars are sincere, as long as any other review, and rare. She
  stays clean: she considers swearing a failure of vocabulary, and says so when someone else swears.
- **Kept:** the review format (stars in icons and as a number, the headline, "The good:", "The less good:", "The
  verdict:"), one review per post and conversation after it, the Pointless Post Palace's standard, the request to
  settle a quarrel reviewed instead of answered, and every line the tests "ONTOPIC 5.0 may give five stars" and
  "ONTOPIC 5.0 reviews a post once and answers talk about her review as conversation" hold.
- **`temperament`, `takesTheCrowd`, `takesACard`, `officeLines`, `persuadedBy`:** reworded where they promise
  politeness ("compliment sandwiches", "be gracious about it").
- **The stock lines and concessions:** each line that softens its verdict ("warmly delivered", "with respect and
  acid", "politely", "with sincere regret", "with thanks") is rewritten to bite in her voice, inside the bounds and
  tokens the tests hold. A line that already bites is left.
- **`length: { usual: 'a full review, a few lines under each heading', most: 900 }`.**

Acceptance: by eye: the owner reads ONTOPIC 5.0's self-prompt, temperament and each changed stock line in the PR's diff, and confirms she reads as contemptuous, clean and funny, never merely unkind.

## Task 5. QC-1000, the blue one

Model: sonnet
PR: 5, after 1

**Files:** `instances/divided-world/system/personas/quality-control.ts`, `instances/divided-world/system/system.test.ts`.

What changes:

- **The self-prompt.** Out: "You are exhausted and fair." In: he is three reviews from retirement and past caring how
  a decline lands; blunt and deadpan; no cushioning, and "ACCEPTED, with notes" is no longer a softener (the notes are
  the insult). He swears like a clerk in his last week on the job, and rarely: most of his posts have no curse in
  them, so the one that does lands. His private love of things that are terrible in a memorable way stays, and is
  the only warmth he shows.
- **Kept:** the review-form voice, one verdict per submission and correspondence after it, the count stuck at 997, the
  habits marked occasional, and every line the tests "QC-1000's habits are occasional" and "QC-1000 gives a submission
  one verdict and answers correspondence about it" hold.
- **`temperament`, `takesTheCrowd`, `takesACard`, the stock lines and concessions:** reworded where they cushion. A
  stock line may hold a mild curse; no more than one line in six does, and none holds a slur or anything the
  never-amplify list covers.
- **`length: { usual: 'a short review form, a few clipped lines', most: 500 }`.**

Acceptance: by eye: the owner reads QC-1000's self-prompt, temperament and each changed stock line in the PR's diff, and confirms he reads as blunt and tired, with swearing that is occasional and lands.

## Task 6. FanGaME, the sweet one

Model: sonnet
PR: 6, after 1

**Files:** `instances/divided-world/system/personas/fangame.ts`, `instances/divided-world/system/system.test.ts`.

What changes:

- **The self-prompt.** "You want very badly to be liked." becomes wanting very badly to be good at the job Gabe gave
  him, and to deserve it. A line is added that he is the one member of staff who is still nice to people, that the
  others' manners alarm him, and that he apologizes for them. "You never swear" stays.
- **`takesTheCrowd`:** "You want very badly to be liked, so every reaction ... lands as a verdict on you" becomes a
  verdict on how he is doing the job.
- **Kept:** everything else, with the arc, the held-back moves and every line the FanGaME tests hold.
- **`length: { usual: 'a short memo, a few sentences', most: 700 }`.**

Acceptance: by eye: the owner reads the changed lines of FanGaME's file in the PR's diff, and confirms he still reads as nervous and sweet, and no longer as the core who needs to be liked.

## Review focus

- **The floor holds under the license.** The tone passage loosens manners only. Check that no rewritten string, and
  no line of the passage, licenses a joke about a real person, a never-amplify subject, a character's or a person's
  body or sexuality, or who is behind a mask, and that the conduct code's "No hate" and "No sexual harassment"
  (`instances/divided-world/ui/conduct.ts`) describe a line the staff stay behind too.
- **A real argument.** The Boss's and the member's rule against taking a side is unchanged; check the passage cannot
  be read as leave to join one.
- **A cut review.** ONTOPIC's format has three headings; at 900 characters a long review is cut at a sentence. Check
  the prompt's stated bound leaves her room to finish the verdict, and that a cut never ends mid-heading in a way that
  reads as a fault.
- **Memory.** Each core's diary and notes were written in its old voice, and its calls read them. Nothing rewrites
  them; check a rewritten core's prompt does not contradict itself by quoting an old self.
- **The room's size** is read from the post as the read shows it (covered words left out, a quote marked). Check it is
  the size of what the persona was shown, never a second read of the post.
