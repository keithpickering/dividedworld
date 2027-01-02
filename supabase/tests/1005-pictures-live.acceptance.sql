-- Acceptance for Task 5 of docs/plans/2027-01-01-picture-descriptions-plan.md, specs 10 to 12: a signed-in player may read
-- descriptions, an Act that shows a picture asks for one, and the job is scheduled.
do $$
declare
  player uuid := tests.account('pl-player');
  mask uuid := tests.character(player, 'Pl Mask');
  t uuid := tests.thread('Pictures');
  never constant text := 'https://never.example/x.png';
  waiting constant text := 'https://waiting.example/y.png';
  with_one uuid;
  without uuid;
  answered jsonb;
  f record;
  found_functions integer := 0;
  old_one uuid;
  old_edited uuid;
  old_twice uuid;
  asked uuid[];
  role_name text;
begin
  -- 11. A new post with a picture asks, an edit asks for the post it edits, a post without one does not.
  with_one := tests.post(mask, t, 'See [IMG]https://x.example/a.png[/IMG] here', now() - interval '2 minutes');
  if (select count(*) from picture_asks a where a.post = with_one) is distinct from 1 then
    raise exception '11: a post holding a picture has % asks, wanted 1', (select count(*) from picture_asks a where a.post = with_one);
  end if;
  without := tests.post(mask, t, 'Words alone, and img in them.', now() - interval '1 minute');
  if exists (select 1 from picture_asks a where a.post = without) then raise exception '11: a post without a picture added an ask'; end if;
  perform tests.act(mask, 'edit', t, '{"body": "Now [img]https://x.example/b.png[/img]"}', without);
  if (select count(*) from picture_asks a where a.post = without) is distinct from 1 then
    raise exception '11: an edit that adds a picture gave % asks for the edited post, wanted 1', (select count(*) from picture_asks a where a.post = without);
  end if;
  if (select count(*) from picture_asks) is distinct from 2 then raise exception '11: % asks in all, wanted 2', (select count(*) from picture_asks); end if;

  -- 10. A signed-in player may call picture_words; anon may not; neither may call the rest.
  perform pictures_read(1, gen_random_uuid(), mask, array[waiting]);
  perform tests.become(player);
  begin
    answered := picture_words(array[never]);
    if answered is distinct from '[]'::jsonb then raise exception '10: an address never posted gave %', answered; end if;
    answered := picture_words(array[waiting]);
    if answered is distinct from '[]'::jsonb then raise exception '10: a waiting address gave %', answered; end if;
  exception when insufficient_privilege then
    raise exception '10: a signed-in player may not call picture_words';
  end;
  perform tests.unbecome();
  perform tests.become_anon();
  begin
    perform picture_words(array[never]);
    raise exception '10: anon may call picture_words';
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
  for f in
    select p.oid, p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('pictures_asked', 'pictures_read', 'picture_claim', 'picture_described', 'picture_same', 'picture_failed')
  loop
    found_functions := found_functions + 1;
    if has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute') then
      raise exception '10: a player may call %', f.proname;
    end if;
  end loop;
  if found_functions <> 6 then raise exception '10: found % of the six other functions', found_functions; end if;

  -- 11. ask_old_pictures(): one ask for each post holding a picture, in its words or an edit of them, with none waiting, oldest first.
  delete from picture_asks where true;
  old_one := tests.post(mask, t, 'Old [Img]https://x.example/c.png[/Img]', now() - interval '3 days');
  old_edited := tests.post(mask, t, 'Old words.', now() - interval '2 days');
  perform tests.act(mask, 'edit', t, '{"body": "Old [img]https://x.example/d.png[/img]"}', old_edited, now() - interval '47 hours');
  old_twice := tests.post(mask, t, '[img]https://x.example/e.png[/img]', now() - interval '1 day');
  perform tests.act(mask, 'edit', t, '{"body": "Still [img]https://x.example/e.png[/img]"}', old_twice, now() - interval '23 hours');
  delete from picture_asks where true;
  perform ask_old_pictures();
  -- The two posts the checks above wrote hold pictures too, and are the newest.
  select array_agg(a.post order by a.n) into asked from picture_asks a;
  if asked is distinct from array[old_one, old_edited, old_twice, with_one, without] then
    raise exception '11: ask_old_pictures asked %, wanted %', asked, array[old_one, old_edited, old_twice, with_one, without];
  end if;
  delete from picture_asks a where a.post = old_one;
  perform ask_old_pictures();
  if (select count(*) from picture_asks) is distinct from 5 or (select count(distinct a.post) from picture_asks a) is distinct from 5 then
    raise exception '11: a second call left % asks, wanted one for each of 5 posts', (select count(*) from picture_asks);
  end if;
  foreach role_name in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(role_name, 'ask_old_pictures()', 'execute') then raise exception '11: % may call ask_old_pictures', role_name; end if;
  end loop;

  -- 12. The job runs every minute.
  if (select count(*) from cron.job j where j.jobname = 'kayfabb-pictures' and j.schedule = '* * * * *') is distinct from 1 then
    raise exception '12: kayfabb-pictures is not scheduled every minute';
  end if;
end $$;
