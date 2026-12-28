/**
 * Tests for the guard in tools/check-bbcode-plain.mjs.
 *
 *   node tools/test-bbcode-plain.mjs
 *
 * The guard holds supabase/tests/0117-bbcode-plain.sql to exactly what tools/bbcode-plain.mjs makes
 * from engine/bbcode/plain.fixtures.ts. A fixture dropped from the SQL test, one whose plain words
 * were changed in the SQL test only, one added to the fixtures only, and a line of the SQL test
 * edited by hand that is not an assertion must each fire; the real pair must stay clean.
 */
import fs from 'node:fs';
import { plainFaults, FIXTURES, TESTS } from './check-bbcode-plain.mjs';
import { readFixtures, sqlTests } from './bbcode-plain.mjs';

let pass = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) { pass++; console.log('  PASS  ' + name); }
  else { failures.push(name + (detail ? '  <- ' + detail : '')); console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : '')); }
}

const fixturesText = fs.readFileSync(FIXTURES, 'utf8');
const sqlText = fs.readFileSync(TESTS, 'utf8');
check('the real pair agrees', plainFaults(fixturesText, sqlText).length === 0, JSON.stringify(plainFaults(fixturesText, sqlText).slice(0, 3)));

const rows = sqlText.split('\n');
const row = rows.findIndex((l) => /^ {4}\(\$f\$a link with = /.test(l));
check('the poisons have a fixture row to work on', row > 0);
{
  const dropped = [...rows.slice(0, row), ...rows.slice(row + 1)].join('\n');
  check('a fixture dropped from the SQL test fires', plainFaults(fixturesText, dropped).length > 0);
}
{
  const changed = [...rows.slice(0, row), rows[row].replace(/\$f\$, null, null, null, null, null, null, null\)(,?)$/, ' changed$f$, null, null, null, null, null, null, null)$1'), ...rows.slice(row + 1)].join('\n');
  check('the poison for a changed plain really changed the row', changed !== sqlText);
  check('a fixture\'s plain words changed in the SQL test only fires', plainFaults(fixturesText, changed).length > 0);
}
{
  const list = readFixtures(fixturesText);
  const more = fixturesText.replace(/(export const PLAIN_FIXTURES[^=]*= )\[/, '$1[\n  { "name": "added to the fixtures only", "body": "[b]x[/b]", "plain": "x" },');
  check('the poison for an added fixture really added one', readFixtures(more).length === list.length + 1);
  check('a fixture added to the fixtures only fires', plainFaults(more, sqlText).length > 0);
  check('the SQL test made from the added fixture is clean', plainFaults(more, sqlTests(readFixtures(more))).length === 0);
}
{
  const first = rows.findIndex((l) => l.startsWith('begin'));
  const edited = [...rows.slice(0, first), '  -- an edit by hand', ...rows.slice(first)].join('\n');
  check('a line edited by hand that is not an assertion fires', plainFaults(fixturesText, edited).length > 0);
  check('a lost last line fires', plainFaults(fixturesText, rows.slice(0, -3).join('\n')).length > 0);
}
{
  // The excerpt lines: one fixture row that holds an excerpt, changed in the SQL test only, dropped to none, or made of an Act id that is not one.
  const exRow = rows.findIndex((l) => /^ {4}\(\$f\$the excerpt: one quote of the act\$f\$/.test(l));
  check('the poisons have an excerpt row to work on', exRow > 0 && /\$f\$cats in a quote\$f\$, null, null, null, null, null\),?$/.test(rows[exRow]), rows[exRow]);
  const wrongWords = [...rows.slice(0, exRow), rows[exRow].replace(/\$f\$cats in a quote\$f\$, null, null, null, null, null\)(,?)$/, '$f$cats in a quote and more$f$, null, null, null, null, null)$1'), ...rows.slice(exRow + 1)].join('\n');
  check('the poison for a changed excerpt really changed the row', wrongWords !== sqlText);
  check('an excerpt changed in the SQL test only fires', plainFaults(fixturesText, wrongWords).length > 0);
  const noExcerpt = [...rows.slice(0, exRow), rows[exRow].replace(/, \$f\$[^$]*\$f\$, \$f\$cats in a quote\$f\$, null, null, null, null, null\)(,?)$/, ', null, null, null, null, null, null, null)$1'), ...rows.slice(exRow + 1)].join('\n');
  check('the poison for a dropped excerpt really dropped it', noExcerpt !== sqlText);
  check('an excerpt dropped from the SQL test only fires', plainFaults(fixturesText, noExcerpt).length > 0);
  const list = readFixtures(fixturesText);
  check('the SQL test asserts bbcode_walk\'s excerpt', sqlText.includes('bbcode_walk(f.body, f.excerptof::uuid, coalesce(f.forged,') && sqlText.includes('f.excerpt'));
  const lone = fixturesText.replace(/"excerpt": "cats in a quote"/, '"note": "cats in a quote"');
  check('a fixture with an excerptOf and no excerpt is a sentence, never a throw', (() => { try { const fs = plainFaults(lone, sqlText); return fs.length === 1 && /excerpt/.test(fs[0]); } catch { return false; } })());
  const notAnId = fixturesText.replace(/"excerptOf": "0f8fad5b-d9cb-469f-a165-70867728950e",\n    "excerpt": "cats in a quote"/, '"excerptOf": "nope",\n    "excerpt": "cats in a quote"');
  check('an excerptOf that is not an Act id is a sentence, never a throw', (() => { try { const fs = plainFaults(notAnId, sqlText); return fs.length === 1 && /excerptOf/.test(fs[0]); } catch { return false; } })());
  check('the real list has fixtures with an excerpt', list.filter((f) => f.excerptOf !== undefined).length >= 12);
}
{
  // The quotes lines (Part 4 of the card notes): a fixture's list of every real quote's Act, held in the SQL test as an array the database's bbcode_walk must give.
  const qRow = rows.findIndex((l) => /^ {4}\(\$f\$quotes: two of different Acts\$f\$/.test(l));
  check('the poisons have a quotes row to work on', qRow > 0 && /, array\[\$f\$0f8fad5b-d9cb-469f-a165-70867728950e\$f\$, \$f\$1a2b3c4d-1111-4222-8333-444455556666\$f\$\]::text\[\], null, null, null\),?$/.test(rows[qRow]), rows[qRow]);
  const wrongQuotes = [...rows.slice(0, qRow), rows[qRow].replace('array[$f$0f8fad5b-d9cb-469f-a165-70867728950e$f$,', 'array[$f$0f8fad5b-d9cb-469f-a165-70867728950f$f$,'), ...rows.slice(qRow + 1)].join('\n');
  check('the poison for changed quotes really changed the row', wrongQuotes !== sqlText);
  check('a fixture\'s quotes changed in the SQL test only fires', plainFaults(fixturesText, wrongQuotes).length > 0);
  const noQuotes = [...rows.slice(0, qRow), rows[qRow].replace(/, array\[.*\]::text\[\], null, null, null\)(,?)$/, ', null, null, null, null)$1'), ...rows.slice(qRow + 1)].join('\n');
  check('the poison for dropped quotes really dropped them', noQuotes !== sqlText);
  check('quotes dropped from the SQL test only fires', plainFaults(fixturesText, noQuotes).length > 0);
  check('the SQL test asserts bbcode_walk\'s quotes', sqlText.includes('bbcode_walk(f.body, null, coalesce(f.forged,') && sqlText.includes('f.quotes'));
  const notAnAct = fixturesText.replace('"quotes": ["0f8fad5b-d9cb-469f-a165-70867728950e"]', '"quotes": ["nope"]');
  check('the poison for a quotes entry that is not an Act id really changed the list', notAnAct !== fixturesText);
  check('a quotes entry that is not an Act id is a sentence, never a throw', (() => { try { const fs = plainFaults(notAnAct, sqlText); return fs.length === 1 && /quotes/.test(fs[0]); } catch { return false; } })());
  const notAList = fixturesText.replace('"quotes": ["0f8fad5b-d9cb-469f-a165-70867728950e"]', '"quotes": "0f8fad5b-d9cb-469f-a165-70867728950e"');
  check('quotes that are not a list is a sentence, never a throw', (() => { try { const fs = plainFaults(notAList, sqlText); return fs.length === 1 && /quotes/.test(fs[0]); } catch { return false; } })());
  check('the real list has fixtures with quotes', readFixtures(fixturesText).filter((f) => f.quotes !== undefined).length >= 12);
}
{
  // The outer lines (staff quotes, Task 1): a fixture's list of the quotes in no other real quote, held in the SQL test as an array the database's outer_quotes must give.
  const oRow = rows.findIndex((l) => /^ {4}\(\$f\$outer: a quote inside a quote\$f\$/.test(l));
  const oList = 'array[$f$0f8fad5b-d9cb-469f-a165-70867728950e$f$]::text[], array[';
  check('the poisons have an outer row to work on', oRow > 0 && rows[oRow].includes(oList), rows[oRow]);
  const wrongOuter = [...rows.slice(0, oRow), rows[oRow].replace(oList, oList.replace('70867728950e', '70867728950f')), ...rows.slice(oRow + 1)].join('\n');
  check('the poison for a changed outer really changed the row', wrongOuter !== sqlText);
  check('a fixture\'s outer changed in the SQL test only fires', plainFaults(fixturesText, wrongOuter).length > 0);
  const noOuter = [...rows.slice(0, oRow), rows[oRow].replace(oList, 'null, array['), ...rows.slice(oRow + 1)].join('\n');
  check('the poison for a dropped outer really dropped it', noOuter !== sqlText);
  check('an outer dropped from the SQL test only fires', plainFaults(fixturesText, noOuter).length > 0);
  check('the SQL test asserts bbcode_walk\'s outer_quotes', sqlText.includes('w.outer_quotes from bbcode_walk(f.body, null, coalesce(f.forged,') && sqlText.includes('f.outerq'));
  const notAnOuter = fixturesText.replace('"outer": ["0f8fad5b-d9cb-469f-a165-70867728950e"]', '"outer": ["nope"]');
  check('the poison for an outer that is not an Act id really changed the list', notAnOuter !== fixturesText);
  check('an outer entry that is not an Act id is a sentence, never a throw', (() => { try { const fs = plainFaults(notAnOuter, sqlText); return fs.length === 1 && /outer/.test(fs[0]); } catch { return false; } })());
  check('the real list has fixtures with outer', readFixtures(fixturesText).filter((f) => f.outer !== undefined).length >= 14);
}
{
  // The held and source lines (forged quotes, Task 1): a fixture's quote texts and version source, held in the SQL test as the jsonb and the text the database's bbcode_walk must give.
  const hRow = rows.findIndex((l) => /^ {4}\(\$f\$quoted: a plain quote\$f\$/.test(l));
  check('the poisons have a held row to work on', hRow > 0 && /::text\[\], \$f\$\{"[0-9a-f-]{36}":\[\["I do not like Mario"\]\]\}\$f\$::jsonb, \$f\$before I do not like Mario after\$f\$, null\),?$/.test(rows[hRow]), rows[hRow]);
  const wrongHeld = [...rows.slice(0, hRow), rows[hRow].replace('I do not like Mario"]]}', 'I do not like Luigi"]]}'), ...rows.slice(hRow + 1)].join('\n');
  check('the poison for a changed held really changed the row', wrongHeld !== sqlText);
  check('a fixture\'s held changed in the SQL test only fires', plainFaults(fixturesText, wrongHeld).length > 0);
  const noHeld = [...rows.slice(0, hRow), rows[hRow].replace(/, \$f\$\{.*\}\$f\$::jsonb, /, ', null, '), ...rows.slice(hRow + 1)].join('\n');
  check('the poison for a dropped held really dropped it', noHeld !== sqlText);
  check('a held dropped from the SQL test only fires', plainFaults(fixturesText, noHeld).length > 0);
  const wrongSource = [...rows.slice(0, hRow), rows[hRow].replace('before I do not like Mario after$f$', 'before I do not like Luigi after$f$'), ...rows.slice(hRow + 1)].join('\n');
  check('the poison for a changed source really changed the row', wrongSource !== sqlText);
  check('a fixture\'s source changed in the SQL test only fires', plainFaults(fixturesText, wrongSource).length > 0);
  check('the SQL test asserts bbcode_walk\'s held and source', sqlText.includes('w.held from bbcode_walk(f.body, null, coalesce(f.forged,') && sqlText.includes('w.source from bbcode_walk(f.body, null, coalesce(f.forged,'));
  const notHeld = fixturesText.replace('"held": {"0f8fad5b-d9cb-469f-a165-70867728950e":[["I do not like Mario"]]}', '"held": {"nope":[["I do not like Mario"]]}');
  check('the poison for a held that names no Act really changed the list', notHeld !== fixturesText);
  check('a held that names no Act is a sentence, never a throw', (() => { try { const fs = plainFaults(notHeld, sqlText); return fs.length === 1 && /held/.test(fs[0]); } catch { return false; } })());
  check('the real list has fixtures with held and source', readFixtures(fixturesText).filter((f) => f.held !== undefined && f.source !== undefined).length >= 14);
}
{
  // The forged lines (forged quotes, Task 2): a fixture's forged posts, held in the SQL test as a uuid array every walk of the body is given.
  const fRow = rows.findIndex((l) => /^ {4}\(\$f\$forged: a forged quote beside an authentic one of another post\$f\$/.test(l));
  check('the poisons have a forged row to work on', fRow > 0 && /, array\[\$f\$0f8fad5b-d9cb-469f-a165-70867728950e\$f\$\]::uuid\[\]\),?$/.test(rows[fRow]), rows[fRow]);
  const wrongForged = [...rows.slice(0, fRow), rows[fRow].replace(/array\[\$f\$0f8fad5b-d9cb-469f-a165-70867728950e\$f\$\]::uuid\[\]\)(,?)$/, 'array[$f$0f8fad5b-d9cb-469f-a165-70867728950f$f$]::uuid[])$1'), ...rows.slice(fRow + 1)].join('\n');
  check('the poison for a changed forged really changed the row', wrongForged !== sqlText);
  check('a fixture\'s forged changed in the SQL test only fires', plainFaults(fixturesText, wrongForged).length > 0);
  const noForged = [...rows.slice(0, fRow), rows[fRow].replace(/, array\[\$f\$[^\]]*\]::uuid\[\]\)(,?)$/, ', null)$1'), ...rows.slice(fRow + 1)].join('\n');
  check('the poison for a dropped forged really dropped it', noForged !== sqlText);
  check('a forged dropped from the SQL test only fires', plainFaults(fixturesText, noForged).length > 0);
  check('the SQL test gives every walk the forged list', sqlText.includes("bbcode_plain(f.body, coalesce(f.forged,") && sqlText.includes("bbcode_walk(f.body, f.excerptof::uuid, coalesce(f.forged,"));
  const notForged = fixturesText.replace('"forged": ["0f8fad5b-d9cb-469f-a165-70867728950e"],\n    "excerptOf": "6ba7b810-9dad-41d1-80b4-00c04fd430c8"', '"forged": ["nope"],\n    "excerptOf": "6ba7b810-9dad-41d1-80b4-00c04fd430c8"');
  check('the poison for a forged that names no Act really changed the list', notForged !== fixturesText);
  check('a forged that names no Act is a sentence, never a throw', (() => { try { const fs = plainFaults(notForged, sqlText); return fs.length === 1 && /forged/.test(fs[0]); } catch { return false; } })());
  check('the real list has fixtures with forged', readFixtures(fixturesText).filter((f) => f.forged !== undefined).length >= 4);
}
check('a fixtures module out of shape is a sentence, never a throw', (() => { try { return plainFaults(fixturesText.replace('PLAIN_FIXTURES', 'OTHER'), sqlText).length === 1; } catch { return false; } })());
check('a fixture the SQL cannot carry is a sentence, never a throw', (() => { try { return plainFaults(fixturesText.replace(/"name": "plain text"/, '"name": "x$f$y"'), sqlText).length === 1; } catch { return false; } })());

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) { for (const f of failures) console.log('  - ' + f); process.exit(1); }
