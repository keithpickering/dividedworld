# Amendments

01 engine/ui/frame/hand-ticks.acceptance.test.tsx (Task 5): the deal's ticks are dropped by design when their timer fires more than 60 ms late, so on a loaded machine (CI's mutation run) the real clock dropped the opening's first tick; the Frame cases now run on the test's own fake clock, with every assertion unchanged.
02 engine/ui/glass/cues.card.acceptance.test.ts (Task 1): the table may grow past the cards: their two names are held at their places, not at its end (docs/plans/2026-12-20-press-and-landing-sounds-design.md, section 2)
