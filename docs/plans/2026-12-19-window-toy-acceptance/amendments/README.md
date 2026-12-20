# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 e2e/titlebar-look.acceptance.spec.ts (Task 1): the "no full screen" case asserts Maximize has `aria-disabled="true"` and then presses it with a plain `click()`, which Playwright refuses on an `aria-disabled` element ("element is not enabled") until it times out, so the case could never pass. The press gains `force: true`, as `e2e/graffiti.spec.ts` and `e2e/reactions.spec.ts` press their disabled controls. What the case presses and expects is unchanged.
02 e2e/titlebar-look.acceptance.spec.ts (Task 1): by the owner's word (2026-12-20), the phone's bar is 20px with 18 by 16 buttons, so the toolbar's icons stand larger than the title bar's, as IE5's did. The bar was 26px with 24 by 22 buttons. Its caption buttons are a toy and a full-screen shortcut the device already has, so CLAUDE.md's "An accessible path costs what the obstacle costs" now holds them to no target size. The finger's reach past the drawing, the touching and every other case are unchanged.
