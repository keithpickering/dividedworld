Record, written 2026-12-18.

# A move lands where it was sparked: design

A design session with the owner. Its plan is `docs/plans/2026-12-18-move-places-plan.md`, and its acceptance pack
`docs/plans/2026-12-18-move-places-acceptance/`. Each section was decided one question at a time; where the owner chose
the recommendation as put, the section says so.

## 0. The question

The owner: "are Personas able to decide whether to announce a Move inside Staff Announcements, or inside an arbitrary
Thread that inspired it, similar to how a player can announce a Turn/Reveal inside a thread? If not, I think this would
be a fun upgrade, especially with the new move band animations. We don't want to lose the ability for a big
announcement to be made, especially if something is higher-reaching than a single thread (a running joke between
threads etc) but it seems like a situation where the model's reasoning on which is the better move is part of the
benefit of using a model."

What was found, on main at 28b01fc:

- **A move comes from three places.** The Boss's daily meeting (its moves, its own bundle, its beats' bundles and the
  requests passed to it), a Mod's judgment (a visit's filing, a patrol, a report's verdict), and a staff turn's ruling
  on a request (`rule_request`). They queue through `apply_meeting`, `boss_move_queue` and `apply_mod_move`
  (`0495_staff_pitches.sql`, `0445_persona_lines.sql`).
- **Every move lands on the staff board.** `system_tick` (`0493_move_bands.sql`) writes the move's Act in its arc
  announcement's thread, else its bundle's earliest landed part's thread, else a staff thread of its own
  (`open_staff_thread`, the staff board threads design, section 6). No call can say where.
- **What belongs to a move follows its Act**, wherever the Act stands: its keep, its end, the mover's memo, appeals and
  rulings (`end_move`, `say_move_end`, `reverse_move`, `open_appeal`, `close_appeal`). The move band
  (`docs/plans/2026-12-17-move-band-design.md`) draws on any `move` Act in any thread, from `moves_now`; nothing in it
  reads the board.
- **A player's Turn is announced in a thread its player picks** (the staff board threads design, section 1). A move has
  no such choice.
- **The Strategy Guide says** "These moves are announced in Staff Announcements" (`instances/divided-world/guide/strategy-guide.md`).

## 1. The move's Act lands in the chosen place

**Decided** (the owner chose A). A persona that makes a move may name a place for it: "staff" (a thread of its own on
the staff board, as today) or a thread. The move's Act, and so its band, lands in that one place. Its keep, end, memo,
appeals and rulings follow it there as they already follow its Act, so a player can reply, react and appeal where it
happened. Staff Announcements holds only the moves announced there.

Weighed: both places, the move's thread on the staff board as today and a second Act in the chosen thread mirroring the
same live band (two places draw one move, and the second Act is a new kind); the Act in the chosen thread with a stub on
the staff board, so the board stays a complete list of decisions (a stub thread for every move announced elsewhere, for
a list the log, the board notices and the admin queue already keep).

## 2. The places a persona may name

**Decided** (the owner chose A). A persona names only a thread its deciding call was shown, held by the code as the
meeting's `thread` slot already is:

