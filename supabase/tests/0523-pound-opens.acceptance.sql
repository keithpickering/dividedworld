-- The Pound, Task 16 (docs/plans/2026-12-21-the-pound-plan.md): the Pound's actions and reads are granted to signed-in players: the three actions, the page, the
-- placements, and a player's own letters and Pound rows. A visitor gets none of them.
--
-- Not decided by the Spec, so not asserted: anything about what the service may run.

do $$
declare
  g uuid := tests.account('po-g'); w uuid := tests.account('po-w');
  m uuid; n bigint; answer jsonb; f text; v text;
begin
  insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
  insert into wallets (account, balance) values (w, 500);
  m := tests.character(g, 'Po One', 'alpha', now() - interval '10 days');

  foreach f in array array['give_up(uuid)', 'reclaim(uuid)', 'write_letter(uuid, text, text)'] loop
    if not has_function_privilege('authenticated', f, 'execute') then raise exception 'authenticated cannot run %', f; end if;
    if has_function_privilege('anon', f, 'execute') then raise exception 'anon can run %', f; end if;
  end loop;
  if not has_function_privilege('authenticated', 'pound_page(timestamptz, uuid)', 'execute') then raise exception 'authenticated cannot run pound_page'; end if;
  if has_function_privilege('anon', 'pound_page(timestamptz, uuid)', 'execute') then raise exception 'anon can run pound_page'; end if;
  foreach v in array array['placements_public', 'my_letters', 'my_pound'] loop
    if not has_table_privilege('authenticated', v, 'select') then raise exception 'authenticated cannot read %', v; end if;
    if has_any_column_privilege('anon', v, 'select') then raise exception 'anon can read %', v; end if;
  end loop;

  -- ---- A player does it, as the API's role ----
  perform tests.become(g);
  answer := give_up(m);
  perform tests.unbecome();
  if answer -> 'act' ->> 'kind' is distinct from 'give_up' then raise exception 'give_up as authenticated: %', answer; end if;
  perform tests.become(w);
  answer := write_letter(m, 'beta', 'Mine, please.');
  if answer ->> 'letter' is null then raise exception 'write_letter as authenticated: %', answer; end if;
  select count(*) into n from my_letters;
  if n <> 1 then raise exception 'my_letters as the writer holds % rows', n; end if;
  if jsonb_array_length(pound_page() -> 'masks') <> 1 then raise exception 'pound_page as authenticated: %', pound_page(); end if;
  select count(*) into n from placements_public;
  if n <> 0 then raise exception 'placements_public before any adoption'; end if;
  perform tests.unbecome();
  perform tests.become(g);
  select count(*) into n from my_letters;
  if n <> 0 then raise exception 'the giver reads another player''s letter'; end if;
  select count(*) into n from my_pound;
  if n <> 1 then raise exception 'my_pound as the giver holds % rows', n; end if;
  answer := reclaim(m);
  if answer -> 'waits' is distinct from 'true'::jsonb then raise exception 'reclaim as authenticated: %', answer; end if;
  perform tests.unbecome();
end $$;
