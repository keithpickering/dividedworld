-- You Were Saying?'s words land in pieces (docs/plans/2026-12-24-old-voice-pieces-design.md, sections 3.1 to 3.5; Task 1 of the plan beside it).
--
-- A cast was written in one worker's memory: the platform ended the worker in the middle of a long one, the words were lost, and the job stayed
-- claimed for five minutes. The queue's row now holds the words so far, saved piece by piece, so a worker that dies loses at most one call. A claim
-- lasts two minutes and is renewed by each piece; `attempts` stays the claim's number and `tries` counts the claims since the last piece, so only a
-- crash adds up. The trigger that queues a cast also starts the `write` function at the commit (kick_writer), so `act` calls no model. A claim
-- takes a bound on the jobs held at once on the whole board, since the model answers one request at a time. No Act is changed: the row changes
-- during play and goes when the text is finished.
--
-- Copied from their latest definitions: kick_writer from kick_outbox (0490); card_writes_enqueue (0149, never re-created);
-- claim_card_writes (0532), dropped and made again with `at_once`, so a worker deployed before this calls it with the arguments it knows;
-- renew_card_write (0354, never re-created); finish_card_write (0149, never re-created), whose event now goes through broadcast_later (0490), so it
-- starts the outbox's drain; post_tails (0532).
--
-- Jobs waiting when this lands: every new column has a default, `progress_at` is set by the next claim, and a claim an old worker holds runs out as
-- it was made, or two minutes after the worker next renews it; its finish is taken as before.
-- Ways out: a tail being written ends at its length or when its quiet time runs out (the writer), by an edit (which starts it over, here), by the
-- author's clear (save_card_piece answers 'over') or by an admin's end (a save is 'lost' and the next claim drops the job). A claim whose worker
-- died runs out by itself, and the minute job takes the job up.
-- Masks: the words, the event and its timing come from the play, the post and the server's speed; the row and the event say nothing of who cast it
-- beyond what the play's Act shows, and every caller of post_tails is answered alike.

alter table card_writes
  -- The words so far of the version the job is for, and when they last grew (from the first claim, until a piece lands).
  add column sofar text check (char_length(sofar) between 1 and 4000),
  add column progress_at timestamptz,
  -- The claims since the last piece: a saved piece sets it to 0 and a claim given back takes its own off, so only a crash adds up.
  add column tries integer not null default 0 check (tries >= 0),
  -- How often the voice stopped by itself (engine setting cardWriteTopUps), and whether the next words open a new paragraph.
  add column stops integer not null default 0 check (stops >= 0),
  add column opens boolean not null default false;

-- kick_outbox (0490) for the writer: once a transaction, sent only if it commits, and never failing the write it rides on. The function's own limit is
-- 150 seconds, and so is the request's; the function answers at once and writes afterwards (supabase/functions/write/handler.ts), since pg_net sends
-- nothing else while a request of its batch is open.
create function kick_writer() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  base text;
  secret text;
