-- The Pound, Task 6 (docs/plans/2026-12-21-the-pound-plan.md): the settlement's SQL names who held each mask and when it waited, applying accepts the holder at the
-- window's end, react refuses a player on the Acts of a mask they held when it was made or hold now, and the estimate names no account but the caller's.
--
-- Not decided by the Spec, so not asserted: the order of `away`; the SQLSTATE and words of apply_settlement's refusal; whether estimate_input's caller sees `before`.

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.ms(t timestamptz) returns bigint language sql as $$ select (extract(epoch from t) * 1000)::bigint $$;
create function pg_temp.who(input jsonb, mask uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(input -> 'characters') x where x ->> 'id' = mask::text $$;
create function pg_temp.react_as(who uuid, target uuid, through uuid) returns text language plpgsql as $$
declare why text;
begin
  perform tests.become(who);
  why := pg_temp.err(format('select react(%L, %L, %L)', target, through, 'up'));
  perform tests.unbecome();
  return why;
end $$;
create function pg_temp.away(mask jsonb) returns jsonb language sql as $$
  select case when mask ? 'away' then (select jsonb_agg(x order by (x ->> 'from')::bigint) from jsonb_array_elements(mask -> 'away') x) end $$;

do $$
declare
  a uuid := tests.account('sh-a'); b uuid := tests.account('sh-b'); c uuid := tests.account('sh-c'); d uuid := tests.account('sh-d');
  t uuid := tests.thread('Sh');
  ws timestamptz := '2026-03-01 00:00:00+00';
  we timestamptz := '2026-03-02 00:00:00+00';
  noon timestamptz := '2026-03-01 12:00:00+00';
  before_w timestamptz := '2026-02-27 00:00:00+00';
  m1 uuid; m2 uuid; m3 uuid; m4 uuid; m5 uuid; w1 uuid; w2 uuid; w3 uuid; w4 uuid; aown uuid; bown uuid; cown uuid;
  cause uuid; old_post uuid; new_post uuid; bliked uuid; input jsonb; mask jsonb; est jsonb; why text; stay uuid; x uuid; said jsonb;
begin
  cown := tests.character(c, 'Sh Cee', 'alpha', before_w);
  cause := tests.post(cown, t, 'cause', before_w);
  m1 := tests.character(a, 'Sh One', 'alpha', before_w);
  m2 := tests.character(a, 'Sh Two', 'alpha', before_w);
  m3 := tests.character(a, 'Sh Three', 'alpha', before_w);
  m4 := tests.character(a, 'Sh Four', 'alpha', before_w);
  m5 := tests.character(a, 'Sh Five', 'alpha', before_w);
  w1 := tests.character(d, 'Sh Waits', 'alpha', before_w);
  w2 := tests.character(d, 'Sh Waits Twice', 'alpha', before_w);
  w3 := tests.character(d, 'Sh Waits Late', 'alpha', before_w);
  w4 := tests.character(d, 'Sh Waited', 'alpha', before_w);
  aown := tests.character(a, 'Sh Ay', 'alpha', before_w);
  bown := tests.character(b, 'Sh Bee', 'alpha', before_w);
  foreach x in array array[m1, m2, m3, m4, m5, w1, w2, w3, w4] loop
    perform tests.post(x, t, 'In the window.', ws + interval '30 minutes');
  end loop;
  -- B reacts to a post of M2's before M2 is B's.
  bliked := tests.post(m2, t, 'B likes this.', ws + interval '40 minutes');
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at) values (bliked, bown, b, 'up', 1, ws + interval '1 hour');
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at) values (bliked, cown, c, 'up', 1, ws + interval '2 hours');

  perform move_mask(m1, b, cause, ws - interval '1 day');
  perform move_mask(m1, c, cause, we + interval '1 hour');
  perform move_mask(m2, b, cause, noon);
  perform move_mask(m3, b, cause, we);
  perform move_mask(m5, b, cause, ws - interval '1 day');
  perform move_mask(m5, c, cause, noon);

  -- ---- Stays and leaves ----
  insert into pound_stays (character, owner, class_key, act, at) values (w1, d, 'alpha', cause, ws - interval '2 days');
  insert into pound_stays (character, owner, class_key, act, at) values (w2, d, 'alpha', cause, ws + interval '1 hour') returning id into stay;
  insert into pound_leaves (stay, how, act, at) values (stay, 'reclaim', cause, ws + interval '2 hours');
  insert into pound_stays (character, owner, class_key, act, at) values (w2, d, 'alpha', cause, ws + interval '3 hours') returning id into stay;
  insert into pound_leaves (stay, how, act, at) values (stay, 'reclaim', cause, we + interval '1 hour');
  insert into pound_stays (character, owner, class_key, act, at) values (w3, d, 'alpha', cause, we);
  insert into pound_stays (character, owner, class_key, act, at) values (w4, d, 'alpha', cause, ws - interval '3 days') returning id into stay;
  insert into pound_leaves (stay, how, act, at) values (stay, 'reclaim', cause, ws - interval '2 days');

  -- ---- settlement_input ----
  input := settlement_input(ws, we);
  mask := pg_temp.who(input, m1);
  if mask ->> 'player' is distinct from b::text then raise exception 'M1''s player is not its holder at the window''s end: %', mask; end if;
  if mask -> 'before' is distinct from jsonb_build_array(jsonb_build_object('player', a, 'until', pg_temp.ms(ws - interval '1 day'))) then raise exception 'M1''s before: %', mask; end if;
  mask := pg_temp.who(input, m2);
  if mask ->> 'player' is distinct from b::text or mask -> 'before' is distinct from jsonb_build_array(jsonb_build_object('player', a, 'until', pg_temp.ms(noon))) then
    raise exception 'M2 moved at noon: %', mask;
  end if;
  mask := pg_temp.who(input, m3);
  if mask ->> 'player' is distinct from a::text or mask ? 'before' then raise exception 'a hold that began at window_end was named: %', mask; end if;
  mask := pg_temp.who(input, m5);
  if mask ->> 'player' is distinct from c::text or mask -> 'before' is distinct from jsonb_build_array(
       jsonb_build_object('player', a, 'until', pg_temp.ms(ws - interval '1 day')), jsonb_build_object('player', b, 'until', pg_temp.ms(noon))) then
    raise exception 'M5''s before is not its earlier holders, oldest first: %', mask;
  end if;
  mask := pg_temp.who(input, m4);
  if mask ->> 'player' is distinct from a::text or mask ? 'before' or mask ? 'away' then raise exception 'a mask that never moved or waited has a key for it: %', mask; end if;
  mask := pg_temp.who(input, w1);
  if pg_temp.away(mask) is distinct from jsonb_build_array(jsonb_build_object('from', pg_temp.ms(ws - interval '2 days'), 'to', null)) then raise exception 'a waiting mask''s away: %', mask; end if;
  mask := pg_temp.who(input, w2);
  if pg_temp.away(mask) is distinct from jsonb_build_array(
       jsonb_build_object('from', pg_temp.ms(ws + interval '1 hour'), 'to', pg_temp.ms(ws + interval '2 hours')),
       jsonb_build_object('from', pg_temp.ms(ws + interval '3 hours'), 'to', null)) then
    raise exception 'two stays, one left after the window: %', mask;
  end if;
  mask := pg_temp.who(input, w3);
  if mask ? 'away' then raise exception 'a stay that began at window_end was named: %', mask; end if;
  mask := pg_temp.who(input, w4);
  if pg_temp.away(mask) is distinct from jsonb_build_array(jsonb_build_object('from', pg_temp.ms(ws - interval '3 days'), 'to', pg_temp.ms(ws - interval '2 days'))) then raise exception 'a stay over before the window: %', mask; end if;
  if not exists (select 1 from jsonb_array_elements(input -> 'reactions') r where r ->> 'act' = bliked::text and r ->> 'player' = b::text) then
    raise exception 'B''s reaction from before B held the mask is gone';
  end if;

  -- ---- estimate_input names no account but the caller's (read before any settlement, so it covers the reactions above) ----
  est := estimate_input(b, now());
  if est is null then raise exception 'B has no estimate input'; end if;
  if position(a::text in est::text) > 0 or position(c::text in est::text) > 0 or position(d::text in est::text) > 0 then raise exception 'B''s estimate input names another account: %', est; end if;
  est := estimate_input(a, now());
  if position(b::text in est::text) > 0 or position(c::text in est::text) > 0 or position(d::text in est::text) > 0 then raise exception 'A''s estimate input names another account: %', est; end if;

  -- ---- react: held now, or held when the Act was made ----
  perform move_mask(m4, b, cause, ws);
  old_post := tests.post(m4, t, 'Before it was B''s.', ws - interval '1 hour');
  new_post := tests.post(m4, t, 'After it was B''s.', ws + interval '1 hour');
  why := pg_temp.react_as(a, old_post, aown);
  if why is null or why not like '%your characters cannot react to each other%' then raise exception 'A reacted to the old post of a mask A held when it was made: %', coalesce(why, 'taken'); end if;
  why := pg_temp.react_as(b, old_post, bown);
  if why is null or why not like '%your characters cannot react to each other%' then raise exception 'B reacted to an old post of a mask B holds: %', coalesce(why, 'taken'); end if;
  why := pg_temp.react_as(b, new_post, bown);
  if why is null or why not like '%your characters cannot react to each other%' then raise exception 'B reacted to B''s own new post: %', coalesce(why, 'taken'); end if;
  why := pg_temp.react_as(a, new_post, aown);
  if why is not null then raise exception 'A could not react to a post B makes with the mask: %', why; end if;

  -- ---- apply_settlement ----
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L)', ws, we, jsonb_build_array(jsonb_build_object('character', m1, 'player', c, 'amount', 100, 'reason', 'alpha.cheered'))));
  if why is null then raise exception 'an entry for the holder now, who did not hold at the window''s end, was applied'; end if;
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L)', ws, we, jsonb_build_array(jsonb_build_object('character', m2, 'player', a, 'amount', 100, 'reason', 'alpha.cheered'))));
  if why is null then raise exception 'an entry for a player who no longer held at the window''s end was applied'; end if;
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L)', ws, we, jsonb_build_array(jsonb_build_object('character', m3, 'player', b, 'amount', 100, 'reason', 'alpha.cheered'))));
  if why is null then raise exception 'an entry for a hold that began at window_end was applied'; end if;
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L)', ws, we, jsonb_build_array(
    jsonb_build_object('character', m1, 'player', b, 'amount', 100, 'reason', 'alpha.cheered'),
    jsonb_build_object('character', m3, 'player', a, 'amount', 100, 'reason', 'alpha.cheered'))));
  if why is not null then raise exception 'entries for the holders at the window''s end, since moved, were refused: %', why; end if;
  if (select account from ledger where character = m1) is distinct from b or (select account from ledger where character = m3) is distinct from a then
    raise exception 'the ledger paid another account';
  end if;
end $$;
