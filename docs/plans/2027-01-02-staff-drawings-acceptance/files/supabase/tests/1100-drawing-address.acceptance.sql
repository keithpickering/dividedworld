-- Acceptance for Task 1 of docs/plans/2027-01-02-staff-drawings-plan.md: spec 4 (bbcode_plain gives what visibleText gives for
-- a drawing), and the drawings bucket the plan's Words describe.
do $$
declare
  c record;
  got text;
  b record;
begin
  for c in
    select * from (values
      ('4: a drawing', 'a [img]drawing:a1-b2.png[/img] b'),
      ('4: words', 'a [img=my words]drawing:a1-b2.png[/img] b'),
      ('4: blanks', 'a [img]  drawing:a1-b2.png  [/img] b'),
      ('4: 80 characters', 'a [img]drawing:' || repeat('a', 80) || '.png[/img] b')
    ) as v(name, body)
  loop
    got := btrim(regexp_replace(bbcode_plain(c.body), '[\u0009-\u000d ]+', ' ', 'g'), ' ');
    if got is distinct from 'a b' then
      raise exception '%: bbcode_plain gave %', c.name, to_json(got);
    end if;
  end loop;

  select * into b from storage.buckets where id = 'drawings';
  if not found then raise exception 'bucket: there is no drawings bucket'; end if;
  if b.public is not true then raise exception 'bucket: it is not public'; end if;
  if b.allowed_mime_types is distinct from array['image/png'] then raise exception 'bucket: its types are %', b.allowed_mime_types; end if;
  if b.file_size_limit is distinct from 1000000 then raise exception 'bucket: its size limit is %', b.file_size_limit; end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and (coalesce(qual, '') || coalesce(with_check, '')) like '%drawings%') then
    raise exception 'bucket: a policy on storage.objects names it';
  end if;
end $$;
