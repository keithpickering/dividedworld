-- Acceptance for Task 1 of docs/plans/2027-01-01-whats-happening-plan.md: presence knows more places.
-- One file, one case: it raises an exception when a check fails. What already works is in 1060-presence-places.holds.acceptance.sql.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when undefined_function then raise; when others then return true; end $$;

do $$
declare
  ann uuid := tests.account('pp-ann');
  a uuid := tests.character(ann, 'Pp Ann');
  t uuid := tests.thread('Pp places');
  gen uuid := (select board from threads where id = t);
  kind text;
  sent uuid;
  got jsonb;
  kept jsonb;
begin
  foreach kind in array array['profile', 'search', 'new', 'online', 'elsewhere'] loop
    delete from presence where character = a;
    sent := gen_random_uuid();
    perform tests.become(ann);
    got := here(kind, sent, a);
    perform tests.unbecome();
    perform pg_temp.expect(got = '{"names": [], "others": 0}'::jsonb, kind || ': here answers no names and no others: ' || coalesce(got::text, 'null'));
    perform pg_temp.expect((select count(*) from presence where character = a) = 1, kind || ': here leaves one presence row for the mask');
    select to_jsonb(p) into kept from presence p where p.character = a;
    perform pg_temp.expect(kept ->> 'place_kind' = kind and kept ->> 'place' is null and kept ->> 'board' is null, kind || ': the row is of that kind, with no place and no board: ' || kept::text);
    perform pg_temp.expect(position(sent::text in kept::text) = 0, kind || ': a place sent with it is stored nowhere: ' || kept::text);

    -- A real thread or board sent as the place is not kept either, and lights no box.
    perform tests.become(ann);
    perform here(kind, t, a);
    perform tests.unbecome();
    select to_jsonb(p) into kept from presence p where p.character = a;
    perform pg_temp.expect(position(t::text in kept::text) = 0 and position(gen::text in kept::text) = 0, kind || ': a thread sent with it is stored nowhere: ' || kept::text);

    perform tests.become(ann);
    perform pg_temp.expect(presence_box('index', null) -> 'names' @> jsonb_build_array(jsonb_build_object('id', a)), kind || ': the index''s box names the mask');
    perform pg_temp.expect(not (presence_box('board', gen) -> 'names' @> jsonb_build_array(jsonb_build_object('id', a))), kind || ': no board''s box names the mask');
    perform pg_temp.expect(not (presence_box('thread', t) -> 'names' @> jsonb_build_array(jsonb_build_object('id', a))), kind || ': no thread''s box names the mask');
    perform tests.unbecome();
  end loop;
end $$;

do $$
declare
  ann uuid := tests.account('pp-move-ann');
  a uuid := tests.character(ann, 'Pp Mover');
  t uuid := tests.thread('Pp move');
  began timestamptz := now() - interval '2 minutes';
  row presence%rowtype;
begin
  perform tests.become(ann);
  perform here('thread', t, a);
  perform tests.unbecome();
  update presence set online_since = began, place_since = began, seen_at = now() - interval '1 minute' where character = a;
  perform tests.become(ann);
  perform here('elsewhere', null, a);
  perform tests.unbecome();
  select * into row from presence where character = a;
  perform pg_temp.expect(row.place_kind = 'elsewhere' and row.online_since = began, 'moving from a thread to elsewhere keeps when the mask came online: ' || to_jsonb(row)::text);
  perform pg_temp.expect(row.place_since > began, 'moving from a thread to elsewhere restarts the time at this place: ' || to_jsonb(row)::text);
end $$;

do $$
declare
  ann uuid := tests.account('pp-hide-ann');
  a uuid := tests.character(ann, 'Pp Hidden');
  kind text;
begin
  insert into presence_hidden (character) values (a);
  foreach kind in array array['profile', 'search', 'new', 'online', 'elsewhere'] loop
    perform tests.become(ann);
    perform here(kind, null, a);
    perform tests.unbecome();
    perform pg_temp.expect(not exists (select 1 from presence where character = a), kind || ': a hidden mask leaves no row');
  end loop;
end $$;

do $$
declare
  ann uuid := tests.account('pp-bad-ann');
  a uuid := tests.character(ann, 'Pp Refused');
begin
  perform tests.become(ann);
  perform pg_temp.expect(pg_temp.refused(format('select here(%L, null, %L)', 'room', a)), 'a kind that is none of the eight is refused');
  perform pg_temp.expect(pg_temp.refused(format('select here(%L, null, %L)', 'duty', a)), 'duty is not a kind here takes');
  perform pg_temp.expect(pg_temp.refused(format('select here(null, null, %L)', a)), 'no kind at all is refused');
  perform tests.unbecome();
  perform pg_temp.expect(not exists (select 1 from presence where character = a), 'a refused kind leaves no row');
end $$;
