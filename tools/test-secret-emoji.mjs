/**
 * Tests for the guard in tools/check-secret-emoji.mjs and the command in tools/secret-emoji.mjs.
 *
 *   node tools/test-secret-emoji.mjs
 *
 * The guard holds an instance's secret emoji pool (docs/plans/2026-11-29-secret-emoji-design.md, section 2): each entry's
 * hash is 16 lower-case hex digits and is in the pool once, its name is 1 to 60 characters, its quadrant is one of the
 * game's four, it has a picture filed under its hash, every picture has an entry, every picture is an SVG that runs
 * nothing and is at most 32 KB, and no file under ui/secret-emoji/ is named like a codeword. Each case here writes a
 * repository-shaped scratch folder in os.tmpdir() and runs the check over it through its function and through the command,
 * whose exit code is what the build reads. The command `add` is run in such a folder too, to see it write all three files
 * and to see each of its refusals. This reads no file in the repository, and the only codewords it uses are `:example:` and
 * `:other_1:`: no real codeword is written here.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { secretEmojiFaults } from './check-secret-emoji.mjs';

const { codewordHash } = await import(new URL('../engine/rules/emoji.ts', import.meta.url).href);
const here = path.dirname(fileURLToPath(import.meta.url));
const checkScript = path.join(here, 'check-secret-emoji.mjs');
const addScript = path.join(here, 'secret-emoji.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-emoji-'));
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

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const CIRCLE = `<svg ${NS} viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/></svg>`;
const H1 = codewordHash(':example:');
const H2 = codewordHash(':other_1:');
const POOL = 'instances/divided-world/secret-emoji.ts';
const ART = 'instances/divided-world/ui/secret-emoji/art';
const LIC = `${ART}/licenses.json`;
const entry = (hash, name, quadrant) => `  { hash: '${hash}', name: ${JSON.stringify(name)}, quadrant: '${quadrant}' },`;
const poolFile = (...lines) => `import type { SecretEmoji } from '../../engine/rules/types.ts';\n\nexport const secretEmoji: readonly SecretEmoji[] = [\n${lines.join('\n')}${lines.length ? '\n' : ''}];\n`;
const licFile = (...files) => JSON.stringify([{ files, work: 'Secret emoji', maker: 'Keith Pickering', terms: 'layer' }], null, 2) + '\n';

let n = 0;
/**
 * A repository-shaped folder with a clean pool of two, then `poison(files)` applied: `files` maps a repository path to its
 * content, or to null for no file.
 * @param {(files: Record<string, string | Buffer | null>) => void} [poison]
 */
function repo(poison = () => {}) {
  /** @type {Record<string, string | Buffer | null>} */
  const files = {
    [POOL]: poolFile(entry(H1, 'a grinning face', 'excitedPositive'), entry(H2, 'a small shrug', 'boredNegative')),
    [`${ART}/${H1}.svg`]: CIRCLE,
    [`${ART}/${H2}.svg`]: CIRCLE,
    [LIC]: licFile(`${H1}.svg`, `${H2}.svg`),
    'instances/divided-world/ui/secret-emoji/index.ts': '// the join\n',
  };
  poison(files);
  /** @type {string} */
  const dir = path.join(root, `r${n++}`);
  for (const [f, body] of Object.entries(files)) {
    if (body === null) continue;
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  }
  return dir;
}
const runCheck = (dir) => spawnSync(process.execPath, [checkScript, '--root', dir], { encoding: 'utf8' });
const runAdd = (dir, ...args) => spawnSync(process.execPath, [addScript, ...args, '--root', dir], { encoding: 'utf8' });

/** One poison: the function names it (matching `want`), and the command exits 1 saying so. */
function red(name, poison, want) {
  const dir = repo(poison);
  const faults = secretEmojiFaults(dir);
  check(name, faults.some((f) => want.test(f)), JSON.stringify(faults));
  const c = runCheck(dir);
  check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
}
const withPool = (...lines) => (f) => { f[POOL] = poolFile(...lines); };

/** The files under a folder, as relative paths with their content, for "nothing was written". */
const snapshot = (dir) => {
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[path.relative(dir, p)] = fs.readFileSync(p, 'utf8');
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out;
};