- **The meeting** names a thread by its id, one of the threads it was given (`RepairContext.threads`, the digest's).
- **A request** (ruled at the meeting or in a staff turn) names `here`, its request's thread, or `staff`.
- **A Mod's judgment** names `here`, the thread the judgment read, or `staff`.

At the queue, a place must also be a thread on an open board that is not The System's (`move_place_refusal`). A place
that fails either check is dropped, the move is still queued, and the drop is recorded: on the repair's trims, or on
the queued row's `place_dropped`. A model's free text is never read as a place.

Weighed: only threads the move touches (its moved thread, a thread on the board it changes; always relevant, but a move
sparked by a joke in an unrelated thread could never land there); any open thread (the model would be naming threads it
never read).

## 3. A place that no longer takes the move, at landing

**Decided** (the owner chose A). Every kind may name a place, including those that wait in the admin queue about a
day (rename, create and merge a board). At landing the move is written in its place if `move_place_refusal` still
passes and the write succeeds. Otherwise it lands in a staff thread of its own, and its queued row records why (`failed_at`
and `failure`, as the arc announcement fallback already records). A thread moved since keeps the move: an Act is
written in the thread wherever it stands.

Weighed: only moves that land at the next tick may choose (fewer stale landings, but the biggest moves never land where
they were sparked).

## 4. What follows the move bumps its thread

**Decided** (the owner chose A). A keep, an end and its memo, an appeal and a ruling take a place in the move's thread,
as they do on the staff board, and raise the thread on its board like a reply. An old thread comes back with its
verdict. A few moves end a day, even at a busy instance.

Weighed: written without a bump (readers learn of the end only by opening the thread, and the engine would need a placed
Act that bumps nothing).

## 5. Bundles and arc announcements

**Decided** (the owner chose the recommendation). A bundle chooses once: the Boss's own bundle names one place for all
its parts, and every part lands with the first, since a part already follows its bundle's earliest landed part. A
beat's bundle names none: an announced beat keeps its sticky, which is its big announcement, and an unannounced beat's
bundle lands on the staff board as today. A successor (`nameSuccessor`) names none: the handover has its own thread.

Weighed: each part chooses (one decision scattered across threads, its bands no longer one story).

## 6. The default and the guidance

**Decided** (the owner chose the recommendation). A blank, `staff`, or a dropped place is the staff board, everywhere.
The prompt says when to choose which: the thread, when the move answers something said there; `staff`, when it reaches
beyond one thread (a running joke across threads, a change to a whole board). For a fulfilled request it names `here`
as the obvious choice.

Weighed: a default by origin (a request to its thread, a judgment to its report's thread, a meeting to staff; fewer
missed chances, but a silent model still decides, and three rules instead of one).

## 7. Where the field is asked

The provider takes at most 40 properties in one schema (`docs/plans/2026-11-11-provider-schemas-design.md`). The
meeting's moves part is at 38, so each move's `place` fits (39). The bundle part is at 40, so the bundle's place is asked
as `bundle_place` in the staff part (31 today, 33 with each request's `place`). A Mod's judgment asks its move as one
field of any shape, and a staff turn's request block has room; each gains `place`, an enum of `here` and `staff`.

## 8. The words

The Strategy Guide's line becomes (Gabe's voice, setting 2, for the owner's review):

> These moves are announced in [Staff Announcements](/b/announcements), or right in the thread that gave the Boss the
> idea.

The prompt's words are the engine's (the plan, Task 2 and Task 4). The move's landing line is written ahead by the call
that chooses the place (the persona lines design, section 1.1), so the line can speak to the thread it lands in.

## 9. The rules

- **The System acts; it never destroys what a player wrote.** A move in a player thread is a new Act among the posts;
  nothing is covered or changed. A structural move still goes to admins about a day before it lands, wherever it lands.
- **A response never proves a private fact.** A place is a public thread, named by the staff call that read it. Where
  a move lands and whether its place held reads nothing about who owns a character, a class or who reacted.
- **The fiction may lie; the log never does.** The band and the log speak in the engine's words, as before. The Guide's
  line stays true: a move lands on the staff board or in a thread.
- **No player is ever stuck.** No state is added. A move in a player thread ends as every move does.
- **Append-only.** No Act is changed. `queued_moves` gains `place` and `place_dropped`, set once at the insert.
- **KayfaBB never knows which instance it runs.** All of it is the engine's, except the Guide's line.
- **Weigh a design at the scale of a busy instance.** One column and one keyed probe of a thread and its board at each
  queue and each landing.
- **Acts an instance already holds.** None changes. A queued row from before has no place and lands as today.

## 10. Open

- The prompt's words are the session's; the owner has not read them as copy.
- Whether the Boss's reply to a request should name where the move will land is left to the Boss's own line.
