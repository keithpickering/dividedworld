# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 e2e/titlebar-look.acceptance.spec.ts (Task 1): the "no full screen" case asserts Maximize has `aria-disabled="true"` and then presses it with a plain `click()`, which Playwright refuses on an `aria-disabled` element ("element is not enabled") until it times out, so the case could never pass. The press gains `force: true`, as `e2e/graffiti.spec.ts` and `e2e/reactions.spec.ts` press their disabled controls. What the case presses and expects is unchanged.
