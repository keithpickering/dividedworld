/**
 * Tests for tools/refresh-throwaway.mjs.
 *
 *   node tools/test-refresh-throwaway.mjs
 *
 * Poisons: a fetched list with a domain in uppercase and a duplicate must come out folded and deduplicated; a
 * list that contains gmail.com (in any case) must be refused, and the tool must write nothing for it. A list
 * that merely lacks gmail.com is fine. The last case runs the tool's committed output through the same rules.
 */
import fs from 'node:fs';
import { MAINSTREAM, OUT, parseList } from './refresh-throwaway.mjs';

let pass = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) { pass++; console.log('  PASS  ' + name); }
  else { failures.push(name + (detail ? '  <- ' + detail : '')); console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : '')); }
}
const refuses = (text) => { try { parseList(text); return false; } catch { return true; } };

check('uppercase folds, duplicates drop, the result is sorted',
  JSON.stringify(parseList('Mailinator.COM\nguerrillamail.com\nmailinator.com\n')) === JSON.stringify(['guerrillamail.com', 'mailinator.com']));
check('blank lines, comments, CRLF and padding are not domains',
  JSON.stringify(parseList('# c\r\n  b.test \r\n\r\na.test\r\n')) === JSON.stringify(['a.test', 'b.test']));
check('a comment after a domain is not part of it',
  JSON.stringify(parseList('a.test # a note\nb.test\t# another\n')) === JSON.stringify(['a.test', 'b.test']));
check('a list without the mainstream providers is fine', !refuses('mailinator.com\n'));
check('a list containing gmail.com is refused', refuses('mailinator.com\ngmail.com\n'));
check('and in uppercase, padded', refuses('mailinator.com\n  GMAIL.com \n'));
for (const d of MAINSTREAM) check(`${d} is refused`, refuses(`a.test\n${d}\n`));
check('an empty list is refused', refuses('\n\n'));
{
  const list = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  check('the committed list is already folded, sorted and free of providers',
    Array.isArray(list) && list.length > 0 && JSON.stringify(parseList(list.join('\n'))) === JSON.stringify(list));
}

console.log(`\n  refresh-throwaway: ${pass} passed, ${failures.length} failed`);
if (failures.length) { console.error('  test-refresh-throwaway: FAILED\n    ' + failures.join('\n    ')); process.exit(1); }
