Record, written 2026-12-20.

# The bundle turn runs only when the bank can pay for a bundle: design

A design session with the owner on #2118, held 2026-12-20. The plan is `docs/plans/2026-12-20-bundle-turn-plan.md`.

It changes one decision of `docs/plans/2026-11-11-provider-schemas-design.md` (section 4: the meeting is a fixed run of
structured calls, one for each part). The bundle part becomes a turn that runs only when a bundle can be paid for, or
in a season's last week as a turn for the successor alone. Everything else in that design holds. The Boss's own bundle,
its rules and its cost (`docs/plans/2026-11-24-staff-board-threads-design.md` and the bundles design before it) are
unchanged.

## 0. What the live instance showed

The session read the live instance's `model_calls`, `meetings` and `queued_moves`, read-only, on 2026-12-20. It covered
the 16 meetings held since the first on 2026-11-22.

- **The bundle turn costs as much as any other turn.** Each of the meeting's four Opus calls resends the whole context
  (17–24k tokens, with no cache read, since `docs/plans/2026-11-12-meeting-uncached-design.md`). The bundle turn
  averaged 66 output tokens and cost $1.17 over the 16 meetings, about 20% of the meeting's Opus spend.
- **The Boss has never composed a bundle of its own.** The only bundle in those meetings, "The Split" on 2026-11-23,
  was an arc beat's authored bundle. A beat is answered in the self part and costs nothing, so it did not come from
  the bundle turn. #2118 first said one in 16; its correction comment says none.
- **The order of the turns rules a bundle out.** The moves turn spends the bank first, and each part of the Boss's own
  bundle costs one move. The bank left when the bundle turn ran (`bank_before` less the Boss's own moves) was under 1
  at 11 meetings and from 1.00 to 1.86 at the other 5. No meeting had 2.
- **The bank is the ceiling on moves, not the model.** In honeymoon (2 moves a week) the bank was under 1 at most
  meetings. In reign (5 a week) the Boss makes 1–2 moves a meeting and leaves the rest: the bank stood at 3.86 before
  the meeting of 2026-12-20.

## 1. When a bundle is offered

**Decided:** a bundle is at least two moves (`BUNDLE_LEAST`, an engine constant). A meeting offers the Boss a bundle
only when its whole bank is at least two and `bundleMostParts` is at least two. A meeting that offers none leaves the
bundle's rules, its place and its turn out of the prompt.

A one-part bundle is still allowed by the bundle's rule, and the repair still lands one where a bundle is cut to a
single part. Nothing is rejected that is accepted today. Only the offer changes.

Weighed:
- **The threshold at one move,** which is exactly today's rule. It would have skipped 11 of the 16 turns, saving about
  $0.80. The owner chose two: a one-part bundle is a single move with a name, which the moves turn already covers.
- **Asking for the bundle before the moves,** so that the Boss weighs a big play before spending on single moves. It
  would make bundles reachable without the Boss choosing to save, which is a balance change, and it saves nothing
  unless the turn is also skipped.
- **Retiring the Boss's own bundle,** keeping the arcs' authored bundles. It saves the whole cost, and the Boss loses
  the one move that tells a story in several steps.

## 2. When the bundle turn runs

**Decided:** where a bundle was offered, the meeting counts the moves the Boss answered in the moves turn (the length
of its `moves` list). The bank left for a bundle is the whole bank less those moves, and never below zero. The bundle
turn runs, as it does today, when two or more are left. Otherwise there is no bundle turn.

The count is cautious. A move the repair drops later (a bad param, a kind held back) still counts against the bundle.
At worst the meeting skips a bundle the Boss could have paid for, and it never offers a bundle the bank cannot pay.
A moves turn that was not kept counts as no moves.

Weighed: **counting exactly,** by running the meeting's repair on the moves halfway through. The repair needs the
answer's named characters checked as public and its trophies' standing, reads that the meeting now makes once after
every turn. They would move ahead of the bundle turn for a case that would be rare: a dropped move that leaves exactly
the two a bundle needs. The owner confirmed the cautious count.

## 3. The successor

**Decided:** in a season's last week, where a successor may be named and the bundle turn would not run, the turn runs
for the successor alone, with a schema that holds only `successor`. Its ask says that the moves leave fewer than two in
the bank, so there is no bundle this meeting. A turn that is not offered a bundle and may not name a successor does not
run at all.

The successor was put in the bundle turn because the moves turn has no room for it (provider schemas design: the moves
part is 39 of the provider's 40 properties). That stays as it is.

## 4. What the Boss is told

**Decided:** where a bundle is offered, the prompt says plainly that a bundle is at least two moves, that its turn
comes only if the moves leave two in the bank, and that every move made now is one fewer for a bundle. Saving for one
is then the Boss's own choice. Bundles may now happen where none did, and the owner accepted that as the point.

Where no bundle turn ran, the staff and self turns' asks say there was no bundle, rather than "your bundle stands", and
the staff ask does not name `bundle_place`. Where a bundle was offered and its turn ran, every ask is word for word what
it is today.

Weighed: **leaving the prompt as it is,** with only the skip added. The prompt would keep describing a turn that does
not come at most meetings, and bundles would stay as rare as they have been.

## 5. The record and the ledger

**Decided:** a skipped turn is in `meetings.record.parts` as `{part: 'bundle', outcome: 'skipped', left}`, where `left`
is the whole moves the bank held for a bundle after the moves answered. A successor-only turn is
`{part: 'successor', outcome: …}` with its outcome as any part's. A skipped turn makes no model call, so it writes no
ledger row, and the meeting's cost falls by one strong-tier call.

The rehearsal collector (`tools/rehearse/collect.ts`) pairs each recorded part with the call that asked for it by the
ask the call's last message ends with. The bundle turn's ask where no successor may be named already fails that match,
so rehearsal logs have been losing the bundle call at most meetings. With the asks of section 4, the staff and self
calls would be lost too. The collector instead pairs a part with the call whose schema asks for that part's fields.
The rehearsal report shows a skipped part with no error.

## 6. What it changes, and what it does not

- **Expected effect:** on the 16 meetings held so far, every bundle turn would have been skipped, saving about $1.17
  of Opus. From now on a bundle turn runs only where the Boss leaves room for one.
- **Ways out:** no state is added that a player, a character or a post can be put in.
- **The masks:** nothing new is computed from a private fact. The bank is the Boss's own allowance; nothing new
  reaches a client.
- **The layers:** all engine (`engine/system/meeting.ts`, `supabase/functions/meet/core.ts`, the rehearsal's
  collector and report). No instance content, setting, SQL or migration. `bundleMostParts` keeps its bounds; a value
  under two now means no bundle is offered.
- **Flags:** none. Nothing a player reaches changes. The prompt's new sentence and the turn that keeps it land in one PR,
  since neither stands on main without the other.

## 7. Open

- **Whether the Boss saves.** Whether a Boss told the rule now leaves room for bundles is for the live instance to show.
  The bundle turn's ledger rows and the skipped parts in `meetings.record` show it.
- **The meeting's other costs.** #2118 leaves to their own designs the meeting's tier, a floor on moves spent, and
  #1084's split between a strong tier that decides and a light tier that speaks.
