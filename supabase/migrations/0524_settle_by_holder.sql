-- The settlement, the estimate and `react` ask who held a mask at the time of what they read (docs/plans/2026-12-21-the-pound-plan.md, Task 6; design docs/plans/2026-12-21-the-pound-design.md, sections 2 and 4). A mask can move
-- (move_mask, 0514) and wait in the Pound (pound_stays, 0514); nothing does either yet, and every answer for a mask that never did is what it was. Each function replaced here is copied whole from its latest definition on main, named
-- below (taken from a replayed database), with only the change named.
--
--   1. same_hand             new: whether whoever held one mask at a moment is the hand behind an earlier Act of another: they held that Act's mask when it was made, or at that moment. engine/rules/settle.ts asks the same (sameHand, isOwn).
--   2. settlement_input (0417) a character's `player` is who held it at the last instant before the window's end; `before` (its earlier holders) and `away` (its time in the Pound) are sent only where it has any. The debates ask same_hand where
--                            they compared two owners now. Every stretch of a mask is read once and joined to the reactions. New: `unsettled`, the spans no window settled (issue #2330).
--   3. estimate_input (0405) the caller's masks are those they held at the window's end. An earlier holder is a key of that one mask's, or the caller; it reads the caller's own stretches and no one else's. A mask the caller held and lost, and reacted
--                            through or to in the window, is named with a key for its player.
--   4. apply_settlement (0516) an entry's player is who held its character at the last instant before the window's end; crowd pay's checks read each Act's and each reaction's holder at its own time. The duels and the rest are as they were.
--   5. react (0489)          a player is refused on the Acts of a character they held when the Act was made, as well as of one they hold now.
--
-- Grants: same_hand to no one (the functions here run as their owner). A replaced function keeps the grants it had.
-- Locks: none new.
-- Ways out: no new state. A reaction whose stored account is not its mask's holder in its millisecond is left out of settlement_input and of the checks of crowd pay, so it can never stop a settlement; the estimate counts it as another player's. That is one left in a move's own millisecond, or while the move's transaction ran (move_mask's `at` is when it began).
-- Masks: settlement_input answers service_role alone, for The System's own scoring. The estimate is computed from the caller's own stretches, never from who else held a mask, how many did or what else they hold; react's refusal, from the caller's own.
-- Busy instance: each mask in the input is one read of character_owners and one of pound_stays by key; a crowd-paid Act is at most reactionCap + 1 more probes. `unsettled` reads the settlements before the window, one for each.
-- Cost: no model call.

create function same_hand(of_mask uuid, made timestamptz, by_mask uuid, at timestamptz) returns boolean
language sql stable as $$
  select public.holder_at(same_hand.by_mask, same_hand.at) in (public.holder_at(same_hand.of_mask, same_hand.made), public.holder_at(same_hand.of_mask, same_hand.at))
$$;
revoke all on function same_hand(uuid, timestamptz, uuid, timestamptz) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.settlement_input(window_start timestamp with time zone, window_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with recursive
  -- The plays an admin ended before the window's end (Task 3): out of this window, with the votes on them. `<` as every other bound
  -- here is, so a card_end written at the instant window_end is after the window, as a vote written then is.
  ended as (select e.target_act_id as id from acts e where e.kind = 'card_end' and e.created_at < window_end),
  -- Every live Earn Gimmick play still up when the window opens, played before it (a play inside it is a window Act already): settle.ts boosts only with the play in the input, and an Earn play of an earlier window
  -- is still up in this one. Live is not ended by an admin, not caught, and ending after the window's start; found by creation time, a window of the longest Earn `lasts` before the window, and each comes with its post.
  earn_up as (
    select k.id, case when coalesce(k.payload ->> 'reach', 'post') = 'post' then k.target_act_id end as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.gimmick ->> 'kind' in ('earn', 'cushion')
      and k.created_at < window_start and k.created_at >= window_start - (select max(e.lasts) from card_kinds e where e.gimmick ->> 'kind' in ('earn', 'cushion'))
      and coalesce(k.payload ->> 'reach', 'post') in ('post', 'character') and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The System's own Acts (the reveal) are no character's, and nobody's to settle; a staff character's
  -- are The System's too (0043): staff earn nothing, and a card on a staff Act is nobody's to score.
  -- A gift (a donation) is no one's to settle (design, section 5): it earns nothing, is never counted as posting or in the halving, and is no one's reaction to count. It is left out here, of the window's Acts and of
  -- the reactions to one; `all_acts` leaves it out once more, since an Act a reaction touched is read whatever its kind.
  win_acts as (select * from acts a where a.created_at >= window_start and a.created_at < window_end and a.character is not null and a.kind <> 'donation' and a.kind not in ('poll', 'ballot', 'poll_close')
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  win_reactions as (select * from reactions r where r.created_at >= window_start and r.created_at < window_end and r.act not in (select id from ended)
                    and not exists (select 1 from acts d where d.id = r.act and d.kind = 'donation')),
  reacted as (select distinct act from win_reactions),
  -- ---- The debates the window reached (0390; docs/plans/2026-11-18-tweener-catalyst-design.md, section 1) ----
  -- The earliest a spark may be made for its debate to be followed: `debateDays` before the window opens, as engine/rules/settle.ts reads it.
  cutoff as (select window_start - make_interval(days => (setting('debateDays') #>> '{}')::integer) as at),
  -- The paid sparks (0398): a post that has a nonzero tallied sum for some reason (tallied_lines, the settlements that ended by the window's start, read by the `act` index) and that a reaction reached in the window, of any age, so a vote
  -- that moves on it takes back what was paid, however old the post is. A post the sums net to 0 on is no spark of this kind. The members of its debate are walked to below with no cutoff, as for any spark.
  paid_sparks as (
    select x.act as id from reacted x
    where exists (select 1 from tallied_lines l join settlements st on st.id = l.settlement where l.act = x.act and st.ends_at <= window_start group by l.reason having sum(l.amount) <> 0)),
  -- Walk up: from each window post or spin, through quote_refs (`act` to `quoted`, its primary key), to the posts it quotes and the posts those quote, none made before the cutoff, each earlier than the one that
  -- quotes it. `anc` is false for the window's own Acts and true for one reached by a quote. A node is a post or a spin that is in the input's terms (no staff, no System, no donation, not ended by an admin).
  -- Time-bounded below by the cutoff and above by the window's end (a window Act is made before it), and each step is a probe of quote_refs by `act` then of acts by its key: no step scans acts. The key probe is a lateral with `offset 0`, which fences it: left as a join, the planner read acts by time (acts_created) and filtered by key, 500 rows a step at 1,000 posts, a cost that grew as the square of a quote chain (the walks below do the same).
  up as (
    select a.id, a.created_at as at, a.kind, false as anc from win_acts a where a.kind in ('post', 'spin')
    union
    select b.id, b.created_at, b.kind, true
    from up u cross join lateral (
      select b.id, b.created_at, b.kind from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at >= (select at from cutoff) and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The sparks: a post made no earlier than the cutoff that a window Act quotes or sits under (a quote chain's ancestor; the origin of a spun thread with an Act in the window), or that a reaction reached in the window while it
  -- has a debate by the window's end (a quote or another player's spin made before it; one made after is no debate yet), so that a nod that moves after the debate has gone quiet still moves the refund: engine/rules/settle.ts reads a spark whose vote moved. The origin is read through the thread's own row (threads_origin's key).
  sparks as (
    select b.id, b.created_at as at, b.character, b.thread
    from (
      select u.id from up u where u.anc and u.kind = 'post'
      union select t.origin_act_id from win_acts a join threads t on t.id = a.thread where a.kind in ('post', 'spin') and t.origin_act_id is not null
      union select x.act from reacted x join acts sa on sa.id = x.act and sa.character is not null
        where exists (select 1 from quote_refs q cross join lateral (select * from acts where id = q.act offset 0) a where q.quoted = x.act and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (sa.created_at, sa.id)
                        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended))
           or exists (select 1 from acts sp join characters pc on pc.id = sp.character where sp.target_act_id = x.act and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= sa.created_at
                        and pc.staff is null and sp.id not in (select id from ended) and not same_hand(sa.character, sa.created_at, sp.character, sp.created_at))
      union select id from paid_sparks
    ) k cross join lateral (select b.* from acts b where b.id = k.id offset 0) b
    where b.kind = 'post' and b.character is not null and (b.created_at >= (select at from cutoff) or b.id in (select id from paid_sparks)) and b.created_at < window_end
      and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)),
  -- Walk up again from every spark, by whatever branch reached it (a spark reached as the origin of a spun thread or by a reaction has no ancestor in `up`): the engine reads whether a spark is in an earlier post's debate by its own
  -- player (inOwnDebate) from the edges above it, so each ancestor, and the edges to it, are in the input, however old (0398: a post in the debate of an earlier post by the same player is never a spark, and the earlier post may be older than `debateDays`; the climb is as long as the quote chain, each step a keyed probe). The same step as `up`, bounded by the window's end and by each step being strictly earlier. It no longer stops at a node `up` holds: `up` is bound by the cutoff, so its ancestors are not all there, and a node reached from two sparks is held once (UNION), so a chain is climbed once.
  ancestry as (
    select s.id, s.at from sparks s
    union
    select b.id, b.created_at
    from ancestry u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The origin a spark's own thread was spun from, and the spin that made it (0398), whatever their age: the engine reads inOwnDebate from the spin's target as well as from the edges above (a post in a thread another player spun from an
  -- earlier post by the same player), so a spark in a spun thread has both in the input even where no Act of the thread is in the window. Read only where whoever made the spark is the hand behind the origin (same_hand), the one case inOwnDebate asks about. Two keyed probes a spark: the thread's own row, then the spin by the thread and its target.
  origin_reads as (
    select sp.id, sp.created_at as at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and same_hand(oa.character, oa.created_at, s.character, s.at)) offset 0) t
    cross join lateral (select sp.id, sp.created_at from acts sp where sp.thread = s.thread and sp.kind = 'spin' and sp.target_act_id = t.o and sp.created_at < window_end
                          and sp.character is not null and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended) offset 0) sp
    union
    select o.id, o.created_at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and same_hand(oa.character, oa.created_at, s.character, s.at)) offset 0) t
    cross join lateral (select o.id, o.created_at from acts o where o.id = t.o and o.kind in ('post', 'spin') and o.created_at < window_end
                          and o.character is not null and not is_staff_side(o.character, o.kind, o.target_act_id) and o.id not in (select id from ended) offset 0) o),
  -- Walk down: from each spark, through quote_refs_quoted (`quoted` to `act`), to every post or spin that quotes a member, made before the window's end and after what it quotes.
  down as (
    select s.id, s.at from sparks s
    union
    select a.id, a.created_at
    from down d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  -- And the spin and the posts of each thread another player spun from a spark: the spin through acts_target (the spark), the posts through the thread's own index.
  spun_spins as (
    select sp.id, sp.created_at as at, sp.thread
    from sparks s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp join characters c on c.id = sp.character
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at and c.staff is null and sp.id not in (select id from ended) and not same_hand(s.character, s.at, sp.character, sp.created_at)
      offset 0) sp),
  spun_posts as (
    select p.id from spun_spins sp cross join lateral (
      select p.id from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  members as (select id from down union select id from spun_spins union select id from spun_posts),
  -- Each cushion play (Thick Skin) on a spark or on its character that ended after the spark was made, whether or not it is still up: the engine cuts the refund by the largest share that was ever up on the spark.
  -- A play on the post is found by its key (acts_layers); one on the character by a probe for each spark, through acts_card_on_character (the character it lies on, then creation time), from the longest cushion `lasts` before that spark's own
  -- creation, whatever its age (an old paid spark has no cutoff): a play made earlier than that ended before the spark was made. A caught play is never in effect.
  cushion_plays as (
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.target_act_id = s.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post'
        and k.created_at < window_end and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k
    union
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.kind = 'card' and k.payload ->> 'reach' = 'character' and k.payload ->> 'character' = s.character::text
        and k.created_at < window_end and k.created_at >= s.at - (select max(c.lasts) from card_kinds c where c.gimmick ->> 'kind' = 'cushion')
        and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k),
  -- What each play of the window is scored against (0378): the Act a card or a spring lies on, and the cast a spring caught (`by`). A class's rule reads how the room took that Act (engine/rules/settle.ts, targetLean), and a
  -- reaction before the window counts as much as one inside it, so the Act's earlier reactions are sent whether or not a reaction reached it today. One probe by Act for each play of the window, never a scan of reactions.
  scored as (
    select a.target_act_id as id from win_acts a where a.kind in ('card', 'spring') and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post'
    union
    select (a.payload ->> 'by')::uuid from win_acts a where a.kind = 'spring' and a.payload ->> 'by' is not null),
  -- Only what a reaction reached is paid for a scored Act (`paid`, below, still joins `reacted`): an earlier reaction on a scored Act is read for the lean and pays nothing. A spark's (0390) are read and its paid rows sent, so
  -- its standing votes are in the input in a window no reaction reached it; the vote math pays only a vote with a reaction in the window, so nothing is paid twice.
  earlier_reactions as (select r.* from (select act from reacted union select id from scored where id not in (select id from ended) union select id from sparks) x cross join lateral (select r.* from reactions r where r.act = x.act and r.created_at < window_start offset 0) r),
  -- Every skim play made before the window and still up in it (a play inside it is a window Act already), as earn_up carries Earn plays: live is not ended by an admin, not caught, and ending after the window's start;
  -- found by creation time through acts_card_created, a window of the longest skim `lasts` before the window, and each comes with its post.
  skim_up as (
    select k.id, k.target_act_id as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.skim is not null and k.target_act_id is not null
      and k.created_at < window_start and k.created_at >= window_start - (select max(s.lasts) from card_kinds s where s.skim is not null)
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The cards on a post among the Acts reacted to in the window, and what pays on them: the ride springs that rode (acts_spring_by, one probe each), and the ride gimmick plays on the post that were up when the cast was made
  -- (acts_layers, the plays on the post), each with the post. A cast that drew no reaction in the window brings none of them, however many have sprung.
  rc as (select a.id, a.target_act_id as post, a.created_at from acts a join reacted x on x.act = a.id
         where a.kind = 'card' and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post' and a.id not in (select id from ended)),
  ride_springs as (select s.id from rc join acts s on s.kind = 'spring' and (s.payload ->> 'by') = rc.id::text where s.payload ->> 'did' = 'rode'),
  ride_gimmicks as (
    select g.id from rc
    join acts g on g.target_act_id = rc.post and g.kind = 'card' and coalesce(g.payload ->> 'reach', 'post') = 'post' and g.id <> rc.id
    join card_kinds ck on ck.key = g.payload ->> 'card' and ck.gimmick ->> 'kind' = 'ride'
    where not (g.payload ? 'caught') and g.created_at <= rc.created_at and (g.payload ->> 'ends')::timestamptz > rc.created_at and g.id not in (select id from ended)),
  active_spun as (select distinct t.id from threads t join win_acts a on a.thread = t.id where t.origin_act_id is not null),
  spins as (select a.* from acts a join active_spun t on t.id = a.thread where a.kind = 'spin'),
  first_posts as (
    -- Each character's first post in the thread, read through acts_thread_posts, one per
    -- character rather than a sort of the whole thread.
    select f.* from active_spun t
    cross join lateral (select distinct a.character from acts a where a.thread = t.id and a.kind = 'post' and a.created_at < window_end) w
    cross join lateral (select a.* from acts a where a.thread = t.id and a.character = w.character and a.kind = 'post' and a.created_at < window_end
                        order by a.created_at, a.id limit 1) f
  ),
  touched as (
    select id from win_acts union select act from reacted
    union select id from earn_up union select post from earn_up where post is not null
    union select target_act_id from win_acts where kind in ('card', 'spin', 'spring') and target_act_id is not null and coalesce(payload ->> 'reach', 'post') = 'post'
    union select id from spins union select target_act_id from spins where target_act_id is not null
    -- Every card on an Act a reaction touches, an earlier window's too: a vote counts once per
    -- player and alignment, for the earliest card (engine/rules/settle.ts).
    union select a.id from acts a join reacted x on x.act = a.target_act_id where a.kind in ('card', 'spring') and coalesce(a.payload ->> 'reach', 'post') = 'post'
    union select id from first_posts
    union select id from skim_up union select post from skim_up
    union select id from ride_springs union select id from ride_gimmicks union select post from rc
    union select id from scored
    union select id from ancestry union select id from members union select id from cushion_plays union select id from origin_reads
  ),
  all_acts as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a where a.created_at < window_end and a.character is not null and a.kind <> 'donation'
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  -- A staff post a window's card landed on (0054): named with its reactions, so the card is judged against it, and paid nobody. And, since 0378, a staff cast a window spring caught, which `scored` names, so the spring is
  -- judged against it as a card on a post is.
  unscored as (select a.* from acts a join characters c on c.id = a.character
               where c.staff is not null and (a.id in (select k.target_act_id from all_acts k where k.kind = 'card' and k.created_at >= window_start and coalesce(k.payload ->> 'reach', 'post') = 'post')
                                              or a.id in (select id from scored))),
  -- Named, never settled: settle.ts drops a reaction to one, and reads a spin from one as from another.
  system_acts as (select a.id from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a
                  where (a.character is null or is_staff_side(a.character, a.kind, a.target_act_id)) and a.id not in (select id from unscored)),
  read_reactions as (select * from win_reactions union all select * from earlier_reactions),
  -- Who held each mask, and from when until when, in the whole milliseconds the input sends (0524): every stretch that began before the window's end, of each mask here. One read of character_owners for each mask by its key, joined below
  -- and never asked again for each reaction. A mask's last stretch has no end; one that began and ended in the same millisecond holds nothing, as the engine reads it.
  holds as (
    select n.id as "character", o.owner, o.from_at, round(extract(epoch from o.from_at) * 1000) as from_ms, round(extract(epoch from lead(o.from_at) over (partition by n.id order by o.from_at)) * 1000) as until_ms
    from (select a.character as id from all_acts a union select r.reactor_character from read_reactions r) n
    cross join lateral (select o.owner, o.from_at from character_owners o where o."character" = n.id and o.from_at < window_end offset 0) o),
  -- A reaction is its player's while they held the mask they left it through, read from the same stretches the engine is sent, so the two never disagree (a disagreement stops every settlement after it). One left in the very instant a mask
  -- moved, so that its millisecond is another holder's, is no vote; apply_settlement reads crowd pay the same way.
  all_reactions as (
    select r.* from read_reactions r
    join holds h on h."character" = r.reactor_character and h.owner = r.reactor_account
      and round(extract(epoch from r.created_at) * 1000) >= h.from_ms and (round(extract(epoch from r.created_at) * 1000) < h.until_ms or h.until_ms is null)),
  named as (select character as id from all_acts union select reactor_character from all_reactions),
  -- Each mask's player, who held it at the last instant before the window's end, and its earlier holders, oldest first, each until the next one's hold began.
  held as (
    select h."character", (array_agg(h.owner order by h.from_at desc))[1] as player,
      jsonb_agg(jsonb_build_object('player', h.owner, 'until', h.until_ms::bigint) order by h.from_at) filter (where h.until_ms is not null) as before
    from holds h group by h."character"),
  -- When each mask was in the Pound, from its stays that began before the window's end: `to` is null for one not left by then.
  aways as (
    select s."character", jsonb_agg(jsonb_build_object('from', round(extract(epoch from s.at) * 1000)::bigint, 'to', round(extract(epoch from l.at) * 1000)::bigint) order by s.at) as away
    from named n join pound_stays s on s."character" = n.id left join pound_leaves l on l.stay = s.id and l.at < window_end
    where s.at < window_end group by s."character")
  select jsonb_build_object(
    'window', jsonb_build_object('id', to_jsonb(window_start) #>> '{}',
      'from', (extract(epoch from window_start) * 1000)::bigint, 'to', (extract(epoch from window_end) * 1000)::bigint),
    'characters', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'player', h.player, 'classes', coalesce((
        select jsonb_agg(jsonb_build_object('class', h.class_key, 'from', (extract(epoch from h.started_at) * 1000)::bigint) order by h.started_at)
        from class_history h where h.character = c.id and h.started_at < window_end), '[]'),
        'reveals', coalesce((select jsonb_agg((extract(epoch from u.at) * 1000)::bigint order by u.at, u.act)
          from class_reveals u where u.character = c.id and u.at < window_end), '[]'))
        || case when h.before is null then '{}'::jsonb else jsonb_build_object('before', h.before) end
        || case when w.away is null then '{}'::jsonb else jsonb_build_object('away', w.away) end order by c.id)
      from characters c join named n on n.id = c.id left join held h on h."character" = c.id left join aways w on w."character" = c.id), '[]'),
    'acts', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'character', a.character, 'kind', a.kind,
        'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread,
        'target', case when coalesce(a.payload ->> 'reach', 'post') = 'post' then a.target_act_id end,
        'reach', case when a.kind = 'card' then nullif(coalesce(a.payload ->> 'reach', 'post'), 'post') end,
        'card', case when a.kind in ('card', 'spring') then a.payload ->> 'card' end,
        'by', case when a.kind = 'spring' then a.payload ->> 'by' end,
        -- A caught play is never in effect (0370): its `ends`, where a row written before 0370 holds one, is not sent, so it boosts and skims nothing. A cut play's `ends` is the cut's time at the latest (card_cut_at), so it pays nothing from then on.
        'ends', case when a.kind = 'card' and not (a.payload ? 'caught') and (select ck.gimmick is not null or ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card')
                     then (extract(epoch from least((a.payload ->> 'ends')::timestamptz, card_cut_at(a.id))) * 1000)::bigint end,
        'quadrant', case when a.kind = 'card' and (select ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card') then a.payload #>> '{config,quadrant}'
                         when a.kind = 'spring' then a.payload ->> 'quadrant' end,
        'on', case when a.kind = 'card' and a.payload ->> 'reach' = 'character' then a.payload ->> 'character' end)) order by a.created_at, a.id)
      from all_acts a), '[]'),
    -- A staff Act that is a card's play carries its `card` (0378), so a class's rule can tell a cast of a Salty card from any other Act the room reacted to.
    'unscoredTargets', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'kind', a.kind, 'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread, 'staff', true,
        'card', case when a.kind = 'card' then a.payload ->> 'card' end)) order by a.created_at, a.id)
      from unscored a), '[]'),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'kind', r.kind, 'at', (extract(epoch from r.created_at) * 1000)::bigint,
        'player', r.reactor_account, 'character', r.reactor_character)
        || case when r.kind like 'x-%' then jsonb_build_object('quadrant', reaction_quadrant(r.act, r.kind)) else '{}'::jsonb end order by r.created_at, r.id)
      from all_reactions r), '[]'),
    -- The System's Acts an input Act points at (a spin from the reveal): named, never settled.
    'systemActs', coalesce((select jsonb_agg(id order by id) from system_acts), '[]'),
    -- The plays that name a class for this window (scored_as_plays), each with its character, its class and the play.
    'scoredAs', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'class', s.class_key, 'play', s.play) order by s.character) from scored_as_plays(window_start, window_end) s), '[]'),
    -- Each quote with both ends among the input's Acts: `act` quotes `quoted`. The engine reads a post's debate from them (0390).
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'quoted', r.quoted) order by r.act, r.quoted)
      from all_acts a cross join lateral (select r.act, r.quoted from quote_refs r where r.act = a.id offset 0) r join all_acts q on q.id = r.quoted), '[]'),
    -- What earlier windows paid for every player's vote on each Act this window's reactions touch (section 9), and, since 0390, on each spark.
    'paid', coalesce((
      select jsonb_agg(jsonb_build_object('player', q.account, 'act', q.act, 'weight', q.weight, 'shares', q.shares, 'floored', q.floored) order by q.account, q.act)
      from (select p.* from paid_votes p join reacted r on r.act = p.act
            union all select p.* from (select s.id from sparks s where s.id not in (select act from reacted)) s cross join lateral (select p.* from paid_votes p where p.act = s.id offset 0) p) q), '[]'),
    -- What the settlements that ended by the window's start tallied on each spark (0398), by reason, nonzero only: the class is handed it as `paid` (engine/rules/settle.ts, SparkedDebate). One probe of tallied_lines by `act` for each spark.
    'tallied', coalesce((
      select jsonb_agg(jsonb_build_object('act', t.act, 'reason', t.reason, 'amount', t.amount) order by t.act, t.reason)
      from sparks s cross join lateral (
        select l.act, l.reason, sum(l.amount)::integer as amount from tallied_lines l join settlements st on st.id = l.settlement
        where l.act = s.id and st.ends_at <= window_start group by l.act, l.reason having sum(l.amount) <> 0 offset 0) t), '[]'),
    -- The spans before this window that no window settled (0524, issue #2330): before the first, and between two seasons. A vote part of which missed its Act's mask is read from its own reactions, and these say which of them were ever settled.
    'unsettled', coalesce((
      select jsonb_agg(jsonb_build_object('from', round(extract(epoch from g.since) * 1000)::bigint, 'to', round(extract(epoch from g.next) * 1000)::bigint) order by g.next)
      from (select lag(e.ends_at) over (order by e.starts_at) as since, e.starts_at as next
            from (select st.starts_at, st.ends_at from settlements st where st.ends_at <= window_start union all select window_start, null) e) g
      where g.since is null or g.since < g.next), '[]'))
