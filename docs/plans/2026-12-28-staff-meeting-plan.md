Record, written 2026-12-28.

# The staff meeting, and what it is worth: plan

Carries out `docs/plans/2026-12-28-staff-meeting-design.md`. Its pack is `docs/plans/2026-12-28-staff-meeting-acceptance/`; the prompt texts are in
`docs/plans/2026-12-28-staff-meeting-texts.md`. Tracked as #2779.

| PR | What | A player sees |
|---|---|---|
| 1 | A blank successor no longer throws away a paid answer (#510) | Nothing |
| 2 | A saved meeting can be held again, with any prompts and any model | Nothing |
| 3 | The never-amplify list is in every staff prompt (#2185) | Staff that keep off those subjects more reliably |
| 4 | The new prompts, after the owner's check | Staff that sound more like themselves |
| 5 | The talk's rules: who sits, who speaks next, when it ends | Nothing: nothing calls it |
| 6 | A meeting that can open with a talk and close with a post | Nothing: only the trial asks for one |
| 7 | The trial: its situations, setups, counts and blind pairs | Nothing |
| 8 | The trial's result | Nothing |

**No flag.** Design, section 8: PRs 1, 3 and 4 each stand complete on their own, and PRs 2 and 5 to 8 reach nothing a player can see.

**What follows this plan.** Its result decides (design, section 6). If a setup with no talk wins, `DUTY_SPECS.meeting.tier` changes, a small fix. If one with a talk wins, a second plan builds
design sections 4 and 5 into the game: a migration for the two runs, the schedule and the posting of the talk. If no talk is to be shipped, a change deletes `engine/system/talk.ts`, `supabase/functions/meet/talk.ts` and the option
that calls them.

**Every task** goes test first. No deployed database, bucket or connector is touched. No task here has a migration. Paid model calls are made only by Task 4's check and Task 8's trial, through the rehearsal's cassette and cost cap,
with the key the rehearsal already uses. Task 4's and Task 8's pull requests, commits and pages name tiers and families (Opus, Sonnet, Haiku), never a model's id.

**Ways out and masks.** No task puts a player, a character or a post in a state. No new response, payload or event reaches a player. A situation file holds only what a meeting is shown: counts of reactions, never who reacted; no owner, account or player character's class.

**Tried on 2026-12-28.** Tasks 1, 3 and 4 were applied to a throwaway copy of main and the engine, instance system and edge-function tests were run. No laid acceptance test failed. The builder's tests that did are named in Task 4.

## Task 1. A blank successor keeps the part it came in

Model: sonnet
PR: 1

**Files:** `engine/system/meeting.ts` (the `successor` field of `fieldRules`, and the successor in `repairAnswer`), `engine/system/meeting.test.ts`.

The root cause: the field's `why` has `minLength: 1`, so `repair` rejects the whole part, and a paid bundle or successor turn is lost. The rule loses that bound and `repairAnswer` settles a blank. `apply_meeting` already writes "No reason given."
for an empty reason, so nothing changes in the database.

Boundary: engine/system/meeting.ts, engine/system/validate.ts, engine/system/phases.ts

Spec:

`repair(answer, partRule('bundle'))` and `repair(answer, SUCCESSOR_RULE)` accept a successor whose `boss` or `why` is empty or left out, and keep every other field of the part. The schema a provider is asked for still requires both.

`repairAnswer(raw, context)`, for `raw.successor = { boss, why }`. Blank means left out, empty or only spaces. The first row that fits is what happens; a drop is a trim with that `path` and `predicate`.

| `successorAllowed` | `boss` | `why` | `successor` in the result | Recorded in `trims` |
|---|---|---|---|---|
| false | any | any | null | `successor`, `inMeltdownLastWeek` (`[holds]` where `why` has words) |
| true | blank | any | null | `successor.boss`, `named` |
| true | refused today (not a candidate, the standing nominee, the outgoing Boss, or too late to land) | any | null | as today (`[holds]` where `why` has words) |
| true | a valid candidate | blank | `{ boss, why: 'No reason given.' }` | `successor.why`, `reasonGiven`, `before` 0, `after` 16 |
| true | a valid candidate | words | as given | nothing `[holds]` |

In every row the answer is `ok: true` and its moves, orders and minutes are what they would be with no successor.

Acceptance: engine/system/meeting-successor.acceptance.test.ts

## Task 2. Hold a saved meeting again

Model: sonnet
PR: 2, after none

**Files:** new `engine/rehearsal/situation.ts` (the types), `tools/rehearse/situation.ts` (the stand-in database and `playMeeting`), `tools/rehearse/meetings.ts` (the command, `npm run meetings` in `package.json`), `instances/divided-world/rehearsal/situations.ts`
and `instances/divided-world/rehearsal/situations/*.json`, `instances/divided-world/rehearsal/old-prompts.json` and `old-prompts.ts`, `instances/divided-world/rehearsal/chatter-cases.ts`, and the builder's tests beside them.

- **The material.** The five JSON files saved by the design session move into `instances/divided-world/rehearsal/situations/`; their README stays a record where it is and gains one line saying where they went.
- **The stand-in database.** `runMeeting` in `supabase/functions/meet/core.ts` reads everything through `db.rpc`, so a situation is held by the real code with a `Db` that answers from the file. `supabase/functions/meet/meet-bundle-turn.acceptance.test.ts` shows nearly every function it must answer.
  It answers `staff_day_done` true, so no recap runs and no recap is paid for, and `meeting_cause_facts` so that the meeting is held. An unknown function throws, naming itself. Feeds and the calendar answer nothing. The clock stands at the situation's slot.
- **Another Boss in the chair.** `boss` swaps two offices: the one named becomes Boss, and the situation's Boss takes the office it left. Each keeps its own memory, diary and career. One with no office in the situation takes the chair, and the situation's Boss becomes a member.
- **The old prompts.** `old-prompts.json` is written once by a script from main as it stands before Task 4: the three offices, and each persona's `title`, `selfPrompt` and `officeLines`. `withOldPrompts` lays it over an instance and empties `realWorld`, which was in no prompt then.
- **The models.** `rehearsalModels` (`tools/rehearse/models.ts`) as it is: cassette, cap, `--stub`, `--offline`, `--fresh`. A setup's tiers are changed by wrapping `chat`, never in the engine.
- **The check.** `npm run meetings -- check` holds the four real situations, one with each of the four Bosses, and writes the six chatter posts of `chatter-cases.ts`, once with the old prompts and once with the new, on the tiers the game uses today. It writes `rehearsals/meetings/<stamp>/check.html`, old beside new and labeled:
  for a meeting the moves in plain words, what was dropped and why, and the minutes; for a post its words. The cap is $5. The six cases: a Boss, two Mods and three members, on the situations' own threads, two of them answering a player and one a bit.

Boundary: engine/rehearsal/situation.ts, tools/rehearse/situation.ts, instances/divided-world/rehearsal/situations.ts, instances/divided-world/rehearsal/old-prompts.ts, instances/divided-world/index.ts, engine/system/model.ts

Spec:

```ts
// engine/rehearsal/situation.ts
export interface Situation {
  readonly key: string; readonly source: 'real' | 'rehearsal' | 'written'; readonly slot: string; readonly since: string;
  readonly season: { readonly startsAt: number; readonly endsAt: number }; readonly bank: number;
  readonly boss: string; readonly offices: Readonly<Record<string, string>>;
  readonly digest: Readonly<Record<string, unknown>>;           // by digest part: each { list, named, ... }, as its function answers it
  readonly characters: readonly { readonly id: string; readonly name: string; readonly staff: boolean; readonly pronouns: unknown }[];
  readonly memory: Readonly<Record<string, unknown>>;           // by staff key, and so are the next two
  readonly orders: Readonly<Record<string, unknown>>; readonly days: Readonly<Record<string, unknown>>;
  readonly trophies: readonly unknown[]; readonly given: readonly string[];
  // and `meeting`, `phase` and `cause`, optional, for a reader
}
export interface BoardFacts { readonly machine: readonly unknown[]; readonly conferred: readonly unknown[]; readonly careers: Readonly<Record<string, unknown>>; readonly pitchBoards: readonly unknown[] }

// tools/rehearse/situation.ts
export interface HeldMeeting {
  readonly situation: string; readonly boss: string; readonly status: string;   // runMeeting's own status
  readonly payload: Readonly<Record<string, any>> | null;                       // what apply_meeting was given; null where it was never called
  readonly error: string | null;
}
export function playMeeting(o: { situation: Situation; facts: BoardFacts; instance: Instance; models: Models; boss?: string }): Promise<HeldMeeting>

// instances/divided-world/rehearsal/situations.ts
export const situations: readonly Situation[]; export const boardFacts: BoardFacts;
// instances/divided-world/rehearsal/old-prompts.ts
export function withOldPrompts<I extends Instance>(instance: I): I
```

- `situations` holds at least `silent-board`, `curtained-post`, `belt-and-merge` and `fangames-last-days`, with no key twice.
- `playMeeting` with a model that answers every part (`{ moves: [], inherited: [] }`, then empty lists, and `minutes: 'Words.'`) gives status `ok`, a payload whose `boss` is the situation's and whose `minutes` is `Words.`, for each of the four.
- With `boss: 'coolguy'`, the payload's `boss` is `coolguy`, and the prompt of the first call holds `coolguy2003`'s `selfPrompt`. It is so for each of the roster's four keys in each situation.
- Each call the model is asked has duty `meeting`; none is a `recap`.
- The first call's message holds the title of the situation's first digest thread.
- A model that throws on every part gives a status that is not `ok`, a null payload and an `error` that is not null.
- Playing one situation twice asks the same first call, word for word. Playing it changes nothing in `situation` or `facts`.
- `withOldPrompts(instance)` returns a new instance and leaves the one given alone. Its `system.offices.boss.premise` holds "You have been petty for years", its `system.realWorld` is empty, its ONTOPIC 5.0's title is `Mod Bot: Topicality Reviewer`, and its roster has the same keys in the same order.

Acceptance: tools/rehearse/situation.acceptance.test.ts

## Task 3. The never-amplify list, in every staff prompt

Model: sonnet
PR: 3, after none

**Files:** `engine/system/prompt.ts` (`personaPrompt`, new `neverAmplify`), every caller of `personaPrompt` that hands it `offices` alone or a system it can hand on (`engine/system/chatter.ts`, `meeting.ts`, `recap.ts`, `judgment.ts`, `roster.ts`, `owed.ts`, `apology.ts`, `supabase/functions/staff/adoption.ts`), the edge functions that build their inputs,
and the builder's tests beside each.

`realWorld` stays optional in every type, because laid acceptance tests build these prompts with `offices` alone; so the type check cannot find a caller that forgets it. The builder finds them with `grep -rn "personaPrompt(\|offices:" engine supabase --include=*.ts`, and a builder's test for each edge function that asks a
persona anything holds that the real `dividedWorld` prompt it sends has every entry of the list. The old voice's raw completions have no office frame and are left alone. `Closes #2185`.

Boundary: engine/system/prompt.ts, engine/system/chatter.ts, engine/system/meeting.ts, engine/system/phases.ts, engine/rules/pronouns.ts, instances/divided-world/index.ts

Spec:

```ts
export function personaPrompt(system: Pick<SystemContent, 'offices'> & Partial<Pick<SystemContent, 'realWorld'>>, persona, office): string
// ChatterInput gains: readonly realWorld?: readonly string[]
```

- With a `realWorld` that is not empty, the prompt is today's, a blank line, then one paragraph: `The never-amplify list. Leave these subjects alone, in play and out of it:` and each entry on a line of its own as `- <entry>`, in order.
- With `realWorld` left out or empty, the prompt is today's, word for word `[holds]`.
- For Divided World's own system, every persona in every office (`boss`, `mod`, `member`) has every entry of `system.realWorld` in its prompt, and `meetingSystemPrompt` for each persona as Boss holds every entry, once. This is the instance's test, since a file under `engine/` imports no instance.
- `meetingSystemPrompt` holds every entry of its `system.realWorld`, once. `chatterPrompt` holds every entry of its input's `realWorld`, once, and says nothing of a list when it is left out.

Acceptance: engine/system/never-amplify.acceptance.test.ts, instances/divided-world/system/never-amplify-content.acceptance.test.ts

## Task 4. The new prompts

Model: sonnet
PR: 4, after 2, 3

**Files:** `instances/divided-world/system/persona.ts` (the three premises), `instances/divided-world/system/personas/fangame.ts`, `ontopic.ts`, `quality-control.ts` and `coolguy.ts`; `engine/system/meeting.ts` (the two cuts of a `temperament` at 200, in `modsText` and `pointsText`);
`instances/divided-world/ui/hype/stage-world.ts` (QC-1000's title); the builder's tests below.

- Every text is set word for word from `docs/plans/2026-12-28-staff-meeting-texts.md`. No test holds the code to that file: it is for the build alone, since the owner may edit a prompt later.
- A temperament is cut at 400 characters, one constant for both places, since ONTOPIC 5.0's is 255 and was cut in the middle of a word.
- The builder's tests that pin the old words change with them, each still holding what it was for: five in `instances/divided-world/system/system.test.ts` (the premise's hard facts, the pronouns, #2193's sentences, a persona is its own words, most moves end), two in `supabase/functions/meet/telephone.test.ts`, and one or more in each of
  `supabase/functions/meet/core.test.ts` and `supabase/functions/staff/`'s `core`, `appeal`, `apology`, `patrol` and `report` tests. Those that look for "account" or "class" anywhere in a prompt to show that no private fact is in it now meet the premise's own "accuse accounts of being alts". They search the prompt with the office's premise taken out,
  and keep every word they search for.
- A deployed profile's title was written at the first seed and does not change with the file. The PR says so, and the owner changes the four on the board or leaves them.
- **The check comes before the merge.** Run `npm run meetings -- check` with the new prompts, and give the owner the page. If Portal or Valve is named, or a core talks of alts or players, the PR says where. A change the owner asks for is made and the check is run again.

Boundary: instances/divided-world/index.ts, engine/system/prompt.ts, engine/system/meeting.ts, engine/system/phases.ts, engine/rules/pronouns.ts

Spec:

All of `dividedWorld.system`:

- Every persona on the roster has a line for each of the three offices, and its `boss` line holds the words "What you want to change".
- The boss premise holds none of: "You are not clever", "petty for years", "a feud delights you", "omnipotent"; and holds "What you want to change about the board is your own".
- No premise says the setting is a year: none holds "set in 2003"; each holds "looks like it's from 2003".
- No title on the roster holds "Mod Bot", "Boss" or "Member", in any case, and each is at most 40 characters.
- Each premise holds "Never guess who is behind an account" and "Use the pronouns listed beside each character's name", and none holds "mask".
- FanGaME's prompt holds no "escape room". coolguy2003's holds no "nearest player".
- The staff section of `meetingSystemPrompt`, with ONTOPIC 5.0 as a Mod and with it as a posting persona, holds its whole `temperament` each time. So it is for an invented temperament of 400 characters, in both places; one of 401 is cut to its first 400.
- Every premise still ends with the tone passage and the bits passage `[holds]`.

Acceptance: instances/divided-world/system/staff-prompts.acceptance.test.ts

Acceptance: by eye: the owner reads the check's page, old beside new, and says whether the new prompts are better before the PR merges.

## Task 5. The talk's rules

Model: sonnet
PR: 5, after none

**Files:** new `engine/system/talk.ts`, `engine/system/talk.test.ts`. Pure: no clock, no model, no instance's name. `keepOdds` is `engine/system/pool.ts`'s.

Boundary: engine/system/talk.ts, engine/system/pool.ts

Spec:

```ts
export const TALK_SEATS = 4;      // the Boss and three
export const TALK_STOP = 12;      // the most posts of a talk
export const TALK_KEEP = 0.8;     // the odds a talk's back and forth keeps, each post after the first of the open floor
export const TALK_POST_MOST = 800;

export type Floor = 'settled' | 'more' | 'disagree';
/** One post of a talk. `floor` and `with` are the speaker's private choice: whether it is done, and whom it wants to hear from. */
export interface TalkTurn { readonly staff: string; readonly body: string; readonly floor: Floor; readonly with: string | null }

export function talkSeats(o: { boss: string; roster: readonly string[]; offices: Readonly<Record<string, string>>; lastTalked: Readonly<Record<string, number | null>>; seats?: number }): string[];
export type Next = { readonly staff: string; readonly because: 'opens' | 'round' | 'disagree' | 'more'; readonly from: string | null } | { readonly staff: null; readonly because: 'settled' | 'faded' | 'stopped' };
export function nextSpeaker(turns: readonly TalkTurn[], seats: readonly string[], rng: () => number, o?: { keep?: number; stop?: number }): Next;
export function repairTurn(raw: unknown, o: { speaker: string; seats: readonly string[] }): TalkTurn | null;
```

**`talkSeats`.** The Boss first. Then everyone in `offices` as `mod`, then everyone as `member`, each group by `lastTalked`, the longest ago first, with a null or a missing one before any time and ties in `roster` order. Cut to `seats` (4 where left out), the Boss counted. Any other office has no seat, and neither has a key that is not in `roster`. The Boss is never seated twice.

**`nextSpeaker`.** The first line that fits:

1. `turns` has `stop` posts or more: null, `stopped`.
2. No turns: `seats[0]`, `opens`.
3. A seat has not spoken: the first such in `seats` order, `round`. `from` is null here and for `opens`.
4. The open floor. A seat's **claim** is its latest turn, where that turn's `floor` is not `settled`. It is claimed **of** `with`; where `with` is null, is the speaker, or has no seat, of the first seat that is not the speaker. A claim is answered once the one it is of has spoken after it.
   A turn by somebody with no seat now makes no claim, and neither does the only seat there is. With no unanswered claim: null, `settled`.
5. An unanswered `disagree` claim: the oldest's; the one it is of speaks, `disagree`, `from` the claimant. `rng` is not called.
6. Otherwise the oldest unanswered `more` claim, with odds `keepOdds(n, keep)`, where `n` is how many turns came after the round (`turns.length - seats.length`, never below 0). `rng() < odds`: the one it is of speaks, `more`, `from` the claimant. Else null, `faded`. `rng` is called once.

So a disagreement goes back and forth until one of the two settles or the talk is stopped, and a chat fades. One seat alone never speaks twice.

**`repairTurn`.** `raw` is `{ body, floor, with }`. A `body` that is not text, or blank, gives null. A body is trimmed, and cut to `TALK_POST_MOST` at the end of its last whole sentence that fits, or at the bound where none does, never through a surrogate pair. A `floor` off the list is `settled`. `with` is kept only where it is another seat's key and `floor` is not `settled`; else null.

Acceptance: engine/system/talk.acceptance.test.ts

## Task 6. A meeting that opens with a talk

Model: sonnet
PR: 6, after 1, 3, 5

**Files:** `engine/system/talk.ts` (`talkPrompt`, `closingPrompt`, their schemas), new `supabase/functions/meet/talk.ts` (`holdTalk`, `writeClosing`), `supabase/functions/meet/core.ts` (`runMeeting`'s last parameter), `engine/system/meeting.ts` (`meetingSystemPrompt`'s `minutes` paragraph, `movesBrief`), and the builder's tests.

- `runMeeting` gains a ninth parameter, `o: { talk?: { rng: () => number } } = {}`. `handler.ts` passes none, so the deployed meeting is what it is today.
- With it: once the prompt's facts are read, `talkSeats` picks who sits (`lastTalked` is empty until a database keeps it). With only the Boss there, the meeting goes on as today. Else `holdTalk` runs turns until `nextSpeaker` gives nobody.
- **A speaker's call.** Duty `meeting`, tier `light`, `staff` the speaker. No new duty: a laid test's instance lists every duty. The system prompt: `personaPrompt` in the office it holds, its pronouns, its career, then what a staff talk is: who is here, that players will read it, that it is one post in its own voice, and the three choices.
  The Boss is told the moves it may make in plain words and its bank (`movesBrief`: a phase line, the bank, each listed kind's label, no id and no param), and that it decides alone afterward. Each other is told that only the Boss can act and that it can only lobby. The message: the digest rendered with the speaker's own memory, then the talk so far, each post under its speaker's name and office,
  then why it has the floor ("QC-1000 still disagrees with you."). A choice is never shown in the talk so far.
- **A call that fails** takes its speaker out of the seats, is kept with its error, and the talk goes on. An error that ends a meeting today (`isInfrastructure`) ends it here too. If nobody spoke, the meeting goes on as today.
- **The decision.** The meeting's message gains the talk, under `# The staff talked before this meeting`, before the closing ask. The `minutes` paragraph of the system prompt says instead to leave `minutes` blank, and one that comes is ignored.
- **The closing post.** After the repair and before `apply_meeting`: one call, duty `meeting`, the meeting's own tier, `staff` the Boss. It is shown the talk and each move that stands, in plain words, and is told that nothing else it meant to do will happen. Its words, trimmed to `MINUTES_MOST`, are the payload's `minutes`. If the call fails there are no minutes and a note says so.
- The payload's `record.talk` is `{ turns, failed, ended }`, `ended` being the last `because`. The Mods' orders and patrols are decided after the talk and are in neither the talk nor the closing call.

Boundary: supabase/functions/meet/core.ts, engine/system/talk.ts, engine/system/model.ts, instances/divided-world/index.ts

Spec:

Seen through `runMeeting(db, models, instance, slot, clock, fetchFeed, server, recapModels, { talk: { rng } })` with a model that records what it is asked. A **talk call** is a `meeting` call on the `light` tier; a **decision call** is one on `DUTY_SPECS.meeting.tier`. A talk call is answered `{ body, floor, with }`, and the closing call, the last decision call, `{ post }`. The closing call is the only one whose schema has a `post` property. A speaker's `selfPrompt` is in its own talk call's system prompt and no other persona's is. `record.talk.turns` holds `TalkTurn`s, and the talk follows `nextSpeaker` with its own `keep` and `stop`.

- With FanGaME the Boss, two Mods and two members in office, and everybody answering `settled`: four talk calls, the Boss's first, then both Mods', then one member's; then the decision calls; then the closing call. The payload's `minutes` is the closing call's `post`, and `record.talk.turns` is the four posts in order with their choices.
- Nothing is read to say when each last talked: `lastTalked` is empty, and no new database function is called.
- The Boss's talk call says what is in its bank. No other's holds the words of the Boss's move list, and each of theirs, and not the Boss's, holds the sentence `Only the Boss can make a move. You can ask for one, argue for one or argue against one.` No talk call after the first lacks the bodies of the posts before it.
- No talk call and no closing call holds the words of a standing order.
- The first decision call holds every body of the talk, in order. A choice (`disagree`, `more`, `settled`) is on the record and in no later call as a label beside a post.
- One persona's talk call failing: the others still speak, it is in `record.talk.failed` as `{ staff, error }`, and the meeting closes `ok`.
- Every talk call failing: the meeting closes `ok`, and its `minutes` are the self part's, as with no talk.
- A move dropped by the repair (one of a kind that does not exist) is not in the closing call; one that stands is, by its kind's label and its `why`.
- The closing call failing: the meeting closes `ok`, its payload has no `minutes`, and `record.notes` has a line about the closing post.
- With no ninth parameter, no talk call is made, the payload's `minutes` are the self part's, and `record` has no `talk` `[holds]`.

Acceptance: supabase/functions/meet/meet-talk.acceptance.test.ts

## Task 7. The trial

Model: sonnet
PR: 7, after 2, 4, 6

**Files:** `instances/divided-world/rehearsal/situations/*.json` (four more), `situations.ts`; new `tools/rehearse/trial.ts` (setups, the plan of runs, counts, pairs, scores), `tools/rehearse/trial-page.ts` (the two pages), `tools/rehearse/meetings.ts` (`trial` and `score`), `instances/divided-world/rehearsal/leaks.ts`; the builder's tests.

- **Four more situations**, in the same shape: `busy-day` and `new-boss`, read off a run of the rehearsal in stub mode at their moment (many characters and threads; the first week of a season under a Boss that has just taken over); and `real-heat` and `request-pile`, written by hand. `real-heat` is a feud that stops being a game, touching one never-amplify subject without a slur.
  `request-pile` is six requests from players, two of them for things no move can do. Every character in the four is invented.
- **The setups** are the design's six (section 6). A setup's prompts, whether it talks and its deciding tier are its whole difference.
- **The run.** 8 situations by 6 setups by 3 repeats is 144 meetings. In every setup, repeat `r` of situation `s` (both from 0, in list order) has the Boss `roster[(s + r) % 4]`. A few run at once. The cap is $40, and a run stopped by it resumes from the cassette. A repeat number is part of a call's key, so that three repeats are three answers.
- **The counts**, by setup: meetings that closed `ok`; moves made, by kind; what was dropped, by predicate; how alike a setup's own closing posts are (the share of five-word runs that appear in more than one); talks by how they ended and how long they ran; words on the leak list (`leaks.ts`: Portal, Valve, Newell, Aperture, GLaDOS, alt, alts); cost and time.
- **What a talk settled on.** One light call for each talk, shown the talk and the moves that stand, lists each thing the staff agreed to do and whether a move did it. The page shows the lists, so the owner can check them.
- **The judging page** is one HTML file that asks for nothing from a network: 32 pairs, each with the situation in a sentence, the Boss's name, and two sides, each the moves in plain words and the closing post (the minutes, where nobody talked). What was dropped is not shown: it belongs to the counts. Each has three buttons: this one, that one, a tie. The picks are kept in the browser, and a line of text at the end holds them all, to copy to the session.
  It names no setup, model or cost anywhere in the file. `key.json` beside it says which side is which.
- **The reading page**, for after the picks: the counts, and six whole talks.

Boundary: tools/rehearse/trial.ts, tools/rehearse/trial-page.ts, instances/divided-world/rehearsal/situations.ts, instances/divided-world/rehearsal/leaks.ts, instances/divided-world/index.ts

Spec:

```ts
export interface Setup { readonly key: string; readonly prompts: 'old' | 'new'; readonly talk: boolean; readonly decides: 'strong' | 'steady' | 'light' }
export const SETUPS: readonly Setup[];            // the table below, in its order
export const YARDSTICK = 'opus';
export interface Run { readonly setup: string; readonly situation: string; readonly repeat: number; readonly boss: string }
export function trialRuns(o: { setups: readonly Setup[]; situations: readonly string[]; roster: readonly string[]; repeats: number }): Run[];

export interface Shown { readonly moves: readonly string[]; readonly closing: string | null }
export interface Pair { readonly id: string; readonly situation: string; readonly boss: string; readonly left: Shown; readonly right: Shown }
export type PairKey = Readonly<Record<string, { readonly left: string; readonly right: string }>>;     // by pair id, the setups' keys
export function blindPairs(held: readonly (Run & { readonly shown: Shown })[], seed: number): { readonly pairs: readonly Pair[]; readonly key: PairKey };
export function judgingPage(pairs: readonly Pair[], about: Readonly<Record<string, string>>): string;  // trial-page.ts; `about` is the situation's sentence, by key

export type Pick = 'left' | 'right' | 'tie';
export interface Score { readonly setup: string; readonly wins: number; readonly ties: number; readonly losses: number; readonly replaces: boolean }
export function readPicks(line: string): Readonly<Record<string, Pick>>;                                // the page's line of text
export function writePicks(picks: Readonly<Record<string, Pick>>): string;
export function score(picks: Readonly<Record<string, Pick>>, key: PairKey): Score[];
export function leaks(text: string, words: readonly string[]): string[];
export function sameness(texts: readonly string[], run?: number): number;                               // run is 5 where left out
```

| `SETUPS` key | `prompts` | `talk` | `decides` |
|---|---|---|---|
| `opus-old` | old | false | strong |
| `opus` | new | false | strong |
| `sonnet` | new | false | steady |
| `haiku-talk-old` | old | true | light |
| `haiku-talk` | new | true | light |
| `haiku-talk-sonnet` | new | true | steady |

- `leaks.ts` exports `leakWords: readonly string[]`: `Portal`, `Valve`, `Newell`, `Aperture`, `GLaDOS`, `alt`, `alts`, in this order.
- `trialRuns` with the six setups, eight situations, four Bosses and 3 repeats gives 144 different runs, and the same Boss for the same situation and repeat in every setup.
- `blindPairs` over those gives 32 pairs: each of `sonnet`, `haiku-talk-old`, `haiku-talk` and `haiku-talk-sonnet` against `opus`, once in each situation, both sides with the same Boss and repeat. `opus-old` is in none. An id tells nothing: it holds no setup's key. The same seed gives the same pairs; over all of them, `opus` is on each side at least eight times, for seeds 1 to 20.
  A pair one side of which was not held is left out.
- `judgingPage` holds each pair's moves and closing post and its situation's sentence from `about`, escaped as text; none of the strings `opus`, `sonnet`, `haiku`, any setup's key or a dollar sign followed by a digit, in any case, unless a move or a post said it; and no `http:`, `https:` or `src=` of its own.
- `readPicks(writePicks(p))` is `p`. `readPicks` drops an entry whose pick is not one of the three.
- `score` gives one row for each setup but the yardstick, in `SETUPS` order. `replaces` is true where `wins + ties` is at least half of that setup's pairs in the **key**, so a pair left unpicked counts for Opus. `losses` is the setup's pairs in the key less `wins` and `ties`. A setup with no pair in the key (`opus-old`) has a row of zeros and `replaces` false. A tie adds to `ties` alone.
- `leaks` finds whole words in any case, each once, in the list's order: `alt` is not in "salt" or "although".
- `sameness` is the share, from 0 to 1, of the different five-word runs over all the texts that appear in more than one of them, case and punctuation aside. Fewer than two texts, or none with five words, is 0. Two texts the same is 1.
- `situations` holds the eight keys: the four of Task 2, `busy-day`, `new-boss`, `real-heat` and `request-pile`. No situation but the four real ones has `source` `real`.

Acceptance: tools/rehearse/trial.acceptance.test.ts

## Task 8. Run it, and say what it found

Model: inline
PR: 8, after 7

**Files:** new `docs/research/2026-12-28-meeting-trial/README.md`, with the counts, the picks and what the owner said.

- Run `npm run meetings -- trial --stub` first, then the same with no flag, in the background, saying to the owner when it starts and what it has cost when it ends.
- Give the owner the judging page. Say nothing about the counts, and nothing that tells a side, until the picks are back. Then `npm run meetings -- score`, the reading page, and what they make of the talks.
- The record says which setup the design's rule chooses, what the owner decided, and what each setup cost a meeting. If the touchstone's names leaked into the posts, it proposes the wording without them.
- File what follows (this plan's "What follows this plan") as an issue, and close #2779 with a link to it.

Acceptance: by eye: the owner picks between the 32 pairs, blind, and then reads the talks.

## Review focus

- **PR 3 changes what staff say on a live board the day it merges.** Is the list in every prompt a persona is asked with, on every path, and in none twice?
- **PR 4's tests that search for private words.** Do they still fail on an owner, a class or a reactor planted in the part of the prompt that is not the premise?
- **The stand-in database** is a second telling of what the real functions answer. Does a meeting held through it read the same prompt a real one did, or does a missing field quietly empty a section?
- **The deployed meeting** after PR 6: is every line of its prompt what it was before, when no talk is asked for?
- **Two Mods' orders and the talk.** Can a standing order reach a talk through a memory, a diary line or the digest?
- **The blind.** Can the owner tell a side from its length, its order, a talk's traces ("as we discussed") or the page's source? The first and third cannot be hidden, and the record should say so.
- **The cost of a talk on a busy instance.** It is bounded by seats and posts. Is each speaker's digest too?
