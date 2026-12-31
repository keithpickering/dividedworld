# Amendments

(A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.)

01 e2e/moment-tag-shake.acceptance.spec.ts (Task 2): removed; the tag it places is gone (docs/plans/2026-12-19-moment-plate-plan.md, Task 3)

02 e2e/row-corners.acceptance.spec.ts (Task 1): the landscape phone plan (`docs/plans/2026-12-30-landscape-phone-plan.md`, Task 3) moves the page's narrow rules from the window's 40em query to the root's `data-kb-room` mark, which the running app always sets. This test builds a bare page from the sheets with no app on it, so `hits()` marks that page's root as the app would, by the case's own width. No case, point or expectation changes.
