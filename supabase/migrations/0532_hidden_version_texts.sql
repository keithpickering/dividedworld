-- A writing card's text for a version an admin has hidden is held back from every read that gives it out (issue #2515).
--
-- A text continues the words of the version it was written for, so it can repeat them. While that version is hidden (version_hidden, 0340: the
-- one test every other read of a version asks) its text is held, and it is given again if the version is unhidden. Nothing is deleted or
-- changed: card_texts keeps every row. Five functions give a text out, each here from its latest definition with that one condition added:
--   post_tails         to players: the row stays, with a null text. The page takes the post's current version from the newest row it is
--                      given, so a row left out would move the post back a version there. A null text that neither failed nor waits draws
--                      what no text draws: a play keeps the text it had for an earlier version, and History and a moment draw none.
--   extras_ids         to the models (post_extras, pool_read, patrol_sample, the digest): the fallback to a play's latest text passes over a
--                      held one. A rewind's picture already gave none for a hidden version (0527).
--   extras_layers      to the models: a play read by its id, and the layers of a kept moment.
--   digest_plays       to the models: the same fallback.
--   claim_card_writes  to the model that writes the next text: the texts of the plays before it on the post.
-- supabase/tests/0532-hidden-version-texts.sql holds the list of functions that read card_texts.
--
-- Ways out: no state is added. A held text comes back with an unhide, and an edit of the post has a text of its own written, as before.
-- Masks: which version of a post is hidden is public already (acts_public.hidden and payload_hidden, and the note in History), and it is all a
-- held row says. Every caller is answered alike, an admin included.
-- Cost at a busy instance's scale: version_hidden is one probe of conduct_decisions_post for a post no admin has decided on. post_tails, which
-- thread pages read, asks it once for each version of a post that has a text; the others once for each text of a play.

-- post_tails (0149, its settings 0368), from its latest definition.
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
    select w.post, w.play, w.version, null::text, false, true, null::timestamptz, u.ord, kv.created_at, k.created_at
    from unnest(posts) with ordinality u(id, ord)
    join card_writes w on w.post = u.id
    join acts k on k.id = w.play
    join acts kv on kv.id = w.version
    where not exists (select 1 from card_texts x where x.play = w.play and x.version = w.version) and not card_ended(w.play)
  ) r
  order by r.ord, r.vat, r.pat, r.play;
end $function$;

-- extras_ids (0527), from its latest definition.
CREATE OR REPLACE FUNCTION public.extras_ids(posts uuid[])
 RETURNS TABLE(post uuid, part text, act uuid, at timestamp with time zone, state jsonb, ver uuid, text text, covered double precision)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
 SET enable_seqscan TO 'off'
 SET enable_bitmapscan TO 'off'
 SET enable_sort TO 'off'
 SET enable_incremental_sort TO 'off'
