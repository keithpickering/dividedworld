# Amendments

01 tools/rehearse/trial.acceptance.test.ts (Task 7): one expected value was miscounted. The test gives each setup five pairs, of which it wins 1, 2, 3 and 4, and by the plan's Spec `losses` is a setup's pairs less its wins and ties, so the losses are 4, 3, 2 and 1, where the test said 3, 2, 1 and 0. Nothing else changes.