try {
  /* ---- the guard ---- */
  {
    const dir = repo();
    const faults = secretEmojiFaults(dir);
    check('a clean pool of two has no fault', faults.length === 0, JSON.stringify(faults));
    const c = runCheck(dir);
    check('  and the command exits 0', c.status === 0, `${c.status} ${c.stderr}`);
  }
  {
    const dir = path.join(root, 'empty');
    fs.mkdirSync(path.join(dir, 'instances/divided-world'), { recursive: true });
    fs.writeFileSync(path.join(dir, POOL), poolFile());
    check('an empty pool with no folder has no fault', secretEmojiFaults(dir).length === 0, JSON.stringify(secretEmojiFaults(dir)));
    check('  and the command exits 0', runCheck(dir).status === 0);
    const none = path.join(root, 'no-instances');
    fs.mkdirSync(none);
    check('a repository with no instances has no fault', secretEmojiFaults(none).length === 0);
  }

  red('a hash that is not 16 hex digits', withPool(entry('abc', 'a face', 'excitedPositive')), /hash "abc".*16 lower-case hex/);
  red('a hash in capitals', withPool(entry(H1.toUpperCase(), 'a face', 'excitedPositive')), /16 lower-case hex/);
  red('two entries with one hash', withPool(entry(H1, 'a face', 'excitedPositive'), entry(H1, 'another face', 'calmPositive')), /twice|duplicate/);
  red('a blank name', withPool(entry(H1, '   ', 'excitedPositive'), entry(H2, 'a shrug', 'boredNegative')), /name.*1 to 60/);
  red('a name of 61 characters', withPool(entry(H1, 'x'.repeat(61), 'excitedPositive'), entry(H2, 'a shrug', 'boredNegative')), /name.*1 to 60/);
  red('a quadrant that is not one', withPool(entry(H1, 'a face', 'happy'), entry(H2, 'a shrug', 'boredNegative')), /quadrant "happy"/);
  red('an entry with no picture', (f) => { f[`${ART}/${H2}.svg`] = null; f[LIC] = licFile(`${H1}.svg`); }, new RegExp(`${H2}.*no picture`));
  red('a picture with no entry', withPool(entry(H1, 'a face', 'excitedPositive')), new RegExp(`${H2}\\.svg.*no entry`));
  red('a picture that runs a script', (f) => { f[`${ART}/${H1}.svg`] = `<svg ${NS} viewBox="0 0 64 64"><script>1</script></svg>`; }, /<script/);
  red('a picture with an event attribute', (f) => { f[`${ART}/${H1}.svg`] = `<svg ${NS} viewBox="0 0 64 64" onload="x()"><circle r="3"/></svg>`; }, /onload/);
  red('a picture that fetches', (f) => { f[`${ART}/${H1}.svg`] = `<svg ${NS} viewBox="0 0 64 64"><circle r="3" fill="url(https://x.test/a)"/></svg>`; }, /url\(/);
  red('a picture with no viewBox', (f) => { f[`${ART}/${H1}.svg`] = `<svg ${NS}><circle r="3"/></svg>`; }, /viewBox/);
  red('a picture over 32 KB', (f) => { f[`${ART}/${H1}.svg`] = `<svg ${NS} viewBox="0 0 64 64"><!-- ${'x'.repeat(33 * 1024)} --><circle r="3"/></svg>`; }, /32 KB/);
  red('a file named like a codeword', (f) => { f[`${ART}/example.svg`] = CIRCLE; }, /example\.svg.*codeword/);
  red('a file named like a codeword with its colons', (f) => { f['instances/divided-world/ui/secret-emoji/:other_1:.txt'] = 'x'; }, /other_1.*codeword/);
  red('a file under the folder named neither', (f) => { f[`${ART}/notes.txt`] = 'x'; }, /notes\.txt/);
  red('an entry line the guard cannot read', (f) => { f[POOL] = poolFile(entry(H1, 'a face', 'excitedPositive'), `  { hash: H2, name: 'x', quadrant: 'boredNegative' },`); }, /cannot read/);

  /* ---- the command ---- */
  const SRC = path.join(root, 'circle.svg');
  fs.writeFileSync(SRC, CIRCLE);
  /** A root with an empty pool and no folder: the shipped state. */
  const fresh = () => {
    const dir = path.join(root, `fresh${n++}`);
    fs.mkdirSync(path.join(dir, 'instances/divided-world'), { recursive: true });
    fs.writeFileSync(path.join(dir, POOL), poolFile());
    return dir;
  };

  {
    const dir = fresh();
    const c = runAdd(dir, 'add', ':Example:', SRC, 'excitedPositive', 'a grinning face');
    check('add of a codeword exits 0', c.status === 0, `${c.status} ${c.stderr}`);
    check('  and prints the hash', c.stdout.includes(H1), c.stdout);
    check('  and never prints the codeword', !/example/i.test(c.stdout + c.stderr), c.stdout + c.stderr);
    check('  and copies the picture under its hash', fs.existsSync(path.join(dir, ART, `${H1}.svg`)) && fs.readFileSync(path.join(dir, ART, `${H1}.svg`), 'utf8') === CIRCLE);
    const pool = fs.readFileSync(path.join(dir, POOL), 'utf8');
    check('  and appends the entry to the pool', pool.includes(`hash: '${H1}'`) && pool.includes('a grinning face') && pool.includes('excitedPositive'), pool);
    check('  and keeps the codeword out of the pool file', !/example/.test(pool.replace('a grinning face', '')), pool);
    const lic = JSON.parse(fs.readFileSync(path.join(dir, LIC), 'utf8'));
    check('  and writes the licenses row with the file', lic.length === 1 && lic[0].files.length === 1 && lic[0].files[0] === `${H1}.svg` && lic[0].maker === 'Keith Pickering' && lic[0].terms === 'layer', JSON.stringify(lic));
    check('  and the guard passes over the result', secretEmojiFaults(dir).length === 0, JSON.stringify(secretEmojiFaults(dir)));

    const c2 = runAdd(dir, 'add', ':other_1:', SRC, 'boredNegative', 'a small shrug');
    check('a second add exits 0', c2.status === 0, `${c2.status} ${c2.stderr}`);
    const lic2 = JSON.parse(fs.readFileSync(path.join(dir, LIC), 'utf8'));
    check('  and appends its file to the same row', lic2.length === 1 && lic2[0].files.join() === `${H1}.svg,${H2}.svg`, JSON.stringify(lic2));
    check('  and the guard passes over the two', secretEmojiFaults(dir).length === 0, JSON.stringify(secretEmojiFaults(dir)));

    const before = snapshot(dir);
    const dup = runAdd(dir, 'add', ':example:', SRC, 'calmPositive', 'again');
    check('add of a codeword already in the pool is refused', dup.status === 1 && /already in the pool/.test(dup.stderr), `${dup.status} ${dup.stderr}`);
    check('  and writes nothing', JSON.stringify(snapshot(dir)) === JSON.stringify(before));
    check('  and does not print the codeword', !/example/.test(dup.stderr + dup.stdout), dup.stderr);
  }

  /** One refusal: exit 1, the stderr matches, and nothing is written. */
  function refuse(name, args, want) {
    const dir = fresh();
    const before = snapshot(dir);
    const c = runAdd(dir, ...args);
    check(name, c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
    check('  and writes nothing', JSON.stringify(snapshot(dir)) === JSON.stringify(before));
  }
  refuse('add refuses text that is not a codeword', ['add', 'example', SRC, 'calmPositive', 'a face'], /not a codeword/);
  refuse('add refuses a codeword that is too long', ['add', ':fifteen_chars_x:', SRC, 'calmPositive', 'a face'], /not a codeword/);
  refuse('add refuses a quadrant that is not one', ['add', ':example:', SRC, 'happy', 'a face'], /quadrant/);
  refuse('add refuses a blank name', ['add', ':example:', SRC, 'calmPositive', '  '], /name/);
  refuse('add refuses a name over 60 characters', ['add', ':example:', SRC, 'calmPositive', 'x'.repeat(61)], /name/);
  refuse('add refuses a picture that is not there', ['add', ':example:', path.join(root, 'missing.svg'), 'calmPositive', 'a face'], /picture/);
  const BAD = path.join(root, 'bad.svg');
  fs.writeFileSync(BAD, `<svg ${NS} viewBox="0 0 64 64"><script>1</script></svg>`);
  refuse('add refuses an unsafe picture', ['add', ':example:', BAD, 'calmPositive', 'a face'], /<script/);
  const BIG = path.join(root, 'big.svg');
  fs.writeFileSync(BIG, `<svg ${NS} viewBox="0 0 64 64"><!-- ${'x'.repeat(33 * 1024)} --><circle r="3"/></svg>`);
  refuse('add refuses a picture over 32 KB', ['add', ':example:', BIG, 'calmPositive', 'a face'], /32 KB/);

  /* ---- refusals that are plain, and a write that is all or nothing ---- */
  refuse('add refuses a name holding a newline', ['add', ':example:', SRC, 'calmPositive', 'a\nface'], /name/);
  refuse('add refuses a name holding a control character', ['add', ':example:', SRC, 'calmPositive', 'a\u0007face'], /name/);
  {
    const dir = fresh();
    const c = runAdd(dir, 'add', ':example:', SRC, 'calmPositive', 'a "quoted" \\ name');
    check('add takes a name with a quote and a backslash', c.status === 0, c.stderr);
    const { readPool } = await import('./check-secret-emoji.mjs');
    const got = readPool(fs.readFileSync(path.join(dir, POOL), 'utf8')).entries;
    check('  and the check reads the name back as written', got.length === 1 && got[0].name === 'a "quoted" \\ name', JSON.stringify(got));
    check('  and the guard passes', secretEmojiFaults(dir).length === 0, JSON.stringify(secretEmojiFaults(dir)));
  }
  const plain = (name, prepare, want) => {
    const dir = fresh();
    prepare(dir);
    const before = snapshot(dir);
    const c = runAdd(dir, 'add', ':example:', SRC, 'calmPositive', 'a face');
    check(name, c.status === 1 && want.test(c.stderr) && !/\n\s+at /.test(c.stderr) && !/example/.test(c.stderr), `${c.status} ${c.stderr}`);
    check('  and writes nothing', JSON.stringify(snapshot(dir)) === JSON.stringify(before));
  };
  plain('add refuses plainly when the pool file is missing', (d) => fs.rmSync(path.join(d, POOL)), /pool/);
  plain('add refuses plainly when the pool has no array', (d) => fs.writeFileSync(path.join(d, POOL), 'export const x = 1;\n'), /pool/);
  const lic = (d, body) => { fs.mkdirSync(path.join(d, ART), { recursive: true }); fs.writeFileSync(path.join(d, LIC), body); };
  plain('add refuses plainly when licenses.json is not JSON', (d) => lic(d, '{nope'), /licenses\.json/);
  plain('add refuses plainly when licenses.json is not an array', (d) => lic(d, '{}'), /licenses\.json/);
  plain('add refuses plainly when licenses.json has no row with files', (d) => lic(d, '[{"maker":"x"}]'), /licenses\.json/);
  {
    const dir = fresh();
    lic(dir, licFile(`${H1}.svg`));
    const c = runAdd(dir, 'add', ':example:', SRC, 'calmPositive', 'a face');
    check('add of a hash already listed in licenses.json adds it once', c.status === 0 && JSON.parse(fs.readFileSync(path.join(dir, LIC), 'utf8'))[0].files.join() === `${H1}.svg`, `${c.status} ${c.stderr}`);
  }
  {
    const dir = fresh();
    fs.mkdirSync(path.join(dir, POOL + '.tmp')); /* a write to the pool's temp file fails after the picture's has been written */
    const c = runAdd(dir, 'add', ':example:', SRC, 'calmPositive', 'a face');
    const left = Object.keys(snapshot(dir)).filter((f) => f.startsWith(ART));
    check('a failed write leaves no picture, no licenses.json and no temp file', c.status === 1 && left.length === 0 && !/\n\s+at /.test(c.stderr), `${c.status} ${c.stderr} ${left}`);
    check('  and the pool is as it was', fs.readFileSync(path.join(dir, POOL), 'utf8') === poolFile());
  }
  refuse('add with too few arguments says how it is used', ['add', ':example:'], /usage/i);
  refuse('an unknown command says how the command is used', ['frobnicate'], /usage/i);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('\nFailures:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
}
