# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 engine/ui/glass/corner.acceptance.test.tsx (Task 2): the second press names the tab `My log`, its whole name in the menu bar, where the test asked for a link named exactly `Log`, which the bar never had.
