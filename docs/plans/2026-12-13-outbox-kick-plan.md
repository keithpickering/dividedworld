Record, written 2026-12-13.

# Live messages leave the outbox when they are made: plan

Carries out `docs/plans/2026-12-13-outbox-kick-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-outbox-kick-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-outbox-kick-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the code it changes (`node tools/test-sql.mjs <file>`, `node --experimental-strip-types --test <file>`,
`npx vitest run <file>`). After the last task, run `npm run typecheck` and `npm run build` once, with the tail in the
PR, and run `npm run mutate` before the PR is marked ready. The SQL suite runs against Postgres on localhost. No
deployed database, bucket or connector is touched, and applying the migration to an instance is the owner's go-ahead.

**Release order.** One migration and no setting changes shape, so this is one release: the migration lands first, then
the functions. Between the two, kicks reach an `outbox` function that is not deployed yet and are lost, while the old
`act` function still drains after each write. Once the functions deploy, the kicks and the minute job take over.

**The layers.** Every task is engine. No instance content changes, and no instance is named.

**Numbers.** The migration is `0489_outbox_kick.sql`, above main's newest (`0488_caption_levels.sql`). If main moves
first, renumber it and its SQL test above the new newest (`tools/check-migration-order.mjs`).

## Task 1. The kick, the claim's age and the minute job, in SQL

Model: sonnet

**Files:**
- `supabase/migrations/0489_outbox_kick.sql`. Its header says what it does and why (the design, sections 1, 3 and 5),
  and lists the latest definitions it copies: `broadcast_later` (0007) and `due_broadcasts` (0061).
  - `kick_outbox()`: security definer, `search_path = public, pg_temp`. One `net.http_post` to
    `<kayfabb_functions_url>/functions/v1/outbox`, with headers `Content-Type: application/json` and `apikey:
    <kayfabb_jobs_key>`, body `{}`, and `timeout_milliseconds := 75000`. It is read from `vault.decrypted_secrets` as
    the jobs read it (0071, 0450), and sends nothing when either secret is missing. Whatever it throws is caught and
    raised as a `warning`, so a kick never fails the write it rides on. Execute is revoked from public, anon,
    authenticated and service_role.
  - `broadcast_later(topic, event, payload)`, rewritten in plpgsql with the same signature: the insert as before, then,
    when `current_setting('kayfabb.outbox_kicked', true)` is not `'on'`, it sets it with
    `set_config('kayfabb.outbox_kicked', 'on', true)` and calls `kick_outbox()`.
  - `due_broadcasts(most)`, 0061's claim with one more key on each element: `queued_ms`, the whole milliseconds from
    the row's `made_at` to `clock_timestamp()` at the claim, never below 0.
  - `schedule_outbox()`, as the other schedule functions in 0450: `cron.schedule('kayfabb-outbox', '* * * * *', ...)`,
    then `note_job_scheduled('kayfabb-outbox')`. Its command does two things. It posts to the `outbox` function as
    `kick_outbox` does, but only `where exists` a row with `dead_at is null and (claimed_until is null or claimed_until
    < now())`. Then it runs `select public.record_job_run('kayfabb-outbox')` only where no such row exists. The
    migration calls `schedule_outbox()` once, as 0117 schedules the search rebuild.
- `supabase/tests/0489-outbox-kick.sql`: the builder's own tests.
- `supabase/tests/0063-alerts.sql`, `0066-account-channel.sql` and any other SQL test that counts rows in
  `net.http_request_queue`, brought to the kick.

Boundary: supabase/migrations/0489_outbox_kick.sql

Spec: under the harness (`supabase/tests/setup/auth-shim.sql`: `net.http_post` inserts into
`net.http_request_queue`; `vault.decrypted_secrets` is a plain table; `cron.schedule` writes `cron.job`).
"The secrets" means rows `kayfabb_functions_url = 'https://fn.test'` and `kayfabb_jobs_key = 'jobs-key'` in
`vault.decrypted_secrets`. "A new transaction" is stood for by `set_config('kayfabb.outbox_kicked', '', true)`, since a
test file runs as one transaction.

| Given | When | Then |
|---|---|---|
| the secrets | `broadcast_later` three times in one transaction | `broadcasts_due` gains three rows; `net.http_request_queue` gains exactly one row: url `https://fn.test/functions/v1/outbox`, headers holding `apikey = jobs-key` and `Content-Type = application/json`, body `{}` |
| the secrets, one kick made | a new transaction, then `broadcast_later` once | one more request row (two in all) |
| no `kayfabb_jobs_key` (or no `kayfabb_functions_url`) | `broadcast_later` | the outbox row is written; no request row; no error |
| the secrets, `net.http_post` replaced by a function that raises | `broadcast_later` | the outbox row is written and the call returns without error |
| a write that reaches `broadcast_later` through `write_alert` | it commits | exactly one kick, however many alerts it wrote |
| a live, unclaimed row whose `made_at` is 5 minutes ago | `due_broadcasts(10)` | its element has `queued_ms` a number of at least 300000 and less than 360000; every element has `queued_ms` ≥ 0 |
| after the migration | read `cron.job` | a job `kayfabb-outbox` with schedule `* * * * *` |
| the secrets and a live, unclaimed row | run the `kayfabb-outbox` command | one request row to `/functions/v1/outbox`; no `job_runs` row for `kayfabb-outbox` is written or moved by it |
| the secrets and no live row, or only rows claimed into the future, or only dead rows | run the `kayfabb-outbox` command | no request row; `job_runs.last_ok_at` for `kayfabb-outbox` is set |
| no secrets and a live, unclaimed row | run the command | no request row and no record |

