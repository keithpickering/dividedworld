-- Acceptance for Task 4 of docs/plans/2027-01-01-picture-descriptions-plan.md, spec 4: the words of a picture are in no visible text,
-- and bbcode_plain gives what visibleText gives for the bodies of specs 1 to 3.
do $$
declare
  a constant text := 'https://x.example/a.png';
  c record;
  got text;
begin
  for c in
    select * from (values
      ('4: words', 'a [img=my son]' || a || '[/img] b', 'a b'),
      ('4: quoted words', 'a [img="my son"]' || a || '[/img] b', 'a b'),
      ('4: spaced words', 'a [img=  my son  ]' || a || '[/img] b', 'a b'),
      ('4: long words', 'a [img=' || repeat('y', 400) || ']' || a || '[/img] b', 'a b'),
      ('4: surrogate pair at the cut', 'a [img=' || repeat('x', 299) || U&'\+01F600' || 'tail]' || a || '[/img] b', 'a b'),
      ('4: no words', 'a [img]' || a || '[/img] b', 'a b'),
      ('4: empty value', 'a [img=]' || a || '[/img] b', 'a b'),
      ('4: blank value', 'a [img=  ]' || a || '[/img] b', 'a b'),
      ('4: width', 'a [img=200]' || a || '[/img] b', 'a b'),
      ('4: size', 'a [img=200x100]' || a || '[/img] b', 'a b'),
      ('4: spaced size', 'a [img=200 x 100]' || a || '[/img] b', 'a b'),
      ('4: size with a cross', 'a [img=200×100]' || a || '[/img] b', 'a b'),
      ('4: size with a capital', 'a [img=200X100]' || a || '[/img] b', 'a b'),
      ('4: pixels', 'a [img=200px]' || a || '[/img] b', 'a b'),
      ('4: quoted size', 'a [img="200x100"]' || a || '[/img] b', 'a b'),
      ('4: percent', 'a [img=50%]' || a || '[/img] b', 'a b'),
      ('4: bad address', '[img=words]javascript:x[/img]', '[img=words]javascript:x[/img]'),
      ('4: no closer', '[img=words]' || a, '[img=words]' || a)
    ) as v(name, body, plain)
  loop
    got := btrim(regexp_replace(bbcode_plain(c.body), '[\u0009-\u000d ]+', ' ', 'g'), ' ');
    if got is distinct from c.plain then
      raise exception '%: bbcode_plain gave %, wanted %', c.name, to_json(got), to_json(c.plain);
    end if;
  end loop;
end $$;
