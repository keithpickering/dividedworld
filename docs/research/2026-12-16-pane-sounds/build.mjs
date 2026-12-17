/*
 * Writes bench.html, one file with nothing to fetch: the candidates (candidates.mjs) rendered by the glass set's own script, beside the
 * set's dialog and the menu's two sounds as they are committed.
 *
 *   node docs/research/2026-12-16-pane-sounds/build.mjs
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
const copy = join(sounds, 'glass', '.pane-bench-make.mjs');
const out = mkdtempSync(join(tmpdir(), 'pane-bench-'));
try {
  writeFileSync(copy, make.replace(MARK, `${readFileSync(join(here, 'candidates.mjs'), 'utf8')}\n${MARK}`));
  execFileSync(process.execPath, [copy, out]);
  /* The candidates must not have moved the set's one constant: a committed file rendered again is the same bytes. */
  for (const f of ['dialog-open-smooth.wav', 'primary.wav']) {
    if (!readFileSync(join(out, f)).equals(readFileSync(join(sounds, 'glass', f)))) throw new Error(`${f} changed: a candidate is the loudest file of the set`);
  }
  const b64 = (p) => readFileSync(p).toString('base64');
  const files = {
    'dialog-open': b64(join(sounds, 'glass/dialog-open-smooth.wav')), 'dialog-close': b64(join(sounds, 'glass/dialog-close-smooth.wav')),
    'menu-open': b64(join(sounds, 'event/event-open.wav')), 'menu-close': b64(join(sounds, 'glass/menu-back.wav')),
    ...Object.fromEntries(['a', 'b', 'c', 'd'].flatMap((k) => ['open', 'close'].map((w) => [`${k}-${w}`, b64(join(out, `cand-${k}-${w}.wav`))]))),
  };
  writeFileSync(join(here, 'bench.html'), readFileSync(join(here, 'bench.src.html'), 'utf8').replace('"__SOUNDS__"', JSON.stringify(files)));
} finally {
  rmSync(copy, { force: true });
  rmSync(out, { recursive: true, force: true });
}
