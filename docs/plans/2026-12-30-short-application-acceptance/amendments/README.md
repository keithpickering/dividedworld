# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 web/src/App.welcome.acceptance.test.tsx (Task 5): the owner's answer on #3013 (2026-12-30) is that the line under "Your main character" is "Ready to post.", since "Made from your application" is false for a player who made the character by hand and came back to the welcome. Case 5 expects the new line; nothing else changes.

02 web/src/App.application.acceptance.test.tsx (Task 4): pronouns are checkboxes (docs/plans/2026-12-30-multiple-pronouns-plan.md)

03 web/src/App.name-taken.acceptance.test.tsx (Task 6): pronouns are checkboxes (docs/plans/2026-12-30-multiple-pronouns-plan.md)

04 web/src/App.first-hour.acceptance.test.tsx (Task 7): pronouns are checkboxes (docs/plans/2026-12-30-multiple-pronouns-plan.md)

05 web/src/App.welcome.acceptance.test.tsx (Task 5): case 6 looked for "Make your first character" at once, but the page rightly offers no way on until the player's characters and application are read, so the case failed whenever that read landed after the heading (#3055). It waits for the link, as case 5 does; nothing else changes. The owner approved it on 2026-12-31.
