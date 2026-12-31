# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 engine/ui/alerts/alert-icons.acceptance.test.tsx (Task 1): the attribute the plan names for an alert's ink, `data-kb-ink`, is already the glass's mark for a pressed control (`engine/ui/glass/ink.ts`), whose ripple ends by taking the mark off, so with motion on every row and toast lost its color about 400ms after it came in. The amendment renames it `data-kb-alert-ink` in the four assertions that read it and the comment that names it; what each checks is unchanged. Waiting on the owner's approval.
