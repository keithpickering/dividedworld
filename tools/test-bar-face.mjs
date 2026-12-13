/**
 * Tests for the guard in tools/check-bar-face.mjs.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning tools/test-bar-face.mjs
 *
 * The guard fails when engine/ui/postbit/bar-face.otf is not what tools/make-bar-face.mjs writes from the glyph table. Each case hands
 * the check function a poisoned input (a copy of the table with a glyph changed or removed, a font path that is not there) and it must
 * name the make command; the real repository must pass, through the function and through the command whose exit code the build reads.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { barFaceFaults } from './check-bar-face.mjs';
import { FONT_FILE, GLYPHS, buildBarFace } from './make-bar-face.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const fontPath = path.join(repo, FONT_FILE);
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
}

const names = (lines) => lines.length > 0 && lines.every((l) => l.includes('node tools/make-bar-face.mjs'));

check('the real table and the committed font agree', barFaceFaults({ glyphs: GLYPHS, fontPath }).length === 0, barFaceFaults({ glyphs: GLYPHS, fontPath }).join(' | '));

const changed = { ...GLYPHS, E: ['###', '#..', '##.', '#..', '##.'] };
const a = barFaceFaults({ glyphs: changed, fontPath });
check('a glyph changed in a copy of the table is a fault that names the make command', names(a), a.join(' | '));

const { E: _removed, ...without } = GLYPHS;
const b = barFaceFaults({ glyphs: without, fontPath });
check('a glyph removed from the table is a fault that names the make command', names(b), b.join(' | '));

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'bar-face-'));
try {
  const c = barFaceFaults({ glyphs: GLYPHS, fontPath: path.join(scratch, 'bar-face.otf') });
  check('a missing font file is a fault that names the make command', names(c) && c.some((l) => l.includes('missing')), c.join(' | '));
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

for (const [what, rows] of /** @type {[string, string[]][]} */ ([['four rows', ['###', '#..', '##.', '###']], ['six rows', ['###', '#..', '##.', '#..', '###', '###']], ['seven rows (the old face)', ['####', '#...', '#...', '###.', '#...', '#...', '####']], ['a ragged row', ['###', '#..', '##', '#..', '###']]])) {
  let threw = '';
  try { buildBarFace({ ...GLYPHS, E: rows }); } catch (e) { threw = String(e); }
  check(`a glyph with ${what} is refused, naming the character`, threw.includes('"E"'), threw || 'built a font');
}

const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', path.join(here, 'check-bar-face.mjs')], { encoding: 'utf8' });
check('the command exits 0 on the repository', run.status === 0, run.stderr);

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log('FAILED: ' + f);
  process.exit(1);
}
