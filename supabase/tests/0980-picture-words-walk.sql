-- 0980: bbcode_walk takes an [img=…] as it takes an [img], in every column (plain, excerpt, quotes, held, source, outer_quotes, excerpts, marked). `unquoted` is the body as written, so it alone differs, by the value.
do $$
declare
  a constant text := 'https://x.example/a.png';
  q constant uuid := '0f8fad5b-d9cb-469f-a165-70867728950e';
  shape text;
  tag text;
  body text;
  w record;
  bare record;
begin
  foreach shape in array array[
    'a %s b',
    '[quote=0f8fad5b-d9cb-469f-a165-70867728950e]a %s b[/quote] c',
    '[ispoiler]a %s b[/ispoiler]',
    '[spoiler=T]a %s b[/spoiler]',
    '[list][*]a %s b[/list]',
    '[quote=0f8fad5b-d9cb-469f-a165-70867728950e][url=https://a.example]a %s b[/url][/quote]',
    '[url]%s[/url]'
  ] loop
    foreach tag in array array['[img=my son]', '[img="my son"]', '[IMG=My Son]', '[img=]', '[img=200x100]', '[img=' || repeat('y', 400) || ']'] loop
      body := format(shape, tag || a || '[/img]');
      select * into w from bbcode_walk(body, q, '{}', true, false);
      select * into bare from bbcode_walk(format(shape, '[img]' || a || '[/img]'), q, '{}', true, false);
      if to_jsonb(w) - 'unquoted' is distinct from to_jsonb(bare) - 'unquoted' then
        raise exception 'walk of % differs from a plain [img]: % against %', to_json(body), to_jsonb(w) - 'unquoted', to_jsonb(bare) - 'unquoted';
      end if;
      select * into w from bbcode_walk(body, q, '{}', true, true);
      select * into bare from bbcode_walk(format(shape, '[img]' || a || '[/img]'), q, '{}', true, true);
      if to_jsonb(w) - 'unquoted' is distinct from to_jsonb(bare) - 'unquoted' then
        raise exception 'walk of every quote of % differs from a plain [img]', to_json(body);
      end if;
    end loop;
  end loop;
end $$;
