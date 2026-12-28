-- An owed line and a Boss's answer to a request that quote a post write the `quote` alert to its author, as a chatter reply does (0600). The owner's answer on #2641, 2026-12-25.
--
--   staff_quote_alert    the one copy of a staff post's quote alert; staff_post_alerts (0600) calls it.
--   boss_request_reply   alerts the author of the request it answers, in the Boss's own words or from stock: granted, refused, or lapsed.
--   pay_owed_line        alerts the author of the post its line quotes. A lapse is the only line that quotes one today; a line that quotes nothing alerts nobody.
--
-- An outcome post (post_outcome) still writes none: the ruling it is about usually has an alert of its own. No other alert is written for a refused or lapsed request, or for the answer that grants one; the move a grant queues may alert when it
-- lands, which is another event. A tag in these posts stays as typed and alerts nobody.
--
-- Discloses nothing new: the alert is the account's own to read, no answer says whether one was written, and a veiled author stays veiled in the post. No state is added.

-- The author of the post a staff post quotes, told once. The target is read back from the Act, since a quote may have been turned into a plain reply as it was written.
create function staff_quote_alert(written uuid) returns void
language sql set search_path = public, pg_temp as $$
  select write_alert(t.character, 'quote', null, x.id, null)
  from acts x join acts t on t.id = x.target_act_id
  where x.id = written and x.kind = 'post'
$$;
revoke execute on function staff_quote_alert(uuid) from public, anon, authenticated, service_role;

-- staff_post_alerts (0600), its quote alert through staff_quote_alert.
create or replace function staff_post_alerts(written uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  perform write_mentions((select x.payload ->> 'body' from acts x where x.id = written), written, null);
  perform staff_quote_alert(written);
end $$;

-- boss_request_reply (0445): the request's author is told.
create or replace function boss_request_reply(boss text, in_thread uuid, request_act uuid, stock text, own_line text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  lines jsonb;
  body text := nullif(btrim(coalesce(own_line, ''), E' \t\n\r\f\v'), '');
  boss_name text;
  boss_id uuid;
  asker text;
  posted uuid;
begin
  if body is null then
    lines := stock_lines(boss_request_reply.stock, boss_request_reply.boss);
    if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) = 0 or jsonb_typeof(lines -> 0) is distinct from 'string' then return null; end if;
    select c.name, c.id into boss_name, boss_id from characters c where c.staff = boss_request_reply.boss;
    select k.name into asker from acts_public a join characters_public k on k.id = a.character where a.id = boss_request_reply.request_act;
    body := fill_tokens(lines ->> floor(random() * jsonb_array_length(lines))::integer,
      jsonb_build_object('boss', coalesce(boss_name, ''), 'asker', coalesce(asker, '')) || pronoun_tokens('boss', boss_id));
  end if;
  posted := (write_staff_act(boss_request_reply.boss, 'post', in_thread, boss_request_reply.request_act, jsonb_build_object('body', body)) ->> 'id')::uuid;
  perform staff_quote_alert(posted);
  return posted;
end $$;

-- pay_owed_line (0445): the quoted post's author is told, in the write that posts the line, so a line paid twice tells them once. boss_request_reply tells them itself.
create or replace function pay_owed_line(owed bigint, body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  w lines_owed%rowtype;
  p lines_paid%rowtype;
  words text := nullif(btrim(coalesce(pay_owed_line.body, ''), E' \t\n\r\f\v'), '');
  most integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'postMaxLength'), 2000);
  posted uuid;
  how text;
  why text;
  mv record;
  stock text;
begin
  if pay_owed_line.owed is null then raise exception 'pay_owed_line needs the owed line' using errcode = '22023'; end if;
  perform 1 from lines_owed_open o where o.owed = pay_owed_line.owed for update;
  if not found then
    select * into p from lines_paid x where x.owed = pay_owed_line.owed;
    if found then return jsonb_build_object('owed', p.owed, 'how', p.how, 'act', p.act, 'reason', p.reason, 'already', true); end if;
    raise exception 'there is no owed line %', pay_owed_line.owed using errcode = 'P0002';
  end if;
  select * into w from lines_owed x where x.id = pay_owed_line.owed;
  begin
    if w.line_key = 'requestLapsed' and not staff_request_post_public(w.target) then
      why := 'the request is no longer public';
    elsif words is not null then
      posted := (write_staff_act(w.staff, 'post', w.thread, w.target, jsonb_build_object('body', left(words, most))) ->> 'id')::uuid;
      perform staff_quote_alert(posted);
      how := 'voiced';
    elsif w.line_key = 'requestLapsed' then
      posted := boss_request_reply(w.staff, w.thread, w.target, 'requestLapsed', null);
      if posted is null then why := 'the speaker has no stock line for requestLapsed'; else how := 'stock'; end if;
    elsif w.line_key = 'bossArrival' then
      if stock_lines('bossArrival', w.staff) is null then
        why := 'the speaker has no stock line for bossArrival';
      else
        posted := (write_staff_act(w.staff, 'post', w.thread, w.target, jsonb_build_object('body', left(system_line('bossArrival', null, null, w.staff), most))) ->> 'id')::uuid;
        perform staff_quote_alert(posted);
        how := 'stock';
      end if;
    else
      select a.payload ->> 'kind' as kind, a.payload -> 'params' as params into mv from acts a where a.id = w.cause_act;
      if not found then
        why := 'the move this line is about is not there';
      else
        stock := system_line(w.line_key, mv.kind, mv.params, coalesce(w.facts ->> 'maker', w.staff), w.staff);
        posted := (write_staff_act(w.staff, 'post', w.thread, w.target, jsonb_build_object('body', left(stock, most))) ->> 'id')::uuid;
        perform staff_quote_alert(posted);
        how := 'stock';
      end if;
    end if;
  exception when others then
    if sqlstate in ('55P03', '40P01', '40001', '57014', '57P01') or sqlstate like '53%' or sqlstate like '08%' then raise; end if;
    posted := null;
    how := null;
    why := left(sqlerrm || ' (' || sqlstate || ')', 480);
  end;
  if posted is null then
    perform settle_owed_line(w.id, 'unsaid', null, coalesce(why, 'the line could not be posted'));
    return jsonb_build_object('owed', w.id, 'how', 'unsaid', 'act', null, 'reason', coalesce(why, 'the line could not be posted'), 'already', false);
  end if;
  perform settle_owed_line(w.id, how, posted, null);
  return jsonb_build_object('owed', w.id, 'how', how, 'act', posted, 'reason', null, 'already', false);
end $$;
