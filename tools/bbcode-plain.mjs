/**
 * Makes the SQL test that holds the database's plain words to the engine's: supabase/tests/
 * 0117-bbcode-plain.sql, one `do` block asserting, for every fixture in
 * engine/bbcode/plain.fixtures.ts, that `bbcode_plain(body)` (supabase/migrations/0117_search.sql)
 * gives the fixture's `plain` once each run of whitespace is collapsed to one space, and, for a fixture that names an
 * `excerptOf` and an `excerpt`, that `bbcode_walk(body, excerptOf)` (supabase/migrations/0144_quote_conditions.sql, which
 * `bbcode_plain` now wraps) gives the same `plain` and that excerpt, and, for a fixture with `quotes`, that
 * `bbcode_walk(body, null).quotes` is that list of every real quote's Act, for a fixture with `outer`, that `.outer_quotes` is that list of the quotes in no other real quote, and, for a fixture with `held` or `source`, that `bbcode_walk(body, null).held` and `.source`
 * (supabase/migrations/0393_forged_quotes.sql) are the quote texts and the version source `quoteHeld` and `quoteSource` (engine/bbcode/quoted.ts) give.
 * A fixture's `forged` (the posts whose quotes in the body are counterfeits) is passed to every one of these walks, here and in the engine. The same
 * fixtures are held against `visibleText(parse(body))` and `excerptText(parse(body), excerptOf)` by engine/bbcode/plain.test.ts, so the two
 * walks of a post's words are one list in two languages ("Two lists that must agree are one list").
 *
 *   node tools/bbcode-plain.mjs
 *
 * writes the SQL test. tools/check-bbcode-plain.mjs holds the written file to exactly what
 * `sqlTests` makes, and tools/test-bbcode-plain.mjs drives that red.
 *
 * The fixtures are read as text, not imported: the module is TypeScript and the list in it is JSON
 * after PREFIX, the way tools/name-folds.mjs reads engine/rules/name-folds.data.ts.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FIXTURES = 'engine/bbcode/plain.fixtures.ts';
export const TESTS = 'supabase/tests/0117-bbcode-plain.sql';
export const PREFIX = 'export const PLAIN_FIXTURES: readonly PlainFixture[] = ';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The fixtures, read back from the TypeScript module; a module that is not in the shape is an error. */
export function readFixtures(text) {
  const at = text.indexOf(PREFIX);
  if (at < 0) throw new Error(`${FIXTURES}: no "${PREFIX.trim()}"`);
  const body = text.slice(at + PREFIX.length).trimEnd();
  if (!body.endsWith(';')) throw new Error(`${FIXTURES}: the list does not end with ";"`);
  const list = JSON.parse(body.slice(0, -1));
  if (!Array.isArray(list) || list.length === 0) throw new Error(`${FIXTURES}: the list is empty`);
  const names = new Set();
  for (const f of list) {
    if (typeof f?.name !== 'string' || typeof f.body !== 'string' || typeof f.plain !== 'string') throw new Error(`${FIXTURES}: a fixture without a name, a body and plain words: ${JSON.stringify(f)?.slice(0, 80)}`);
    if (names.has(f.name)) throw new Error(`${FIXTURES}: two fixtures named ${JSON.stringify(f.name)}`);
    names.add(f.name);
    if ((f.excerptOf === undefined) !== (f.excerpt === undefined)) throw new Error(`${FIXTURES}: the fixture ${JSON.stringify(f.name)} names an excerptOf or an excerpt without the other`);
    if (f.excerptOf !== undefined && !UUID.test(f.excerptOf)) throw new Error(`${FIXTURES}: the excerptOf of ${JSON.stringify(f.name)} is not an Act id`);
    if (f.excerpt !== undefined && typeof f.excerpt !== 'string') throw new Error(`${FIXTURES}: the excerpt of ${JSON.stringify(f.name)} is not a string`);
    if (f.quotes !== undefined && !(Array.isArray(f.quotes) && f.quotes.every((q) => typeof q === 'string' && UUID.test(q)))) throw new Error(`${FIXTURES}: the quotes of ${JSON.stringify(f.name)} are not a list of Act ids`);
    if (f.outer !== undefined && !(Array.isArray(f.outer) && f.outer.every((q) => typeof q === 'string' && UUID.test(q)))) throw new Error(`${FIXTURES}: the outer of ${JSON.stringify(f.name)} is not a list of Act ids`);
    if (f.held !== undefined && !(f.held !== null && typeof f.held === 'object' && !Array.isArray(f.held) && Object.entries(f.held).every(([a, qs]) => UUID.test(a) && Array.isArray(qs) && qs.every((ps) => Array.isArray(ps) && ps.every((p) => typeof p === 'string'))))) throw new Error(`${FIXTURES}: the held of ${JSON.stringify(f.name)} is not an object from an Act id to a list of quotes, each a list of pieces`);
    if (f.source !== undefined && typeof f.source !== 'string') throw new Error(`${FIXTURES}: the source of ${JSON.stringify(f.name)} is not a string`);
    if (f.forged !== undefined && !(Array.isArray(f.forged) && f.forged.every((q) => typeof q === 'string' && UUID.test(q)))) throw new Error(`${FIXTURES}: the forged of ${JSON.stringify(f.name)} is not a list of Act ids`);
  }
  return list;
}