begin
  select (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_functions_url'),
         (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_jobs_key')
    into base, secret;
  if base is null or secret is null then return; end if;
  if coalesce(current_setting('kayfabb.writer_kicked', true), '') = 'on' then return; end if;
  perform set_config('kayfabb.writer_kicked', 'on', true);
  perform net.http_post(
    url := base || '/functions/v1/write',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
exception when others then
  raise warning 'kick_writer: % (%)', sqlerrm, sqlstate;
end $$;
revoke execute on function kick_writer() from public, anon, authenticated, service_role;

-- A cast starts the writer; an edit does not, since its settle wait has not passed (the minute job takes it). An edit starts the words over.
create or replace function card_writes_enqueue() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  settle integer := coalesce(((select s.value from settings s where s.key = 'cardWriteSettleSeconds') #>> '{}')::integer, 30);
begin
  if new.kind = 'card' then
    if coalesce(new.payload ->> 'reach', 'post') = 'post' and not (new.payload ? 'caught')
       and exists (select 1 from card_kinds k where k.key = new.payload ->> 'card' and k.writes) then
      insert into card_writes (play, post, version, not_before) values (new.id, new.target_act_id, post_version(new.target_act_id), clock_timestamp());
      perform kick_writer();
    end if;
  else
    -- A settling begins at the first edit since the job was last claimed (a job that has been claimed has `attempts` above 0, and an edit
    -- resets it) and the wait is cut at five settle waits from there.
    insert into card_writes (play, post, version, not_before, settling_since)
    select p, new.target_act_id, new.id, clock_timestamp() + make_interval(secs => settle), clock_timestamp() from live_writing_plays(new.target_act_id) p
    on conflict (play) do update set version = excluded.version, queued_at = clock_timestamp(), attempts = 0, claimed_until = null,
      sofar = null, progress_at = null, tries = 0, stops = 0, opens = false,
      settling_since = case when card_writes.attempts > 0 or card_writes.settling_since is null then clock_timestamp() else card_writes.settling_since end,
      not_before = least(excluded.not_before,
        case when card_writes.attempts > 0 or card_writes.settling_since is null then clock_timestamp() else card_writes.settling_since end + make_interval(secs => settle * 5));
  end if;
  return null;
end $$;

-- claim_card_writes (0532). Dropped first, so there is one function of the name: a call with one or two arguments finds this one.
drop function claim_card_writes(integer, uuid);
CREATE FUNCTION public.claim_card_writes(most integer, only_post uuid DEFAULT NULL::uuid, at_once integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  nearby integer := coalesce((((select s.value from settings s where s.key = 'pool') ->> 'chatterThreadPosts'))::integer, 8);
  claimed jsonb;
  room integer := greatest(claim_card_writes.most, 0);
begin
  delete from card_writes w where w.play in (
    select x.play from card_writes x where card_ended(x.play) and (claim_card_writes.only_post is null or x.post = claim_card_writes.only_post) for update skip locked);
  -- A bound on the jobs held at once, over the whole board: one bounded claim at a time, so the count of the held and the claim see one queue.
  -- The lock ends with the transaction, and each statement after it reads what the claim before it committed.
  if claim_card_writes.at_once is not null then
    perform pg_advisory_xact_lock(hashtextextended('kayfabb.card_write_claim', 0));
    room := least(room, greatest(claim_card_writes.at_once - (select count(*) from card_writes h where h.claimed_until > clock_timestamp())::integer, 0));
  end if;
  with picked as materialized (
    select c.play from card_writes c join acts a on a.id = c.play
    where (c.claimed_until is null or c.claimed_until < clock_timestamp()) and c.not_before <= clock_timestamp() and not card_ended(c.play)
      and (claim_card_writes.only_post is null or c.post = claim_card_writes.only_post)
      and not exists (select 1 from card_writes e join acts ea on ea.id = e.play
                      where e.post = c.post and e.play <> c.play and not card_ended(e.play) and (ea.created_at, ea.id) < (a.created_at, a.id))
    order by c.queued_at, c.play limit room for update of c skip locked
  ), taken as (
    update card_writes w set claimed_until = clock_timestamp() + interval '2 minutes', attempts = w.attempts + 1, tries = w.tries + 1,
      progress_at = coalesce(w.progress_at, clock_timestamp()), version = post_version(w.post)
    from picked where w.play = picked.play
    returning w.play, w.post, w.version, w.attempts, w.queued_at, w.sofar, w.stops, w.opens, w.tries, w.progress_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'play', t.play, 'version', t.version, 'post', t.post, 'thread', pa.thread, 'attempts', t.attempts,
      'card', pl.payload ->> 'card', 'config', coalesce(pl.payload -> 'config', '{}'::jsonb), 'tokens', (pl.payload ->> 'tokens')::integer,
      'sofar', t.sofar, 'stops', t.stops, 'opens', t.opens, 'tries', t.tries,
      'quietMs', greatest(floor(extract(epoch from clock_timestamp() - t.progress_at) * 1000), 0)::bigint, 'cleared', effect_cleared(t.play, t.version),
      'author', ch.name, 'body', own_words(case when version_hidden(v.id, pa.id) then null else v.payload ->> 'body' end, act_forged(v.payload)), 'title', th.title,
      'before', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'body', x.body) order by x.seq), '[]'::jsonb)
                 from (select n.seq, cn.name,
                              own_words(cur.payload ->> 'body', act_forged(cur.payload)) as body
                       from acts_public n join acts na on na.id = n.id join characters_public cn on cn.id = n.character
                       cross join lateral (select case when n.hidden then null else coalesce((select e.payload from acts e where e.kind = 'edit' and e.target_act_id = n.id order by e.created_at desc, e.id desc limit 1), na.payload) end as payload) cur
                       where n.thread = pa.thread and post_kind(n.kind) and n.seq < pa.seq
                       order by n.seq desc limit greatest(nearby, 0)) x),
      'earlier', (select coalesce(jsonb_agg(jsonb_build_object('play', q.id, 'text', q.text) order by q.created_at, q.id), '[]'::jsonb)
                  from (select ea.id, ea.created_at,
                          coalesce((select x.text from card_texts x where x.play = ea.id and x.version = t.version and x.text is not null and not version_hidden(x.version, t.post)),
                                   (select x.text from card_texts x where x.play = ea.id and x.text is not null and not version_hidden(x.version, t.post) order by x.created_at desc, x.id desc limit 1)) as text
                        from live_writing_plays(t.post) lp join acts ea on ea.id = lp
                        where (ea.created_at, ea.id) < (pl.created_at, pl.id)) q
                  where q.text is not null)
    ) order by t.queued_at, t.play), '[]'::jsonb) into claimed
  from taken t
  join acts pl on pl.id = t.play
  join acts pa on pa.id = t.post
  join characters ch on ch.id = shown_author(pa.id, pa.character)
  join threads th on th.id = pa.thread
  join acts v on v.id = t.version;
  return claimed;
