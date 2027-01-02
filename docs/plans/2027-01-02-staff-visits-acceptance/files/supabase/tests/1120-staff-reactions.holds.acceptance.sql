-- Acceptance, holds before the build: no player reacts through a staff character (Task 2; supabase/migrations/1120_staff_reactions.sql).

do $$
declare
  ann uuid := tests.account('srh-ann'); bob uuid := tests.account('srh-bob');
  annie uuid := tests.character(ann, 'Srh Annie');
  p uuid := tests.post(annie, tests.thread('Staff mask'), 'Held.');
  one uuid; went boolean := true;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Srh One', 'srh-one', 'persona', now()) returning id into one;
  perform tests.become(bob);
  begin perform react(p, one, 'up'); exception when others then went := false; end;
  perform tests.unbecome();
  if went then raise exception 'a player reacted through a staff character'; end if;
  if exists (select 1 from reactions where act = p) or exists (select 1 from reaction_tallies where act = p) then
    raise exception 'a refused reaction through a staff character was written';
  end if;
end $$;
