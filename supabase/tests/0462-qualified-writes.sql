-- A thread and a reply commit, and the commit drains the live lists (supabase/migrations/0462_qualified_writes.sql).
--
-- On 28 November making a thread on dw.gripe failed at commit: live_lists_flush (0455), the deferred constraint trigger that drains live_list_queue, drained it with a bare `delete ... returning`, and a
-- deployed session loads pg-safeupdate, which refuses a DELETE with no WHERE. 0462 drains it `where true`. This file commits through the path a player takes: start_thread and then post, each as a signed-in
-- player on a connection of its own (tests.commit), so the trigger fires at a real commit and not at `set constraints all immediate`.
--
-- 1. The thread and the reply are committed, the queue is empty after each commit, and each commit sent the thread's `row` on its board and the board's entry on `index`.
-- 2. A transaction that queues twice, flushing between, drains both: the second flush is not skipped as one already sent.
--
-- Every session on a file's clone loads pg-safeupdate, as a deployed session does (#1305; tools/test-sql.mjs, PRELOAD), so with 0462 removed this file fails as dw.gripe did: `DELETE requires a WHERE clause`,
-- from live_lists_flush() line 16, at the first commit. tools/check-qualified-writes.mjs is red on 0455 as written too, in the build, before any database.

do $$
declare
  ann uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  general uuid := (select b.id from boards b where b.slug = 'general');
  t uuid;
  rows_sent integer;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'flush-ann@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into characters (id, owner, name, debuted_at) values (%2$L, %1$L, 'Flush Ann', now() - interval '60 days');
    insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', now() - interval '60 days');
  $sql$, ann, a));

  -- 1. A thread, as the player makes one, committed.
  perform tests.commit(format($sql$
    do $d$ begin perform tests.become(%1$L); perform start_thread('general', %2$L, 'Committed through the flush', 'The first words.'); end $d$;
  $sql$, ann, a));
  t := (select x.id from threads x where x.title = 'Committed through the flush');
  if t is null then raise exception 'the thread did not commit'; end if;
  if exists (select 1 from live_list_queue) then raise exception 'the commit left live_list_queue holding % row(s)', (select count(*) from live_list_queue); end if;
  rows_sent := (select count(*) from broadcasts_due b where b.topic = 'board:' || general and b.event = 'row' and b.payload ->> 'id' = t::text);
  if rows_sent <> 1 then raise exception 'the thread''s commit sent % `row` event(s) for it on its board, not 1', rows_sent; end if;
  if not exists (select 1 from broadcasts_due b where b.topic = 'index' and b.event = 'board' and b.payload ->> 'id' = general::text) then
    raise exception 'the thread''s commit sent no `board` entry on index';
  end if;

  -- 1. A reply, committed.
  perform tests.commit(format($sql$
    do $d$ begin perform tests.become(%1$L); perform post(%3$L, %2$L, 'A reply that lands.'); end $d$;
  $sql$, ann, a, t));
  if (select count(*) from acts x where x.thread = t and x.kind = 'post') is distinct from 2 then raise exception 'the reply did not commit'; end if;
  if exists (select 1 from live_list_queue) then raise exception 'the reply''s commit left live_list_queue holding rows'; end if;
  rows_sent := (select count(*) from broadcasts_due b where b.topic = 'board:' || general and b.event = 'row' and b.payload ->> 'id' = t::text);
  if rows_sent <> 2 then raise exception 'after the reply, % `row` event(s) were sent for the thread, not 2', rows_sent; end if;
end $$;

-- 2. Two flushes in one transaction: each drains what was queued before it.
do $$
declare
  ann uuid := tests.account('flush-twice');
  a uuid := tests.character(ann, 'Flush Twice', 'alpha', now() - interval '60 days');
  t1 uuid := tests.thread('First of two');
  t2 uuid := tests.thread('Second of two');
begin
  perform tests.post(a, t1, 'One.');
  set constraints all immediate;
  set constraints all deferred;
  if exists (select 1 from live_list_queue) then raise exception 'the first flush left the queue holding rows'; end if;
  perform tests.post(a, t2, 'Two.');
  set constraints all immediate;
  set constraints all deferred;
  if exists (select 1 from live_list_queue) then raise exception 'the second flush left the queue holding rows'; end if;
  if not exists (select 1 from broadcasts_due b where b.event = 'row' and b.payload ->> 'id' = t2::text) then raise exception 'the second flush sent no `row` for its thread'; end if;
end $$;