/* Every string goes in a dollar-quoted literal. `$f$` ends one, so a fixture holding it, or ending in a `$` that would
   join it, cannot be written; the generator says so rather than writing a file that means something else. */
const TAG = '$f$';
const quoted = (s, what) => {
  if (s.includes(TAG) || s.endsWith('$')) throw new Error(`${FIXTURES}: ${what} holds "${TAG}" or ends in "$", which a dollar-quoted literal cannot carry`);
  return `${TAG}${s}${TAG}`;
};

/** The text of the SQL test for these fixtures. */
export function sqlTests(fixtures) {
  const rows = fixtures.map((f) => `    (${quoted(f.name, `the name ${JSON.stringify(f.name)}`)}, ${quoted(f.body, `the body of ${JSON.stringify(f.name)}`)}, ${quoted(f.plain, `the plain words of ${JSON.stringify(f.name)}`)}, ${f.excerptOf === undefined ? 'null' : quoted(f.excerptOf, `the excerptOf of ${JSON.stringify(f.name)}`)}, ${f.excerpt === undefined ? 'null' : quoted(f.excerpt, `the excerpt of ${JSON.stringify(f.name)}`)}, ${f.outer === undefined ? 'null' : `array[${f.outer.map((q) => quoted(q, `an outer quote of ${JSON.stringify(f.name)}`)).join(', ')}]::text[]`}, ${f.quotes === undefined ? 'null' : `array[${f.quotes.map((q) => quoted(q, `a quote of ${JSON.stringify(f.name)}`)).join(', ')}]::text[]`}, ${f.held === undefined ? 'null' : `${quoted(JSON.stringify(f.held), `the held of ${JSON.stringify(f.name)}`)}::jsonb`}, ${f.source === undefined ? 'null' : quoted(f.source, `the source of ${JSON.stringify(f.name)}`)}, ${f.forged === undefined ? 'null' : `array[${f.forged.map((q) => quoted(q, `a forged post of ${JSON.stringify(f.name)}`)).join(', ')}]::uuid[]`})`);
  return [
    `-- Generated by tools/bbcode-plain.mjs from ${FIXTURES}. Do not edit by hand: tools/check-bbcode-plain.mjs fails the build on any difference.`,
    '-- bbcode_plain (supabase/migrations/0117_search.sql, now the wrapper of bbcode_walk in 0144_quote_conditions.sql) mirrors engine/bbcode/visible.ts over engine/bbcode/parse.ts; this holds it to the words',
    '-- the engine gives for each fixture, with each run of whitespace collapsed to one space (a separator is only a word boundary to the index),',
    '-- and, for a fixture with an excerptOf, holds bbcode_walk(body, excerptOf) to the plain words and the excerpt that excerptText gives,',
    '-- and, for a fixture with quotes, holds bbcode_walk(body, null) to the list of every real quote\'s Act that quotedActs gives,',
    '-- and, for a fixture with outer, holds its outer_quotes column to the list outerQuotes gives (the quotes that stand in no other real quote),',
    '-- and, for a fixture with held or source, holds its held and source columns to what quoteHeld and quoteSource (engine/bbcode/quoted.ts) give;',
    '-- every one of these reads the body with the fixture\'s forged list (the posts whose quotes in it are counterfeits), as parse\'s third argument does.',
    '',
    'do $test$',
    'declare',
    '  f record;',
    '  got text;',
    '  walked record;',
    'begin',
    '  for f in',
    '    select * from (values',
    rows.join(',\n'),
    '    ) as v (name, body, plain, excerptof, excerpt, outerq, quotes, held, source, forged)',
    '  loop',
    "    got := btrim(regexp_replace(bbcode_plain(f.body, coalesce(f.forged, '{}')), '[\\u0009-\\u000d ]+', ' ', 'g'), ' ');",
    '    if got is distinct from f.plain then',
    "      raise exception 'bbcode_plain: fixture \"%\" gave %, wanted %', f.name, to_json(got), to_json(f.plain);",
    '    end if;',
    '    if f.excerptof is not null then',
    '      select * into walked from bbcode_walk(f.body, f.excerptof::uuid, coalesce(f.forged, \'{}\'));',
    "      got := btrim(regexp_replace(walked.plain, '[\\u0009-\\u000d ]+', ' ', 'g'), ' ');",
    '      if got is distinct from f.plain then',
    "        raise exception 'bbcode_walk: fixture \"%\" gave plain %, wanted %', f.name, to_json(got), to_json(f.plain);",
    '      end if;',
    "      got := btrim(regexp_replace(walked.excerpt, '[\\u0009-\\u000d ]+', ' ', 'g'), ' ');",
    '      if got is distinct from f.excerpt then',
    "        raise exception 'bbcode_walk: fixture \"%\" gave excerpt %, wanted %', f.name, to_json(got), to_json(f.excerpt);",
    '      end if;',
    '    end if;',
    '    if f.quotes is not null then',
    '      if (select w.quotes from bbcode_walk(f.body, null, coalesce(f.forged, \'{}\')) w) is distinct from f.quotes then',
    "        raise exception 'bbcode_walk: fixture \"%\" gave quotes %, wanted %', f.name, to_json((select w.quotes from bbcode_walk(f.body, null, coalesce(f.forged, '{}')) w)), to_json(f.quotes);",
    '      end if;',
    '    end if;',
    '    if f.outerq is not null then',
    '      if (select w.outer_quotes from bbcode_walk(f.body, null, coalesce(f.forged, \'{}\')) w) is distinct from f.outerq then',
    "        raise exception 'bbcode_walk: fixture \"%\" gave outer quotes %, wanted %', f.name, to_json((select w.outer_quotes from bbcode_walk(f.body, null, coalesce(f.forged, '{}')) w)), to_json(f.outerq);",
    '      end if;',
    '    end if;',
    '    if f.held is not null then',
    '      if (select w.held from bbcode_walk(f.body, null, coalesce(f.forged, \'{}\'), true) w) is distinct from f.held then',
    "        raise exception 'bbcode_walk: fixture \"%\" gave held %, wanted %', f.name, (select w.held from bbcode_walk(f.body, null, coalesce(f.forged, '{}'), true) w), f.held;",
    '      end if;',
    '    end if;',
    '    if f.source is not null then',
    '      if (select w.source from bbcode_walk(f.body, null, coalesce(f.forged, \'{}\'), true) w) is distinct from f.source then',
    "        raise exception 'bbcode_walk: fixture \"%\" gave source %, wanted %', f.name, to_json((select w.source from bbcode_walk(f.body, null, coalesce(f.forged, '{}'), true) w)), to_json(f.source);",
    '      end if;',
    '    end if;',
    '    -- the default walk builds neither: a reader that never uses them does not pay for them (search\'s cold-read budget)',
    "    if (select w.held from bbcode_walk(f.body, null, coalesce(f.forged, '{}')) w) is distinct from '{}'::jsonb or (select w.source from bbcode_walk(f.body, null, coalesce(f.forged, '{}')) w) is not null then",
    "      raise exception 'bbcode_walk: fixture \"%\" built held or source without being asked', f.name;",
    '    end if;',
    '  end loop;',
    'end',
    '$test$;',
    '',
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fixtures = readFixtures(fs.readFileSync(FIXTURES, 'utf8'));
  fs.writeFileSync(TESTS, sqlTests(fixtures));
  console.log(`wrote ${TESTS}: ${fixtures.length} fixtures`);
}
