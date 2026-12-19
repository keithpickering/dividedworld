/*
 * Writes bench.html, one file with nothing to fetch: the armed-card candidates (candidates.mjs) rendered by the glass set's own script, beside the set's
 * committed files the bench also plays.
 *
 *   node docs/research/2026-12-19-hand-sounds/build.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const sounds = join(here, '..', '..', '..', 'instances/divided-world/ui/sounds');
const MARK = '/* ---- the mix and the files ---- */';
const make = readFileSync(join(sounds, 'glass/make.mjs'), 'utf8');
if (!make.includes(MARK)) throw new Error('make.mjs has no mix mark to set the candidates before');
/* The copy stands beside make.mjs so its imports resolve, and is removed whatever happens. */
const copy = join(sounds, 'glass', '.hand-bench-make.mjs');
const out = mkdtempSync(join(tmpdir(), 'hand-bench-'));
const b64 = (p) => readFileSync(p).toString('base64');
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const FLAVORS = ['sweet', 'salty', 'pepperoni'];
try {
  writeFileSync(copy, make.replace(MARK, `${readFileSync(join(here, 'candidates.mjs'), 'utf8')}\n${MARK}`));
  execFileSync(process.execPath, [copy, out]);
  /* The candidates must not have moved the set's one constant: a committed file rendered again is the same bytes. */
  for (const f of ['dialog-open-smooth.wav', 'primary.wav']) {
    if (!readFileSync(join(out, f)).equals(readFileSync(join(sounds, 'glass', f)))) throw new Error(`${f} changed: a candidate is the loudest file of the set`);
  }
  const set = [
    ...['open', 'close'].flatMap((w) => ['smooth', 'snappy', 'still'].map((f) => `pane-${w}-${f}`)),
    ...seq(4, (i) => `fill-text-${i}`), ...seq(4, (i) => `fill-set-${i}`), ...seq(10, (i) => `fill-count-${i}`),
    'undo', 'picker-close', 'toggle-off',
  ];
  const files = {
    ...Object.fromEntries(set.map((n) => [n, b64(join(sounds, `glass/${n}.wav`))])),
    ...Object.fromEntries(['a', 'b', 'c'].flatMap((k) => FLAVORS.map((f) => [`${k}-${f}`, b64(join(out, `cand-${k}-${f}.wav`))]))),
    ...Object.fromEntries(FLAVORS.map((f) => [`land-${f}`, b64(join(sounds, `landing/landing-hit-${f}.wav`))])),
  };
  writeFileSync(join(here, 'bench.html'), readFileSync(join(here, 'bench.src.html'), 'utf8').replace('"__SOUNDS__"', () => JSON.stringify(files)));
} finally {
  rmSync(copy, { force: true });
  rmSync(out, { recursive: true, force: true });
}
