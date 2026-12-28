# Amendments

01 supabase/functions/meet/meet-source-url.acceptance.test.ts (Task 4): the two-feed case expected `source_url` to read `null` for `f4`, the item with no link, under a strict `deepEqual`; the spec, and this file's own "f2 / f3" case, say such a pitch has no `source_url` key, which reads `undefined`. The case's `links.f4` becomes `undefined` (its type `string | undefined`). Nothing else changes.