AS $function$
begin
  if cardinality(extras_ids.posts) > 200 then raise exception 'ask for at most 200 posts at a time' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  return query
  with polls as materialized (
    select p.id as post, l.id as poll, l.created_at
    from unnest(extras_ids.posts) p(id)
    cross join lateral (select a.id, a.created_at from acts a where a.kind = 'poll' and a.target_act_id = p.id order by a.created_at desc, a.id desc limit 1) l
  ), closes as materialized (
    select pl.post, c.id
    from polls pl cross join lateral (select x.id from acts x where x.kind = 'poll_close' and x.target_act_id = pl.poll limit 1) c
  ), rw as materialized (
    select distinct on (r.post) r.post, r.play, r.played_at from post_rewind_plays(extras_ids.posts) r order by r.post, r.played_at desc, r.play desc
  ), rv as materialized (
    -- each post's deciding rewind, the point it names, the version that point shows, and whether it has a picture (0510)
    select rw.post, rw.play, rw.played_at, pt.point, v.id as ver, q.pictured
    from rw
    cross join lateral (select (k.payload ->> 'rewind_at')::timestamptz as point from acts k where k.id = rw.play) pt
    cross join lateral (select coalesce((select e.id from acts e where e.kind = 'edit' and e.target_act_id = rw.post and e.created_at <= pt.point order by e.created_at desc, e.id desc limit 1), rw.post) as id) v
    left join lateral (select true as pictured from rewind_pictures r where r.play = rw.play) q on true
    where pt.point is not null and exists (select 1 from acts o where o.id = rw.post and o.kind in ('post', 'spin'))
  )
  select pl.post, 'poll'::text, pl.poll, pl.created_at, null::jsonb, null::uuid, null::text, null::double precision from polls pl
  union all
  select c.post, 'close', c.id, null::timestamptz, null::jsonb, null::uuid, null::text, null::double precision from closes c
  union all
  select x.post, 'play', x.play, p.played_at, e.state, null::uuid, t.text, s.covered
  from post_play_ids(extras_ids.posts) x
  join play_post p on p.play = x.play
  left join rv on rv.post = x.post and rv.pictured
  left join effect_state e on e.play = x.play
  -- the words a writing play made, as the page's tails (post_tails) show them to any reader: the text for the post's current version, else the latest text it has of a version that is not hidden; a play that writes has a row for each version of its post, any other none
  left join lateral (select ct.text from card_texts ct where ct.play = x.play and ct.text is not null and not version_hidden(ct.version, x.post) order by (ct.version = post_version(x.post)) desc, ct.created_at desc, ct.id desc limit 1) t on true
  -- the share of a surface a play covers: the page's `covered` (the live draws' painted cells) over the grid's 100 x 100 cells (0317), a row for a surface card alone
  left join lateral (select sf.covered::double precision / 10000 as covered from surfaces sf where sf.play = x.play) s on true
  -- the plays the board draws as live layers (post_play_ids' first three arms: in force, or a sprung back whose lockout is live), not the stand-ins it also returns for the Lens; and never a back that has not sprung
  where ((p.over_at is null and (p.ends_at is null or p.ends_at > now())) or p.lock_until > now()) and (p.kind <> '' or p.sprung)
    -- under a picture, of the live layers only the rewind, what was played after it, and a back set at or before its point, which no picture holds (the board's rewoundOf)
    and (rv.play is null or p.played_at >= rv.played_at or (p.kind = '' and p.played_at <= rv.point))
  union all
  -- the picture's plays, as rewind_view_of reads them: each in the state it kept, a wall's share as of the point, and a writing play's words for the version shown, none where that version is hidden (the words continue it)
  select rv.post, 'play', l.layer, pp.played_at, l.state, null::uuid, t.text, (l.past ->> 'covered')::double precision / 10000
  from rv
  join rewind_layers l on l.play = rv.play
  cross join lateral (select p.played_at from play_post p where p.play = l.layer and p.took
                      and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = l.layer) offset 0) pp
  left join lateral (select ct.text from card_texts ct where ct.play = l.layer and ct.version = rv.ver and ct.text is not null and not version_hidden(rv.ver, rv.post) order by ct.created_at desc, ct.id desc limit 1) t on true
  where rv.pictured
  union all
  select rv.post, 'rewind', rv.play, rv.point, null::jsonb, rv.ver, null::text, null::double precision
  from rv;
end $function$;

-- extras_layers (0426), from its latest definition.
CREATE OR REPLACE FUNCTION public.extras_layers(via text, id uuid)
 RETURNS TABLE(layer uuid, state jsonb, text text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
 SET enable_seqscan TO 'off'
 SET enable_bitmapscan TO 'off'
 SET enable_sort TO 'off'
 SET enable_incremental_sort TO 'off'
AS $function$
  -- Gated: a layer comes back only if it is a card the board shows (acts_public gives it, and it landed) on a post the board shows (not hidden), so the id the digest role passes is never echoed with its words, and a secret ballot, an unsprung back
  -- or a play on a hidden post gives nothing, nor does the moment of an id that is no card the board shows (a set's) or no spin; and its words are read only for a layer that passed. Each probe is by id (a lateral subquery behind `offset 0`).
  select l.layer, l.state, (select ct.text from card_texts ct where ct.play = l.layer and ct.text is not null and not version_hidden(ct.version, k.target_act_id) order by ct.created_at desc, ct.id desc limit 1)
  from (
    -- the play itself, asked for by its id: not one whose write was refunded (the board shows no such play); a recorded moment's layers stay as the page shows them
    select extras_layers.id as layer, null::jsonb as state where extras_layers.via = 'play'
      and not exists (select 1 from card_write_refunds r where r.play = extras_layers.id)
    union all
    select l.layer, l.state from play_moment_layers l where extras_layers.via = 'play' and l.play = extras_layers.id
      and exists (select 1 from acts_public s where s.id = extras_layers.id and s.kind = 'card' and not (s.payload ? 'caught') and s.untaken is not true)
    union all
    select l.layer, l.state from spin_moment_layers l where extras_layers.via = 'spin' and l.spin = extras_layers.id
      and exists (select 1 from acts_public s where s.id = extras_layers.id and s.kind = 'spin' and s.hidden is not true)
  ) l
  cross join lateral (select v.target_act_id from acts_public v where v.id = l.layer and v.kind = 'card' and not (v.payload ? 'caught') offset 0) k
  cross join lateral (select 1 from acts_public pv where pv.id = k.target_act_id and pv.hidden is not true and pv.kind in ('post', 'spin', 'update') offset 0) pk
$function$;

-- digest_plays (0456), from its latest definition.
CREATE OR REPLACE FUNCTION public.digest_plays(since timestamp with time zone, until timestamp with time zone, most integer)
 RETURNS TABLE(play uuid, post uuid, drawn integer, played_at timestamp with time zone, card text, made_at timestamp with time zone, caster text, config jsonb, state jsonb, words text, covered double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
 SET enable_seqscan TO 'off'
 SET enable_bitmapscan TO 'off'
AS $function$
  select c.play, c.post, c.drawn, c.played_at,
         case when a.kind = 'card' then a.payload ->> 'card'
              else (select s.payload ->> 'card' from acts s where s.kind = 'spring' and s.target_act_id = c.post and s.payload ->> 'set' = c.play::text limit 1) end,
         a.created_at, cn.name, a.payload -> 'config', es.state, t.text, sf.covered
  from (select p.play, p.post, p.drawn, p.played_at from play_post p
        where p.played_at >= digest_plays.since and p.played_at < digest_plays.until and (p.kind <> '' or p.sprung)
        order by p.drawn desc, p.played_at desc, p.play desc) c
  cross join lateral (select v.id, v.kind, v.created_at, v.payload, v."character" from acts_public v where v.id = c.play and v.kind in ('card', 'set') and not (v.payload ? 'caught') and v.untaken is not true offset 0) a
  cross join lateral (select pv.thread from acts_public pv where pv.id = c.post and pv.hidden is not true and pv.kind in ('post', 'spin') offset 0) pk
  left join lateral (select cp.name from characters_public cp where cp.id = a."character") cn on true
  left join lateral (select e.state from effect_state e where e.play = c.play offset 0) es on true
  -- the words a writing play made, as the page's tails (post_tails) show them to any reader: the text for the post's current version, else the latest text it has of a version that is not hidden
  left join lateral (select ct.text from card_texts ct where ct.play = c.play and ct.text is not null and not version_hidden(ct.version, c.post) order by (ct.version = post_version(c.post)) desc, ct.created_at desc, ct.id desc limit 1) t on true
  -- the share of a surface a play covers: its `covered` (the live draws' painted cells) over the grid's 100 x 100 cells (0317), a row for a surface card alone
  left join lateral (select x.covered::double precision / 10000 as covered from surfaces x where x.play = c.play) sf on true
  where not exists (select 1 from unlisted_threads u where u.thread = pk.thread)
  limit digest_plays.most
$function$;

-- claim_card_writes (0393), from its latest definition.
CREATE OR REPLACE FUNCTION public.claim_card_writes(most integer, only_post uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  nearby integer := coalesce((((select s.value from settings s where s.key = 'pool') ->> 'chatterThreadPosts'))::integer, 8);
  claimed jsonb;
begin
  delete from card_writes w where w.play in (
    select x.play from card_writes x where card_ended(x.play) and (claim_card_writes.only_post is null or x.post = claim_card_writes.only_post) for update skip locked);
  with picked as materialized (
    select c.play from card_writes c join acts a on a.id = c.play
    where (c.claimed_until is null or c.claimed_until < clock_timestamp()) and c.not_before <= clock_timestamp() and not card_ended(c.play)
      and (claim_card_writes.only_post is null or c.post = claim_card_writes.only_post)
      and not exists (select 1 from card_writes e join acts ea on ea.id = e.play
                      where e.post = c.post and e.play <> c.play and not card_ended(e.play) and (ea.created_at, ea.id) < (a.created_at, a.id))
    order by c.queued_at, c.play limit greatest(claim_card_writes.most, 0) for update of c skip locked
  ), taken as (
    update card_writes w set claimed_until = clock_timestamp() + interval '5 minutes', attempts = w.attempts + 1, version = post_version(w.post)
    from picked where w.play = picked.play
    returning w.play, w.post, w.version, w.attempts, w.queued_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'play', t.play, 'version', t.version, 'post', t.post, 'thread', pa.thread, 'attempts', t.attempts,
      'card', pl.payload ->> 'card', 'config', coalesce(pl.payload -> 'config', '{}'::jsonb), 'tokens', (pl.payload ->> 'tokens')::integer,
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
