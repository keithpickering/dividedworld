/**
 * Tests for the guard in tools/check-web-bundle.mjs.
 *
 *   node tools/test-web-bundle.mjs
 *
 * The guard fails a production build that carries the in-memory backend's marker, and a build that
 * never ran. This builds nothing: each case writes a scratch folder and runs the check over it,
 * through its function and through the command, whose exit code is what the build reads. The marker
 * split across two chunks is not a case, because the check reads each file whole and a bundler
 * never cuts inside a string literal.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleFaults, MARKER, metadataFaults, metadataWants } from './check-web-bundle.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-web-bundle.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'web-bundle-'));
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

/** A scratch dist with these files (path to text). */
function dist(name, files) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
}
const run = (dir, instances) => spawnSync(process.execPath, [script, dir, ...(instances ? [instances] : [])], { encoding: 'utf8' });
/** A scratch instances/ folder: each name to the entries of its system/calendar.json. */
function instancesDir(name, calendars) {
  const dir = path.join(root, name);
  for (const [inst, entries] of Object.entries(calendars)) {
    fs.mkdirSync(path.join(dir, inst, 'system'), { recursive: true });
    fs.writeFileSync(path.join(dir, inst, 'system', 'calendar.json'), JSON.stringify(entries));
  }
  return dir;
}
const entries = [{ day: '01-01', year: 1905, line: 'Zed Quux is born.' }, { day: '12-31', year: 1999, line: "Quux's Quest ships." }];

