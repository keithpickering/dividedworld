# Console Slog's terminal in a monitor: design

Record, written 2026-12-13. Designed with the owner in a design session, the third of the art polish the owner's audit
of the post effects named (after Steel Chair and It's Curtains). The plan is
`docs/plans/2026-12-13-console-slog-monitor-plan.md`. The proofs and the page they were judged on are in
`docs/research/2026-12-13-console-slog-renders/`. The card's own design is
`docs/plans/2026-11-27-season-two-cards-design.md`, section 3, and `docs/plans/2026-11-28-slog-forms-design.md`;
nothing of its rules, its mash or what a reader keeps changes here.

## 1. How it is drawn today

A black ground over the post's content area, green Courier, scanlines over the words, a prompt line and a block cursor
(`instances/divided-world/ui/console-slog/Effect.tsx`, `slog.css`). It is a black rectangle with text in it: nothing
says it is a machine.

## 2. What the owner chose

- **A monitor around the terminal.** A rendered case frames the content area, border to border: 16 px at the top and
  the sides and 30 px at the foot. The terminal's padding grows by as much, so no word is ever under the case; a post
  is 46 px taller and its lines 32 px shorter. Weighed: glass only (the dark corners, glow and shine with no case, the
  post keeping its size), and leaving it.
- **A beige case**, the yellowed plastic of a DOS-era monitor, the same on every theme, as the terminal's black and
  green are. Weighed: black (quieter; on a dark theme it nearly merges with the page), and a case by theme (two sets
  of art, and a terminal that no longer looks the same everywhere).
- **On the foot**: a badge reading DW-286 in the left corner; in the right, a power button, a green power lamp, and an
  amber drive lamp. The drive lamp flickers on each press, like a disk working, so the mash has something physical
  answering it. Weighed: no drive lamp, and a bare case.
- **The glass.** The screen's corners are rounded and darkened and a faint green glow sits behind the words, both
  under the words; the glass's shine lies over them at a few percent of white. So no letter is dimmed: the phosphor on
  the ground stays above 10:1 everywhere.

## 3. What does not change

- The mash: what a press is, what it is worth, the streak, the image bands, the forms other cards lend, a cover over
  the terminal, what a reader keeps, the release at the end. A press anywhere on the monitor types, the case and its
  button included: the case takes no pointer, so the press lands on the terminal under it as it does today.
- The screen reader's path: the prompt line is the button, the typed text is plain text after it. The case, the glass
  and the lamps are hidden from it.
- The terminal's colors, its face and the scanlines.
- Where it is drawn: the content area in a thread and in a spun thread's ORIGIN box, and the host where there is no
  area (a moment). "An effect fills the post, border to border": the case is at the area's borders and the screen is
  inside it.
- No state is added that a reader can be put in, nothing is read from a private fact, no migration, no setting.
  Everything here is Divided World's content; the engine is not changed.

## 4. Motion and the accessible path

The drive lamp is the one new thing that moves. On a press it lights for a moment and goes out, so quick presses
flicker it. Under reduced motion it does not flicker: it lights on a press and stays lit until the reader has stopped
pressing for a moment, then goes out. It tells nothing a reader needs: every press already shows its characters. The
mash costs every reader the same as it does today ("An accessible path costs what the obstacle costs").

In forced colors the case, the glass and the lamps are not drawn and the terminal's padding is today's.

## 5. The art

`instances/divided-world/ui/console-slog/art/`: the bezel (one picture, cut in nine by the page so its corners keep
their size and its sides stretch, with its shadow on the glass), the glass's shine, the drive lamp lit, and
`licenses.json`. The script that makes them, `docs/research/2026-12-13-console-slog-renders/monitor.py`, is grown by
the build and run in a scratch venv. The badge's letters are set in the face Tune It Out's plates use.

## 6. Out of scope, and filed

The owner, answering the question of the foot's fittings: "we could use some sound design here too, I think. A
mechanical hard drive whirring and seeking, ibm keyboard clicks, a CPU fan noise that kicks in if you're typing
quickly. This stuff could cause the terminal to 'crash and reboot', incentivizing a certain pace rather than a rapid
mash. Obvious scope drift, but we can at least file this as an issue and mention it". It is issue #1688. It changes the
mash's rules (today speed is rewarded) and adds a state that needs its way out, so it is a design of its own. The drive
lamp built here is the first piece of that machine.

The next sessions of the polish, in the order the owner agreed: Time Machine, Heads Will Roll (its movement first),
and Graffiti.