`kick_outbox` cannot be executed by anon, authenticated or service_role. `broadcast_later`'s grants are unchanged.

Acceptance: `supabase/tests/0490-outbox-kick.acceptance.sql`

## Task 2. The `outbox` function, and the wait in the payload

Model: sonnet

**Files:**
- `supabase/functions/outbox/handler.ts`: `handle = asJob('kayfabb-outbox', async (request, deps) => ...)`. Refuses a
  call without the jobs key with `notTheService(env.jobs, 'the outbox is drained by the service')`. Otherwise runs
  `sendWaiting(deps.db(env), deps.broadcaster({ url: env.url, key: env.secret, fetch: deps.fetch }).deliver)` and
  answers `json(200, { ok: true })`. What the drain throws is logged and answered 500
  `{ error: 'the outbox drain failed; what waits stays for the next' }`.
- `supabase/functions/outbox/index.ts`: one line, as `settle/index.ts`.
- `supabase/config.toml`: `[functions.outbox]` with `verify_jwt = false`, kept in the order the file uses.
- `supabase/functions/_shared/outbox.ts`: `Waiting` gains `queued_ms?: number`. Every message delivered, in a batch or
  alone, has a payload of `{ ...payload, queuedMs: queued_ms }` where the payload is a JSON object (not an array, not
  null) and `queued_ms` is a finite number, and is unchanged otherwise. The header's "Two kinds of run drain it" is
  rewritten: the `outbox` function, kicked by each commit that queued something and by the minute job.
- `engine/rules/jobs.ts`: `kayfabb-outbox` joins `JOBS` in name order (after `kayfabb-meet`), with `fn: 'outbox'`,
  `about: 'Sends the live updates waiting in the outbox'` and `defaultGraceMinutes: 10`. The comment "The eleven jobs"
  becomes twelve. `engine/rules/jobs.test.ts` and the fake's schedules (`engine/ui/data/fake.ts`, the job schedules
  map) are brought along.
- The builder's tests: `supabase/functions/outbox/handler.test.ts`, `supabase/functions/_shared/outbox.test.ts`.
- `tools/check-edge-functions.mjs` needs nothing new: the job's URL names a function that has its table. Run it.

Boundary: supabase/functions/outbox/handler.ts, supabase/functions/_shared/outbox.ts, supabase/functions/_shared/handler-test-kit.ts, engine/rules/jobs.ts

Spec:
- `handle(request, deps)`, with `fakeDeps` and `post` from `handler-test-kit.ts`:
  - a POST without the jobs key (no `apikey`, or a wrong one) answers 401 and makes no `due_broadcasts` call;
  - a POST with the jobs key, with `due_broadcasts` answering `[]`, answers 200 and records `kayfabb-outbox` once
    through `record_job_run`;
  - with `due_broadcasts` answering rows on its first call and `[]` after, the broadcaster's `deliver` is given those
    rows and `broadcasts_sent` is called with their ids;
  - when `due_broadcasts` throws, it answers 500 and records nothing.
