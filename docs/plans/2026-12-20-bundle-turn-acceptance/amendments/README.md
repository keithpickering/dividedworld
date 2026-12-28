# Amendments

01 engine/system/bundle-turn.acceptance.test.ts (Task 1): the owner's answer on PR #2229. No bundle is offered either where the bank is short or where `bundleMostParts` is under two, so the successor-only ask no longer gives the bank as the reason: "They leave fewer than two moves in your bank, so there is no bundle this meeting." becomes "There is no bundle this meeting." Only those words change.
02 engine/rehearsal/bundle-turn-report.acceptance.test.ts (Task 3): the owner's answer on PR #2229, for the same reason: the report's line for a skipped turn becomes "Skipped: no bundle could be offered, so the turn was not asked." Only those words change.
