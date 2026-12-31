# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 web/src/App.arrival.acceptance.test.tsx (Task 2): the owner's answer on #2961 puts the box "I am 18 or older." on the conduct page above "I agree", which is refused until it is checked, so case 12 checks it before pressing "I agree"; the owner approved this change on 2026-12-30. Only that line is added, and no assertion changes.
