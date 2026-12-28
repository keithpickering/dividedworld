-- Acceptance: the new read is granted to players (docs/plans/2026-12-27-log-page-reads-plan.md, Task 3): authenticated can call log_page(null, 200), and anon is refused it.
--
-- Not decided by the Spec, so not asserted: who else holds the grant, and the grants of log_keys and log_reached.

select tests.unbecome();

do $$
declare
  ann uuid := tests.account('lgr-ann');
  code text; said text; d jsonb;
begin
  perform tests.character(ann, 'Lgr Ann');
  perform tests.become(ann);
  begin
    d := log_page(null, 200);
  exception when others then
    code := sqlstate; said := sqlerrm;
  end;
  perform tests.unbecome();
  if code is not null then raise exception 'a player calling log_page(null, 200) is refused: % %', code, said; end if;
  if d is null or not d ? 'before' then raise exception 'log_page(null, 200) answered no page: %', d; end if;

  code := null;
  perform tests.become_anon();
  begin
    perform log_page(null, 200);
    code := 'answered';
  exception when others then
    code := sqlstate;
  end;
  perform tests.unbecome();
  if code is distinct from '42501' then raise exception 'a visitor calling log_page(null, 200) is refused with 42501, not %', code; end if;
end $$;
