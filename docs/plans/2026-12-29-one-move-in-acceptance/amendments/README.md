# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 web/src/App.arrival.acceptance.test.tsx (Task 2): the owner's answer on #2961 puts the box "I am 18 or older." on the conduct page above "I agree", which is refused until it is checked, so case 12 checks it before pressing "I agree"; the owner approved this change on 2026-12-30. Only that line is added, and no assertion changes.
02 engine/mail/auth.acceptance.test.ts (Task 3): the sign-up email is the application's since docs/plans/2026-12-30-short-application-plan.md, Task 7, so its paragraph is that plan's words, "Enter this code where you applied, or use the button, to open your account.", and the title says so. The sign-in email's paragraph is as it was.
03 web/src/App.arrival.acceptance.test.tsx (Task 2): since docs/plans/2026-12-30-short-application-plan.md, Task 7, Sign in makes no login, so case 10 can no longer get a login with no account by signing a stranger in while registration is closed; it gets one from two applications on one invite, the other of which opens an account first. What the page then says is the same assertion as before.
