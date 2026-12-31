-- More than one set of pronouns (docs/plans/2026-12-30-multiple-pronouns-design.md, section 1; its plan, Task 2). The first set stays where it was, and the others go
-- inside the same object under `also`, a list of whole sets in order, absent for a character with one. So every stored row is already in the new shape, and nothing is
-- backfilled. `pronouns_hold` and `pronouns_lowered` (0124) are made again under the same signatures, so the column's check, the setting's rule, the seed,
-- create_character and new_pronouns take the shape with nothing else redefined, and their grants stand.
--
-- The hold takes at most five sets (engine/rules/pronouns.ts's PRONOUN_SETS_MAX), none the same as another, no entry with its own `also`, and answers false, never an
-- error, for any other shape: SQL promises no order of evaluation, so each branch of `case` guards what is read after it.
create or replace function pronouns_hold(v jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case
    when jsonb_typeof(v) is distinct from 'object' then false
    when v ? 'also' then case when jsonb_typeof(v -> 'also') <> 'array' then false else
      jsonb_array_length(v -> 'also') <= 4 and pronouns_hold(v - 'also')
      and (select coalesce(bool_and(jsonb_typeof(e) = 'object' and not e ? 'also' and pronouns_hold(e)), true) from jsonb_array_elements(v -> 'also') e)
      and (select count(distinct e) = count(*) from (select v - 'also' as e union all select jsonb_array_elements(v -> 'also')) s) end
    else coalesce(
    (select count(*) from jsonb_object_keys(v)) = 6
    and v ?& array['subject', 'object', 'determiner', 'possessive', 'reflexive', 'plural']
    and jsonb_typeof(v -> 'plural') = 'boolean'
    and (select bool_and(jsonb_typeof(v -> k) = 'string'
           and char_length(v ->> k) between 1 and 12
           and (v ->> k) ~ U&'^[[:alpha:]][[:alpha:]\0300-\036F\1AB0-\1AFF\1DC0-\1DFF\20D0-\20FF\FE20-\FE2F]*([''\2019-][[:alpha:]][[:alpha:]\0300-\036F\1AB0-\1AFF\1DC0-\1DFF\20D0-\20FF\FE20-\FE2F]*)*$')
         from unnest(array['subject', 'object', 'determiner', 'possessive', 'reflexive']) k), false) end
$$;

-- Each form lowercased, in `also` too, in its order; an empty `also` is left out, the entry's own as the set's, so one set is stored as it always was.
create or replace function pronouns_lowered(v jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select case when jsonb_typeof(v) is distinct from 'object' then v else
    (select jsonb_object_agg(e.key, case
        when jsonb_typeof(e.value) = 'string' then to_jsonb(lower(e.value #>> '{}'))
        when e.key = 'also' and jsonb_typeof(e.value) = 'array' then (select coalesce(jsonb_agg(pronouns_lowered(x) order by n), '[]') from jsonb_array_elements(e.value) with ordinality a(x, n))
        else e.value end)
     from jsonb_each(v) e where not (e.key = 'also' and e.value = '[]'::jsonb)) end
$$;

-- set_profile (0124), the same signature, so its grants stand. One thing differs: a set given with no `also` key that, lowered, is the stored first set says nothing
-- about the others, and the stored value stands (an old tab's Edit profile sends it so). A set with the key, `[]` for one set, or another first set, replaces them all.
create or replace function set_profile(through uuid, title text, signature text, pip_style text, pronouns jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform acting(through);
  if char_length(coalesce(title, '')) > 40 then raise exception 'a title is at most 40 characters' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if char_length(coalesce(signature, '')) > 500 then raise exception 'a signature is at most 500 characters' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if not exists (select 1 from pip_styles s where s.key = coalesce(set_profile.pip_style, 'default')) then
    raise exception 'there is no pip style "%"', pip_style using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if set_profile.pronouns is not null and not pronouns_hold(pronouns_lowered(set_profile.pronouns)) then
    raise exception 'pronouns are five words of 1 to 12 letters' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  insert into character_profiles as p (character, title, signature, pip_style, pronouns)
  values (through, coalesce(title, ''), coalesce(signature, ''), coalesce(pip_style, 'default'), coalesce(pronouns_lowered(set_profile.pronouns), new_pronouns()))
  on conflict (character) do update set title = excluded.title, signature = excluded.signature, pip_style = excluded.pip_style,
    pronouns = case when not set_profile.pronouns ? 'also' and pronouns_lowered(set_profile.pronouns) = p.pronouns - 'also' then p.pronouns
      else coalesce(pronouns_lowered(set_profile.pronouns), p.pronouns) end,
    updated_at = now();
  return profile_projection(through);
end $$;
