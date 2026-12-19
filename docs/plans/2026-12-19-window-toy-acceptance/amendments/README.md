# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 e2e/titlebar-look.acceptance.spec.ts (Task 1): the "no full screen" case asserts Maximize has `aria-disabled="true"` and then presses it with a plain `click()`, which Playwright refuses on an `aria-disabled` element ("element is not enabled") until it times out, so the case could never pass. The press gains `force: true`, as `e2e/graffiti.spec.ts` and `e2e/reactions.spec.ts` press their disabled controls. What the case presses and expects is unchanged.
02 e2e/window-toy-back.acceptance.spec.ts (Task 4): the split of PR 3 along its tasks (#2011, the mutation check's cap) left Task 3's PR with every way back that rides a move (the browser's Back and Forward, and the HUD's Esc that opens the glass), since Task 3's `moved` effect brings the window back on any landed move. So "Back from minimized", "Back from closed", "Forward again" and "The HUD works" pass on this PR's base (main at 353a9356) and `check-acceptance-red` refuses them. Each is marked `[holds]`: it pins a way back that already works, and stays in the pack so the lift cannot lose it. "And back from the glass" is unchanged and is red on the base. No step or expectation changes.
