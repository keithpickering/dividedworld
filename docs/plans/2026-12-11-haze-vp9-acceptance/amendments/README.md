# Amendments

01 tools/haze-motion-codecs.acceptance.test.ts (Task 1): `vp9CodecFor(400, 300, 24)` is level 20, not 21, by the plan's own level table: 120,000 pixels ≤ 122,880, 2,880,000 samples a second ≤ 4,608,000, and 400 ≤ 960. The plan's call table and the test said 21; only that expected value changes.
