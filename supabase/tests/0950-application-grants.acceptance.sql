-- Acceptance for Task 7 of docs/plans/2026-12-30-short-application-plan.md, case 6: a player can call my_application(), a visitor cannot.

do $$
declare
  player uuid := tests.account('grants-player');
  answered jsonb;
begin
  perform tests.become(player);
  answered := my_application();
  if answered is not null then raise exception '6: a player with no application was answered %', answered; end if;
  perform tests.unbecome();

  perform tests.become_anon();
  begin
    perform my_application();
    raise exception '6: anon called my_application';
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
end $$;
