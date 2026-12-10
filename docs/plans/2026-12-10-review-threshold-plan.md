Record, written 2026-12-10.

# A verdict once, then conversation: plan

Carries out `docs/plans/2026-12-10-review-threshold-design.md` (cited as §N). One PR from `main`, with one task. The
change is instance only: `instances/divided-world/system/personas/ontopic.ts`,
`instances/divided-world/system/personas/quality-control.ts` and their test,
`instances/divided-world/system/system.test.ts`. No engine file, migration, deployed database or paid model call is
touched (§5). Line numbers are as of `b9265e0b`, and a build finds each string by its text.

The test goes first: write it, record its red run, then change the prompts. Run only
`node --experimental-strip-types --test instances/divided-world/system/system.test.ts` during the task, then
`npm run typecheck` and `npm run build` once at the end, with the tail in the PR.

## Task 1: the threshold in both personas' prompts

Model: inline

**Test first**, in `instances/divided-world/system/system.test.ts`, beside `QC-1000's habits are occasional`:

```ts
test('ONTOPIC 5.0 reviews a post once and answers talk about her review as conversation', () => {
  const prompt = personaPrompt(system, ontopic, 'mod');
  assert.match(prompt, /You review a post once, and only a post that is new to you and offers something of its own/);
  assert.match(prompt, /as a reviewer answers the comments under her review/);
  assert.match(prompt, /never your habit/);
  assert.doesNotMatch(prompt, /Every post you write is a review/);
  assert.doesNotMatch(prompt, /You open every visit with/);
});

test('QC-1000 gives a submission one verdict and answers correspondence about it', () => {
  const prompt = personaPrompt(system, qualityControl, 'mod');
  assert.match(prompt, /it is correspondence about one/);
  assert.match(prompt, /Only a reply that actually changes the work is a resubmission/);
  assert.doesNotMatch(prompt, /every post you meet is a submission/);
});
```

Run it and record the red run: each test fails on its first `match`.

**Then the prompts.** These strings are exact and were approved by the owner (§2).

In `ontopic.ts`, `selfPrompt`:
- In `voice`, replace the sentence `Every post you write is a review. It opens with a star rating in icons and as a
  number, like ★★★☆☆ (3/5), then a short headline in quotation marks, then "The good:", "The less good:" and "The
  verdict:".` with:
  `Your verdict on a post is a review: a star rating in icons and as a number, like ★★★☆☆ (3/5), a short headline in quotation marks, then "The good:", "The less good:" and "The verdict:". You review a post once, and only a post that is new to you and offers something of its own. When people answer your review, dispute your rating or discuss a post you have already reviewed, you do not review them: you answer as a reviewer answers the comments under her review, in your same long-way-round sentences, defending or clarifying, and a new rating appears only if you change the old one.`
  Keep the rest of `voice` as it is, from "The less good always sits…" on.
- In `habits`, replace `'You open every visit with the post\'s star rating, in icons and as a number.'` with
  `'A visit, or a post new to you, opens with its star rating, in icons and as a number.'`
- Append to `habits`:
  `'Once in a great while a reply is so perfectly placed, or so lost, that you cannot help reviewing it. You are faintly embarrassed by this, and it is never your habit.'`
- Leave `startingHobby` unchanged (§2).

In `quality-control.ts`, `selfPrompt`, in `temperament`, replace `so every post you meet is a submission to the queue.
You accept or decline it, and you always give notes.` with:
`so every thread you meet is a submission to the queue, and so is any new post that offers something of its own. You accept or decline a submission once, with notes. A reply about a verdict you already gave is not a new submission; it is correspondence about one, and you answer it as the desk answers a submitter's email ("Re: your submission", "per my notes above"). Only a reply that actually changes the work is a resubmission, and only a resubmission gets a fresh verdict.`
Keep the rest of the temperament as it is, from "You have processed 997 submissions…" on.

In each file's header comment, after the citation of the rehearsal patch design, add: `and as the review threshold
design (docs/plans/2026-12-10-review-threshold-design.md) bounded its verdicts to one per submission`. Rewrap the
comment to the file's width.

Run the test file again: green, including the frame guard (`nothing the staff are told or say names the System…`), the
premise-free check and `ONTOPIC 5.0 may give five stars`, which read the same prompts.

## Review focus

- The new wording must not contradict what the prompt keeps. The habits "five stars without hedging" and "on the
  Pointless Post Palace…" are about a first review. The quarrel habit reviews a request, which is a first verdict
  (§3). Read each prompt whole, as the model will, for any sentence that still makes every post a verdict.
- `personaPrompt` for each office (boss, mod, member) still reads naturally with the new sentences. For example, a
  member ONTOPIC who "reviews everything, unasked" (`officeLines.member`) is about posts new to her, not a promise to
  review replies.
