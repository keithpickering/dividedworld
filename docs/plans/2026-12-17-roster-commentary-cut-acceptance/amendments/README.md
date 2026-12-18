# Amendments

01 engine/system/roster.commentary-cut.acceptance.test.ts (Task 1): "an exclamation or a question mark ends a sentence too" put its `?` and `!` after sentence 9, at characters 335 and 333, so sentence 10 still ends within 400 (at 371 and 369) and is the right cut; the case's own precondition `next > 400` failed before the code was reached. The `?` and `!` now follow sentence 10 (ending at 371 and 369), with sentence 11 ending past 400 (407 and 405), so the mark is the last sentence end that fits. What the case asserts is unchanged.
