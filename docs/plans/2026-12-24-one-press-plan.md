Record, written 2026-12-24.

# One press happens once (plan)

Carries out `docs/plans/2026-12-24-one-press-design.md`. Five PRs from `main`. The acceptance pack is `docs/plans/2026-12-24-one-press-acceptance/`;
each PR's build lays its own tasks' tests as its first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-24-one-press-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. After the task run `npm run typecheck` and `npm run build` once,
with the tails in the PR. No deployed database, bucket or connector is touched. The migration is 0570; if main has passed it, renumber.

**Flags.** None. PR 1 changes nothing for a request with no id, and no page sends one yet. PR 2 makes fewer answers go missing, and the forms do with the
rest what they do today. PRs 3 to 5 each move one group of forms from looking to asking, each with its ways out. PR 3 follows #2590.

**The release.** A page that sends an id to an `act` function that ignores it could write twice. A release deploys the functions before the pages, so one
release may carry both. Rolling the functions back below PR 1 while the pages stay is not safe; PR 2's description says so.

**Words used here.** A *press* is one write the player asked for. A *copy* is that press sent again with its id. A press is *unanswered* when the page has
stopped waiting. To *settle* it is to learn its answer or close it.

## Task 1. The database runs a press once

Model: sonnet
PR: 1

**Files:** `supabase/migrations/0570_requests.sql` (new); `tools/instance-files.mjs` (the table is left out, with the reason, wherever the export lists what it
leaves out, and an export must not carry it); the builder's own tests, which include the race, the job's heartbeat (as 0484's job records its own) and the
privileges of the helpers. `run_call` reads the function's argument names and types from `pg_proc` and calls it by name with `jsonb_to_record`, as PostgREST
does. It runs as its caller, so it reaches nothing the caller cannot call already. A helper that writes `requests` for a player reads the account from the
session and never takes it as an argument, since the player may call it alone.

Boundary: supabase/migrations/0570_requests.sql

Spec:

- Table `requests (account uuid, request uuid, digest text, answer jsonb, at timestamptz)`, primary key `(account, request)`, row security on, no privilege for
  `anon` or `authenticated`. More columns may be added.
- `act_once(request uuid, digest text, call text, args jsonb) returns jsonb`: as the signed-in player. `act_once_for(who uuid, request uuid, digest text, call
  text, args jsonb) returns jsonb`: for the service, for that account. Both run the public function `call` with the named arguments `args`, and answer
  `{"answer": <what it returned>, "again": false}`.
- The same account, request and digest again: nothing runs, and the answer is `{"answer": <the first's>, "again": true}`.
- The same account and request with another digest: refused with the words `that request was for something else; press again`, hint `kayfabb.refusal`; nothing runs.
- A call that raises: its own message, code and hint reach the caller, and the request is as if never sent, so the same id may run later.
- `settle_request(request uuid) returns jsonb`: as the signed-in player. A press that landed: `{"did": "landed", "answer": <its answer>}`. Any other id:
  `{"did": "nothing"}`, and the id is closed: from then `act_once` and `act_once_for` with it are refused with `that was called off; press again`, hint
  `kayfabb.refusal`, and nothing runs. Settling again gives the same answer.
- `request_answer(request uuid, digest text) returns jsonb`: as the signed-in player. `{"answer": …}` where that press landed, null otherwise; it writes nothing.
  Another digest, or a closed id, is refused in the words above.
- An id is its account's: another account's press with the same id runs as its own, and settling it says `nothing` whether or not the first account's landed.
- Signed out, each of the player's functions is refused (28000 or no privilege), and `authenticated` may not call `act_once_for` or `purge_requests`.
- `act_once` runs `call` with the player's own privileges: a function `authenticated` may not execute (`buy_card`) is refused through it as it is without it (42501), and nothing runs.
- (Settled by the design session on 2026-12-24, #2619.) `act_once` and `act_once_for` refuse a `call` that is not volatile, before it runs, and keep nothing: every action's write is volatile, and a read has
  no use for a claim (`supabase/migrations/0605_requests_writes.sql`). They refuse every function of the claim itself the same way, so no kept answer is kept again under another id.
- `purge_requests() returns integer`: for the service. Deletes the rows older than seven days and answers how many. The job `kayfabb-requests` runs it daily.

Acceptance: supabase/tests/0570-requests.acceptance.sql

## Task 2. The act function takes the id

Model: sonnet
PR: 1

**Files:** `engine/rules/actions.ts` (`ONCE`, the `settle` action), `supabase/functions/act/core.ts` (`runAction`, `handleAction`, `SAFE_TO_REPEAT`).
`act_once` and `act_once_for` join `SAFE_TO_REPEAT`: a repeat inside the function finds the claim. Broadcasts, hints and the text kick go by the inner function's
name and answer, as now.
Where `request_answer` itself fails with no refusal, the write does not go ahead: the answer is the 503 of a lost answer, and never says `sent: false`, since an
earlier copy may have landed. The text kick may run for an answer that had landed: it only wakes work that waits. A closed id is refused as called off, whatever its digest.

Boundary: engine/rules/actions.ts, supabase/functions/act/core.ts

Spec:

- `ONCE: ReadonlySet<string>` in `engine/rules/actions.ts` is every action name except `saveEffect`, `openAccount`, `createInvite`, `reissueInvite` and `settle`.
- A request may carry `request` (a UUID) and `again` (`true`). For an action in `ONCE`, a `request` that is not a UUID is refused on the field `request`, and nothing is called.
- No `request` (or `null`), or an action outside `ONCE` whatever its `request` and `again` say: exactly the calls and the answer of today.
- With `request`, an action in `ONCE` is written by one call: as the player `act_once {request, digest, call, args}`, or, for one written as the service,
  `act_once_for {who, request, digest, call, args}`, where `call` and `args` are the function and arguments of today. The status, the body (the inner `answer`) and
  the broadcasts are those of today, also where the database says `again: true`: then this function's own repeat found the claim, and nothing has been broadcast yet.
- `digest` is a non-empty string: the same for two requests that differ only in `again`, in `request` or in the order of their keys, and different where any other value differs.
- With `again: true`, the first call of all is `request_answer {request, digest}` as the player. If it answers, that `answer` is the body with status 200, there are no
  broadcasts, and nothing else is called. If it is null, the action goes on as above.
- With `again: true`, where the action is then refused, by the rules or by the database, `settle_request {request}` is called as the player before anything is answered. If it says `landed`, its `answer` is the
  body with status 200, with no broadcasts and nothing else called. If it says `nothing`, the refusal is answered as today. Without `again`, a refusal calls no `settle_request`.
- A refusal by `request_answer` itself, a request with no session, and a failure that is no refusal (a 5xx) are answered as today, and call no `settle_request`.
- `{ action: 'settle', request }` calls `settle_request {request}` as the player and answers its body with status 200, with no broadcasts.
- A write whose answer is lost is still the 503 of today.
- (Settled by the design session on 2026-12-24, #2618.) Where `act_once` or `act_once_for` gets an answer after an earlier try of the same call that may have run (a 502, a 504, a timeout,
  a failed fetch): a 5xx or a refused session (401) is the 503 of a lost answer, with no `sent`. A refusal meant for a player goes as a refusal of a press marked `again`: `settle_request` closes
  the id first, `landed` answers the kept answer with status 200 and no broadcasts, `nothing` answers the refusal, and a settling that fails is the 503 of a lost answer. With no such try before it, nothing changes.
- (Settled by the design session on 2026-12-24, #2621.) After such a try, a refusal for no account (28000) and a database error that is neither a 5xx nor a refusal (a 409) are the 503 of a lost answer too.
  Where settling after such a try says `landed`, with or without `again`, `request_answer` is asked with this press's own digest before anything is answered: its answer is the 200, its refusal is
  the answer, and anything else is the 503 of a lost answer. The `settle` action takes no digest. A press sent again with no such try is answered from the settling alone, since its opening look asked by digest;
  what that leaves is one id that another press with other words takes between that look and the settling, which needs one id used by two presses at the same moment, and no page does that.

Acceptance: engine/rules/once-actions.acceptance.test.ts, supabase/functions/act/once.acceptance.test.ts

## Task 3. The page sends it again, quietly

Model: sonnet
PR: 2

**Files:** `engine/ui/data/api.ts` (`Unanswered`, `Settled`, `settle`, `Refusal.unanswered`), `web/src/data/supabase.ts` (`edge`, `act`), `engine/ui/data/fake.ts`
(`lossy`, which now covers every action of `ONCE`, and `settle`). The adapter's time comes through its options so that a test can move it.

Boundary: engine/ui/data/api.ts, engine/ui/data/fake.ts, web/src/data/supabase.ts, engine/rules/test-instance.ts

Spec:

```ts
/** A press whose answer never came, and the id that asks after it. `at` is `Date.now()` at the press. */
export interface Unanswered { readonly request: string; readonly action: string; readonly at: number }
/** What came of it. `value` is what the action itself answers with. */
export type Settled = { readonly did: 'landed'; readonly value: unknown } | { readonly did: 'nothing' };
/** On Refusal, beside `uncertain`, for an action of ONCE. */
readonly unanswered?: Unanswered;
/** On KayfaApi. An answer that is lost again is an `uncertain` refusal. */
settle(press: Unanswered): Promise<Answer<Settled>>;
/** On SupabaseApiOptions. Waits; the browser's timer by default. */
readonly wait?: (ms: number) => Promise<void>;
```

- Each press of an action in `ONCE` posts a `request`, a UUID of its own. Two presses never share one.
- A press with no answer, or a 5xx, is posted again with the same body and `again: true`, after waits of 1,000, 2,000, 3,000 and 4,000 ms. The first answer below 500 ends it and is the
  press's answer. After the fifth try with none it is `{ ok: false, uncertain: true, unanswered: { request, action, at } }`, its `error` as today; where the last answer was a 5xx that says
  `sent: false`, it is `notSent` as today only if every try said so.
- A press made offline is not sent, as today, and nothing waits.
- An action outside `ONCE` carries no `request` and is posted once, as today.
- (Settled by the design session on 2026-12-24.) A press is not sent again once a newer press about the same thing was made on the page. Only the copies stop: a try already out is still
  waited for, and its answer, if it comes, is the press's. With none it ends as after the fifth try. What counts as the same thing is one table keyed by action, and an action of `ONCE` with
  no entry fails a test. A copy already on its way can still land after the newer press; PRs 3 to 5 settle the older press before a new one is made.
- (Settled by the design session on 2026-12-24.) A 401 on a copy, after a try that may have landed, is a try with no answer. A 401 on the first try is the press's answer, as today.
- (Settled by the design session on 2026-12-24.) A copy is posted only as the account that pressed. Signed out, or in another account, the page posts nothing, and that try has no answer.
- (Settled by the design session on 2026-12-24, #2630.) After a try that may have landed, an answer to a copy that is neither a success nor a refusal in the `act` function's own words (`{ error }`) is a
  try with no answer. A first try's 404, 408 or 429 is the press's answer, as today.
- (Settled by the design session on 2026-12-24, #2631.) A ballot stops only an older ballot of the same character in that poll. Closing the poll stops them all.
- (Settled by the design session on 2026-12-24.) No copy is posted once 30 seconds have passed since the press; it then ends as after the fifth try. A try already out is still waited for.
- `settle` posts `{ action: 'settle', request }` and answers `landed` with the value the action itself would have answered with, or `nothing`.
- (Settled by the design session on 2026-12-24, #2633.) `settle` is `uncertain` for anything that is neither its own answer nor a refusal in the `act` function's own words (`{ error }`), and for a 401.
- The fake: `seed.loseNextAnswer(went)` loses the next press's whole ten seconds, for any action of `ONCE`, and its refusal carries `unanswered`. `settle` then says `landed` with the value where
  `went` was true, and `nothing` where it was not. A `settle` while the fake is offline is refused as not sent.

Acceptance: web/src/data/once-press.acceptance.test.ts, engine/ui/data/once-fake.acceptance.test.ts

## Task 4. A card's form asks and does not look

Model: sonnet
PR: 3

**Files:** `engine/ui/data/unanswered.ts` (new: what the page keeps, and when it asks), `engine/ui/cards/PlayForm.tsx` (`look` goes), `engine/ui/cards/play.tsx`, `engine/ui/cards/left-form.ts`
(`unheard` becomes the presses to settle; one kept by #2590's build has ids nothing knows, which settle as `nothing`, so it keeps #2590's words instead), `engine/ui/cards/left-words.ts`,
`engine/ui/alerts/Toasts.tsx`, and `instances/divided-world/ui/present-for-you/Effect.tsx` (its open). The asks are made on the browser's `online` event, when the page is seen again, and when the player's data
loads; one at a time, each at most once in five seconds.

Boundary: engine/ui/frame/Frame.tsx, engine/ui/thread/Thread.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

- A play, a Use or a Set with no answer, its form open: the form stays, with everything in it, and says `No answer came back for your <card>.` `What you filled in is kept.` `Playing it again is safe: it won't go
  through twice.` The middle sentence only where something was filled in. The play is not on the post unless a read brings it.
- Pressing Play again, nothing changed: if the first had landed, the form closes as for a play that landed, and the player holds one card fewer in all. If it had not, one play is made. Never two.
- Pressing Play again after a change, where the first had landed: nothing is played, the form stays with the new words and says `That play landed, so playing this makes a second one.` The next press plays it.
- Pressing Play again after a change, where the first had not landed: the changed play is made, once. The button keeps its usual label throughout.
- The form left before the ten seconds ended: a notice, `No answer came back for your <card>`, with the other sentences under it.
- The `online` event, with a play unanswered: the page settles it with no press. Landed: the notice is `Your <card> went through.` and the words kept with it are gone. Not: `Your <card> didn't go through.` `What you
  filled in is kept.`, and the form opened again holds them. Either notice takes the place of the unanswered one.
- Settling never plays a card.
- Another account signed in on the device is told nothing of it.
- (Settled by the design session on 2026-12-25.) A press is kept as unanswered from the moment it is made, with its words, and dropped when its answer comes, so a page closed meanwhile loses neither.
  `KayfaApi.onPress(listener)` hands over each press's id and action as it is made. After a reload the account's page settles it as on any load.
- (Settled by the design session on 2026-12-25.) A press still being sent from a form that was left is not settled when another form of that card on that target is played. The newer play stops its copies (Task 3), so it
  ends unanswered and is settled in its own time.
- (Settled by the design session on 2026-12-25.) A form opened again on an unanswered press says `What you filled in last time is back.` `Playing it again is safe: it won't go through twice.`, or, with nothing filled in,
  `No answer came back for your <card>.` and the same last sentence. Words kept by #2590's build keep its `Look on … first`.
- (Settled by the design session on 2026-12-25.) A form refused while open, or left open with no answer, keeps its words when it is closed. Playing them clears them, and so does Clear.
- (Settled by the design session on 2026-12-25.) Present For You's open asks once, at once, when it has no answer. Landed: it opens as usual. Not landed: today's words for a box still shut. No answer to the asking:
  today's words for a box that could not be checked, and Open settles the first open before it makes another.

Acceptance: engine/ui/cards/once-play.acceptance.test.tsx

## Task 5. A reply, an edit and a spun thread

Model: sonnet
PR: 4

**Files:** `engine/ui/composer/Composer.tsx`, `engine/ui/composer/EditPost.tsx`, `engine/ui/spin/SpinForm.tsx`, the form that starts a thread, and `engine/ui/data/unanswered.ts`. Each `look` goes.

Boundary: engine/ui/loaded.tsx, engine/ui/thread/Thread.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

- A reply with no answer: the box keeps it and says `No answer came back. Your reply is kept. Sending it again is safe: it won't post twice.` The button says `Send`.
- Send again, nothing changed: one reply in the thread, whether or not the first had landed, and the box is empty.
- Send again after a change, where the first had landed: the first is in the thread, nothing is sent, and the box keeps the new words and says `That reply was posted, so sending this makes a second one.` The next Send posts them.
- Send again after a change, where the first had not landed: the changed reply is posted, once.
- The `online` event: a reply that had landed leaves the box and is in the thread. One that had not stays in the box, and the line says `Your reply didn't go through. It is kept.`
- An edit and a spun thread go the same way, with `Your edit` and `Your thread` for `Your reply`. An edit's button says `Save`, its last sentence is `Saving it again is safe: it won't save twice.`, and its line after a change is `That edit was saved, so
  saving this makes a second one.` A spun thread's button is as today, its last sentence is `Spinning it again is safe: it won't make two threads.`, and its line after a change is `That thread was posted, so spinning this makes a second one.`
- A thread started from a board goes as a spun thread does, with `Starting it again` and `starting this`. Its button stays `Start thread`.
- (Settled by the design session on 2026-12-25.) An edit's, a spun thread's and a started thread's words are kept on the device from their first press on, until they land or the player throws them away. Words never pressed
  are kept no longer than before.
- (Settled by the design session on 2026-12-25.) Cancel or Esc in an edit or a spin form with a press out or unanswered closes the form and keeps the words and the press; the form opened again shows them with the same sentences.
  With none, a refusal included, it throws the words away as before.
- (Settled by the design session on 2026-12-25.) A press that did not go through, its form not on the screen, is told in one notice in the plan's words (`Your reply didn't go through. It is kept.`), which leads to where the words are.
  One that landed, or is still unanswered, gets none, and so does one whose form is open.
- (Settled by the design session on 2026-12-25.) Found landed by the page's own asking, the form open and nothing changed: a spun or started thread takes the player to it, and an edit's form closes. With the form left or the words changed, nobody is moved.
- (Settled by the design session on 2026-12-25.) Words typed while a press is out are kept when it lands. An edit, a spun thread and a started thread keep their form open and say their line after a change; a reply keeps them in the box and says nothing.
- (Settled by the design session on 2026-12-25.) An apology says `No answer came back. Your apology is kept. Sending it again is safe: it won't post twice.` and `Your apology didn't go through. It is kept.` After a change, where the first landed:
  `That apology was posted. What you filled in is kept.`, with the button off, since a move takes no second apology while one waits.
- (Approved by the owner on 2026-12-26, with the apology's three above.) The start form with another character in the HUD says `now posting as Zed. This was started as Pipewrench. Press the button to confirm, then start, or switch back in the HUD.`,
  or `This was started as another character.` where the player no longer has the first, and its button says `Confirm posting as Zed`. A press with no answer whose box was emptied says `No answer came back.` alone.
  The notice's link says `Go to the post`, `Go to the thread`, `Open My log`, or `Go to` and the page's name.

Acceptance: engine/ui/composer/once-reply.acceptance.test.tsx

## Task 6. Buying and trading

Model: sonnet
PR: 5, after 3

**Files:** `engine/ui/player.tsx`, `engine/ui/vending/Vending.tsx`, `engine/ui/trading/PostOffer.tsx`, `TakeOffer.tsx`, `TradingPost.tsx`, a drive's gift, and the other presses of `ONCE` whose screen says to look today.

Boundary: engine/ui/loaded.tsx, engine/ui/vending/Vending.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

- A purchase with no answer says `No answer came back. Trying again is safe: it won't go through twice.`
- The same slot pressed again: if the first had landed, the wallet is charged once, the player holds one more card, and the screen shows the purchase as made. If it had not, it is bought now, once.
- Another slot pressed: the first is settled first, and the second is its own purchase.
- An offer posted, taken or withdrawn says the same words and goes the same way. The dialog stays open with what was chosen, and a take that had landed is shown as taken when it is pressed again.
- (Settled by the design session on 2026-12-25.) The other presses this PR covers are a drive's gift, a card played by drawing (Graffiti, #2646), a drawing on a wall already there, a card taken back and an admin's reversal of a card. Creating a character, a Turn announced, made or withdrawn, an unmasking, giving a character up, reclaiming one, a letter to The System, a ballot and a poll closed go to a new task and PR 6. Reactions wait on #2629.
- (Settled by the design session on 2026-12-25, the words provisional until the owner has seen them.) A press that says something else than one that had landed sends nothing until it is pressed again, and says so: `That offer was posted, so posting this makes a second one.`, `That drawing was posted, so posting this makes a second one.`, and for a drive's gift of another amount `That gift went through, so giving this makes a second one.` A first drawing plays the card, so it says the card form's `That play landed, so playing this makes a second one.`
- (Settled by the design session on 2026-12-25, the words provisional.) What the page finds by asking on its own is said as `Your purchase went through.` or `Your purchase didn't go through.`, and the same of `Your offer`, `Your trade` (a take), `Your withdrawal` and `Your gift`. Another slot pressed after a purchase with no answer says first what came of the earlier one in those words, then its own.

Acceptance: engine/ui/vending/once-buy.acceptance.test.tsx

## Review focus

- A lost answer while the first copy is still running in the database: the copy marked `again` must wait for it, in the look, the write and the settle alike.
- Whether any answer kept in `requests` holds something the database otherwise keeps nowhere (an invite's code was one).
- A `requests` row for a press that names another player's post: what its timing or its presence says, and to whom.
- `run_call` as the service: it may be handed only names the `act` function decided on.
- A press whose account signs out, or changes, between the press and its settling.
- The keepalive press as a page closes: it is sent once, and must be kept as unanswered before the page goes.
- Two tabs of one account settling the same press.
- The cost of a week of rows at a busy instance, and the daily delete's locks.
