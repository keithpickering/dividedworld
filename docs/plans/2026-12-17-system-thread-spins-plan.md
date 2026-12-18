Record, written 2026-12-17.

# The pool never replies on The System's board; it spins out: plan

Carries out `docs/plans/2026-12-17-system-thread-spins-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-17-system-thread-spins-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-system-thread-spins-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. Tests run against Postgres on localhost. No
deployed database, bucket or connector is touched.

**Release order.** One release. The migration lands before the chatter function deploys. The function on main never
calls `system_threads`, so the migration alone changes nothing.

**The layers.** Engine only: one migration, `engine/system/pool.ts`, `supabase/functions/chatter/core.ts`.

**Migration number.** `0493`, after `0491_entrances.sql` on main and `0492_sprite_trophies.sql`, which an open plan
claims. If either number is taken when the build starts, take the next free one and rename the pack's stub and test to
match, as an amendment the PR lists.

## Task 1. `system_threads`: which threads are on The System's board

Model: sonnet

**Files:** `supabase/migrations/0493_system_threads.sql` (new, replacing the pack's stub), its builder test
`supabase/tests/0493-system-threads.sql`.

The migration's header says what the read is for (the pool asks which of its signals' threads are on The System's
board, where it never replies), that it reads `threads` and `boards` by primary key alone, and that it has no state
and so no way out to name.

Boundary: supabase/migrations/0493_system_threads.sql

Spec:

```sql
create function public.system_threads(ids uuid[]) returns uuid[]
language sql stable security definer set search_path = public, pg_temp;
-- revoke execute ... from public, anon, authenticated; grant execute ... to service_role;
```

- Returns the distinct ids among `ids` whose thread's board has `is_system`, in ascending uuid order.
- An id that is no thread, or a thread on a board without `is_system`, is left out.
- `ids` null, or empty, returns `'{}'` (an empty array, never SQL null).
- A repeated id is returned once.
- `anon` and `authenticated` may not execute it; `service_role` may.

| threads given | returns |
| --- | --- |
| `array[<a thread on the System board>, <a thread on a players' board>]` | `array[<the System thread>]` |
| `array[<System thread A>, <System thread B>, <System thread A>]` | A and B once each, ascending |
| `array[gen_random_uuid()]` (no such thread) | `'{}'` |
| `'{}'::uuid[]` | `'{}'` |
| `null` | `'{}'` |

The builder's tests, each driven red first: the table above; a call as `authenticated` is refused.

Acceptance: `supabase/tests/0493-system-threads.acceptance.sql`

## Task 2. Must-spin candidates, the pick, and where a pick posts

Model: sonnet

**Files:** `engine/system/pool.ts` (`PoolContext.systemThreads`, `Candidate.mustSpin`, `PoolPick.mustSpin`,
`candidates`, `pick`, a new `placePick` and its `PickPlace` type), `engine/system/pool.test.ts`,
`supabase/functions/chatter/core.ts` (`keepThePicks` asks `system_threads` with the distinct non-null threads of
`signals.named`, `quoted`, `legacy`, `reversals`, `handovers` and `hot`, and passes the set to `candidates`; `onePick`
asks `system_threads` with `[p.thread]` where `p.thread` is not null, and replaces its inline `wantsStart`,
`mayStart`, `spins`, `board` and the thread-null skip with `placePick`; a `skip` place returns `skip(why)`),
`supabase/functions/chatter/core.test.ts` (its fake database answers `system_threads`).

`candidates` is given the roster already, so a persona's `voice` is read from it.

Boundary: engine/system/pool.ts

Spec:

```ts
// engine/system/pool.ts
export interface PoolContext {
  // ...as on main, and:
  /** Threads on The System's board (`system_threads`). Absent: none. */
  readonly systemThreads?: ReadonlySet<string>;
}
export interface Candidate { /* ...as on main, and: */ readonly mustSpin: boolean }
export interface PoolPick  { /* ...as on main, and: */ readonly mustSpin: boolean }

export function candidates(signals: PoolSignals, roster: readonly Persona[], memories: Readonly<Record<string, Memory | undefined>>, phase: PoolPhase, ctx: PoolContext): Candidate[];
export function pick(cands: readonly Candidate[], priorityOf: Readonly<Record<string, Priority | undefined>>, allowanceToday: number, threadsLeft: number, rng: () => number, pool: PoolPickSettings): Picked;

export type PickPlace =
  | { readonly kind: 'spin' }                          // spin off pick.act; write_staff_spin names no board
  | { readonly kind: 'start'; readonly board: string } // a plain thread start on that board
  | { readonly kind: 'reply' }                         // a reply in pick.thread, quoting pick.quoting
  | { readonly kind: 'skip'; readonly why: string };
export function placePick(
  pick: Pick<PoolPick, 'startThread' | 'thread' | 'act'>,
  at: { readonly system: boolean; readonly threadsLeft: number; readonly voice: 'chat' | 'oldVoice'; readonly beatsBoard: string | null },
): PickPlace;
```

**`candidates`.** Every candidate carries `mustSpin`.

- With `systemThreads` absent or empty, every candidate is as on main with `mustSpin: false` (`[holds]` in every field
  but the new one).
- A candidate whose `thread` is in `systemThreads` is kept with `mustSpin: true` when its persona's `voice` is `chat`
  and its `act` is not null. It is dropped when the voice is `oldVoice` or `act` is null.
- A candidate whose `thread` is null, or not in the set, has `mustSpin: false`.
- This holds for every trigger: `named`, `quoted`, `legacy`, `successorStumbles`, `seasonTurn`, `homeTurf`,
  `oldFlame`, `hotOnBeat`.
- A lockout still drops a candidate as on main.

**`pick`.**

- With no `mustSpin` candidate, the result is exactly as on main for the same inputs and generator (`[holds]`), with
  `mustSpin: false` on every pick.
- The generator is called exactly once for each candidate given, in the fixed order main sorts them in, whatever is
  removed later. A run with must-spin candidates draws the same number of values as main would.
- With `threadsLeft <= 0`, every `mustSpin` candidate is removed before the per-persona best is taken. The result is
  what main gives for the remaining candidates, using the ties drawn for them.
- With `threadsLeft > 0`, the picks are made as main makes them. If any pick past the first (index 1 or later) is
  `mustSpin`, that candidate is removed and the picks are made again with the same ties, until no `mustSpin` pick sits
  past the first. A persona whose must-spin candidate is removed is then picked by its next-best candidate, if it has
  one and wins a slot.
- A `mustSpin` pick at index 0 has `startThread: true` and `mustSpin: true`.
- `cardSlot` and `cardSlots` are counted from the final picks, as main counts them.

| case | picks |
| --- | --- |
| A: `named` in a System thread, strength 5, chat voice. B: `homeTurf` in a players' thread. Slots 2, `threadsLeft` 1, A scores higher. | A first (`startThread: true`, `mustSpin: true`), then B |
| The same, `threadsLeft` 0 | B only |
| A scores lower than B, `threadsLeft` 1, A has only the System candidate | B first (`startThread: true`), A dropped. One pick if slots are 2 and no one else is a candidate |
| A scores lower than B, A also has a `quoted` candidate in a players' thread | B first, then A with its `quoted` candidate |
| A's only candidate is in a System thread and A's voice is `oldVoice` | A is not a candidate (dropped by `candidates`) |

**`placePick`.**

`mayStart` is `(pick.startThread || pick.thread === null) && at.threadsLeft > 0 && at.voice === 'chat'`.

| pick | at | place |
| --- | --- | --- |
| `startThread` true, thread and act set | `system` either, `threadsLeft` 1, `chat` | `{ kind: 'spin' }` |
| `startThread` false, thread set | `system: false` | `{ kind: 'reply' }` (main's path) |
| `startThread` false, thread set | `system: true` | `{ kind: 'skip', why: "a thread on The System's board takes no reply, and this pick does not spin off it" }` |
| `startThread` true, thread set | `system: true`, `threadsLeft` 0 | skip, the same why |
| `startThread` true, thread set | `system: true`, `oldVoice` | skip, the same why |
| `startThread` true, thread set, act null | `system: true`, `threadsLeft` 1, `chat` | skip, the same why |
| `startThread` true, thread set, act null | `system: false`, `threadsLeft` 1, `chat`, `beatsBoard: 'b'` | `{ kind: 'start', board: 'b' }` |
| thread null | `threadsLeft` 1, `chat`, `beatsBoard: 'b'` | `{ kind: 'start', board: 'b' }` |
| thread null | `threadsLeft` 1, `chat`, `beatsBoard: null` | `{ kind: 'skip', why: 'no board on its beats to start a thread on' }` |
| thread null | `threadsLeft` 0 | `{ kind: 'skip', why: 'no thread to reply in, and the week has no thread left' }` |
| `startThread` true, thread set, act null | `system: false`, `threadsLeft` 1, `chat`, `beatsBoard: null` | `{ kind: 'reply' }` |

The two thread-null whys are main's, word for word.

Every input the table does not name is main's path, with one addition. `spin`, `start`, `reply` and the thread-null
skips come out exactly as `onePick`'s inline `wantsStart`, `mayStart`, `spins` and `board` give them on main, whatever
`system` is. A thread-null pick with no thread left skips with the no-thread-left why, before any beats-board why. The
one addition: where main's path gives `reply` and `system` is true, the place is the System-board skip. A thread-null
pick is never on The System's board, so `system` does not change its place.

`pick`'s "first" and "index 0" are the final order of the picks, after the holdback, the same index main sets
`startThread` by. Each re-run is main's whole algorithm, holdback reserve included, over the remaining candidates with
their first-drawn ties.

`system_threads` ignores a null inside `ids`.

The builder's tests, each driven red first. In `pool.test.ts`: the tables above, and that the generator's call count
is unchanged with must-spin candidates present. In `core.test.ts`:
- a run whose `named` signal is in a thread `system_threads` lists, and whose pick is the day's start, writes through
  `write_staff_spin` with no `board_slug`, and never through `write_staff_act`;
- a kept pick with no `mustSpin` (a pick kept before this release) whose thread `system_threads` lists, written when
  it is not a start, is skipped with the `placePick` why and writes nothing;
- `keepThePicks` calls `system_threads` once a run, with each signal thread once.

Acceptance: `engine/system/pool.system-spins.acceptance.test.ts`

## Review focus

- Picks kept before this release (`pool_kept_picks.pick`) have no `mustSpin`. Only `onePick`'s `system_threads` read
  keeps them out of a System thread. Check that the read happens for every pick with a thread, not only must-spin ones.
- `pick`'s re-run must not change which tie each candidate holds. A different draw count would make a rerun on the
  same day pick differently from the first round, which `keepThePicks` relies on.
- A spin off a System post lands on `players_board()` today because `write_staff_spin` names no board. A later change
  that passes a board must not pass the System board, which `write_staff_spin` refuses.
