# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 web/src/App.welcome.acceptance.test.tsx (Task 5): the owner's answer on #3013 (2026-12-30) is that the line under "Your main character" is "Ready to post.", since "Made from your application" is false for a player who made the character by hand and came back to the welcome. Case 5 expects the new line; nothing else changes.

02 web/src/App.application.acceptance.test.tsx (Task 4): pronouns are checkboxes (docs/plans/2026-12-30-multiple-pronouns-plan.md)

03 web/src/App.name-taken.acceptance.test.tsx (Task 6): pronouns are checkboxes (docs/plans/2026-12-30-multiple-pronouns-plan.md)

04 web/src/App.first-hour.acceptance.test.tsx (Task 7): pronouns are checkboxes (docs/plans/2026-12-30-multiple-pronouns-plan.md)

05 web/src/App.welcome.acceptance.test.tsx (Task 5): case 6 looked for "Make your first character" at once, but the page rightly offers no way on until the player's characters and application are read, so the case failed whenever that read landed after the heading (#3055). It waits for the link, as case 5 does; nothing else changes. The owner approved it on 2026-12-31.

06 supabase/functions/account/core.application.acceptance.test.ts (Task 3): the hidden field's trap is gone, since it dropped a real person without a word (docs/plans/2027-01-02-door-trap-and-email-limit-plan.md, Task 1, #3103). In "6. The door still stands" the block that fills the field goes (answered as usual, with nothing saved or counted). core.door-trap.acceptance.test.ts holds the reverse. The time, the limit and the throwaway blocks are as they were.

07 web/src/App.application.acceptance.test.tsx (Task 4): the hidden field is gone (docs/plans/2027-01-02-door-trap-and-email-limit-plan.md, Task 1, #3103). Case 12 goes (the field is out of reach, and what it holds is sent), with the import only it used; nothing else changes.

08 web/src/App.name-taken.acceptance.test.tsx (Task 6): the door carries the time on the page alone (docs/plans/2027-01-02-door-trap-and-email-limit-plan.md, Task 1, #3103). The setup passes `{ shownFor: 60_000 }`, since `website` no longer type-checks; no assertion changes.
