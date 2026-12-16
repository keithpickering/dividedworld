Record, written 2026-12-13.

# Live messages leave the outbox when they are made: design

Settled with the owner on 2026-12-13. The plan is `docs/plans/2026-12-13-outbox-kick-plan.md`.

## 0. What was wrong

Alert toasts reached players in batches, often hours after the alert was written, and sometimes after the player had
already read it in Alerts.

Everything The System and the database announce live waits in the outbox, `broadcasts_due`
(`supabase/migrations/0007_seasons.sql`, `0061_account_channel.sql`). That covers an alert on `account:<id>`, news and
settlements on `reach`, `self`, and The System's own posts. `broadcast_later` writes the row in the writer's own
transaction. Only two runs ever sent it (`supabase/functions/_shared/outbox.ts`, `sendWaiting`):

- the `act` function, after each player's write, which sends everything waiting and not only what that write queued;
- the settlement job, once a day (Divided World's `settlementCron` is `0 10 * * *`).

Most writers that queue messages are neither of those: `system_tick` (plain SQL, every minute), the `staff` job (rulings,
reports, appeals), the `write` job's refunds, admin RPCs called straight from the client (`grant_gear`, `reverse_award`,
`reverse_card`, `decide`, `close_poll_as_admin`), the trade expiry, and more. Their messages waited for the next
player's write anywhere on the instance, or for 10:00 UTC, and then all went out together.

On Divided World, over the 14 days before 2026-12-13, ruling alerts waited a median of about 4 hours (11 hours at most)
for the next character's Act. The two alerts a player's write had made waited about a minute.

When a late alert arrived, the toast column drew it, because `useAlertFeed` keeps an arrival by its id alone and nothing
compares it with the account's mark (`alertsSeenAt`, set when Alerts is opened).

## 1. Every commit that queues a message kicks the outbox

**Decided** (the owner, A): `broadcast_later` also queues one `net.http_post` to a new `outbox` Edge Function, at most
once per transaction. A transaction-local setting, `kayfabb.outbox_kicked`, records that the transaction has already
kicked. pg_net's requests wait in a table, so a transaction that rolls back never kicks, and a kick goes out only after
its commit, so the drain it starts finds the row. Every writer that exists, and every one added later, is covered
without wiring anything into it.

The kick reads the two Vault secrets the scheduled jobs read (`kayfabb_functions_url`, `kayfabb_jobs_key`). With
either one missing it sends nothing, as the jobs do. A kick never fails the write it rides on: anything it throws is
caught and raised as a warning.

Weighed:
- (B) A drain job every minute, and a drain at the end of each Edge job. Simple, but anything queued by plain SQL
  waits up to a minute, and every new job has to remember to drain.
- (C) Send from SQL with `realtime.send()` and drop the outbox. Instant and transactional, but the local Postgres
  the tests run on has no `realtime` schema to run it, live delivery would be split into two paths, and it means
  rewriting what the outbox's leases and dead letters already settled.

## 2. The `outbox` function

A new Edge Function, `supabase/functions/outbox/`, that accepts only the jobs key, runs `sendWaiting` with the
broadcaster, and records itself in job health as `kayfabb-outbox` (`asJob`). The leases, backoff and dead letters of
0061 and `outbox.ts` are unchanged: two kicks at once claim different rows (`for update skip locked`), and a send that
fails is released for the next drain.

## 3. A safety net every minute

A `kayfabb-outbox` pg_cron job, every minute. It posts to the `outbox` function only when a live row is waiting and
unclaimed, so an idle instance calls nothing. When nothing waits, the job records its own run in SQL, so the Jobs page
does not read a quiet instance as a stopped job. When something waits, the function records the run. This catches a
kick that was lost (pg_net down, a function cold start that failed) and a Realtime outage. At worst a message is a
minute late, plus the backoff 0061 already sets after a failure.

## 4. One way out of the outbox

**Decided** (the owner, A): the `act` function stops draining after every write. Its transactions kick like any other.
A write that queues nothing now sends nothing, where today it runs a drain query. The settlement job stops draining
too, for the same reason: its transactions kick, and two ways out would only be two things to keep in step. The `act`
function's own direct sends of a write's live updates (`out.broadcasts`, `live.send`) are not part of the outbox and
stay as they are.

Weighed: keeping act's drain beside the kick (B). Act's alerts would go out one hop sooner, but each such write would
start two drains, and the second would find nothing.

## 5. A late or already-seen alert does not toast

**Decided** (the owner, A): an arrival is not drawn as a toast when it waited in the outbox longer than ten minutes, or
when it is at or before the account's mark. It still counts in the HUD and still has its row in Alerts. A toast means
"this just happened"; a late one breaks that.

- **How long it waited** is measured on the server. `due_broadcasts` returns each row's `queued_ms`, the milliseconds
  from `made_at` to its claim, both on the database's clock. The drain adds it to the payload it sends, as `queuedMs`,
  where the payload is a JSON object. The client never compares the server's time with its own, so a device whose
  clock is wrong neither drops nor keeps a toast because of it.
- **The bound** is an engine constant, `TOAST_FRESH_MS`, ten minutes. It is not a setting: no instance has a reason to
  tune it, and a setting is a shape to carry through two releases.
- **The mark** is `alertsSeenAt`. The HUD starts from boot's preferences. Alerts tells it when this device moves the
  mark, through one window event, as Settings does for the toast choice (`toast-choice.ts`). Another device's move is
  not heard live: the ten-minute bound covers a late arrival from there, and a fresh alert already read on another
  device within ten minutes still toasts. That is accepted.
- The rule covers every arrival: an alert, news, and a settlement that moved the player's characters. A settlement's
  arrival is built by the client and carries no `queuedMs`; only the mark applies to it.

Weighed: unread only (B), which still toasts everything unread at once after an outage; recent only (C), which needs no
mark but still toasts an alert just read on this device.

## 6. The rules this touches

- **A response never proves a private fact.** `queuedMs` is a message's own wait in the outbox, the same for everyone
  who hears it, and on `account:` only the account itself hears it. The mark is the account's own. The kick is a
  request from the database to its own function, and no client sees it. One thing to name: the kick is a row written
  in the writer's transaction only when the transaction queued a message, and an alert is queued only for a target
  whose owner is not the writer. The transaction has always written the alert row and the outbox row in that case, so
  the kick adds a third insert to a difference the write already had. It does not open a new one. It is in the plan's
  review focus.
- **Weigh a design at the scale of a busy instance.** One function call for each transaction that queues at least one
  message: about the writes that make an alert or a System post, never a read. Today act runs a drain query after
  every write. Concurrent drains claim disjoint rows, and one that finds nothing ends after one query. A burst of N
  queuing writes is N short invocations. If that cost ever matters, the kick can be debounced with the
  `claimed_until` of the rows it would send. That is not built now, because a debounce on a shared row would put a
  lock on every writer.
- **Portable by construction.** The kick is plain SQL through pg_net, which the scheduled jobs already use. The drain is
  the existing provider-neutral `sendWaiting`. A self-hosted Supabase has both.
- **No player is ever stuck.** No state is added. A toast that is not drawn is still in Alerts.
- **The layers.** All engine. No instance content changes.

## 7. Open

Nothing.
