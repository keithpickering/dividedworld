-- The models read what the board shows of a rewound post (docs/plans/2026-12-22-time-machine-moments-plan.md, Task 7).
-- extras_ids is 0456's, changed only for a post whose latest live rewind has a picture: its `play` rows are the picture's plays (rewind_view_of's test: took, and not ended by an admin), each with the state the picture kept, a wall's share as of
-- the point and a writing play's words for the version the rewind shows, then the live layers from the rewind on and a sprung back set at or before the point. Every other post answers as before, and so does every row of another part.
--
-- Ways out: no state is added; a rewind ends at its time or by an admin, as before.
-- Masks: extras_ids answers ids, states, words and counts, no character. post_extras_rows reads each play's Act through acts_public by the id named here, so a veil in force masks a picture's play as it does a live one. A picture's play gives no words where the version
-- shown is one an admin has hidden. Of what a picture keeps of a wall or a drive (rewind_layers.past) only the wall's covered count leaves.
-- Cost at a busy instance's scale: a picture's rows are read by the rewind's key, and each layer's play, ending and words by key; a wall gives its count and never its strokes, so its answer does not grow with its drawings.

-- extras_ids (0456), from its latest definition.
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
  -- the words a writing play made, as the page's tails (post_tails) show them to any reader: the text for the post's current version, else the latest text it has; a play that writes has a row for each version of its post, any other none
  left join lateral (select ct.text from card_texts ct where ct.play = x.play and ct.text is not null order by (ct.version = post_version(x.post)) desc, ct.created_at desc, ct.id desc limit 1) t on true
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