try {
  /* ---- the plan's poisons ---- */
  {
    const dir = dist('poisoned', {
      'index.html': '<!doctype html><script src="/assets/index.js"></script>',
      'assets/index.js': 'console.log("app")',
      'assets/fake-Cx81.js': `export default { marker: "${MARKER}" }`,
    });
    const r = bundleFaults(dir);
    check('a chunk holding the marker is named', r.carrying.length === 1 && r.carrying[0] === 'assets/fake-Cx81.js', JSON.stringify(r));
    const c = run(dir);
    check('and the command exits 1 and prints the file', c.status === 1 && c.stderr.includes('assets/fake-Cx81.js') && !c.stderr.includes('assets/index.js'), c.stderr);
  }
  {
    const dir = dist('two', { 'a.js': `x${MARKER}y`, 'nested/b.js': MARKER, 'c.js': 'clean' });
    const r = bundleFaults(dir);
    check('every file carrying it is named, not only the first', r.carrying.join() === 'a.js,nested/b.js', JSON.stringify(r));
  }
  {
    const dir = path.join(root, 'empty');
    fs.mkdirSync(dir);
    const c = run(dir);
    check('an empty dist fails as nothing built', c.status === 1 && /nothing built/.test(c.stderr), `${c.status} ${c.stderr}`);
  }
  {
    const c = run(path.join(root, 'never-made'));
    check('a missing dist fails as nothing built', c.status === 1 && /nothing built/.test(c.stderr), `${c.status} ${c.stderr}`);
  }

  /* ---- what stays clean ---- */
  {
    const dir = dist('clean', { 'index.html': '<html></html>', 'assets/index.js': 'console.log("KAYFA_FAKE")', 'assets/logo.png': 'PNG' });
    const r = bundleFaults(dir);
    const c = run(dir, path.join(root, 'no-instances'));
    check('a build without the marker (a near miss included) is clean and reads every file', r.carrying.length === 0 && r.files.length === 3 && c.status === 0, JSON.stringify(r));
  }

  /* ---- the staff meeting's calendar stays on the server (server-only content, instances/<name>/server.ts) ---- */
  {
    const inst = instancesDir('inst', { alpha: entries, beta: [] });
    const dir = dist('with-calendar', { 'assets/index.js': `var t=${JSON.stringify(entries)};`, 'assets/other.js': 'x' });
    const r = bundleFaults(dir, inst);
    check('a bundle holding an instance calendar is named, with the instance', r.calendar.length === 1 && r.calendar[0].file === 'assets/index.js' && r.calendar[0].instance === 'alpha', JSON.stringify(r));
    const c = run(dir, inst);
    check('and the command exits 1 and says so', c.status === 1 && c.stderr.includes('assets/index.js') && /calendar/.test(c.stderr), `${c.status} ${c.stderr}`);
  }
  {
    const inst = instancesDir('inst2', { alpha: entries });
    const dir = dist('with-apostrophe', { 'assets/index.js': 'a="Quux\'s Quest ships."' });
    check('a line written with an escaped quote is found too', bundleFaults(dir, inst).calendar.length === 1);
  }
  {
    const inst = instancesDir('inst4', { alpha: entries });
    check('a bundle holding only the first entry is found', bundleFaults(dist('first-only', { 'a.js': 'x="Zed Quux is born."' }), inst).calendar.length === 1);
    check('a bundle holding only the last entry is found', bundleFaults(dist('last-only', { 'a.js': 'x="Quux\'s Quest ships."' }), inst).calendar.length === 1);
  }
  {
    const quoted = [{ day: '02-02', year: 1990, line: 'The "Q" pad, édition C:\\pad, ships.' }];
    const inst = instancesDir('inst5', { alpha: quoted });
    const dir = dist('json-escaped', { 'a.js': `var t=${JSON.stringify(quoted)};` });
    check('a line with quotes and a backslash, as JSON writes it, is found', bundleFaults(dir, inst).calendar.length === 1);
  }
  {
    const r = bundleFaults(dist('no-instances', { 'a.js': 'Zed Quux is born.' }), path.join(root, 'no-such-instances'));
    check('with no instances folder there is no calendar to find', r.calendar.length === 0 && r.files.length === 1, JSON.stringify(r));
    const inst = instancesDir('inst6', { beta: [] });
    check('an empty calendar finds nothing', bundleFaults(dist('empty-cal', { 'a.js': 'var t=[];' }), inst).calendar.length === 0);
  }
  {
    const inst = instancesDir('inst3', { alpha: entries });
    const dir = dist('without-calendar', { 'assets/index.js': 'var t=[];' });
    const r = bundleFaults(dir, inst);
    const c = run(dir, inst);
    check('a bundle without the calendar is clean', r.calendar.length === 0 && c.status === 0, c.stderr);
  }

  /* ---- the staff's ready-made sprites stay on the server (instances/<name>/system/*-sprites.json) ---- */
  {
    const inst = path.join(root, 'inst-sprites');
    for (const name of ['alpha', 'beta']) fs.mkdirSync(path.join(inst, name, 'system'), { recursive: true });
    fs.writeFileSync(path.join(inst, 'alpha', 'system', 'cup-sprites.json'), JSON.stringify([{ name: 'cup', rows: ['aaaaaa', '.abcd.', 'aabbaa'] }, { name: 'dot', rows: ['a'] }]));
    fs.writeFileSync(path.join(inst, 'alpha', 'system', 'none-sprites.json'), '[]');
    const held = dist('with-sprites', { 'assets/index.js': 'var s=[{rows:[`aaaaaa`,`.abcd.`]}];', 'assets/other.js': 'x="aaaaaa"' });
    const r = bundleFaults(held, inst);
    check('a bundle holding an instance\'s sprites is named, with their file', JSON.stringify(r.sprites) === JSON.stringify([{ file: 'assets/index.js', source: 'alpha/system/cup-sprites.json' }]), JSON.stringify(r));
    const c = run(held, inst);
    check('and the command exits 1 and says so', c.status === 1 && c.stderr.includes('assets/index.js') && c.stderr.includes('instances/alpha/system/cup-sprites.json'), `${c.status} ${c.stderr}`);
    const clean = dist('without-sprites', { 'assets/index.js': 'var s="aaaaaa";' });
    const ok = run(clean, inst);
    check('a bundle without them is clean, a row of one letter being no proof', bundleFaults(clean, inst).sprites?.length === 0 && ok.status === 0, ok.stderr);
  }
  /* ---- the client metadata file: built, naming its own address, and nothing else answering there ---- */
  {
    const inst = path.join(root, 'inst-providers');
    const write = (name, providers) => {
      fs.mkdirSync(path.join(inst, name, 'mail'), { recursive: true });
      fs.writeFileSync(path.join(inst, name, 'index.ts'), `export const instance = { providers: ${JSON.stringify(providers)} };\n`);
      fs.writeFileSync(path.join(inst, name, 'mail', 'index.ts'), `export const mailTheme = { site: 'https://${name}.test' };\n`);
    };
    fs.mkdirSync(inst, { recursive: true });
    fs.writeFileSync(path.join(inst, 'package.json'), '{"type":"module"}');
    write('alpha', ['atproto', 'discord']);
    write('beta', ['discord']);
    const wants = await metadataWants(inst);
    check('only an instance with atproto wants the file', JSON.stringify(wants) === JSON.stringify([{ instance: 'alpha', clientId: 'https://alpha.test/oauth-client-metadata.json' }]), JSON.stringify(wants));
    const FILE = 'oauth-client-metadata.json';
    const good = '{"client_id":"https://alpha.test/oauth-client-metadata.json"}';
    const toml = '[[redirects]]\n  from = "/*"\n  to = "/index.html"\n  status = 200\n';
    check('the file with its own address, and an unforced catch-all, is clean', metadataFaults(dist('meta-good', { [FILE]: good }), wants, toml).length === 0);
    const red = (name, files, text, says) => {
      const faults = metadataFaults(dist(name, files), wants, text);
      check(`${name} is a fault`, faults.length === 1 && faults[0].includes(says), JSON.stringify(faults));
    };
    red('meta-missing', { 'index.html': '' }, toml, 'not built');
    red('meta-not-json', { [FILE]: '<!doctype html>' }, toml, 'not JSON');
    red('meta-wrong-site', { [FILE]: '{"client_id":"https://other.test/oauth-client-metadata.json"}' }, toml, 'client_id');
    red('meta-forced', { [FILE]: good }, `${toml}  force = true\n`, 'forced');
    red('meta-exact-rule', { [FILE]: good }, `[[redirects]]\n  from = "/${FILE}"\n  to = "/x"\n  force = true\n${toml}`, 'forced');
    const c = spawnSync(process.execPath, [script, dist('meta-command', { 'index.html': '' }), inst], { encoding: 'utf8' });
    check('the command exits 1 and says the file is not built', c.status === 1 && c.stderr.includes('not built'), `${c.status} ${c.stderr}`);
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n  web-bundle: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-web-bundle: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
