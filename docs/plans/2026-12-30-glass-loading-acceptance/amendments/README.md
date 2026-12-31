# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 engine/ui/glass/corner.acceptance.test.tsx (Task 2): the second press names the tab `My log`, its whole name in the menu bar, where the test asked for a link named exactly `Log`, which the bar never had.
01 engine/ui/glass/press.acceptance.test.tsx (Task 5): the case of a link button beside a busy one drew the busy button before it put the fake clock in place, so that button's 150 ms ran on the real clock and the fake one never reached it. `clock()` now comes before the draw; no check changes.
