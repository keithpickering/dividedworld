-- STUB (acceptance pack, the time machine moments plan, Task 4): only the new column, which nothing fills, so the acceptance test fails on the behavior. The build replaces
-- this file with the real migration.
alter table rewind_layers add column if not exists past jsonb;
