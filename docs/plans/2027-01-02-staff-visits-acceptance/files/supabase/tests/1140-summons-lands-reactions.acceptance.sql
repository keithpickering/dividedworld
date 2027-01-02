-- Acceptance: the minute's tick wakes for a reaction due to land (Task 4; supabase/migrations/1140_summons_lands_reactions.sql).

insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 6, "perSession": 10}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
  on conflict (key) do update set value = excluded.value;
-- The tick is the scheduler's: no API role executes it (0810), so it is called as this session.
create function pg_temp.tick() returns boolean language plpgsql as $$ begin return summons_tick(); end $$;
-- One waiting reaction due at `at_`, queued in a visit that is then moved into the past, so that no visit is open.
create function pg_temp.waiting(at_ timestamptz) returns void language plpgsql as $$
declare sess bigint; p uuid; kept integer;
begin
  p := tests.post(tests.character(tests.account('sl-ann'), 'Sl Annie'), tests.thread('Landing'), 'Soon.');
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'sl-one', now() - interval '1 hour', now() + interval '1 hour') returning id into sess;
  perform tests.become_service();
  execute 'select queue_staff_reactions($1, $2, $3)' into kept using 'sl-one', sess, jsonb_build_array(jsonb_build_object('act', p, 'kind', 'up', 'at', at_));
  perform tests.unbecome();
  perform pg_temp.expect(kept = 1, 'setup: the reaction was not queued');
  alter table staff_sessions disable trigger staff_sessions_no_update;
  update staff_sessions set starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' where id = sess;
  alter table staff_sessions enable trigger staff_sessions_no_update;
end $$;

do $$
begin
  perform pg_temp.expect(to_regprocedure('queue_staff_reactions(text,bigint,jsonb)') is not null, 'there is no queue_staff_reactions, so no reaction can wake summons_tick()');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Sl One', 'sl-one', 'persona', now());
  insert into staff_offices (staff, office, cause) values ('sl-one', 'member', 'seed');
  perform pg_temp.expect(pg_temp.tick() is false, 'setup: summons_tick() is true with nothing to do');
  begin
    perform pg_temp.waiting(now() + interval '30 seconds');
    perform pg_temp.expect(pg_temp.tick(), 'summons_tick() is not true for a reaction due in 30 seconds');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.waiting(now() - interval '10 minutes');
    perform pg_temp.expect(pg_temp.tick(), 'summons_tick() is not true for an overdue reaction');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.waiting(now() + interval '5 minutes');
    perform pg_temp.expect(pg_temp.tick() is false, 'summons_tick() is true for a reaction due only in 5 minutes');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
end $$;