- `sendWaiting(db, deliver)`: a claimed row `{ id, topic, event, payload: { a: 1 }, queued_ms: 1234 }` is delivered as
  `{ topic, event, payload: { a: 1, queuedMs: 1234 } }`. A row whose payload is an array, a string or null, or whose
  `queued_ms` is missing or not a finite number, is delivered with its payload unchanged. The same holds on the
  one-at-a-time pass (a batch that fails `refused`).
- `JOBS` holds twelve jobs in name order. The one named `kayfabb-outbox` has `fn: 'outbox'`.

Acceptance: `supabase/functions/outbox/handler.acceptance.test.ts`, `supabase/functions/_shared/outbox.acceptance.test.ts`, `engine/rules/jobs.acceptance.test.ts`

## Task 3. The act function and the settlement stop draining

Model: sonnet

**Files:**
- `supabase/functions/act/core.ts`: `handleAction` loses its `drain` option. The after-work sends `out.broadcasts` as
  before, then checks for a hint (`fireHints`) with no drain before or after it, then the card-text kick. `coalesced`
  and its comment go, since nothing else uses them (check with a search). The header comments that say the act
  function drains after every write (`afterTheAnswer`'s, `handleAction`'s, `fireHints`'s "still needs its drain") are
  rewritten: what a write queues is sent by the `outbox` function its commit kicked.
- `supabase/functions/act/index.ts`: no `sendWaiting` import, no `drainOutbox`, and the comment about the drain is
  rewritten.
- `supabase/functions/settle/core.ts`: `RunOptions.deliver` and `sendOutbox` go, and so does `sendWaiting`'s import.
  `settle/handler.ts` stops passing `deliver`.
- The builder's tests: `supabase/functions/act/core.test.ts`, `settle/core.test.ts`, `settle/handler.test.ts`, brought
  along. `tools/rehearse/` and `supabase/tests/e2e/` are searched for a caller that relied on act's or settle's drain
  (`supabase/tests/e2e/0001-settlement.ts` and `0020-you-were-saying.ts` read `due_broadcasts`). Each is brought to
  the `outbox` function, or reads the outbox rows itself, as fits what it tests.

Boundary: supabase/functions/act/core.ts, supabase/functions/settle/core.ts, supabase/functions/_shared/instance.ts

Spec:
- `handleAction({ dbs, instance, body, send, after })` (no `drain`), for a request that names an account: the work
  handed to `after`, once run, makes no `due_broadcasts`, `broadcasts_sent` or `broadcasts_release` call on either
  `dbs.player` or `dbs.service`, and calls `send` with the answer's broadcasts when there are any.
- `runSettlement(db, instance, until, options)`, for a run that settles a window and for one with nothing to settle,
  makes no `due_broadcasts` call on `db`. The instance is `chooseInstance()` from `_shared/instance.ts`.

Acceptance: `supabase/functions/act/act-drain.acceptance.test.ts`, `supabase/functions/settle/settle-drain.acceptance.test.ts`

## Task 4. A late or already-seen arrival does not toast

Model: sonnet

**Files:**
- `engine/ui/alerts/toast-fresh.ts` (new): `TOAST_FRESH_MS = 600_000`; `toastsNow(arrival, mark)`;
  `announceAlertsSeen(at)` and `onAlertsSeen(listener)`, one window event (`kb-alerts-seen`) as `toast-choice.ts` does.
  Its header says why (the design, section 5).
- `engine/ui/data/api.ts`: `LiveAlert` and `LiveNews` gain `readonly queuedMs?: number | null`, documented as the
  wait in the outbox the drain measured on the server.
- `web/src/data/supabase.ts`: `subscribeAccount` and `subscribeReach`'s `news` pass `queuedMs` from the payload where
  it is a finite number, else `null`.
- `engine/ui/alerts/useAlertFeed.ts`: `Arrival` gains `queuedMs?: number | null`, carried from `LiveAlert` and
  `LiveNews`. `UnreadSeed` gains `mark: string | null` (default `null`). The hook returns `mark`: the seed's at first,
  then the latest time `onAlertsSeen` announced, never moving backward (compared by `Date.parse`). It starts again
  with the account, as the count does.
- `engine/ui/alerts/Toasts.tsx`: `ToastsProps` gains `mark?: string | null`. An arrival for which
  `toastsNow(arrival, mark)` is false when it is first taken is never drawn, and stays taken.
- `engine/ui/frame/Hud.tsx`: seeds `mark` from `boot?.preferences.alertsSeenAt ?? null` and passes `feed.mark` to
  `Toasts`.
- `engine/ui/alerts/useAlerts.ts`: once `api.seeAlerts(newest)` resolves, `announceAlertsSeen(newest)`.
- The builder's tests: `engine/ui/alerts/Toasts.test.tsx`, `useAlertFeed` (where its tests live),
  `web/src/data/supabase.test.tsx` for `queuedMs`.

Boundary: engine/ui/alerts/toast-fresh.ts, engine/ui/alerts/Toasts.tsx, engine/ui/test-world.tsx

Spec:
- `toastsNow({ at, queuedMs }, mark)`:

  | `queuedMs` | `mark` | `at` | answer |
  |---|---|---|---|
  | absent, `null` or `undefined` | `null` | any | true |
  | `600_000` | `null` | any | true |
  | `600_001` | `null` | any | false |
  | `0` | `'2026-12-13T10:00:00.000Z'` | `'2026-12-13T10:00:00.000Z'` | false |
  | `0` | `'2026-12-13T10:00:00.000Z'` | `'2026-12-13T09:59:59.999Z'` | false |
  | `0` | `'2026-12-13T10:00:00.000Z'` | `'2026-12-13T10:00:00.001Z'` | true |
  | `700_000` | `'2026-12-13T10:00:00.000Z'` | `'2026-12-13T11:00:00.000Z'` | false |

  Times are compared as instants (`Date.parse`), so `'2026-12-13T10:00:00Z'` and `'2026-12-13T10:00:00.000+00:00'`
  are the same mark.
- `announceAlertsSeen(at)` calls every listener `onAlertsSeen` registered with `at`. The function `onAlertsSeen`
  returns stops that listener.
- `<Toasts arrivals mark hold={false} />` in the test world: of three arrivals of a kind that toasts by default (one
  with `queuedMs: 900_000`; one at or before `mark`; one after `mark` with `queuedMs: 1_000`), only the third is drawn
  (one `.kb-toast`, holding that arrival). With `mark` absent and no `queuedMs`, all three are drawn. An arrival not
  drawn when it was taken is not drawn after a rerender that moves `mark` back to `null`.

Acceptance: `engine/ui/alerts/toast-fresh.acceptance.test.ts`, `engine/ui/alerts/Toasts-fresh.acceptance.test.tsx`

## Task 5. The records point here

Model: inline

**Files:**
- `docs/plans/2026-11-02-alerts-design.md` is a record and is not edited.
- `supabase/functions/_shared/broadcast.ts`'s header, if it says who drains the outbox, says the `outbox` function.
- Search the current documents (`specs/` and others; `CLAUDE.md` is not touched) for "drains it after every write", or for any
  sentence that says act or settle drains the outbox, and bring each to the `outbox` function.
  `node tools/check-doc-references.mjs` stays green.

Acceptance: by eye: the owner reads the PR's diff of comments and documents and finds no current sentence that says
act or settle drains the outbox.

## Review focus

- A kick per transaction that queues a message, at a busy instance: count the writers that queue (every
  `broadcast_later` caller), and check that none queues on a path that runs per read or per viewer.
- Timing and private facts: the kick is one more insert, made only where the write already wrote an alert row and an
  outbox row (a target whose owner is not the writer). Check that it adds nothing a player can time beyond what the
  write already did, and that the act function's answer still never waits on it.
- `queuedMs` on every outbox payload: check each listener that maps an outbox payload into an object it keeps or
  passes on (`toAct`, the `self` poke, the thread and board listeners) ignores a key it does not know, and never
  forwards it into an Act or a stored row.
- `kick_outbox` swallows errors: check that a kick that warns leaves no half state, and that a write never fails
  because pg_net or the Vault is missing (a database restored without either).
- The minute job's record: a job that posts but whose function then fails records nothing, so the Jobs page reads it
  as stopped. Check that this, and no false "running", is what happens.
- Leases under many kicks at once: two drains never send one row twice, apart from the at-least-once case 0061
  already accepts.
