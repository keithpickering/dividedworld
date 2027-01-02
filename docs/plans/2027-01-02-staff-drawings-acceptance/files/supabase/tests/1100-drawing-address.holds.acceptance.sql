-- Acceptance for Task 1 of docs/plans/2027-01-02-staff-drawings-plan.md, spec 4 for the bodies of specs 2 and 3: what is text is text.
do $$
declare
  body text;
  got text;
begin
  foreach body in array array[
    '[img]drawing:[/img]', '[img]drawing:A.png[/img]', '[img]drawing:a.gif[/img]', '[img]drawing:a/b.png[/img]', '[img]drawing:../a.png[/img]',
    '[img]drawing:a.png?x=1[/img]', '[img]drawing:' || repeat('a', 81) || '.png[/img]', '[img]Drawing:a.png[/img]',
    '[video]drawing:a.png[/video]', '[url]drawing:a.png[/url]'
  ]
  loop
    got := btrim(regexp_replace(bbcode_plain(body), '[\u0009-\u000d ]+', ' ', 'g'), ' ');
    if got is distinct from body then
      raise exception '4: bbcode_plain of % gave %', to_json(body), to_json(got);
    end if;
  end loop;
end $$;
