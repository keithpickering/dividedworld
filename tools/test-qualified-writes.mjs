/**
 * Tests for the guard in tools/check-qualified-writes.mjs.
 *
 *   node tools/test-qualified-writes.mjs
 *
 * The guard refuses a function the migrations leave defined whose DELETE or UPDATE has no WHERE, which a deployed
 * session (pg-safeupdate) refuses with SQLSTATE 21000. The first case is 28 November: live_lists_flush (0455) drained
 * its queue with a bare `delete ... returning` in a `for` loop, and no post landed on dw.gripe. Each case runs the function
 * over a history of migrations given as text; the command is run on a folder holding the poison and on the repository.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFaults } from './check-qualified-writes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'check-qualified-writes.mjs');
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

const plpgsql = (name, body, args = '') => `create or replace function ${name}(${args}) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q record;
begin
${body}
end $$;
`;
const run = (...sqls) => writeFaults(sqls.map((sql, i) => ({ name: `${String(i + 1).padStart(4, '0')}_m.sql`, sql }))).faults;

// 28 November: the drain as 0455 wrote it.
const flush = (where) => plpgsql('live_lists_flush', `  for q in delete from live_list_queue d ${where}returning d.id, d.threads loop
    perform 1;
  end loop;`);
const f1 = run(flush(''));
check('28 Nov: a bare `delete ... returning` in a plpgsql for loop faults, naming the function, the file, the table and safeupdate',
  f1.length === 1 && f1[0].startsWith('live_lists_flush(), as 0001_m.sql defines it: DELETE from live_list_queue has no WHERE clause') && f1[0].includes('pg-safeupdate') && f1[0].includes('21000'), JSON.stringify(f1));
check('the same drain with `where true` is clean (safeupdate tests that the WHERE is there, not what it says)', run(flush('where true ')).length === 0, JSON.stringify(run(flush('where true '))));

// What is judged is the definition the history leaves.
check('a bare drain replaced by a later migration with a WHERE is clean (the old file is history)', run(flush(''), flush('where true ')).length === 0);
const f2 = run(flush('where true '), flush(''));
check('a qualified drain replaced by a later bare one faults, naming the later file', f2.length === 1 && f2[0].includes('as 0002_m.sql defines it'), JSON.stringify(f2));
check('a bare function dropped by a later migration is clean', run(flush(''), 'drop function live_lists_flush();').length === 0);
check('a bare function dropped by its name alone is clean', run(flush(''), 'drop function if exists live_lists_flush;').length === 0);
check('a drop of another overload leaves the bare one', run(plpgsql('f', '  delete from t;', 'a integer'), 'drop function f(text);').length === 1);
const f3 = run(plpgsql('f', '  delete from t;', 'a integer'), plpgsql('f', '  delete from t where true;', 'b text'));
check('overloads are judged apart: f(int4) bare stays a fault beside a qualified f(text)', f3.length === 1 && f3[0].startsWith('f(int4)'), JSON.stringify(f3));
check('`integer` and `int` name one type, and an argument\'s name is not its identity', run(plpgsql('f', '  delete from t;', 'a integer'), plpgsql('f', '  delete from t where a = 1;', 'b int')).length === 0);
const outArgs = (args, where, ret) => `create or replace function f(${args}) returns integer language plpgsql as $$ begin delete from t ${where}; ${ret}; end $$;`;
const f2b = run(outArgs('a uuid', '', 'return 1'), outArgs('a uuid, out n integer', 'where true', 'n := 1'));
check('an OUT argument is not part of a function\'s identity', f2b.length === 0, JSON.stringify(f2b));

// A renamed or moved function keeps its body under its new name.
const f2c = run(plpgsql('a', '  delete from t;'), 'alter function a() rename to b;', plpgsql('a', '  delete from t where true;'));
check('a bare function renamed, then its old name defined again with a WHERE, still faults under its new name', f2c.length === 1 && f2c[0].startsWith('b(), as 0001_m.sql'), JSON.stringify(f2c));
check('a bare function renamed and then dropped by its new name is clean', run(plpgsql('a', '  delete from t;'), 'alter function a() rename to b;', 'drop function b();').length === 0);
const f2d = run(plpgsql('a', '  delete from t;'), 'alter function a() set schema private;', plpgsql('a', '  delete from t where true;'));
check('a bare function moved to another schema still faults under its new schema', f2d.length === 1 && f2d[0].startsWith('private.a()'), JSON.stringify(f2d));
const proc = (where) => `create or replace procedure p(n integer) language plpgsql as $$ begin delete from t ${where}; end $$;`;
const f2e = run(proc(''));
check('a bare DELETE in a procedure faults', f2e.length === 1 && f2e[0].startsWith('p(int4)'), JSON.stringify(f2e));
check('a procedure dropped as a routine is clean', run(proc(''), 'drop routine p(int);').length === 0);

// Every place a write can sit.
const f4 = run(plpgsql('g', '  update threads set replies = 0;'));
check('a bare UPDATE in plpgsql faults', f4.length === 1 && f4[0].includes('UPDATE of threads has no WHERE clause'), JSON.stringify(f4));
const f5 = run(`create function h() returns void language sql as $$ update debuted_count set characters = 0; select 1 $$;`);
check('a bare UPDATE in a `language sql` body faults', f5.length === 1 && f5[0].startsWith('h(), as 0001_m.sql') && f5[0].includes('UPDATE of debuted_count'), JSON.stringify(f5));
const f6 = run(`create function h() returns void language sql begin atomic; delete from t; end;`);
check('a bare DELETE in a `begin atomic` body faults', f6.length === 1 && f6[0].includes('DELETE from t'), JSON.stringify(f6));
const f7 = run(plpgsql('k', '  with gone as (delete from queue returning id) select count(*) into q from gone;'));
check('a bare DELETE in a data-modifying WITH faults', f7.length === 1 && f7[0].includes('DELETE from queue'), JSON.stringify(f7));
const f8 = run(plpgsql('k', '  if true then\n    begin\n      delete from search_rebuild;\n    exception when others then null;\n    end;\n  end if;'));
check('a bare DELETE nested in an if and an exception block faults', f8.length === 1 && f8[0].includes('DELETE from search_rebuild'), JSON.stringify(f8));
const f9 = run(plpgsql('m', '  delete from a;\n  update b set x = 1;'));
check('each bare write in one function is its own fault', f9.length === 2, JSON.stringify(f9));
check('a DELETE with USING and a WHERE is clean', run(plpgsql('k', '  delete from a using b where a.id = b.id;')).length === 0);
check('an UPDATE ... FROM with a WHERE is clean', run(plpgsql('k', '  update a set x = b.x from b where a.id = b.id;')).length === 0);
check('`where current of` is a WHERE', run(plpgsql('k', '  delete from a where current of c;')).length === 0);
check('an INSERT ... ON CONFLICT DO UPDATE is not an UPDATE safeupdate judges', run(plpgsql('k', '  insert into a (id) values (1) on conflict (id) do update set id = excluded.id;')).length === 0);
check('a select ... for update is not an UPDATE', run(plpgsql('k', '  perform 1 from a for update skip locked;\n  q := (select a from a for update);')).length === 0);

// A row variable whose fields the catalog-free parser cannot resolve is still read.
const rowtype = `create function r() returns void language plpgsql as $$
declare
  on_post acts%rowtype;
begin
  select * into on_post from acts limit 1;
  delete from acts_queue where id = on_post.id;
  delete from acts_queue;
end $$;`;
const f10 = run(rowtype);
check('a function with a `%rowtype` variable is read: its bare DELETE faults and its qualified one does not', f10.length === 1 && f10[0].includes('DELETE from acts_queue'), JSON.stringify(f10));

// What is not judged, and what cannot be read.
check('a migration\'s own top-level bare DELETE is not judged (it runs once, as the migrating role)', run('delete from settlement_claims;').length === 0);
check('a DO block\'s bare DELETE is not judged', run('do $$ begin delete from t; end $$;').length === 0);
check('a function in another language is not judged', run(`create function c() returns void language c as 'x', 'y';`).length === 0);
const f11 = run(`create function bad() returns void language plpgsql as $$ begin delete fro t; end $$;`);
check('a plpgsql body that cannot be parsed faults, never passes', f11.length === 1 && f11[0].includes('cannot be'), JSON.stringify(f11));
const f12 = run(`create function bad() returns void language sql as $$ delete fro t $$;`);
check('a sql body that cannot be parsed faults, never passes', f12.length === 1 && f12[0].includes('cannot be parsed'), JSON.stringify(f12));
const f13 = run('create tabel x ();');
check('a migration that cannot be parsed faults, naming it', f13.length === 1 && f13[0].startsWith('0001_m.sql: cannot be parsed'), JSON.stringify(f13));
check('a migration with text past ASCII is cut at the right bytes', run(`-- 28 November — the drain\n${flush('')}`).length === 1 && run(`-- “é”\n${flush('where true ')}`).length === 0);

// The command.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qualified-writes-'));
fs.writeFileSync(path.join(tmp, '0455_live_lists_and_self.sql'), flush(''));
const bad = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
check('the command exits 1 on a folder holding the 28 Nov drain, naming it', bad.status === 1 && bad.stderr.includes('live_lists_flush(), as 0455_live_lists_and_self.sql'), `${bad.status} ${bad.stderr}`);
fs.writeFileSync(path.join(tmp, '0460_qualified_writes.sql'), flush('where true '));
const good = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
check('the command exits 0 once a later migration qualifies it', good.status === 0, `${good.status} ${good.stderr}`);
const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'qualified-writes-empty-'));
const none = spawnSync(process.execPath, [script, empty], { encoding: 'utf8' });
check('the command fails on a folder with no migrations', none.status === 1 && none.stderr.includes('no migrations'), `${none.status} ${none.stderr}`);
fs.rmSync(tmp, { recursive: true, force: true });
fs.rmSync(empty, { recursive: true, force: true });

console.log(`\n  ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log('  FAIL  ' + f);
  process.exit(1);
}
