-- The Pound, Task 16 (docs/plans/2026-12-21-the-pound-plan.md): opening the Pound opens nothing of the service's. No client runs these functions or reads these tables.
--
-- Not decided by the Spec, so not asserted: anything about other roles.

do $$
declare r text; f text; t text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach f in array array['close_file(uuid, text, uuid, text, text)', 'file_letters(uuid)', 'files_due(integer)', 'refund_stale_files(integer)', 'move_mask(uuid, uuid, uuid, timestamptz)',
                             'held_by(uuid, uuid, timestamptz)', 'stretches_of(uuid)', 'adoption_judge()', 'adoption_character(uuid)', 'adoption_names(uuid)'] loop
      if has_function_privilege(r, f, 'execute') then raise exception '% can run %', r, f; end if;
    end loop;
    foreach t in array array['character_owners', 'pound_stays', 'pound_leaves', 'adoption_files', 'adoption_letters', 'adoption_rulings', 'letter_refunds', 'pound_reclaims'] loop
      if has_table_privilege(r, t, 'select') or has_any_column_privilege(r, t, 'select') then raise exception '% can read %', r, t; end if;
    end loop;
  end loop;
end $$;
