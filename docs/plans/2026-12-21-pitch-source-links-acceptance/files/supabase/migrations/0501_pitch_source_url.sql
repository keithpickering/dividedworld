-- STUB (docs/plans/2026-12-21-pitch-source-links-acceptance, Task 2): the bare column, with no check, no trigger change and no function changed, so that the
-- acceptance tests fail on what they assert and not on a missing column. The build replaces this file whole.

alter table staff_pitches add column source_url text;
