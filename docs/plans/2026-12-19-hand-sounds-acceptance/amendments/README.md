# Amendments

01 engine/ui/frame/hand-ticks.acceptance.test.tsx (Task 5): the deal's ticks are dropped by design when their timer fires more than 60 ms late, so on a loaded machine (CI's mutation run) the real clock dropped the opening's first tick; the Frame cases now run on the test's own fake clock, with every assertion unchanged.
