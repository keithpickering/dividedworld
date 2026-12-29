# Amendments

01 engine/system/talk-owned.acceptance.test.ts (Task 1): deleted. The owner decided that Opus decides alone (#2832, #2853), so the talk's prompts this file tests are gone.
02 supabase/functions/meet/meet-talk-owned.acceptance.test.ts (Task 1): deleted. The owner decided that Opus decides alone (#2832, #2853), so there is no talk to own up to. Its cases marked `[holds]` look for a sentence that is no longer in the code. That a meeting has no talk is tested by amendment 03 of `docs/plans/2026-12-28-staff-meeting-acceptance`.
03 tools/rehearse/second-trial.acceptance.test.ts (Task 1): deleted. The owner decided that Opus decides alone (#2832, #2853), so the second trial this file tests, which set a talk against no talk, is gone. Its case marked `[holds]` says the first trial's setups are unchanged, which amendment 04 of `docs/plans/2026-12-28-staff-meeting-acceptance` now holds to three.