$function$;

CREATE OR REPLACE FUNCTION public.estimate_input(account uuid, until timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  salt text := gen_random_uuid()::text;
  window_start timestamptz := coalesce((select max(ends_at) from settlements), (select min(starts_at) from seasons));
  season_end timestamptz;
  window_end timestamptz;
  you text := md5(salt || 'you');
begin
  -- The window the next settlement reads begins where next_settlement_window (0004) begins it: at
  -- the last settled end, or, where no season holds that instant (a gap between seasons), at the
  -- next season's start; and it never runs past its season's end.
  if window_start is not null and not exists (select 1 from seasons where starts_at <= window_start and (ends_at is null or ends_at > window_start)) then
    window_start := (select min(starts_at) from seasons where starts_at > window_start);
  end if;
  if window_start is null then return null; end if;
  select coalesce(s.ends_at, nullif(greatest(s.starts_at + span_interval(setting('seasonLength')), window_start), window_start)) into season_end
  from seasons s where s.starts_at <= window_start and (s.ends_at is null or s.ends_at > window_start);
  window_end := least(until, coalesce(season_end, 'infinity'));
  if window_start >= window_end then return null; end if;
  return (
  with recursive
  -- The plays an admin ended before the window's end (Task 3): out of this window, with the votes on them. `<` as every other bound
  -- here is, so a card_end written at the instant window_end is after the window, as a vote written then is.
  ended as (select e.target_act_id as id from acts e where e.kind = 'card_end' and e.created_at < window_end),
  -- The caller's own stretches of every mask they have held, in the whole milliseconds the input sends (0524): all this reads of who held what. Whoever else held a mask, and how many did, is never read.
  held as (
    select h."character", h.from_at, round(extract(epoch from h.from_at) * 1000) as from_ms, case when h.until < window_end then round(extract(epoch from h.until) * 1000) end as until_ms
    from stretches_of(account) h where h.from_at < window_end),
  -- The masks whose Aura is the caller's: those they held at the last instant before the window's end, as the settlement pays.
  mine as (select h."character" as id from held h where h.until_ms is null),
  -- The live Earn plays on the caller's characters and posts, played before the window and still up in it (settlement_input's earn_up, for what the caller's earnings can carry): another player's play on
  -- the caller's post is a public Act and counts as one of the caller's own.
  earn_up as (
    select k.id, case when coalesce(k.payload ->> 'reach', 'post') = 'post' then k.target_act_id end as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.gimmick ->> 'kind' in ('earn', 'cushion')
      and k.created_at < window_end and k.created_at >= window_start - (select max(e.lasts) from card_kinds e where e.gimmick ->> 'kind' in ('earn', 'cushion'))
      and coalesce(k.payload ->> 'reach', 'post') in ('post', 'character') and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)
      and case when coalesce(k.payload ->> 'reach', 'post') = 'character' then (k.payload ->> 'character')::uuid in (select id from mine)
               else exists (select 1 from acts p join mine m on m.id = p.character where p.id = k.target_act_id) end),
  win_acts as (select a.* from acts a join mine m on m.id = a.character where a.created_at >= window_start and a.created_at < window_end and a.kind <> 'donation' and a.kind not in ('poll', 'ballot', 'poll_close')
               and a.id not in (select id from ended)),
  -- (Task 5) The caller's skim plays made before the window and still up in it, by acts_card_plays (the caller's own plays), with their posts: the posts' reactions are read, as settlement_input reads them.
  skim_up as (
    select k.id, k.target_act_id as post
    from acts k join mine m on m.id = k.character join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.skim is not null and k.target_act_id is not null
      and k.created_at < window_start and k.created_at >= window_start - (select max(s.lasts) from card_kinds s where s.skim is not null)
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The caller's live ride gimmick plays (a Toll on a post of the caller's player's), and the casts one covers on its post that a reaction reached in the window (reactions_window, one probe each); and the caller's ride springs
  -- whose cast a reaction reached in the window (one probe each). Only the caller's own plays lead: a bystander has none, so none of this is in a bystander's input.
  my_gimmicks as (
    select g.id, g.target_act_id as post, g.created_at, (g.payload ->> 'ends')::timestamptz as ends
    from acts g join mine m on m.id = g.character join card_kinds ck on ck.key = g.payload ->> 'card' and ck.gimmick ->> 'kind' = 'ride'
    where g.kind = 'card' and g.target_act_id is not null and coalesce(g.payload ->> 'reach', 'post') = 'post' and not (g.payload ? 'caught')
      and g.created_at < window_end and g.created_at >= window_start - (select max(r.lasts) from card_kinds r where r.gimmick ->> 'kind' = 'ride')
      and (g.payload ->> 'ends')::timestamptz > window_start and g.id not in (select id from ended)),
  rode as (
    select s.id as spring, (s.payload ->> 'by')::uuid as by_cast
    from acts s join mine m on m.id = s.character
    where s.kind = 'spring' and s.payload ->> 'did' = 'rode' and s.id not in (select id from ended)
      and exists (select 1 from reactions r where r.act = (s.payload ->> 'by')::uuid and r.created_at >= window_start and r.created_at < window_end)),
  ride_casts as (
    select c.id from my_gimmicks g join acts c on c.target_act_id = g.post and c.kind = 'card' and coalesce(c.payload ->> 'reach', 'post') = 'post'
    where c.id <> g.id and c.created_at >= g.created_at and c.created_at < g.ends and c.created_at < window_end and c.id not in (select id from ended)
      and exists (select 1 from reactions r where r.act = c.id and r.created_at >= window_start and r.created_at < window_end)
    union select by_cast from rode),
  -- The caller's Acts reacted to in the window, whenever written: each of the caller's Acts, then
  -- its reactions through the index that leads with the Act, never the whole window's reactions.
  mine_reacted as (select distinct a.id as act from acts a join mine m on m.id = a.character
                   where exists (select 1 from reactions r where r.act = a.id and r.created_at >= window_start and r.created_at < window_end)),
  -- The Acts the caller reacted to in the window, through reactions_reactor.
  reacted_by_me as (select distinct r.act from reactions r where r.reactor_account = account and r.created_at >= window_start and r.created_at < window_end),
  -- ---- The caller's debates (0390) ----
  cutoff as (select window_start - make_interval(days => (setting('debateDays') #>> '{}')::integer) as at),
  -- The caller's own posts made no earlier than the cutoff, through acts_character: the only Acts a walk starts from. A bystander's posts lead nothing about anyone else's debate.
  my_posts as (select a.id, a.created_at as at, a.character, a.kind, a.thread from acts a join mine m on m.id = a.character
               where a.kind = 'post' and a.created_at >= (select at from cutoff) and a.created_at < window_end and a.id not in (select id from ended)),
  -- The caller's own paid sparks (0398), of any age: a post of the caller's with a nonzero tallied sum for some reason (the settlements that ended by the window's start, by the `act` index) that a reaction reached in the window.
  -- Another player's post is never read here, so a bystander has none, and the amounts are the caller's own.
  old_paid as (
    select a.id, a.created_at as at, a.character, a.kind, a.thread from acts a join mine m on m.id = a.character join mine_reacted r on r.act = a.id
    where a.kind = 'post' and a.created_at < window_end and a.id not in (select id from ended)
      and exists (select 1 from tallied_lines l join settlements st on st.id = l.settlement where l.act = a.id and st.ends_at <= window_start group by l.reason having sum(l.amount) <> 0)),
  -- Walk down from the caller's posts (settlement_input's `down`) to find which have a member in the window. Another player's Acts, and the caller's own spun threads' (the same player), only; a staff Act is no member.
  -- A spin is the caller's own where they held the spinning mask then, and the post's mask when it was made or then (0524). One by whoever held the post's mask before them is counted as anyone's: the caller is never told who that was.
  down1 as (
    select p.id, p.at from my_posts p
    union
    select a.id, a.created_at from down1 d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  spun1 as (
    select sp.id, sp.created_at as at, sp.thread, s.id as spark
    from my_posts s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at
        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
        and not (held_by(sp.character, account, sp.created_at) and (held_by(s.character, account, s.at) or held_by(s.character, account, sp.created_at)))
      offset 0) sp),
  spun_in1 as (
    select p.id, p.created_at as at, sp.spark from spun1 sp cross join lateral (
      select p.id, p.created_at from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  -- Walk up from each member in the window, through quote_refs, to ancestors made no earlier than the cutoff (and earlier than what quotes them): the caller's posts among them have a member in the window.
  up1 as (
    select d.id, d.at from down1 d where d.at >= window_start
    union
    select b.id, b.created_at from up1 u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at >= (select at from cutoff) and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- Each is a join, so none is a subplan read once for every post of the caller's: a post with a member in the window by a quote (up1) or by a spun thread, and a post of the caller's a reaction reached in the window while it has
  -- a debate by the window's end (a quote or another player's spin made before it), as settlement_input reads a spark whose vote moved.
  sparks as (
    select p.id, p.at, p.character, p.thread from (select * from my_posts union select * from old_paid) p join (
      select id from up1
      union select spark from spun_in1 where at >= window_start
      union select spark from spun1 where at >= window_start
      union select id from old_paid
      union select p.id from my_posts p join mine_reacted r on r.act = p.id
        where exists (select 1 from quote_refs q cross join lateral (select * from acts where id = q.act offset 0) a where q.quoted = p.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (p.at, p.id)
                        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended))
           or exists (select 1 from acts sp where sp.target_act_id = p.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= p.at
                        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
                        and not (held_by(sp.character, account, sp.created_at) and (held_by(p.character, account, p.at) or held_by(p.character, account, sp.created_at))))
    ) k on k.id = p.id),
  -- Walk up from every spark of the caller's (as settlement_input's `ancestry`, which holds each ancestor however old since 0398), by whatever branch reached it: a spark reached through a spun thread or a reaction has no ancestor in `up1`, and the engine reads inOwnDebate from
  -- the edges above a spark. Another player's post it quotes is a public Act, keyed under the salt like any other; a bystander has no spark, so none of this is in a bystander's input.
  ancestry as (
    select s.id, s.at from sparks s
    union
    select b.id, b.created_at from ancestry u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The origin a spark's thread was spun from and the spin that made it (settlement_input's `origin_reads`, 0398): public Acts, keyed under the salt like any other, for the caller's sparks alone and only where the origin is by the spark's own mask, or by the caller's hand as the spark is (the one case inOwnDebate asks about), so a post of the caller's in a thread spun from another player's brings none of that player's debate.
  origin_reads as (
    select sp.id, sp.created_at as at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and (oa.character = s.character or held_by(s.character, account, s.at) and (held_by(oa.character, account, oa.created_at) or held_by(oa.character, account, s.at)))) offset 0) t
    cross join lateral (select sp.id, sp.created_at from acts sp where sp.thread = s.thread and sp.kind = 'spin' and sp.target_act_id = t.o and sp.created_at < window_end
                          and sp.character is not null and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended) offset 0) sp
    union
    select o.id, o.created_at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and (oa.character = s.character or held_by(s.character, account, s.at) and (held_by(oa.character, account, oa.created_at) or held_by(oa.character, account, s.at)))) offset 0) t
    cross join lateral (select o.id, o.created_at from acts o where o.id = t.o and o.kind in ('post', 'spin') and o.created_at < window_end
                          and o.character is not null and not is_staff_side(o.character, o.kind, o.target_act_id) and o.id not in (select id from ended) offset 0) o),
  -- The members of the sparks alone: walk down again from them, so the input holds nothing of the caller's posts that have no member in the window.
  down as (
    select s.id, s.at from sparks s
    union
    select a.id, a.created_at from down d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  spun_spins as (
    select sp.id, sp.created_at as at, sp.thread
    from sparks s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at
        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
        and not (held_by(sp.character, account, sp.created_at) and (held_by(s.character, account, s.at) or held_by(s.character, account, sp.created_at)))
      offset 0) sp),
  spun_posts as (
    select p.id from spun_spins sp cross join lateral (
      select p.id from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  members as (select id from down union select id from spun_spins union select id from spun_posts),
  -- Each cushion play on a spark of the caller's, or on its character, that ended after the spark was made (settlement_input's `cushion_plays`); another player's play on the caller's post is public, as an earn's is.
  cushion_plays as (
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.target_act_id = s.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post'
        and k.created_at < window_end and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k
    union
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.kind = 'card' and k.payload ->> 'reach' = 'character' and k.payload ->> 'character' = s.character::text
        and k.created_at < window_end and k.created_at >= s.at - (select max(c.lasts) from card_kinds c where c.gimmick ->> 'kind' = 'cushion')
        and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k),
  targets as (select target_act_id as id from win_acts where kind in ('card', 'spin', 'spring') and target_act_id is not null and coalesce(payload ->> 'reach', 'post') = 'post'),
  -- The casts the caller's window springs caught (settlement_input's `scored`, 0378): a spring is scored against the cast it caught, so the cast's reactions are read. They go through `all_reactions`, `keyed` and
  -- `totals_withheld` as every other does, and nothing here is keyed by who owns the cast or its reactors.
  spring_by as (select (payload ->> 'by')::uuid as id from win_acts where kind = 'spring' and payload ->> 'by' is not null),
  -- Every card of the caller's on a post the caller's window cards point at: a vote counts for the earliest.
  my_cards_there as (select a.id from acts a join mine m on m.id = a.character join targets t on t.id = a.target_act_id where a.kind in ('card', 'spring') and a.created_at < window_end and coalesce(a.payload ->> 'reach', 'post') = 'post'),
  -- Cards others played on the caller's posts in the window.
  landed as (select a.id from acts p join mine m on m.id = p.character join acts a on a.target_act_id = p.id
             where a.kind = 'card' and a.created_at >= window_start and a.created_at < window_end and coalesce(a.payload ->> 'reach', 'post') = 'post'),
  -- The caller's spun threads active in the window: the spin, and each character's first post.
  spun as (select distinct s.thread as id from acts s join mine m on m.id = s.character
           where s.kind = 'spin' and exists (select 1 from acts x where x.thread = s.thread and x.created_at >= window_start and x.created_at < window_end)),
  spins as (select a.id from acts a join spun t on t.id = a.thread where a.kind = 'spin'),
  first_posts as (
    select f.id from spun t
    cross join lateral (select distinct a.character from acts a where a.thread = t.id and a.kind = 'post' and a.created_at < window_end) w
    cross join lateral (select a.id from acts a where a.thread = t.id and a.character = w.character and a.kind = 'post' and a.created_at < window_end
                        order by a.created_at, a.id limit 1) f
  ),
  -- The Acts whose reactions are read.
  voted as (select id from win_acts union select act from mine_reacted union select act from reacted_by_me union select id from targets
            union select post from skim_up union select id from ride_casts union select id from spring_by
            -- The caller's own sparks (0390): their posts, whose reactions the caller's log already shows. Their members are never voted, so no reaction on one is read.
            union select id from sparks),
  touched as (
    select id from voted union select id from my_cards_there union select id from landed union select id from spins
    union select id from earn_up union select post from earn_up where post is not null
    union select target_act_id from acts a join spins s on s.id = a.id where a.target_act_id is not null
    union select id from first_posts
    union select id from skim_up union select id from my_gimmicks union select spring from rode
    union select id from ancestry union select id from members union select id from cushion_plays union select id from origin_reads
    -- The post each card, spin or spring among the voted Acts points at (Task 1, #137): a card the caller only reacted to is
    -- judged against its post, and a spin the caller only reacted to is read with its origin (settle.ts reads every spin's), as
    -- settlement_input reads every window play's target.
    union select a.target_act_id from acts a join voted v on v.id = a.id
          where a.kind in ('card', 'spin', 'spring') and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post'
  ),
  -- As settlement_input (0004, as 0043 changed it): a staff character's Acts, and a card on one, are named and pay nobody.
  all_acts as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a where a.created_at < window_end and a.character is not null and a.kind <> 'donation'
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  -- A staff post a window's card of the caller's landed on, as settlement_input names it (0054).
  unscored as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a join characters c on c.id = a.character
               where c.staff is not null and a.id in (select k.target_act_id from all_acts k where k.kind = 'card' and k.created_at >= window_start and coalesce(k.payload ->> 'reach', 'post') = 'post')),
  system_acts as (select a.id from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a
                  where (a.character is null or is_staff_side(a.character, a.kind, a.target_act_id)) and a.id not in (select id from unscored)),
  -- Every reaction on an Act voted on, up to now, but the caller's own to a character they held when the Act was made or when they reacted (0524),
  -- and none on The System's own Acts: the tally every player reacts to would hand each caller who
  -- reacted to it every other player's reaction.
  --
  -- The settlement never pays a player's reactions to their own characters, and until 0073 this read
  -- left them out too, which made a live line computed from who reacted: a fire landing on Bob's post
  -- under Ann's card with no lift line told Ann it came from one of Bob's masks. The live estimate is not
  -- The System's scoring (CLAUDE.md, "A response never proves a private fact": "The live estimate is not
  -- that exception: it leaves out only the caller's own reactions, counts every other as anyone's, and
  -- the settlement is exact"). So ownership is read here only to tell the caller's own from the rest:
  -- the caller knows their own, and every other reaction, the author's own player's included, is
  -- counted under `keyed`'s per-mask keys, which the engine cannot tie to an author. The estimate can then
  -- say more than the settlement pays, as it says "up to"; the settled log is exact.
  all_reactions as (
    select r.* from voted v cross join lateral (select r.* from reactions r where r.act = v.id and r.created_at < window_end offset 0) r
    join acts a on a.id = r.act and a.character is not null
    where r.created_at < window_end and not (r.reactor_account = account and (held_by(a.character, account, a.created_at) or held_by(a.character, account, r.created_at))) and r.act not in (select id from ended) and a.kind <> 'donation'
      and not (r.reactor_account <> account and totals_withheld(r.act, account))
      and (not is_staff_side(a.character, a.kind, a.target_act_id) or a.id in (select id from unscored))
  ),
  -- Each reaction's voter and mask as the engine reads them: the caller's own, as the caller's;
  -- any other's, under keys made up for this request. The caller's own is one they left while they held the mask, by the stretches the engine is sent (0524).
  keyed as (
    select r.id, r.act, r.kind, r.created_at,
      case when o.own then you else md5(salt || 'reactor' || r.reactor_character) end as player,
      case when o.own then r.reactor_character::text else md5(salt || 'mask' || r.reactor_character) end as character
    from all_reactions r
    cross join lateral (select r.reactor_account = account and exists (select 1 from held h where h."character" = r.reactor_character
      and round(extract(epoch from r.created_at) * 1000) >= h.from_ms and (round(extract(epoch from r.created_at) * 1000) < h.until_ms or h.until_ms is null)) as own) o
  ),
  -- Every other character named: another's, and one the caller held and holds no more, whose player is a key as any other's is.
  others as (
    select distinct a.character::text as id, md5(salt || 'author' || a.character) as player from all_acts a where a.character not in (select id from mine)
    union select k.character, md5(salt || 'author' || k.character) from keyed k where k.player = you and k.character not in (select m.id::text from mine m)
    union select distinct k.character, k.player from keyed k where k.player <> you
  ),
  -- `before` for a mask the caller has held and lost, or came to hold (0524), made of the caller's own stretches alone: the caller for each of theirs, and for the time before each a key of that mask's and that stretch's own. So no key is ever
  -- behind two masks, and neither who held a mask, nor how many did, nor that any of them held another, is in it.
  befores as (
    select b."character"::text as id, jsonb_agg(jsonb_build_object('player', b.player, 'until', b.until_ms::bigint) order by b.from_at, b.nth) as before
    from (select h."character", h.from_at, 1 as nth, md5(salt || 'holder' || h."character" || h.from_at) as player, h.from_ms as until_ms from held h where isfinite(h.from_at)
          union all select h."character", h.from_at, 2, you, h.until_ms from held h where h.until_ms is not null) b
    group by b."character"),
  -- When each of the caller's masks was in the Pound (settlement_input's `aways`). Another's is left out: it changes nothing of the caller's.
  aways as (
    select s."character", jsonb_agg(jsonb_build_object('from', round(extract(epoch from s.at) * 1000)::bigint, 'to', round(extract(epoch from l.at) * 1000)::bigint) order by s.at) as away
    from mine m join pound_stays s on s."character" = m.id left join pound_leaves l on l.stay = s.id and l.at < window_end
    where s.at < window_end group by s."character")
  select jsonb_build_object(
    'player', you,
    -- The window's start exactly, as the settlement that opened it ended: `from` is whole
    -- milliseconds, which can fall short of it. The estimate keeps its answer with this one.
    'windowStart', window_start,
    -- The classes the caller's own characters are scored as for this window (scored_as_plays), beside the window's start: the estimate can say it.
    'scoredAs', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'class', s.class_key, 'play', s.play) order by s.character)
                          from scored_as_plays(window_start, window_end) s join mine m on m.id = s.character), '[]'),
    'window', jsonb_build_object('id', 'estimate',
      'from', (extract(epoch from window_start) * 1000)::bigint, 'to', (extract(epoch from window_end) * 1000)::bigint),
    'characters', coalesce((
      select jsonb_agg(x order by x ->> 'id') from (
        select jsonb_build_object('id', c.id, 'player', you, 'classes', coalesce((
          select jsonb_agg(jsonb_build_object('class', h.class_key, 'from', (extract(epoch from h.started_at) * 1000)::bigint) order by h.started_at)
          from class_history h where h.character = c.id and h.started_at < window_end), '[]'),
          'reveals', coalesce((select jsonb_agg((extract(epoch from u.at) * 1000)::bigint order by u.at, u.act)
            from class_reveals u where u.character = c.id and u.at < window_end), '[]'))
          || case when b.before is null then '{}'::jsonb else jsonb_build_object('before', b.before) end
          || case when w.away is null then '{}'::jsonb else jsonb_build_object('away', w.away) end as x
        from characters c join mine m on m.id = c.id left join befores b on b.id = c.id::text left join aways w on w."character" = c.id
        union all
        select jsonb_build_object('id', o.id, 'player', o.player, 'classes', '[]'::jsonb, 'reveals', '[]'::jsonb)
          || case when b.before is null then '{}'::jsonb else jsonb_build_object('before', b.before) end
        from others o left join befores b on b.id = o.id
      ) cs), '[]'),
    'acts', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'character', a.character, 'kind', a.kind,
        'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread,
        'target', case when coalesce(a.payload ->> 'reach', 'post') = 'post' then a.target_act_id end,
        'reach', case when a.kind = 'card' then nullif(coalesce(a.payload ->> 'reach', 'post'), 'post') end,
        'card', case when a.kind in ('card', 'spring') then a.payload ->> 'card' end,
        'by', case when a.kind = 'spring' then a.payload ->> 'by' end,
        -- A caught play is never in effect (0370): its `ends`, where a row written before 0370 holds one, is not sent, so it boosts and skims nothing. A cut play's `ends` is the cut's time at the latest (card_cut_at), so it pays nothing from then on.
        'ends', case when a.kind = 'card' and not (a.payload ? 'caught') and (select ck.gimmick is not null or ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card')
                     then (extract(epoch from least((a.payload ->> 'ends')::timestamptz, card_cut_at(a.id))) * 1000)::bigint end,
        'quadrant', case when a.kind = 'card' and (select ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card') then a.payload #>> '{config,quadrant}'
                         when a.kind = 'spring' then a.payload ->> 'quadrant' end,
        'on', case when a.kind = 'card' and a.payload ->> 'reach' = 'character' then a.payload ->> 'character' end)) order by a.created_at, a.id)
      from all_acts a), '[]'),
    'unscoredTargets', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread, 'staff', true) order by a.created_at, a.id)
      from unscored a), '[]'),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('act', k.act, 'kind', k.kind, 'at', (extract(epoch from k.created_at) * 1000)::bigint,
        'player', k.player, 'character', k.character)
        || case when k.kind like 'x-%' then jsonb_build_object('quadrant', reaction_quadrant(k.act, k.kind)) else '{}'::jsonb end order by k.created_at, k.id)
      from keyed k), '[]'),
    'systemActs', coalesce((select jsonb_agg(id order by id) from system_acts), '[]'),
    -- Each quote with both ends among the caller's sparks and their members, so a bystander's input holds none (0390).
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'quoted', r.quoted) order by r.act, r.quoted)
      from all_acts a cross join lateral (select r.act, r.quoted from quote_refs r where r.act = a.id offset 0) r join all_acts q on q.id = r.quoted
      where a.id in (select id from ancestry union select id from members) and q.id in (select id from ancestry union select id from members)), '[]'),
    -- What the settlements that ended by the window's start tallied on each of the caller's sparks (settlement_input's `tallied`, 0398): the caller's own sums alone, since a bystander has no spark.
    'tallied', coalesce((
      select jsonb_agg(jsonb_build_object('act', t.act, 'reason', t.reason, 'amount', t.amount) order by t.act, t.reason)
      from sparks s cross join lateral (
        select l.act, l.reason, sum(l.amount)::integer as amount from tallied_lines l join settlements st on st.id = l.settlement
        where l.act = s.id and st.ends_at <= window_start group by l.act, l.reason having sum(l.amount) <> 0 offset 0) t), '[]'))
  );
