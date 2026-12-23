/**
 * Tests for the guard in tools/check-owner-reads.mjs.
 *
 *   node tools/test-owner-reads.mjs
 *
 * The guard holds each definition that reads a character's owner to a list saying which owner it means. The poisons:
 * a planted `my_` view reading `c.owner = auth.uid()`; a listed name that is gone; a view listed as reading who held the
 * mask then that calls neither `held_by` nor `stretches_of`. Each case runs over a history of migrations given as
 * text; the command is run on the repository, and on a copy of it holding each poison.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LISTS, ownerReadProblems, withoutComments } from './check-owner-reads.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'check-owner-reads.mjs');
const migrations = path.join(here, '..', 'supabase', 'migrations');
let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
  return Boolean(condition);
}

const run = (lists, ...sqls) => ownerReadProblems(sqls.map((text, i) => ({ path: `${String(i + 1).padStart(4, '0')}_m.sql`, text })), { now: [], then: [], payer: [], ...lists });
/** One problem, naming `name`; or none where `name` is null. */
const says = (what, problems, name) => check(what, name === null ? problems.length === 0 : problems.length === 1 && problems[0].startsWith(name), JSON.stringify(problems));

const view = (name) => `create view ${name} as select c.id from characters c where c.owner = auth.uid();\n`;
const fn = (name, args, body) => `create or replace function ${name}(${args}) returns boolean language plpgsql as $$\nbegin\n  ${body}\nend $$;\n`;
const owned = 'return exists (select 1 from characters c where c.owner = auth.uid());';

// Each kind of definition, and what counts as naming the owner.
says('a view that reads the owner and is in no list is named', run({}, view('my_a')), 'my_a,');
says('a function is named', run({}, fn('f', 'a uuid', owned)), 'f,');
says('a policy is named by its table', run({}, 'create policy own on acts for select using (exists (select 1 from characters c where c.id = acts.character and c.owner = auth.uid()));'), 'acts.own,');
says('a trigger\'s new.owner is a read', run({}, fn('g', '', 'return new.owner is null;')), 'g,');
says('a quoted column is a read', run({}, 'create view my_a as select c.id from characters c where c."owner" = auth.uid();'), 'my_a,');
says('an owner in a comment is no read', run({}, fn('f', '', '-- the owner of characters\n  return true;') + 'create view v as /* owner */ select id from characters;'), null);
check('a `--` inside a string is no comment', withoutComments("select '--', owner -- characters\n, \"--\"").trim() === "select '--', owner  \n, \"--\"", withoutComments("select '--', owner -- characters\n, \"--\""));
says('a view through my_characters is a read', run({}, 'create view my_a as select b.id from ballots b join my_characters m on m.id = b.character;'), 'my_a,');
says('a policy through played_by is a read', run({}, 'create policy own on acts using (played_by(acts.character, auth.uid()));'), 'acts.own,');
says('a my_ function through played_by is a read', run({}, fn('my_f', '', 'return played_by(null, null);')), 'my_f,');
says('a function that acts as a mask is not', run({}, fn('f', '', 'return played_by(null, null);')), null);
says('the owner of something else is no read', run({}, 'create view v as select owner from offers;'), null);

// The newest definition of a name is the one judged.
says('a dropped view is not judged', run({}, view('my_a'), 'drop view my_a;'), null);
says('a dropped function is not judged', run({}, fn('f', 'a uuid', owned), 'drop function f(uuid);'), null);
says('a drop of another overload leaves the reading one', run({}, fn('f', 'a uuid', owned) + fn('f', 'a text', 'return true;'), 'drop function f(text);'), 'f,');
says('one overload reading the owner is enough', run({}, fn('f', 'a uuid', owned) + fn('f', 'a text', 'return true;')), 'f,');
says('a renamed view is judged by its new name', run({}, view('my_a'), 'alter view my_a rename to my_b;'), 'my_b,');
says('a view renamed as a table is judged by its new name', run({}, view('my_a'), 'alter table my_a rename to my_b;'), 'my_b,');
says('a renamed function is judged by its new name', run({}, fn('f', '', owned), 'alter function f() rename to h;'), 'h,');
const policy = (rest) => `create policy own on acts for select using (${rest});`;
const reads = 'exists (select 1 from characters c where c.owner = auth.uid())';
says('a policy altered away from the owner is not judged', run({}, policy(reads), 'alter policy own on acts using (true);'), null);
says('a policy altered onto the owner is', run({}, policy('true'), `alter policy own on acts using (${reads});`), 'acts.own,');
says('an alter that only names a policy\'s roles keeps its text', run({}, policy(reads), 'alter policy own on acts to authenticated;'), 'acts.own,');
says('an alter of USING leaves the owner in WITH CHECK', run({}, `create policy own on acts using (true) with check (${reads});`, 'alter policy own on acts using (false);'), 'acts.own,');
says('a dropped policy is not judged', run({}, policy(reads), 'drop policy own on acts;'), null);
says('a dropped table takes its policies', run({}, policy(reads), 'drop table acts;'), null);
says('a renamed policy and table are judged by the new names', run({}, policy(reads), 'alter policy own on acts rename to mine; alter table acts rename to deeds;'), 'deeds.mine,');

