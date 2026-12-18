# Pictures of the move band, from its stories

Record, written 2026-12-18. These are the pictures the move band's PR shows (docs/plans/2026-12-17-move-band-plan.md, Task 9), taken from the stories in
`engine/ui/thread/MoveBand.board.stories.tsx` (Boards / 31 Move band) in the end-to-end build, under reduced motion, UTC, a device scale of 2 and the real thread page
(full page). The ended looks are also the strips' pictures: each ended or kept thread ends in its strip. Colors are quantized to 96 to keep the folder small.

Every look (in force, met, drain, struck, short, handover, kept, bundle) is taken at 1440 and 390 on light and dark. High contrast is taken only for in force and met, and smoke off only
for in force, each at 1440 dark and 390 light. `overturned` and `spent` share `struck`'s and `handover`'s looks and have no pictures of their own. Both strips appear at the foot of each
ended or kept picture. `e2e/a11y.spec.ts` sweeps every `*.board.stories.tsx` by glob, so the move stories are swept without an edit.

- `bundle-1440-dark.png`: a bundle of three moves in one thread, 1440px wide, dark board.
- `bundle-1440-light.png`: a bundle of three moves in one thread, 1440px wide, light board.
- `bundle-390-dark.png`: a bundle of three moves in one thread, 390px wide, dark board.
- `bundle-390-light.png`: a bundle of three moves in one thread, 390px wide, light board.
- `drain-1440-dark.png`: ended, ran out (`drain`, story Expired), 1440px wide, dark board.
- `drain-1440-light.png`: ended, ran out (`drain`, story Expired), 1440px wide, light board.
- `drain-390-dark.png`: ended, ran out (`drain`, story Expired), 390px wide, dark board.
- `drain-390-light.png`: ended, ran out (`drain`, story Expired), 390px wide, light board.
- `handover-1440-dark.png`: ended, set aside at a handover (`handover`), 1440px wide, dark board.
- `handover-1440-light.png`: ended, set aside at a handover (`handover`), 1440px wide, light board.
- `handover-390-dark.png`: ended, set aside at a handover (`handover`), 390px wide, dark board.
- `handover-390-light.png`: ended, set aside at a handover (`handover`), 390px wide, light board.
- `in-force-1440-dark-hc.png`: the band in force on the high contrast key, 1440px wide, dark board.
- `in-force-1440-dark-nosmoke.png`: the band in force with the smoke off, 1440px wide, dark board.
- `in-force-1440-dark.png`: the band in force, 1440px wide, dark board.
- `in-force-1440-light.png`: the band in force, 1440px wide, light board.
- `in-force-390-dark.png`: the band in force, 390px wide, dark board.
- `in-force-390-light-hc.png`: the band in force on the high contrast key, 390px wide, light board.
- `in-force-390-light-nosmoke.png`: the band in force with the smoke off, 390px wide, light board.
- `in-force-390-light.png`: the band in force, 390px wide, light board.
- `kept-1440-dark.png`: set aside, then kept by the new Boss, with the keep strip, 1440px wide, dark board.
- `kept-1440-light.png`: set aside, then kept by the new Boss, with the keep strip, 1440px wide, light board.
- `kept-390-dark.png`: set aside, then kept by the new Boss, with the keep strip, 390px wide, dark board.
- `kept-390-light.png`: set aside, then kept by the new Boss, with the keep strip, 390px wide, light board.
- `met-1440-dark-hc.png`: ended, demand met (`met`) on the high contrast key, 1440px wide, dark board.
- `met-1440-dark.png`: ended, demand met (`met`), 1440px wide, dark board.
- `met-1440-light.png`: ended, demand met (`met`), 1440px wide, light board.
- `met-390-dark.png`: ended, demand met (`met`), 390px wide, dark board.
- `met-390-light-hc.png`: ended, demand met (`met`) on the high contrast key, 390px wide, light board.
- `met-390-light.png`: ended, demand met (`met`), 390px wide, light board.
- `short-1440-dark.png`: ended, unmet, "Stripped" (`short`), 1440px wide, dark board.
- `short-1440-light.png`: ended, unmet, "Stripped" (`short`), 1440px wide, light board.
- `short-390-dark.png`: ended, unmet, "Stripped" (`short`), 390px wide, dark board.
- `short-390-light.png`: ended, unmet, "Stripped" (`short`), 390px wide, light board.
- `struck-1440-dark.png`: ended, reversed by an admin (`struck`), 1440px wide, dark board.
- `struck-1440-light.png`: ended, reversed by an admin (`struck`), 1440px wide, light board.
- `struck-390-dark.png`: ended, reversed by an admin (`struck`), 390px wide, dark board.
- `struck-390-light.png`: ended, reversed by an admin (`struck`), 390px wide, light board.
