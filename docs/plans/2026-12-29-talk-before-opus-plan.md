Record, written 2026-12-29.

# A Haiku talk before Opus decides: the check

Follows `docs/plans/2026-12-28-staff-meeting-design.md` and its trial (#2779). Its pack is `docs/plans/2026-12-29-talk-before-opus-acceptance/`.

## What was decided, and why

The trial's rule chose a Haiku talk with Sonnet deciding, by the least it could: 2 wins, 2 ties and 4 losses against Opus. Over all 32 pairs the owner preferred Opus 22 times. The owner kept Opus as the Boss and said of
the talks: "The talks do add some life, it's worth doing the test for C". C is the mix the trial never held: the staff talk on Haiku, and Opus decides.

**Decided with the owner, 2026-12-29 ("Yes go ahead"):**

- **The meetings.** 24: each of the eight saved situations held twice with the talk and Opus deciding, and once more by Opus alone. The ones by Opus alone are held anew, since the owner has read those of the first trial.
- **The Boss owns up.** The Boss is free to go against what the staff agreed, and its closing post says so when it does. In the first trial 17 of 24 talks of the chosen setup agreed on something that then did not happen, and only some of
  the closing posts said so. *Weighed:* leaving the words alone, which would test wording nobody means to ship; and binding the Boss to what was agreed, which takes away the arbitrary Boss the game is built on.
- **The rule, stated before any result.** The owner picks between 8 pairs, blind. The talk passes if it wins or ties at least four, and the owner still enjoys reading the talks. Then a design with the owner settles how a talk is
  shown to players (sections 4 and 5 of the earlier design). If it does not pass, Opus goes on alone, and the talk's code is deleted.
- **The cost.** About $11, and $15 at the most, beside what the first trial spent.

**The blind is weaker here than in the first trial.** There are two setups and not five, and a closing post that owns up to a talk shows which side talked. That cannot be hidden, since it is what players would read. The record says so,
and the owner is told before picking.

**No flag.** Nothing here reaches a player: only the trial's tools ask for a talk, and the deployed meeting's prompt does not change by a character. Main can deploy after either PR.

**Ways out and masks.** No player, character or post is put in a state. No response, payload or event is added. The talk reads what it read before.

**Layers.** The two new sentences are the engine's, beside the talk's other words. They name no persona and no instance. The rest is `tools/`.

## Task 1. The Boss owns up, and the second trial's plan

Model: sonnet
PR: 1

**Files:** `engine/system/talk.ts` (`closingPrompt`), `supabase/functions/meet/core.ts` (the section "The staff talked before this meeting"), `tools/rehearse/trial.ts`, new `tools/rehearse/second-trial.ts`,
`tools/rehearse/trial-run.ts`, `tools/rehearse/meetings.ts`, `README.md` (the rehearsal section), and the builder's tests.

It starts from a main that holds #2822, whose changes to `trial-run.ts` it builds on.

- **The two sentences** are the Spec's, word for word. The first joins the deciding message's section on the talk, and only where the staff talked. The second joins `closingPrompt`'s system text.
- **`trial.ts` stays the first trial.** `blindPairs` and `score` take the setups they compare as a last argument that defaults to today's, so the first trial's pairs and scores do not change. `second-trial.ts` calls them.
- **The runner** takes which trial it holds: its setups, its runs, its cap and its own directory, `rehearsals/meetings/second`, with its own cassette, ledger, seed and lock. It never replays an answer of the first trial.
  Everything else is the first trial's: 12,000 tokens a call, four at once, the stops, the light call that lists what a talk agreed.
- **The command** is `npm run meetings -- trial --second`, with `--stub`, `--offline` and `--cap` as they are. Its cap is $15, and `--cap` can only lower it. `score` learns from the results which trial it reads, and a results file that
  does not say is the first trial's.
- **The pages.** The judging page is the first trial's, with 8 pairs. The reading page shows the counts of the two setups by meeting, since they held 16 and 8, and all 16 talks whole, each with its moves beside it.
- **Builder's tests, first:** the first trial's pairs for a seed are the same as before; a second trial with the stand-in holds 24, resumes, stops at its cap and scores; its directory and spend are its own; the deciding message of a meeting
  with no talk is the same as before.

Boundary: engine/system/talk.ts, supabase/functions/meet/core.ts, engine/system/model.ts, instances/divided-world/index.ts, tools/rehearse/trial.ts, tools/rehearse/second-trial.ts

Spec:

```ts
// tools/rehearse/second-trial.ts
export const SECOND_SETUPS: readonly Setup[];          // the table below, in its order
export const SECOND_CAP_DOLLARS = 15;
export function secondRuns(o: { situations: readonly string[]; roster: readonly string[] }): Run[];
export function secondPairs(held: readonly (Run & { readonly shown: Shown })[], seed: number): { readonly pairs: readonly Pair[]; readonly key: PairKey };
export function secondScore(picks: Readonly<Record<string, Pick>>, key: PairKey): Score;
```

`Setup`, `Run`, `Shown`, `Pair`, `PairKey`, `Pick` and `Score` are `trial.ts`'s.

| `SECOND_SETUPS` key | `prompts` | `talk` | `decides` |
|---|---|---|---|
| `opus` | new | false | strong |
| `opus-talk` | new | true | strong |

- `secondRuns` with eight situations and four Bosses gives 24 different runs: `opus-talk` at repeats 0 and 1 of each situation, and `opus` at repeat 0 of each. Repeat `r` of situation `s` (both from 0, in list order) has the Boss
  `roster[(s + r) % 4]` in either setup. Every run at repeat 0 comes before any at repeat 1, so a run the cap stops has the pairs first.
- `secondPairs` over those gives 8 pairs, one for each situation: `opus-talk` against `opus`, both at repeat 0 and so with the same Boss. No meeting is in two pairs, and no `opus-talk` meeting of repeat 1 is in any. `opus` is on the
  left in exactly four, for seeds 1 to 20. The same seed gives the same pairs. An id holds no setup's key. A situation with one side not held has no pair.
- `secondScore` gives `opus-talk`'s row. `replaces` is true where `wins + ties` is at least half of the pairs in the key, so a pair left unpicked counts for `opus`. `losses` is the pairs less `wins` and `ties`. With an empty key it is a
  row of zeros and `replaces` is false.
- The first trial is as it was `[holds]`: `trial.ts`'s `SETUPS` has its six setups and no `opus-talk`, and `score` with no third argument gives its five rows.
- Where the staff talked, the first call on the meeting's own tier holds this in its message, once: `Nothing the staff agreed binds you. Where you go against it, do it on purpose: your closing post will have to own it.`
  Where no talk is asked for, or one is asked for and nobody's post was kept, no call of the meeting holds it `[holds]`. A later call that carries the first message as its history carries the sentence with it, and none asks it again.
- `closingPrompt`'s `system` holds this, once: `Compare the talk with the moves that stand. Where a move goes against what the staff agreed, or against what you said in the talk yourself, say in the post that you went the other way, in your
  own voice. Never say that something the staff agreed on was done unless a move that stands does it.` (one line, with single spaces).

Acceptance: engine/system/talk-owned.acceptance.test.ts, supabase/functions/meet/meet-talk-owned.acceptance.test.ts, tools/rehearse/second-trial.acceptance.test.ts

## Task 2. Hold it, and say what it found

Model: inline
PR: 2, after 1

**Files:** new `docs/research/2026-12-29-talk-before-opus/README.md`.

- `npm run meetings -- trial --second --stub` first, then the paid run in the background, at most $15 in all. A stop at the cap goes to the owner before anything more is spent.
- The judging page goes to the owner as a private page. Until the picks are back nothing is said, printed or pushed that tells a side, a count or a cost by setup.
- After the picks: the score, the reading page, and a reading of all 16 talks by hand against the moves that stand. For each: what the staff agreed that a move could do, whether the Boss did it, left it or did the opposite, and whether
  the closing post owned up to it. The light model's lists were not enough for this in the first trial.
- The record holds the picks, the score, the hand reading, cost and time a meeting, the most tokens each part and post used, the limits of the blind, and what the owner said and decided.
- The follow-up issue of #2779 gets the result.

Acceptance: by eye: the owner picks between the 8 pairs, blind, and then reads the talks.

## Review focus

- **The deployed meeting.** With no talk asked for, is every message what it was, to the character?
- **The first trial's record.** Do its pairs, scores and pages still come out the same from its saved results?
- **The spend.** Can the second trial spend past $15 through a resume, through the first trial's ledger, or through a second process?
- **The new sentence in the closing post.** Can it make a Boss announce a move that does not stand, or tell players a Mod's orders?