// The lists.
says('a listed name that is gone is named', run({ now: ['my_a'], payer: ['my_gone'] }, view('my_a')), 'my_gone is listed');
says('a name in two lists is named', run({ now: ['my_a'], payer: ['my_a'] }, view('my_a')), 'my_a is listed more than once');
says('a then view that calls neither is named', run({ then: ['my_a'] }, view('my_a')), 'my_a,');
says('held_by in a comment is no call', run({ then: ['my_a'] }, `create view my_a as select c.id /* held_by(c.id) */ from characters c where c.owner = auth.uid();`), 'my_a,');
const mine = (body) => `create function my_stretches() returns table ("character" uuid) language sql as $$ ${body} $$;\n`;
const byMine = 'create view my_a as select s."character" from my_stretches() s;\n';
says('my_stretches answers for a then view', run({ then: ['my_a'] }, mine('select "character" from stretches_of(auth.uid())') + byMine), null);
says('my_stretches answers only while it asks stretches_of itself', run({ then: ['my_a'] }, mine('select id from masks') + byMine), 'my_a,');
const holder = (from) => `create function holder_at(of_character uuid, at timestamptz) returns uuid language sql as $$ select owner from ${from} $$;\n`;
const byHolder = fn('f', '', 'return exists (select 1 from characters c where c.owner = holder_at(c.id, now()));');
says('holder_at answers for a then function', run({ then: ['f'] }, holder('character_owners') + byHolder), null);
says('holder_at answers only while it reads character_owners', run({ then: ['f'], now: ['holder_at'] }, holder('characters') + byHolder), 'f,');
const byStretch = (on) => fn('f', '', `return exists (select 1 from characters c join character_owners o on o."character" = c.id ${on} where o.owner = auth.uid());`);
says('a then function may read the stretches itself, by when each began', run({ then: ['f'] }, byStretch('and o.from_at < now()')), null);
says('one that reads them whole asks who ever held it', run({ then: ['f'] }, byStretch('')), 'f,');
says('a migration that cannot be parsed is a problem, not a pass', run({}, 'create view my_a as selec;'), '0001_m.sql cannot be parsed');
check('every listed name says why', Object.values(LISTS).every((list) => Object.values(list).every((why) => typeof why === 'string' && why.length > 5)));

// The command, on the repository and on a copy holding each poison.
const command = (dir) => spawnSync(process.execPath, dir ? [script, dir] : [script], { encoding: 'utf8' });
const good = command();
check('the repository is clean', good.status === 0 && /owner-reads: \d+ read/.test(good.stdout), good.stdout + good.stderr);
const poisoned = (sql) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-owner-reads-'));
  try {
    for (const name of fs.readdirSync(migrations)) fs.copyFileSync(path.join(migrations, name), path.join(dir, name));
    fs.writeFileSync(path.join(dir, '9999_poison.sql'), sql);
    return command(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
for (const [what, sql, text] of /** @type {[string, string, RegExp][]} */ ([
  ['a planted my_ view', 'create view my_secrets as select b.id from ballots b join characters c on c.id = b.character where c.owner = auth.uid();', /1 problem.*\n\s+my_secrets, as 9999_poison\.sql/],
  ['a listed view that is gone', 'drop view my_duels;', /1 problem.*\n\s+my_duels is listed/],
  ['a then view put back on the owner now', 'create or replace view my_ballots as select b.id from ballots b join characters c on c.id = b.character where c.owner = auth.uid();', /1 problem.*\n\s+my_ballots, as 9999_poison\.sql.*calls none of/],
  ['react put back on the owner now', 'create or replace function react(act uuid, mask uuid, kind text) returns void language plpgsql as $$ begin perform 1 from characters c where c.owner = auth.uid(); end $$;', /1 problem.*\n\s+react, as 9999_poison\.sql.*calls none of/],
])) {
  const r = poisoned(sql);
  check(`the command fails on ${what}`, r.status === 1 && text.test(r.stderr), r.stdout + r.stderr);
}
const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'check-owner-reads-'));
const none = command(empty);
fs.rmSync(empty, { recursive: true, force: true });
check('an empty folder is refused, not passed', none.status === 1 && none.stderr.includes('no migrations in'), none.stderr);

console.log(`\n  ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log('  FAIL  ' + f);
  process.exit(1);
}
