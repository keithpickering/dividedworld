-- Acceptance: pool.reactions in the setting's check (Task 8; supabase/migrations/1160_pool_reactions_setting.sql).

do $$
declare
  pool jsonb := '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "pitchesWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 6, "perSession": 10}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}';
  v jsonb;
begin
  -- Holds before the build: a pool row with no `reactions` is fine.
  if setting_pool(pool) is not null then raise exception 'setup: a pool row with no reactions has a problem: %', setting_pool(pool); end if;
  foreach v in array array['true', 'false']::jsonb[] loop
    if setting_pool(pool || jsonb_build_object('reactions', v)) is not null then
      raise exception 'setting_pool has a problem with reactions %: %', v, setting_pool(pool || jsonb_build_object('reactions', v));
    end if;
  end loop;
  foreach v in array array['"yes"', '1']::jsonb[] loop
    if setting_pool(pool || jsonb_build_object('reactions', v)) is null then raise exception 'setting_pool takes reactions %', v; end if;
  end loop;
end $$;
