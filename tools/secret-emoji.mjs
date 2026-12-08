/**
 * The owner's command for the secret emoji pool (docs/plans/2026-11-29-secret-emoji-design.md, section 2).
 *
 *   npm run secret-emoji -- add <codeword> <picture.svg> <quadrant> "<name>" [--root <directory>]
 *
 * Folds and checks the codeword, hashes it, refuses one already in the pool, copies the picture to
 * instances/divided-world/ui/secret-emoji/art/<hash>.svg, appends the entry to instances/divided-world/secret-emoji.ts
 * and the file to the `licenses.json` row beside the pictures (writing the file on the first add, because
 * tools/check-licenses.mjs refuses a row with no files), and prints the hash. It never prints the codeword, and a refusal
 * never repeats it. The owner commits the result; a session handed a codeword runs this and writes the codeword into no
 * commit, PR or issue. tools/test-secret-emoji.mjs drives it and each refusal.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_NAME, pictureFaults, readPool } from './check-secret-emoji.mjs';

/* A computed address, so the type check reads no engine file: this file runs under node's type stripping and the tools' config is not the engine's. */
const engine = (file) => import(new URL(`../engine/rules/${file}`, import.meta.url).href);
const { codeword, codewordHash } = await engine('emoji.ts');
const { QUADRANTS } = await engine('types.ts');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INSTANCE = 'instances/divided-world';
const USAGE = 'usage: npm run secret-emoji -- add <codeword> <picture.svg> <quadrant> "<name>" [--root <directory>]';

/** @returns {never} */
function refuse(message) {
  console.error(`secret-emoji: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
let root = repoRoot;
const ri = args.indexOf('--root');
if (ri !== -1) {
  root = path.resolve(args[ri + 1] ?? refuse(USAGE));
  args.splice(ri, 2);
}
const [command, word, pictureArg, quadrant, name] = args;
if (command !== 'add' || args.length !== 5) refuse(USAGE);

const folded = codeword(word);
if (folded === null) refuse('that is not a codeword: a colon, 2 to 14 of a-z, 0-9 and _, and a colon');
if (!QUADRANTS.includes(quadrant)) refuse(`the quadrant must be one of ${QUADRANTS.join(', ')}`);
if (name.trim() === '' || name.length > MAX_NAME || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(name)) refuse(`the name must be 1 to ${MAX_NAME} characters, with no control characters`);
let bytes;
try {
  bytes = fs.readFileSync(pictureArg);
} catch {
  refuse('the picture cannot be read');
}
const faults = pictureFaults('the picture', bytes);
if (faults.length) refuse(faults.join('\n  '));

const hash = codewordHash(folded);
const poolPath = path.join(root, INSTANCE, 'secret-emoji.ts');
let pool;
try {
  pool = fs.readFileSync(poolPath, 'utf8');
} catch {
  refuse('the pool file (secret-emoji.ts) cannot be read');
}
const { entries, unreadable } = readPool(pool);
if (unreadable.length) refuse('the pool file cannot be read as a pool, or has an entry this command cannot read; run `node tools/check-secret-emoji.mjs`');
if (entries.some((e) => e.hash === hash)) refuse(`that codeword is already in the pool (hash ${hash})`);

const art = path.join(root, INSTANCE, 'ui/secret-emoji/art');
const licPath = path.join(art, 'licenses.json');
let rows = [{ files: [], work: 'Secret emoji', maker: 'Keith Pickering', terms: 'layer' }];
if (fs.existsSync(licPath)) {
  try {
    rows = JSON.parse(fs.readFileSync(licPath, 'utf8'));
  } catch {
    refuse('art/licenses.json cannot be read as JSON');
  }
  if (!Array.isArray(rows) || rows[0] === null || typeof rows[0] !== 'object' || !Array.isArray(rows[0].files)) refuse('art/licenses.json must be an array whose first row has a files array');
}
if (!rows[0].files.includes(`${hash}.svg`)) rows[0].files.push(`${hash}.svg`);
const line = `  { hash: '${hash}', name: ${JSON.stringify(name)}, quadrant: '${quadrant}' },`;
const at = pool.lastIndexOf('];');
if (at === -1) refuse('the pool file has no closing ];');
const next = pool.slice(0, at) + (pool.slice(0, at).endsWith('\n') ? '' : '\n') + line + '\n' + pool.slice(at);

/* All or nothing: every new content goes to a temp file beside its target first; only then are they renamed into place, and a failure removes what was made. */
const writes = [
  [path.join(art, `${hash}.svg`), bytes],
  [licPath, JSON.stringify(rows, null, 2) + '\n'],
  [poolPath, next],
];
const temps = [];
const created = []; /* targets that did not exist before, to remove on failure */
const backups = []; /* [target, prior content] to restore on failure */
try {
  fs.mkdirSync(art, { recursive: true });
  for (const [target, content] of writes) {
    const tmp = `${target}.tmp`;
    temps.push(tmp);
    fs.writeFileSync(tmp, content);
  }
  for (const [target] of writes) {
    if (fs.existsSync(target)) backups.push([target, fs.readFileSync(target)]);
    else created.push(target);
    fs.renameSync(`${target}.tmp`, target);
  }
} catch {
  for (const t of temps) fs.rmSync(t, { recursive: true, force: true });
  for (const t of created) fs.rmSync(t, { force: true });
  for (const [t, c] of backups) fs.writeFileSync(t, c);
  refuse('could not write the files; nothing was changed');
}
console.log(hash);
