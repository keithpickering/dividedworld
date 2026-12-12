# Amendments

01 engine/ui/account/Settings.caption-levels.acceptance.test.tsx (Task 3): main's glass `Choice` (merged while this was built) draws each radio under a tab face with `pointer-events: none` on the input, so a click on the input is refused; the two choosing cases click the radio's label, as `Settings.test.tsx` does for every row. What each case chooses and expects is unchanged.