end $function$;
revoke execute on function claim_card_writes(integer, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function claim_card_writes(integer, uuid, integer) to service_role;

-- renew_card_write (0354), for the two-minute claim. create or replace keeps its grants, as below.
create or replace function renew_card_write(play uuid, version uuid, attempts integer) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  kept uuid;
begin
  update card_writes w set claimed_until = clock_timestamp() + interval '2 minutes'
  where w.play = renew_card_write.play and w.version = renew_card_write.version and w.attempts = renew_card_write.attempts
    and w.claimed_until is not null and w.claimed_until >= clock_timestamp()
  returning w.play into kept;
  return kept is not null;
end $$;

-- Saves a piece for the worker that holds the claim: the words so far with more after them (or the very same words, which keeps the stops and the
-- opening and renews the claim, but is no growth and tells nothing). The claim is the play, the version and the attempts, live, and the play not over;
-- otherwise 'lost' and nothing changes. 'over' is a save of a play its author has cleared for this version: the words are kept and the writing ends.
-- The thread is told in words of the play and the version alone, as a finish tells it.
create function save_card_piece(play uuid, version uuid, attempts integer, sofar text, stops integer, opens boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  job card_writes%rowtype;
  grew boolean;
begin
  -- The row's lock: a claim passes the row over, and an edit or a finish waits for this save and then has the last word.
  select * into job from card_writes w where w.play = save_card_piece.play for no key update;
  if job.play is null or job.version is distinct from save_card_piece.version or job.attempts is distinct from save_card_piece.attempts
     or job.claimed_until is null or job.claimed_until < clock_timestamp() or card_ended(job.play) then
    return 'lost';
  end if;
  if save_card_piece.sofar is null or (job.sofar is not null and not starts_with(save_card_piece.sofar, job.sofar)) then
    raise exception 'the words so far only grow' using errcode = '22023';
  end if;
  grew := save_card_piece.sofar is distinct from job.sofar;
  update card_writes w set sofar = save_card_piece.sofar, stops = save_card_piece.stops, opens = save_card_piece.opens, tries = 0,
    claimed_until = clock_timestamp() + interval '2 minutes', progress_at = case when grew then clock_timestamp() else w.progress_at end
  where w.play = job.play;
  if grew then
    perform broadcast_later('thread:' || (select a.thread from acts a where a.id = job.play), 'card_text', jsonb_build_object('play', job.play, 'version', job.version));
  end if;
  return case when effect_cleared(job.play, job.version) then 'over' else 'on' end;
end $$;

-- Gives a claim back, so the job can be claimed again after `wait` seconds, and takes the claim's own try off. False, changing nothing, where the
-- claim is not the caller's: another's, run out, or given back already.
create function release_card_write(play uuid, version uuid, attempts integer, wait integer default 0) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  kept uuid;
begin
  update card_writes w set claimed_until = null, tries = greatest(w.tries - 1, 0), not_before = clock_timestamp() + make_interval(secs => greatest(release_card_write.wait, 0))
  where w.play = release_card_write.play and w.version = release_card_write.version and w.attempts = release_card_write.attempts
    and w.claimed_until is not null and w.claimed_until >= clock_timestamp()
  returning w.play into kept;
  return kept is not null;
end $$;

-- Whether a job could be claimed now (the claim's own test, without its bound), and where one could, a fresh worker is asked for. A worker too old
-- to start a call hands on by this.
create function pass_card_writes() returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (
    select 1 from card_writes c join acts a on a.id = c.play
    where (c.claimed_until is null or c.claimed_until < clock_timestamp()) and c.not_before <= clock_timestamp() and not card_ended(c.play)
      and not exists (select 1 from card_writes e join acts ea on ea.id = e.play
                      where e.post = c.post and e.play <> c.play and not card_ended(e.play) and (ea.created_at, ea.id) < (a.created_at, a.id))
  ) then
    return false;
  end if;
  perform kick_writer();
  return true;
end $$;
revoke execute on function save_card_piece(uuid, uuid, integer, text, integer, boolean), release_card_write(uuid, uuid, integer, integer), pass_card_writes() from public, anon, authenticated;
grant execute on function save_card_piece(uuid, uuid, integer, text, integer, boolean), release_card_write(uuid, uuid, integer, integer), pass_card_writes() to service_role;

-- finish_card_write (0149).
create or replace function finish_card_write(play uuid, version uuid, text text, failed text, call bigint default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  k acts%rowtype;
  made bigint;
  refund jsonb := null;
begin
  if (finish_card_write.text is null) = (finish_card_write.failed is null) then
    raise exception 'a finish is a text or a failure, one of the two' using errcode = '22023';
  end if;
  select * into k from acts a where a.id = finish_card_write.play and a.kind = 'card';
  if not found then raise exception 'there is no such card play' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if finish_card_write.version is distinct from k.target_act_id and not exists (
       select 1 from acts e where e.id = finish_card_write.version and e.kind = 'edit' and e.target_act_id = k.target_act_id) then
    raise exception 'that is no version of the play''s post' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.card_write.' || k.id::text, 0));
  -- A play that is over (its write failed and was refunded, or an admin ended it while the worker held its claim) makes no text and refunds
  -- nothing: a late finish, a second worker after a reclaim, writes nothing.
  if card_ended(k.id) then return jsonb_build_object('written', false, 'refund', null, 'over', true); end if;
  insert into card_texts (play, version, text, failed, call)
  values (k.id, finish_card_write.version, finish_card_write.text, finish_card_write.failed, finish_card_write.call)
  on conflict on constraint card_texts_play_version_key do nothing returning id into made;
  delete from card_writes w where w.play = k.id and w.version = finish_card_write.version;
  if made is not null then
    perform broadcast_later('thread:' || k.thread, 'card_text', jsonb_build_object('play', k.id, 'version', finish_card_write.version));
    if finish_card_write.failed is not null and not exists (select 1 from card_writes w where w.play = k.id) then
      refund := refund_card_write(k.id);
    end if;
  end if;
  return jsonb_build_object('written', made is not null, 'refund', refund);
end $$;

-- post_tails (0532): a waiting row gives the words so far, none while its version is hidden.
CREATE OR REPLACE FUNCTION public.post_tails(posts uuid[])
 RETURNS TABLE(post uuid, play uuid, version uuid, text text, failed boolean, waiting boolean, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
begin
  if cardinality(posts) > 200 then raise exception 'tails are read for at most 200 posts at a time' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  return query
  with t as materialized (
    select u.id as post, k.id as play, x.version, x.text, (x.failed is not null) as failed, x.created_at as at, u.ord, kv.created_at as vat, k.created_at as pat
    from unnest(posts) with ordinality u(id, ord)
    join acts k on k.target_act_id = u.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post'
    join card_kinds ck on ck.key = k.payload ->> 'card' and ck.writes
    join card_texts x on x.play = k.id
    join acts kv on kv.id = x.version
  ), held as materialized (
    -- the versions with a text here that are hidden now, asked once for each version however many plays wrote for it (offset 0 keeps the test above the distinct)
    select d.version from (select distinct t.post, t.version from t where t.text is not null offset 0) d where version_hidden(d.version, d.post)
  )
  select r.post, r.play, r.version, r.text, r.failed, r.waiting, r.at
  from (
    select t.post, t.play, t.version, case when h.version is null then t.text end as text, t.failed, false as waiting, t.at, t.ord, t.vat, t.pat
    from t left join held h on h.version = t.version
    union all
    select w.post, w.play, w.version, case when w.sofar is not null and not version_hidden(w.version, w.post) then w.sofar end, false, true, null::timestamptz,
      u.ord, kv.created_at, k.created_at
    from unnest(posts) with ordinality u(id, ord)
    join card_writes w on w.post = u.id
    join acts k on k.id = w.play
    join acts kv on kv.id = w.version
    where not exists (select 1 from card_texts x where x.play = w.play and x.version = w.version) and not card_ended(w.play)
  ) r
  order by r.ord, r.vat, r.pat, r.play;
end $function$;