end $function$;

CREATE OR REPLACE FUNCTION public.apply_settlement(window_start timestamp with time zone, window_end timestamp with time zone, entries jsonb, class_totals jsonb DEFAULT '{}'::jsonb, paid jsonb DEFAULT '[]'::jsonb, shares jsonb DEFAULT '[]'::jsonb, crowd jsonb DEFAULT '[]'::jsonb, tallied jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  last_end timestamptz;
  open_season bigint;
  season_end timestamptz;
  settled bigint;
  tally uuid;
  revealed jsonb;
  masks_failed text;
  reveal_failed text;
  bad integer;
  r record;
  crowd_each bigint;
  crowd_most integer;
  problem text;
  hundred record;
begin
  -- One settlement at a time, whoever runs it.
  perform pg_advisory_xact_lock(hashtext('kayfabb.apply_settlement'));
  if window_end <= window_start then raise exception 'a window ends after it starts' using errcode = '22023'; end if;
  if exists (select 1 from settlements where starts_at = window_start and ends_at = window_end) then
    return jsonb_build_object('applied', false, 'reason', 'already settled');
  end if;
  select max(ends_at) into last_end from settlements;
  -- Windows follow one another; the one gap allowed is between two seasons, where no season
  -- holds the last window's end and this one starts at the next season's start.
  if last_end is not null and window_start <> last_end and not (
       not exists (select 1 from seasons where starts_at <= last_end and (ends_at is null or ends_at > last_end))
       and window_start = (select min(starts_at) from seasons where starts_at > last_end)) then
    raise exception 'this window starts at %, but the last settled window ended at %', window_start, last_end using errcode = '22023';
  end if;
  select id, coalesce(ends_at, starts_at + span_interval(setting('seasonLength'))) into open_season, season_end
  from seasons where starts_at <= window_start and (ends_at is null or ends_at >= window_end);
  -- An open season ends where its length runs out, and a window never runs past that: the one
  -- that reaches it is the season's last (next_settlement_window, 0004, stops there too). Where
  -- the length was shortened past the windows already settled, the next window is whole and the
  -- season ends with it.
  if open_season is null or (window_start < season_end and season_end < window_end) then
    raise exception 'no season holds the window from % to %', window_start, window_end using errcode = 'P0002';
  end if;

  if jsonb_typeof(entries) <> 'array' then raise exception 'entries are a list' using errcode = '22023'; end if;
  -- CASE, so the type is read before the cast; the range is an integer's.
  select count(*) into bad from jsonb_array_elements(entries) e
  -- Who held it at the last instant before the window's end (0524), as settlement_input names them, though the character has moved since.
  where not exists (select 1 from (select o.owner from character_owners o where o."character" = (e ->> 'character')::uuid and o.from_at < window_end order by o.from_at desc limit 1) h
                    where h.owner = (e ->> 'player')::uuid)
     or case when jsonb_typeof(e -> 'amount') <> 'number' then true
             else (e ->> 'amount')::numeric <> trunc((e ->> 'amount')::numeric) or abs((e ->> 'amount')::numeric) > 2147483647 end;
  if bad > 0 then raise exception '% entries name a character their player did not hold at the window''s end, or an amount that is not whole', bad using errcode = '22023'; end if;
  -- An entry's params, where it has them: the numbers its reason's words state, each a number by its key (0073), and the card it names, a string. The engine writes
  -- them from the settings it settled under, so anything else is a fault in the call, never repaired here.
  if exists (select 1 from jsonb_array_elements(entries) e
             -- CASE, so the type is read before jsonb_each, which refuses anything but an object in words of its own.
             where e ? 'params' and jsonb_typeof(e -> 'params') <> 'null'
               and case when jsonb_typeof(e -> 'params') <> 'object' then true
                        else exists (select 1 from jsonb_each(e -> 'params') p
                                     where case when p.key = 'card' then jsonb_typeof(p.value) <> 'string' or char_length(p.value #>> '{}') not between 1 and 64
                                                else jsonb_typeof(p.value) <> 'number' end) end) then
    raise exception 'an entry''s params are numbers by key' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(class_totals, '{}')) <> 'object' or exists (
    select 1 from jsonb_each(coalesce(class_totals, '{}')) t
    where case when jsonb_typeof(t.value) <> 'number' then true
               else (t.value #>> '{}')::numeric <> trunc((t.value #>> '{}')::numeric) or abs((t.value #>> '{}')::numeric) > 2147483647 end
       or not exists (select 1 from class_kinds k where k.key = t.key)) then
    raise exception 'class totals are whole amounts keyed by a class the instance has' using errcode = '22023';
  end if;
  -- Each paid vote: a player who has an account, an Act, a weight inside one vote, and the four
  -- quadrants' shares of it, each from 0 to 1, together one vote. A vote paid before keeps its weight.
  if jsonb_typeof(coalesce(paid, '[]')) <> 'array' or exists (
    select 1 from jsonb_array_elements(coalesce(paid, '[]')) v
    where jsonb_typeof(v -> 'weight') is distinct from 'number' or (v ->> 'weight')::numeric < 0 or (v ->> 'weight')::numeric > 1
       or jsonb_typeof(v -> 'shares') is distinct from 'object'
       or (select count(*) from jsonb_each(v -> 'shares')) <> 4
       or exists (select 1 from jsonb_each(v -> 'shares') s
                  where s.key not in ('excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative')
                     or jsonb_typeof(s.value) <> 'number' or (s.value #>> '{}')::numeric < 0 or (s.value #>> '{}')::numeric > 1)
       or abs((select sum((s.value #>> '{}')::numeric) from jsonb_each(v -> 'shares') s) - 1) > 0.000001
       or not exists (select 1 from accounts x where x.id = (v ->> 'player')::uuid)
       or not exists (select 1 from acts x where x.id = (v ->> 'act')::uuid)) then
    raise exception 'paid votes are a player, an Act, a weight of at most one vote, and four shares that make one vote' using errcode = '22023';
  end if;
  -- The net crowd floor each paid vote carries (0417), when it carries one: an object of the four quadrants' amounts, none below 0; absent is none paid.
  if exists (select 1 from jsonb_array_elements(coalesce(paid, '[]')) v
             where v ? 'floored' and (jsonb_typeof(v -> 'floored') <> 'object'
                or exists (select 1 from jsonb_each(v -> 'floored') f
                           where f.key not in ('excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative')
                              or jsonb_typeof(f.value) <> 'number' or (f.value #>> '{}')::numeric < 0))) then
    raise exception 'a paid vote''s crowd floor is an amount of at least 0 on each of the four quadrants' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(paid, '[]')) v join paid_votes p on p.account = (v ->> 'player')::uuid and p.act = (v ->> 'act')::uuid
             where p.weight <> (v ->> 'weight')::numeric) then
    raise exception 'a paid vote''s weight is fixed in the window it was first paid; this one changes it' using errcode = '22023';
  end if;

  -- Each share: an entry of this call by its character and reason, an Act there is, one of the
  -- four quadrants or none, and whole hundredths that are not 0; one per entry, Act and quadrant;
  -- and an entry's shares, where it has any, add up to it (engine/rules/settle.ts's shareEntries).
  -- One entry per character, reason and card, as settle() sums them (the ledger's unique index, above):
  -- the shares are checked against it, and it against them.
  if exists (select 1 from jsonb_array_elements(entries) e group by (e ->> 'character')::uuid, e ->> 'reason', coalesce(e -> 'params' ->> 'card', '') having count(*) > 1) then
    raise exception 'two entries name one character and reason and card' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(shares, '[]')) <> 'array' then raise exception 'shares are a list' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where jsonb_typeof(s) <> 'object' or not exists (
               select 1 from jsonb_array_elements(entries) e
               where e ->> 'character' = s ->> 'character' and e ->> 'reason' = s ->> 'reason' and coalesce(e -> 'params' ->> 'card', '') = coalesce(s ->> 'card', '')
                 and (e ->> 'amount')::numeric <> 0)) then
    raise exception 'a share names no entry of this call' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where case when coalesce(s ->> 'act', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
                        else not exists (select 1 from acts x where x.id = (s ->> 'act')::uuid) end) then
    raise exception 'a share names an Act that does not exist' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where jsonb_typeof(s -> 'quadrant') is distinct from 'null' and s ? 'quadrant'
               and (jsonb_typeof(s -> 'quadrant') <> 'string' or s ->> 'quadrant' not in ('excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'))) then
    raise exception 'a share''s quadrant is none of the four' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where case when jsonb_typeof(s -> 'amount') is distinct from 'number' then true
                        else (s ->> 'amount')::numeric = 0 or (s ->> 'amount')::numeric <> trunc((s ->> 'amount')::numeric) or abs((s ->> 'amount')::numeric) > 2147483647 end) then
    raise exception 'a share''s amount is whole hundredths, never 0' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             group by (s ->> 'character')::uuid, s ->> 'reason', coalesce(s ->> 'card', ''), (s ->> 'act')::uuid, coalesce(s ->> 'quadrant', '') having count(*) > 1) then
    raise exception 'two shares name one entry''s Act and quadrant' using errcode = '22023';
  end if;
  if exists (select 1 from (select s ->> 'character' as character, s ->> 'reason' as reason, coalesce(s ->> 'card', '') as card, sum((s ->> 'amount')::numeric) as total
                            from jsonb_array_elements(coalesce(shares, '[]')) s group by 1, 2, 3) g
             where g.total is distinct from (select sum((e ->> 'amount')::numeric) from jsonb_array_elements(entries) e
                                             where e ->> 'character' = g.character and e ->> 'reason' = g.reason and coalesce(e -> 'params' ->> 'card', '') = g.card)) then
    raise exception 'an entry''s shares add up to it' using errcode = '22023';
  end if;

  -- Crowd pay (docs/plans/2026-11-20-crowd-pay-design.md, section 5): the Acts each player is paid for, as engine/rules/settle.ts's crowdPay sends them. Each is read here against what settlement_input sends, line for line, and refused
  -- in words of its own where the engine would never have sent it: an Act of the window's `acts` (a character's, not a gift, not a staff character's, not a play an admin ended before the window's end), by a character of another
  -- player (one the player held neither when the Act was made nor when they reacted, 0524: a reaction left while they held it is no reaction here, as the engine drops it), that the player first reacted to inside the window (reactions: unique (act, reactor_account, kind) serves the one probe for each Act). The amount is never sent: it is the Acts counted times crowdPayEach, below.
  if jsonb_typeof(coalesce(crowd, '[]')) <> 'array' then raise exception 'crowd pay is a list' using errcode = '22023'; end if;
  -- Times are compared in the whole milliseconds settlement_input sends, as the engine counts them.
  -- Read only where there is crowd pay to check, so a window that sends none (an old caller's, a retried one's) needs neither setting.
  if jsonb_array_length(coalesce(crowd, '[]')) > 0 then
    crowd_each := (setting('crowdPayEach'))::bigint;
    crowd_most := (setting('crowdPayMost'))::integer;
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c
             where case when jsonb_typeof(c) <> 'object' then true
                        when (select count(*) from jsonb_object_keys(c)) <> 2 or not (c ? 'player' and c ? 'acts') then true
                        when jsonb_typeof(c -> 'player') <> 'string' or (c ->> 'player') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
                        when jsonb_typeof(c -> 'acts') <> 'array' or jsonb_array_length(c -> 'acts') = 0 then true
                        else exists (select 1 from jsonb_array_elements(c -> 'acts') a
                                     where jsonb_typeof(a) <> 'string' or (a #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') end) then
    raise exception 'a crowd pay row is a player and a list of Act ids, and nothing else' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c where not exists (select 1 from accounts x where x.id = (c ->> 'player')::uuid)) then
    raise exception 'a crowd pay row names a player with no account' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c group by (c ->> 'player')::uuid having count(*) > 1) then
    raise exception 'crowd pay has two rows for one player' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c, jsonb_array_elements_text(c -> 'acts') a group by (c ->> 'player')::uuid, a::uuid having count(*) > 1) then
    raise exception 'an Act is listed twice for one player''s crowd pay' using errcode = '22023';
  end if;
  if crowd_each = 0 and jsonb_array_length(coalesce(crowd, '[]')) > 0 then
    raise exception 'crowd pay is switched off (crowdPayEach is 0), and a row asks for it' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c where jsonb_array_length(c -> 'acts') > crowd_most) then
    raise exception 'a player''s crowd pay is for more Acts than the most one settlement pays (%)', crowd_most using errcode = '22023';
  end if;
  select format(case q.why when 1 then 'crowd pay names an Act that does not exist (%s)'
                           when 2 then 'a crowd pay Act is no character''s, but The System''s own (%s)'
                           when 3 then 'a crowd pay Act is a gift, which nobody is paid for reacting to (%s)'
                           when 4 then 'a crowd pay Act is a staff character''s (%s)'
                           when 5 then 'a crowd pay Act is by one of the player''s own characters (%s)'
                           when 6 then 'a crowd pay Act is a card play ended by an admin before the window closed (%s)'
                           when 7 then 'the player did not react to a crowd pay Act inside the window (%s)'
                           when 8 then 'the player first reacted to a crowd pay Act before the window (%s)'
                           else 'a crowd pay Act was already paid to the player in an earlier settlement (%s)' end, q.act)
    into problem
  from (
    select p.act, case when x.id is null then 1
                       when x.character is null then 2
                       when x.kind = 'donation' then 3
                       when is_staff_side(x.character, x.kind, x.target_act_id) then 4
                       when made.owner = p.player or (f.first_ms is null and f.own) then 5
                       when exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = x.id and e.created_at < window_end) then 6
                       when f.first_ms is null or f.first_ms >= (extract(epoch from window_end) * 1000)::bigint then 7
                       when f.first_ms < (extract(epoch from window_start) * 1000)::bigint then 8
                       when exists (select 1 from crowd_paid k where k.account = p.player and k.act = p.act) then 9 end as why
    from (select (c ->> 'player')::uuid as player, a::uuid as act from jsonb_array_elements(coalesce(crowd, '[]')) c, jsonb_array_elements_text(c -> 'acts') a) p
    left join acts x on x.id = p.act
    left join lateral (select o.owner from character_owners o where o."character" = x.character and round(extract(epoch from o.from_at) * 1000) <= round(extract(epoch from x.created_at) * 1000) order by o.from_at desc limit 1) made on true
    -- The player's own few reactions on the Act, each read by who held the Act's mask and the mask it was left through in its millisecond, as settlement_input and the engine read them.
    left join lateral (
      select min(t.ms) filter (where not t.own)::bigint as first_ms, bool_or(t.own) as own
      from (select rm.ms, coalesce((select o.owner from character_owners o where o."character" = x.character and round(extract(epoch from o.from_at) * 1000) <= rm.ms order by o.from_at desc limit 1) = p.player, false) as own
            from reactions rx cross join lateral (select round(extract(epoch from rx.created_at) * 1000) as ms) rm
            where rx.act = p.act and rx.reactor_account = p.player
              and (select o.owner from character_owners o where o."character" = rx.reactor_character and round(extract(epoch from o.from_at) * 1000) <= rm.ms order by o.from_at desc limit 1) = p.player) t) f on true
  ) q where q.why is not null limit 1;
  if problem is not null then raise exception '%', problem using errcode = '22023'; end if;

  -- The window's tallied sums (0398): `[{act, reason, amount}]`, one for each Act and reason, as engine/rules/settle.ts returns them. An Act there is, a reason by the ledger's pattern, a whole amount that is not 0.
  -- Checked with the rest, before anything is written; written below with the window and nowhere else, so a window already applied (answered above) writes none.
  if jsonb_typeof(coalesce(tallied, '[]')) <> 'array' then raise exception 'tallied sums are a list' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(tallied, '[]')) t
             where case when jsonb_typeof(t) <> 'object' then true
                        when jsonb_typeof(t -> 'act') is distinct from 'string' or (t ->> 'act') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
                        when jsonb_typeof(t -> 'reason') is distinct from 'string' or (t ->> 'reason') !~ '^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$' then true
                        when jsonb_typeof(t -> 'amount') is distinct from 'number' then true
                        else (t ->> 'amount')::numeric = 0 or (t ->> 'amount')::numeric <> trunc((t ->> 'amount')::numeric) or abs((t ->> 'amount')::numeric) > 2147483647 end) then
    raise exception 'a tallied sum is an Act, a reason of the ledger''s form and a whole amount that is not 0' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(tallied, '[]')) t where not exists (select 1 from acts x where x.id = (t ->> 'act')::uuid)) then
    raise exception 'a tallied sum names an Act that does not exist' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(tallied, '[]')) t group by (t ->> 'act')::uuid, t ->> 'reason' having count(*) > 1) then
    raise exception 'two tallied sums name one Act and reason' using errcode = '22023';
  end if;

  -- The characters the rest of the settlement holds, taken first and in id order, in one statement: both sides of each duel this window decides.
  -- A cast holds both sides' rows in id order and then its player's wallet (play_card), so they are taken before wallet_move. A duel is public and a waiting Turn is not, so no row is held here for a Turn: anyone
  -- could time it. masks_change locks the Turns' own rows. A failure here fails the whole settlement, which writes nothing and is retried at the next firing.
  perform 1 from characters c
  where c.id in (select v.id from duel_plays(window_start, window_end) d cross join lateral (values (d.caster), (d.target)) v(id))
  order by c.id for no key update;

  insert into settlements (starts_at, ends_at, season) values (window_start, window_end, open_season) returning id into settled;
  insert into ledger (settlement, account, character, reason, amount, params)
  select settled, (e ->> 'player')::uuid, (e ->> 'character')::uuid, e ->> 'reason', (e ->> 'amount')::numeric::integer, nullif(e -> 'params', 'null'::jsonb)
  from jsonb_array_elements(entries) e where (e ->> 'amount')::numeric <> 0;

  insert into ledger_shares (ledger, act, quadrant, amount)
  select l.id, (s ->> 'act')::uuid, s ->> 'quadrant', (s ->> 'amount')::numeric::integer
  from jsonb_array_elements(coalesce(shares, '[]')) s
  join ledger l on l.settlement = settled and l.character = (s ->> 'character')::uuid and l.reason = s ->> 'reason'
                and coalesce(l.params ->> 'card', '') = coalesce(s ->> 'card', '');

  for r in select account, sum(amount) as total from ledger where settlement = settled group by account having sum(amount) <> 0 order by account loop
    perform wallet_move(r.account, r.total, 'settlement', settled, null);
  end loop;

  -- Crowd pay, after the settlement's own moves, so the wallet's cap's overflow lands on it: each player's Acts kept, then one wallet move of the Acts counted times crowdPayEach, in player order. No ledger row,
  -- no share, no standing and no class's total: it is no character's (design, section 2).
  for r in select (c ->> 'player')::uuid as account, c -> 'acts' as acts from jsonb_array_elements(coalesce(crowd, '[]')) c order by 1 loop
    insert into crowd_paid (settlement, account, act, most) select settled, r.account, a::uuid, crowd_most from jsonb_array_elements_text(r.acts) a;
    perform wallet_move(r.account, jsonb_array_length(r.acts) * crowd_each, 'crowd', settled, null);
  end loop;

  insert into standings (character, season, amount)
  select character, open_season, sum(amount)::integer from ledger where settlement = settled group by character
  on conflict (season, character) do update set amount = standings.amount + excluded.amount;

  -- What the window scored characters as (Task 5): the plays settlement_input sent as `scoredAs`, whether or not the character earned anything. A retried window answered above and writes none.
  insert into scored_as (settlement, character, class_key, play)
  select settled, s.character, s.class_key, s.play from scored_as_plays(window_start, window_end) s;

  insert into settlement_class_totals (settlement, class_key, amount)
  select settled, key, (value)::numeric::integer from jsonb_each_text(coalesce(class_totals, '{}'));

  insert into paid_votes (account, act, weight, shares, floored, settlement)
  select (v ->> 'player')::uuid, (v ->> 'act')::uuid, (v ->> 'weight')::numeric, v -> 'shares', coalesce(v -> 'floored', '{}'), settled from jsonb_array_elements(coalesce(paid, '[]')) v
  on conflict (account, act) do update set shares = excluded.shares, floored = excluded.floored, settlement = excluded.settlement;

  -- The window's tallied sums, in this transaction: a retried window answered above writes none, and a window never writes a row twice (the primary key says so as well).
  insert into tallied_lines (settlement, act, reason, amount)
  select settled, (t ->> 'act')::uuid, t ->> 'reason', (t ->> 'amount')::numeric::integer from jsonb_array_elements(coalesce(tallied, '[]')) t;

  -- The duels this window decides, now the ledger is written, and before masks_change and reveal_season, so each ban is of the season the window is in and is owed to its Boss. The sums are read in one pass over
  -- this window's ledger rows; a side with none is at 0, and the duels are taken in play order whatever joins the sums. They are decided a hundred at a time, since a statement for each ban costs several times the ban.
  -- One that fails (a card whose `duel` a reseed dropped gives its ban no days) writes no ban and no row and leaves the settlement and the other duels standing (duels_settle).
  for hundred in
    with sums as materialized (select l.character, sum(l.amount) as amount from ledger l where l.settlement = settled group by l.character)
    select jsonb_agg(jsonb_build_object('play', d.play, 'caster', d.caster, 'target', d.target, 'numbers', d.duel, 'caster_amount', coalesce(x.amount, 0), 'target_amount', coalesce(y.amount, 0)) order by d.nth) as duels
    from duel_plays(window_start, window_end) with ordinality d(play, caster, target, duel, nth)
    left join sums x on x.character = d.caster
    left join sums y on y.character = d.target
    -- A duel whose card has no `duel` left is never decided, so it is a list of its own and undoes no other's.
    cross join lateral (select d.duel is null as dropped, case when d.duel is null then d.nth else (d.nth - 1) / 100 end as part) g
    group by g.dropped, g.part
    order by g.dropped, g.part
  loop
    perform duels_settle(settled, hundred.duels);
  end loop;

  -- Masks change at the tally, and the season's last window reveals it, in this transaction:
  -- written once with the window, so a retried window posts neither twice (0007). Each is a
  -- block of its own, so one that cannot be written (the instance's words lost, say) leaves
  -- what waited for the next settlement and says why, and never holds back the Aura: the way
  -- out is an admin's seed of what is missing, after which the next settlement does them. The
  -- tally goes first, and a Turn it makes take effect at this window's end, the season's last,
  -- is the next season's: the reveal reads only what began before its end.
  begin
    tally := masks_change(window_end);
  exception when others then
    masks_failed := sqlerrm;
  end;
  if season_end <= window_end then
    begin
      revealed := reveal_season(window_end);
    exception when others then
      reveal_failed := sqlerrm;
    end;
  end if;

  return jsonb_strip_nulls(jsonb_build_object('applied', true, 'settlement', settled,
    'entries', (select count(*) from ledger where settlement = settled),
    'tally', tally, 'revealed', revealed -> 'season', 'masks', masks_failed, 'reveal', reveal_failed));
end $function$;

CREATE OR REPLACE FUNCTION public.react(target uuid, through uuid, reaction text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid := auth.uid();
  cap integer := (setting('reactionCap'))::integer;
  target_kind text;
  own boolean;
  held text[];
  free_slot integer;
  local_play uuid;
begin
  if caller is null then raise exception 'sign in to react' using hint = 'kayfabb.refusal', errcode = '28000'; end if;
  perform played_by(through, caller);
  perform not_banned(through);
  if not exists (select 1 from reaction_kinds k where k.key = reaction) then
    -- Not one of the instance's: it may be one a card added to this post (its key starts with `x-`; one probe of post_reaction_kinds, found by its primary key).
    if reaction like 'x-%' then select p.play into local_play from post_reaction_kinds p where p.post = target and p.key = reaction; end if;
    if local_play is null then
      raise exception 'there is no reaction "%"', reaction using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    if card_ended(local_play) then
      raise exception 'that reaction is no longer offered on this post' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
  end if;
  -- A retired instance kind keeps its reactions and tallies and is no longer given (a local `x-` kind is never in reaction_kinds).
  if exists (select 1 from reaction_kinds k where k.key = reaction and k.retired) then
    raise exception 'the reaction "%" is retired', reaction using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- The System's own Acts (a tally, the reveal) have no author, and no author's player to hold the
  -- caller apart from: they are reacted to like any Act, and pay nobody (settle.ts).
  select a.kind, coalesce(c.owner = caller, false) or held_by(a.character, caller, a.created_at) into target_kind, own
  from acts a left join characters c on c.id = a.character where a.id = target;
  if target_kind is null then
    raise exception 'there is no such Act' using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  if target_kind = 'edit' then raise exception 'an edit is not reacted to; react to the post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if target_kind in ('poll', 'ballot', 'poll_close') then raise exception 'a poll is not reacted to; react to the post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- A gift is no one's to react to (design, section 5): it earns nothing, and settlement and the estimate leave it out.
  if target_kind = 'donation' then raise exception 'a gift cannot be reacted to' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- The caller's own: a character they hold now, or held when the Act was made (0524). Both are the caller's own facts, so the refusal says nothing of who else has held it: a player
  -- who gave a character up may react to what its next player writes, and is refused only on what they wrote themselves.
  if own then
    raise exception 'your characters cannot react to each other' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;

  select coalesce(array_agg(r.kind order by r.slot), '{}') into held
  from reactions r where r.act = target and r.reactor_account = caller;
  -- The lowest free slot, so a slot given back (a reaction removed, later) is taken again rather
  -- than colliding for ever. The slot only makes two reactions at once collide; the cap is held
  -- by the count above, so lowering reactionCap later leaves existing reactions as they are.
  select min(g) into free_slot from generate_series(1, cardinality(held) + 1) g
  where not exists (select 1 from reactions r where r.act = target and r.reactor_account = caller and r.slot = g);
  if reaction = any (held) then
    raise exception 'you have already left that reaction here' using hint = 'kayfabb.refusal', errcode = '23505';
  end if;
  if cardinality(held) >= cap then
    raise exception 'you have left % reactions here, the most there are', cap using hint = 'kayfabb.refusal', errcode = '23514';
  end if;

  begin
    insert into reactions (act, reactor_character, reactor_account, kind, slot)
    values (target, through, caller, reaction, free_slot);
  exception when unique_violation then
    -- Another reaction of this player's landed between the read above and this write.
    raise exception 'you reacted here twice at once; try again' using hint = 'kayfabb.refusal', errcode = '40001';
  end;
  insert into reaction_tallies (act, kind, count) values (target, reaction, 1)
  on conflict (act, kind) do update set count = reaction_tallies.count + 1;
  -- A reaction springs nothing: who reacted is a private fact, so no card lands on or by it (face-down Moves, design section 2).

  return jsonb_build_object('act', target, 'thread', (select thread from acts where id = target),
    'tally', case when exists (select 1 from post_veils_live v where v.post = target and v.veil = 'totals') then null
                  else (select coalesce(jsonb_object_agg(t.kind, t.count order by t.kind), '{}') from reaction_tallies t where t.act = target) end);
end $function$;
