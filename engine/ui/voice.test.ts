import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { systemStrings } from './voice.ts';

const HERE = import.meta.dirname;

/* A test's own file, or a test double (`test-*`, as tools/check-mutants.mjs's DOUBLES names them), is no screen: a player never reads it. */
const isScreen = (name: string) => /\.tsx?$/u.test(name) && !/\.test\.tsx?$|^test-/u.test(name);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'admin' || e.name === 'node_modules' ? [] : sources(path);
    return isScreen(e.name) ? [path] : [];
  });
}

test('the scan reads a screen and passes over a test and a test double, and a screen whose name only holds test- is still read', () => {
  assert.deepEqual(['Frame.tsx', 'voice.ts', 'Frame.test.tsx', 'test-frame.tsx', 'test-play.tsx', 'contest-play.tsx', 'notes.md'].filter(isScreen), ['Frame.tsx', 'voice.ts', 'contest-play.tsx']);
});

test('the scan finds a planted "The System" in a string, a template, JSX text and a JSX attribute (aria-label, title), and not in a comment', () => {
  const planted = [
    '// The System is said here',
    '/* The System too */',
    "export const a = 'Only The System posts here';",
    'export const b = `${x} and The\n   System announce it`;',
    'export const c = <p>The System speaks</p>;',
    "export const d = 'The Boss speaks';",
    "export const e = <button aria-label=\"The System's mark\" title='Ask The System'>x</button>;",
    "export const f = <p aria-label={'The System'} title={`The System`}>y</p>;",
    'export const g = <p data-x="Not it" aria-label="The Boss">z</p>;',
  ].join('\n');
  assert.deepEqual(systemStrings('planted.tsx', planted).map((f) => f.line), [3, 4, 6, 8, 8, 9, 9]);
});

test('no screen under engine/ui/ (admin/, tests and test doubles apart) says "The System" in a string a player reads', () => {
  const files = sources(HERE);
  assert.ok(files.length > 100, 'the scan reads the screens');
  const found = files.flatMap((f) => systemStrings(f, readFileSync(f, 'utf8')).map((s) => `${relative(HERE, f)}:${s.line} ${s.text}`));
  assert.deepEqual(found, []);
});
